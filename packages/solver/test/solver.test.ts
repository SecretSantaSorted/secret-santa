import assert from "node:assert/strict";
import test from "node:test";
import { MAX_PEOPLE, solve, type Assignment, type Block } from "../src/index.ts";

function cycle(ids: readonly string[]): Record<string, string> {
  return Object.fromEntries(ids.map((giver, i) => [giver, ids[(i + 1) % ids.length]!]));
}

function changed(active: readonly string[], candidate: Assignment, prior?: Assignment): number {
  return prior ? active.filter(giver => prior[giver] !== candidate[giver]).length : 0;
}

function checkPerfect(
  active: readonly string[],
  blocked: readonly Block[],
  result: Assignment | null,
  locked: Assignment = {},
): asserts result is Assignment {
  assert.ok(result);
  assert.deepEqual(Object.keys(result).sort(), [...active].sort());
  assert.deepEqual(Object.values(result).sort(), [...active].sort());
  for (const person of active) assert.notEqual(result[person], person);
  for (const [giver, recipient] of blocked) assert.notEqual(result[giver], recipient);
  for (const [giver, recipient] of Object.entries(locked)) assert.equal(result[giver], recipient);
}

test("zero and one have no valid exchange; two are a mathematical pair", () => {
  assert.equal(solve([], []), null);
  assert.equal(solve(["A"], []), null);
  assert.deepEqual(solve(["A", "B"], []), { A: "B", B: "A" });
  assert.equal(solve(["A", "B"], [["A", "B"]]), null);
});

test("a directed block does not prohibit the reverse edge; redundant blocks are harmless", () => {
  const blocked = [["A", "B"], ["A", "B"], ["C", "C"]] as const;
  assert.deepEqual(solve(["A", "B", "C"], blocked), { A: "C", B: "A", C: "B" });
});

test("a valid exchange can consist of several disjoint cycles", () => {
  const active = ["A", "B", "C", "D"];
  const only = { A: "B", B: "A", C: "D", D: "C" };
  const blocked = active.flatMap(a =>
    active.filter(b => only[a as keyof typeof only] !== b).map(b => [a, b] as const));
  assert.deepEqual(solve(active, blocked), only);
});

test("no partial draw when two people only have the same available recipient", () => {
  // Every row AND column has an option, but Hall's condition fails.
  assert.equal(solve(["A", "B", "C", "D"], [
    ["A", "B"], ["A", "D"], ["B", "A"], ["B", "D"],
  ]), null);
});

test("an unchanged revision retains even unpurchased assignments despite random tie order", () => {
  const prior = { A: "B", B: "A", C: "D", D: "E", E: "C" };
  for (let i = 0; i < 8; i++) {
    assert.deepEqual(solve(["E", "B", "C", "A", "D"], [], prior), prior);
  }
});

test("one departure, one simple repair; no writes to frozen arguments", () => {
  const active = Object.freeze(["A", "B", "C", "D", "E"]);
  const prior = Object.freeze(cycle([...active, "F"]));
  const blocked = Object.freeze([Object.freeze(["F", "C"] as const)]);
  const locked = Object.freeze({ C: "D" });
  assert.deepEqual(solve(active, blocked, prior, locked), cycle(active));
});

test("one blocked shortcut: two changes instead of redrawing every name", () => {
  const active = ["A", "B", "C", "D", "E"];
  const prior = cycle([...active, "F"]);
  const blocked = [["E", "A"]] as const;
  for (let i = 0; i < 32; i++) {
    const result = solve(active, blocked, prior);
    checkPerfect(active, blocked, result);
    assert.equal(changed(active, result, prior), 2);
  }
});

test("a departed member of a reciprocal pair cannot leave the survivor drawing themself", () => {
  const prior = { A: "B", B: "A", C: "D", D: "C" };
  const active = ["B", "C", "D"];
  const result = solve(active, [], prior);
  checkPerfect(active, [], result);
  assert.equal(changed(active, result, prior), 2);
});

test("hard lock forces a longer reroute; a second lock can make it impossible", () => {
  const active = ["A", "B", "C", "D"];
  const prior = Object.freeze(cycle([...active, "E"]));
  const blocked = [["D", "A"]] as const;
  const free = solve(active, blocked, prior);
  checkPerfect(active, blocked, free);
  assert.equal(changed(active, free, prior), 2);
  const locked = { B: "C" };
  const repair = solve(active, blocked, prior, locked);
  checkPerfect(active, blocked, repair, locked);
  assert.equal(changed(active, repair, prior), 3);
  assert.equal(solve(active, blocked, prior, { ...locked, C: "D" }), null);
  assert.deepEqual(prior, cycle([...active, "E"]));
});

test("never invalidate a purchase, whether the giver or recipient has left", () => {
  const active = ["A", "B", "C", "D"];
  const prior = cycle([...active, "E"]);
  assert.equal(solve(active, [], prior, { D: "E" }), null);
  assert.equal(solve(active, [], prior, { E: "A" }), null);
  assert.equal(solve(active, [["B", "C"]], prior, { B: "C" }), null);
});

test("two departures in one revision or consecutive revisions", () => {
  const prior = cycle(["A", "B", "C", "D", "E", "F"]);
  const locked = { C: "D", F: "A" };
  const active = ["A", "C", "D", "F"];
  const expected = cycle(active);
  assert.deepEqual(solve(active, [["A", "F"]], prior, locked), expected);
  const interim = solve(["A", "C", "D", "E", "F"], [], prior, locked);
  assert.ok(interim);
  assert.deepEqual(solve(active, [], interim, locked), expected);
});

test("unsatisfiable repairs and malformed inputs do not leak IDs via error text", () => {
  const active = ["private_1", "private_2", "private_3"];
  const prior = cycle(active);
  let read = false;
  const accessor = Object.defineProperty({}, "private_1", {
    enumerable: true,
    get() { read = true; return "private_2"; },
  });
  const invalid: (() => unknown)[] = [
    () => solve(["private_1", "private_1"], []),
    () => solve(["private_1", ""], []),
    () => solve(["private_1", "private 2"], []),
    () => solve(["private_1", "private_2\n"], []),
    () => solve(["private_1", "x".repeat(129)], []),
    () => solve(["private_1", "__proto__"], []),
    () => solve(["private_1", "constructor"], []),
    () => solve(Array<string>(3), []),
    () => solve(Array.from({ length: MAX_PEOPLE + 1 }, (_, i) => String(i)), []),
    () => solve(null as unknown as string[], []),
    () => solve(active, undefined as unknown as Block[]),
    () => solve(active, [["private_1", "unknown"]]),
    () => solve(active, [["unknown", "private_1"]]),
    () => solve(active, [["private_1"]] as unknown as Block[]),
    () => solve(active, Array<Block>(MAX_PEOPLE ** 2 + 1).fill(["private_1", "private_2"])),
    () => solve(active, [], { private_1: "private_2", private_2: "private_1" }),
    () => solve(active, [], { ...prior, private_1: "private_1" }),
    () => solve(active, [], { ...prior, private_1: "unknown" }),
    () => solve(active, [], { ...prior, private_1: "private_3" }),
    () => solve(active, [], undefined, { private_1: "private_2" }),
    () => solve(active, [], prior, { private_1: "private_3" }),
    () => solve(active, [], prior, { unknown: "private_3" }),
    () => solve(active, [], accessor),
    () => solve(active, [], null as unknown as Assignment),
    () => solve(active, [], [] as unknown as Assignment),
    () => solve(active, [], Object.create(prior)),
    () => solve(active, [], prior, Object.create({ private_1: "private_2" })),
    () => solve(active, [], { ...prior, [Symbol("hidden")]: "private_1" }),
  ];
  for (const attempt of invalid) {
    assert.throws(attempt, { name: "TypeError", message: "Invalid draw input." });
  }
  assert.equal(read, false);
  assert.equal(solve(active, [["private_1", "private_2"], ["private_1", "private_3"]]), null);
});

test("thirty-person limit: sparse cycle, dense ties, obstructed repair and infeasible graph", () => {
  assert.equal(MAX_PEOPLE, 30);
  const active = Array.from({ length: 30 }, (_, i) => "id_" + i);
  const only = cycle(active);
  const sparse = active.flatMap(a =>
    active.filter(b => b !== only[a]).map(b => [a, b] as const));
  assert.deepEqual(solve(active, sparse), only);
  assert.equal(solve(active, [...sparse, ["id_0", "id_1"]]), null);
  checkPerfect(active, [], solve(active, []));
  const survivors = active.slice(0, -1);
  const blocked = [["id_28", "id_0"]] as const;
  const locked = { id_5: "id_6", id_10: "id_11" };
  const result = solve(survivors, blocked, only, locked);
  checkPerfect(survivors, blocked, result, locked);
  assert.equal(changed(survivors, result, only), 2);
});
