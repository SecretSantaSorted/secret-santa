import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { MAX_PEOPLE, solve } from '@santa/solver';
import type { Activity, Exchange, Person, Profile, Recipient, Status, Summary } from '@santa/contracts';
import { bad, badInvite, forbidden, frozen, impossibleRepair, missing, Problem } from './errors.ts';
import { MIN_PEOPLE, blocked, bool, dateSettings, giftAmount, localDay, nameKey, text, wishes } from './validation.ts';
import type { Fields } from './validation.ts';

/**
 * This record is private to the service. An opaque exchange-local member ID
 * is deliberately different from the account ID, even across two exchanges.
 */
export interface Member extends Profile { subject: string }
export interface State {
  id: string;
  version: number;
  name: string;
  budget: number;
  currency: string;
  deadline: string;
  timezone: string;
  expiresAt: number;
  status: Status;
  members: Member[];
  exclusions: [string, string][];
  activity: Activity[];
  assignments: Record<string, string>;
  inviteDigest: string | null;
  drawnFrom: number | null;
}

export function newId() {
  return randomBytes(12).toString('base64url');
}
function hash(value: string) { return createHash('sha256').update(value).digest(); }

export function note(state: State, now: number, message: string) {
  state.activity.unshift({ at: new Date(now).toISOString(), text: message });
  state.activity.length = Math.min(20, state.activity.length);
}

export function requireHost(member: Member) {
  if (member.role !== 'host') forbidden();
}

export function requireOpen(state: State, now: number) {
  if (state.status !== 'open') frozen();
  if (localDay(state.timezone, now) > state.deadline) {
    throw new Problem(409, 'PAST_DEADLINE', 'The gift date has passed. Start another exchange.');
  }
}

export function memberFor(state: State, subject: string) {
  return state.members.find(m => m.subject === subject) ?? missing();
}

export function active(state: State) {
  return state.members.filter(m => m.participating);
}

function availableName(members: Member[], displayName: string) {
  if (members.some(m => nameKey(displayName) === nameKey(m.displayName))) {
    throw new Problem(409, 'NAME_TAKEN', 'Another member has that display name. Add an initial or a nickname.');
  }
}

function newMember(subject: string, fields: Fields, host = false): Member {
  return {
    id: newId(),
    subject,
    leaving: false,
    role: host ? 'host' : 'member',
    participating: host && fields.participating !== undefined ? bool(fields.participating) : true,
    displayName: text(fields.displayName, 'display name', 48),
    city: text(fields.city, 'city', 64, true),
    wishlist: [], avoid: '', blocked: [], locked: false, opened: false, assignmentVersion: 0,
  };
}

export function create(subject: string, fields: Fields, now: number): State {
  const state: State = {
    id: newId(), version: 1, status: 'open',
    name: text(fields.name, 'exchange name', 64),
    ...giftAmount(fields.budget, fields.currency),
    ...dateSettings(fields, now),
    members: [newMember(subject, fields, true)],
    assignments: {}, activity: [], exclusions: [],
    inviteDigest: null, drawnFrom: null,
  };
  note(state, now, 'The exchange was created.');
  return state;
}

export function rotateInvite(state: State, now: number) {
  requireOpen(state, now);
  const invite = state.id + '.' + randomBytes(24).toString('base64url');
  state.inviteDigest = hash(invite).toString('hex');
  return invite;
}

export function join(state: State, subject: string, invite: string, fields: Fields, now: number): boolean {
  if (!state.inviteDigest || state.status !== 'open' || localDay(state.timezone, now) > state.deadline ||
      !timingSafeEqual(hash(invite), Buffer.from(state.inviteDigest, 'hex'))) badInvite();
  if (state.members.some(m => m.subject === subject)) return false; // safe retry; never promotes a role
  if (active(state).length >= MAX_PEOPLE) throw new Problem(409, 'FULL', 'This exchange already has 30 participants.');
  const member = newMember(subject, fields);
  availableName(state.members, member.displayName);
  state.members.push(member);
  note(state, now, 'A participant joined.');
  return true;
}

export function update(state: State, member: Member, fields: Fields, now: number) {
  requireOpen(state, now);
  if (fields.displayName !== undefined) {
    const name = text(fields.displayName, 'display name', 48);
    availableName(state.members.filter(m => m !== member), name);
    member.displayName = name;
  }
  if (fields.city !== undefined) member.city = text(fields.city, 'city', 64, true);
  if (!member.participating && (fields.blocked !== undefined || fields.wishlist !== undefined || fields.avoid !== undefined)) forbidden();
  if (fields.blocked !== undefined) member.blocked = blocked(fields.blocked, member.id, new Set(active(state).map(m => m.id)));
  if (fields.wishlist !== undefined) member.wishlist = wishes(fields.wishlist);
  if (fields.avoid !== undefined) member.avoid = text(fields.avoid, 'preferences', 240, true);
}

function constraints(state: State): [string, string][] {
  const denied = new Map<string, Set<string>>();
  for (const m of active(state)) denied.set(m.id, new Set(m.blocked));
  for (const [a, b] of state.exclusions) {
    denied.get(a)!.add(b);
    denied.get(b)!.add(a);
  }
  return [...denied].flatMap(([id, targets]) => [...targets].map(to => [id, to] as [string, string]));
}

export function draw(state: State, now: number) {
  requireOpen(state, now);
  const players = active(state);
  const result = players.length >= MIN_PEOPLE ? solve(players.map(m => m.id), constraints(state)) : null;
  if (!result) throw new Problem(409, 'NO_DRAW', 'A private draw needs 3–30 participants and a valid set of exclusions. No names were drawn.');
  state.assignments = result;
  state.status = 'drawn';
  state.drawnFrom = state.version;
  state.inviteDigest = null;
  for (const player of players) player.assignmentVersion = 1;
  note(state, now, 'Private envelopes are ready.');
}

export function reveal(state: State, member: Member): Recipient {
  if (!member.participating) forbidden();
  if (state.status !== 'drawn') frozen();
  const recipient = state.members.find(m => m.id === state.assignments[member.id] && m.participating);
  if (!recipient) frozen();
  member.opened = true;
  return {
    displayName: recipient.displayName, city: recipient.city,
    wishlist: structuredClone(recipient.wishlist), avoid: recipient.avoid,
  };
}

export function setLock(state: State, member: Member, fields: Fields) {
  if (!member.participating) forbidden();
  if (state.status !== 'drawn' || !member.opened) frozen();
  if (fields.assignmentVersion !== member.assignmentVersion) {
    throw new Problem(409, 'ASSIGNMENT_CHANGED', 'Open your current envelope before updating the gift.');
  }
  member.locked = bool(fields.locked);
}

/**
 * Operate on a detached snapshot. A preview simply discards this object.
 * Preserve BOTH endpoints of every purchase, even if the giver is leaving.
 * Only a changed giver's acknowledgement is cleared, never the whole group.
 */
function depart(state: State, target: Member, now: number) {
  if (state.status === 'closed' || !target.participating) frozen();
  let repair: {changed: number; kept: number} | undefined;
  if (state.status === 'drawn') {
    const survivors = active(state).filter(m => m.id !== target.id);
    if (survivors.length < MIN_PEOPLE) impossibleRepair();
    const prior = state.assignments;
    const locked = Object.fromEntries(active(state).filter(m => m.locked).map(m => [m.id, prior[m.id]]));
    const next = solve(survivors.map(m => m.id), constraints(state), prior, locked);
    if (!next) impossibleRepair();
    let changed = 0;
    for (const survivor of survivors) {
      if (next[survivor.id] === prior[survivor.id]) continue;
      survivor.assignmentVersion++;
      survivor.opened = false;
      changed++;
    }
    state.assignments = next;
    repair = { changed, kept: survivors.length - changed };
  }
  state.members = state.members.filter(m => m.id !== target.id);
  state.exclusions = state.exclusions.filter(pair => !pair.includes(target.id));
  for (const member of state.members) member.blocked = member.blocked.filter(id => id !== target.id);
  note(state, now, repair ? 'The group changed. Check your own envelope for updates.' : 'A participant left.');
  return repair;
}

export function removeMember(state: State, target: Member, now: number) {
  if (target.role === 'host') forbidden();
  return depart(state, target, now);
}

function clearPrivateProfile(member: Member) {
  member.leaving = false;
  member.avoid = '';
  member.wishlist = [];
  member.blocked = [];
  member.assignmentVersion = 0;
  member.locked = false;
  member.opened = false;
}

/** A playing organizer can voluntarily leave the gift graph without orphaning the group. */
export function stopPlaying(state: State, host: Member, now: number) {
  requireHost(host);
  const repair = depart(state, host, now);
  clearPrivateProfile(host);
  host.participating = false;
  state.members.unshift(host);
  return repair;
}

export function close(state: State, now: number) {
  if (state.status === 'closed') frozen();
  state.status = 'closed';
  state.assignments = {};
  state.exclusions = [];
  state.inviteDigest = null;
  state.drawnFrom = null;
  for (const member of state.members) clearPrivateProfile(member);
  note(state, now, 'This exchange ended. Wishes and assignments were cleared.');
}

// Construct fresh allow-listed objects. Never spread a private database record.
function publicPerson(m: Member): Person {
  return { id: m.id, displayName: m.displayName, city: m.city, role: m.role, participating: m.participating };
}

export function summary(s: State, me: Member): Summary {
  return {
    id: s.id, version: s.version, name: s.name, status: s.status,
    budget: s.budget, currency: s.currency, deadline: s.deadline, timezone: s.timezone,
    role: me.role, participating: me.participating, count: active(s).length,
  };
}

export function view(s: State, me: Member): Exchange {
  const players = active(s);
  return {
    ...summary(s, me),
    me: {
      ...publicPerson(me), leaving: me.leaving, avoid: me.avoid, wishlist: structuredClone(me.wishlist), blocked: [...me.blocked],
      opened: me.opened, locked: me.locked, assignmentVersion: me.assignmentVersion,
    },
    members: s.members.map(m => me.role === 'host' ? {...publicPerson(m), leaving:m.leaving} : publicPerson(m)),
    progress: {
      wishlists: players.filter(p => p.wishlist.length).length,
      locked: players.filter(p => p.locked).length,
      opened: players.filter(p => p.opened).length,
    },
    ...(me.role === 'host' ? { exclusions: structuredClone(s.exclusions) } : {}),
    activity: structuredClone(s.activity),
  };
}
