import type { ErrorResponse } from '@santa/contracts';
import { codeChallenge, entryPath, settingsFor, toBase64Url, validCallback } from './policy.ts';
import type { AuthConfig, Intent, PKCE } from './policy.ts';

export const getConfig = () => settingsFor(window.location, {
  local: process.env.NEXT_PUBLIC_LOCAL_DEMO === 'true',
  api: process.env.NEXT_PUBLIC_API_URL,
  domain: process.env.NEXT_PUBLIC_COGNITO_DOMAIN,
  client: process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID,
});

export class RequestFailure extends Error {
  readonly code: string;
  constructor(code: string, message: string) {super(message); this.code = code;}
}

const explain: Record<string, string> = {
  VERSION_CONFLICT: 'Someone just changed this exchange. Check the latest details and try again.',
  NO_DRAW: 'No draw works with these rules. Invite more people or ask everyone to review their exclusions. No names were drawn.',
  NO_REPAIR: 'We can’t make a valid draw while keeping the remaining protected gifts and rules. Nobody has been removed.',
  INVALID_INVITE: 'This invitation isn’t valid anymore. Ask the organiser for a new link.',
  UNAUTHORIZED: 'Your session has ended. Sign in again to continue.',
  FORBIDDEN: 'You don’t have access to that action.',
  NOT_FOUND: 'That exchange is no longer available to you.',
  FROZEN: 'The draw has already happened. Wishlists and rules can’t change now.',
  NETWORK: 'We couldn’t reach the exchange. Check your connection and refresh before trying again.',
  EXPIRED: 'Sign-in timed out or came from a different tab. Please sign in again here.',
};
export function friendly(error: unknown) {
  if (error instanceof RequestFailure) return explain[error.code] ?? error.message;
  return 'Something went wrong. Please try again.';
}

async function json(path: string, init: RequestInit) {
  try {
    const response = await fetch(path, {
      ...init, redirect: 'error', credentials: 'omit', cache: 'no-store',
      referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || body === null) {
      const fault = body as Partial<ErrorResponse> | null;
      const code = fault?.code ?? (response.status === 401 ? 'UNAUTHORIZED' : 'REQUEST_FAILED');
      throw new RequestFailure(code, response.status < 500 && fault?.code && typeof fault.message === 'string'
        ? fault.message : 'We couldn’t complete that request. Please try again.');
    }
    return body;
  } catch (error) {
    if (error instanceof RequestFailure) throw error;
    throw new RequestFailure('NETWORK', 'Not connected');
  }
}

export function request<T>(config: AuthConfig, token: string, path: string, body?: unknown): Promise<T> {
  if (!config.local && path.startsWith('/local/')) throw new RequestFailure('FORBIDDEN', 'Disabled');
  return json(config.api + '/api' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(token ? {Authorization: 'Bearer ' + token} : {}),
      ...(body !== undefined ? {'Content-Type': 'application/json'} : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

// Only the access token lives for the current browser tab. Never store an ID
// token, refresh token, recipient, wishlist or draw graph on the client.
export interface Session { token: string; until: number; demo: boolean }
const PKCE_KEY = 'sss:pkce';
const sessionKey = (config: AuthConfig) => 'sss:access:' + config.api + ':' + config.client;
export function session(config: AuthConfig): Session | null {
  try {
    const value: Session | null = JSON.parse(sessionStorage.getItem(sessionKey(config)) ?? 'null');
    if (value && value.until > Date.now() && typeof value.token === 'string' && (!value.demo || config.local)) return value;
    clearSession(config);
  } catch { /* Storage may be disabled. Never fall back to persistent storage. */ }
  return null;
}
export function storeSession(config: AuthConfig, token: string, seconds: number, demo = false): Session {
  const value = {token, until: Date.now() + Math.max(1, seconds - 10) * 1000, demo};
  try {sessionStorage.setItem(sessionKey(config), JSON.stringify(value));} catch { /* In-memory only */ }
  return value;
}
export function clearSession(config: AuthConfig) {
  try {
    sessionStorage.removeItem(sessionKey(config));
    sessionStorage.removeItem(PKCE_KEY);
  } catch { /* The in-memory session will also be cleared by the caller. */ }
}
export function callbackURL() {return window.location.origin + entryPath;}
const random = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
export async function startLogin(config: AuthConfig, intent: Intent, invite: string) {
  if (config.local) return;
  const verifier = random(), state = random();
  const data: PKCE = {verifier, state, until: Date.now() + 600000, intent, invite};
  const params = new URLSearchParams({
    client_id: config.client, redirect_uri: callbackURL(), response_type:'code',
    scope:'openid email profile', code_challenge_method:'S256',
    code_challenge: await codeChallenge(verifier), state,
  });
  try {sessionStorage.setItem(PKCE_KEY, JSON.stringify(data));}
  catch {throw new RequestFailure('STORAGE', 'Enable session storage for this site to sign in.');}
  window.location.assign(config.domain + '/oauth2/authorize?' + params);
}

export async function finishLogin(config: AuthConfig, url: URL) {
  let data: PKCE | null = null;
  try {
    const saved = sessionStorage.getItem(PKCE_KEY);
    sessionStorage.removeItem(PKCE_KEY);
    data = JSON.parse(saved ?? 'null');
  } catch { /* Reject malformed and unavailable login state. */ }
  if (config.local || !validCallback(data, url, Date.now())) throw new RequestFailure('EXPIRED','Invalid login');
  const body = new URLSearchParams({
    grant_type: 'authorization_code', code: url.searchParams.get('code')!,
    client_id: config.client, redirect_uri: callbackURL(), code_verifier: data.verifier,
  });
  const reply = await json(config.domain + '/oauth2/token', {
    method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body,
  });
  if (typeof reply.access_token !== 'string' || !reply.access_token || !Number.isFinite(reply.expires_in) ||
      reply.expires_in <= 0 || reply.token_type?.toLowerCase() !== 'bearer') {
    throw new RequestFailure('EXPIRED', 'Invalid access token');
  }
  // No client-side JWT claims are trusted. The API authorizer validates the
  // signed access token; the server returns only this subject’s role per room.
  return { user: storeSession(config, reply.access_token, reply.expires_in), intent:data.intent, invite:data.invite };
}
export async function endLogin(config: AuthConfig, token: string) {
  clearSession(config);
  if (config.local) {
    await request(config, token, '/local/logout', {});
    return;
  }
  const params = new URLSearchParams({client_id: config.client, logout_uri: callbackURL()});
  window.location.replace(config.domain + '/logout?' + params);
}
