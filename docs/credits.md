# Credits and licensing

**Challenge:** [Secret Santa, Sorted, Winter Hacks by WeMakeDevs in collaboration with AWS Builder Center](https://www.wemakedevs.org/aws/winter). The challenge provided the problem and suggested AWS services. It is not an endorsement of this implementation.

**AI assistance:** OpenAI ChatGPT, using GPT‑6.3 Astra Max subagents, contributed substantially to the matching engine, APIs, user interface, tests, AWS deployment tooling and documentation. Google Antigravity was also used for codebase analysis, release verification, live Amplify/CDK sync checks, documentation updates, and demo/submission preparation. AI is a development tool here, not part of the runtime draw. No model call is needed to match people. Team Dhurandars reviewed, hardened, deployed, and verified the live Amplify app, synced Cognito/CDK configuration, public repository, and 2:50 demo video.

## Software and assets

Exact resolved versions and transitive dependency metadata are in [package-lock.json](../package-lock.json). Direct dependencies retain their own licences. The following are project acknowledgements, not a licence grant for the original application.

| Use | Upstream | Licence |
| --- | --- | --- |
| Static Next.js App Router | [Next.js](https://github.com/vercel/next.js) | MIT |
| Components and DOM rendering | [React and React DOM](https://github.com/facebook/react) | MIT |
| Icons | [Lucide React](https://github.com/lucide-icons/lucide), derived Feather icons where applicable | ISC, with included MIT notices |
| Self-hosted typography | [DM Sans](https://fontsource.org/fonts/dm-sans) and [Fraunces](https://fontsource.org/fonts/fraunces), via Fontsource | SIL Open Font License 1.1 |
| Database clients | [AWS SDK for JavaScript v3](https://github.com/aws/aws-sdk-js-v3), DynamoDB and document clients | Apache-2.0 |
| Cloud template and CLI | [AWS CDK](https://github.com/aws/aws-cdk), [AWS CDK Toolkit](https://github.com/aws/aws-cdk-cli), [Constructs](https://github.com/aws/constructs) | Apache-2.0 |
| Implementation and testing | [TypeScript](https://github.com/microsoft/TypeScript), [Playwright](https://github.com/microsoft/playwright) | Apache-2.0 |
| Types, bundling and execution | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped), [esbuild](https://github.com/evanw/esbuild), [tsx](https://github.com/privatenumber/tsx) | MIT |

The postal artwork is implemented in the project with SVG and CSS. The [browser notices](../apps/web/public/third-party-notices.txt) accompany the static site. Regenerate with `node infra/bin/notices.mjs` after dependency changes and review the output. Retain upstream licence and notice files with redistributions, including server bundles if distributed separately. Review any changed dependencies before release.

The matching method is an implementation of the classical Hungarian assignment algorithm with an application-specific disruption cost, mutual and directed exclusions, and fixed purchase edges. See [solver details](../packages/solver/README.md). All sample people and wishes are fictional.

This repository's original code is licensed under the [MIT License](../LICENSE). Third-party dependencies and assets listed above retain their respective licences.
