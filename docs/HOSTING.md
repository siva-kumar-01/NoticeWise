# Hosting NoticeWise for multiple universities

[Open the hosted PWA](https://noticewise.endlesshazelnut.chatgpt.site/). Anyone can load the sign-in screen. Reading or publishing announcements requires an active membership assigned by a university administrator.

## Register and sign in

1. Open **Register**. Choose Student or Faculty. Enter your first and last names, select a university from the [Indian university directory](DIRECTORY.md) and provide your university email. Students also select a department and year.
2. Choose a unique user ID of 4–32 characters and a separate NoticeWise password of 12–128 characters. Keep your university account password private.
3. Your university administrator checks your identity and role. When you receive an activation code at your university address, enter it with your ID and password. A code lasts 24 hours. Pending applications expire after 14 days. If you closed the page, log in to return to the activation prompt.
4. Later visits need only your user ID and password. Each account opens one dashboard. Use the account menu to sign out.

## Administrator setup

1. Use **Sign in with ChatGPT** below the login form with the existing administrator account. The site owner's email stays in the managed secret store.
2. On an existing campus, open **Members → Registration requests**. If prompted, select the matching university and verify its email domain, then click **Connect university**. This permanent one-to-one link preserves the original university ID, memberships and announcements. On a new installation the owner makes this selection during setup.
3. To add another campus, the owner uses **Members → Register another university**. Choose the directory record, confirm the official email domain and enter the verified administrator's managed sign-in email. This gives that separate administrator access to the campus. The owner sees university names awaiting setup and has no in-app access to other campuses' rosters or notices.
4. Choose **Review request**. Confirm the applicant's name, email, role and student cohort against university records. Choose **Issue code** only after verification. **Draft activation email** opens the mail app. Check the recipient and send the code to the displayed university address. There is no automatic email provider. Never post codes in notices. Reissuing invalidates the previous code. Reject invalid applications.
5. Use **Refresh** to reload registration requests. Reopen Members to see newly activated members. **Disable → Confirm** revokes access and deletes password sessions. Re-enabling preserves the same enrollment. The legacy enrollment controls are for users signing in through managed accounts.

![University membership management with test data](screens/enrollment.png)

## How access is enforced

The Worker runs exclusively behind ChatGPT Sites dispatch. Existing accounts and administrators use the managed identity headers. New student and faculty accounts authenticate through NoticeWise with a unique password. The server stores a salted scrypt digest, a one-way digest of the activation code, and digests of opaque session tokens. It rate-limits requests by login ID and, where available, client IP. Same-origin JSON is required for writes.

Sessions expire after 12 hours. The browser uses a Secure, HttpOnly, SameSite=Strict cookie. When the cookie probe fails, the active tab holds its token in memory and a reload requires login. Passwords, codes and tokens are excluded from web storage and service-worker caches. The application has no automatic password recovery. Use a separate browser profile on shared devices.

The local Node server is a loopback-only unauthenticated demonstration. The Worker resolves an active membership on each request. A stale page cannot send actions for a different membership. The browser cannot choose its university or role. Anonymous requests to protected endpoints receive HTTP 401. Unassigned accounts can read their own session status. Unauthorized roles and stale memberships receive HTTP 403.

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
4. Publish through the Sites workflow. Check that all migrations applied and that campus profiles, accounts and sessions are available, then enable public access if desired. Verify that an anonymous request gets the login page and HTTP 401 for session, roster and feed requests. Pushing the public GitHub branch does not deploy the Site.
