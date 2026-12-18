# Exchange service

This package runs the same exchange workflows behind two **separate entry points**. The HTTP adapter is for fictional data on a developer's own machine. The Lambda adapter is for the Cognito-authorized API Gateway deployment. Neither entry point sends emails, collects a mailing address or calls a language model. A gift date is a calendar day, not a scheduled notification.

## Start and verify

From the project root, using the pinned workspace lockfile and Node.js 24 or a later compatible version:

```sh
npm ci
npm run dev                       # Next.js + the local API
# OR start the API only, if not running the command above:
npm run dev:api                   # 127.0.0.1:8787 by default
```

1. Open `http://127.0.0.1:3000` for the web experience. Check `http://127.0.0.1:8787/api/health` for `{"mode":"local"}`.
2. Select the local demo to exercise a six-person exchange. The fictional **Dev** has already requested withdrawal. Opening the organizer’s envelope, then protecting their purchase, makes the proposed departure unsafe. A refusal does not change anyone's match. Remove the protection only in this fictional exercise, then preview again: **two revised, three kept**. Another member's existing purchase remains protected.
3. For the invitation flow, create a local account using a made-up email and unique test password (10–128 characters). Create an exchange, copy the invite, then join using **separate browser profiles**. A host can play or organize only. Reach three participating members; save private preferences, optionally set exclusions, and draw. Do not reuse real passwords.
4. Restarting the API erases local accounts, exchanges and sessions. If the browser still has an old token, sign in again. `API_PORT` changes the standalone server port; the default web development setup expects 8787.

```sh
npm run typecheck -w @santa/api
npm run typecheck -w @santa/contracts
npm test -w @santa/api
npm run test:integration
```

The package tests use an in-memory store and a scripted client for AWS SDK commands. They require no AWS account. HTTP integration exercises the real local adapter on an ephemeral loopback port. For cloud setup and verification, follow the [project README](../../README.md). Never point the demo at a production table.

## Request contract

- See the [TypeScript wire types](../../packages/contracts/src/index.ts). Use `Content-Type: application/json` on POST and an `Authorization: Bearer <access-token>` header. Never put tokens, private notes or invites in query strings. All responses use `Cache-Control: private, no-store`.
- A local token comes from `POST /api/local/register` or `/api/local/login` with `{email,password}`. `POST /api/local/demo` with `{}` returns a fresh token and exchange ID. `POST /api/local/logout` with `{}` invalidates the current local session. Sessions last at most 24 hours. Passwords are salted using scrypt and only a digest of each bearer token is stored.
- In AWS, use the configured Cognito authorization code + PKCE flow. The [API Gateway JWT authorizer](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html) validates signature, issuer, audience and scope. The handler also requires an access token, expected issuer and client, an unexpired timestamp, `openid` scope and a Cognito subject. No local login/demo endpoints are included. Keep direct Lambda invocation restricted: the handler trusts API Gateway's verified authorizer context, not a body, role claim, or manually parsed Authorization header.
- At most 48 KiB of request JSON. Only documented fields are accepted. A success returns JSON, normally `{exchange}`; a failure is `{code,message}` with no stack trace or personal details. `GET /api/session` returns only `{mode}`, not roles. Authorization follows membership in each exchange.

| Method + path | Body or output |
| --- | --- |
| GET `/api/exchanges` | `{exchanges: Summary[], nextCursor?}`. Pass the opaque `?cursor=` on the next request. Pages contain up to 40 items; follow a returned cursor even on an empty page. |
| POST `/api/exchanges` | `{name,budget,currency,deadline,timezone,displayName,city?,participating?}` → `{exchange,invite}`. A creator becomes the only host. No role field is accepted. |
| POST `/api/join` | `{invite,displayName,city?}` → `{exchange}`. Requires a valid current invitation, open roster and available spot. An existing member retry does not create another profile. |
| GET `/api/exchanges/:id` | Caller-specific summary, roster, aggregate progress, own profile and generic activity. Never returns a recipient, invite secret, another member's private constraints, or the graph. Only the host sees pair rules and other people's withdrawal flags. |

Use **POST `/api/exchanges/:id/:action`** with `{version, ...fields}` for the actions below. Always use the version from the latest response. The server checks permissions and all invariants again. There is no privileged "show all" action.

| Action | Role / fields | Result |
| --- | --- | --- |
| `profile` | Member, open. Partial `displayName`, `city`, and for players only `wishlist`, `avoid`, `blocked`. | A personal block is one-way. Other participants never see its list. |
| `exclusions` | Host, open. `exclusions: [[memberId,memberId], …]`. | Replaces the organizer's two-way exclusions. Self, duplicates and foreign IDs are invalid. |
| `invite` | Host, open. | Returns one new bearer invite. The previous invite immediately expires. Only its digest is stored. |
| `draw` | Host, open. | Commits a complete private draw or nothing. Repeating the original successful request version cannot reshuffle. |
| `reveal` | Participant, drawn. | Returns `{exchange,recipient}`, records opening once per personal assignment revision. Never reveals who drew the caller. |
| `lock` | Participant, drawn. `{assignmentVersion,locked}`. | Requires opening the current envelope. Only the purchaser can turn this protection on or off. |
| `withdrawal` | Guest, drawn. `{leaving:true}` or `{leaving:false}`. | Request or revoke consent for the host to preview and process a departure. Does not remove anyone. |
| `preview-remove` | Host, `{memberId}`. | Read-only. After the draw requires that person's consent. Success returns the **original** view, plus aggregate `repair:{changed,kept}` if drawn. No tentative roster, matches or names of changed givers. |
| `remove` | Host, `{memberId}`. | Before the draw, removes a guest and revokes the invitation, issuing a replacement if still open. After the draw, rechecks consent and computes an optimal repair under current locks, atomically. |
| `leave` | Guest, open or drawn. | Direct voluntary departure, applying the same repair constraints when drawn. Returns `{ok:true}`. |
| `stop-playing` | Participating host, open or drawn. `{confirmed:true}`. | Permanently leaves the gift graph but retains host access. A drawn exchange must still permit a safe repair. The organizer’s personal wishes, blocks and match are cleared. |
| `close` | Host, open or drawn. | Irreversibly clears live assignments, wishlists, personal and host exclusions, preferences, pending withdrawals and invitations. Keeps the group summary, member names/cities and generic history. |
| `delete` | Host, any status. | Removes the active exchange and every membership pointer. Returns `{ok:true}`. Recovery copies may persist per the backup policy. |

## Invariants and limits

- Require **3–30 participating people** for the first draw and every repaired draw. An organizer who does not play uses no participant slot. Names must distinguish people within an exchange. Only opaque exchange-local IDs appear on the roster.
- A positive budget is expressed in major currency units up to 10,000,000, with no more than two decimals or the currency's lesser precision. The budget is a guideline; the app does not charge or track money.
- The IANA time zone determines “today.” The calendar date must fall between today and 366 days ahead, inclusive. Once the gift day passes, joining, new invites, profile changes, exclusions and the first draw are no longer allowed. Existing recipients can still open envelopes, record purchases and resolve departures until closure or expiry.
- Exchange titles and display names are limited to 64 and 48 characters respectively. City is optional (64). Each participant may store up to five wishes (title 80, note 160, HTTPS link 400) and a 240-character preference. Do **not** enter mailing addresses, credentials or sensitive medical details. Member links are external, not verified by the service.
- A first draw freezes profiles, constraints and invitations. A repair only removes a departing player and their associated constraints. The [solver](../../packages/solver/README.md) minimizes changed surviving givers while respecting every purchase, **including purchases involving the departing player**. Both sides of each purchased edge must remain. Ties can differ between preview and commit, but the minimum count is the same at a given revision.
- Only givers with a new recipient receive a new assignment version and a closed envelope. There is no historical “old recipient” API. Previously viewed or copied information cannot be revoked. Small groups, public restrictions or collusion can make matches guessable. This is application-level privacy, not end-to-end encryption or protection against a privileged infrastructure operator.
- If a guest is unreachable, the host cannot use speculative post-draw previews or force removal. Discuss a cancellation or a new exchange with the group instead. If a purchase blocks a repair, agree on a practical resolution outside the app first. The service will never identify a blocking buyer or silently unprotect an order.
- There are no scheduled emails or address-sharing workflows. Participants should return to check their own envelope and recheck before purchasing.

## Persistence and concurrency

The Lambda uses DynamoDB, not the local memory adapter. The exchange item `EX#<exchangeId> / STATE` contains a server-only JSON payload, current version and TTL. Membership pointers `USER#<subject> / EX#<exchangeId>` contain only keys and TTL. A pointer is not sufficient permission: reads recheck the private record. Reads are strongly consistent; lists query the exact subject partition and use bounded batches, never table scans.

Mutations operate on a detached snapshot. The service publishes the exchange item and changed membership pointers with a single [conditional transaction](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html). Creation requires no prior item. Updates and deletion require the expected version and an unexpired record. A full exchange deletion uses at most 32 operations. A 380,000-byte payload guard leaves margin below the DynamoDB item size limit. An invalid operation, rejected consent check, infeasible repair or concurrency conflict produces no partial write.

Expiry is **00:00 UTC on the gift date plus 90 days**. The service checks expiry on reads even before asynchronous TTL cleanup. Backups and credentials follow separate cloud policies. The Lambda must have no publicly callable function URL; access must go through the protected HTTP API. Avoid request-body logging, traces with state payloads or logging SDK errors containing record data.

## Recovery guide

| Error | Next step |
| --- | --- |
| `VERSION_CONFLICT` / `ASSIGNMENT_CHANGED` | Reload the exchange, review current details and reopen the private envelope if needed. Do not automatically replay an old removal or lock. |
| `INVALID_INVITE` | Ask the organizer for a new link while the group is open. A previously copied link might have been rotated. |
| `NO_DRAW` | Check participant count and review restrictions privately. No draw was persisted. |
| `CONSENT_REQUIRED` | The departing participant must request withdrawal or leave directly. |
| `NO_REPAIR` | Keep the existing draw. Check the three-person minimum, discuss protected gifts without disclosing matches, or collectively stop and start over. |
| `FROZEN` / `PAST_DEADLINE` | The current phase or gift date no longer permits that change. |
| `UNAUTHORIZED` / `FORBIDDEN` / `NOT_FOUND` | Reauthenticate, check your exchange-specific role, or ask for a fresh invite if admission is still open. Removed members cannot read the exchange. |

