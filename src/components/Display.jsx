import { useState, useEffect, useRef, useMemo } from 'react';
import PropTypes from 'prop-types';
import ScheduleSelector from './ScheduleSelector';
import ExportLayout from './ExportLayout';
import ScheduleViewer from './ScheduleViewer';
import SelectedGroupsPanel from './SelectedGroupsPanel';
import ResponsiveDisplay from './ResponsiveDisplay';
import SpacerModal from './SpacerModal';
import ScheduleTabs from './ScheduleTabs';
import {
    saveScheduleAsPng,
    DAY_MAP_SHORT_TO_LONG,
    DAY_MAP_SHORT_TO_FULL,
    SCHEDULE_DELETE_WARNING,
} from '../utils/scheduleUtils';
import SavePopup from './SavePopup';
import { MajorProvider } from '../contexts/MajorContext';
import { encodeScheduleToURL, decodeScheduleFromURL } from '../utils/urlEncoder';
import {
    STORAGE_KEYS,
    DEFAULT_SCHEDULE_TITLE,
    generateTabId,
    readLocalTabs,
    serializeScheduleState,
    serializeSavedTabs,
    buildComparableSchedule,
} from '../utils/scheduleStorage';

// Function to load full group data from JSON files
const loadGroupData = async (majorId, studyPlanId, groupId) => {
    try {
        let dataModule;

        // Map majorId to data file
        const majorDataMap = {
            'cs': () => import('../data/ciencias-computacion.json'),
            'math': () => import('../data/matematicas.json'),
            'physics': () => import('../data/fisica.json'),
            'ap-math': () => import('../data/matematicas-aplicadas.json'),
            'actuary': () => import('../data/actuaria.json'),
            'bio-physics': () => import('../data/fisica-biomedica.json'),
            'biology-1997': () => import('../data/biologia-1997.json'),
            'biology-2025': () => import('../data/biologia-2025.json'),
        };

        // Handle biology with study plans
        let dataKey = majorId;
        if (majorId === 'biology' && studyPlanId) {
            dataKey = `biology-${studyPlanId}`;
        }

        const dataLoader = majorDataMap[dataKey];
        if (!dataLoader) {
            console.error(`No data loader found for ${dataKey}`);
            return null;
        }

        dataModule = await dataLoader();
        const data = dataModule.default;

        // Search for the group across all semesters
        for (const semester of Object.keys(data)) {
            const semesterData = data[semester];
            for (const subject of Object.keys(semesterData)) {
                const subjectData = semesterData[subject];
                // Groups are directly under the subject, not under a 'grupos' key
                if (subjectData[groupId]) {
                    const groupData = subjectData[groupId];
                    return {
                        semester,
                        subject,
                        group: groupId,
                        professor: {
                            ...groupData.profesor,
                            horarios: groupData.profesor.horarios || []
                        },
                        assistants: groupData.ayudantes || [],
                        salon: groupData.salon || null,
                        modalidad: groupData.modalidad || null,
                        presentacion: groupData.presentacion || null,
                        majorId,
                        studyPlanId
                    };
                }
            }
        }

        console.warn(`Group ${groupId} not found in ${dataKey}`);
        return null;
    } catch (error) {
        console.error(`Error loading group data for ${majorId}/${groupId}:`, error);
        return null;
    }
};

const CustomAlert = ({ message, onClose }) => (
    <div className="fixed top-4 left-1/2 transform -translate-x-1/2 z-[60] w-[90%] max-w-md bg-red-900/80 border border-red-500 text-white px-5 py-4 rounded-lg shadow-xl backdrop-blur-sm">
        <div className="flex items-start">
            <div className="flex-shrink-0 mr-3">
                <svg className="h-6 w-6 text-red-300" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
            </div>
            <div className="flex-1 ml-1">
                <p className="text-sm font-medium">{message}</p>
            </div>
            <button
                onClick={onClose}
                className="ml-3 flex-shrink-0 text-red-300 hover:text-white transition-colors"
                aria-label="Close alert"
            >
                <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                </svg>
            </button>
        </div>
    </div>
);

CustomAlert.propTypes = {
    message: PropTypes.string,
    onClose: PropTypes.func,
};

const SuccessAlert = ({ message, onClose }) => (
    <div className="fixed top-4 left-1/2 transform -translate-x-1/2 z-[60] w-[90%] max-w-md bg-green-900/80 border border-green-500 text-white px-5 py-4 rounded-lg shadow-xl backdrop-blur-sm">
        <div className="flex items-center">
            <div className="flex-shrink-0 mr-3">
                <svg className="h-6 w-6 text-green-300" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                </svg>
            </div>
            <div className="flex-1">
                <p className="text-sm font-medium">{message}</p>
            </div>
            <button
                onClick={onClose}
                className="ml-3 flex-shrink-0 text-green-300 hover:text-white transition-colors"
                aria-label="Close alert"
            >
                <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                </svg>
            </button>
        </div>
    </div>
);

SuccessAlert.propTypes = {
    message: PropTypes.string,
    onClose: PropTypes.func,
};

const OverlapToggle = ({ checked, onChange }) => (
    <div className="flex items-center space-x-2 px-4 py-2 bg-gray-800 border-t border-gray-700">
        <div className="flex items-center">
            <label className="inline-flex relative items-center cursor-pointer">
                <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={checked}
                    onChange={onChange}
                />
                <div className="w-9 h-5 bg-gray-600 rounded-full peer peer-checked:bg-blue-500 peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all"></div>
            </label>
        </div>
        <span className="text-sm text-gray-300">Permitir traslapar materias</span>
    </div>
);

OverlapToggle.propTypes = {
    checked: PropTypes.bool,
    onChange: PropTypes.func,
};

// Spacers are saved with a `schedules` array, but older saved data may only
// have the single top-level schedule fields.
const getSpacerSchedules = (spacer) =>
    Array.isArray(spacer.schedules) && spacer.schedules.length > 0
        ? spacer.schedules
        : [{
            days: spacer.days || [],
            startTime: spacer.startTime,
            endTime: spacer.endTime,
            location: spacer.location || '',
        }];

const makeScheduleSnapshot = ({ groups, spacers, title, overlap }) => ({
    groups,
    spacers,
    title,
    overlap,
});

const makeTab = (
    { id = generateTabId(), groups = [], spacers = [], title = DEFAULT_SCHEDULE_TITLE, overlap = false },
    { origin = 'local', persisted = true } = {}
) => {
    const current = makeScheduleSnapshot({ groups, spacers, title, overlap });
    return {
        id,
        ...current,
        saved: { ...current },
        origin,
        persisted,
    };
};

const isTabDirty = (tab) => {
    if (!tab || !tab.saved) return false;
    return serializeScheduleState(tab.groups, tab.spacers, tab.title, tab.overlap) !==
        serializeScheduleState(
            tab.saved.groups,
            tab.saved.spacers,
            tab.saved.title,
            tab.saved.overlap
        );
};

const getNextTabTitle = (tabs) => {
    if (tabs.length === 0) return DEFAULT_SCHEDULE_TITLE;

    const usedTitles = new Set(tabs.map(tab => tab.title));
    let index = 2;
    while (usedTitles.has(`${DEFAULT_SCHEDULE_TITLE} ${index}`)) {
        index += 1;
    }
    return `${DEFAULT_SCHEDULE_TITLE} ${index}`;
};

// Persist only tabs that belong to this browser, using each tab's saved
// baseline so unsaved working copies are never written automatically.
const serializePersistedTabs = (tabs, activeTabId) => {
    const persistedTabs = tabs
        .filter(tab => tab.persisted)
        .map(tab => ({
            id: tab.id,
            ...tab.saved,
        }));

    if (persistedTabs.length === 0) return null;

    const activeIsPersisted = persistedTabs.some(tab => tab.id === activeTabId);
    return serializeSavedTabs(
        persistedTabs,
        activeIsPersisted ? activeTabId : persistedTabs[0].id
    );
};

const persistTabsToStorage = (tabs, activeTabId) => {
    try {
        const serialized = serializePersistedTabs(tabs, activeTabId);
        if (serialized !== null) {
            localStorage.setItem(STORAGE_KEYS.scheduleTabs, serialized);
        }
    } catch (error) {
        console.warn('Failed to save schedule tabs to localStorage:', error);
    }
};

// Merge saved tabs from another browser window while keeping unsaved edits
// and in-memory shared-link tabs from this window.
const mergeTabsWithSavedTabs = (currentTabs, savedTabs) => {
    const currentById = new Map(currentTabs.map(tab => [tab.id, tab]));
    const savedById = new Map(savedTabs.map(tab => [tab.id, tab]));
    const merged = [];

    currentTabs.forEach(current => {
        if (!current.persisted) {
            merged.push(current);
            return;
        }

        const saved = savedById.get(current.id);
        if (!saved) {
            if (isTabDirty(current)) {
                merged.push({ ...current, origin: 'local', persisted: false });
            }
            return;
        }

        merged.push(isTabDirty(current) ? current : saved);
    });

    savedTabs.forEach(saved => {
        if (!currentById.has(saved.id)) {
            merged.push(saved);
        }
    });

    return merged;
};

const clearLegacyScheduleStorage = () => {
    [
        STORAGE_KEYS.lastSchedule,
        STORAGE_KEYS.spacers,
        STORAGE_KEYS.scheduleTitle,
        STORAGE_KEYS.allowOverlap,
    ].forEach(key => {
        try {
            localStorage.removeItem(key);
        } catch (error) {
            console.warn('Failed to remove legacy schedule data from localStorage:', error);
        }
    });
};

const writeLegacyScheduleMirror = ({ groups, spacers, title, overlap }) => {
    try {
        localStorage.setItem(STORAGE_KEYS.lastSchedule, JSON.stringify(groups));
        localStorage.setItem(STORAGE_KEYS.spacers, JSON.stringify(spacers));
        localStorage.setItem(STORAGE_KEYS.scheduleTitle, title);
        localStorage.setItem(STORAGE_KEYS.allowOverlap, JSON.stringify(overlap));
    } catch (error) {
        console.warn('Failed to update legacy schedule data in localStorage:', error);
    }
};

const Display = () => {
    // Decode the URL hash once so every initializer sees the same data and
    // shared links are authoritative (they never fall back to localStorage).
    const [initialUrlData] = useState(() => {
        const hash = window.location.hash.substring(1);
        if (!hash) return null;
        try {
            return decodeScheduleFromURL(hash);
        } catch (error) {
            console.warn('Failed to load schedule from URL:', error);
            return null;
        }
    });

    const [tabs, setTabs] = useState([]);
    const [activeTabId, setActiveTabId] = useState(null);
    const [isLoadingFromURL, setIsLoadingFromURL] = useState(false);
    const [hasInitiallyLoaded, setHasInitiallyLoaded] = useState(false);
    const [conflictAlert, setConflictAlert] = useState(null);
    const [successAlert, setSuccessAlert] = useState(null);
    const [showSavePopup, setShowSavePopup] = useState(false);
    const [showOverlapWarning, setShowOverlapWarning] = useState(false);
    const [editingSpacerId, setEditingSpacerId] = useState(null);
    const [isSpacerModalOpen, setIsSpacerModalOpen] = useState(false);
    const [pendingCloseTabId, setPendingCloseTabId] = useState(null);
    const scheduleRef = useRef(null);
    const exportRef = useRef(null);
    const revealGroupRef = useRef(null);
    const openMobileMenuRef = useRef(null);
    const uncollapseLeftPanelRef = useRef(null);
    const closeRightPanelRef = useRef(null);

    const activeTab = tabs.find(tab => tab.id === activeTabId) || tabs[0] || null;
    const selectedGroups = useMemo(
        () => (activeTab ? activeTab.groups : []),
        [activeTab]
    );
    const spacers = useMemo(
        () => (activeTab ? activeTab.spacers : []),
        [activeTab]
    );
    const scheduleTitle = activeTab ? activeTab.title : DEFAULT_SCHEDULE_TITLE;
    const allowOverlap = activeTab ? activeTab.overlap : false;
    // 'local' tabs belong to this browser; 'url' tabs came from a shared link
    // and must not touch localStorage until the user explicitly saves them.
    const pendingCloseTab = pendingCloseTabId
        ? tabs.find(tab => tab.id === pendingCloseTabId) || null
        : null;
    const hasAnyUnsavedChanges = tabs.some(isTabDirty);

    // Load the initial tabs, then apply the URL hash (if any). A shared link
    // that does not match any saved tab opens as an extra, unsaved tab instead
    // of replacing the user's own schedules.
    useEffect(() => {
        let cancelled = false;

        const createLocalTabs = () => {
            const local = readLocalTabs();
            const localTabs = local.tabs.map(tab => makeTab(tab, {
                origin: 'local',
                persisted: true,
            }));
            const activeId = localTabs.some(tab => tab.id === local.activeTabId)
                ? local.activeTabId
                : localTabs[0].id;

            return {
                tabs: localTabs,
                activeTabId: activeId,
                hasSavedData: local.hasSavedData,
            };
        };

        const applyTabs = (tabList, activeId) => {
            if (cancelled) return;
            setTabs(tabList);
            setActiveTabId(activeId);
            setHasInitiallyLoaded(true);
        };

        const applyLocalTabs = () => {
            const local = createLocalTabs();
            applyTabs(local.tabs, local.activeTabId);
        };

        const loadInitialSchedule = async () => {
            const hash = window.location.hash.substring(1);

            // No hash (or an invalid one): use the locally saved tabs.
            if (!hash || !initialUrlData) {
                applyLocalTabs();
                return;
            }

            setIsLoadingFromURL(true);
            try {
                if (!Array.isArray(initialUrlData.groups)) {
                    applyLocalTabs();
                    return;
                }

                // Rebuild full group data from the minimal URL payload.
                const fullGroups = await Promise.all(
                    initialUrlData.groups.map(minimalGroup =>
                        loadGroupData(minimalGroup.majorId, minimalGroup.studyPlanId, minimalGroup.group)
                    )
                );

                const urlSchedule = {
                    groups: fullGroups.filter(g => g !== null),
                    spacers: Array.isArray(initialUrlData.spacers) ? initialUrlData.spacers : [],
                    title: initialUrlData.title || DEFAULT_SCHEDULE_TITLE,
                    overlap: initialUrlData.allowOverlap === true,
                };

                // The URL hash is also written automatically for local
                // schedules. If it matches one of the saved tabs, treat it as
                // that tab; otherwise it is a shared link and becomes a new
                // in-memory tab without touching localStorage.
                const local = createLocalTabs();
                const urlComparable = buildComparableSchedule(urlSchedule);
                const matchingTab = local.tabs.find(tab =>
                    buildComparableSchedule({
                        groups: tab.groups,
                        spacers: tab.spacers,
                        title: tab.title,
                        overlap: tab.overlap,
                    }) === urlComparable
                );

                if (matchingTab) {
                    applyTabs(local.tabs, matchingTab.id);
                    return;
                }

                const sharedTab = makeTab(
                    { id: generateTabId(), ...urlSchedule },
                    { origin: 'url', persisted: false }
                );
                const nextTabs = local.hasSavedData
                    ? [...local.tabs, sharedTab]
                    : [sharedTab];

                applyTabs(nextTabs, sharedTab.id);
            } catch (error) {
                console.warn('Failed to load schedule from URL:', error);
                applyLocalTabs();
            } finally {
                if (!cancelled) setIsLoadingFromURL(false);
            }
        };

        loadInitialSchedule();

        return () => {
            cancelled = true;
        };
    }, [initialUrlData]); // Only run on mount; initialUrlData is stable

    // Keep tabs in sync with changes saved from other browser windows. Local
    // unsaved edits and in-memory shared-link tabs are preserved.
    useEffect(() => {
        if (!hasInitiallyLoaded) return;

        const relevantKeys = new Set([
            STORAGE_KEYS.scheduleTabs,
            STORAGE_KEYS.lastSchedule,
            STORAGE_KEYS.scheduleTitle,
            STORAGE_KEYS.spacers,
            STORAGE_KEYS.allowOverlap,
        ]);

        const handleStorage = (event) => {
            if (event.storageArea && event.storageArea !== localStorage) return;
            if (event.key !== null && !relevantKeys.has(event.key)) return;

            const local = readLocalTabs();
            const savedTabs = local.tabs.map(tab => makeTab(tab, {
                origin: 'local',
                persisted: true,
            }));
            const mergedTabs = mergeTabsWithSavedTabs(tabs, savedTabs);
            if (mergedTabs.length === 0) return;

            const nextActiveId = mergedTabs.some(tab => tab.id === activeTabId)
                ? activeTabId
                : (mergedTabs.some(tab => tab.id === local.activeTabId)
                    ? local.activeTabId
                    : mergedTabs[0].id);

            setTabs(mergedTabs);
            setActiveTabId(nextActiveId);
            if (pendingCloseTabId && !mergedTabs.some(tab => tab.id === pendingCloseTabId)) {
                setPendingCloseTabId(null);
            }
            setEditingSpacerId(null);
            setIsSpacerModalOpen(false);
        };

        window.addEventListener('storage', handleStorage);
        return () => window.removeEventListener('storage', handleStorage);
    }, [hasInitiallyLoaded, tabs, activeTabId, pendingCloseTabId]);

    // Manual save function to save the active tab and all tab metadata to localStorage
    const handleManualSave = () => {
        if (!activeTab) return;

        const savedSnapshot = makeScheduleSnapshot({
            groups: selectedGroups,
            spacers,
            title: scheduleTitle,
            overlap: allowOverlap,
        });
        const updatedTabs = tabs.map(tab => (
            tab.id === activeTab.id
                ? {
                    ...tab,
                    ...savedSnapshot,
                    saved: { ...savedSnapshot },
                    origin: 'local',
                    persisted: true,
                }
                : tab
        ));

        const previousValues = {};
        const values = {
            [STORAGE_KEYS.lastSchedule]: JSON.stringify(selectedGroups),
            [STORAGE_KEYS.scheduleTitle]: scheduleTitle,
            [STORAGE_KEYS.spacers]: JSON.stringify(spacers),
            [STORAGE_KEYS.allowOverlap]: JSON.stringify(allowOverlap),
        };
        const serializedTabs = serializePersistedTabs(updatedTabs, activeTab.id);
        if (serializedTabs !== null) {
            values[STORAGE_KEYS.scheduleTabs] = serializedTabs;
        }

        try {
            // Remember the old values so a partial write can be rolled back.
            Object.keys(values).forEach(key => {
                previousValues[key] = localStorage.getItem(key);
            });

            Object.entries(values).forEach(([key, value]) => {
                localStorage.setItem(key, value);
            });

            setTabs(updatedTabs);
            setSuccessAlert('Horario guardado');
            // Auto-dismiss after 3 seconds
            setTimeout(() => setSuccessAlert(null), 3000);
        } catch (error) {
            // Best-effort rollback so we never leave a half-written schedule.
            Object.entries(previousValues).forEach(([key, oldValue]) => {
                try {
                    if (oldValue === null) {
                        localStorage.removeItem(key);
                    } else {
                        localStorage.setItem(key, oldValue);
                    }
                } catch {
                    // Ignore rollback failures.
                }
            });
            console.warn('Failed to save schedule to localStorage:', error);
            setConflictAlert('Error al guardar el horario');
        }
    };

    // Warn before leaving page with unsaved changes in any tab
    useEffect(() => {
        const handleBeforeUnload = (e) => {
            if (hasAnyUnsavedChanges) {
                e.preventDefault();
                e.returnValue = ''; // Required for Chrome
                return ''; // Required for other browsers
            }
        };

        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [hasAnyUnsavedChanges]);

    // Update URL hash whenever the active schedule changes
    useEffect(() => {
        // Don't update URL while loading from URL or before initial load is complete
        if (isLoadingFromURL || !hasInitiallyLoaded) return;

        if (selectedGroups.length > 0 || spacers.length > 0) {
            try {
                const scheduleData = {
                    groups: selectedGroups,
                    spacers: spacers,
                    title: scheduleTitle,
                    allowOverlap: allowOverlap
                };
                const encodedData = encodeScheduleToURL(scheduleData);
                window.history.replaceState(null, '', `#${encodedData}`);
            } catch (error) {
                console.warn('Failed to update URL:', error);
            }
        } else {
            // Clear hash if no groups selected, preserving query params
            window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
        }
    }, [selectedGroups, spacers, scheduleTitle, allowOverlap, isLoadingFromURL, hasInitiallyLoaded]);

    const handleClearSchedule = () => {
        if (!activeTab) return;

        // Clearing removes the active tab's content but keeps the tab itself.
        const updatedActiveTab = {
            ...activeTab,
            groups: [],
            spacers: [],
            saved: {
                ...activeTab.saved,
                groups: [],
                spacers: [],
            },
        };
        const updatedTabs = tabs.map(tab => (
            tab.id === activeTab.id ? updatedActiveTab : tab
        ));

        if (activeTab.origin === 'local') {
            try {
                localStorage.removeItem(STORAGE_KEYS.lastSchedule);
            } catch (error) {
                console.warn('Failed to remove saved schedule from localStorage:', error);
            }
            try {
                localStorage.removeItem(STORAGE_KEYS.spacers);
            } catch (error) {
                console.warn('Failed to remove saved spacers from localStorage:', error);
            }
            persistTabsToStorage(updatedTabs, activeTab.id);
        }

        setTabs(updatedTabs);
        setEditingSpacerId(null);
        setIsSpacerModalOpen(false);
        setConflictAlert(null);
    };

    const handleTabSelect = (tabId) => {
        if (tabId === activeTabId || !tabs.some(tab => tab.id === tabId)) return;

        setActiveTabId(tabId);
        setConflictAlert(null);
        setShowOverlapWarning(false);
        setEditingSpacerId(null);
        setIsSpacerModalOpen(false);
        persistTabsToStorage(tabs, tabId);
    };

    const handleAddTab = () => {
        const newTab = makeTab({
            id: generateTabId(),
            title: getNextTabTitle(tabs),
            groups: [],
            spacers: [],
            overlap: false,
        });
        const updatedTabs = [...tabs, newTab];

        setTabs(updatedTabs);
        setActiveTabId(newTab.id);
        setConflictAlert(null);
        setShowOverlapWarning(false);
        setEditingSpacerId(null);
        setIsSpacerModalOpen(false);
        persistTabsToStorage(updatedTabs, newTab.id);
    };

    const performCloseTab = (tabId) => {
        const closingIndex = tabs.findIndex(tab => tab.id === tabId);
        if (closingIndex === -1) {
            setPendingCloseTabId(null);
            return;
        }
        const closingTab = tabs[closingIndex];

        let remainingTabs = tabs.filter(tab => tab.id !== tabId);
        if (remainingTabs.length === 0) {
            // Keep the app usable with a fresh empty tab when the last one closes.
            remainingTabs = [makeTab({
                id: generateTabId(),
                title: DEFAULT_SCHEDULE_TITLE,
                groups: [],
                spacers: [],
                overlap: false,
            })];
        }

        const activeStillExists = remainingTabs.some(tab => tab.id === activeTabId);
        const nextActiveTab = activeStillExists
            ? remainingTabs.find(tab => tab.id === activeTabId)
            : remainingTabs[Math.min(closingIndex, remainingTabs.length - 1)];
        const nextActiveId = nextActiveTab.id;

        if (closingTab.persisted) {
            try {
                const serialized = serializePersistedTabs(remainingTabs, nextActiveId);
                if (serialized !== null) {
                    localStorage.setItem(STORAGE_KEYS.scheduleTabs, serialized);
                } else {
                    localStorage.removeItem(STORAGE_KEYS.scheduleTabs);
                }
            } catch (error) {
                console.warn('Failed to save schedule tabs to localStorage:', error);
            }

            // Keep the single-schedule mirror in sync with the surviving saved
            // tab, or clear it when no saved tabs remain.
            const persistedRemaining = remainingTabs.filter(tab => tab.persisted);
            const activePersistedTab = persistedRemaining.find(tab => tab.id === nextActiveId);
            const mirrorTab = activePersistedTab || persistedRemaining[0] || null;
            if (mirrorTab) {
                writeLegacyScheduleMirror(mirrorTab.saved);
            } else {
                clearLegacyScheduleStorage();
            }
        } else {
            // Closing an in-memory shared tab may change which saved tab is
            // active; only update the persisted tab metadata in that case.
            try {
                if (localStorage.getItem(STORAGE_KEYS.scheduleTabs) !== null) {
                    persistTabsToStorage(remainingTabs, nextActiveId);
                }
            } catch (error) {
                console.warn('Failed to update schedule tabs in localStorage:', error);
            }
        }

        setTabs(remainingTabs);
        setActiveTabId(nextActiveId);
        setPendingCloseTabId(null);
        setConflictAlert(null);
        setShowOverlapWarning(false);
        setEditingSpacerId(null);
        setIsSpacerModalOpen(false);
    };

    const handleRequestCloseTab = (tabId) => {
        const tab = tabs.find(item => item.id === tabId);
        if (!tab) return;

        const isEmpty = tab.groups.length === 0 && tab.spacers.length === 0;
        if (isEmpty) {
            performCloseTab(tabId);
            return;
        }
        setPendingCloseTabId(tabId);
    };

    const handleCancelCloseTab = () => {
        setPendingCloseTabId(null);
    };

    const handleConfirmCloseTab = () => {
        if (!pendingCloseTabId) return;
        performCloseTab(pendingCloseTabId);
    };

    // Utility function to convert time string to minutes
    const timeToMinutes = (time) => {
        if (!time) return null;
        const [hours, minutes] = time.split(':').map(Number);
        return hours * 60 + minutes;
    };

    // Parse time string with support for both formats
    const parseTimeString = (timeStr) => {
        if (!timeStr || timeStr === 'Horario no especificado') return [null, null];

        // Handle format "HH:MM a HH:MM"
        if (timeStr.includes('a')) {
            const [startTime, endTime] = timeStr.split('a').map(t => t.trim());
            return [timeToMinutes(startTime), timeToMinutes(endTime)];
        }

        // Handle format "HH:MM - HH:MM"
        if (timeStr.includes('-')) {
            const [startTime, endTime] = timeStr.split('-').map(t => t.trim());
            return [timeToMinutes(startTime), timeToMinutes(endTime)];
        }

        return [null, null];
    };

    // Check if two time ranges overlap
    const hasTimeOverlap = (start1, end1, start2, end2) => {
        return start1 < end2 && start2 < end1;
    };

    // Check if a new group conflicts with existing selected groups
    const checkConflicts = (newGroup) => {
        if (allowOverlap) return null; // Skip conflict checking if overlaps are allowed

        const newSlots = [];

        // Handle multiple professor schedules
        newGroup.professor.horarios?.forEach(schedule => {
            const [profStart, profEnd] = parseTimeString(schedule.horario);
            const profDays = schedule.dias || [];

            if (profStart !== null && profEnd !== null) {
                profDays.forEach(day => {
                    newSlots.push({ day, start: profStart, end: profEnd });
                });
            }
        });

        // Handle assistants
        newGroup.assistants?.forEach(assistant => {
            if (!assistant.horario || !assistant.dias || assistant.dias.length === 0) return;

            const [astStart, astEnd] = parseTimeString(assistant.horario);
            const assistantDays = assistant.dias || [];

            if (astStart !== null && astEnd !== null) {
                assistantDays.forEach(day => {
                    newSlots.push({ day, start: astStart, end: astEnd });
                });
            }
        });

        // Check against existing groups
        for (const existingGroup of selectedGroups) {
            if (existingGroup.semester === newGroup.semester &&
                existingGroup.subject === newGroup.subject &&
                existingGroup.group === newGroup.group) {
                continue;
            }

            const existingSlots = [];

            // Handle multiple professor schedules for existing groups
            existingGroup.professor.horarios?.forEach(schedule => {
                const [existingProfStart, existingProfEnd] = parseTimeString(schedule.horario);
                const existingProfDays = schedule.dias || [];

                if (existingProfStart !== null && existingProfEnd !== null) {
                    existingProfDays.forEach(day => {
                        existingSlots.push({ day, start: existingProfStart, end: existingProfEnd });
                    });
                }
            });

            // Handle existing assistants
            existingGroup.assistants?.forEach(assistant => {
                if (!assistant.horario || !assistant.dias || assistant.dias.length === 0) return;

                const [start, end] = parseTimeString(assistant.horario);
                const assistantDays = assistant.dias || [];

                if (start !== null && end !== null) {
                    assistantDays.forEach(day => {
                        existingSlots.push({ day, start, end });
                    });
                }
            });

            // Check for conflicts
            for (const newSlot of newSlots) {
                for (const existingSlot of existingSlots) {
                    if (newSlot.day === existingSlot.day &&
                        hasTimeOverlap(newSlot.start, newSlot.end, existingSlot.start, existingSlot.end)) {
                        return {
                            conflictWith: existingGroup,
                            day: newSlot.day,
                            newTime: `${Math.floor(newSlot.start / 60)}:${String(newSlot.start % 60).padStart(2, '0')} - ${Math.floor(newSlot.end / 60)}:${String(newSlot.end % 60).padStart(2, '0')}`,
                            existingTime: `${Math.floor(existingSlot.start / 60)}:${String(existingSlot.start % 60).padStart(2, '0')} - ${Math.floor(existingSlot.end / 60)}:${String(existingSlot.end % 60).padStart(2, '0')}`
                        };
                    }
                }
            }
        }

        // Check against spacers
        for (const spacer of spacers) {
            // Handle both old format (single schedule) and new format (multiple schedules)
            const spacerSchedules = spacer.schedules || [{ days: spacer.days, startTime: spacer.startTime, endTime: spacer.endTime }];

            for (const spacerSched of spacerSchedules) {
                const spacerStart = timeToMinutes(spacerSched.startTime);
                const spacerEnd = timeToMinutes(spacerSched.endTime);

                for (const newSlot of newSlots) {
                    for (const spacerDayId of spacerSched.days) {
                        const spacerDay = DAY_MAP_SHORT_TO_LONG[spacerDayId];
                        if (newSlot.day === spacerDay &&
                            hasTimeOverlap(newSlot.start, newSlot.end, spacerStart, spacerEnd)) {
                            return {
                                conflictWith: { subject: spacer.name, group: '(Actividad Personal)' },
                                day: newSlot.day,
                                newTime: `${Math.floor(newSlot.start / 60)}:${String(newSlot.start % 60).padStart(2, '0')} - ${Math.floor(newSlot.end / 60)}:${String(newSlot.end % 60).padStart(2, '0')}`,
                                existingTime: spacerSched.startTime + ' - ' + spacerSched.endTime
                            };
                        }
                    }
                }
            }
        }

        return null;
    };

    // Check if any currently selected groups have overlapping schedules
    const hasOverlappingGroups = () => {
        // Array to track all time slots
        const allSlots = [];

        // Collect all time slots from all selected groups
        for (const group of selectedGroups) {
            // Handle professor schedules
            group.professor.horarios?.forEach(schedule => {
                const [profStart, profEnd] = parseTimeString(schedule.horario);
                const profDays = schedule.dias || [];

                if (profStart !== null && profEnd !== null) {
                    profDays.forEach(day => {
                        allSlots.push({
                            day,
                            start: profStart,
                            end: profEnd,
                            groupId: `${group.subject}-${group.group}`, // Unique identifier for the group
                            group: `${group.subject} (${group.group})`
                        });
                    });
                }
            });

            // Handle assistants' schedules
            group.assistants?.forEach(assistant => {
                if (!assistant.horario || !assistant.dias || assistant.dias.length === 0) return;

                const [astStart, astEnd] = parseTimeString(assistant.horario);
                const assistantDays = assistant.dias || [];

                if (astStart !== null && astEnd !== null) {
                    assistantDays.forEach(day => {
                        allSlots.push({
                            day,
                            start: astStart,
                            end: astEnd,
                            groupId: `${group.subject}-${group.group}`, // Same identifier for professor and assistants
                            group: `${group.subject} (${group.group}) - Ayudantía`
                        });
                    });
                }
            });
        }

        // Check for overlaps between DIFFERENT groups only
        for (let i = 0; i < allSlots.length; i++) {
            for (let j = i + 1; j < allSlots.length; j++) {
                const slotA = allSlots[i];
                const slotB = allSlots[j];

                // Only check overlaps between different groups
                if (slotA.groupId !== slotB.groupId &&
                    slotA.day === slotB.day &&
                    hasTimeOverlap(slotA.start, slotA.end, slotB.start, slotB.end)) {
                    return true;
                }
            }
        }

        // Check for overlaps between groups and spacers
        for (const spacer of spacers) {
            // Handle both old format (single schedule) and new format (multiple schedules)
            const spacerSchedules = spacer.schedules || [{ days: spacer.days, startTime: spacer.startTime, endTime: spacer.endTime }];

            for (const spacerSched of spacerSchedules) {
                const spacerStart = timeToMinutes(spacerSched.startTime);
                const spacerEnd = timeToMinutes(spacerSched.endTime);

                for (const slot of allSlots) {
                    for (const spacerDayId of spacerSched.days) {
                        const spacerDay = DAY_MAP_SHORT_TO_LONG[spacerDayId];
                        if (slot.day === spacerDay &&
                            hasTimeOverlap(slot.start, slot.end, spacerStart, spacerEnd)) {
                            return true;
                        }
                    }
                }
            }
        }

        // Check for overlaps between spacers
        for (let i = 0; i < spacers.length; i++) {
            for (let j = i + 1; j < spacers.length; j++) {
                const spacerA = spacers[i];
                const spacerB = spacers[j];

                const schedulesA = spacerA.schedules || [{ days: spacerA.days, startTime: spacerA.startTime, endTime: spacerA.endTime }];
                const schedulesB = spacerB.schedules || [{ days: spacerB.days, startTime: spacerB.startTime, endTime: spacerB.endTime }];

                for (const schedA of schedulesA) {
                    for (const schedB of schedulesB) {
                        const startA = timeToMinutes(schedA.startTime);
                        const endA = timeToMinutes(schedA.endTime);
                        const startB = timeToMinutes(schedB.startTime);
                        const endB = timeToMinutes(schedB.endTime);

                        for (const dayA of schedA.days) {
                            for (const dayB of schedB.days) {
                                if (dayA === dayB && hasTimeOverlap(startA, endA, startB, endB)) {
                                    return true;
                                }
                            }
                        }
                    }
                }
            }
        }

        return false;
    };

    // Handle group selection
    const handleGroupSelect = (semester, subject, group, groupData, majorId = 'cs', studyPlanId = null) => {
        if (!activeTab) return;
        const isSelected = selectedGroups.some(g =>
            g.semester === semester &&
            g.subject === subject &&
            g.group === group
        );

        if (isSelected) {
            const updatedGroups = selectedGroups.filter(g =>
                !(g.semester === semester &&
                    g.subject === subject &&
                    g.group === group)
            );
            const shouldForgetSaved = updatedGroups.length === 0;
            const updatedActiveTab = {
                ...activeTab,
                groups: updatedGroups,
                ...(shouldForgetSaved
                    ? { saved: { ...activeTab.saved, groups: [] } }
                    : {}),
            };
            const updatedTabs = tabs.map(tab => (
                tab.id === activeTab.id ? updatedActiveTab : tab
            ));

            if (shouldForgetSaved && activeTab.origin === 'local') {
                try {
                    localStorage.removeItem(STORAGE_KEYS.lastSchedule);
                } catch (error) {
                    console.warn('Failed to remove saved schedule from localStorage:', error);
                }
                persistTabsToStorage(updatedTabs, activeTab.id);
            }

            setTabs(updatedTabs);
            setConflictAlert(null);
            return;
        }

        // Check if there's already a group from the same subject
        const sameSubjectGroup = selectedGroups.find(g => g.subject === subject);
        if (sameSubjectGroup) {
            setConflictAlert(`Ya tienes seleccionado el grupo ${sameSubjectGroup.group} de la materia ${subject}. No puedes seleccionar múltiples grupos de la misma materia.`);
            return;
        }

        // Add majorId, studyPlanId, and presentacion to the new group object
        const newGroup = {
            semester,
            subject,
            group,
            professor: {
                ...groupData.profesor,
                horarios: groupData.profesor.horarios || []
            },
            assistants: groupData.ayudantes,
            salon: groupData.salon || null,
            modalidad: groupData.modalidad || null,
            presentacion: groupData.presentacion || null, // Add presentation link
            majorId, // Store the majorId (could be composite like "biology-1997")
            studyPlanId // Store the study plan separately if applicable
        };

        // Only check for conflicts if overlap is not allowed
        if (!allowOverlap) {
            const conflict = checkConflicts(newGroup);
            if (conflict) {
                const message = `No se puede agregar ${subject} (Grupo ${group}) porque se traslapa con ${conflict.conflictWith.subject} (Grupo ${conflict.conflictWith.group}).`;
                setConflictAlert(message);
                return;
            }
        }

        setTabs(tabs.map(tab => (
            tab.id === activeTab.id
                ? { ...tab, groups: [...tab.groups, newGroup] }
                : tab
        )));
        setConflictAlert(null);
    };

    const handleSaveSchedule = (title) => {
        setTimeout(() => {
            saveScheduleAsPng(exportRef, title);
            setShowSavePopup(true);
        }, 100);
    };

    const handleTitleChange = (newTitle) => {
        if (!activeTab) return;
        setTabs(tabs.map(tab => (
            tab.id === activeTab.id ? { ...tab, title: newTitle } : tab
        )));
    };

    const handleSpacerSave = (spacer) => {
        if (!activeTab) return null;

        // Check for conflicts if overlap is not allowed
        if (!allowOverlap) {
            const conflict = checkSpacerConflicts(spacer);
            if (conflict) {
                // Don't close modal, show error through the modal
                return conflict;
            }
        }

        const existingIndex = spacers.findIndex(s => s.id === spacer.id);
        let updatedSpacers;
        if (existingIndex >= 0) {
            // Update existing spacer
            updatedSpacers = [...spacers];
            updatedSpacers[existingIndex] = spacer;
        } else {
            // Add new spacer
            updatedSpacers = [...spacers, spacer];
        }

        setTabs(tabs.map(tab => (
            tab.id === activeTab.id ? { ...tab, spacers: updatedSpacers } : tab
        )));
        return null; // No conflict
    };

    const checkSpacerConflicts = (newSpacer) => {
        const newSpacerSchedules = newSpacer.schedules || [{ days: newSpacer.days, startTime: newSpacer.startTime, endTime: newSpacer.endTime }];

        // Check against all selected groups
        for (const group of selectedGroups) {
            // Check professor schedules
            for (const schedule of (group.professor.horarios || [])) {
                const [profStart, profEnd] = parseTimeString(schedule.horario);
                const profDays = schedule.dias || [];

                if (profStart !== null && profEnd !== null) {
                    for (const scheduleDay of profDays) {
                        for (const spacerSched of newSpacerSchedules) {
                            const spacerStart = timeToMinutes(spacerSched.startTime);
                            const spacerEnd = timeToMinutes(spacerSched.endTime);

                            for (const spacerDayId of spacerSched.days) {
                                const spacerDay = DAY_MAP_SHORT_TO_LONG[spacerDayId];
                                if (spacerDay === scheduleDay && hasTimeOverlap(spacerStart, spacerEnd, profStart, profEnd)) {
                                    return `El espacio "${newSpacer.name}" se superpone con ${group.subject} (${group.group}) el día ${scheduleDay}`;
                                }
                            }
                        }
                    }
                }
            }

            // Check assistant schedules
            for (const assistant of (group.assistants || [])) {
                if (!assistant.horario || !assistant.dias) continue;

                const [astStart, astEnd] = parseTimeString(assistant.horario);
                const assistantDays = assistant.dias || [];

                if (astStart !== null && astEnd !== null) {
                    for (const scheduleDay of assistantDays) {
                        for (const spacerSched of newSpacerSchedules) {
                            const spacerStart = timeToMinutes(spacerSched.startTime);
                            const spacerEnd = timeToMinutes(spacerSched.endTime);

                            for (const spacerDayId of spacerSched.days) {
                                const spacerDay = DAY_MAP_SHORT_TO_LONG[spacerDayId];
                                if (spacerDay === scheduleDay && hasTimeOverlap(spacerStart, spacerEnd, astStart, astEnd)) {
                                    return `El espacio "${newSpacer.name}" se superpone con ${group.subject} (${group.group}) - Ayudantía el día ${scheduleDay}`;
                                }
                            }
                        }
                    }
                }
            }
        }

        // Check against other spacers (excluding itself if editing)
        for (const existingSpacer of spacers) {
            if (existingSpacer.id === newSpacer.id) continue; // Skip self when editing

            const existingSchedules = existingSpacer.schedules || [{ days: existingSpacer.days, startTime: existingSpacer.startTime, endTime: existingSpacer.endTime }];

            for (const existingSched of existingSchedules) {
                const existingStart = timeToMinutes(existingSched.startTime);
                const existingEnd = timeToMinutes(existingSched.endTime);

                for (const newSched of newSpacerSchedules) {
                    const newStart = timeToMinutes(newSched.startTime);
                    const newEnd = timeToMinutes(newSched.endTime);

                    for (const existingDayId of existingSched.days) {
                        for (const newDayId of newSched.days) {
                            if (existingDayId === newDayId && hasTimeOverlap(newStart, newEnd, existingStart, existingEnd)) {
                                return `El espacio "${newSpacer.name}" se superpone con otro espacio "${existingSpacer.name}" el día ${DAY_MAP_SHORT_TO_FULL[existingDayId]}`;
                            }
                        }
                    }
                }
            }
        }

        return null; // No conflicts
    };

    const handleSpacerDelete = (spacerId) => {
        if (!activeTab) return;

        const updatedSpacers = spacers.filter(s => s.id !== spacerId);
        const shouldForgetSaved = updatedSpacers.length === 0;
        const updatedActiveTab = {
            ...activeTab,
            spacers: updatedSpacers,
            ...(shouldForgetSaved
                ? { saved: { ...activeTab.saved, spacers: [] } }
                : {}),
        };
        const updatedTabs = tabs.map(tab => (
            tab.id === activeTab.id ? updatedActiveTab : tab
        ));

        if (shouldForgetSaved && activeTab.origin === 'local') {
            try {
                localStorage.removeItem(STORAGE_KEYS.spacers);
            } catch (error) {
                console.warn('Failed to remove saved spacers from localStorage:', error);
            }
            persistTabsToStorage(updatedTabs, activeTab.id);
        }

        setTabs(updatedTabs);
    };

    const handleEditSpacer = (spacerId) => {
        setEditingSpacerId(spacerId);
        setIsSpacerModalOpen(true);
    };

    const handleSpacerModalSave = (spacer) => {
        const error = handleSpacerSave(spacer);
        if (!error) {
            setEditingSpacerId(null);
        }
        return error;
    };

    const handleSpacerModalClose = () => {
        setEditingSpacerId(null);
        setIsSpacerModalOpen(false);
    };

    // Handle toggle change
    const handleToggleOverlap = (e) => {
        if (!activeTab) return;
        const newValue = e.target.checked;

        // If turning off overlap and we have overlapping groups
        if (!newValue && hasOverlappingGroups()) {
            setShowOverlapWarning(true);
        } else {
            setTabs(tabs.map(tab => (
                tab.id === activeTab.id ? { ...tab, overlap: newValue } : tab
            )));
        }
    };

    // Confirm turning off overlap and remove conflicting subjects
    const handleConfirmDisableOverlap = () => {
        if (!activeTab) return;
        // First, create a list of non-conflicting groups and spacers to keep
        const groupsToKeep = [];
        const spacersToKeep = [];
        const conflicts = new Set();

        const getGroupSlots = (group) => {
            const slots = [];

            // Add professor slots
            group.professor.horarios?.forEach(schedule => {
                const [start, end] = parseTimeString(schedule.horario) || [null, null];
                if (start === null || end === null) return;

                (schedule.dias || []).forEach(day => {
                    slots.push({ day, start, end });
                });
            });

            // Add assistant slots
            group.assistants?.forEach(assistant => {
                if (!assistant.horario || !assistant.dias) return;
                const [start, end] = parseTimeString(assistant.horario) || [null, null];
                if (start === null || end === null) return;

                assistant.dias.forEach(day => {
                    slots.push({ day, start, end });
                });
            });

            return slots;
        };

        const getSpacerSlots = (spacer) => {
            const slots = [];

            getSpacerSchedules(spacer).forEach(schedule => {
                const start = timeToMinutes(schedule.startTime);
                const end = timeToMinutes(schedule.endTime);
                if (start === null || end === null) return;

                (schedule.days || []).forEach(dayId => {
                    const day = DAY_MAP_SHORT_TO_LONG[dayId];
                    if (day) slots.push({ day, start, end });
                });
            });

            return slots;
        };

        const slotsConflict = (slotsA, slotsB) => {
            for (const slotA of slotsA) {
                for (const slotB of slotsB) {
                    if (slotA.day === slotB.day &&
                        hasTimeOverlap(slotA.start, slotA.end, slotB.start, slotB.end)) {
                        return true;
                    }
                }
            }
            return false;
        };

        // Function to check if a group conflicts with any kept group or spacer
        const hasConflict = (group) => {
            const groupSlots = getGroupSlots(group);

            for (const existingGroup of groupsToKeep) {
                if (slotsConflict(groupSlots, getGroupSlots(existingGroup))) {
                    return true;
                }
            }

            for (const spacer of spacersToKeep) {
                if (slotsConflict(groupSlots, getSpacerSlots(spacer))) {
                    return true;
                }
            }

            return false;
        };

        // Function to check if a spacer conflicts with kept groups or spacers
        const spacerHasConflict = (spacer) => {
            const spacerSlots = getSpacerSlots(spacer);

            for (const group of groupsToKeep) {
                if (slotsConflict(spacerSlots, getGroupSlots(group))) {
                    return true;
                }
            }

            for (const existingSpacer of spacersToKeep) {
                if (slotsConflict(spacerSlots, getSpacerSlots(existingSpacer))) {
                    return true;
                }
            }

            return false;
        };

        // Process each group
        for (const group of selectedGroups) {
            if (hasConflict(group)) {
                conflicts.add(`${group.subject} (Grupo ${group.group})`);
            } else {
                groupsToKeep.push(group);
            }
        }

        // Process each spacer
        for (const spacer of spacers) {
            if (spacerHasConflict(spacer)) {
                conflicts.add(`${spacer.name} (Actividad Personal)`);
            } else {
                spacersToKeep.push(spacer);
            }
        }

        // Update the active tab, resetting saved baselines when a whole
        // collection was removed so it does not come back on reload.
        const updatedActiveTab = {
            ...activeTab,
            groups: groupsToKeep,
            spacers: spacersToKeep,
            overlap: false,
            saved: {
                ...activeTab.saved,
                ...(groupsToKeep.length === 0 ? { groups: [] } : {}),
                ...(spacersToKeep.length === 0 ? { spacers: [] } : {}),
            },
        };
        const updatedTabs = tabs.map(tab => (
            tab.id === activeTab.id ? updatedActiveTab : tab
        ));

        if (activeTab.origin === 'local') {
            if (groupsToKeep.length === 0) {
                try {
                    localStorage.removeItem(STORAGE_KEYS.lastSchedule);
                } catch (error) {
                    console.warn('Failed to remove saved schedule from localStorage:', error);
                }
            }
            if (spacersToKeep.length === 0) {
                try {
                    localStorage.removeItem(STORAGE_KEYS.spacers);
                } catch (error) {
                    console.warn('Failed to remove saved spacers from localStorage:', error);
                }
            }
            if (groupsToKeep.length === 0 || spacersToKeep.length === 0) {
                persistTabsToStorage(updatedTabs, activeTab.id);
            }
        }

        setTabs(updatedTabs);
        setShowOverlapWarning(false);

        // Show alert with removed groups
        if (conflicts.size > 0) {
            const removedGroups = Array.from(conflicts).join(', ');
            setConflictAlert(`Se han eliminado las siguientes materias debido a traslapes: ${removedGroups}`);
        }
    };

    return (
        <MajorProvider>
            <div className="flex h-[100dvh] w-full overflow-hidden">
                {conflictAlert && (
                    <CustomAlert
                        message={conflictAlert}
                        onClose={() => setConflictAlert(null)}
                    />
                )}
                {successAlert && (
                    <SuccessAlert
                        message={successAlert}
                        onClose={() => setSuccessAlert(null)}
                    />
                )}
                {pendingCloseTab && (
                    <div
                        className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[70] p-3"
                        onClick={handleCancelCloseTab}
                    >
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="close-tab-dialog-title"
                            className="bg-gray-800 rounded-lg shadow-xl w-full max-w-md border border-gray-700"
                            onClick={(event) => event.stopPropagation()}
                        >
                            <div className="p-4 sm:p-6 border-b border-gray-700">
                                <h2
                                    id="close-tab-dialog-title"
                                    className="text-lg sm:text-xl font-semibold text-gray-100"
                                >
                                    Cerrar horario
                                </h2>
                            </div>
                            <div className="p-4 sm:p-6">
                                <p className="text-gray-300 text-sm mb-6">
                                    ¿Estás seguro de que quieres cerrar el horario{" "}
                                    &quot;{pendingCloseTab.title || DEFAULT_SCHEDULE_TITLE}&quot;?{" "}
                                    {SCHEDULE_DELETE_WARNING}
                                </p>
                                <div className="flex gap-3">
                                    <button
                                        onClick={handleCancelCloseTab}
                                        className="flex-1 bg-gray-700 hover:bg-gray-600 text-white py-2 px-4 rounded-lg transition-colors"
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        onClick={handleConfirmCloseTab}
                                        className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 px-4 rounded-lg transition-colors"
                                    >
                                        Cerrar
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
                {showOverlapWarning && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[60]">
                        <div className="bg-gray-800 rounded-lg p-6 max-w-md mx-4 border border-gray-700 shadow-xl">
                            <h3 className="text-xl font-semibold text-red-400 mb-3">¡Atención!</h3>
                            <p className="text-gray-300 mb-4">
                                Tienes materias que se traslapan. Si desactivas esta opción tendrás que volver a elegirlas.
                            </p>
                            <div className="flex space-x-3">
                                <button
                                    onClick={() => setShowOverlapWarning(false)}
                                    className="flex-1 bg-gray-700 hover:bg-gray-600 text-white py-2 px-4 rounded"
                                >
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleConfirmDisableOverlap}
                                    className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 px-4 rounded"
                                >
                                    Continuar
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                <ResponsiveDisplay
                    scheduleSelectorPanel={
                        <ScheduleSelector
                            onGroupSelect={handleGroupSelect}
                            selectedGroups={selectedGroups}
                            onSpacerSave={handleSpacerSave}
                            onRevealGroup={(fn) => {
                                revealGroupRef.current = (majorId, studyPlanId, semester, subject, group) => {
                                    // Uncollapse left panel if collapsed (desktop only)
                                    let wasCollapsed = false;
                                    if (uncollapseLeftPanelRef.current) {
                                        wasCollapsed = uncollapseLeftPanelRef.current();
                                    }

                                    if (wasCollapsed) {
                                        // Wait for panel to expand and component to fully render
                                        // Use requestAnimationFrame to wait for browser to complete rendering
                                        requestAnimationFrame(() => {
                                            requestAnimationFrame(() => {
                                                // Double RAF ensures layout is complete
                                                setTimeout(() => {
                                                    fn(majorId, studyPlanId, semester, subject, group);
                                                }, 100);
                                            });
                                        });
                                    } else {
                                        // Panel already expanded, reveal immediately
                                        fn(majorId, studyPlanId, semester, subject, group);
                                    }
                                };
                            }}
                        />
                    }
                    scheduleViewerPanel={
                        <ScheduleViewer
                            selectedGroups={selectedGroups}
                            spacers={spacers}
                            onRemoveGroup={handleGroupSelect}
                            onEditSpacer={handleEditSpacer}
                            scheduleName={scheduleTitle}
                            onRevealGroup={(majorId, studyPlanId, semester, subject, group) => {
                                // Open mobile menu if on mobile
                                if (openMobileMenuRef.current) {
                                    openMobileMenuRef.current();
                                    // Wait for menu to open before scrolling
                                    setTimeout(() => {
                                        if (revealGroupRef.current) {
                                            revealGroupRef.current(majorId, studyPlanId, semester, subject, group);
                                        }
                                    }, 300);
                                } else {
                                    // Desktop - reveal immediately
                                    if (revealGroupRef.current) {
                                        revealGroupRef.current(majorId, studyPlanId, semester, subject, group);
                                    }
                                }
                            }}
                        />
                    }
                    selectedGroupsPanel={
                        <SelectedGroupsPanel
                            selectedGroups={selectedGroups}
                            spacers={spacers}
                            onRemoveGroup={handleGroupSelect}
                            onSaveSchedule={handleSaveSchedule}
                            onManualSave={handleManualSave}
                            onClearSchedule={handleClearSchedule}
                            setShowSavePopup={setShowSavePopup}
                            scheduleTitle={scheduleTitle}
                            onTitleChange={handleTitleChange}
                            onRevealGroup={(majorId, studyPlanId, semester, subject, group) => {
                                // Open mobile menu if on mobile
                                if (openMobileMenuRef.current) {
                                    // Close right panel first
                                    if (closeRightPanelRef.current) {
                                        closeRightPanelRef.current();
                                    }
                                    openMobileMenuRef.current();
                                    // Wait for menu to open before scrolling
                                    setTimeout(() => {
                                        if (revealGroupRef.current) {
                                            revealGroupRef.current(majorId, studyPlanId, semester, subject, group);
                                        }
                                    }, 300);
                                } else {
                                    // Desktop - reveal immediately
                                    if (revealGroupRef.current) {
                                        revealGroupRef.current(majorId, studyPlanId, semester, subject, group);
                                    }
                                }
                            }}
                        />
                    }
                    overlapTogglePanel={
                        <OverlapToggle
                            checked={allowOverlap}
                            onChange={handleToggleOverlap}
                        />
                    }
                    scheduleTabsPanel={
                        <ScheduleTabs
                            tabs={tabs}
                            activeTabId={activeTabId}
                            onSelectTab={handleTabSelect}
                            onAddTab={handleAddTab}
                            onRequestCloseTab={handleRequestCloseTab}
                            isTabDirty={isTabDirty}
                        />
                    }
                    scheduleRef={scheduleRef}
                    onOpenMobileMenu={(fn) => { openMobileMenuRef.current = fn; }}
                    onUncollapseLeftPanel={(fn) => { uncollapseLeftPanelRef.current = fn; }}
                    onCloseRightPanel={(fn) => { closeRightPanelRef.current = fn; }}
                />

                <ExportLayout
                    ref={exportRef}
                    selectedGroups={selectedGroups}
                    spacers={spacers}
                    schedule={
                        <ScheduleViewer
                            selectedGroups={selectedGroups}
                            spacers={spacers}
                            scheduleName={scheduleTitle}
                            isExport={true}
                        />
                    }
                />

                {/* Spacer Modal for editing from schedule */}
                <SpacerModal
                    isOpen={isSpacerModalOpen}
                    onClose={handleSpacerModalClose}
                    onSave={handleSpacerModalSave}
                    onDelete={handleSpacerDelete}
                    editingSpacer={editingSpacerId ? spacers.find(s => s.id === editingSpacerId) : null}
                />

                {showSavePopup && (
                    <SavePopup onClose={() => setShowSavePopup(false)} />
                )}
            </div>
        </MajorProvider>
    );
};

export default Display;