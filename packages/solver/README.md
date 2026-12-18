# The draw and repair engine

`@santa/solver` is the server-only, dependency-free matching package. It does not read user profiles, authenticate users, persist results, send messages or make network requests. It knows only opaque exchange-specific IDs, blocked directions, and (during repair) the last committed assignment and purchased pairs.

**Guarantee:** If a legal draw exists, every active person gives once and receives once, nobody draws themselves and every exclusion and purchase lock is honored. A repair changes the fewest possible surviving givers' recipients. If those rules cannot all hold, the engine returns `null`, never a partly repaired draw.

## Run from the repository root

Use the repository's Node 24+ environment. No AWS credentials are needed.

```sh
npm ci
npm run typecheck -w @santa/solver
npm test -w @santa/solver
npm run bench -w @santa/solver
```

The tests and benchmark also work before dependency installation with Node's native TypeScript support:

```sh
node --test packages/solver/test/*.test.ts
node packages/solver/bench/solver.ts
```

## Server contract

```ts
import { solve } from "@santa/solver";

// Synthetic example only. Host-level exclusions become two directed blocks.
const people = ["A", "B", "C", "D", "E"];
const blocks = [["D", "A"], ["A", "D"]] as const;
const fresh = solve(people, blocks);

// Independent repair example with a known prior permutation.
// E is leaving; B already purchased C's gift.
const prior = { A: "B", B: "C", C: "D", D: "E", E: "A" };
const next = solve(["A", "B", "C", "D"], [["D", "A"]], prior, { B: "C" });
```

| Argument | Contract |
| --- | --- |
| `people` | Distinct active IDs after any departure. The engine handles a mathematical two-person swap; the API requires **3–30** participants for both draw and repair. Zero or one returns `null`. |
| `blocked` | Directed `[giver, recipient]` pairs. A private avoid rule is one direction; a mutual exclusion requires both directions. Duplicate/self entries are harmless. The API deduplicates before calling. |
| `previous` | Omit for an initial draw. For repair, pass the **complete** immediately preceding permutation, including everyone who is now leaving. Every active member must already be in it. |
| `locked` | A map of purchased giver → recipient pairs copied from that prior revision. Do not filter by survivors. If **either** endpoint left, or the purchased edge is blocked, there is no legal repair. |

IDs are nonempty strings of at most 128 UTF-16 code units with no Unicode separator/control/other characters or reserved object property names. The API uses opaque random IDs, not names. At most 30 active or previous members and 900 input rules are accepted. A rule may mention a departed person in the immediately previous revision. Remove those rules when committing the new revision.

**Result:** a new giver → recipient object or `null`. Plain malformed data (e.g. duplicate IDs, unknown endpoints, a self-matching or incomplete previous permutation, or locks not copied from it) throws `TypeError("Invalid draw input.")` with no member IDs. Treat malformed history as an integrity problem, not permission to start a fresh draw. The solver never mutates its inputs.

## Why minimum-change repair works

Represent each active person twice, once as a giver (row) and once as a recipient (column). A permutation of columns gives each person one recipient and one giver. For `n` active members, assign costs in this order:

1. A self-match, excluded direction or departure from a purchased pair costs `n + 1`. If a purchased endpoint is missing, stop before solving.
2. An allowed edge in the initial draw, or one that preserves a surviving giver's old recipient, costs 0.
3. Any other allowed edge costs 1, including replacing a departed recipient.

The Hungarian shortest-augmenting-path algorithm finds a minimum-cost complete assignment. Every legal solution costs at most `n`; one forbidden edge alone costs more. If the optimum contains a forbidden edge, **no legal solution exists** and the entire candidate is discarded. Otherwise its total cost is exactly the number of surviving givers whose recipient changed. A departing giver is not counted. Runtime is O(n³ + b), memory O(n² + b) for `b` input rules. No retries or timeouts are needed to establish infeasibility.

For the synthetic repair above, simply giving A to D would violate D's exclusion. Without a purchase, two changes suffice (B → A, D → C). After B locks C, those two changes are impossible and the best valid repair changes three givers (A → D, C → A, D → B). Locking C → D too leaves no legal repair. The old revision must remain intact.

The method permits multiple cycles, including reciprocal pairs. It does **not** enforce a single cycle, ban all reciprocal gifts or admit new members into a drawn group. Minimization is for the requested revision, not a promise about future departures.

## Privacy and operational boundaries

- The Node crypto RNG independently shuffles the row and column orders using Fisher–Yates. This avoids deterministic roster-order tie breaking. It is **not a uniform sampler** over valid assignments. Repeated solves may choose different equally optimal maps; they cannot change the optimum count.
- The full map is a secret available to the trusted server. Never ship this module to the browser or send the map to organizers, analytics, exception trackers, logs or email. The API must authorize the caller, read from one consistent revision and return only their own current recipient. A host who participates is still entitled to only their own recipient.
- Build the candidate on a detached snapshot. Commit the roster, exclusions, assignments and changed-envelope state together, conditionally on the original revision. On failure or a concurrent change, discard the candidate. Only the gift's owner should explicitly release their lock; an impossible repair never justifies silently undoing a purchase.
- Keep notifications neutral and avoid a public list of changed people. Names already seen cannot be unlearned. Small groups, forced assignments, exclusion knowledge and repeated what-if queries can allow inference even without exposing a map. This is server-enforced access control, not end-to-end or zero-knowledge secrecy.

## Evidence

- [Behavior tests](test/solver.test.ts): one-way rules, disjoint cycles, contention even when each person has choices, direct fixes, blocked shortcuts, hard locks on either side of a departure, multiple removals, sanitized failures, frozen arguments and 30-person limits.
- [Independent oracle](test/oracle.test.ts): recursively enumerates every legal candidate on small fixtures, without using the production optimizer. It checks all 4,164 directed exclusion graphs on 2–4 participants in three modes (initial draw, unlocked repair and locked repair), plus 720 reproducible mixed cases with up to seven survivors. That is **13,212 comparisons** of feasibility, validity and exact minimum changes. Only synthetic fixtures are seeded.
- [Benchmark](bench/solver.ts): runs 50 warmups and 500 timed samples per scenario on a synthetic 30-person exchange. Reports median and 95th percentile for an open draw, a single possible cycle, a constrained repair and an impossible draw. It measures in-process calculation only, not network, Lambda startup, authentication, database or notification latency.
