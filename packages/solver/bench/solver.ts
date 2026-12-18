import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { MAX_PEOPLE, solve } from "../src/index.ts";

// Synthetic IDs only. Nothing from the application store is read or printed.
const people = Array.from({ length: MAX_PEOPLE }, (_, i) => "member" + i);
const prior = Object.fromEntries(people.map((giver, i) => [giver, people[(i + 1) % people.length]!]));
const strict = people.flatMap(a =>
  people.filter(b => b !== a && b !== prior[a]).map(b => [a, b] as const));
const impossible = [...strict, [people[0]!, people[1]!] as const];
const active = people.slice(0, -1);
const blocked = [[active.at(-1)!, active[0]!]] as const;
const locked = { member3: "member4", member8: "member9" };

function measure(name: string, operation: () => ReturnType<typeof solve>, expectedSize: number) {
  const iterations = 500;
  const timings: number[] = [];
  for (let i = -50; i < iterations; i++) {
    const started = performance.now();
    const result = operation();
    const elapsed = performance.now() - started;
    assert.equal(result === null ? 0 : Object.keys(result).length, expectedSize);
    if (i >= 0) timings.push(elapsed);
  }
  timings.sort((a, b) => a - b);
  const percentile = (p: number) => timings[Math.ceil(p * iterations) - 1]!.toFixed(3);
  return { scenario: name, iterations, "p50 ms": percentile(0.5), "p95 ms": percentile(0.95) };
}

console.log("In-process solver only • synthetic 30-person exchange • " + process.version);
console.table([
  measure("Open draw", () => solve(people, []), people.length),
  measure("One legal cycle", () => solve(people, strict), people.length),
  measure("Dropout + blocked shortcut + locks", () => solve(active, blocked, prior, locked), active.length),
  measure("Infeasible", () => solve(people, impossible), 0),
]);
