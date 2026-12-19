/**
 * Helpers for reading, comparing, and serializing schedules persisted in
 * localStorage or encoded in URL hashes.
 */

export const STORAGE_KEYS = {
    lastSchedule: 'lastSchedule',
    scheduleTitle: 'scheduleTitle',
    spacers: 'spacers',
    allowOverlap: 'allowOverlap',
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
    let title = 'Mi horario';
    try {
        title = localStorage.getItem(STORAGE_KEYS.scheduleTitle) || 'Mi horario';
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
        groups: readArrayFromStorage(STORAGE_KEYS.lastSchedule),
        spacers: readArrayFromStorage(STORAGE_KEYS.spacers),
        title,
        overlap,
    };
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
        groups: groups.map(g => [g.majorId ?? null, g.studyPlanId ?? null, g.group]),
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
