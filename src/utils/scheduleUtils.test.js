import { describe, expect, it } from 'vitest';
import {
    DAY_MAP_SHORT_TO_LONG,
    DAY_MAP_SHORT_TO_FULL,
    DAY_MAP_LONG_TO_SHORT,
    saveScheduleAsPng,
} from './scheduleUtils';

describe('day maps', () => {
    it('map short day codes consistently to long codes and back', () => {
        expect(DAY_MAP_SHORT_TO_LONG).toEqual({
            L: 'Lu',
            M: 'Ma',
            I: 'Mi',
            J: 'Ju',
            V: 'Vi',
            S: 'Sa',
        });

        for (const [shortCode, longCode] of Object.entries(DAY_MAP_SHORT_TO_LONG)) {
            expect(DAY_MAP_LONG_TO_SHORT[longCode]).toBe(shortCode);
            expect(DAY_MAP_SHORT_TO_FULL[shortCode]).toBeTruthy();
        }
    });

    it('maps short codes to full Spanish day names', () => {
        expect(DAY_MAP_SHORT_TO_FULL).toEqual({
            L: 'Lunes',
            M: 'Martes',
            I: 'Miércoles',
            J: 'Jueves',
            V: 'Viernes',
            S: 'Sábado',
        });
    });
});

describe('saveScheduleAsPng', () => {
    it('rejects a missing schedule ref', async () => {
        await expect(saveScheduleAsPng(null, 'Horario')).rejects.toThrow('Invalid schedule reference');
        await expect(saveScheduleAsPng({ current: null }, 'Horario')).rejects.toThrow('Invalid schedule reference');
    });

    it('rejects an invalid schedule name', async () => {
        const ref = { current: document.createElement('div') };

        await expect(saveScheduleAsPng(ref, '')).rejects.toThrow('Invalid schedule name');
        await expect(saveScheduleAsPng(ref, null)).rejects.toThrow('Invalid schedule name');
    });
});
