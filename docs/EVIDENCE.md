# NoticeWise · Codex evidence pack

**[Contest update and reproducible scorecard](CONTEST.md)** · [Interactive demo](https://noticewise.endlesshazelnut.chatgpt.site/?demo=1) · [Video and captions](media/TRANSCRIPT.md) · [Architecture](ARCHITECTURE.md)

The contest update records the paired Codex effort trial, held-out examples, first-run misses and fixes, browser audits, push delivery checks and release tests. The entries below describe earlier builds in chronological order. Model and delegation notes apply to the indicated stage.

## Notification update · 28 December 2026

The owner requested a way to test a single device without notifying a class, then requested reminders for unfinished activities. This update adds a session-scoped push test, an optional ten-second delay, a separate mailbox opt-in and a private Gmail sender. The reminder service evaluates India calendar days 1, 3, 5, 7 and 10. Sign-in rules remain unchanged.

| Evidence | Observed result |
| --- | --- |
| [Desktop receipt](screens/push-received.png), [narrow layout](screens/push-scheduled.png), [Chrome timestamps](screens/push-run.json) | The first attempt timed out registering a subscription. A fresh, isolated Chrome profile with more time for registration received a real encrypted push. The final check found a second notification timestamped 10.399 seconds after the last app tab closed, before reopening. The local Worker used fictional accounts. |
| [Gmail sender](../scripts/NoticeWiseMail.gs), [schedule and audience tests](../tests/email.test.mjs), [faculty preferences](screens/email-preferences.png) | The controlled sender exercised opt-in, opt-out, per-member aggregation, day selection, completion, revised deadlines, duplicate claims and sender quota. The screenshot uses a fictional mailbox. Live Gmail authorization and delivery are pending. |
| `npm ci`, `npm test`, `npm run release`, `npm run test:release`, `npm start` | 48 tests passed. The extracted ZIP served the app, API and production assets. A separate startup check returned 200 for both the HTML and the notice feed. |
| `npm run build:site`, `node tests/campus-smoke.mjs`, `npm run test:browser` | All 61 Worker requests passed across two campuses. An ambiguous test locator matched both the Close button and the new delay label. The corrected exact button locator passed in the complete 12-test Chrome run. |
| `npm run audit:ui` · [results](notification-audit.json) | 17 views including both notification widths returned no automated axe violations or horizontal overflow. Manual accessibility review remains valuable. |
| `npm run evaluate`, `npm run evaluate:field` | 15/15 category and 5/5 date examples. The frozen holdout still has two category misses, 23/25 categories, 25/25 dates. All 10 field examples matched. |
| Sites version 9 | The deployment and test Worker bundles matched by SHA-256. Entry and tour returned 200. All 20 non-HTML assets matched. The directory exposed 1,400 distinct codes. Nine signed-out checks returned 401, including the email, sender and push routes. |

Codex used GPT-6 for this follow-up. The run combined local code inspection, Playwright, Chrome push receipt checks, Node tests, provider documentation, Git and the Sites workflow. No model comparison, reasoning-effort setting, token count or phone test is claimed for this update. This repository supplement leaves the original PDF intact. [Reproduction and rollout instructions](NOTIFICATIONS.md).

## Original local release · 25 December 2026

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

## Original local build models and tools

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

## University access and public sign-in

The original owner preview has been replaced with managed sign-in and one assigned university and role per account. The site owner sets up the first university. Each university's faculty administrator enrolls members. D1 keeps the memberships and the announcement history for all universities in a shared database. The Worker resolves university access before reading or changing data.

| Check | Observed result |
| --- | --- |
| `npm test` | 20 passed, including the two-university and role separation cases |
| `npm run build:site` | Generated the authenticated Worker. Its file digest matched the deployment build |
| `node node_modules/@playwright/test/cli.js test --reporter=list` | Six passed, including the hosted enrollment and publishing scenario |
| `npm run release` and `npm run test:release` | Packaged the loopback demo, extracted it and served its assets and API without installed dependencies |

The two-university test assigns students the same department and year at two fictional universities. Each student sees only their campus's notices and permitted revisions. A faculty administrator cannot edit another university's notice, list its members or disable its students. Separate cases check that students cannot publish, faculty cannot read the student feed and browser preferences cannot switch an account's role.

The hosted browser scenario simulates identity headers on loopback and uses SQLite in place of D1. It covers sign-in navigation, an unassigned account, first campus setup, member enrollment, publication, a student session in the same browser and expiry. It checks that notice text stays out of local storage and API responses stay out of the offline cache. This exercise uses fictional identities and does not sign into real accounts.

[Desktop sign-in](screens/public-login.png) · [Phone sign-in](screens/public-phone.png) · [University enrollment](screens/enrollment.png)

## Earlier registration flow (version 3, superseded)

The next iteration adds public registration, campus review and user ID and password login. Codex implemented and tested the changes without delegated agents. The university selector uses the [documented directory snapshot](DIRECTORY.md). No credentials, activation codes or live rosters are in these screenshots.

- `npm test` passed 23 cases. New cases include campus-domain mismatch, disallowed roles, invalid cohorts, duplicate addresses and IDs, administrator scope, activation, password checks, expiration, sign-out and throttling.
- `npm run build:site` passed. The local and deployment builds produced identical Worker file digests.
- `node node_modules/@playwright/test/cli.js test --reporter=list` passed seven scenarios. The new browser scenario uses separate fictional student and faculty accounts under the same university domain. It registers each role, obtains a one-time code through the admin UI, activates the account, signs out and returns to the right dashboard using just the ID and password.
- The browser test initially matched both the activation heading and its description. Targeting the heading made the check unambiguous. Phone screenshots showed a truncated department selector, so the final layout gives it more space.
- The local tests simulate managed identities and D1. They do not verify a live person's affiliation or send email. Administrator verification and sending the activation email remain manual. The application has no automatic password reset.

[Desktop registration](screens/student-register.png) · [Phone registration](screens/student-register-phone.png) · [Login](screens/public-login.png)

## Direct signup and university administration (version 4, earlier admin setup)

On 25 December 2026 Codex implemented immediate registration, separate admin login, campus member management, recipient selection and shared reminders. No subagents were used in this change. The model was identified as GPT-6. No reasoning-effort setting was exposed.

- `npm test` passed 27 cases. Tests cover domain and role restrictions, immediate login, owner-only administrator appointment, separate admin credentials, revocation, conflicting revisions and deletes, and identical cohorts on separate campuses. A recipient test initially used an unsupported department. Switching the fixture to Electronics allowed it to exercise audience exclusion.
- `npm run build:site` passed. The independently built deployment Worker matched the local Worker byte for byte. The release adds migration 0003 without changing earlier migrations.
- `npm run release` and `npm run test:release` passed. The extracted local demo served its UI, API and assets without installed dependencies.
- `npm run test:browser` passed all eight scenarios. Fictional accounts exercised direct student and faculty sign-in, administrator setup, admin password login, member management and creating and deleting a faculty reminder. Tests used a local SQLite adapter and the built Worker.
- Sites reported successful publication of version 4. The owner’s live dashboard showed the new admin controls after refresh. A separate HTTP check without cookies returned 200 for the public page with the new JavaScript bundle and 401 for session, both notice feeds, the roster and admin settings. The rollout checks did not create real members or publish sample notices on the live university.
- Registration currently checks the campus code and domain, with no proof of mailbox ownership or role. Personal deadlines stay on the device. See [the operational limits and admin setup](HOSTING.md).

[Admin dashboard](screens/admin-dashboard.png) · [Roster](screens/enrollment.png) · [Mobile login](screens/public-phone.png)

## Password-only administration (version 5, earlier sign-in screen)

On 25 December 2026 Codex (GPT-6) implemented a dedicated super admin login and removed managed sign-in for university administrators. No delegated agents were used. A reasoning-effort setting was not available.

- `npm test` passed 29 cases including first-use setup, session expiry, authorization, admin credential replacement, disable, re-enable, deletion, stale changes and preservation of an existing university. The initial first-login test exposed a missing method on the local D1 adapter. Adding support for a query without parameters fixed the test environment.
- `npm run build:site` and the deployment build produced identical Worker digests. The release appends migration 0004. `npm run release` and `npm run test:release` passed for the separate local demonstration.
- All eight `npm run test:browser` scenarios passed. A fictional super admin chose a permanent password, created an administrator, renamed the account on a mobile viewport and signed out. The university admin signed in using the new ID and managed a reminder. Screenshots use test data only.
- Sites confirmed public publication. A fresh request returned the new app with HTTP 200. Anonymous requests to the session, super admin list, campus admin settings, roster and both notice feeds returned HTTP 401. The first-login check reached the permanent-password prompt without completing owner setup or creating live test accounts.
- A super admin can issue or reset login credentials for every university and therefore holds a position of trust. The dedicated session cannot query the contents of a university workspace directly. The temporary password is invalid after initial setup. There is no self-service recovery for a lost permanent owner password.

[Super admin login](screens/super-login.png) · [Dashboard](screens/super-dashboard.png) · [Mobile view](screens/super-phone.png)

## Password-only sign-in for all roles (version 6)

On 25 December 2026 Codex (GPT-6) removed external sign-in, preserved account and author IDs when issuing first passwords, and removed the Super admin ID prefill. No agents were delegated and no reasoning-effort setting was supplied.

- `npm test` passed all 30 cases. Matching external identity headers without a NoticeWise session are rejected. Additional tests cover issuing a first password on an existing membership, credential changes, revoked sessions and role boundaries.
- `npm run build:site` produced the same Worker digest as the deployment build. Migration 0005 adds an optional digest for a private super admin user ID. The default login remains valid until the owner changes it. Earlier versions and their screenshots remain in public Git history.
- `npm run release` and `npm run test:release` passed. `npm run test:browser` passed all eight scenarios, including blank fields through the direct link and tab switching, changing the owner ID, signing in with the new ID and using a university-issued student account.
- Sites confirmed publication. An HTTP client encountered a hosting challenge, so verification used the live browser. The user ID was empty with autocomplete disabled on the Super admin form. The main login had no external sign-in option. Both notice feeds and the administrator list required authentication. A browser or password manager may independently offer a saved credential.

[Super admin sign-in](screens/super-login.png) · [Member login](screens/public-login.png) · [Mobile sign-in](screens/public-phone.png)

## University registration follow-up · 26 December 2026

The previous release failed 16 signup sequences across five same-name pairs and three nested-domain pairs. This release separates registration by AISHE code, reserves more specific domains before first signup and lets the super admin configure or correct email domains. Migration 0006 adds a table for new profiles. Earlier campus IDs, users and notices stay in place. The [directory notes](DIRECTORY.md) and [source links](DOMAIN-SOURCES.md) distinguish suggestions from confirmed email ownership.

Local tests used Node 26.13.1, npm 12.2.3, temporary SQLite databases and fictional identities.

- `npm ci` installed the locked dependencies in a fresh checkout. npm blocked the esbuild postinstall script. Type checking and both builds passed. `npm run dev` and `npm start` served the page and API on loopback.
- `npm test` passed 36 tests. The directory suite mapped all 1,400 entries in both orders, rechecked subdomains and required one distinct internal university ID per code. The account tests covered both old and new profiles, shared-domain logins and corrections.
- `npm run evaluate` passed 15 classification and five date examples. `npm run release` and `npm run test:release` passed with the extracted ZIP.
- After `npm run build:site`, `npm run test:browser` passed nine tests, including mobile campus selection and super admin domain updates. An additional offline reload hid private data until an online membership check succeeded.
- `node scripts/check-registration.mjs` exercised the built Worker against 16 pairs in both orders, covering 10 same-name pairs, three shared hosts and three nested domains. All 128 student and faculty registrations returned HTTP 201. Each sequence produced two distinct campuses. A separate 61-request check covered audience filters, reminders, revisions, deletion and session invalidation.
- The tested Worker and the deployment bundle matched by SHA-256. Sites published version 7. No production accounts or notices were used for mutation tests. These tests cannot determine the actual mailbox policy at every university. Registration still accepts self-declared roles without email verification.

[Mobile campus selection](screens/campus-picker.png) · [Super admin domain settings](screens/domain-settings.png)

## Release limits

The ZIP needs Node.js 22.13+ and uses local SQLite. Its sample role selector emulates the publishing and reading experiences. The ZIP provides no authentication or confidential access control. Timed reminders run while the app is active. The hosted app also supports opt-in Web Push for publication events. Export an ICS file for external alarms. The [hosted PWA](https://noticewise.endlesshazelnut.chatgpt.site/) requires online sign-in and active enrollment to open a workspace.
