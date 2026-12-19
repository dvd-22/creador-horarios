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
        expect(modalText).toHaveTextContent(
            'Se eliminará por completo y no se podrá recuperar a menos que hayas guardado el enlace.'
        );
        expect(modalText).not.toHaveTextContent('copia guardada en este navegador');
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
        expect(modalText).toHaveTextContent(
            'Se eliminará por completo y no se podrá recuperar a menos que hayas guardado el enlace.'
        );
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

    it('clearing a local schedule warns that it cannot be recovered and deletes groups and spacers', async () => {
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
        expect(modalText).toHaveTextContent(
            'Se eliminará por completo y no se podrá recuperar a menos que hayas guardado el enlace.'
        );
        expect(modalText).not.toHaveTextContent('copia guardada en este navegador');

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
        expect(modalText).toHaveTextContent(
            'Se eliminará por completo y no se podrá recuperar a menos que hayas guardado el enlace.'
        );
        expect(modalText).not.toHaveTextContent('copia guardada en este navegador');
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
        expect(localStorage.getItem('scheduleTabs')).toBeNull();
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

describe('Display legacy group migration', () => {
    it('keeps legacy saved groups without majorId when reloading from the generated URL hash', async () => {
        const legacyGroup = makeGroup('4000');
        delete legacyGroup.majorId;
        delete legacyGroup.studyPlanId;
        seedLocalStorage({ groups: [legacyGroup], title: 'Legacy Local' });
        const storedBefore = getStored();

        const firstRender = render(<Display />);

        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2, name: 'Legacy Local' })).toBeInTheDocument();
        await expectDirty(false);
        expect(getStored()).toEqual(storedBefore);

        await waitFor(() => {
            expect(decodeCurrentHash().groups).toEqual([
                { majorId: 'cs', studyPlanId: null, group: '4000' },
            ]);
        });
        firstRender.unmount();

        // Reloading the auto-generated hash must rebuild the legacy group.
        render(<Display />);

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('heading', { level: 2, name: 'Legacy Local' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();
        await expectDirty(false);
        expect(getStored()).toEqual(storedBefore);
    });
});

describe('Display disabling overlap', () => {
    const confirmDisableOverlap = () => {
        fireEvent.click(screen.getByRole('checkbox'));
        expect(screen.getByRole('heading', { name: '¡Atención!' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    };

    it('removes later conflicting groups while keeping the first one and non-conflicting spacers', async () => {
        const spacer = makeSpacer({
            id: 'spacer-non-conflicting',
            name: 'Lunch',
            days: ['L'],
            startTime: '12:00',
            endTime: '13:00',
            location: '',
            schedules: [
                { days: ['L'], startTime: '12:00', endTime: '13:00', location: '' },
            ],
        });
        seedLocalStorage({
            groups: [makeGroup('4000'), makeGroup('4096')],
            spacers: [spacer],
            title: 'Group Conflict',
            allowOverlap: true,
        });

        render(<Display />);
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (2)' })).toBeInTheDocument();

        confirmDisableOverlap();

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Grupo 4096' })).not.toBeInTheDocument();
        expect(screen.getAllByText('Lunch').length).toBeGreaterThan(0);
        expect(screen.getByText(/Se han eliminado las siguientes materias/)).toHaveTextContent(
            'Álgebra Superior II (Grupo 4096)'
        );
    });

    it('removes a multi-schedule spacer whose secondary schedule overlaps a group', async () => {
        const spacer = makeSpacer({
            id: 'spacer-multi-group',
            name: 'Multi Gym',
            days: ['L'],
            startTime: '10:00',
            endTime: '11:00',
            location: '',
            schedules: [
                { days: ['L'], startTime: '10:00', endTime: '11:00', location: '' },
                { days: ['L'], startTime: '07:00', endTime: '08:00', location: '' },
            ],
        });
        seedLocalStorage({
            groups: [makeGroup('4000')],
            spacers: [spacer],
            title: 'Group Spacer Conflict',
            allowOverlap: true,
        });

        render(<Display />);
        expect(screen.getAllByText('Multi Gym').length).toBeGreaterThan(0);

        confirmDisableOverlap();

        await waitFor(() => {
            expect(screen.getByText(/Se han eliminado las siguientes materias/)).toHaveTextContent(
                'Multi Gym (Actividad Personal)'
            );
        });
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();
        expect(screen.queryAllByText('Multi Gym')).toHaveLength(0);
    });

    it('removes a later multi-schedule spacer conflicting on secondary schedules', async () => {
        const keptSpacer = makeSpacer({
            id: 'spacer-kept',
            name: 'Work',
            days: ['L'],
            startTime: '10:00',
            endTime: '11:00',
            location: '',
            schedules: [
                { days: ['L'], startTime: '10:00', endTime: '11:00', location: '' },
                { days: ['M'], startTime: '12:00', endTime: '13:00', location: '' },
            ],
        });
        const removedSpacer = makeSpacer({
            id: 'spacer-removed',
            name: 'Study',
            days: ['L'],
            startTime: '15:00',
            endTime: '16:00',
            location: '',
            schedules: [
                { days: ['L'], startTime: '15:00', endTime: '16:00', location: '' },
                { days: ['M'], startTime: '12:30', endTime: '13:30', location: '' },
            ],
        });
        seedLocalStorage({
            groups: [],
            spacers: [keptSpacer, removedSpacer],
            title: 'Spacer Conflict',
            allowOverlap: true,
        });

        render(<Display />);
        expect(screen.getAllByText('Work').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Study').length).toBeGreaterThan(0);

        confirmDisableOverlap();

        await waitFor(() => {
            expect(screen.getByText(/Se han eliminado las siguientes materias/)).toHaveTextContent(
                'Study (Actividad Personal)'
            );
        });
        expect(screen.getAllByText('Work').length).toBeGreaterThan(0);
        expect(screen.queryAllByText('Study')).toHaveLength(0);
    });

    it('still detects conflicts for legacy spacers without a schedules array', async () => {
        const legacySpacer = makeSpacer({
            id: 'spacer-legacy-format',
            name: 'Legacy Gym',
            days: ['L'],
            startTime: '07:00',
            endTime: '08:00',
            location: '',
        });
        delete legacySpacer.schedules;
        seedLocalStorage({
            groups: [makeGroup('4000')],
            spacers: [legacySpacer],
            title: 'Legacy Spacer Conflict',
            allowOverlap: true,
        });

        render(<Display />);
        expect(screen.getAllByText('Legacy Gym').length).toBeGreaterThan(0);

        confirmDisableOverlap();

        await waitFor(() => {
            expect(screen.getByText(/Se han eliminado las siguientes materias/)).toHaveTextContent(
                'Legacy Gym (Actividad Personal)'
            );
        });
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();
        expect(screen.queryAllByText('Legacy Gym')).toHaveLength(0);
    });
});

describe('Display schedule tabs', () => {
    const readStoredTabs = () => JSON.parse(localStorage.getItem('scheduleTabs'));

    it('shows schedule tabs and allows adding and selecting tabs', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'My Local',
            allowOverlap: false,
        });

        render(<Display />);

        expect(screen.getByRole('tablist', { name: 'Horarios' })).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'My Local' })).toHaveAttribute('aria-selected', 'true');

        fireEvent.click(screen.getByRole('button', { name: 'Agregar horario' }));

        expect(screen.getByRole('tab', { name: 'Mi horario 2' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('tab', { name: 'My Local' })).toHaveAttribute('aria-selected', 'false');
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2, name: 'Mi horario 2' })).toBeInTheDocument();

        const stored = readStoredTabs();
        expect(stored.tabs.map(tab => tab.title)).toEqual(['My Local', 'Mi horario 2']);
        expect(stored.tabs).toHaveLength(2);
        expect(stored.activeTabId).toBe(stored.tabs[1].id);
        // Adding a blank tab does not overwrite the saved legacy mirror.
        expect(JSON.parse(localStorage.getItem('lastSchedule'))).toHaveLength(1);

        fireEvent.click(screen.getByRole('tab', { name: 'My Local' }));

        expect(screen.getByRole('tab', { name: 'My Local' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();
        await waitFor(() => {
            expect(decodeCurrentHash()?.title).toBe('My Local');
        });
    });

    it('updates the tab label when the schedule title changes', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'Old Name',
            allowOverlap: false,
        });

        render(<Display />);

        fireEvent.click(screen.getByRole('heading', { level: 2, name: 'Old Name' }));
        const input = screen.getByDisplayValue('Old Name');
        fireEvent.change(input, { target: { value: 'New Name' } });
        fireEvent.keyDown(input, { key: 'Enter' });

        expect(screen.getByRole('tab', { name: 'New Name' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.queryByRole('tab', { name: 'Old Name' })).not.toBeInTheDocument();
        await expectDirty(true);

        fireEvent.click(screen.getByTitle('Guardar horario en este navegador'));

        await waitFor(() => {
            expect(readStoredTabs().tabs[0].title).toBe('New Name');
        });
        await expectDirty(false);
    });

    it('keeps the tab when clearing its subjects and spacers, and persists the empty tab', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            spacers: [makeSpacer({ name: 'Gym' })],
            title: 'Keep Me',
            allowOverlap: false,
        });

        const firstRender = render(<Display />);
        expect(screen.getByRole('tab', { name: 'Keep Me' })).toHaveAttribute('aria-selected', 'true');

        fireEvent.click(screen.getByTitle('Limpiar todas las materias'));
        fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('tab', { name: 'Keep Me' })).toHaveAttribute('aria-selected', 'true');
        expect(localStorage.getItem('lastSchedule')).toBeNull();
        expect(localStorage.getItem('spacers')).toBeNull();
        await expectDirty(false);

        const stored = readStoredTabs();
        expect(stored.tabs).toHaveLength(1);
        expect(stored.tabs[0].title).toBe('Keep Me');
        expect(stored.tabs[0].groups).toEqual([]);
        expect(stored.tabs[0].spacers).toEqual([]);

        firstRender.unmount();
        setUrlHash('');
        render(<Display />);

        expect(screen.getByRole('tab', { name: 'Keep Me' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('heading', { level: 2, name: 'Keep Me' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();
    });

    it('keeps unsaved changes on each tab while switching between them', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'First',
            allowOverlap: false,
        });

        render(<Display />);

        fireEvent.click(screen.getByRole('button', { name: 'Agregar horario' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Primer Semestre' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Álgebra Superior I' }));
        fireEvent.click(await screen.findByText('Grupo 4001'));

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        await expectDirty(true);

        fireEvent.click(screen.getByRole('tab', { name: 'First' }));
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Grupo 4001' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: 'Mi horario 2' }));
        expect(screen.getByRole('button', { name: 'Grupo 4001' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Grupo 4000' })).not.toBeInTheDocument();

        const storedLegacy = JSON.parse(localStorage.getItem('lastSchedule'));
        expect(storedLegacy).toHaveLength(1);
        expect(storedLegacy[0].group).toBe('4000');
    });

    it('opens a shared link as a new tab without overriding saved tabs', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'My Local',
            allowOverlap: false,
        });
        const storedBefore = getStored();
        setUrlHash(encodeScheduleToURL({
            title: 'Shared Title',
            allowOverlap: true,
            groups: [minimalGroup('4001')],
            spacers: [makeSpacer({ id: 'shared-spacer', name: 'Shared Gym' })],
        }));

        render(<Display />);

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('tab', { name: 'Shared Title' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('tab', { name: 'My Local' })).toHaveAttribute('aria-selected', 'false');
        expect(screen.getByRole('button', { name: 'Grupo 4001' })).toBeInTheDocument();
        expect(getStored()).toEqual(storedBefore);
        expect(localStorage.getItem('scheduleTabs')).toBeNull();

        fireEvent.click(screen.getByRole('tab', { name: 'My Local' }));

        expect(screen.getByRole('tab', { name: 'My Local' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('heading', { level: 2, name: 'My Local' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Grupo 4001' })).not.toBeInTheDocument();
        await waitFor(() => {
            expect(decodeCurrentHash()?.title).toBe('My Local');
        });

        fireEvent.click(screen.getByRole('tab', { name: 'Shared Title' }));
        expect(screen.getByRole('button', { name: 'Grupo 4001' })).toBeInTheDocument();
        expect(screen.getAllByText('Shared Gym').length).toBeGreaterThan(0);
    });

    it('saves a shared-link tab alongside existing tabs and reloads both', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'My Local',
            allowOverlap: false,
        });
        setUrlHash(encodeScheduleToURL({
            title: 'Shared Title',
            allowOverlap: false,
            groups: [minimalGroup('4001')],
        }));

        const firstRender = render(<Display />);
        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('tab', { name: 'Shared Title' })).toHaveAttribute('aria-selected', 'true');

        fireEvent.click(screen.getByTitle('Guardar horario en este navegador'));
        expect(await screen.findByText('Horario guardado')).toBeInTheDocument();

        const stored = readStoredTabs();
        expect(stored.tabs.map(tab => tab.title)).toEqual(['My Local', 'Shared Title']);
        expect(stored.activeTabId).toBe(stored.tabs[1].id);
        expect(JSON.parse(localStorage.getItem('lastSchedule'))[0].group).toBe('4001');
        await expectDirty(false);

        firstRender.unmount();
        setUrlHash('');
        render(<Display />);

        expect(screen.getByRole('tab', { name: 'Shared Title' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('heading', { level: 2, name: 'Shared Title' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grupo 4001' })).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'My Local' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: 'My Local' }));
        expect(screen.getByRole('heading', { level: 2, name: 'My Local' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();
    });

    it('activates the matching tab instead of adding one when a URL matches a saved tab', async () => {
        localStorage.setItem('scheduleTabs', JSON.stringify({
            tabs: [
                {
                    id: 'tab-a',
                    title: 'Morning',
                    groups: [makeGroup('4000')],
                    spacers: [],
                    overlap: false,
                },
                {
                    id: 'tab-b',
                    title: 'Afternoon',
                    groups: [makeGroup('4001')],
                    spacers: [],
                    overlap: false,
                },
            ],
            activeTabId: 'tab-a',
        }));
        setUrlHash(encodeScheduleToURL({
            title: 'Afternoon',
            allowOverlap: false,
            groups: [minimalGroup('4001')],
        }));

        render(<Display />);

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(screen.getAllByRole('tab')).toHaveLength(2);
        expect(screen.getByRole('tab', { name: 'Afternoon' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('tab', { name: 'Morning' })).toHaveAttribute('aria-selected', 'false');
        expect(screen.getByRole('button', { name: 'Grupo 4001' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Grupo 4000' })).not.toBeInTheDocument();
    });

    it('styles tab borders, reserves close-icon space, and centers the add button', () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'First',
            allowOverlap: false,
        });

        render(<Display />);

        const tablist = screen.getByRole('tablist', { name: 'Horarios' });
        const addButton = screen.getByRole('button', { name: 'Agregar horario' });
        expect(tablist.nextElementSibling).toBe(addButton);
        expect(addButton.className.split(' ')).toEqual(expect.arrayContaining([
            'flex',
            'w-8',
            'min-h-0',
            'min-w-0',
            'self-stretch',
            'items-center',
            'justify-center',
            'p-0',
        ]));

        const activeTab = screen.getByRole('tab', { name: 'First' });
        const activeWrapper = activeTab.parentElement;
        expect(activeWrapper.className.split(' ')).toEqual(expect.arrayContaining([
            'bg-gray-800',
            'border-x-gray-700',
            'border-t-gray-700',
            'border-b-gray-800',
        ]));
        expect(activeWrapper.className).not.toContain('blue');

        const closeButton = screen.getByRole('button', { name: 'Cerrar horario First' });
        expect(activeTab.nextElementSibling).toBe(closeButton);
        expect(activeWrapper.lastElementChild).toBe(closeButton);
        expect(closeButton.className.split(' ')).toEqual(expect.arrayContaining([
            'w-6',
            'min-h-0',
            'min-w-0',
            'self-stretch',
            'border-0',
            'bg-transparent',
            'p-0',
            'opacity-0',
            'pointer-events-none',
            'group-hover:opacity-100',
            'group-hover:pointer-events-auto',
            'focus:opacity-100',
        ]));

        fireEvent.click(addButton);

        const tabs = within(tablist).getAllByRole('tab');
        expect(tabs).toHaveLength(2);
        expect(tabs[1]).toHaveTextContent('Mi horario 2');
        expect(tablist.nextElementSibling).toBe(
            screen.getByRole('button', { name: 'Agregar horario' })
        );

        const inactiveWrapper = tabs[0].parentElement;
        expect(inactiveWrapper.className.split(' ')).toEqual(expect.arrayContaining([
            'bg-gray-900',
            'border-gray-700',
        ]));
    });

    it('keeps a short tab title selectable with its close icon in its own space', () => {
        localStorage.setItem('scheduleTabs', JSON.stringify({
            tabs: [
                {
                    id: 'tab-first',
                    title: 'First',
                    groups: [makeGroup('4000')],
                    spacers: [],
                    overlap: false,
                },
                {
                    id: 'tab-short',
                    title: 'gg',
                    groups: [makeGroup('4001')],
                    spacers: [],
                    overlap: false,
                },
            ],
            activeTabId: 'tab-first',
        }));

        render(<Display />);
        const shortTab = screen.getByRole('tab', { name: 'gg' });
        const closeButton = screen.getByRole('button', { name: 'Cerrar horario gg' });
        expect(shortTab.nextElementSibling).toBe(closeButton);
        expect(shortTab.parentElement.lastElementChild).toBe(closeButton);

        fireEvent.click(shortTab);

        expect(shortTab).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('heading', { level: 2, name: 'gg' })).toBeInTheDocument();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('asks for confirmation before closing a tab and persists the remaining saved tabs', async () => {
        localStorage.setItem('scheduleTabs', JSON.stringify({
            tabs: [
                {
                    id: 'tab-first',
                    title: 'First',
                    groups: [makeGroup('4000')],
                    spacers: [],
                    overlap: false,
                },
                {
                    id: 'tab-second',
                    title: 'Second',
                    groups: [makeGroup('4001')],
                    spacers: [],
                    overlap: false,
                },
            ],
            activeTabId: 'tab-second',
        }));
        seedLocalStorage({
            groups: [makeGroup('4001')],
            title: 'Second',
            allowOverlap: false,
        });

        render(<Display />);
        expect(screen.getByRole('tab', { name: 'Second' })).toHaveAttribute('aria-selected', 'true');

        fireEvent.click(screen.getByRole('button', { name: 'Cerrar horario First' }));

        let dialog = screen.getByRole('dialog', { name: 'Cerrar horario' });
        const message = within(dialog).getByText(/¿Estás seguro de que quieres cerrar el horario/);
        expect(message).toHaveTextContent('"First"');
        expect(message).toHaveTextContent(
            'Se eliminará por completo y no se podrá recuperar a menos que hayas guardado el enlace.'
        );
        expect(message).not.toHaveTextContent('copia guardada en este navegador');

        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(screen.getAllByRole('tab')).toHaveLength(2);
        expect(JSON.parse(localStorage.getItem('scheduleTabs')).tabs).toHaveLength(2);

        fireEvent.click(screen.getByRole('button', { name: 'Cerrar horario First' }));
        dialog = screen.getByRole('dialog', { name: 'Cerrar horario' });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));

        await waitFor(() => {
            expect(screen.getAllByRole('tab')).toHaveLength(1);
        });
        expect(screen.getByRole('tab', { name: 'Second' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('button', { name: 'Grupo 4001' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Grupo 4000' })).not.toBeInTheDocument();

        const storedTabs = JSON.parse(localStorage.getItem('scheduleTabs'));
        expect(storedTabs.tabs.map(tab => tab.title)).toEqual(['Second']);
        expect(storedTabs.activeTabId).toBe('tab-second');
        expect(localStorage.getItem('scheduleTitle')).toBe('Second');
        expect(JSON.parse(localStorage.getItem('lastSchedule'))[0].group).toBe('4001');
    });

    it('activates a neighboring tab after closing the active tab', async () => {
        localStorage.setItem('scheduleTabs', JSON.stringify({
            tabs: [
                {
                    id: 'tab-a',
                    title: 'First',
                    groups: [makeGroup('4000')],
                    spacers: [],
                    overlap: false,
                },
                {
                    id: 'tab-b',
                    title: 'Second',
                    groups: [makeGroup('4001')],
                    spacers: [],
                    overlap: false,
                },
                {
                    id: 'tab-c',
                    title: 'Third',
                    groups: [makeGroup('4000')],
                    spacers: [],
                    overlap: false,
                },
            ],
            activeTabId: 'tab-b',
        }));

        render(<Display />);
        expect(screen.getByRole('tab', { name: 'Second' })).toHaveAttribute('aria-selected', 'true');

        fireEvent.click(screen.getByRole('button', { name: 'Cerrar horario Second' }));
        const dialog = screen.getByRole('dialog', { name: 'Cerrar horario' });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));

        await waitFor(() => {
            expect(screen.getAllByRole('tab')).toHaveLength(2);
        });
        expect(screen.getByRole('tab', { name: 'Third' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('heading', { level: 2, name: 'Third' })).toBeInTheDocument();
        expect(screen.queryByRole('tab', { name: 'Second' })).not.toBeInTheDocument();

        const storedTabs = JSON.parse(localStorage.getItem('scheduleTabs'));
        expect(storedTabs.tabs.map(tab => tab.title)).toEqual(['First', 'Third']);
        expect(storedTabs.activeTabId).toBe('tab-c');
        expect(localStorage.getItem('scheduleTitle')).toBe('Third');
    });

    it('replaces the last remaining tab with a fresh empty tab when it is closed', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'Only One',
            allowOverlap: false,
        });

        render(<Display />);

        fireEvent.click(screen.getByRole('button', { name: 'Cerrar horario Only One' }));
        const dialog = screen.getByRole('dialog', { name: 'Cerrar horario' });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));

        await waitFor(() => {
            expect(screen.getByRole('tab', { name: 'Mi horario' })).toHaveAttribute('aria-selected', 'true');
        });
        expect(screen.getAllByRole('tab')).toHaveLength(1);
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Grupo 4000' })).not.toBeInTheDocument();
        await expectDirty(false);
    });

    it('closing a shared-link tab leaves the viewer\'s saved schedule untouched', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'My Local',
            allowOverlap: false,
        });
        const storedBefore = getStored();
        setUrlHash(encodeScheduleToURL({
            title: 'Shared Title',
            allowOverlap: false,
            groups: [minimalGroup('4001')],
        }));

        render(<Display />);
        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('tab', { name: 'Shared Title' })).toHaveAttribute('aria-selected', 'true');

        fireEvent.click(screen.getByRole('button', { name: 'Cerrar horario Shared Title' }));
        const dialog = screen.getByRole('dialog', { name: 'Cerrar horario' });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));

        await waitFor(() => {
            expect(screen.queryByRole('tab', { name: 'Shared Title' })).not.toBeInTheDocument();
        });
        expect(screen.getByRole('tab', { name: 'My Local' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();
        expect(getStored()).toEqual(storedBefore);
        expect(localStorage.getItem('scheduleTabs')).toBeNull();
    });

    it('closes an empty new tab immediately without a confirmation prompt', () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'Saved',
            allowOverlap: false,
        });

        render(<Display />);
        fireEvent.click(screen.getByRole('button', { name: 'Agregar horario' }));
        expect(screen.getByRole('tab', { name: 'Mi horario 2' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Cerrar horario Mi horario 2' }));

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(screen.queryByRole('tab', { name: 'Mi horario 2' })).not.toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'Saved' })).toHaveAttribute('aria-selected', 'true');
        expect(JSON.parse(localStorage.getItem('scheduleTabs')).tabs.map(tab => tab.title)).toEqual(['Saved']);
    });

    it('closes a saved but empty cleared tab immediately without a confirmation prompt', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'Cleared',
            allowOverlap: false,
        });

        render(<Display />);
        fireEvent.click(screen.getByTitle('Limpiar todas las materias'));
        fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('tab', { name: 'Cleared' })).toHaveAttribute('aria-selected', 'true');

        fireEvent.click(screen.getByRole('button', { name: 'Cerrar horario Cleared' }));

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'Mi horario' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('heading', { name: 'Materias seleccionadas (0)' })).toBeInTheDocument();
        await expectDirty(false);
    });

    it('syncs saved schedule changes made in another browser window', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'Current Window',
            allowOverlap: false,
        });

        render(<Display />);
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();

        const externalTabs = JSON.stringify({
            tabs: [{
                id: 'tab-other-window',
                title: 'Other Window',
                groups: [makeGroup('4001')],
                spacers: [],
                overlap: false,
            }],
            activeTabId: 'tab-other-window',
        });
        localStorage.setItem('scheduleTabs', externalTabs);
        localStorage.setItem('lastSchedule', JSON.stringify([makeGroup('4001')]));
        localStorage.setItem('scheduleTitle', 'Other Window');
        window.dispatchEvent(new StorageEvent('storage', {
            key: 'scheduleTabs',
            newValue: externalTabs,
        }));

        await waitFor(() => {
            expect(screen.getByRole('heading', { level: 2, name: 'Other Window' })).toBeInTheDocument();
        });
        expect(screen.getByRole('tab', { name: 'Other Window' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('button', { name: 'Grupo 4001' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Grupo 4000' })).not.toBeInTheDocument();
        await expectDirty(false);
    });

    it('keeps unsaved local edits when syncing tabs saved in another browser window', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'Local',
            allowOverlap: false,
        });

        render(<Display />);
        fireEvent.click(screen.getByRole('checkbox'));
        expect(screen.getByRole('checkbox')).toBeChecked();
        await expectDirty(true);

        const externalTabs = JSON.stringify({
            tabs: [
                {
                    id: 'default-tab',
                    title: 'External Edit',
                    groups: [makeGroup('4001')],
                    spacers: [],
                    overlap: false,
                },
                {
                    id: 'tab-extra',
                    title: 'Extra Tab',
                    groups: [makeGroup('4000')],
                    spacers: [],
                    overlap: false,
                },
            ],
            activeTabId: 'default-tab',
        });
        localStorage.setItem('scheduleTabs', externalTabs);
        window.dispatchEvent(new StorageEvent('storage', {
            key: 'scheduleTabs',
            newValue: externalTabs,
        }));

        await waitFor(() => {
            expect(screen.getByRole('tab', { name: 'Extra Tab' })).toBeInTheDocument();
        });
        expect(screen.getByRole('tab', { name: 'Local' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('heading', { level: 2, name: 'Local' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Grupo 4000' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Grupo 4001' })).not.toBeInTheDocument();
        expect(screen.getByRole('checkbox')).toBeChecked();
        await expectDirty(true);
    });

    it('keeps an open shared-link tab when syncing saved changes from another window', async () => {
        seedLocalStorage({
            groups: [makeGroup('4000')],
            title: 'My Local',
            allowOverlap: false,
        });
        setUrlHash(encodeScheduleToURL({
            title: 'Shared Title',
            allowOverlap: false,
            groups: [minimalGroup('4001')],
        }));

        render(<Display />);
        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'Materias seleccionadas (1)' })).toBeInTheDocument();
        });
        expect(screen.getByRole('tab', { name: 'Shared Title' })).toHaveAttribute('aria-selected', 'true');

        const externalTabs = JSON.stringify({
            tabs: [{
                id: 'tab-other-window',
                title: 'Other Window',
                groups: [makeGroup('4000')],
                spacers: [],
                overlap: false,
            }],
            activeTabId: 'tab-other-window',
        });
        localStorage.setItem('scheduleTabs', externalTabs);
        window.dispatchEvent(new StorageEvent('storage', {
            key: 'scheduleTabs',
            newValue: externalTabs,
        }));

        await waitFor(() => {
            expect(screen.getByRole('tab', { name: 'Other Window' })).toBeInTheDocument();
        });
        expect(screen.getByRole('tab', { name: 'Shared Title' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('button', { name: 'Grupo 4001' })).toBeInTheDocument();
    });
});
