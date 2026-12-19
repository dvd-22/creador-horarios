/**
 * Helpers for reading, comparing, and serializing schedules persisted in
 * localStorage or encoded in URL hashes.
 */

export const STORAGE_KEYS = {
    lastSchedule: 'lastSchedule',
    scheduleTitle: 'scheduleTitle',
    spacers: 'spacers',
    allowOverlap: 'allowOverlap',
    scheduleTabs: 'scheduleTabs',
};

export const DEFAULT_MAJOR_ID = 'cs';
export const DEFAULT_SCHEDULE_TITLE = 'Mi horario';
export const DEFAULT_TAB_ID = 'default-tab';

let tabIdCounter = 0;

export const generateTabId = () => {
    tabIdCounter += 1;
    return `tab-${Date.now()}-${tabIdCounter}`;
};

// Fill in major fields missing from legacy saved groups so they remain
// loadable, encodable, and revealable.
export const normalizeGroup = (group) => {
    if (!group || typeof group !== 'object') return group;
    return {
        ...group,
        majorId: group.majorId || DEFAULT_MAJOR_ID,
        studyPlanId: group.studyPlanId ?? null,
    };
};

// Safely read an array from localStorage, returning [] for missing or invalid data.
export const readArrayFromStorage = (key) => {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

// Read the schedule that this browser has saved locally.
export const readLocalSchedule = () => {
    let title = DEFAULT_SCHEDULE_TITLE;
    try {
        title = localStorage.getItem(STORAGE_KEYS.scheduleTitle) || DEFAULT_SCHEDULE_TITLE;
    } catch (error) {
        console.warn('Failed to load schedule title from localStorage:', error);
    }

    let overlap = false;
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.allowOverlap);
        overlap = raw ? JSON.parse(raw) === true : false;
    } catch (error) {
        console.warn('Failed to load allowOverlap from localStorage:', error);
    }

    return {
        groups: readArrayFromStorage(STORAGE_KEYS.lastSchedule).map(normalizeGroup),
        spacers: readArrayFromStorage(STORAGE_KEYS.spacers),
        title,
        overlap,
    };
};

// Read all tabs persisted under the multi-tab key. Returns null when the key
// is missing or corrupted so callers can fall back to legacy single-schedule
// storage.
export const readSavedTabs = () => {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.scheduleTabs);
        if (!raw) return null;

        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.tabs)) return null;

        const tabs = parsed.tabs
            .filter(tab => tab && typeof tab === 'object')
            .map((tab, index) => ({
                id: typeof tab.id === 'string' && tab.id ? tab.id : `stored-tab-${index}`,
                title: typeof tab.title === 'string' && tab.title
                    ? tab.title
                    : DEFAULT_SCHEDULE_TITLE,
                groups: Array.isArray(tab.groups) ? tab.groups.map(normalizeGroup) : [],
                spacers: Array.isArray(tab.spacers) ? tab.spacers : [],
                overlap: tab.overlap === true,
            }));

        if (tabs.length === 0) return null;

        const activeTabId = tabs.some(tab => tab.id === parsed.activeTabId)
            ? parsed.activeTabId
            : tabs[0].id;

        return { tabs, activeTabId };
    } catch (error) {
        console.warn('Failed to load schedule tabs from localStorage:', error);
        return null;
    }
};

const LEGACY_SCHEDULE_KEYS = [
    STORAGE_KEYS.lastSchedule,
    STORAGE_KEYS.scheduleTitle,
    STORAGE_KEYS.spacers,
    STORAGE_KEYS.allowOverlap,
];

export const hasSavedLocalSchedule = () => {
    try {
        return LEGACY_SCHEDULE_KEYS.some(key => localStorage.getItem(key) !== null);
    } catch {
        return false;
    }
};

export const readLocalTabs = () => {
    const saved = readSavedTabs();
    if (saved) {
        return { ...saved, hasSavedData: true };
    }

    const schedule = readLocalSchedule();
    return {
        tabs: [{
            id: DEFAULT_TAB_ID,
            groups: schedule.groups,
            spacers: schedule.spacers,
            title: schedule.title,
            overlap: schedule.overlap,
        }],
        activeTabId: DEFAULT_TAB_ID,
        hasSavedData: hasSavedLocalSchedule(),
    };
};

// Serialize saved tab snapshots (not unsaved working copies) for persistence.
export const serializeSavedTabs = (tabs, activeTabId) => {
    if (!Array.isArray(tabs) || tabs.length === 0) return null;

    const storedTabs = tabs.map((tab, index) => ({
        id: tab.id || `stored-tab-${index}`,
        title: tab.title || DEFAULT_SCHEDULE_TITLE,
        groups: Array.isArray(tab.groups) ? tab.groups : [],
        spacers: Array.isArray(tab.spacers) ? tab.spacers : [],
        overlap: tab.overlap === true,
    }));

    const resolvedActiveTabId = storedTabs.some(tab => tab.id === activeTabId)
        ? activeTabId
        : storedTabs[0].id;

    return JSON.stringify({
        tabs: storedTabs,
        activeTabId: resolvedActiveTabId,
    });
};

// Stable serialization used to decide whether the current schedule differs
// from the last loaded/saved baseline.
export const serializeScheduleState = (groups, spacerList, title, overlap) =>
    JSON.stringify({
        groups,
        spacers: spacerList,
        title,
        allowOverlap: overlap,
    });

// Canonical form for comparing a URL-loaded schedule with the locally saved
// one. URLs store minimal group tuples and re-generate spacer ids, so full
// object equality would produce false negatives.
export const buildComparableSchedule = ({ groups, spacers, title, overlap }) =>
    JSON.stringify({
        groups: groups.map(g => {
            const normalized = normalizeGroup(g);
            return [normalized.majorId, normalized.studyPlanId, normalized.group];
        }),
        spacers: spacers.map(s => {
            const schedules = s.schedules && s.schedules.length > 0
                ? s.schedules
                : [{ days: s.days, startTime: s.startTime, endTime: s.endTime, location: s.location }];
            return {
                name: s.name,
                color: s.color,
                schedules: schedules.map(sched => ({
                    days: sched.days || [],
                    startTime: sched.startTime,
                    endTime: sched.endTime,
                    location: sched.location || '',
                })),
            };
        }),
        title: title || 'Mi horario',
        overlap: overlap === true,
    });
