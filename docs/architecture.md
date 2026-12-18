# Privacy, matching and failure handling

[Quick start](../README.md) · [Wire contract](../packages/contracts/src/index.ts) · [Backend reference](../apps/api/README.md) · [Solver proof and test cases](../packages/solver/README.md)

## The trust boundary

The organiser is a **user**, not the database operator. The browser never receives an assignment graph. The trusted Lambda reads it to solve the draw and returns a newly constructed view for the authenticated member. Anyone with privileged service, table, backup or deployment access may be able to read or change the graph. DynamoDB encryption protects stored media; it does not hide data from an authorised reader. This is not zero-knowledge or end-to-end encrypted.

```mermaid
flowchart LR
  H[Amplify Hosting: static Next.js pages] --> B[Browser]
  B -->|Code flow with S256 PKCE| C[Cognito managed login]
  C -->|Short-lived access token| B
  B -->|HTTPS and bearer token| G[API Gateway HTTP API]
  G -->|JWT claims| L[Node.js 24 Lambda]
  L -->|Read and conditional transaction| D[(DynamoDB)]
  L -->|Private in-memory calculation| S[Assignment solver]
  L -->|Errors only, no app bodies| W[CloudWatch Logs]
```

The local adapter replaces Cognito, API Gateway and DynamoDB with loopback registration, a session table and memory-only snapshots. It uses the same exchange service and optimizer. The six-person demo is an explicit fictional fixture, not a second production authentication path. Never use it for a real group.

### Identity is not authority

- The browser creates a cryptographic verifier and state, checks the returned state in the same tab, and exchanges the authorization code with the verifier. The public Cognito client has **no secret**. State expires after ten minutes. The tab stores a short-lived access token in `sessionStorage`, not a durable refresh token.
- The gateway checks the JWT signature, expiry, issuer, audience/client and `openid` scope. Lambda requires the gateway's HTTP v2 authorizer context, an access token for the configured issuer/client, scope, subject UUID and unexpired timestamp. Only the configured gateway routes get resource-policy invocation grants. **Do not grant users direct Lambda invocation**: someone able to invoke it could fabricate that context.
- On every action the service finds the account's stable subject in the exchange, derives that membership's role and checks the exchange state. An email, display name, invitation, exchange ID or client-supplied role alone conveys no access. The same account can organise one exchange and play in another.
- The local API binds to `127.0.0.1`. It hashes throwaway passwords with a random salt and scrypt, digests random session tokens and limits repeat login attempts. It does not verify email ownership. This is test machinery, not an alternative deployment.

### Who sees or changes what?

| Capability | Organiser | Player |
| --- | --- | --- |
| Set budget, currency, date, zone and own participation | At creation | No |
| View display names, cities, roles, aggregate progress and neutral activity | Yes | Yes |
| Issue or replace an invite, set two-way exclusions, draw once | While open, before or on gift day | No |
| Set directed personal exclusions, preferences and wishlist | Only if also playing, for self | Self only, before the draw |
| Open an envelope | Own only if playing | Own only |
| See a recipient’s wishlist and preferences | Only as that person's current Santa | Only as that person's current Santa |
| Protect or release a purchase | Own only if playing | Own only, after opening |
| Request or cancel withdrawal, leave directly | Can stop playing and keep organising; cannot transfer the role | Self only; safe repair required after draw |
| Preview or confirm removal | Other players; after draw, only someone requesting withdrawal | No |
| Close or delete the exchange | Yes | No |

An organiser who does not play never receives an envelope. A playing organiser may stop playing but remains responsible for the group. The same protection and repair checks apply, and there is no switch back. A player can see their own withdrawal flag; only the organiser sees requests in the roster. A pre-draw organiser removal revokes the previous invitation. A voluntary departure while open is not a ban: an active invitation still permits joining. There is no built-in employee allowlist.

### Invitations and delivery

The server creates an opaque exchange ID and a 192-bit random invitation secret, keeps a SHA-256 digest of the combined invitation and uses a constant-time comparison. The browser puts the invite in a link **fragment**, not the HTTP query. It may temporarily retain the invitation in the tab's login state during an OAuth round trip. The fragment still passes through the recipient's clipboard, browser and chosen messaging service. Anyone holding the link can sign in and join before it closes; review the roster before drawing, and rotate the invitation if forwarded.

Invitations are privately shared by the organiser. After a draw or repair, tell everyone: **“Please sign in and check your envelope again before buying.”** Do not name who changed. A visible, active group view polls the safe summary roughly every 20 seconds and refreshes on focus. It never polls for the recipient. Network delays, background tabs, suspended devices and an already visible result mean revocation cannot be instantaneous. Explicitly refresh before purchasing. No automatic email, Slack or SMS delivery is assumed.

## Draw and repair

1. Copy the current list of participants, not every member. Model each player once as a **giver** and once as a **recipient**. A complete row-to-column assignment guarantees one gift each way. A private exclusion removes one direction; an organiser's pair removes both directions. Self-gifts are always blocked. Reciprocal swaps and multiple cycles are possible.
2. In an initial draw every allowed edge costs zero. On a repair, keeping a surviving giver's recipient costs zero; a different recipient costs one. A self-match, exclusion or violation of a locked gift costs `n + 1` for `n` survivors. If either endpoint of a protected purchase would be removed, refuse immediately.
3. The Hungarian algorithm finds a minimum-cost complete assignment. Every feasible assignment costs at most `n`, so an optimum using any forbidden edge establishes infeasibility. Discard that candidate; never accept a partial solution. Otherwise the score is exactly the number of surviving givers who need a new recipient. Complexity: `O(n³ + b)` time and `O(n² + b)` space with `b` exclusion edges.
4. Cryptographically shuffled row and column order break ties. **Not uniform sampling**: this does not make all valid permutations equiprobable. Two solves may preserve different matches with the same optimal count. The public preview returns counts only and does not reserve a specific assignment.
5. After the draw, a participant may request withdrawal or try to leave directly. A host cannot probe hypothetical removals across the roster. A preview runs against a detached copy after checking consent, then returns the original member view. Commit rechecks authorisation, consent and version. If consent was withdrawn, another gift protected or another edit accepted, refresh first.
6. A successful transaction removes the departed member and their exclusions, stores the repaired mapping and increments the individual assignment version **only** for each changed giver. Changed envelopes become unopened. A stale purchase action must match both the current group revision and the giver's assignment version.

The logic minimizes disruption **for one revision**, not an unknown sequence of future departures. An already viewed name or screenshot cannot be reclaimed. A group of three, highly constrained graphs, collusion and even aggregate counts can reveal information by inference. Avoid small or constrained groups if inferential privacy is important. See [the independent solver oracle](../packages/solver/test/oracle.test.ts).

### When a change cannot be made

- **Before drawing:** leave the group open. Invite more people or ask players to review their own rules voluntarily. Do not disclose the rule or person responsible. No one receives an invalid match.
- **After drawing:** a missing purchase endpoint, fewer than three survivors, or collectively incompatible constraints can block the change. Nothing is committed. A declined leave means the person has **not** been removed; alert the organiser privately. Nobody should have to reveal a match. A buyer may voluntarily undo protection only if their purchase no longer needs protecting.
- **Someone is unreachable:** there is no after-draw organiser override, replacement entrant, consent bypass or blanket redraw. Pause purchasing. If a safe repair is impossible, agree how to handle existing purchases outside the app. The organiser can then close the old exchange and start a new one with willing participants. Closing permanently removes live wishes and pairings; it is not a repair or a refund.
- **Concurrent actions:** stale writes get a conflict rather than silently merging. Reload the latest state and review any changed recipient before retrying. Retrying the original successful draw at its original revision returns the current view, not a fresh draw. A timed-out **create** is different: check My exchanges before creating another group.

## Storage, consistency and operations

| Partition key | Sort key | Contents |
| --- | --- | --- |
| `EX#<exchangeId>` | `STATE` | Version, numeric expiry and private JSON payload: roster, account bindings, wishes, rules, locks, assignment map, invitation digest and up to 20 neutral events |
| `USER#<subject>` | `EX#<exchangeId>` | Membership pointer and expiry only; no match or wishes |

The AWS adapter reads the state consistently. Listing uses a subject-keyed query (up to 40 pointers per page), batch-gets the states, retries unprocessed keys and rechecks membership. There is no full-table scan. The service constructs explicitly allowlisted summaries; the returned IDs are exchange-local, not Cognito subjects.

A transition updates one state item and affected membership pointers in one DynamoDB transaction. Creation checks nonexistence. Later writes require a matching prior version and unexpired state. This prevents inconsistent half-repairs. A group of 30 players and a non-playing host requires at most 32 item operations to delete. Payloads over 380,000 UTF-8 bytes are rejected before reaching the database's item limit. Large Unicode wishlists may hit that guard earlier than individual field limits suggest. A single item trades easy atomicity for contention and larger reads and writes; do not simply raise the cap for a company-wide event.

### Retention and recovery

- The gift date is interpreted in the exchange time zone. Creation allows today through 366 days ahead. The open phase stops accepting joins, edits and draws after that local day. The date is not an automatic close; an already drawn group can still reveal or attempt a repair.
- Expiry is the gift date's **00:00 UTC plus 90 days**. The API denies expired data even while [DynamoDB TTL](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html) deletion is pending. Closing clears the active graph, rules, wishlists, notes and purchase flags, but not member names and cities. Deleting removes the state and pointers. Neither deletes a Cognito account.
- The table uses AWS-managed encryption, deletion protection, retain-on-stack-deletion and seven days of [point-in-time recovery](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Point-in-time-recovery.html). Prior versions may remain recoverable during that window. A restore creates a separate table; isolate it, reconcile revoked membership, expired data, deletions and later purchases, then validate before reconnecting. Never reconnect an old draw blindly.
- API responses request no storage. Revealed details are transient UI state, hidden on tab switch, page exit or after 90 seconds. Browser developer tools and screenshots are outside app control. A stolen JWT may remain usable until its 30-minute expiry despite local sign-out; do not share browser profiles. A compromised script on the same origin can access tab storage.
- There are no API Gateway payload/access logs. Application failures return safe errors instead of exception bodies. Lambda logs use ERROR/WARN thresholds, a 14-day log group and CloudWatch data protection for email, AWS secret-key and JWT patterns. Masking is not deletion; authorised unmasking and false negatives remain possible. Don't log admission links, authorisation headers, tokens, query strings, request/response bodies or table contents. Restrict hosting access logs too, since OAuth codes briefly appear in callback URLs.

## Before a company rollout

This is built for small opt-in exchanges, **not** a certification of enterprise readiness. For a workplace pilot, use a separate staging account, synthetic data and a named owner. Agree on these gates before inviting employees:

1. **Identity and tenancy:** federate the employer's SSO, enforce its MFA and onboarding/offboarding policy, separate tenants, restrict admission, design reviewed organiser succession and test revoked employees' access. A generic bearer invitation is not a corporate directory.
2. **Privacy and governance:** document consent, minimal fields, accessibility, data residency, retention, subject requests and account deletion. Audit privileged reads without logging matches. Review operator access, backups, key management and incident response. Decide if trusted-service processing is acceptable.
3. **Abuse and capacity:** add tenant/user rate and creation quotas, evaluate signup abuse and trusted-origin controls, plan for polling cost and conflicting writes. Test peak loads, browser compatibility and degraded network behaviour. The current API stage throttle is shared across the deployment, not per tenant.
4. **Operations:** review dependencies and licenses, perform an independent application security and accessibility review, set budget and reliability alarms, rehearse restore/rollback, restrict deployment permissions and monitor consent-safe delivery. A neutral activity feed is not an immutable audit trail.
5. **Product decisions:** define how absent organisers, unreachable players and purchases are handled. Add opt-in neutral notifications with retries and deduplication if needed. Never include names of recipients in those messages.
