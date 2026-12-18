# The Secret Santa mailroom

[Run the whole project](../../README.md) · [Server contract](../../packages/contracts/src/index.ts) · [AWS setup](../../docs/aws.md) · [QA](../../qa/README.md)

The user interface is a static [Next.js App Router export](https://nextjs.org/docs/app/guides/static-exports). It needs no Next server in production. It **does** need the authenticated API to create, join, draw or inspect an exchange. No matching or authorization decision runs in the browser.

## Develop locally

From the repository root with Node 24 and npm 10+:

```sh
npm ci
npm run dev
```

Open <http://127.0.0.1:3000/>. The root launcher starts both the local API on 8787 and Next on 3000. Use separate browser profiles or ordinary independent tabs for test accounts. Local authentication does not verify an email address, and the API forgets everything on restart. Use fictional identities and passwords, not personal credentials.

| Path | Result |
| --- | --- |
| `/` | Public landing page, interactive sample letter, repair story and privacy FAQ |
| `/exchange/` | Login if signed out; otherwise a paginated list of your exchanges |
| `/exchange/?start=create` | New exchange after signing in. Decide whether to organise only or also play |
| `/exchange/?start=join` | Paste a full invite link or code |
| `/exchange/#invite=…` | Fills the join form; it does not silently add someone |
| `/exchange/?id=…` | Fetch a member-specific exchange view. Knowing the ID is not permission |
| `/exchange/?demo=1` | Starts the six-person fictional case in a fresh, signed-out local tab. To repeat, sign out and choose **Try the demo** |

The static export uses trailing slashes. The hosting service must serve `/exchange/index.html` for `/exchange/`; do not rewrite every path to the marketing homepage. Do not open the output using a file URL.

## UI and state ownership

- [Public entry](app/page.tsx) and [landing artwork](components/landing/) use self-hosted fonts, vector art and CSS. Reduced-motion preferences disable decorative animation.
- [Mailroom](app/exchange/Mailroom.tsx) owns the current tab's session, request serialization, conflict handling, one-time invite and group selection. All roles come from the authenticated API. Lifecycle changes determine which controls appear.
- [Lobby](app/exchange/Lobby.tsx) contains the sign-in, creation, join and dashboard views. Fields use real calendar days and the organiser’s time zone. City and name are group-visible. Budget, currency and date are fixed when creating the exchange.
- [Circle](app/exchange/Circle.tsx) shows aggregate progress and a neutral history. **Rules** distinguishes personal one-direction exclusions from organiser-managed pairs. Save wishes and selections before switching tabs. Drawing freezes edits and invalidates invitations.
- [People](app/exchange/People.tsx) manages links and post-draw consent. An organiser can preview a late removal only after that person asks. The confirmation carries the previewed revision. A changed revision invalidates the preview. A player can cancel an uncommitted request or try to leave directly.
- [Match](app/exchange/Match.tsx) is the only component that holds a recipient. It is remounted on a change of the player's assignment version. The result hides on tab switch, navigation or after 90 seconds. Refresh before purchasing. A purchase action references both the group revision and the player's assignment revision.
- [Settings](app/exchange/Settings.tsx) allows a playing organiser to give up their place while retaining responsibility for the group. That decision cannot be undone. Closing clears private draw data. Deleting requires a typed confirmation.
- The UI **does not email invitations or results**, transfer money, store delivery addresses or substitute a payment or courier service. Send the invitation privately, and ask everyone to check their own envelope after a change.

## Cloud sign-in

Run `npm run build` from the root to generate `apps/web/out/`. Static public settings are baked into the browser bundle:

| Variable | Format |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | HTTPS origin, **without** `/api` or another path |
| `NEXT_PUBLIC_COGNITO_DOMAIN` | HTTPS managed login origin, **without** `/oauth2` |
| `NEXT_PUBLIC_COGNITO_CLIENT_ID` | Public client identifier, never a client secret |

Use deployment outputs, not account keys. Missing or invalid configuration disables sign-in. The build launcher forcibly disables the local mode for `npm run build`. The separate `npm run build:demo` is suitable only for testing on loopback. Its non-3000 QA ports use a same-origin fixture; it must never be uploaded.

1. Configure the Cognito client with authorization code flow, no client secret, scopes `openid email profile`, and the exact callback **and logout** URL `https://YOUR-HOST/exchange/`.
2. [The transport](lib/transport.ts) generates random state and an S256 challenge, records the verifier and pending join intent in same-tab session storage, and redirects to [managed login](https://docs.aws.amazon.com/cognito/latest/developerguide/authorization-endpoint.html). The invitation is not included in the authorization URL.
3. On return, the app strips the callback query, consumes the correlation record, rejects mismatched, ambiguous or expired state, and redeems the code through the [token endpoint](https://docs.aws.amazon.com/cognito/latest/developerguide/token-endpoint.html). The browser does not trust decoded identity claims. The API validates each access token and membership.
4. The tab retains only the access token and expiry metadata, not ID or refresh tokens. After expiry, sign in again. Tokens are available to same-origin scripts: keep hosting locked down and do not add analytics or third-party scripts to private screens.
5. Sign-out clears the tab and uses the [Cognito logout endpoint](https://docs.aws.amazon.com/cognito/latest/developerguide/logout-endpoint.html). This is not global revocation of already issued JWTs or other browser sessions. On shared machines sign out and close all tabs.

Read [the privacy limits](../../docs/architecture.md) before a real rollout. The server can see assignments, small groups can make them guessable, and results already seen or recorded cannot be taken back. While visible, the group view checks for updated safe data roughly every 20 seconds and on focus. It never fetches a recipient automatically.

## Check changes

```sh
npm run typecheck -w @santa/web
npm test -w @santa/web
npm run build:demo
npm run test:e2e
npm run build
node qa/verify-artifacts.mjs --web
```

Unit tests use an offline fake issuer, the PKCE test vector, and policy tests for links, dates and deployment mode. The browser suite exercises distinct accounts and the privacy-sensitive repair flow. These checks do not replace a live, post-deployment Cognito and API test. Browser component notices are bundled at [public/third-party-notices.txt](public/third-party-notices.txt).
