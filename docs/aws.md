# AWS deployment runbook

[Home](../README.md) · [Threat model](architecture.md) · [Submission evidence](submission.md)

Our hosted deployment is live at [https://main.dl6h78u2w45ft.amplifyapp.com](https://main.dl6h78u2w45ft.amplifyapp.com). **If you are self-hosting, nothing in this guide is pre-provisioned in your account.** The stack is designed for a standard commercial AWS region, for example Mumbai (`ap-south-1`). Use your own authorised sandbox or development account. Only section 1 and the build/verification tools are offline. Actual deployment, logs, data protection, backups, hosting, traffic and user accounts may incur charges. Check service availability, permissions, quotas and credit balances, set a cost budget first and use synthetic data for staging.

## 1. Validate without an AWS account

From the repository root with Node.js 24 LTS and npm 10+:

```sh
npm ci
npm run typecheck -w @santa/infra
npm test -w @santa/infra
npm run synth -w @santa/infra -- -c webOrigin=https://exchange.example.com -c domainPrefix=santa-demo-4075
node qa/verify-artifacts.mjs --aws
node infra/bin/smoke.mjs
```

The example host and prefix are **not live**. Synthesis stages a local CloudFormation template at `infra/cdk.out/SecretSantaSolved.template.json` and a bundled `index.handler` asset. No Docker or AWS deployment is required. Review the template, not just a successful exit code. The smoke command runs that packaged handler with synthetic API Gateway events. It checks rejected anonymous and ID-token contexts, denial of demo login, and an accepted simulated access context. It **does not** validate real signatures, Cognito, AWS permissions or hosted reachability. Run synth again after every API or solver edit.

### Optional: exercise DynamoDB Local

For a stronger local test, install Docker separately or follow [AWS's DynamoDB Local instructions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.DownloadingAndRunning.html). If you choose Docker, the first command downloads the AWS image as needed. Run it in a dedicated terminal and bind to loopback only:

```sh
docker run --rm -p 127.0.0.1:8000:8000 amazon/dynamodb-local:latest -jar DynamoDBLocal.jar -inMemory -sharedDb
```

With the freshly synthesized artifact, in another terminal:

```sh
node infra/bin/smoke.mjs --dynamo-local
```

The smoke runner discards ambient AWS settings in its own process, uses dummy credentials with a fixed loopback endpoint and creates a random temporary table. It exercises the real bundled AWS SDK adapter, transactions, query, batch reads, stale write, draw, consent, a locked-gift refusal, repair and deletion, then removes its own table. Stop Docker with Ctrl+C. No cloud account is used. This is an optional integration test, not proof of live AWS authentication. Do not claim it ran unless you observed the result.

## 2. Choose the deployment identity and reserve a URL

You need [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html), the repository's pinned CDK CLI, and `zip` on macOS/Linux. Prefer a short-lived [IAM Identity Center profile](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html). If your sandbox supplies its own session, use that instead. Do not use a root login, paste keys into source code, or put AWS credentials in a `NEXT_PUBLIC_` variable. The app requires **no external API keys**.

Run the following in one shell from the project root. Replace the sample profile with a profile you control. Stop after any failure; confirm the displayed account and region before provisioning.

```sh
# Only if you use IAM Identity Center and have not yet configured this profile:
aws configure sso --profile santa
aws sso login --profile santa
export AWS_PROFILE=santa
export AWS_REGION=ap-south-1
export AWS_DEFAULT_REGION="$AWS_REGION"
export AWS_PAGER=""
aws sts get-caller-identity
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
```

Reserve an **Amplify Hosting static WEB app** first so Cognito and CORS can use one real, exact URL. The commands below create an unconnected app and empty `main` branch, not a Git connection or an SSR server. If reusing an existing static host, skip creation, set `WEB_ORIGIN` directly and use that host’s deployment method.

```sh
APP_ID=$(aws amplify create-app --name secret-santa-solved --platform WEB --query app.appId --output text)
aws amplify create-branch --app-id "$APP_ID" --branch-name main --stage PRODUCTION --no-enable-auto-build --query branch.branchName
DOMAIN=$(aws amplify get-app --app-id "$APP_ID" --query app.defaultDomain --output text)
WEB_ORIGIN="https://main.$DOMAIN"
PREFIX="santa-$(node -p "require('node:crypto').randomBytes(8).toString('hex')")"
printf 'App: %s\nSite: %s\nCognito prefix: %s\n' "$APP_ID" "$WEB_ORIGIN" "$PREFIX"
```

Save the app ID, exact origin and prefix privately for later updates. Reuse them; don't create a fresh app or prefix on each deploy. The prefix must be unique in the chosen region. The origin must be a canonical lowercase HTTPS origin **without** a path, port or trailing slash. A custom domain is fine once you control it and TLS works. Never add wildcard origins or use a temporary preview URL.

## 3. Provision the backend

The deployment identity needs permission to use the CDK bootstrap roles, CloudFormation and required services. [CDK bootstrapping](https://docs.aws.amazon.com/cdk/v2/guide/bootstrapping.html) creates persistent resources and elevated deployment roles. Have the account owner review or provide an existing bootstrap environment. Do this once per account/region, not in an account you do not administer.

```sh
# Skip if already bootstrapped for this account/region.
npm run bootstrap -w @santa/infra -- "aws://$ACCOUNT_ID/$AWS_REGION" -c webOrigin="$WEB_ORIGIN" -c domainPrefix="$PREFIX"

# Inspect the changes before approving deployment.
npm run synth -w @santa/infra -- -c webOrigin="$WEB_ORIGIN" -c domainPrefix="$PREFIX"
node qa/verify-artifacts.mjs --aws
node infra/bin/smoke.mjs
npm run diff -w @santa/infra -- -c webOrigin="$WEB_ORIGIN" -c domainPrefix="$PREFIX"
npm run deploy -w @santa/infra -- -c webOrigin="$WEB_ORIGIN" -c domainPrefix="$PREFIX"
```

`diff` contacts AWS. `deploy` may prompt for IAM approval. Do not disable those checks. The intended stack is **SecretSantaSolved**. Read the CloudFormation events and require successful completion, not just successful synthesis. The stack writes `infra/cdk.out/outputs.json` locally. This file and the entire assembly are ignored by Git. Keep them out of public artifacts. If lost, re-run the deploy command with the original values.

| Service | Provisioned behavior |
| --- | --- |
| Cognito | Essentials user pool, verified email signup/recovery, public code-flow client, S256 PKCE in the browser, managed-login domain and default branding, optional TOTP capability. 12+ character passwords with upper/lower case and a digit. No SMS dependency. |
| API Gateway | HTTP API, `$default` stage, GET and POST under `/api/{proxy+}`. Scoped JWT authorizer, exact-origin preflight and a shared 30 requests/s target with burst 60. No payload logs. |
| Lambda | Node.js 24, ARM64, 512 MB, 15 s timeout, packaged AWS SDK included. Its IAM role gets table-specific reads, transaction-only Put/Delete and writes to its log group. No table scan. |
| DynamoDB | One on-demand table, AWS-managed encryption, string keys `pk`/`sk`, TTL on `expiresAt`, seven-day point-in-time recovery, retained with deletion protection. |
| CloudWatch Logs | 14 days, application ERROR and system WARN thresholds, email/credential/JWT pattern protection. A fallback, not permission to log secrets. |
| Amplify Hosting | Created **separately in section 2**, not by the stack. Receives static browser files only. No Lambda or AWS keys in the upload. |

### Configuration contract

| Build-time variable | Value from `SecretSantaSolved` outputs |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | `ApiUrl`: HTTPS API origin. Do **not** append `/api` or a slash. |
| `NEXT_PUBLIC_COGNITO_DOMAIN` | `CognitoDomain`: complete HTTPS login origin, without a trailing slash. Not the issuer or user-pool ID. |
| `NEXT_PUBLIC_COGNITO_CLIENT_ID` | `CognitoClientId`: the public client ID, not a secret. |

`WebOrigin` identifies the host. Login and logout both use **`<WebOrigin>/exchange/`**, including the final slash. The browser asks for `openid email profile`, uses an authorization code with S256 PKCE and sends the **access** token to the API. The stack sets `COGNITO_CLIENT_ID`, `COGNITO_ISSUER` and `TABLE_NAME` on Lambda; they are not browser instructions. Do not set `NEXT_PUBLIC_LOCAL_DEMO` for a hosted build. The production build forces it off.

## 4. Build, inspect and publish the static site

```sh
# Run after step 3. Does not upload or deploy.
npm run package:site -w @santa/infra
node qa/verify-artifacts.mjs
unzip -l infra/dist/site.zip | head -n 25
```

The packaging tool reads just the three public settings from stack outputs and runs the production Next static build. It creates a fresh `infra/dist/site.zip` with `index.html` and `exchange/index.html` in the correct positions. The generated `infra/dist/customHttp.yml` hashes this build's inline scripts and limits fetches to the two deployed origins. It also blocks framing and suppresses referrers. The matching headers are included at the root of the archive. Review the archive before publishing: no source tree, local accounts, stack output file, `.env` or AWS credentials should be inside.

**Publish only when you are ready for a publicly reachable website.** In the AWS Amplify Hosting console choose the reserved app and `main` branch, apply the generated [custom headers](https://docs.aws.amazon.com/amplify/latest/userguide/setting-custom-headers.html) and upload **only** `infra/dist/site.zip` as a prebuilt manual deployment. Do not upload a parent directory, the source repo or `build:demo`. Wait for success. If the console offers a different generation of Amplify, the equivalent terminal sequence below targets the existing manual Hosting app and branch.

<details>
<summary>Alternative: upload the inspected release with AWS CLI v2</summary>

First confirm the target URL below matches the site's stack output exactly. The command that obtains the one-time signed upload URL pipes it directly into a short process so it never needs to appear on screen. Do not run this with shell tracing enabled.

```sh
aws amplify get-app --app-id "$APP_ID" --query 'app.[name,defaultDomain,platform]' --output table
node -p 'require("./infra/cdk.out/outputs.json").SecretSantaSolved.WebOrigin'
```

After verifying the destination, make one release. The terminal needs the same credentials, region and `APP_ID` as before. A generated upload URL is temporary; don't reuse it.

```sh
aws amplify update-app --app-id "$APP_ID" --custom-headers file://infra/dist/customHttp.yml --query app.appId
JOB_ID=$(aws amplify create-deployment --app-id "$APP_ID" --branch-name main --output json | node --input-type=module -e '
  import { readFileSync } from "node:fs";
  const job = JSON.parse(readFileSync(0, "utf8"));
  const url = new URL(job.zipUploadUrl);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".amazonaws.com")) throw Error("Unexpected upload host");
  const result = await fetch(url, { method: "PUT", redirect: "error", body: readFileSync("infra/dist/site.zip") });
  if (!result.ok) throw Error("Upload failed: " + result.status);
  console.log(job.jobId);
')
test -n "$JOB_ID" && aws amplify start-deployment --app-id "$APP_ID" --branch-name main --job-id "$JOB_ID" --query jobSummary.status
aws amplify get-job --app-id "$APP_ID" --branch-name main --job-id "$JOB_ID" --query job.summary.status
```

Repeat only the final status check while the job is running. Wait for `SUCCEED`. See AWS's [create-deployment](https://docs.aws.amazon.com/cli/latest/reference/amplify/create-deployment.html) and [start-deployment](https://docs.aws.amazon.com/cli/latest/reference/amplify/start-deployment.html) references. Treat mismatched HTML and CSP as one broken release: restore both together.

</details>

**Optional Git workflow:** [amplify.yml](../amplify.yml) builds from the repository root as a single static WEB project. Configure those three public settings on the exact branch and check that the published directory is `apps/web/out`, not `.next`. The generic [customHttp.yml](../customHttp.yml) permits inline hydration and HTTPS fetches. Prefer the hash-based manual release above, or generate equivalently strict headers for every CI build. Do not reuse hashes from a previous build or serve CDN-modified HTML. Do not add a catch-all SPA redirect; `/exchange/` must serve its own page and preserve the OAuth query.

## 5. Verify a real deployment

Use synthetic exchange data and email accounts you control. These are **checks to perform**, not reported outcomes.

1. Open the public site over HTTPS in a signed-out browser. Verify the local demo is absent and `/exchange/` loads directly and after refresh. Check security headers, then look for CSP errors. The homepage alone is not proof that sign-in works.
2. Verify `GET <ApiUrl>/api/session` without a token returns **401**. Confirm browser preflights allow your origin only. A disallowed origin must not receive a matching CORS grant. CORS is not authentication.
3. Choose **Continue to sign in**, complete Cognito signup and email verification, return to the original tab and create a test exchange. Check login/logout return URLs. An ID token is not a substitute for an access token.
4. Use separate browser profiles to join four or more players. Test a host-only control, private wishlist, exclusion, draw, reveal, purchase protection, withdrawal request, blocked change, successful repair and revoked member access. Confirm the old link cannot join after draw. Use the [demo runbook](demo.md).
5. Refresh and sign in again to check persistence. Verify actual API Gateway and Lambda invocation metrics or table item counts using administrative access. **Do not open exchange payloads, log real tokens or record personal identifiers.** Check logs for unintended sensitive information.
6. Close and delete the synthetic exchange. Test an old link and revoked login state. Review CloudWatch error/throttle metrics, spending and signup quotas before inviting anyone.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| CDK executable missing or a schema mismatch | Run `npm ci` from the root. Use the workspace scripts, not a stale global CDK CLI. |
| Bootstrap/access denied | Verify account, region, SSO expiration, service controls, sandbox restrictions and CDK bootstrap permissions. Do not grant blanket administrator access to the runtime role. |
| Cognito domain unavailable | Use a unique lowercase region-specific prefix, change the context setting and redeploy. Wait for DNS and managed-login provisioning. |
| Callback mismatch or session-state failure | Exact HTTPS origin, `/exchange/` including slash, same tab, session storage enabled, login completed within ten minutes. Don't rewrite the callback to the homepage. |
| Verification message missing | Check spam, verified destination and [Cognito email delivery settings and quotas](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-email.html). Plan a reviewed SES setup before a larger rollout. |
| Production says sign-in is not configured | Rebuild from the correct outputs. Hosting can't change values already compiled into JavaScript. |
| Blank or inert page | Confirm `index.html` is at zip root, static WEB platform, exact build’s CSP hashes, no HTML transformations or old cached headers. |
| API 401 / CORS / 403 | Sign in again. Compare CORS, client ID, issuer, exact origin and required scope. Check [JWT authorizer behavior](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html) without exposing tokens. |
| API 409 | Refresh and review state. A stale version, invalid draw, missing consent or unsafe repair is a domain result, not a deployment failure. |
| API 500 / 503 / throttling | Inspect restricted metrics and sanitized logs. Check table key schema, [transaction IAM](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html), request limits and regional quotas. Never debug by printing an exchange. |
| Local smoke cannot connect | Start DynamoDB Local on the expected loopback port, or omit `--dynamo-local` for handler-only testing. |

## Updates, rollback and cleanup

Keep the stack context values stable. Review `diff`, deploy compatible backend changes first, repackage the web and publish its matching headers. Keep the previous verified archive and headers together in controlled storage. A rollback must preserve current purchase and membership changes; do not point a live app at a stale backup just to undo UI changes.

When finished, stop new signups and remove any public test site. Confirm the account, region, stack and data retention obligations. If authorised to tear down this deployment, remove the Amplify app separately and use `npm run destroy -w @santa/infra -- -c webOrigin="$WEB_ORIGIN" -c domainPrefix="$PREFIX"` after reviewing the confirmation. **The table and user pool are deliberately retained**, and table deletion protection is enabled. Review and remove retained test data separately only when permitted. Retained data, backups, logs or shared CDK bootstrap assets can cost money. Never delete a shared bootstrap stack as routine app cleanup.
