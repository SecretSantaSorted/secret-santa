/** Browser-only policy functions kept separate for unit testing. */
export interface PublicSettings { local: boolean; api?: string; domain?: string; client?: string }
export interface AuthConfig { local: boolean; api: string; domain: string; client: string }
export type Intent = 'create' | 'join' | 'list';
export type LocationInfo = Pick<Location, 'origin' | 'hostname' | 'protocol' | 'port'>;

function httpsOrigin(value?: string) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value.replace(/\/$/, '') ? url.origin : '';
  } catch { return ''; }
}

/** Don't send keys or login details to paths derived from a URL/query parameter.
 * A LAN address, hosted demo bundle, or incomplete AWS config always fails closed.
 */
export function settingsFor(loc: LocationInfo, input: PublicSettings): AuthConfig | null {
  const loopback = loc.hostname === '127.0.0.1' || loc.hostname === 'localhost';
  if (input.local) {
    if (!loopback) return null;
    const api = loc.port === '3000' ? 'http://127.0.0.1:8787' : loc.origin;
    return { local: true, api, domain: '', client: '' };
  }
  const api = httpsOrigin(input.api), domain = httpsOrigin(input.domain);
  const client = input.client ?? '';
  if (!api || !domain || !/^[a-zA-Z0-9_-]{1,128}$/.test(client)) return null;
  if (!loopback && loc.protocol !== 'https:') return null;
  return { local: false, api, domain, client };
}

export function invitation(value: string) {
  const text = value.trim();
  if (/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{32}$/.test(text)) return text;
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    const fragment = new URLSearchParams(url.hash.slice(1));
    if (fragment.getAll('invite').length !== 1) return '';
    const code = fragment.get('invite') ?? '';
    return /^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{32}$/.test(code) ? code : '';
  } catch { return ''; }
}

export const entryPath = '/exchange/';
export function entryIntent(url: URL): Intent {
  if (url.hash.startsWith('#invite=') || url.searchParams.get('start') === 'join') return 'join';
  if (url.searchParams.get('start') === 'create') return 'create';
  return 'list';
}

/** Only render secure web links. Never use a member-supplied URL as an image. */
export function safeWishLink(value?: string) {
  if (!value || !/^https:\/\//i.test(value) || /[\s\\]/u.test(value) || value.length > 400) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && url.href.length <= 400 ? url : null;
  } catch { return null; }
}

export function toBase64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function codeChallenge(verifier: string) {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}
export interface PKCE { state: string; verifier: string; until: number; intent: Intent; invite: string }
export function validCallback(data: PKCE | null, url: URL, now: number): data is PKCE {
  const query = url.searchParams;
  return !!data && !query.has('error') && query.getAll('state').length === 1 &&
    query.getAll('code').length === 1 && !!query.get('code') && data.state === query.get('state') &&
    data.until > now && data.until <= now + 600000 &&
    /^[a-zA-Z0-9_-]{43,128}$/.test(data.verifier) && /^[a-zA-Z0-9_-]{43,128}$/.test(data.state) &&
    ['list', 'join', 'create'].includes(data.intent);
}

/** Gift dates are calendar days, not midnight timestamps on the viewer's device. */
export function dayInZone(zone: string, offset = 0, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone,
  }).formatToParts(now);
  const part = (name: string) => Number(parts.find((p) => p.type === name)?.value);
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day') + offset)).toISOString().slice(0, 10);
}
export function giftDay(value: string) {
  return new Intl.DateTimeFormat('en-GB', {year:'numeric', month:'short', day:'numeric', timeZone:'UTC'})
    .format(new Date(value + 'T12:00:00Z'));
}
export function nextChristmas(zone: string) {
  const today = dayInZone(zone);
  const year = Number(today.slice(0, 4));
  const christmas = year + '-12-25';
  return christmas < today ? (year + 1) + '-12-25' : christmas;
}
/** Pure dirty-state checks so unsaved-changes guards match save normalization. */
export interface WishFields { title: string; url?: string; note?: string }
export function normalizeWishes(items: WishFields[]) {
  return items
    .map(item => ({
      title: item.title.trim(),
      url: (item.url ?? '').trim(),
      note: (item.note ?? '').trim(),
    }))
    .filter(item => item.title || item.url || item.note);
}
export function hasUnsavedWishlist(draft: WishFields[], saved: WishFields[], avoidDraft: string, avoidSaved: string) {
  if (avoidDraft.trim() !== avoidSaved.trim()) return true;
  const a = normalizeWishes(draft), b = normalizeWishes(saved);
  if (a.length !== b.length) return true;
  return a.some((item, i) => item.title !== b[i].title || item.url !== b[i].url || item.note !== b[i].note);
}
export function hasUnsavedBlocked(draft: string[], saved: string[], validIds: string[]) {
  const allowed = new Set(validIds);
  const normalize = (ids: string[]) => Array.from(new Set(ids.filter(id => allowed.has(id)))).sort();
  const a = normalize(draft), b = normalize(saved);
  return a.length !== b.length || a.some((id, i) => id !== b[i]);
}

export function cash(value: number, currency: string) {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-GB', {
    style: 'currency', currency, minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(value);
}
