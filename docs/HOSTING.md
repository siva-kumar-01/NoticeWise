# Hosting NoticeWise for multiple universities

[Open the hosted PWA](https://noticewise.endlesshazelnut.chatgpt.site/). Anyone can load the sign-in screen. Reading or publishing announcements requires an active membership assigned by a university administrator.

## Register and enroll

1. The site owner signs in with the account configured in the managed `NOTICEWISE_OWNER_EMAIL` secret. Enter the first university's name and choose **Register university**. The owner becomes that university's faculty administrator.
2. Open **Members**. Enter the member's ChatGPT account email and choose one role. For a student, select the department and year. Verify the address and affiliation before clicking **Add member**. NoticeWise sends no email.
3. Share the public URL with the member. On first sign-in the server binds the enrollment to the verified Site identity. An already signed-in user can choose **Check access**. An account without enrollment sees instructions and cannot open a feed.
4. Use **Members → Disable → Confirm** to revoke a member's access. Requests from disabled accounts are denied. The administrator can re-enable the same assignment. A disabled enrollment still reserves its email.
5. To add another campus, the site owner selects **Members → Register another university** and enters its name and a separate faculty administrator's email. That administrator manages the new roster. Registering a campus gives the owner no access to that campus's roster or notices through the app.

![University membership management using fictional accounts](screens/enrollment.png)

## How access is enforced

The hosted Worker relies on managed ChatGPT Sites dispatch to supply the authenticated user ID and email. Serve it only behind that dispatch. Never forward client identity headers through a generic proxy. The local Node server is an unauthenticated demonstration for loopback use only.

The Worker resolves an active membership on each request. A stale page cannot send actions for a different membership. The browser cannot choose its university or role. Anonymous requests to protected endpoints receive HTTP 401. Unassigned accounts can read their own session status. Unauthorized roles and stale memberships receive HTTP 403.

| Assignment | Permitted access |
| --- | --- |
| Student | Read matching notices via `/api/student/notices`, manage personal deadlines on this device |
| Faculty | Read, publish and revise their own announcements via `/api/faculty/notices` |
| Faculty administrator | Faculty access plus enrollment and activation for their own university via `/api/faculty/members` |
| Site owner | Faculty administrator of the first university plus registration via `/api/universities` |

## Data boundaries

- One D1 database holds universities, memberships and notice versions. Each new membership and notice version has a university ID. Queries use the server-resolved university. An email and a bound Site user ID can each belong to just one membership. The database enforces a single role. This design provides logical separation inside a shared database. Hosting operators with direct database access are outside the app's role checks.
- Campus creation and its initial administrator are inserted together. Pre-migration notices without a university ID remain visible only to their original owner in the faculty view. A subsequent revision can publish to that faculty member's university. Students cannot read the unassigned historical version.
- Both the latest notice and each returned revision must match the student's assigned audience. Retargeting a notice away from a cohort removes the entire notice from its feed. A faculty member must own the notice to revise it. The server assigns the publisher, validates same-origin JSON, and rejects conflicting versions.
- Responses use private, no-store headers. The service worker caches built assets only. Hosted launches require an online check. The app rechecks access when the tab regains focus and removes the feed on session expiry. Account-scoped preferences, personal deadlines and completion marks remain on the device until cleared. Use separate browser profiles on shared computers.

## Build and verify

Use Node.js 22.13 or newer. Run `npm ci`, `npm test`, `npm run build`, `npm run build:site` and `npm run test:browser`. The hosted test loads the generated Worker using a loopback HTTP harness, fictional identities and a SQLite adapter for D1. Without a Sites manifest the Worker build writes to `.tmp/site-build` so the local release stays available.

## Deploy a separate instance

1. Register a Site and configure the managed owner email secret. Use a separate Sites checkout.
2. Keep the generated `.openai/hosting.json` with its own project ID, `"d1": "DB"` and `"r2": null` in that checkout. Omit the static directory. Keep deployment metadata and personal details out of the public repository.
3. Set the Sites build script to `npm run build:site`. The builder produces `dist/server/index.js` and copies the deployment manifest and migrations. Preserve existing migrations and append schema changes in `drizzle/`.
4. Publish through the Sites workflow. Check the three application tables, then enable public access if desired. Verify that an anonymous request gets the login page and HTTP 401 for session, roster and feed requests. Pushing the public GitHub branch does not deploy the Site.
