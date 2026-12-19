import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ScheduleViewer from './ScheduleViewer';

describe('ScheduleViewer spacers', () => {
    it('renders every schedule of a multi-schedule spacer and edits the spacer on click', () => {
        const onEditSpacer = vi.fn();
        const spacer = {
            id: 'spacer-multi',
            type: 'spacer',
            name: 'Trabajo',
            color: 'bg-blue-700/50',
            schedules: [
                { days: ['L', 'M'], startTime: '07:00', endTime: '08:00', location: 'Oficina' },
                { days: ['V'], startTime: '18:00', endTime: '19:30', location: '' },
            ],
            days: ['L', 'M'],
            startTime: '07:00',
            endTime: '08:00',
            location: 'Oficina',
        };

        render(
            <ScheduleViewer
                selectedGroups={[]}
                spacers={[spacer]}
                onEditSpacer={onEditSpacer}
            />
        );

        const spacerSlots = screen.getAllByTitle('Editar actividad personal');
        expect(spacerSlots).toHaveLength(3);
        expect(screen.getAllByText('Trabajo')).toHaveLength(3);
        expect(screen.getAllByText('Oficina')).toHaveLength(2);

        fireEvent.click(spacerSlots[0]);
        expect(onEditSpacer).toHaveBeenCalledWith('spacer-multi');
    });

    it('renders legacy spacers without a schedules array', () => {
        const spacer = {
            id: 'spacer-legacy',
            type: 'spacer',
            name: 'Comida',
            color: 'bg-green-700/50',
            days: ['L', 'V'],
            startTime: '13:00',
            endTime: '14:00',
            location: 'Cafetería',
        };

        render(<ScheduleViewer selectedGroups={[]} spacers={[spacer]} />);

        expect(screen.getAllByTitle('Editar actividad personal')).toHaveLength(2);
        expect(screen.getAllByText('Comida')).toHaveLength(2);
        expect(screen.getAllByText('Cafetería')).toHaveLength(2);
    });
});
