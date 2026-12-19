import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Buffer } from 'node:buffer';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import Display from './Display';
import cienciasComputacion from '../data/ciencias-computacion.json';
import { encodeScheduleToURL, decodeScheduleFromURL } from '../utils/urlEncoder';

vi.mock('../services/professorRatingService', () => ({
    professorRatingService: {
        getProfessorRating: vi.fn().mockResolvedValue(null),
        loadStaticRatings: vi.fn().mockResolvedValue({ ratings: {} }),
        getProfessorRatingSync: vi.fn().mockReturnValue(null),
    },
}));

const findGroupInData = (groupId) => {
    for (const [semester, subjects] of Object.entries(cienciasComputacion)) {
        for (const [subject, groups] of Object.entries(subjects)) {
            if (groups[groupId]) {
                return { semester, subject, groupData: groups[groupId] };
            }
        }
    }
    throw new Error(`Group ${groupId} not found in test data`);
};

const minimalGroup = (groupId = '4000') => ({
    majorId: 'cs',
    studyPlanId: null,
    group: groupId,
});

const makeGroup = (groupId = '4000') => {
    const { semester, subject, groupData } = findGroupInData(groupId);
    return {
        semester,
        subject,
        group: groupId,
        professor: {
            ...groupData.profesor,
            horarios: groupData.profesor.horarios || [],
        },
        assistants: groupData.ayudantes || [],
        salon: groupData.salon || null,
        modalidad: groupData.modalidad || null,
        presentacion: groupData.presentacion || null,
        majorId: 'cs',
        studyPlanId: null,
    };
};

const makeSpacer = (overrides = {}) => ({
    id: 'spacer-test-1',
    type: 'spacer',
    name: 'Gym',
    color: 'bg-blue-700/50',
    schedules: [
        {
            days: ['L', 'M', 'I', 'J', 'V', 'S'],
            startTime: '07:00',
            endTime: '08:00',
            location: '',
        },
    ],
    days: ['L', 'M', 'I', 'J', 'V', 'S'],
    startTime: '07:00',
    endTime: '08:00',
    location: '',
    ...overrides,
});

const seedLocalStorage = ({
    groups = [],
    spacers = [],
    title = 'Mi horario',
    allowOverlap = false,
} = {}) => {
    localStorage.setItem('lastSchedule', JSON.stringify(groups));
    localStorage.setItem('spacers', JSON.stringify(spacers));
    localStorage.setItem('scheduleTitle', title);
    localStorage.setItem('allowOverlap', JSON.stringify(allowOverlap));
};

const getStored = () => ({
    lastSchedule: localStorage.getItem('lastSchedule'),
    spacers: localStorage.getItem('spacers'),
    scheduleTitle: localStorage.getItem('scheduleTitle'),
    allowOverlap: localStorage.getItem('allowOverlap'),
});

const isDirty = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
};

const expectDirty = async (expected) => {
    await waitFor(() => {
        expect(isDirty()).toBe(expected);
    });
};

const setUrlHash = (hash = '') => {
    window.history.replaceState(null, '', hash ? `/#${hash}` : '/');
};

const decodeCurrentHash = () => decodeScheduleFromURL(window.location.hash.slice(1));

const isInsideHiddenExportLayout = (element) => {
    let node = element;
    while (node) {
        if (node.style?.visibility === 'hidden') return true;
        node = node.parentElement;
    }
    return false;
};

beforeEach(() => {
    localStorage.clear();
    setUrlHash('');
});

describe('Display initial load and dirty tracking', () => {
    it('loads an empty schedule cleanly without writing storage or URL hash', () => {
        render(<Display />);

        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();
        expect(screen.queryByTitle('Limpiar todas las materias')).not.toBeInTheDocument();
        expect(isDirty()).toBe(false);
        expect(window.location.hash).toBe('');
        expect(getStored()).toEqual({
            lastSchedule: null,
            spacers: null,
            scheduleTitle: null,
            allowOverlap: null,
        });
    });

    it('loads the local saved schedule, spacers, title, and overlap setting', async () => {
        const group = makeGroup('4000');
        const spacer = makeSpacer({ name: 'Gym' });
        seedLocalStorage({
            groups: [group],
            spacers: [spacer],
            title: 'My Local',
            allowOverlap: true,
        });
        const storedBefore = getStored();

        render(<Display />);

        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2, name: 'My Local' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();
        expect(screen.getAllByText('Gym').length).toBeGreaterThan(0);
        expect(screen.getByRole('checkbox')).toBeChecked();
        await expectDirty(false);
        expect(getStored()).toEqual(storedBefore);

        await waitFor(() => {
            expect(window.location.hash.length).toBeGreaterThan(1);
        });
        const decoded = decodeCurrentHash();
        expect(decoded.title).toBe('My Local');
        expect(decoded.allowOverlap).toBe(true);
        expect(decoded.groups).toEqual([{ majorId: 'cs', studyPlanId: null, group: '4000' }]);
        expect(decoded.spacers).toHaveLength(1);
        expect(decoded.spacers[0].name).toBe('Gym');
    });

    it('falls back to the local schedule for an invalid URL hash', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        const group = makeGroup('4000');
        seedLocalStorage({ groups: [group], title: 'My Local' });
        const storedBefore = getStored();
        setUrlHash(btoa('not valid json'));

        render(<Display />);

        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2, name: 'My Local' })).toBeInTheDocument();
        await expectDirty(false);
        expect(getStored()).toEqual(storedBefore);

        await waitFor(() => {
            expect(decodeCurrentHash()?.title).toBe('My Local');
        });
        consoleError.mockRestore();
    });

    it('recovers safely from corrupted localStorage data', () => {
        localStorage.setItem('lastSchedule', '{"not":"array"}');
        localStorage.setItem('spacers', 'not-json');
        localStorage.setItem('scheduleTitle', '');
        localStorage.setItem('allowOverlap', 'not-a-boolean');
        const storedBefore = getStored();

        render(<Display />);

        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2, name: 'Mi horario' })).toBeInTheDocument();
        expect(isDirty()).toBe(false);
        expect(getStored()).toEqual(storedBefore);
    });

    it('shows the leave prompt only when the state differs from the saved baseline', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'My Local',
            allowOverlap: false,
        });

        render(<Display />);
        await expectDirty(false);

        // Turning overlap on is a change...
        fireEvent.click(screen.getByRole('checkbox'));
        await expectDirty(true);

        // ...and turning it back off returns to the baseline without saving.
        fireEvent.click(screen.getByRole('checkbox'));
        await expectDirty(false);

        expect(localStorage.getItem('allowOverlap')).toBe('false');
    });
});

describe('Display URL hash loading', () => {
    it('treats a shared URL as authoritative and never writes to localStorage', async () => {
        const localGroup = makeGroup('4000');
        const sharedGroup = minimalGroup('4001');
        const localSpacer = makeSpacer({ name: 'Local Gym' });
        const sharedSpacer = makeSpacer({ id: 'shared-spacer', name: 'Shared Gym' });
        seedLocalStorage({
            groups: [localGroup],
            spacers: [localSpacer],
            title: 'My Local',
            allowOverlap: false,
        });
        const storedBefore = getStored();
        const sharedHash = encodeScheduleToURL({
            title: 'Shared Title',
            allowOverlap: true,
            groups: [sharedGroup],
            spacers: [sharedSpacer],
        });
        setUrlHash(sharedHash);

        render(<Display />);

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('heading', { level: 2, name: 'Shared Title' })).toBeInTheDocument();
        expect(screen.queryByRole('heading', { level: 2, name: 'My Local' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grupo 4001' })).toBeInTheDocument();
        expect(screen.getAllByText('Shared Gym').length).toBeGreaterThan(0);
        expect(screen.queryByText('Local Gym')).not.toBeInTheDocument();
        expect(screen.getByRole('checkbox')).toBeChecked();
        await expectDirty(false);
        expect(getStored()).toEqual(storedBefore);

        const decoded = decodeCurrentHash();
        expect(decoded.title).toBe('Shared Title');
        expect(decoded.allowOverlap).toBe(true);
        expect(decoded.groups).toEqual([{ majorId: 'cs', studyPlanId: null, group: '4001' }]);
        expect(decoded.spacers[0].name).toBe('Shared Gym');
    });

    it('loads legacy-format spacers from a URL hash', async () => {
        const legacyPayload = {
            t: 'Legacy URL',
            o: 0,
            g: [['cs', null, '4000']],
            s: [['Comida', 'LV', '13:00', '14:00', 'bg-green-700/50', 'Cafetería']],
        };
        setUrlHash(Buffer.from(JSON.stringify(legacyPayload), 'utf8').toString('base64url'));

        render(<Display />);

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('heading', { level: 2, name: 'Legacy URL' })).toBeInTheDocument();
        expect(screen.getAllByText('Comida').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Cafetería').length).toBeGreaterThan(0);
        await expectDirty(false);
        expect(getStored()).toEqual({
            lastSchedule: null,
            spacers: null,
            scheduleTitle: null,
            allowOverlap: null,
        });
    });

    it('loads groups that belong to a study plan from a URL hash', async () => {
        setUrlHash(
            encodeScheduleToURL({
                title: 'Bio 2025',
                allowOverlap: false,
                groups: [{ majorId: 'biology', studyPlanId: '2025', group: '5183' }],
            })
        );

        render(<Display />);

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('heading', { level: 2, name: 'Bio 2025' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grupo 5183' })).toBeInTheDocument();
        expect(screen.getAllByText('Bacteria y Archaea').length).toBeGreaterThan(0);
        await expectDirty(false);

        await waitFor(() => {
            expect(decodeCurrentHash().groups).toEqual([
                { majorId: 'biology', studyPlanId: '2025', group: '5183' },
            ]);
        });
    });

    it('ignores unknown group ids in a URL without crashing', async () => {
        const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        setUrlHash(
            encodeScheduleToURL({
                title: 'Partial URL',
                allowOverlap: false,
                groups: [minimalGroup('4000'), minimalGroup('9999')],
            })
        );

        render(<Display />);

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('heading', { level: 2, name: 'Partial URL' })).toBeInTheDocument();
        await expectDirty(false);

        await waitFor(() => {
            expect(decodeCurrentHash().groups).toEqual([
                { majorId: 'cs', studyPlanId: null, group: '4000' },
            ]);
        });
        consoleWarn.mockRestore();
    });

    it('still recognizes its own auto-generated URL hash as the local schedule', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            spacers: [makeSpacer({ name: 'Gym' })],
            title: 'My Local',
            allowOverlap: false,
        });

        const firstRender = render(<Display />);
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        await waitFor(() => {
            expect(window.location.hash.length).toBeGreaterThan(1);
        });
        firstRender.unmount();

        render(<Display />);

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('heading', { level: 2, name: 'My Local' })).toBeInTheDocument();
        await expectDirty(false);

        fireEvent.click(screen.getByTitle('Limpiar todas las materias'));
        const modalText = screen.getByText(/¿Estás seguro de que quieres eliminar/);
        expect(modalText).toHaveTextContent('También se borrará la copia guardada en este navegador.');
        fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();
        });
        expect(localStorage.getItem('lastSchedule')).toBeNull();
        expect(localStorage.getItem('spacers')).toBeNull();
    });
});

describe('Display clearing and deleting schedules', () => {
    it('clearing a shared schedule leaves the viewer\'s local saved schedule untouched', async () => {
        const localGroup = makeGroup('4000');
        const localSpacer = makeSpacer({ name: 'Local Gym' });
        seedLocalStorage({
            groups: [localGroup],
            spacers: [localSpacer],
            title: 'My Local',
            allowOverlap: false,
        });
        const storedBefore = getStored();
        setUrlHash(
            encodeScheduleToURL({
                title: 'Shared Title',
                allowOverlap: false,
                groups: [minimalGroup('4001')],
                spacers: [makeSpacer({ name: 'Shared Gym' })],
            })
        );

        const firstRender = render(<Display />);
        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });

        fireEvent.click(screen.getByTitle('Limpiar todas las materias'));
        const modalText = screen.getByText(/¿Estás seguro de que quieres eliminar/);
        expect(modalText).toHaveTextContent('1 materia seleccionada y 1 actividad personal');
        expect(modalText).not.toHaveTextContent('copia guardada en este navegador');

        fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();
        });
        await waitFor(() => {
            expect(window.location.hash).toBe('');
        });
        expect(getStored()).toEqual(storedBefore);
        await expectDirty(false);

        // Opening the app again without a hash loads the viewer's own schedule.
        firstRender.unmount();
        render(<Display />);

        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2, name: 'My Local' })).toBeInTheDocument();
        expect(screen.getAllByText('Local Gym').length).toBeGreaterThan(0);
        await expectDirty(false);
    });

    it('clearing a local schedule warns about the saved copy and deletes groups and spacers', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            spacers: [makeSpacer({ name: 'Gym' })],
            title: 'My Local',
            allowOverlap: false,
        });

        render(<Display />);
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();

        fireEvent.click(screen.getByTitle('Limpiar todas las materias'));
        const modalText = screen.getByText(/¿Estás seguro de que quieres eliminar/);
        expect(modalText).toHaveTextContent('1 materia seleccionada y 1 actividad personal');
        expect(modalText).toHaveTextContent('También se borrará la copia guardada en este navegador.');

        fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();
        });
        expect(localStorage.getItem('lastSchedule')).toBeNull();
        expect(localStorage.getItem('spacers')).toBeNull();
        await expectDirty(false);
    });

    it('shows the clear button and allows clearing when only spacers are selected', async () => {
        seedLocalStorage({
            groups: [],
            spacers: [makeSpacer({ name: 'Only Spacer' })],
            title: 'Only Spacer Schedule',
            allowOverlap: false,
        });

        render(<Display />);
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();

        fireEvent.click(screen.getByTitle('Limpiar todas las materias'));
        const modalText = screen.getByText(/¿Estás seguro de que quieres eliminar/);
        expect(modalText).toHaveTextContent('1 actividad personal');
        expect(modalText).toHaveTextContent('También se borrará la copia guardada en este navegador.');
        expect(modalText).not.toHaveTextContent('materia seleccionada');

        fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));

        await waitFor(() => {
            expect(screen.queryByTitle('Limpiar todas las materias')).not.toBeInTheDocument();
        });
        expect(localStorage.getItem('lastSchedule')).toBeNull();
        expect(localStorage.getItem('spacers')).toBeNull();
        await expectDirty(false);
    });

    it('deleting the last group removes lastSchedule but keeps saved spacers', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            spacers: [makeSpacer({ name: 'Gym' })],
            title: 'My Local',
            allowOverlap: false,
        });

        render(<Display />);
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Eliminar materia' }));

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();
        });
        expect(localStorage.getItem('lastSchedule')).toBeNull();
        expect(JSON.parse(localStorage.getItem('spacers'))).toHaveLength(1);
        expect(JSON.parse(localStorage.getItem('spacers'))[0].name).toBe('Gym');
        await expectDirty(false);

        await waitFor(() => {
            const decoded = decodeCurrentHash();
            expect(decoded.groups).toEqual([]);
            expect(decoded.spacers).toHaveLength(1);
        });
    });

    it('deleting the last spacer removes saved spacers but keeps saved groups', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            spacers: [makeSpacer({ name: 'Gym' })],
            title: 'My Local',
            allowOverlap: false,
        });

        render(<Display />);
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();

        const editableSpacer = screen
            .getAllByTitle('Editar actividad personal')
            .find((el) => !isInsideHiddenExportLayout(el));
        fireEvent.click(editableSpacer);

        expect(screen.getByRole('heading', { name: 'Editar Actividad Personal' })).toBeInTheDocument();
        fireEvent.click(screen.getByTitle('Eliminar actividad personal'));

        await waitFor(() => {
            expect(localStorage.getItem('spacers')).toBeNull();
        });
        expect(JSON.parse(localStorage.getItem('lastSchedule'))).toHaveLength(1);
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        expect(screen.queryAllByText('Gym').filter((el) => !isInsideHiddenExportLayout(el))).toHaveLength(0);
        await expectDirty(false);
    });
});

describe('Display manual save', () => {
    it('persists group removal and clears the dirty flag', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000'), makeGroup('4001')],
            title: 'Two Groups',
            allowOverlap: false,
        });

        render(<Display />);
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (2)' })).toBeInTheDocument();
        await expectDirty(false);

        fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar materia' })[0]);

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        await expectDirty(true);
        expect(JSON.parse(localStorage.getItem('lastSchedule'))).toHaveLength(2);

        fireEvent.click(screen.getByTitle('Guardar horario en este navegador'));

        await waitFor(() => {
            expect(JSON.parse(localStorage.getItem('lastSchedule'))).toHaveLength(1);
        });
        expect(JSON.parse(localStorage.getItem('lastSchedule'))[0].group).toBe('4001');
        expect(await screen.findByText('Horario guardado')).toBeInTheDocument();
        await expectDirty(false);
    });

    it('persists title edits and includes them in the URL hash', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'My Local',
            allowOverlap: false,
        });

        render(<Display />);
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('heading', { level: 2, name: 'My Local' }));
        const input = screen.getByDisplayValue('My Local');
        fireEvent.change(input, { target: { value: 'Nuevo horario' } });
        fireEvent.keyDown(input, { key: 'Enter' });

        expect(screen.getByRole('heading', { level: 2, name: 'Nuevo horario' })).toBeInTheDocument();
        await expectDirty(true);
        expect(localStorage.getItem('scheduleTitle')).toBe('My Local');

        fireEvent.click(screen.getByTitle('Guardar horario en este navegador'));

        await waitFor(() => {
            expect(localStorage.getItem('scheduleTitle')).toBe('Nuevo horario');
        });
        await expectDirty(false);
        await waitFor(() => {
            expect(decodeCurrentHash().title).toBe('Nuevo horario');
        });
    });

    it('rolls back partial writes if localStorage fails during manual save', async () => {
        const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        seedLocalStorage({
            groups: [makeGroup('4000'), makeGroup('4001')],
            title: 'Stable',
            allowOverlap: false,
        });
        const storedBefore = getStored();

        render(<Display />);
        fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar materia' })[0]);
        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(JSON.parse(localStorage.getItem('lastSchedule'))).toHaveLength(2);

        const originalSetItem = Storage.prototype.setItem;
        let failedOnce = false;
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
            if (key === 'spacers' && !failedOnce) {
                failedOnce = true;
                throw new Error('Quota exceeded');
            }
            return originalSetItem.call(this, key, value);
        });

        fireEvent.click(screen.getByTitle('Guardar horario en este navegador'));

        expect(await screen.findByText('Error al guardar el horario')).toBeInTheDocument();
        expect(failedOnce).toBe(true);
        expect(getStored()).toEqual(storedBefore);
        await expectDirty(true);

        setItemSpy.mockRestore();
        consoleWarn.mockRestore();
    });
});

describe('Display end-to-end selection, spacers, and persistence', () => {
    it('selects a group, adds a spacer, saves, and reloads from localStorage', async () => {
        const firstRender = render(<Display />);

        const semesterButton = await screen.findByRole('button', { name: 'Primer Semestre' });
        fireEvent.click(semesterButton);

        fireEvent.click(await screen.findByRole('button', { name: 'Álgebra Superior I' }));
        fireEvent.click(await screen.findByText('Grupo 4000'));

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        await expectDirty(true);

        await waitFor(() => {
            const decoded = decodeCurrentHash();
            expect(decoded.groups).toEqual([{ majorId: 'cs', studyPlanId: null, group: '4000' }]);
            expect(decoded.spacers).toBeUndefined();
        });

        // Allow overlapping so the default 07:00-08:00 spacer can be added
        // alongside the selected group.
        fireEvent.click(screen.getByRole('checkbox'));
        expect(screen.getByRole('checkbox')).toBeChecked();

        // Add a personal spacer through the modal.
        fireEvent.click(screen.getByRole('button', { name: 'Agregar Actividad Personal' }));
        const spacerHeading = screen.getByRole('heading', { name: 'Agregar Actividad Personal' });
        const spacerModal = spacerHeading.parentElement.parentElement;
        fireEvent.change(
            within(spacerModal).getByPlaceholderText('Ej: Gimnasio, Idiomas, Comida...'),
            { target: { value: 'Gym' } }
        );
        const addButtons = within(spacerModal).getAllByRole('button', { name: 'Agregar' });
        fireEvent.click(addButtons[addButtons.length - 1]);

        await waitFor(() => {
            expect(screen.getAllByText('Gym').length).toBeGreaterThan(0);
        });
        await expectDirty(true);
        expect(localStorage.getItem('lastSchedule')).toBeNull();
        expect(localStorage.getItem('spacers')).toBeNull();

        await waitFor(() => {
            const decoded = decodeCurrentHash();
            expect(decoded.groups).toEqual([{ majorId: 'cs', studyPlanId: null, group: '4000' }]);
            expect(decoded.spacers).toHaveLength(1);
            expect(decoded.spacers[0].name).toBe('Gym');
        });

        // Manual save writes everything, and clears the dirty flag.
        fireEvent.click(screen.getByTitle('Guardar horario en este navegador'));
        await waitFor(() => {
            expect(localStorage.getItem('lastSchedule')).not.toBeNull();
        });
        expect(JSON.parse(localStorage.getItem('lastSchedule'))).toHaveLength(1);
        expect(JSON.parse(localStorage.getItem('lastSchedule'))[0].group).toBe('4000');
        expect(JSON.parse(localStorage.getItem('lastSchedule'))[0].subject).toBe('Álgebra Superior I');
        expect(JSON.parse(localStorage.getItem('spacers'))).toHaveLength(1);
        expect(JSON.parse(localStorage.getItem('spacers'))[0].name).toBe('Gym');
        expect(localStorage.getItem('scheduleTitle')).toBe('Mi horario');
        expect(localStorage.getItem('allowOverlap')).toBe('true');
        await expectDirty(false);

        // Simulate reloading without a hash: everything comes back from localStorage.
        firstRender.unmount();
        setUrlHash('');
        render(<Display />);

        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();
        expect(screen.getAllByText('Gym').length).toBeGreaterThan(0);
        expect(screen.getByRole('checkbox')).toBeChecked();
        await expectDirty(false);

        // Deleting the saved spacer removes its key but keeps the saved group.
        const editableSpacer = screen
            .getAllByTitle('Editar actividad personal')
            .find((el) => !isInsideHiddenExportLayout(el));
        fireEvent.click(editableSpacer);
        fireEvent.click(screen.getByTitle('Eliminar actividad personal'));

        await waitFor(() => {
            expect(localStorage.getItem('spacers')).toBeNull();
        });
        expect(JSON.parse(localStorage.getItem('lastSchedule'))).toHaveLength(1);
        await expectDirty(false);
    });
});
