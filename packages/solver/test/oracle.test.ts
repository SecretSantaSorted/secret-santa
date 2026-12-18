import assert from "node:assert/strict";
import test from "node:test";
import { solve, type Assignment, type Block } from "../src/index.ts";

/**
 * Deliberately independent small-instance oracle. Try every permutation
 * consistent with the rules, without using costs to prune the search, then
 * take the best completed score. Never import this into a runtime bundle.
 */
function enumerate(
  active: string[],
  blocked: Block[],
  previous: Assignment | undefined,
  locked: Assignment,
): number {
  for (const [giver, recipient] of Object.entries(locked)) {
    if (!active.includes(giver) || !active.includes(recipient)) return Infinity;
  }
  const options = active.map(giver => active.filter(recipient =>
    giver !== recipient &&
    (!Object.hasOwn(locked, giver) || locked[giver] === recipient) &&
    !blocked.some(([a, b]) => a === giver && b === recipient)
  ));

  const used = new Set<string>();
  let best = Infinity;
  function visit(i: number, changes: number) {
    if (i === active.length) {
      best = Math.min(changes, best);
      return;
    }
    for (const recipient of options[i]!) {
      if (!used.has(recipient)) {
        used.add(recipient);
        const changed = previous !== undefined && previous[active[i]!] !== recipient;
        visit(i + 1, changes + Number(changed));
        used.delete(recipient);
      }
    }
  }
  visit(0, 0);
  return best;
}

function compare(
  active: string[],
  blocked: Block[],
  previous?: Assignment,
  locked: Assignment = {},
): boolean {
  const best = enumerate(active, blocked, previous, locked);
  const actual = solve(active, blocked, previous, locked);
  if (best === Infinity) {
    assert.equal(actual, null);
    return false;
  }
  assert.ok(actual);
  assert.deepEqual(Object.keys(actual).sort(), [...active].sort());
  assert.deepEqual(Object.values(actual).sort(), [...active].sort());
  for (const giver of active) assert.notEqual(actual[giver], giver);
  for (const [a, b] of blocked) assert.notEqual(actual[a], b);
  for (const [a, b] of Object.entries(locked)) assert.equal(actual[a], b);
  const changes = previous ? active.filter(a => actual[a] !== previous[a]).length : 0;
  assert.equal(changes, best);
  return true;
}

function ring(people: string[]): Record<string, string> {
  return Object.fromEntries(people.map((p, i) => [p, people[(i + 1) % people.length]!]));
}

test("every directed exclusion graph on 2–4 people: fresh draw, repair and locked repair", () => {
  let graphs = 0;
  for (const n of [2, 3, 4]) {
    const active = ["A", "B", "C", "D"].slice(0, n);
    const previous = ring([...active, "departing"]);
    const edges = active.flatMap(giver =>
      active.filter(b => b !== giver).map(b => [giver, b] as const));
    for (let mask = 0; mask < 2 ** edges.length; mask++) {
      const blocked = edges.filter((_, bit) => (mask & (1 << bit)) !== 0);
      compare(active, blocked);
      compare(active, blocked, previous);
      compare(active, blocked, previous, { A: "B" });
      graphs++;
    }
  }
  assert.equal(graphs, 4164);
});

test("720 seeded mixes of exclusions, multiple cycles, 1–3 departures and hard locks", () => {
  // This generator only chooses reproducible fixtures; the solver always
  // uses fresh crypto randomness. Ties must all achieve the same optimum.
  let seed = 0x51a7a;
  function pick(max: number): number {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * max);
  }

  let feasible = 0;
  let impossible = 0;
  for (let i = 0; i < 720; i++) {
    const remaining = 2 + i % 6;
    const party = Array.from({ length: remaining + 1 + pick(3) }, (_, j) => "person" + j);
    const active = [...party];
    while (active.length > remaining) active.splice(pick(active.length), 1);
    const prior = i % 3 === 0 && party.length >= 4
      ? { ...ring(party.slice(0, 2)), ...ring(party.slice(2)) }
      : ring(party);
    const density = [0, 10, 30, 65][pick(4)]!;
    const blocked: Block[] = [];
    for (const giver of party) {
      for (const recipient of party) {
        if (giver !== recipient && prior[giver] !== recipient && pick(100) < density) {
          blocked.push([giver, recipient]);
        }
      }
    }
    const locks = Object.fromEntries(Object.entries(prior).filter(() => pick(100) < 15));
    if (compare(active, blocked, prior, locks)) feasible++;
    else impossible++;
  }
  assert.ok(feasible >= 100 && impossible >= 100);
});
