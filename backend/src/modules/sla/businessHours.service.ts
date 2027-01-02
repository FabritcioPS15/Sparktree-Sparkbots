import { supabase } from '../../core/config/supabase';

/**
 * Motor de tiempo hábil para SLA.
 *
 * Modelo de horario (fuente de verdad, en orden):
 *  1. business_hour_intervals (varios intervalos por día ISO 1=Lun..7=Dom)
 *  2. business_hours legacy (un intervalo por día, nombre en español)
 *  3. Sin configuración → se interpreta como 24/7 (documentado).
 *
 * business_day_exceptions puede cerrar un día o definir horario especial.
 * Zona horaria: organizations.timezone (IANA), fallback 'UTC'.
 * Todos los timestamps se almacenan en UTC; la conversión a hora local se
 * hace con Intl.DateTimeFormat (sin dependencias nuevas).
 */

export interface BusinessInterval {
  dayOfWeek: number; // ISO 1..7
  startMinutes: number; // minutos desde medianoche local
  endMinutes: number;   // puede ser <= startMinutes → cruza medianoche
  label?: string | null;
}

export interface DayException {
  date: string; // YYYY-MM-DD local
  isClosed: boolean;
  openMinutes?: number | null;
  closeMinutes?: number | null;
  label?: string | null;
}

export interface OrgSchedule {
  timezone: string;
  intervals: BusinessInterval[];
  exceptions: DayException[];
}

const LEGACY_DAY_MAP: Record<string, number> = {
  'lunes': 1, 'martes': 2, 'miércoles': 3, 'miercoles': 3, 'jueves': 4,
  'viernes': 5, 'sábado': 6, 'sabado': 6, 'domingo': 7,
};

const MAX_BUSINESS_ITERATIONS = 370 * 4; // ~4 años de días iterados como tope de seguridad

// ---------- utilidades de zona horaria ----------

interface WallParts { year: number; month: number; day: number; hour: number; minute: number; second: number; }

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string): Intl.DateTimeFormat {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    });
    dtfCache.set(tz, f);
  }
  return f;
}

export function isValidTimezone(tz: string): boolean {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; }
  catch { return false; }
}

/** Descompone un instante UTC en sus partes de reloj local en `tz`. */
export function wallParts(date: Date, tz: string): WallParts {
  const parts = formatter(tz).formatToParts(date);
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0);
  let hour = get('hour');
  if (hour === 24) hour = 0; // algunos motores reportan medianoche como 24
  return {
    year: get('year'), month: get('month'), day: get('day'),
    hour, minute: get('minute'), second: get('second'),
  };
}

/** "YYYY-MM-DD" de la fecha local de `date` en `tz`. */
export function localDateKey(date: Date, tz: string): string {
  const p = wallParts(date, tz);
  const mm = String(p.month).padStart(2, '0');
  const dd = String(p.day).padStart(2, '0');
  return `${p.year}-${mm}-${dd}`;
}

function isoWeekdayOfLocalDate(year: number, month: number, day: number): number {
  // Date.UTC interpreta como UTC; el día de semana es independiente de la zona.
  const d = new Date(Date.UTC(year, month - 1, day));
  const jsDay = d.getUTCDay(); // 0=Domingo
  return jsDay === 0 ? 7 : jsDay; // ISO 1=Lun..7=Dom
}

/**
 * Convierte una hora de reloj local ("YYYY-MM-DD" + minutos desde medianoche)
 * a un instante UTC. Resuelve el offset DST con una doble pasada.
 */
export function localWallToUtc(dateKey: string, minutes: number, tz: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  const hh = Math.floor(minutes / 60);
  const mm = minutes % 60;
  // Primera estimación: tratar la hora local como si fuera UTC
  let utcMs = Date.UTC(y, m - 1, d, hh, mm, 0);
  for (let i = 0; i < 2; i++) {
    const p = wallParts(new Date(utcMs), tz);
    const actualMinutes = p.hour * 60 + p.minute;
    const localDayKey = localDateKey(new Date(utcMs), tz);
    const dayDelta = dayDiff(dateKey, localDayKey);
    const drift = (dayDelta * 1440) + (minutes - actualMinutes);
    if (drift === 0) break;
    utcMs += drift * 60_000;
  }
  return new Date(utcMs);
}

function dayDiff(aKey: string, bKey: string): number {
  const [ay, am, ad] = aKey.split('-').map(Number);
  const [by, bm, bd] = bKey.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

// ---------- carga del horario ----------

function parseTimeToMinutes(value: any): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return value; // ya en minutos (raro)
  const s = String(value).trim();
  const m = s.match(/^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const hm = s.match(/^([01]?\d|2[0-3])\.(\d{2})$/); // "HH.MM"
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  return null;
}

/**
 * Carga el horario laboral de la organización.
 * Fallback: si business_hour_intervals está vacía pero existe la tabla legacy
 * business_hours (un intervalo por día, nombre en español), se usa esa.
 * Si ambas están vacías → intervals vacío = 24/7.
 */
export async function getOrgSchedule(organizationId: string): Promise<OrgSchedule> {
  const [{ data: org }, { data: intervals }, { data: exceptions }, { data: legacy }] = await Promise.all([
    supabase.from('organizations').select('timezone').eq('id', organizationId).maybeSingle(),
    supabase.from('business_hour_intervals')
      .select('day_of_week, start_time, end_time, label')
      .eq('organization_id', organizationId),
    supabase.from('business_day_exceptions')
      .select('exception_date, is_closed, open_time, close_time, label')
      .eq('organization_id', organizationId),
    supabase.from('business_hours')
      .select('day, open_time, close_time')
      .eq('organization_id', organizationId),
  ]);

  const tz = (org?.timezone && isValidTimezone(org.timezone)) ? org.timezone : 'UTC';

  let parsed: BusinessInterval[] = (intervals || [])
    .map((r: any) => {
      const start = parseTimeToMinutes(r.start_time);
      const end = parseTimeToMinutes(r.end_time);
      if (start == null || end == null || start === end) return null;
      return { dayOfWeek: Number(r.day_of_week), startMinutes: start, endMinutes: end, label: r.label };
    })
    .filter(Boolean) as BusinessInterval[];

  if (parsed.length === 0) {
    parsed = (legacy || [])
      .map((r: any) => {
        const dow = LEGACY_DAY_MAP[String(r.day || '').toLowerCase()];
        const start = parseTimeToMinutes(r.open_time);
        const end = parseTimeToMinutes(r.close_time);
        if (!dow || start == null || end == null || start === end) return null;
        return { dayOfWeek: dow, startMinutes: start, endMinutes: end };
      })
      .filter(Boolean) as BusinessInterval[];
  }

  const parsedExceptions: DayException[] = (exceptions || [])
    .map((r: any) => {
      const open = parseTimeToMinutes(r.open_time);
      const close = parseTimeToMinutes(r.close_time);
      return {
        date: String(r.exception_date).slice(0, 10),
        isClosed: Boolean(r.is_closed),
        openMinutes: open,
        closeMinutes: close,
        label: r.label,
      };
    })
    .filter(e => e.date);

  return { timezone: tz, intervals: parsed, exceptions: parsedExceptions };
}

// ---------- evaluación del horario ----------

function exceptionFor(schedule: OrgSchedule, localKey: string): DayException | undefined {
  return schedule.exceptions.find(e => e.date === localKey);
}

/** Intervalos efectivos de un día local concreto (considera excepción). */
function intervalsForLocalDay(schedule: OrgSchedule, year: number, month: number, day: number): BusinessInterval[] {
  const localKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const ex = exceptionFor(schedule, localKey);
  const dow = isoWeekdayOfLocalDate(year, month, day);
  if (ex) {
    if (ex.isClosed) return [];
    if (ex.openMinutes != null && ex.closeMinutes != null && ex.openMinutes !== ex.closeMinutes) {
      return [{ dayOfWeek: dow, startMinutes: ex.openMinutes, endMinutes: ex.closeMinutes }];
    }
    return schedule.intervals.filter(i => i.dayOfWeek === dow);
  }
  return schedule.intervals.filter(i => i.dayOfWeek === dow);
}

/**
 * Instantes UTC [startUtc, endUtc) de los intervalos laborables que tocan el
 * día local indicado. Un intervalo con end<=start cruza medianoche: su parte
 * final pertenece al día siguiente.
 */
function businessWindowsForLocalDay(
  schedule: OrgSchedule,
  year: number, month: number, day: number,
): Array<{ start: Date; end: Date }> {
  const windows: Array<{ start: Date; end: Date }> = [];
  const localKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const intervals = intervalsForLocalDay(schedule, year, month, day);

  // Remanente del día anterior: intervalos que empezaron ayer y cruzan
  // medianoche hacia hoy (end <= start). Se evalúa siempre, incluso si hoy
  // no tiene intervalos propios.
  const dayStartUtc = localWallToUtc(localKey, 0, schedule.timezone);
  const prevKey = addDaysKey(localKey, -1);
  const [py, pm, pd] = prevKey.split('-').map(Number);
  const prevIntervals = intervalsForLocalDay(schedule, py, pm, pd);
  for (const piv of prevIntervals) {
    if (piv.endMinutes <= piv.startMinutes) {
      const pStart = localWallToUtc(prevKey, piv.startMinutes, schedule.timezone);
      const pEnd = localWallToUtc(localKey, piv.endMinutes, schedule.timezone);
      if (pEnd > dayStartUtc && pStart < dayStartUtc) {
        windows.push({ start: pStart, end: pEnd });
      }
    }
  }

  for (const iv of intervals) {
    const startUtc = localWallToUtc(localKey, iv.startMinutes, schedule.timezone);
    let endUtc = localWallToUtc(localKey, iv.endMinutes, schedule.timezone);
    // end <= start → el cierre es del día siguiente
    if (iv.endMinutes <= iv.startMinutes) {
      endUtc = localWallToUtc(addDaysKey(localKey, 1), iv.endMinutes, schedule.timezone);
    }
    windows.push({ start: startUtc, end: endUtc });
  }
  const sorted = windows.sort((a, b) => a.start.getTime() - b.start.getTime());
  const merged: Array<{ start: Date; end: Date }> = [];
  for (const window of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && window.start.getTime() <= previous.end.getTime()) {
      if (window.end > previous.end) previous.end = window.end;
    } else {
      merged.push({ ...window });
    }
  }
  return merged;
}

function addDaysKey(key: string, delta: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${mm}-${dd}`;
}

/** ¿El instante `at` cae dentro del horario laboral? */
export function isBusinessTime(schedule: OrgSchedule, at: Date): boolean {
  if (schedule.intervals.length === 0) return true; // sin horario = 24/7
  const p = wallParts(at, schedule.timezone);
  const key = localDateKey(at, schedule.timezone);
  const [y, m, d] = key.split('-').map(Number);
  const windows = businessWindowsForLocalDay(schedule, y, m, d);
  const t = at.getTime();
  return windows.some(w => t >= w.start.getTime() && t < w.end.getTime());
}

/**
 * Segundos de tiempo hábil transcurridos entre `from` y `to`.
 * Fuera de horario no cuenta. Itera día a día en la zona de la organización.
 */
export function businessSecondsBetween(schedule: OrgSchedule, from: Date, to: Date): number {
  if (to.getTime() <= from.getTime()) return 0;
  if (schedule.intervals.length === 0) {
    return (to.getTime() - from.getTime()) / 1000;
  }
  let seconds = 0;
  let cursor = from;
  let guard = 0;
  while (cursor.getTime() < to.getTime() && guard++ < MAX_BUSINESS_ITERATIONS) {
    const key = localDateKey(cursor, schedule.timezone);
    const [y, m, d] = key.split('-').map(Number);
    const windows = businessWindowsForLocalDay(schedule, y, m, d);
    const t = cursor.getTime();
    const win = windows.find(w => t < w.end.getTime() && t >= w.start.getTime())
      || windows.find(w => t < w.start.getTime());
    if (!win) {
      // No quedan ventanas hoy: saltar al inicio del día siguiente
      cursor = localWallToUtc(addDaysKey(key, 1), 0, schedule.timezone);
      continue;
    }
    if (t < win.start.getTime()) {
      cursor = win.start > to ? to : win.start;
      continue;
    }
    const segEnd = win.end < to ? win.end : to;
    seconds += (segEnd.getTime() - cursor.getTime()) / 1000;
    cursor = segEnd;
  }
  return seconds;
}

/**
 * Instante UTC en el que se habrán cumplido `targetSeconds` de tiempo hábil
 * contados desde `start`. Equivale a addBusinessSeconds sobre calendario.
 */
export function addBusinessSeconds(schedule: OrgSchedule, start: Date, targetSeconds: number): Date {
  if (targetSeconds <= 0) return new Date(start.getTime());
  if (schedule.intervals.length === 0) {
    return new Date(start.getTime() + targetSeconds * 1000);
  }
  let remaining = targetSeconds;
  let cursor = start;
  let guard = 0;
  while (remaining > 0 && guard++ < MAX_BUSINESS_ITERATIONS) {
    const key = localDateKey(cursor, schedule.timezone);
    const [y, m, d] = key.split('-').map(Number);
    const windows = businessWindowsForLocalDay(schedule, y, m, d);
    const t = cursor.getTime();
    const win = windows.find(w => t < w.end.getTime() && t >= w.start.getTime())
      || windows.find(w => t < w.start.getTime());
    if (!win) {
      cursor = localWallToUtc(addDaysKey(key, 1), 0, schedule.timezone);
      continue;
    }
    if (t < win.start.getTime()) {
      cursor = win.start;
      continue;
    }
    const availableSec = (win.end.getTime() - cursor.getTime()) / 1000;
    if (availableSec >= remaining) {
      return new Date(cursor.getTime() + remaining * 1000);
    }
    remaining -= availableSec;
    cursor = win.end;
  }
  return cursor; // tope de seguridad alcanzado
}

/** Versión calendario: suma segundos directamente (sin horario laboral). */
export function addCalendarSeconds(start: Date, targetSeconds: number): Date {
  return new Date(start.getTime() + targetSeconds * 1000);
}

export function elapsedBusinessSeconds(schedule: OrgSchedule, from: Date, to: Date, businessMode: boolean): number {
  return businessMode ? businessSecondsBetween(schedule, from, to) : (to.getTime() - from.getTime()) / 1000;
}

export function computeDueAt(
  schedule: OrgSchedule,
  start: Date,
  targetSeconds: number | null | undefined,
  businessMode: boolean,
): Date | null {
  if (targetSeconds == null) return null;
  return businessMode
    ? addBusinessSeconds(schedule, start, targetSeconds)
    : addCalendarSeconds(start, targetSeconds);
}
