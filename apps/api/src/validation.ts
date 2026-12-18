import { MAX_PEOPLE } from '@santa/solver';
import type { Wish } from '@santa/contracts';
import { bad, Problem } from './errors.ts';

export const MAX_BODY = 48 * 1024;
export const MIN_PEOPLE = 3;
export const ID = /^[\w-]{16}$/;
export const DAY = 86_400_000;
const currencies = new Set(Intl.supportedValuesOf('currency'));
const control = /[\p{Cc}\p{Cs}\u200B\u202A-\u202E\u2066-\u2069\uFEFF]/u;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

export type Fields = Record<string, unknown>;
export function record(value: unknown): Fields {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) bad();
  return value as Fields;
}

export function only(body: Fields, ...keys: string[]) {
  if (Object.keys(body).some(k => !keys.includes(k))) bad('Unexpected fields. Please refresh and try again.');
}

export function parseBody(payload: string, contentType?: string): Fields {
  if (Buffer.byteLength(payload) > MAX_BODY) throw new Problem(413, 'TOO_LARGE', 'Request too large.');
  if (contentType?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    throw new Problem(415, 'JSON_REQUIRED', 'Use an application/json request.');
  }
  try {
    return record(JSON.parse(payload));
  } catch {
    bad('Invalid JSON request.');
  }
}

export function text(value: unknown, field: string, limit: number, optional = false): string {
  if (optional && value === undefined) return '';
  if (typeof value !== 'string') bad('Check ' + field + '.');
  const result = value.normalize('NFC').trim();
  if ((!optional && !result) || result.length > limit || control.test(result)) {
    bad('Check ' + field + ' (up to ' + limit + ' characters, single line).');
  }
  return result;
}

export function bool(value: unknown): boolean {
  if (typeof value !== 'boolean') bad();
  return value;
}

export function memberId(value: unknown): string {
  if (typeof value !== 'string' || !ID.test(value)) bad('Choose a member of this exchange.');
  return value;
}

export function nameKey(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ');
}

export function giftAmount(budget: unknown, value: unknown) {
  const currency = text(value, 'currency', 3).toUpperCase();
  if (!currencies.has(currency)) bad('Choose a valid currency.');
  const precision = Math.min(2, new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2);
  const factor = 10 ** precision;
  if (typeof budget !== 'number' || !Number.isFinite(budget) || budget < 0.01 || budget > 10_000_000 ||
      Math.round(budget * factor) / factor !== budget) {
    bad('Set a positive amount up to 10,000,000 with at most ' + precision + ' decimal places.');
  }
  return { budget, currency };
}

/** Calendar labels in the exchange zone, not locale-dependent browser/server dates. */
export function localDay(timezone: string, now: number): string {
  try {
    const values = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    const byType = Object.fromEntries(values.map(({ type, value }) => [type, value]));
    return [byType.year, byType.month, byType.day].join('-');
  } catch {
    bad('Choose a valid time zone.');
  }
}

export function dateSettings(input: Fields, now: number) {
  const timezone = text(input.timezone, 'time zone', 64);
  if (!/^[A-Za-z][A-Za-z0-9_+./-]*$/.test(timezone)) bad('Choose a valid time zone.');
  const deadline = text(input.deadline, 'gift date', 10);
  const today = localDay(timezone, now);
  const date = Date.parse(deadline + 'T00:00:00Z');
  if (!dayPattern.test(deadline) || !Number.isFinite(date) || new Date(date).toISOString().slice(0, 10) !== deadline ||
      deadline < today || date > Date.parse(today) + 366 * DAY) {
    bad('Choose today or a date within the next 366 days in your exchange time zone.');
  }
  // Expiry uses a documented UTC cutoff rather than a locale-dependent implicit midnight.
  const expiresAt = Math.floor((date + 90 * DAY) / 1000);
  return { deadline, timezone, expiresAt };
}

export function wishes(value: unknown): Wish[] {
  if (!Array.isArray(value) || value.length > 5) bad('Choose up to five wishes.');
  return value.map(entry => {
    const fields = record(entry);
    only(fields, 'title', 'url', 'note');
    const title = text(fields.title, 'wish', 80);
    const note = text(fields.note, 'note', 160, true);
    const url = text(fields.url, 'link', 400, true);
    if (url) {
      const parsed = URL.parse(url);
      if (!/^https:\/\//i.test(url) || !parsed || parsed.protocol !== 'https:' || parsed.username || parsed.password ||
        parsed.href.length > 400 || /[\s\\]/u.test(url)) bad('Use a valid https:// link without sign-in details (up to 400 characters).');
    }
    return { title, note, url };
  });
}

export function blocked(value: unknown, self: string, ids: Set<string>) {
  if (!Array.isArray(value) || value.length >= MAX_PEOPLE) bad('Check the people you selected.');
  const result = value.map(memberId);
  if (result.some(id => self === id || !ids.has(id)) || new Set(result).size !== result.length) {
    bad('Select different participants, not yourself.');
  }
  return result;
}

export function exclusions(value: unknown, ids: Set<string>): [string, string][] {
  if (!Array.isArray(value) || value.length > MAX_PEOPLE * (MAX_PEOPLE - 1) / 2) bad('Check your exclusions.');
  const seen = new Set<string>();
  return value.map(pair => {
    if (!Array.isArray(pair) || pair.length !== 2) bad('Choose a pair of participants.');
    const [a,b] = pair.map(memberId);
    const key = [a,b].sort().join(':');
    if (a === b || !ids.has(a) || !ids.has(b) || seen.has(key)) bad('Choose two distinct participants for each unique pair.');
    seen.add(key);
    return [a,b];
  });
}
