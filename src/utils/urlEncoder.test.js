import { describe, it, expect, vi } from 'vitest';
import { Buffer } from 'node:buffer';
import {
    compressScheduleData,
    decompressScheduleData,
    encodeScheduleToURL,
    decodeScheduleFromURL,
} from './urlEncoder';

const sampleSchedule = () => ({
    title: 'Horario de prueba',
    allowOverlap: false,
    groups: [
        {
            majorId: 'cs',
            studyPlanId: null,
            group: '4000',
            subject: 'Álgebra Superior I',
            semester: 'Primer Semestre',
            professor: { nombre: 'Claudia Solís Said' },
        },
        {
            majorId: 'biology',
            studyPlanId: '2025',
            group: '1',
            subject: 'Biología General',
            semester: 'Primer Semestre',
        },
    ],
    spacers: [
        {
            id: 'spacer-local-id-1',
            type: 'spacer',
            name: 'Gimnasio',
            color: 'bg-blue-700/50',
            schedules: [
                {
                    days: ['L', 'M', 'I'],
                    startTime: '07:00',
                    endTime: '08:00',
                    location: 'Gimnasio',
                },
                {
                    days: ['V'],
                    startTime: '18:00',
                    endTime: '19:30',
                    location: '',
                },
            ],
            days: ['L', 'M', 'I'],
            startTime: '07:00',
            endTime: '08:00',
            location: 'Gimnasio',
        },
    ],
});

describe('compressScheduleData', () => {
    it('stores minimal group tuples and metadata', () => {
        const compressed = compressScheduleData(sampleSchedule());

        expect(compressed.t).toBe('Horario de prueba');
        expect(compressed.o).toBe(0);
        expect(compressed.g).toEqual([
            ['cs', null, '4000'],
            ['biology', '2025', '1'],
        ]);
    });

    it('stores spacers in the multi-schedule format', () => {
        const compressed = compressScheduleData(sampleSchedule());

        expect(compressed.s).toEqual([
            [
                'Gimnasio',
                'bg-blue-700/50',
                [
                    ['LMI', '07:00', '08:00', 'Gimnasio'],
                    ['V', '18:00', '19:30', ''],
                ],
            ],
        ]);
    });

    it('uses the legacy single-schedule spacer format when there is no schedules array', () => {
        const compressed = compressScheduleData({
            title: 'Legacy',
            allowOverlap: true,
            groups: [],
            spacers: [
                {
                    name: 'Comida',
                    days: ['L', 'V'],
                    startTime: '14:00',
                    endTime: '15:00',
                    color: 'bg-green-700/50',
                },
            ],
        });

        expect(compressed.o).toBe(1);
        expect(compressed.s).toEqual([
            ['Comida', 'LV', '14:00', '15:00', 'bg-green-700/50', ''],
        ]);
    });

    it('omits spacers when there are none', () => {
        const compressed = compressScheduleData({
            title: 'Sin espacios',
            allowOverlap: false,
            groups: [],
            spacers: [],
        });

        expect(compressed).not.toHaveProperty('s');
    });

    it('serializes an undefined studyPlanId as null in the URL', () => {
        const encoded = encodeScheduleToURL({
            title: 'Old group',
            allowOverlap: false,
            groups: [{ majorId: 'cs', group: '4000' }],
        });
        const decoded = decodeScheduleFromURL(encoded);

        expect(decoded.groups).toEqual([{ majorId: 'cs', studyPlanId: null, group: '4000' }]);
    });

    it('defaults missing majorId and studyPlanId for legacy groups', () => {
        const compressed = compressScheduleData({
            title: 'Legacy',
            allowOverlap: false,
            groups: [{ group: '4000', subject: 'Álgebra Superior I' }],
        });

        expect(compressed.g).toEqual([['cs', null, '4000']]);

        const decoded = decodeScheduleFromURL(
            encodeScheduleToURL({
                title: 'Legacy',
                allowOverlap: false,
                groups: [{ group: '4000', subject: 'Álgebra Superior I' }],
            })
        );
        expect(decoded.groups).toEqual([{ majorId: 'cs', studyPlanId: null, group: '4000' }]);
    });
});

describe('decompressScheduleData', () => {
    it('reconstructs minimal groups and metadata', () => {
        const decompressed = decompressScheduleData({
            t: 'Shared',
            o: 1,
            g: [
                ['cs', null, '4000'],
                ['biology', '2025', '3'],
            ],
        });

        expect(decompressed).toEqual({
            title: 'Shared',
            allowOverlap: true,
            groups: [
                { majorId: 'cs', studyPlanId: null, group: '4000' },
                { majorId: 'biology', studyPlanId: '2025', group: '3' },
            ],
        });
        expect(decompressed.spacers).toBeUndefined();
    });

    it('defaults missing majorId and studyPlanId in legacy group tuples', () => {
        const decompressed = decompressScheduleData({
            t: 'Legacy groups',
            o: 0,
            g: [
                [null, null, '4000'],
                ['', undefined, '4001'],
            ],
        });

        expect(decompressed.groups).toEqual([
            { majorId: 'cs', studyPlanId: null, group: '4000' },
            { majorId: 'cs', studyPlanId: null, group: '4001' },
        ]);
    });

    it('reconstructs multi-schedule spacers with both new and legacy fields', () => {
        const decompressed = decompressScheduleData({
            t: 'Spacers',
            o: 0,
            g: [],
            s: [
                [
                    'Trabajo',
                    'bg-purple-700/50',
                    [
                        ['LM', '09:00', '11:00', 'Oficina'],
                        ['V', '15:00', '16:00', ''],
                    ],
                ],
            ],
        });

        expect(decompressed.spacers).toHaveLength(1);
        const spacer = decompressed.spacers[0];
        expect(spacer).toMatchObject({
            type: 'spacer',
            name: 'Trabajo',
            color: 'bg-purple-700/50',
            schedules: [
                { days: ['L', 'M'], startTime: '09:00', endTime: '11:00', location: 'Oficina' },
                { days: ['V'], startTime: '15:00', endTime: '16:00', location: '' },
            ],
            days: ['L', 'M'],
            startTime: '09:00',
            endTime: '11:00',
            location: 'Oficina',
        });
        expect(spacer.id).toMatch(/^spacer-\d+-0$/);
    });

    it('converts legacy spacer format to the multi-schedule format', () => {
        const decompressed = decompressScheduleData({
            t: 'Legacy',
            o: 0,
            g: [],
            s: [['Comida', 'LV', '14:00', '15:00', 'bg-green-700/50', 'Cafetería']],
        });

        const spacer = decompressed.spacers[0];
        expect(spacer).toMatchObject({
            type: 'spacer',
            name: 'Comida',
            color: 'bg-green-700/50',
            days: ['L', 'V'],
            startTime: '14:00',
            endTime: '15:00',
            location: 'Cafetería',
            schedules: [
                {
                    days: ['L', 'V'],
                    startTime: '14:00',
                    endTime: '15:00',
                    location: 'Cafetería',
                },
            ],
        });
        expect(spacer.id).toMatch(/^spacer-\d+-0$/);
    });

    it('gives each spacer a unique id within the same payload', () => {
        const decompressed = decompressScheduleData({
            t: 'Two spacers',
            o: 0,
            g: [],
            s: [
                ['Uno', 'bg-blue-700/50', [['L', '07:00', '08:00', '']]],
                ['Dos', 'bg-red-700/50', [['M', '08:00', '09:00', '']]],
            ],
        });

        expect(decompressed.spacers).toHaveLength(2);
        expect(decompressed.spacers[0].id).not.toBe(decompressed.spacers[1].id);
    });

    it('only treats o === 1 as overlap enabled', () => {
        expect(decompressScheduleData({ t: 'x', o: 1, g: [] }).allowOverlap).toBe(true);
        expect(decompressScheduleData({ t: 'x', o: 0, g: [] }).allowOverlap).toBe(false);
        expect(decompressScheduleData({ t: 'x', o: true, g: [] }).allowOverlap).toBe(false);
    });
});

describe('encodeScheduleToURL / decodeScheduleFromURL', () => {
    it('round-trips a full schedule with UTF-8 content and multi-schedule spacers', () => {
        const schedule = sampleSchedule();
        schedule.allowOverlap = true;

        const encoded = encodeScheduleToURL(schedule);
        const decoded = decodeScheduleFromURL(encoded);

        expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
        expect(encoded).not.toMatch(/[+/=]/);

        expect(decoded.title).toBe('Horario de prueba');
        expect(decoded.allowOverlap).toBe(true);
        expect(decoded.groups).toEqual([
            { majorId: 'cs', studyPlanId: null, group: '4000' },
            { majorId: 'biology', studyPlanId: '2025', group: '1' },
        ]);
        expect(decoded.spacers).toHaveLength(1);
        expect(decoded.spacers[0]).toMatchObject({
            type: 'spacer',
            name: 'Gimnasio',
            color: 'bg-blue-700/50',
            schedules: [
                { days: ['L', 'M', 'I'], startTime: '07:00', endTime: '08:00', location: 'Gimnasio' },
                { days: ['V'], startTime: '18:00', endTime: '19:30', location: '' },
            ],
        });
    });

    it('round-trips a legacy spacer encoded externally', () => {
        const legacyPayload = {
            t: 'Plan viejo',
            o: 0,
            g: [['cs', null, '4000']],
            s: [['Descanso', 'LV', '13:00', '14:00', 'bg-yellow-700/50', '']],
        };
        const base64 = Buffer.from(JSON.stringify(legacyPayload), 'utf8')
            .toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '');

        const decoded = decodeScheduleFromURL(base64);

        expect(decoded.title).toBe('Plan viejo');
        expect(decoded.groups).toEqual([{ majorId: 'cs', studyPlanId: null, group: '4000' }]);
        expect(decoded.spacers[0]).toMatchObject({
            name: 'Descanso',
            days: ['L', 'V'],
            startTime: '13:00',
            endTime: '14:00',
            color: 'bg-yellow-700/50',
            location: '',
        });
    });

    it('returns null for malformed or incomplete hashes', () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        const base64Of = (value) => Buffer.from(value, 'utf8').toString('base64url');

        expect(decodeScheduleFromURL('not-valid-base64!!!')).toBeNull();
        expect(decodeScheduleFromURL('')).toBeNull();
        expect(decodeScheduleFromURL(base64Of('not json'))).toBeNull();
        expect(decodeScheduleFromURL(base64Of('{"t":"Missing groups"}'))).toBeNull();
        expect(decodeScheduleFromURL(base64Of('{"t":"Bad groups","g":[null]}'))).toBeNull();

        consoleError.mockRestore();
    });

    it('returns an empty encoded string if compression fails', () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(encodeScheduleToURL({ title: 'broken', groups: null })).toBe('');

        consoleError.mockRestore();
    });
});
