import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    STORAGE_KEYS,
    DEFAULT_MAJOR_ID,
    DEFAULT_SCHEDULE_TITLE,
    DEFAULT_TAB_ID,
    generateTabId,
    normalizeGroup,
    readArrayFromStorage,
    readLocalSchedule,
    readLocalTabs,
    readSavedTabs,
    serializeSavedTabs,
    serializeScheduleState,
    buildComparableSchedule,
} from './scheduleStorage';

beforeEach(() => {
    localStorage.clear();
});

describe('readArrayFromStorage', () => {
    it('returns an empty array for missing keys', () => {
        expect(readArrayFromStorage('missing')).toEqual([]);
    });

    it('reads valid arrays', () => {
        localStorage.setItem('items', JSON.stringify([{ id: 1 }, { id: 2 }]));
        expect(readArrayFromStorage('items')).toEqual([{ id: 1 }, { id: 2 }]);
    });

    it('returns an empty array for corrupted JSON', () => {
        localStorage.setItem('items', '{not json');
        expect(readArrayFromStorage('items')).toEqual([]);
    });

    it('returns an empty array when the stored value is not an array', () => {
        localStorage.setItem('object', JSON.stringify({ id: 1 }));
        localStorage.setItem('number', '42');
        localStorage.setItem('nullValue', 'null');
        localStorage.setItem('string', '"hello"');

        expect(readArrayFromStorage('object')).toEqual([]);
        expect(readArrayFromStorage('number')).toEqual([]);
        expect(readArrayFromStorage('nullValue')).toEqual([]);
        expect(readArrayFromStorage('string')).toEqual([]);
    });

    it('returns an empty array when localStorage throws', () => {
        const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });

        expect(readArrayFromStorage('lastSchedule')).toEqual([]);
        getItem.mockRestore();
    });
});

describe('normalizeGroup', () => {
    it('preserves existing major fields', () => {
        const group = { majorId: 'biology', studyPlanId: '2025', group: '1' };
        expect(normalizeGroup(group)).toEqual(group);
    });

    it('defaults missing or empty major fields for legacy groups', () => {
        expect(normalizeGroup({ group: '4000', subject: 'Álgebra' })).toEqual({
            group: '4000',
            subject: 'Álgebra',
            majorId: DEFAULT_MAJOR_ID,
            studyPlanId: null,
        });
        expect(normalizeGroup({ group: '4000', majorId: '', studyPlanId: undefined })).toEqual({
            group: '4000',
            majorId: DEFAULT_MAJOR_ID,
            studyPlanId: null,
        });
    });
});

describe('readLocalSchedule', () => {
    it('uses safe defaults when localStorage is empty', () => {
        expect(readLocalSchedule()).toEqual({
            groups: [],
            spacers: [],
            title: 'Mi horario',
            overlap: false,
        });
    });

    it('reads the saved schedule and metadata', () => {
        const groups = [{ subject: 'Álgebra Superior I', group: '4000', majorId: 'cs', studyPlanId: null }];
        const spacers = [{ id: 'spacer-1', name: 'Gym' }];
        localStorage.setItem(STORAGE_KEYS.lastSchedule, JSON.stringify(groups));
        localStorage.setItem(STORAGE_KEYS.spacers, JSON.stringify(spacers));
        localStorage.setItem(STORAGE_KEYS.scheduleTitle, 'Mi horario 2026');
        localStorage.setItem(STORAGE_KEYS.allowOverlap, 'true');

        expect(readLocalSchedule()).toEqual({
            groups,
            spacers,
            title: 'Mi horario 2026',
            overlap: true,
        });
    });

    it('normalizes legacy saved groups that lack majorId', () => {
        const legacyGroups = [{ subject: 'Álgebra Superior I', group: '4000' }];
        localStorage.setItem(STORAGE_KEYS.lastSchedule, JSON.stringify(legacyGroups));

        expect(readLocalSchedule().groups).toEqual([
            {
                subject: 'Álgebra Superior I',
                group: '4000',
                majorId: 'cs',
                studyPlanId: null,
            },
        ]);
    });

    it('falls back safely for corrupted values', () => {
        const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        localStorage.setItem(STORAGE_KEYS.lastSchedule, '{"groups":[]}');
        localStorage.setItem(STORAGE_KEYS.spacers, 'not json');
        localStorage.setItem(STORAGE_KEYS.scheduleTitle, '');
        localStorage.setItem(STORAGE_KEYS.allowOverlap, 'not-a-boolean');

        expect(readLocalSchedule()).toEqual({
            groups: [],
            spacers: [],
            title: 'Mi horario',
            overlap: false,
        });
        consoleWarn.mockRestore();
    });

    it('treats only JSON true as overlap enabled', () => {
        localStorage.setItem(STORAGE_KEYS.allowOverlap, '"true"');
        expect(readLocalSchedule().overlap).toBe(false);

        localStorage.setItem(STORAGE_KEYS.allowOverlap, '1');
        expect(readLocalSchedule().overlap).toBe(false);

        localStorage.setItem(STORAGE_KEYS.allowOverlap, 'true');
        expect(readLocalSchedule().overlap).toBe(true);
    });

    it('survives localStorage access errors', () => {
        const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });

        expect(readLocalSchedule()).toEqual({
            groups: [],
            spacers: [],
            title: 'Mi horario',
            overlap: false,
        });

        getItem.mockRestore();
        consoleWarn.mockRestore();
    });
});

describe('schedule tabs storage', () => {
    it('returns a default empty tab when nothing is stored', () => {
        expect(readLocalTabs()).toEqual({
            tabs: [{
                id: DEFAULT_TAB_ID,
                groups: [],
                spacers: [],
                title: DEFAULT_SCHEDULE_TITLE,
                overlap: false,
            }],
            activeTabId: DEFAULT_TAB_ID,
            hasSavedData: false,
        });
    });

    it('migrates legacy single-schedule storage into one tab', () => {
        const groups = [{ subject: 'Álgebra Superior I', group: '4000' }];
        localStorage.setItem(STORAGE_KEYS.lastSchedule, JSON.stringify(groups));
        localStorage.setItem(STORAGE_KEYS.scheduleTitle, 'Legacy Title');
        localStorage.setItem(STORAGE_KEYS.allowOverlap, 'true');

        const result = readLocalTabs();
        expect(result.hasSavedData).toBe(true);
        expect(result.activeTabId).toBe(DEFAULT_TAB_ID);
        expect(result.tabs).toEqual([{
            id: DEFAULT_TAB_ID,
            groups: [{ subject: 'Álgebra Superior I', group: '4000', majorId: 'cs', studyPlanId: null }],
            spacers: [],
            title: 'Legacy Title',
            overlap: true,
        }]);
    });

    it('reads multiple persisted tabs and normalizes their groups', () => {
        localStorage.setItem(STORAGE_KEYS.scheduleTabs, JSON.stringify({
            tabs: [
                {
                    id: 'tab-a',
                    title: 'Primero',
                    groups: [{ subject: 'Legacy', group: '4000' }],
                    spacers: [{ id: 'spacer-1', name: 'Gym' }],
                    overlap: true,
                },
                {
                    id: 'tab-b',
                    title: 'Segundo',
                    groups: [],
                    spacers: [],
                    overlap: false,
                },
            ],
            activeTabId: 'tab-b',
        }));

        expect(readLocalTabs()).toEqual({
            tabs: [
                {
                    id: 'tab-a',
                    title: 'Primero',
                    groups: [{ subject: 'Legacy', group: '4000', majorId: 'cs', studyPlanId: null }],
                    spacers: [{ id: 'spacer-1', name: 'Gym' }],
                    overlap: true,
                },
                {
                    id: 'tab-b',
                    title: 'Segundo',
                    groups: [],
                    spacers: [],
                    overlap: false,
                },
            ],
            activeTabId: 'tab-b',
            hasSavedData: true,
        });
    });

    it('falls back to the first tab for an invalid active tab id', () => {
        localStorage.setItem(STORAGE_KEYS.scheduleTabs, JSON.stringify({
            tabs: [{ id: 'tab-a', title: 'Primero' }],
            activeTabId: 'missing',
        }));

        expect(readSavedTabs()).toEqual({
            tabs: [{
                id: 'tab-a',
                title: 'Primero',
                groups: [],
                spacers: [],
                overlap: false,
            }],
            activeTabId: 'tab-a',
        });
    });

    it('does not treat a corrupted tabs key alone as saved local data', () => {
        const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        localStorage.setItem(STORAGE_KEYS.scheduleTabs, '{not valid json');

        const result = readLocalTabs();
        expect(result.hasSavedData).toBe(false);
        expect(result.tabs).toHaveLength(1);
        expect(result.tabs[0].groups).toEqual([]);
        consoleWarn.mockRestore();
    });

    it('falls back to legacy storage when the tabs key is corrupted', () => {
        const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        localStorage.setItem(STORAGE_KEYS.scheduleTabs, '{not valid json');
        localStorage.setItem(STORAGE_KEYS.scheduleTitle, 'Fallback');

        expect(readSavedTabs()).toBeNull();
        expect(readLocalTabs().tabs[0].title).toBe('Fallback');
        consoleWarn.mockRestore();
    });

    it('serializes saved tabs and resolves an invalid active tab id', () => {
        const serialized = serializeSavedTabs([
            { id: 'tab-a', title: 'A', groups: [], spacers: [], overlap: false },
            { id: 'tab-b', title: 'B', groups: [{ group: '4000' }], spacers: [], overlap: true },
        ], 'missing');

        expect(JSON.parse(serialized)).toEqual({
            tabs: [
                { id: 'tab-a', title: 'A', groups: [], spacers: [], overlap: false },
                { id: 'tab-b', title: 'B', groups: [{ group: '4000' }], spacers: [], overlap: true },
            ],
            activeTabId: 'tab-a',
        });
        expect(serializeSavedTabs([], 'tab-a')).toBeNull();
    });

    it('generates unique tab ids', () => {
        expect(generateTabId()).not.toBe(generateTabId());
    });
});

describe('serializeScheduleState', () => {
    const baseArgs = [[{ group: '4000' }], [{ name: 'Gym' }], 'Mi horario', false];

    it('is stable for equal content and changes when any field changes', () => {
        const base = serializeScheduleState(...baseArgs);

        expect(serializeScheduleState([{ group: '4000' }], [{ name: 'Gym' }], 'Mi horario', false)).toBe(base);
        expect(serializeScheduleState([{ group: '4001' }], [{ name: 'Gym' }], 'Mi horario', false)).not.toBe(base);
        expect(serializeScheduleState([{ group: '4000' }], [{ name: 'Work' }], 'Mi horario', false)).not.toBe(base);
        expect(serializeScheduleState([{ group: '4000' }], [{ name: 'Gym' }], 'Otro', false)).not.toBe(base);
        expect(serializeScheduleState([{ group: '4000' }], [{ name: 'Gym' }], 'Mi horario', true)).not.toBe(base);
    });

    it('detects nested spacer changes', () => {
        const first = serializeScheduleState(
            baseArgs[0],
            [{ name: 'Gym', schedules: [{ days: ['L'], startTime: '07:00', endTime: '08:00' }] }],
            'Mi horario',
            false
        );
        const second = serializeScheduleState(
            baseArgs[0],
            [{ name: 'Gym', schedules: [{ days: ['L'], startTime: '07:00', endTime: '09:00' }] }],
            'Mi horario',
            false
        );

        expect(first).not.toBe(second);
    });
});

describe('buildComparableSchedule', () => {
    const fullGroup4000 = {
        semester: 'Primer Semestre',
        subject: 'Álgebra Superior I',
        group: '4000',
        majorId: 'cs',
        studyPlanId: null,
        professor: { nombre: 'Claudia Solís Said', horarios: [] },
        assistants: [],
    };

    const localSpacer = {
        id: 'spacer-local-123',
        type: 'spacer',
        name: 'Gimnasio',
        color: 'bg-blue-700/50',
        schedules: [
            { days: ['L', 'M'], startTime: '07:00', endTime: '08:00', location: 'Gimnasio' },
        ],
        days: ['L', 'M'],
        startTime: '07:00',
        endTime: '08:00',
        location: 'Gimnasio',
    };

    const urlSpacer = {
        id: 'spacer-999-0',
        type: 'spacer',
        name: 'Gimnasio',
        color: 'bg-blue-700/50',
        schedules: [
            { days: ['L', 'M'], startTime: '07:00', endTime: '08:00', location: 'Gimnasio' },
        ],
        days: ['L', 'M'],
        startTime: '07:00',
        endTime: '08:00',
        location: 'Gimnasio',
    };

    it('treats legacy groups without majorId as CS groups', () => {
        const legacy = buildComparableSchedule({
            groups: [{ subject: 'Álgebra Superior I', group: '4000' }],
            spacers: [],
            title: 'Mi horario',
            overlap: false,
        });
        const modern = buildComparableSchedule({
            groups: [{ majorId: 'cs', studyPlanId: null, group: '4000' }],
            spacers: [],
            title: 'Mi horario',
            overlap: false,
        });

        expect(legacy).toBe(modern);
    });

    it('treats full local data and minimal URL data as equal', () => {
        const local = buildComparableSchedule({
            groups: [fullGroup4000],
            spacers: [localSpacer],
            title: 'Mi horario',
            overlap: false,
        });
        const fromUrl = buildComparableSchedule({
            groups: [{ majorId: 'cs', studyPlanId: null, group: '4000' }],
            spacers: [urlSpacer],
            title: 'Mi horario',
            overlap: false,
        });

        expect(local).toBe(fromUrl);
    });

    it('ignores generated spacer ids and extra group fields', () => {
        const a = buildComparableSchedule({
            groups: [fullGroup4000],
            spacers: [localSpacer],
            title: 'Test',
            overlap: false,
        });
        const b = buildComparableSchedule({
            groups: [{ majorId: 'cs', studyPlanId: null, group: '4000', subject: 'Ignored' }],
            spacers: [{ ...urlSpacer, id: 'another-generated-id' }],
            title: 'Test',
            overlap: false,
        });

        expect(a).toBe(b);
    });

    it('normalizes legacy single-schedule spacers', () => {
        const legacy = buildComparableSchedule({
            groups: [],
            spacers: [
                {
                    name: 'Comida',
                    color: 'bg-green-700/50',
                    days: ['L', 'V'],
                    startTime: '14:00',
                    endTime: '15:00',
                    location: 'Cafetería',
                },
            ],
            title: 'Mi horario',
            overlap: false,
        });
        const modern = buildComparableSchedule({
            groups: [],
            spacers: [
                {
                    name: 'Comida',
                    color: 'bg-green-700/50',
                    schedules: [
                        {
                            days: ['L', 'V'],
                            startTime: '14:00',
                            endTime: '15:00',
                            location: 'Cafetería',
                        },
                    ],
                },
            ],
            title: 'Mi horario',
            overlap: false,
        });

        expect(legacy).toBe(modern);
    });

    it('defaults missing titles and spacer locations consistently', () => {
        const a = buildComparableSchedule({
            groups: [],
            spacers: [{ name: 'Gym', color: 'bg-blue-700/50', days: ['L'], startTime: '07:00', endTime: '08:00' }],
            title: '',
            overlap: false,
        });
        const b = buildComparableSchedule({
            groups: [],
            spacers: [
                {
                    name: 'Gym',
                    color: 'bg-blue-700/50',
                    schedules: [{ days: ['L'], startTime: '07:00', endTime: '08:00', location: '' }],
                },
            ],
            title: 'Mi horario',
            overlap: false,
        });

        expect(a).toBe(b);
    });

    it('detects differences in groups, title, overlap, and spacers', () => {
        const base = {
            groups: [{ majorId: 'cs', studyPlanId: null, group: '4000' }],
            spacers: [urlSpacer],
            title: 'Test',
            overlap: false,
        };
        const original = buildComparableSchedule(base);

        expect(buildComparableSchedule({ ...base, groups: [{ majorId: 'cs', studyPlanId: null, group: '4001' }] })).not.toBe(original);
        expect(buildComparableSchedule({ ...base, groups: [{ majorId: 'cs', studyPlanId: '2025', group: '4000' }] })).not.toBe(original);
        expect(buildComparableSchedule({ ...base, groups: [{ majorId: 'math', studyPlanId: null, group: '4000' }] })).not.toBe(original);
        expect(buildComparableSchedule({ ...base, title: 'Other' })).not.toBe(original);
        expect(buildComparableSchedule({ ...base, overlap: true })).not.toBe(original);
        expect(
            buildComparableSchedule({
                ...base,
                spacers: [{ ...urlSpacer, schedules: [{ ...urlSpacer.schedules[0], endTime: '09:00' }] }],
            })
        ).not.toBe(original);
        expect(
            buildComparableSchedule({
                ...base,
                spacers: [{ ...urlSpacer, color: 'bg-red-700/50' }],
            })
        ).not.toBe(original);
    });
});
