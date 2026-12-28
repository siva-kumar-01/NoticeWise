# NoticeWise contest guide

**New delivery evidence** · [Real desktop Web Push check](NOTIFICATIONS.md#observed-desktop-delivery) · [Notification receipt](screens/push-received.png) · [Closed-tab timestamps](screens/push-run.json) · [Email eligibility tests](../tests/email.test.mjs)

The later Chrome check supplements the original simulated relay checks below. The separate Gmail integration was exercised with a simulated sender. The submitted evidence PDF is unchanged.

[Try it without an account](https://noticewise.endlesshazelnut.chatgpt.site/?demo=1) · [Watch the two-minute video](https://raw.githubusercontent.com/siva-kumar-01/NoticeWise/main/docs/media/noticewise-demo.mp4) · [Read the transcript](media/TRANSCRIPT.md) · [Inspect the architecture](ARCHITECTURE.md) · [See the build history](EVIDENCE.md)

## What happens to a completed task when the deadline moves?

A student submits a lab report early. The lecturer extends the deadline and asks for updated results. A second announcement can leave the student with two dates and a check mark on the wrong one. NoticeWise gives the assignment one identity, preserves earlier versions and ties completion to the due time. A spelling correction alone leaves the task complete.

### A one-minute check

1. Open the [interactive demo](https://noticewise.endlesshazelnut.chatgpt.site/?demo=1) and **Generate draft**. The circular proposes Computer Science, Year 3. Maya receives it.
2. Change the department to Civil. Leena replaces Maya. Select Year 2 and Kabir replaces Leena. **Send in demo** to that group.
3. **Mark complete**, then **Apply revision**. The first date, 12 April, is struck through. The task reopens once for 15 April.
4. Choose **1 day before**. The preview moves to 14 April at 5 pm. Reload to reset.

[The tour](../src/tour.tsx) reuses the app's extraction, matching, audience, revision, completion and alert logic. It simulates publication in memory. [The browser test](../tests/tour.spec.mjs) checks keyboard controls at 320 px and asserts zero API requests during the exercise. For real writes in an isolated database use the [local release walkthrough](../README.md#try-a-revision-in-the-local-demo). For campus authorization run the [Worker smoke test](../tests/campus-smoke.mjs).

## Evidence by judging area

| Area | Weight | What to inspect |
| --- | ---: | --- |
| Lifecycle coverage and depth | 30 | [Earlier delivery stages](EVIDENCE.md), [architecture and D1 relationships](ARCHITECTURE.md), [deployment, access and recovery limits](HOSTING.md), [CI release workflow](../.github/workflows/check.yml) |
| Codex capability use and fit | 25 | Independent test authoring, controlled effort runs, local extraction checks, browser diagnostics, a tested release, and [video captures with captions](media/TRANSCRIPT.md) |
| Model and reasoning-effort discipline | 20 | [Same prompt and both responses](../evaluation/effort.json), model decisions below, [first-run cases](../evaluation/holdout.json), [source-linked sample](../evaluation/field.json) |
| Working result and engineering craft | 15 | [Public entry](https://noticewise.endlesshazelnut.chatgpt.site/), [test history](https://github.com/siva-kumar-01/NoticeWise/actions), [accessibility results](contest-audit.json), [session and delivery tests](../tests/push.test.mjs) |
| Problem and originality | 10 | [Stable ID and revision checks](../hosted/notices.mjs), [student task state](../src/domain.mjs), [matched circular test](../tests/app.spec.mjs) |

Weights come from the submitted judging rubric. These are inspection pointers. No judging outcome or campus impact measurement is claimed.

## Codex work and model choices

Codex (GPT-6) coordinated this update, implemented the app changes, examined failing tests, recorded the walkthrough from running builds and prepared the release. Separate bounded tasks supplied an independent test set, source research and paired predictions. The original local build entry in [the evidence log](EVIDENCE.md) describes an earlier session. The main session did not expose an effort setting or costs.

| Question | Method | Decision |
| --- | --- | --- |
| Does greater reasoning effort change predictions on these short cases? | Two separate Codex runs using the inherited model, one explicitly low effort and one high. Same 12 English notices, dates relative to 3 April 2028, same output schema, no files, tools or shared answers. | The two outputs agreed on 12/12 pairs. Agreement alone cannot establish correctness. There is no observed reason on this sample to require high effort for routine classification. Keep explicit review for ambiguity. |
| How should we test the extractor without reusing training examples? | Freeze five new examples for each of five classes and ten source-linked paraphrases before scoring. Keep reference labels outside the application. | Report the first pass separately. Convert misses into regression cases and leave the two category errors visible. |
| How should the app work offline and with private files? | Compare the local category model and ranked date parser with simple defaults. Keep imported source text on device. | Retain a small naïve Bayes classifier and a date ranker. The editor asks for review. A server-side generative model would introduce network and data-sharing requirements. |
| How do we check authorization and delivery? | Deterministic assertions against a compiled Worker, separate sessions and synthetic recipients. | Test who is excluded and which sessions expire. A model's opinion cannot establish either property. |

The [paired trial](../evaluation/effort.json) has one run per setting, one model family and no independent answer key. No latency, token, billing or comparative model claims were measured. The app never calls Codex at runtime.

## Extraction evaluation

The [25 fictional notices and effort records](https://github.com/siva-kumar-01/NoticeWise/commit/4e5bc35) and [10 paraphrases](https://github.com/siva-kumar-01/NoticeWise/commit/d438c95) were committed before scoring. Each paraphrase has a link to its university or college source. These are short English text examples, including extensions, registrations, event dates and missing dates. This does not test OCR, multilingual text or full PDF layout.

| Sample | Always General | First date | First category | First deadline | Both fields initially | Both after fix |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 25 independent fictional notices | 5/25 | 19/25 | 23/25 | 24/25 | 22/25 | 23/25 |
| 10 paraphrased circulars | 3/10 | 2/10 | 10/10 | 9/10 | 9/10 | 10/10 |

The baseline takes the first date found by chrono-node and defaults category to General. Each hit needs an exact class or local calendar day, including an expected missing date. Reference clocks are 1 January 2028 and 1 January 2025 respectively. The [scorer](../scripts/evaluate-blind.mjs) prints sample fingerprints, counts, row numbers and misses.

- **Initial result** was 33/35 for category, 33/35 for deadline and 31/35 for both. Row 11 in the fictional set chose the original 21 January deadline over 27 January. Row 5 in the source sample chose 31 October after the text had already specified 15 November.
- **Change** in [4032769](https://github.com/siva-kumar-01/NoticeWise/commit/4032769) expanded the revision cue window, recognized “until”, skipped an isolated “now” and reduced the weight of an old date following “extended from”. The [parser tests](../tests/domain.test.mjs) check both date orders.
- **Regression result** was 35/35 for the deadline and 33/35 for both fields. The theatre festival fell back to General and the library return notice was labeled Events. These are now known cases. Only the first pass measures behaviour on the unseen set. The next independent evaluation should cover unedited documents with multiple action dates and independent human labels.

To replay the first pass after `npm ci`, use a fresh folder inside this checkout. The commands below use PowerShell. They keep the original extractor separate and compare its exact counts against the recorded first pass. The current regression run keeps the higher thresholds.

```powershell
git worktree add --detach .tmp/first-pass d438c95
Copy-Item scripts/evaluate-blind.mjs .tmp/first-pass/scripts/
node .tmp/first-pass/scripts/evaluate-blind.mjs --historical
npm run evaluate:field
```

## What failed during implementation

**Accessibility.** The first axe run flagged six low-contrast elements across two administrator views and a visible label mismatch at each width. After fixing contrast and adding name and role to the account menu, the initials and adjacent labels still ran together. Explicit spacing and a matching accessible name cleared the remaining issue. [Final raw measurements](contest-audit.json) cover 15 screen and viewport combinations at 390 and 1,440 px. The WCAG A/AA scan reported zero automated violations and zero horizontal overflows. Incomplete checks for ARIA attributes and contrast still merit human review. These results do not certify accessibility.

**Loading.** Chrome 159 on Windows, five fresh contexts at 390 × 844 on loopback, service workers blocked, no simulated mobile CPU or network. Median first contentful paint was 492 ms. Median load event end was 288 ms. The sign-in heading, fonts and two animation frames were ready after a median 753 ms. The main JavaScript and CSS totaled 108,864 gzip bytes against a 150,000 byte gate. This budget excludes fonts, images and lazy chunks. Timings are descriptive and vary under concurrent build load. Production field performance remains unmeasured.

**Notifications.** The first encoder sent an older content encoding. A failing transport assertion led to a switch to [the Web Crypto Web Push package](https://github.com/block65/webcrypto-web-push/releases). Tests now check AES128GCM payloads, VAPID authorization, recipient exclusions, revocation, invalid endpoint retirement and a synthetic [service worker push event](https://developer.mozilla.org/en-US/docs/Web/API/PushEvent). The [browser scenario](../tests/push.spec.mjs) covers denial, opt-in, reopening and opt-out. The browser permission dialog and relay were simulated. No real phone was enrolled. Delivery is best effort on publication and revision while signed in. Timed deadline warnings still need an active app or an exported calendar alarm.

## Local release checks

Windows, Node 26.13.1, npm 12.2.3, Chrome 159. Test writes used fictional accounts and temporary databases.

| Command | Observed outcome |
| --- | --- |
| `npm ci`, `npm audit --audit-level=high` | Clean install succeeded. npm blocked esbuild's postinstall. Both builds succeeded and the advisory check returned zero findings. |
| `npm run dev`, `npm start` | Both loopback servers returned HTTP 200 for the page and notices. |
| `npm test` | 40 tests passed, including stale edits, origin checks, cross-campus access and push. |
| `npm run evaluate`, `npm run evaluate:field` | 15/15 original categories and 5/5 day and hour checks. Separate evaluation above. |
| `npm run release`, `npm run test:release` | Type check and production build passed. Extracted ZIP served application, assets and notice API without installed packages. |
| `npm run build:site`, `node tests/campus-smoke.mjs` | Matched the deployment Worker by SHA-256. 61 requests checked private response caching, nine accounts, two identical cohorts, revisions, deletions and revocation. |
| `node scripts/check-registration.mjs` | 128 successful registrations across 16 campus pairs in both orders. Every pair retained two campus IDs. |
| `npm run test:browser`, `npm run audit:ui` | 11 browser scenarios passed. All 15 automated screen checks passed. |
| Video inspection | FFprobe reported H.264, 1,600 × 900, 2,880 frames and 120 seconds. A frame from each of 20 chapters was inspected. |

## Public release verification

Sites reported version 8 active with public access. Signed-out checks returned HTTP 200 for the entry page and tour, and HTTP 401 for the session, student feed, faculty feed, roster, admin settings, super admin list and push endpoint. All 20 public assets matched the tested files by SHA-256. The entry page matched after accounting for hosting markup. The live directory contained 1,400 unique codes with populated domains. No production records were created for the tests.

**Deployment boundary.** The public page and guided demo can open anonymously. Hosted accounts use a university-scoped membership and password. Student and faculty affiliation and email ownership remain self-declared. Use non-sensitive content until a verification policy is in place. The isolated local demo and tour cannot confer a hosted role.
