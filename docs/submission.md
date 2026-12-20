# Winter Hacks submission kit

[Official brief and judging](https://www.wemakedevs.org/aws/winter) · [Official rules](https://www.wemakedevs.org/aws/winter/rules) · [Recording plan](demo.md) · [Credits](credits.md)

**Preparation guide, not a submitted entry.** The event lists 17 December 2026 at 08:00 IST through Sunday 20 December at midnight IST. Finish and submit well before Sunday ends. Recheck the official form and rules before publishing.

## Before submitting

- [ ] Every participant is a university student in India, 18 or older, on only one team of 1–4. Each has individually registered with WeMakeDevs and checked into Winter Hacks. One entry per team.
- [ ] Each participant has completed mandatory AWS Builder Center student verification. General entry allows verification after submission, but the separate Amazon fast-track terms in section 06 specify verification **before the hackathon** and separate eligibility. Do not assume a later verification qualifies for that opportunity.
- [ ] Confirm original, new work within the event window. Preserve the actual commit dates. No imported earlier project, backdating or fabricated history. Review the AI-assisted code, correct it and be ready to explain it. Credit permitted dependencies and any additional media or tools used.
- [ ] Run the [checks](../README.md#3-check-the-build), [staging verification](aws.md#5-verify-a-real-deployment) as applicable, and [demo](demo.md). Record the versions, commit and results you actually verified. Avoid unmeasured scale, availability, security or performance claims.
- [ ] Publish a **public repository** only after reviewing files and history. Exclude secrets, cloud assemblies, release zips, real exchange data, private screenshots, testing traces and credentials. Verify a clean checkout with `npm ci` and open the public link while signed out.
- [ ] Show working AWS use **in the video**. The brief permits local AWS open-source tooling or cloud services. A plain in-memory demo, architecture slide or unused cloud template alone is not compelling proof. Prefer a real hosted exchange with safe operational metrics. If using the local route, demonstrate the AWS CDK producing the working bundle, its smoke run and the AWS SDK integration against DynamoDB Local if run. State what is simulated.
- [ ] Upload the recording to **YouTube**, public or unlisted, **strictly under three minutes**. Test the complete link in a signed-out browser. Judges see the submitted evidence, not a later live pitch.
- [ ] Finalise the short writeup below (add the YouTube link, team names and AI review notes), confirm AWS usage and third-party credits, and submit **once** via the official event form before closing. Save the receipt privately.

## Scorecard for rehearsal

The organisers publish criteria, not numerical weights. Treat this as a rehearsal checklist.

| Criterion | Evidence a judge can see |
| --- | --- |
| Idea and impact | One real dilemma: a late departure after someone has already bought a present. Show how many purchases or matches can remain untouched in the example. |
| AWS use | An action reaching AWS, then its matching service evidence. Show the live Amplify app, Cognito login flow and API/Lambda/DynamoDB metrics. |
| Design and usability | A newcomer joins from a private link, adds a wish and opens an envelope without needing to understand the solver. |
| Execution | Show a blocked repair, a valid minimum-change repair, a fresh envelope and loss of access for the departed account. |
| Recorded demo | Open with the problem, label scripted examples, keep output readable and finish early enough to leave margin. |

## Short writeup draft

**Secret Santa, Solved**

A Christmas gift exchange gets awkward when someone drops out after the draw. Starting again can waste gifts that people have already bought. Asking the organiser to rearrange the names spoils the surprise.

Our app lets friends and teams in different cities set a budget, add private wishlists and rule out unsuitable matches. A server-side assignment algorithm gives each player exactly one person to shop for. After a withdrawal, it changes the fewest surviving matches it can while respecting exclusions and protected purchases. If no safe change exists, the original draw stays intact. Organisers see progress and repair counts, not a master list.

In a six-player fictional example, a blocked shortcut means changing one match would break a rule. The app finds a two-change repair and preserves the other three surviving matches. Protecting the departing recipient's gift instead makes the app refuse the change.

**AWS evidence:** We hosted the static Next.js frontend on AWS Amplify Hosting (`https://main.dl6h78u2w45ft.amplifyapp.com`) with strict SHA-256 CSP headers. Amazon Cognito (Essentials, Managed Login v2 with S256 PKCE) handles sign-in, Amazon API Gateway HTTP API validates scoped access tokens, and an ARM64 Node.js 24 AWS Lambda computes draws and minimum-change repairs using `@santa/solver`. Amazon DynamoDB conditional transactions update exchange state and membership pointers together so a stale preview cannot overwrite a newer purchase. Infrastructure is provisioned with AWS CDK v2 with least-privilege IAM (no table scans, transactional writes only) and CloudWatch Logs data protection policies.

**AI disclosure:** OpenAI ChatGPT (GPT‑6.3 Astra Max subagents) was used extensively for solution design, implementation, UI, tests, infrastructure and documentation; Google Antigravity assisted with codebase analysis, release verification, Amplify/CDK sync, documentation updates, and demo/submission preparation. Team Dhurandars built the release packaging & ZIP utility, added unsaved-changes guards, past-deadline UI parity, Playwright E2E tests, GitHub Actions CI, MIT license, removed the unused `ALLOW_REFRESH_TOKEN_AUTH` Cognito flow, deployed and synced AWS Amplify Hosting and CDK in `ap-south-1`, and verified the live site, repository, and 2:50 demo video. Matching is algorithmic and does not send participant data to an AI service.

**Credits:** [Dependencies, licences and acknowledgements](https://github.com/SecretSantaSorted/secret-santa/blob/main/docs/credits.md).

**Repository:** https://github.com/SecretSantaSorted/secret-santa · **Live site:** https://main.dl6h78u2w45ft.amplifyapp.com · **Video:** https://youtu.be/aG26CgR7NYw · **Team:** Dhurandars
