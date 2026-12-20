# Secret Santa, Solved

**Someone drops out after names have been drawn. Does everyone have to start over?** No. The app finds the smallest safe set of changes, or explains that it can't make the change without breaking a rule. The organiser never gets a list of matches.

A Christmas exchange for **3–30 players**, with an optional non-playing organiser. Built in TypeScript with a static Next.js frontend, a server-only matching engine and an AWS serverless backend deployed with Amplify Hosting, Cognito, API Gateway, Lambda and DynamoDB. The local version also works without cloud credentials.

**Live site:** [https://main.dl6h78u2w45ft.amplifyapp.com](https://main.dl6h78u2w45ft.amplifyapp.com) · **Demo video:** [YouTube (2:50)](https://youtu.be/aG26CgR7NYw) · **Repository:** [github.com/SecretSantaSorted/secret-santa](https://github.com/SecretSantaSorted/secret-santa)

[Try the story](docs/demo.md) · [Deploy on AWS](docs/aws.md) · [Privacy & architecture](docs/architecture.md) · [Submission kit](docs/submission.md)

## 1. Run it on your computer

Use **Node.js 24 LTS** and **npm 10+**. In the project root, where `package-lock.json` lives:

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Keep the terminal open. The web app and API listen on loopback ports 3000 and 8787. Stop both with **Ctrl+C**. Local accounts, invitations and exchanges live in memory and disappear when the API stops. Use fictional names, addresses like `host@example.test` and throwaway passwords. Never expose this server to the internet.

**See the hard part in under a minute:** choose **Try the local demo**, then **My match → Reveal my match**. You are Aanya. Dev has asked to leave. Under **People**, preview Dev’s removal. Three of five remaining matches can stay; two must change. Confirm and reopen your envelope. Try a fresh demo and mark the original gift bought first: this time the app refuses to disturb the purchase. [Why two changes?](docs/demo.md#why-two-changes)

## 2. Start a real test exchange

1. Choose **Create an exchange**. Create a local account, or use the configured Cognito sign-in in a hosted build. The creator becomes the organiser **of this exchange only**. Decide whether to play.
2. Set the budget, currency, gift date and time zone. Copy the invitation under **People** and share it privately. It is shown only when issued. Making a replacement invalidates the old one.
3. Open that link in separate browser profiles on this computer for local testing. Use a different account and display name for each player. Invite at least two more if the organiser plays, or three if they don't.
4. Players can add up to five wishes, notes, HTTPS links and things to avoid. Under **Rules**, players privately exclude people they can't shop for. The organiser can block pairs **in both directions**. Check that everyone is ready before choosing **Draw names → Confirm draw**.
5. Each player signs in and opens **My match**. The app shows only their current recipient, wishes and preferences. After buying, protect the gift. The group sees counts, not a list of who bought what.
6. If someone needs to leave, they can request this under **People**. Only then can the organiser preview and confirm a post-draw removal. Players can also try to leave directly. After any change, ask everyone to check the app before buying.
7. **Close exchange** clears the live assignments, wishlists and rules; it keeps the roster and group summary. **Delete exchange** removes the whole exchange for everyone. Read the [retention limits](docs/architecture.md#retention-and-recovery) before using real data.

There is no universal administrator account, assignment spreadsheet, automated invitation delivery, payment collection or shipping-address book. Invitees must sign in. Delivery is arranged separately. Don't put home addresses, order references, access tokens or personal tracking links in wishes.

## 3. Check the build

Stop the dev server before running production builds. Run commands from the root. No cloud sign-in is needed for these checks.

```sh
npm run typecheck
npm test
npm run test:integration

# Optional browser suite. Requires Chrome on macOS or Playwright Chromium.
npm run build:demo
npm run test:e2e

# Restore the production export. Never publish build:demo.
npm run build
npm run synth -w @santa/infra -- -c webOrigin=https://exchange.example.com -c domainPrefix=santa-demo-4075
node qa/verify-artifacts.mjs
node infra/bin/smoke.mjs
```

`npm run verify` runs type checks, workspace tests, HTTP integration tests and a production web build. Browser tests, explicit CDK synthesis, artifact checks and the packaged-handler smoke are separate. See [QA](qa/README.md) for coverage, optional screenshots and browser prerequisites. The [solver tests](packages/solver/README.md) compare results with independent exhaustive search. Use `npm run bench -w @santa/solver` for a local algorithm benchmark, not a cloud latency estimate.

## 4. Connect AWS

**There is no API key to paste into this app.** Use a short-lived AWS deployment identity, never an embedded access key. [Follow the AWS runbook](docs/aws.md) to reserve a static Amplify Hosting URL, deploy Cognito, API Gateway, Lambda and DynamoDB with CDK, build the release from its public outputs, and verify it with separate accounts. The app sign-in stays disabled if a cloud build lacks configuration. A local build never falls back to cloud accounts.

| Mode | Identity & storage | Use it for |
| --- | --- | --- |
| `npm run dev` | Loopback-only registration, in-memory sessions and state | Feature development and disposable walkthrough |
| `npm run build:demo` | Local QA server required; no standalone database | Browser tests only. Never upload these files |
| `npm run build` | Cognito and an authenticated API, or sign-in disabled | Static export to `apps/web/out/` |
| `npm run package:site -w @santa/infra` | Consumes real CDK deployment outputs; no upload | Rebuild and package production web with matching security headers |

## Find the code

| Path | Responsibility |
| --- | --- |
| [apps/web](apps/web) | Next.js App Router, accessible native controls, locally bundled fonts, artwork, private envelope and organiser views |
| [apps/api](apps/api/README.md) | HTTP contract, request validation, domain logic, production Lambda and isolated local adapter |
| [packages/contracts](packages/contracts/src/index.ts) | Browser-safe TypeScript request and response types |
| [packages/solver](packages/solver/README.md) | Server-only Hungarian assignment, randomized ties, purchase constraints and reference tests |
| [infra](infra) | CDK stack, SDK-inclusive Lambda bundling, IAM assertions, smoke runner and static release tooling |
| [qa](qa/README.md) | Multi-account HTTP tests, Playwright and artifact validation |
| [docs](docs) | [Architecture](docs/architecture.md), [AWS setup](docs/aws.md), [demo](docs/demo.md), [submission](docs/submission.md), [credits](docs/credits.md) |

## When something looks wrong

- **No local demo or “Sign-in isn’t set up yet.”** Use `npm run dev` and the exact loopback URL above. For a hosted deployment, bake the three public settings into a new build. A static host cannot inject them after compilation.
- **Account or link stopped working.** Restarting the local API resets its data. In a running group, an invitation may have been replaced, the roster may be full, or the draw or gift day may have passed. Ask the organiser to check before trying another link.
- **Draw refused.** Three players is the minimum. With three people, a mutual exclusion between two players makes a valid draw impossible. Add another player or voluntarily revise rules before drawing; the solver never ignores a private exclusion.
- **A change was refused.** Refresh first. Concurrent updates cannot overwrite each other. Check for a withdrawal request. If no legal repair exists, no one was removed. Don't ask people to reveal their matches. [Safe alternatives](docs/architecture.md#when-a-change-cannot-be-made).
- **Port already in use.** Stop the other local process using 3000 or 8787. The default browser configuration expects that pair; changing only `API_PORT` will disconnect the browser.
- **Tests pass but cloud login fails.** The offline checks do not call AWS. See [deployment troubleshooting](docs/aws.md#troubleshooting).

## What “private” means

The backend controls access. It sees the full matching to solve and repair it; the browser and organiser do not receive that map. A previous recipient cannot be erased from memory, and tiny groups or many exclusions can make matches inferable. This is **not end-to-end encryption**. Read [the trust boundaries and company rollout gates](docs/architecture.md) before inviting a workplace.

Built for the [Winter Hacks brief](https://www.wemakedevs.org/aws/winter). AI-assisted development and third-party software are documented in [Credits](docs/credits.md). A repository alone is not a submission. The [submission kit](docs/submission.md) lists the remaining evidence and eligibility checks.
