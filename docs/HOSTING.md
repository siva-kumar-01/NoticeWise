# Hosting NoticeWise for multiple universities

[Open the hosted PWA](https://noticewise.endlesshazelnut.chatgpt.site/). Anyone can load the sign-in screen. Reading or publishing announcements requires an active membership at that university.

## Register and sign in

1. Open **Register**. Choose Student or Faculty. Enter your first and last names, select a university from the [Indian university directory](DIRECTORY.md) and provide your university email. Students also select a department and year.
2. Choose a unique user ID of 4–32 characters and a separate NoticeWise password of 12–128 characters. Keep your university account password private.
3. Select **Register as student** or **Register as faculty**. Sign in immediately with your ID and password. Former pending applicants can also log in directly if their registration is still available and eligible. Existing managed members continue using **Sign in with ChatGPT**.
4. Use the account menu to sign out. The server checks the assigned campus and role on each visit.

**Temporary limitation** — A matching address is a claim. Anyone can use an unregistered address on the right domain to select either role, read that audience’s notices or publish as faculty. There is no mailbox check or approval step. Avoid confidential records and announcements until verification is enabled. There is no public admin registration.

## Administrator setup

1. Open **Admin → Sign in with ChatGPT** with the existing administrator identity. On an empty installation the site owner registers the first university. The owner’s address stays in the hosted secret store.
2. Open **Admin settings**. If prompted, select the matching directory record, check the university email domain and choose **Connect university**. This one-time link keeps the existing university ID, memberships and notices.
3. Enter an admin user ID, choose a separate password and confirm it. Select **Save admin login**. Sign out. For future visits choose **Admin** and use those credentials. Use the managed sign-in again to change them.
4. To appoint an admin for another university, the site owner uses managed sign-in and opens **Admin settings → Appoint another university’s admin**. Select the university, check its domain and enter the appointed person’s separate managed email. Choose **Register university**. Existing campuses without an admin keep their members. Each appointee completes steps 1–3. The site owner cannot open another university’s roster or notices through this form.

![Campus administration dashboard with sample data](screens/admin-dashboard.png)

## Manage members and posts

- Open **Members** to search students and faculty, edit names, user IDs, email, role and student cohort, disable or enable access, or confirm permanent deletion. Changes revoke password sessions. Deleting an account leaves its published notices under university administration. Access credentials are private.
- Use **Create notice** and choose **Send to**. An admin’s general announcement goes to students and faculty. An admin can also choose all students, all faculty or students by department and year. Faculty general announcements go to all students. Faculty can narrow delivery by department and year and find announcements from admins in **Inbox**.
- Review the audience before publishing. An admin can revise any campus post. Open a post to delete it and its revision history after confirmation. A stale revision must be reopened first.
- Open **Reminders → Create reminder** for a shared deadline. Choose a recipient group and reminder time. Admins can edit and delete shared reminders and manage deadlines on notices. Students’ private deadlines and preferences stay on their devices. The bell and in-app reminders update while NoticeWise is open. Imported calendar events are separate copies.

![University membership management with test data](screens/enrollment.png)

## How access is enforced

The Worker runs exclusively behind ChatGPT Sites dispatch. Existing accounts and administrators use the managed identity headers. New student and faculty accounts authenticate through NoticeWise with a unique password. The server stores a salted scrypt password digest and digests of opaque session tokens. It rate-limits requests by login ID and, where available, client IP. Same-origin JSON is required for writes.

Sessions expire after 12 hours. The browser uses a Secure, HttpOnly, SameSite=Strict cookie. When the cookie probe fails, the active tab holds its token in memory and a reload requires login. Passwords and tokens are excluded from web storage and service-worker caches. The application has no automatic password recovery. Use a separate browser profile on shared devices.

The local Node server is a loopback-only unauthenticated demonstration. The Worker resolves an active membership on each request. A stale page cannot send actions for a different membership. After registration the browser cannot switch roles or universities. Anonymous requests to protected endpoints receive HTTP 401. Unassigned accounts can read their own session status. Unauthorized roles and stale memberships receive HTTP 403.

| Assignment | Permitted access |
| --- | --- |
| Student | Read matching notices via `/api/student/notices`, manage personal deadlines on this device |
| Faculty | Publish to students, revise their own posts and read admin messages sent to faculty via `/api/faculty/notices` |
| University admin | Manage campus members via `/api/faculty/members`, manage all campus notices and shared reminders and use `/api/admin/settings` |
| Site owner | Admin of the first university plus appointments via `/api/universities` using managed sign-in |

## Data boundaries

- One D1 database holds universities, memberships and notice versions. Each new membership and notice version has a university ID. Queries use the server-resolved university. An email and a bound Site user ID can each belong to just one membership. The database enforces a single role. This design provides logical separation inside a shared database. Hosting operators with direct database access are outside the app's role checks.
- A first registration can create a campus based on its directory code and domain. The site owner can appoint its administrator later. Pre-migration notices without a university ID remain visible only to their original owner in the faculty view. A subsequent revision can publish to that faculty member's university. Students cannot read the unassigned historical version.
- Both the latest notice and each returned revision must match the recipient’s assigned audience. Retargeting a notice away from a cohort removes the entire notice from its feed. Only admins can revise another publisher’s notice. The server assigns the publisher, validates same-origin JSON, and rejects conflicting versions.
- Responses use private, no-store headers. The service worker caches built assets only. Hosted launches require an online check. The app rechecks access when the tab regains focus and removes the feed on session expiry. Account-scoped preferences, personal deadlines and completion marks remain on the device until cleared. Use separate browser profiles on shared computers.

## Build and verify

Use Node.js 22.13 or newer. Run `npm ci`, `npm test`, `npm run build`, `npm run build:site` and `npm run test:browser`. The hosted test loads the generated Worker using a loopback HTTP harness, fictional identities and a SQLite adapter for D1. Without a Sites manifest the Worker build writes to `.tmp/site-build` so the local release stays available.

## Deploy a separate instance

1. Register a Site and configure the managed owner email secret. Use a separate Sites checkout.
2. Keep the generated `.openai/hosting.json` with its own project ID, `"d1": "DB"` and `"r2": null` in that checkout. Omit the static directory. Keep deployment metadata and personal details out of the public repository.
3. Set the Sites build script to `npm run build:site`. The builder produces `dist/server/index.js` and copies the deployment manifest and migrations. Preserve existing migrations and append schema changes in `drizzle/`.
4. Publish through the Sites workflow. Check that all migrations applied and that campus profiles, accounts and sessions are available, then enable public access if desired. Verify that an anonymous request gets the login page and HTTP 401 for session, roster and feed requests. Pushing the public GitHub branch does not deploy the Site.
