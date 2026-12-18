import type { ExchangeResponse, ExchangeList } from '@santa/contracts';
import { bad, badInvite, conflict, forbidden, frozen, missing, Problem } from './errors.ts';
import {
  active, close, create, draw, join, memberFor, note, removeMember, requireHost,
  requireOpen, reveal, rotateInvite, setLock, stopPlaying, summary, update, view,
} from './model.ts';
import { bool, exclusions, ID, localDay, memberId, only } from './validation.ts';
import type { Fields } from './validation.ts';
import type { Store } from './store.ts';

export interface Request {
  method: string;
  path: string;
  cursor?: string;
  body: Fields;
}

export async function exchangeApi(store: Store, subject: string, request: Request):
    Promise<ExchangeResponse | ExchangeList | {ok: true}> {
  const {method, path, body, cursor} = request;
  const now = Date.now();
  if (path === '/api/exchanges') {
    if (method === 'GET') {
      if (cursor !== undefined && !ID.test(cursor)) bad('Invalid page cursor.');
      const { states, nextCursor } = await store.list(subject, cursor);
      // Pointers are not an authorization grant. Re-check the actual membership at read time.
      const exchanges = states.flatMap(s => {
        const member = s.members.find(m => m.subject === subject);
        return member ? [summary(s, member)] : [];
      });
      return { exchanges, ...(nextCursor ? {nextCursor} : {}) };
    }
    if (method === 'POST') {
      only(body, 'name', 'budget', 'currency', 'deadline', 'timezone', 'displayName', 'city', 'participating');
      const state = create(subject, body, now);
      const invite = rotateInvite(state, now);
      await store.commit(undefined, state);
      return { exchange: view(state, state.members[0]), invite };
    }
    missing();
  }

  if (path === '/api/join' && method === 'POST') {
    only(body, 'invite', 'displayName', 'city');
    const invite = typeof body.invite === 'string' ? body.invite.trim() : '';
    if (!/^[\w-]{16}\.[\w-]{32}$/.test(invite)) badInvite();
    const prior = await store.read(invite.slice(0, 16));
    if (!prior) badInvite();
    const state = structuredClone(prior);
    if (join(state, subject, invite, body, now)) {
      state.version++;
      await store.commit(prior, state);
    }
    return { exchange: view(state, memberFor(state, subject)) };
  }

  const route = /^\/api\/exchanges\/([\w-]{16})(?:\/([a-z-]+))?$/.exec(path);
  if (!route) missing();
  const [, id, action] = route;
  const before = await store.read(id);
  if (!before) missing();
  const state = structuredClone(before);
  const me = memberFor(state, subject);
  if (method === 'GET' && !action) return {exchange: view(state, me)};
  if (method !== 'POST' || !action) missing();

  // No caller-supplied user identity or role. Check host-only actions before concurrency information.
  if (['exclusions','invite','draw','preview-remove','remove','stop-playing','close','delete'].includes(action)) requireHost(me);
  if (!Number.isSafeInteger(body.version) || (body.version as number) < 1) bad('An exchange revision is required.');
  if (action === 'draw' && state.status === 'drawn' && body.version === state.drawnFrom) {
    only(body, 'version');
    return {exchange: view(state, me)}; // retry of the original successful draw, never a redraw
  }
  if (body.version !== before.version) conflict();
  const extras: Omit<ExchangeResponse, 'exchange'> = {};
  switch (action) {
    case 'profile':
      only(body, 'version', 'displayName', 'city', 'wishlist', 'blocked', 'avoid');
      if (Object.keys(body).length < 2) bad();
      update(state, me, body, now);
      break;
    case 'invite':
      only(body, 'version');
      extras.invite = rotateInvite(state, now);
      note(state, now, 'A new invitation replaced the old one.');
      break;
    case 'exclusions':
      only(body, 'version', 'exclusions');
      requireOpen(state, now);
      state.exclusions = exclusions(body.exclusions, new Set(active(state).map(m => m.id)));
      break;
    case 'draw':
      only(body, 'version');
      draw(state, now);
      break;
    case 'reveal': {
      only(body, 'version');
      const opened = me.opened;
      extras.recipient = reveal(state, me);
      if (opened) return {exchange: view(state, me), ...extras};
      break;
    }
    case 'lock': {
      only(body, 'version', 'locked', 'assignmentVersion');
      const original = me.locked;
      setLock(state, me, body);
      if (me.locked === original) return {exchange: view(state, me)};
      break;
    }
    case 'withdrawal':
      only(body, 'version', 'leaving');
      if (me.role === 'host') forbidden();
      if (state.status !== 'drawn') frozen();
      if (me.leaving === body.leaving) return {exchange: view(state, me)};
      me.leaving = bool(body.leaving);
      break;
    case 'preview-remove':
    case 'remove': {
      only(body, 'version', 'memberId');
      const targetId = memberId(body.memberId);
      const target = state.members.find(m => m.id === targetId);
      if (!target) bad('Choose a participant in this exchange.');
      // Without the participant's consent, repeated hypothetical probes could
      // reveal information about locked edges. Consent and repair share a CAS.
      if (target.role === 'host') forbidden();
      if (state.status === 'drawn' && !target.leaving) {
        throw new Problem(409, 'CONSENT_REQUIRED', 'The participant must request to leave before you can check a change.');
      }
      const repair = removeMember(state, target, now);
      if (repair) extras.repair = repair;
      if (action === 'preview-remove') {
        // Never use the hypothetical view here: it could expose whether the host's own
        // assignment, acknowledgement or a personal exclusion would change.
        return { exchange: view(before, memberFor(before, subject)), ...extras };
      }
      // A host removal revokes the invitation previously shared with that
      // person. A voluntary pre-draw leave is not an expulsion.
      if (state.status === 'open') {
        state.inviteDigest = null;
        if (localDay(state.timezone, now) <= state.deadline) extras.invite = rotateInvite(state, now);
      }
      break;
    }
    case 'stop-playing': {
      only(body, 'version', 'confirmed');
      if (body.confirmed !== true) bad('Confirm that you want to stop gifting and keep organizing.');
      const repair = stopPlaying(state, me, now);
      if (repair) extras.repair = repair;
      break;
    }
    case 'leave':
      only(body, 'version');
      removeMember(state, me, now);
      state.version++;
      await store.commit(before, state);
      return {ok:true};
    case 'close':
      only(body, 'version');
      close(state, now);
      break;
    case 'delete':
      only(body, 'version');
      await store.commit(before, undefined);
      return {ok:true};
    default:
      missing();
  }
  state.version++;
  await store.commit(before, state);
  return { exchange: view(state, me), ...extras };
}
