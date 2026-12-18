# Demo: one withdrawal, no master list

[Quick start](../README.md) · [AWS checks](aws.md) · [Submission checklist](submission.md)

## Rehearse in one minute

1. From the project root, run `npm ci` on a fresh copy, then `npm run dev`. In a signed-out tab open [the local demo](http://127.0.0.1:3000/exchange/?demo=1). The six people and their gifts are fictional. The example on the homepage is an illustration; use the actual exchange for the following actions.
2. As **Aanya**, open **My match → Reveal my match**. The recipient is Dev in Mumbai. Only this envelope is visible. Show the sketchbook wish and the request to avoid leather. Hide the match.
3. Open **People → Dev → Preview removal**. Dev has already requested withdrawal in this fixture. The preview shows **2 changed, 3 kept**, not a list of assignments. Cancel once to show that a preview changes nothing. Then preview again and choose **Remove participant**. Five players remain.
4. Open **My match** again. The old envelope is invalidated and the new one must be opened explicitly. The replacement can vary; don't script a particular name. Check **Activity** for a neutral update.
5. Sign out and start a **new** fictional demo. Reveal, choose **I’ve bought the gift → Protect my gift**, and preview Dev's departure again. It must fail without removing anybody. An organiser can't override a protected gift. Undo protection only in this synthetic scenario, then try again.

### Why two changes?

In this **fictional fixture only**, Aanya drew Dev and Dev drew Mira. Removing Dev leaves Aanya needing a recipient and Mira needing a giver. The obvious shortcut would be Aanya giving to Mira, but they are excluded as a pair. Therefore one change cannot work. A second unprotected giver can take Mira while Aanya takes that giver's old recipient. The solver finds a legal two-change solution and keeps the other three surviving assignments, including an already protected purchase. Protecting Aanya’s original gift instead makes departure impossible: its recipient would be gone.

## Verify with independent players

Use separate browser profiles on the same machine locally, or separate verified Cognito users on staging. Never use real exchanges in a recording.

- Start a group with a non-playing organiser and five fictional players. Set ₹750, a future gift day and Asia/Kolkata. Copy the invite privately. Add a different wish for each player and one mutual pair exclusion. The organiser should see counts, not the players' wishes or an envelope.
- Draw once. A player reveals only their own recipient. Another player requests withdrawal under **People**. Their host can now preview that specific change. Cancel the request in the player's tab and verify the old preview cannot be committed.
- Request again, refresh and confirm if safe. An excluded pair must never be silently allowed. The removed account loses access. Ask the surviving players to refresh without asking anyone to post a name.
- For an impossible initial draw, start a separate three-player group and mutually exclude two players. The draw must refuse; remove the test exclusion or add another participant, then try again.
- On staging, sign out and back in, verify persistence, then close and delete the test exchange. Don't promise the demo’s exact counts for a new random draw.

## Recording plan: 2 minutes 40 seconds

| Time | Show on screen | Point to make |
| --- | --- | --- |
| 0:00–0:12 | A gift already wrapped; the homepage | “A friend has dropped out. We shouldn't have to spoil every surprise or waste a gift.” |
| 0:12–0:35 | Real managed login transition, creation, budget and two browser profiles | “The organiser runs the exchange. The players keep their wishes private.” |
| 0:35–0:55 | Player's private rule, host's two-way rule, draw and one reveal | “One gift each way, no self-match, no forbidden pair. Even the host can’t export a list.” |
| 0:55–1:20 | A withdrawal request and the safe refusal with a protected purchase | “Refusing an unsafe change is part of getting it right.” |
| 1:20–1:53 | Clearly label the six-person fixture **Local fictional demo** if switching environments. Preview Dev's departure, commit and reopen the changed envelope | “Two people must change. Three keep their picks. Only totals are shown.” |
| 1:53–2:22 | Actual AWS evidence: the staging app and its API/Lambda invocation metrics or the local AWS tools you genuinely ran | “Show the working path, not a list of service names.” Explain which pieces ran locally and which were deployed. |
| 2:22–2:40 | Signed-out or removed player, neutral activity, then a closed envelope | “The server has to process the draw. The group never gets its master list.” |

Plan edits before recording. Use only fictional identities in app screens and crop account IDs, email addresses, credentials, links, tokens, query strings and private data. Never show a DynamoDB payload. Keep meaningful output legible on a phone; add captions and verify audio. If AWS isn't deployed, **replace the staging shots** with the real local workflow and working AWS tooling; never imply that a local identity came from Cognito.
