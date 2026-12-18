import { randomInt } from "node:crypto";

export const MAX_PEOPLE = 30;
export type Block = readonly [giver: string, recipient: string];
export type Assignment = Readonly<Record<string, string>>;

function invalid(): never {
  // Never include a person's ID, an exclusion or a previous match in an error.
  throw new TypeError("Invalid draw input.");
}

function isId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128 &&
    !/[\p{C}\p{Z}]/u.test(value) && !Object.hasOwn(Object.prototype, value) &&
    value !== "prototype";
}

/** Accept plain records only. Never invoke a getter to read secret state. */
function readMap(value: Assignment): Map<string, string> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) invalid();
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) invalid();

  const keys = Reflect.ownKeys(value);
  if (keys.length > MAX_PEOPLE) invalid();
  const result = new Map<string, string>();
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!isId(key) || !descriptor?.enumerable || !isId(descriptor.value)) invalid();
    result.set(key, descriptor.value);
  }
  return result;
}

function shuffle(ids: readonly string[]): string[] {
  const copy = [...ids];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/**
 * Shortest augmenting path form of the Hungarian algorithm. Matrix entries
 * are finite nonnegative integers. Inside the algorithm indices are 1-based;
 * column 0 is a temporary handle for the new unmatched row.
 */
function minimumCostColumns(cost: number[][]): Int32Array {
  const n = cost.length;
  const rowPrice = new Int32Array(n + 1);
  const columnPrice = new Int32Array(n + 1);
  const owner = new Int32Array(n + 1); // matched row per column, 0 if free
  const via = new Int32Array(n + 1);

  for (let row = 1; row <= n; row++) {
    owner[0] = row;
    const visited = new Uint8Array(n + 1);
    const slack = new Float64Array(n + 1).fill(Infinity);
    let column = 0;

    do {
      visited[column] = 1;
      const current = owner[column]!;
      let step = Infinity;
      let next = 0;
      for (let j = 1; j <= n; j++) {
        if (visited[j]) continue;
        const reduced = cost[current - 1]![j - 1]! - rowPrice[current]! - columnPrice[j]!;
        if (reduced < slack[j]!) {
          slack[j] = reduced;
          via[j] = column;
        }
        // Consider the best edge from the whole tree, not just this row.
        if (slack[j]! < step) {
          step = slack[j]!;
          next = j;
        }
      }

      // Make the least-slack edge tight, preserving all tight matched edges.
      for (let j = 0; j <= n; j++) {
        if (visited[j]) {
          const r = owner[j]!;
          rowPrice[r] = rowPrice[r]! + step;
          columnPrice[j] = columnPrice[j]! - step;
        } else {
          slack[j] = slack[j]! - step;
        }
      }
      column = next;
    } while (owner[column] !== 0);

    // Reverse the alternating path to assign one more row.
    do {
      const parent = via[column]!;
      owner[column] = owner[parent]!;
      column = parent;
    } while (column !== 0);
  }

  const chosen = new Int32Array(n);
  for (let j = 1; j <= n; j++) chosen[owner[j]! - 1] = j - 1;
  return chosen;
}

/**
 * Server-only. The result contains every private assignment. Never return it
 * through a client endpoint, include it in telemetry or persist it in logs.
 *
 * people: active members after any departures. blocked: directed pairs.
 * previous: complete prior permutation, INCLUDING people who are leaving.
 * locked: purchased pairs, a subset of previous. Either endpoint leaving
 * makes a repair impossible. Do not silently drop locks before calling this.
 *
 * Returns a minimum-change valid permutation, or null (no partial result).
 * Malformed input throws a generic TypeError. Randomized ties are not a
 * promise that all valid permutations are equally likely.
 */
export function solve(
  people: readonly string[],
  blocked: readonly Block[],
  previous?: Assignment,
  locked: Assignment = {},
): Record<string, string> | null {
  if (!Array.isArray(people) || people.length > MAX_PEOPLE) invalid();
  const active = new Set<string>();
  for (const id of people) {
    if (!isId(id) || active.has(id)) invalid();
    active.add(id);
  }

  const prior = previous === undefined ? undefined : readMap(previous);
  if (prior) {
    // Repair is removal-only. Truncated or corrupt history is not a new draw.
    const seen = new Set<string>();
    for (const [giver, recipient] of prior) {
      if (giver === recipient || !prior.has(recipient) || seen.has(recipient)) invalid();
      seen.add(recipient);
    }
    for (const id of active) if (!prior.has(id)) invalid();
  }

  if (!Array.isArray(blocked) || blocked.length > MAX_PEOPLE ** 2) invalid();
  const denied = new Map<string, Set<string>>();
  const known = prior ?? active;
  for (const pair of blocked) {
    if (!Array.isArray(pair) || pair.length !== 2) invalid();
    const [giver, recipient] = pair;
    if (!known.has(giver) || !known.has(recipient)) invalid();
    const recipients = denied.get(giver) ?? new Set<string>();
    recipients.add(recipient);
    denied.set(giver, recipients);
  }

  const purchases = readMap(locked);
  for (const [giver, recipient] of purchases) {
    if (prior?.get(giver) !== recipient) invalid();
  }
  for (const [giver, recipient] of purchases) {
    if (!active.has(giver) || !active.has(recipient)) return null;
  }
  if (active.size < 2) return null;

  // Row/column order breaks ties independently of roster order. It cannot
  // change the objective: every valid solution costs at most active.size.
  const rows = shuffle(people);
  const columns = shuffle(people);
  const forbidden = active.size + 1;
  const costs = rows.map(giver => columns.map(recipient => {
    const purchase = purchases.get(giver);
    if (giver === recipient || denied.get(giver)?.has(recipient) ||
        (purchase !== undefined && purchase !== recipient)) return forbidden;
    return prior && prior.get(giver) !== recipient ? 1 : 0;
  }));

  const matches = minimumCostColumns(costs);
  const privatePairs = new Map<string, string>();
  for (let row = 0; row < rows.length; row++) {
    const column = matches[row]!;
    if (costs[row]![column] === forbidden) return null;
    privatePairs.set(rows[row]!, columns[column]!);
  }
  return Object.fromEntries(people.map(giver => [giver, privatePairs.get(giver)!]));
}
