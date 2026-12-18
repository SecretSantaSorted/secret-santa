import { conflict, Problem } from './errors.ts';
import type { State } from './model.ts';

export const PAGE_SIZE = 40;
export type Page = { states: State[]; nextCursor?: string };
export interface Store {
  read(id: string): Promise<State | undefined>;
  list(subject: string, cursor?: string): Promise<Page>;
  /** Undefined before = create; undefined after = delete. Atomic conflict on a stale revision. */
  commit(before: State | undefined, after: State | undefined): Promise<void>;
}

export function expired(state: State | undefined) {
  return !state || state.expiresAt <= Date.now() / 1000;
}

export function encodeState(state: State): string {
  // Single encrypted-at-rest DynamoDB item; reserve headroom for keys and metadata.
  const payload = JSON.stringify(state);
  if (Buffer.byteLength(payload) > 380_000) {
    throw new Problem(413, 'CAPACITY', 'The exchange is full. Shorten some wishes before continuing.');
  }
  return payload;
}

/** Local only. Reads are detached snapshots, writes apply the same CAS checks as the AWS adapter. */
export class MemoryStore implements Store {
  #states = new Map<string, State>();

  async read(id: string) {
    const state = this.#states.get(id);
    if (expired(state)) {
      this.#states.delete(id);
      return undefined;
    }
    return structuredClone(state);
  }

  async list(subject: string, cursor?: string): Promise<Page> {
    const matching: State[] = [];
    for (const [id, state] of this.#states) {
      if (expired(state)) this.#states.delete(id);
      else if ((!cursor || id > cursor) && state.members.some(m => m.subject === subject)) matching.push(state);
    }
    matching.sort((a,b) => a.id < b.id ? -1 : 1);
    return {
      states: structuredClone(matching.slice(0, PAGE_SIZE)),
      ...(matching.length > PAGE_SIZE ? {nextCursor: matching[PAGE_SIZE - 1].id} : {}),
    };
  }

  async commit(before: State | undefined, after: State | undefined) {
    const id = (before ?? after)!.id;
    const prior = this.#states.get(id);
    if (prior?.version !== before?.version || (before && expired(before))) conflict();
    if (after) {
      encodeState(after);
      this.#states.set(id, structuredClone(after));
    } else {
      this.#states.delete(id);
    }
  }
}
