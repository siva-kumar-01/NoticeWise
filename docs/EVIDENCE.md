# NoticeWise · Codex evidence pack

**Release 1.0.0**  ·  Local Windows verification on 25 December 2026

A changed submission deadline can leave a student tracking an obsolete task. This build uses one ID per announcement, an immutable history and a completion state tied to the current due date. A later due date reopens the task and allows a new reminder. A spelling correction makes the notice unread again without reopening a completed task.

## What to inspect

| Stage | Recorded work | Reproduce or inspect |
| --- | --- | --- |
| Scope and installation | 008d9cf established project rules, a PWA entry point and install manifest in an empty repository | `AGENTS.md`, `public/manifest.webmanifest` |
| Data model | 9185b96 added a validated SQLite version store, audience matching, completion rules and a calendar writer | `server/store.mjs` and `src/domain.mjs` |
| Local intelligence | 1fafaac added document parsing, an English classifier, summary ranking, audience suggestions, deadline parsing and early tests | `src/import.ts`, `src/intelligence.mjs`, `src/analyze.mjs` |
| Interaction and offline use | 2dece75 connected faculty review and the student feed, versioned the cache and exercised the built UI in Chrome | `npm run test:browser` |
| Revision and personal workflows | 7f0eb70 added similar-title matching, student-only imports, version comparisons and rescheduling checks | `tests/app.spec.mjs` |
| Evaluation and release | 223ae19 added date-range handling, repeatable evaluation, HTTP and restart checks, packaging and CI configuration | `npm test`, `npm run evaluate`, `npm run release`, `npm run test:release` |

## Models and tools

Codex, based on GPT-6, handled requirements interpretation, interaction design, implementation, test authoring, visual review, debugging and release preparation in one session. No delegated agents were used. The session did not expose a per-stage reasoning effort value or usage cost. No effort settings or costs are inferred.

The built-in image generator created the campus scene and fictional profile photo. [The asset notes](ARTWORK.md) contain the prompts and file locations. TypeScript, Node’s test runner and Playwright checked the implementation. The app uses a small local model for repeatable offline suggestions and works without credentials.

| Runtime feature | Technique | Decision boundary |
| --- | --- | --- |
| Category | Multinomial naïve Bayes, five categories, 25 short labeled examples, equal priors, add-one smoothing and stop-word removal | An unrecognized vocabulary falls back to General. Faculty can correct every category |
| Summary | Extractive sentence scores use term frequency, length normalization and action cues | The editor displays the full text next to the proposed summary |
| Dates and audience | English date parsing with action and revision cues, department and year patterns | Multiple dates remain selectable. An undated notice can be published without a deadline |
| Revision candidates | Token overlap with a check for different numbered assignments | The author must explicitly link a candidate. The server refuses stale changes |
| Ask NoticeWise | Intent rules, text ranking, and current deadline and history queries | The answer includes source notices from the visible audience. There is no external language-model call |

## What testing changed

- The initial dependency audit flagged PDF.js and sharp. Updated packages installed with zero reported vulnerabilities in that audit.
- The first 15 category fixtures yielded 14 correct suggestions. “Week 9 problem set closes on Sunday” matched Placements. More varied examples fixed that case, but common words then outweighed “hostel fees.” Removing function words from the feature vocabulary fixed the regression.
- A parser check showed that a date extension can arrive as a single range. The app now considers both endpoints, favors the revised date and handles a detached time in a phrase such as “12 March by 5 pm.”
- Small-screen review led to a separate horizontally scrollable deadline list that keeps the heading and View all control fixed.
- The release test unpacks a clean copy into a temporary directory and checks its HTTP responses independently of the development installation.

## Verification

| Local check | Observed result |
| --- | --- |
| TypeScript and production build | Passed. 18 assets in the offline cache |
| Unit, HTTP and SQLite restart tests | 13 passed |
| Browser workflows | 5 passed using headless Chrome against a separate temporary database |
| Category fixtures | 15 of 15 after iteration |
| Deadline day and hour fixtures | 5 of 5 |
| Extracted ZIP | App shell, JSON feed and all built files served successfully without a project dependency installation |

The evaluation strings are developer-authored regression examples. They informed the classifier changes and cannot estimate accuracy on unseen campus documents. Review text, audience and times before publishing. The browser run included a simulated offline reload. Physical device installation, operating-system alarm delivery and hosted CI were not tested.

[Console results](test-output.txt) · [Evaluation fixtures and predictions](evaluation.txt)

## Visual records

Screenshots were captured by the app tests using seeded fictional notices. Times are relative to first launch.

| View | Evidence |
| --- | --- |
| Desktop, 1440 × 940 | [Student dashboard](screens/dashboard.png) |
| Laptop, 1366 × 768 | [Compact layout](screens/laptop.png) |
| Tablet, 1024 × 768 | [Tablet layout](screens/tablet.png) |
| Phone, 390 × 844 | [Student dashboard](screens/mobile.png) |
| Faculty | [Editable document draft](screens/faculty.png) |
| Student | [Deadline and revision history](screens/revision.png) |

## Hosted release

Commit 1ac6f3f added the private authenticated Worker, D1 migration and production browser scenario. The public Git history uses GitHub's no-reply address. The earlier commit IDs in this report refer to the original local history. The corresponding public IDs in order are 3cc3cdd, 7092fdb, 4b6e72b, c8098bd, 2d64395 and d5f3a2f. The file trees and commit messages were compared across histories.

After adding authentication, 16 Node tests and six browser scenarios passed locally. The production scenario used a simulated trusted identity and SQLite adapter. It verified publication and reload, sign-out navigation, session expiry and exclusion of API responses from the offline cache. Sites confirmed a successful deployment, an owner-only policy and the live notice_versions table. No real user sessions or account details are included in this report.

## Local release boundary

The ZIP needs Node.js 22.13+ and uses local SQLite. The role selector emulates the publishing and reading experiences. It provides no authentication or confidential access control. Reminders run while the app is active. Export an ICS file for external alarms. The GitHub repository contains the source and CI workflow. The separate hosted PWA requires owner sign-in.
