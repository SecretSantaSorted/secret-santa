# QA and release checks

Run from the project root after `npm ci` (Node 24 or newer). No AWS account, email delivery, real names, or existing server is needed. Use synthetic data only.

## 1. HTTP contracts

```sh
npm run test:integration
```

Each case starts a fresh in-memory server on an OS-assigned loopback port and closes it on completion. The tests exercise real requests with separately registered fictional users. They do not inspect the database or call the matching code directly.

- Sign-in/out, anonymous and nonmember requests, invitation rotation, retry safety and host-only controls.
- Two saves at the same revision: exactly one wins; the stale write cannot silently replace it.
- Three people with a mutually excluded pair: no legal draw exists. No version or public state changes, and correcting the rule permits the draw.
- Six participants and an organising-only host: validate directed personal exclusions, two-way host exclusions and private wishlists. The harness combines **individual** reveals in memory to check the permutation. No host endpoint exposes it.
- A participant requests, cancels, then requests withdrawal again. Only their host can see the request in the roster. A host cannot preview an arbitrary departure. A purchased gift blocks changes to either endpoint.
- Once the affected purchase is unlocked, another purchase remains locked. An independent exhaustive search over up to 5! assignments computes the true minimum number of changes. Only the count is compared because equally good valid assignments may differ.
- Cancellation racing a host removal must resolve to exactly one committed revision, never a half-removed participant.
- Changed recipients need a fresh reveal and stale purchase updates fail. Old membership is revoked, closure clears sensitive fields and deletion removes the exchange.
- A participating host can stop playing. Their private wishes, blocks and reveal access are cleared without losing management and closure rights.
- Separate demo starts and separate server lifetimes cannot reuse each other's sessions.

## 2. End-to-end UI

```sh
npm run build:demo
npm run test:e2e
```

The tests serve the built Next.js export and in-memory API under one random loopback origin. They do not use or modify a running dev server. Every browser test gets a fresh context. Outbound page requests are blocked and treated as failures.

On macOS the runner uses a standard Chrome installation if present, in headless mode with an isolated profile. Otherwise use Playwright's Chromium. If not already installed, the optional download command is `npx playwright install chromium`.

The same flows run at 1440 × 960 and 390 × 844. The phone project also requests reduced motion and uses touch input. Tests cover the landing page, a multi-account draw, and the demo's late withdrawal and purchase protection, host opt-out, closure and typed confirmation for deletion. To capture only the public homepage and the unopened fictional demo, use `SANTA_QA_SCREENSHOTS=1 npm run test:e2e`. These optional images go beneath ignored `test-results/`. Avoid enabling traces, video or screenshots for exchanges with real participants.

**Never publish the demo build.** Restore the cloud-safe export after browser tests.

## 3. Check deployable artifacts offline

```sh
npm run build
SANTA_QA_RELEASE=1 npm run test:e2e  # optional headless checks, no cloud traffic
npm run synth -w @santa/infra -- -c webOrigin=https://exchange.example.com -c domainPrefix=santa-demo-4075
node qa/verify-artifacts.mjs
```

Use `--web` or `--aws` to inspect just one artifact. The checks cover both HTML entry points, linked local assets, the absence of the local demo entry on the homepage, OAuth redirect/logout paths, CORS, JWT routes, and the Lambda asset referenced by the synthesized template. Configuration values above are examples, not live endpoints. These checks do not deploy anything, validate live credentials, or prove real service availability. A successful unconfigured export should not enable sign-in by itself. Follow the deployment guide and repeat a full synthetic exchange against your own staging environment before inviting a real team.
