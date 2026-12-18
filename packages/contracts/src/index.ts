/** Wire types shared by the web app, the local HTTP server and the Lambda.
 * There is intentionally no wire type for the assignment graph or a subject ID. */
export type Role = 'host' | 'member';
export type Status = 'open' | 'drawn' | 'closed';
export interface Wish {
  title: string; // 1–80 characters
  url?: string; // optional https:// link, <= 400 characters
  note?: string; // <= 160 characters
}
export interface Person {
  id: string;
  displayName: string;
  city: string;
  role: Role;
  participating: boolean;
  leaving?: boolean; // visible only on own profile and the host's roster
}
export interface Summary {
  id: string;
  version: number;
  name: string;
  budget: number; // major currency units
  currency: string; // ISO 4217
  deadline: string; // gift day YYYY-MM-DD, inclusive
  timezone: string; // IANA zone
  status: Status;
  role: Role;
  participating: boolean;
  count: number; // participants; excludes a non-playing host
}
export interface Profile extends Person {
  leaving: boolean;
  wishlist: Wish[];
  avoid: string;
  blocked: string[]; // directed: whom I may not give to
  locked: boolean;
  opened: boolean;
  assignmentVersion: number; // 0 if never assigned, +1 only if MY recipient changes
}
export interface Activity {
  at: string;
  text: string;
}
export interface Exchange extends Summary {
  me: Profile;
  members: Person[];
  progress: { wishlists: number; opened: number; locked: number };
  activity: Activity[];
  /** Host-configured two-way exclusions. Never includes personal blocks. */
  exclusions?: [string, string][];
}
export interface Recipient {
  displayName: string;
  city: string;
  wishlist: Wish[];
  avoid: string;
}
export interface ExchangeResponse {
  exchange: Exchange;
  invite?: string; // create, rotate or pre-draw host removal, shown once
  recipient?: Recipient; // reveal only
  repair?: { changed: number; kept: number }; // successful post-draw removal
}
export interface ErrorResponse {
  code: string;
  message: string;
}
export interface CreateExchange {
  name: string;
  budget: number;
  currency: string;
  deadline: string;
  timezone: string;
  displayName: string;
  city?: string;
  participating?: boolean;
}
export interface JoinExchange { invite: string; displayName: string; city?: string }
export interface ProfileUpdate {
  displayName?: string;
  city?: string;
  wishlist?: Wish[]; // max 5
  avoid?: string; // preferences <= 240 characters
  blocked?: string[];
}
export interface LocalSession { token: string; exchangeId?: string }
export interface ExchangeList { exchanges: Summary[]; nextCursor?: string }

/**
 * GET /api/session → {mode:'aws'|'local'}
 * GET /api/exchanges → ExchangeList
 * POST /api/exchanges CreateExchange or POST /api/join JoinExchange → ExchangeResponse
 * GET /api/exchanges/:id → ExchangeResponse (no invite or recipient)
 * POST /api/exchanges/:id/:action, body = {version,...fields} → ExchangeResponse
 * except leave, delete → {ok:true}. Profile and exclusions edits only while open.
 * Local-only: POST /api/local/login or /register {email,password} → LocalSession,
 * /api/local/demo {} → LocalSession with exchangeId, /api/local/logout {} → {ok:true}.
 * POST actions require JSON; bearer auth on all except local login/register/demo.
 */
export type ActionFields = {
  profile: ProfileUpdate;
  exclusions: { exclusions: [string, string][] };
  invite: {};
  draw: {};
  reveal: {};
  lock: { locked: boolean; assignmentVersion: number };
  withdrawal: { leaving: boolean }; // non-host, drawn; consent for post-draw host preview/removal
  'preview-remove': { memberId: string };
  remove: { memberId: string };
  leave: {};
  'stop-playing': { confirmed: true }; // host leaves the draw but retains organizer access
  close: {};
  delete: {};
};
export type Action = keyof ActionFields;
export type ActionBody<K extends Action> = { version: number } & ActionFields[K];
