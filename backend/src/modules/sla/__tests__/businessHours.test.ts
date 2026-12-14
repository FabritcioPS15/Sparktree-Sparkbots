// H3 — Tests del motor de tiempo hábil SLA.
// Funciones puras: sin mocks de base de datos.

jest.mock('../../../core/config/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn() },
}));

import {
  isBusinessTime, businessSecondsBetween, addBusinessSeconds,
  elapsedBusinessSeconds, computeDueAt, localWallToUtc, wallParts, localDateKey,
  OrgSchedule,
} from '../businessHours.service';

const UTC: OrgSchedule = { timezone: 'UTC', intervals: [], exceptions: [] };

// Lunes a viernes 09:00–17:00 UTC
const WEEKDAY_9_17: OrgSchedule = {
  timezone: 'UTC',
  intervals: [1, 2, 3, 4, 5].map(d => ({ dayOfWeek: d, startMinutes: 9 * 60, endMinutes: 17 * 60 })),
  exceptions: [],
};

// Lunes a viernes 09:00–13:00 y 14:00–18:00 UTC (dos intervalos)
const SPLIT_SHIFT: OrgSchedule = {
  timezone: 'UTC',
  intervals: [1, 2, 3, 4, 5].flatMap(d => [
    { dayOfWeek: d, startMinutes: 9 * 60, endMinutes: 13 * 60 },
    { dayOfWeek: d, startMinutes: 14 * 60, endMinutes: 18 * 60 },
  ]),
  exceptions: [],
};

// Turno nocturno: lunes 22:00 → martes 06:00 (cruce de medianoche)
const NIGHT_SHIFT: OrgSchedule = {
  timezone: 'UTC',
  intervals: [{ dayOfWeek: 1, startMinutes: 22 * 60, endMinutes: 6 * 60 }],
  exceptions: [],
};

const d = (iso: string) => new Date(iso);

describe('businessHours — zona horaria y conversión', () => {
  it('wallParts convierte UTC a hora local de Lima (UTC-5)', () => {
    const p = wallParts(d('2024-06-10T15:00:00Z'), 'America/Lima');
    expect(p.hour).toBe(10);
    expect(localDateKey(d('2024-06-10T15:00:00Z'), 'America/Lima')).toBe('2024-06-10');
  });

  it('localWallToUtc resuelve hora local a instante UTC', () => {
    // 2024-06-10 09:00 en Lima = 14:00 UTC
    const utc = localWallToUtc('2024-06-10', 9 * 60, 'America/Lima');
    expect(utc.toISOString()).toBe('2024-06-10T14:00:00.000Z');
  });
});

describe('businessHours — isBusinessTime', () => {
  it('sin intervalos configurados = 24/7', () => {
    expect(isBusinessTime(UTC, d('2024-06-08T03:00:00Z'))).toBe(true); // sábado
  });

  it('detecta dentro/fuera de horario laboral', () => {
    // 2024-06-10 es lunes
    expect(isBusinessTime(WEEKDAY_9_17, d('2024-06-10T10:00:00Z'))).toBe(true);
    expect(isBusinessTime(WEEKDAY_9_17, d('2024-06-10T18:00:00Z'))).toBe(false);
    expect(isBusinessTime(WEEKDAY_9_17, d('2024-06-10T08:59:00Z'))).toBe(false);
  });

  it('fin de semana está cerrado', () => {
    expect(isBusinessTime(WEEKDAY_9_17, d('2024-06-08T10:00:00Z'))).toBe(false); // sábado
    expect(isBusinessTime(WEEKDAY_9_17, d('2024-06-09T10:00:00Z'))).toBe(false); // domingo
  });

  it('soporta múltiples intervalos con hora de almuerzo', () => {
    expect(isBusinessTime(SPLIT_SHIFT, d('2024-06-10T10:00:00Z'))).toBe(true);
    expect(isBusinessTime(SPLIT_SHIFT, d('2024-06-10T13:30:00Z'))).toBe(false);
    expect(isBusinessTime(SPLIT_SHIFT, d('2024-06-10T15:00:00Z'))).toBe(true);
  });

  it('soporta turno nocturno que cruza medianoche', () => {
    // Lunes 23:00 dentro; martes 05:00 dentro (resto del turno del lunes)
    expect(isBusinessTime(NIGHT_SHIFT, d('2024-06-10T23:00:00Z'))).toBe(true);
    expect(isBusinessTime(NIGHT_SHIFT, d('2024-06-11T05:00:00Z'))).toBe(true);
    expect(isBusinessTime(NIGHT_SHIFT, d('2024-06-11T12:00:00Z'))).toBe(false);
    // El martes a las 23:00 NO está cubierto (solo lunes tiene turno)
    expect(isBusinessTime(NIGHT_SHIFT, d('2024-06-11T23:00:00Z'))).toBe(false);
  });

  it('excepción de feriado cierra el día', () => {
    const withHoliday: OrgSchedule = {
      ...WEEKDAY_9_17,
      exceptions: [{ date: '2024-06-12', isClosed: true, label: 'Feriado' }],
    };
    expect(isBusinessTime(withHoliday, d('2024-06-12T10:00:00Z'))).toBe(false); // miércoles feriado
    expect(isBusinessTime(withHoliday, d('2024-06-11T10:00:00Z'))).toBe(true);
  });

  it('excepción con horario especial reemplaza al normal', () => {
    const special: OrgSchedule = {
      ...WEEKDAY_9_17,
      exceptions: [{ date: '2024-06-12', isClosed: false, openMinutes: 8 * 60, closeMinutes: 12 * 60 }],
    };
    expect(isBusinessTime(special, d('2024-06-12T09:00:00Z'))).toBe(true);
    expect(isBusinessTime(special, d('2024-06-12T13:00:00Z'))).toBe(false);
  });
});

describe('businessHours — businessSecondsBetween', () => {
  it('modo calendario (sin intervalos) = tiempo real', () => {
    const secs = businessSecondsBetween(UTC, d('2024-06-10T10:00:00Z'), d('2024-06-10T12:30:00Z'));
    expect(secs).toBe(9000);
  });

  it('cuenta solo horas laborables en jornada 9-17', () => {
    // Lunes 16:00 → martes 10:00 = 1h lunes + 1h martes = 2h hábiles
    const secs = businessSecondsBetween(WEEKDAY_9_17, d('2024-06-10T16:00:00Z'), d('2024-06-11T10:00:00Z'));
    expect(secs).toBe(7200);
  });

  it('fin de semana no consume tiempo hábil', () => {
    // Viernes 16:00 → lunes 10:00 = 1h viernes + 1h lunes = 2h hábiles
    const secs = businessSecondsBetween(WEEKDAY_9_17, d('2024-06-14T16:00:00Z'), d('2024-06-17T10:00:00Z'));
    expect(secs).toBe(7200);
  });

  it('turno partido descuenta la hora de almuerzo', () => {
    // Lunes 09:00 → lunes 18:00 = 4h + 4h = 8h hábiles (1h almuerzo fuera)
    const secs = businessSecondsBetween(SPLIT_SHIFT, d('2024-06-10T09:00:00Z'), d('2024-06-10T18:00:00Z'));
    expect(secs).toBe(8 * 3600);
  });

  it('turno nocturno cuenta las horas del cruce de medianoche', () => {
    // Lunes 21:00 → martes 08:00: hábil desde 22:00 lunes a 06:00 martes = 8h
    const secs = businessSecondsBetween(NIGHT_SHIFT, d('2024-06-10T21:00:00Z'), d('2024-06-11T08:00:00Z'));
    expect(secs).toBe(8 * 3600);
  });

  it('feriado no consume tiempo hábil', () => {
    const withHoliday: OrgSchedule = {
      ...WEEKDAY_9_17,
      exceptions: [{ date: '2024-06-12', isClosed: true }],
    };
    // Miércoles 16:00 → jueves 10:00 con el jueves... usemos: lunes 16:00 → miércoles 10:00
    // = 1h lunes + 0h martes? no, martes es laboral: 8h martes + 1h miércoles = 9h? 
    // Mejor: feriado miércoles completo: martes 16:00 → jueves 10:00 = 1h + 1h = 2h
    const secs = businessSecondsBetween(withHoliday, d('2024-06-11T16:00:00Z'), d('2024-06-13T10:00:00Z'));
    expect(secs).toBe(2 * 3600);
  });

  it('fuera de horario completo devuelve 0', () => {
    const secs = businessSecondsBetween(WEEKDAY_9_17, d('2024-06-08T10:00:00Z'), d('2024-06-09T10:00:00Z'));
    expect(secs).toBe(0);
  });
});

describe('businessHours — addBusinessSeconds y computeDueAt', () => {
  it('suma segundos hábiles saltando noche y fin de semana', () => {
    // Viernes 16:00 + 2h hábiles → lunes 10:00
    const due = addBusinessSeconds(WEEKDAY_9_17, d('2024-06-14T16:00:00Z'), 2 * 3600);
    expect(due.toISOString()).toBe('2024-06-17T10:00:00.000Z');
  });

  it('computeDueAt en modo calendario suma directo', () => {
    const due = computeDueAt(UTC, d('2024-06-10T10:00:00Z'), 3600, false);
    expect(due!.toISOString()).toBe('2024-06-10T11:00:00.000Z');
  });

  it('computeDueAt respeta horario laboral', () => {
    // Lunes 16:00 + 2h hábiles → martes 11:00 (1h lunes + 1h martes)
    const due = computeDueAt(WEEKDAY_9_17, d('2024-06-10T16:00:00Z'), 2 * 3600, true);
    expect(due!.toISOString()).toBe('2024-06-11T10:00:00.000Z');
  });

  it('target null devuelve null', () => {
    expect(computeDueAt(WEEKDAY_9_17, d('2024-06-10T10:00:00Z'), null, true)).toBeNull();
  });
});

describe('businessHours — elapsedBusinessSeconds', () => {
  it('modo business usa horario; modo calendar usa wall-clock', () => {
    const from = d('2024-06-14T16:00:00Z'); // viernes
    const to = d('2024-06-17T10:00:00Z');   // lunes
    expect(elapsedBusinessSeconds(WEEKDAY_9_17, from, to, true)).toBe(2 * 3600);
    expect(elapsedBusinessSeconds(WEEKDAY_9_17, from, to, false)).toBe(66 * 3600);
  });
});
