# Hosting NoticeWise for multiple universities

[Open the hosted PWA](https://noticewise.endlesshazelnut.chatgpt.site/). Anyone can load the sign-in screen. Reading or publishing announcements requires an active membership at that university.

## Register and sign in

1. Open **Register**. Choose Student or Faculty. Enter your first and last names, select a university from the [Indian university directory](DIRECTORY.md) and provide your university email. Students also select a department and year.
2. Choose a unique user ID of 4–32 characters and a separate NoticeWise password of 12–128 characters. Keep your university account password private.
3. Select **Register as student** or **Register as faculty**. Sign in immediately with your ID and password. Former pending applicants can also log in directly if their registration is still available and eligible. Students and faculty who previously used only an external sign-in need a university administrator to issue their first NoticeWise credentials. Registering again cannot claim an existing member’s email.
4. Use the account menu to sign out. The server checks the assigned campus and role on each visit.

**Temporary limitation** — A matching address is a claim. Anyone can use an unregistered address on the right domain to select either role, read that audience’s notices or publish as faculty. There is no mailbox check or approval step. Avoid confidential records and announcements until verification is enabled. There is no public admin registration.

## Administrator setup

Everyone signs in with a NoticeWise user ID and password. External identity headers cannot open a workspace.

1. The platform owner opens [Super admin](https://noticewise.endlesshazelnut.chatgpt.site/#super-admin) and enters the user ID and one-time password provided privately for this deployment. The page leaves both fields blank. Choose and confirm a permanent password of 12–128 characters. Save it in a password manager. The initial password stops working when setup finishes.
2. Find the university in the list. Choose **Set up admin** for an existing record. If it predates the directory, choose the matching university and confirm its email domain. This links the existing campus to its AISHE code. To add an entirely new campus choose **Create admin**, select the university and confirm its domain.
   For domain setup alone, choose **Set email domain** for a new university or **Edit email domain** in an existing row. Confirm the state, code and official email domain against [the directory](DIRECTORY.md). This preserves all accounts and notices.
3. Set a unique admin user ID and password. Share them privately with the appointed administrator. Never include a password in a notice. The university administrator chooses **Admin** and logs in with those credentials. A campus admin can manage that university only.
4. **Edit admin** allows user ID changes and password resets. Leave both password fields empty when changing only the ID. **Disable** temporarily blocks access. **Enable** restores access. The trash icon and confirmation permanently remove the admin login while preserving the university, members and published notices. Each change ends existing sessions. Passwords cannot be retrieved.
5. Use **Change my login** on the super admin dashboard to replace the initial user ID, password or both. The old ID appeared in earlier versions and their public history. Choose a private ID and use a strong, unique password. Enter the current password and leave any field you want to keep blank. A change invalidates existing owner sessions. Store your new login safely. There is no automatic recovery.

![Super admin dashboard with fictional accounts](screens/super-dashboard.png)

![Campus administration dashboard with sample data](screens/admin-dashboard.png)

## Manage members and posts

- Use **Members → Set up login** to give a previously enrolled member their first user ID and password. This preserves their campus membership and notice authorship. For a new account choose **Create member login**. Enter the name, university email, credentials, role and student cohort when applicable. Share credentials privately.

- Open **Members** to search students and faculty, edit names, user IDs, email, role and student cohort, disable or enable access, or confirm permanent deletion. Changes revoke password sessions. Deleting an account leaves its published notices under university administration. Access credentials are private.
- Use **Create notice** and choose **Send to**. An admin’s general announcement goes to students and faculty. An admin can also choose all students, all faculty or students by department and year. Faculty general announcements go to all students. Faculty can narrow delivery by department and year and find announcements from admins in **Inbox**.
- Review the audience before publishing. An admin can revise any campus post. Open a post to delete it and its revision history after confirmation. A stale revision must be reopened first.
- Open **Reminders → Create reminder** for a shared deadline. Choose a recipient group and reminder time. Admins can edit and delete shared reminders and manage deadlines on notices. Students’ private deadlines and preferences stay on their devices. The bell and in-app reminders update while NoticeWise is open. Imported calendar events are separate copies.

![University membership management with test data](screens/enrollment.png)

## How access is enforced

The Worker runs exclusively behind ChatGPT Sites dispatch. For all roles, the Worker requires a valid NoticeWise password session. It ignores hosting identity headers. The owner email secret reserves that address and cannot confer admin privileges. The server stores a salted scrypt password digest and digests of opaque session tokens. It rate-limits requests by login ID and, where available, client IP. Same-origin JSON is required for writes.

University password sessions expire after 12 hours and super admin sessions after one hour. The browser uses a Secure, HttpOnly, SameSite=Strict cookie. When the cookie probe fails, the active tab holds its token in memory and a reload requires login. Passwords and tokens are excluded from web storage and service-worker caches. The application has no automatic password recovery. Use a separate browser profile on shared devices.

The local Node server is a loopback-only unauthenticated demonstration. The Worker resolves an active university membership or separate super admin session on each protected request. A stale page cannot send actions for a different membership. After registration the browser cannot switch roles or universities. Anonymous requests to protected endpoints receive HTTP 401. Unauthorized roles and stale memberships receive HTTP 403.

| Assignment | Permitted access |
| --- | --- |
| Student | Read matching notices via `/api/student/notices`, manage personal deadlines on this device |
| Faculty | Publish to students, revise their own posts and read admin messages sent to faculty via `/api/faculty/notices` |
| University admin | Manage campus members via `/api/faculty/members`, manage all campus notices and shared reminders and use `/api/admin/settings` |
| Super admin | Manage university logins via `/api/super/admins` and change the owner password via `/api/super/password`. This session cannot read campus rosters or notices directly. |

## Data boundaries

- One D1 database holds universities, memberships and notice versions. Each new membership and notice version has a university ID. Queries use the server-resolved university. An email and a bound Site user ID can each belong to just one membership. The database enforces a single role. This design provides logical separation inside a shared database. Hosting operators with direct database access are outside the app's role checks.
- A first registration can create a campus based on its directory code and domain. The super admin can appoint a university administrator later. Versions without a university ID are excluded from campus feeds.
- Both the latest notice and each returned revision must match the recipient’s assigned audience. Retargeting a notice away from a cohort removes the entire notice from its feed. Only admins can revise another publisher’s notice. The server assigns the publisher, validates same-origin JSON, and rejects conflicting versions.
- Responses use private, no-store headers. The service worker caches built assets only. Hosted launches require an online check. The app rechecks access when the tab regains focus and removes the feed on session expiry. Account-scoped preferences, personal deadlines and completion marks remain on the device until cleared. Use separate browser profiles on shared computers.

## Background alerts

Students and faculty can open **Notifications → Enable background alerts** on a supported browser and allow notifications. Reopen the panel to turn alerts off. A new session requires a fresh opt-in. The [service worker](../scripts/worker.js) shows generic text for publications and revisions, including published reminders. The user opens NoticeWise to read the content. Scheduled deadline warnings run in the active app. Export a calendar alarm when you need an independent timer.

For a separate deployment, generate a unique P-256 VAPID key pair in a trusted environment. Put its private EC JWK as a single JSON string in the hosted secret `NOTICEWISE_VAPID_JWK`. Retain it across deploys. Never put it in source, logs or a client environment file. The Worker returns the uncompressed public point to signed-in subscribers. Omitting the secret disables push without blocking publication. Apply [migration 0007](../drizzle/0007_push.sql) before enabling subscriptions.

The [sender](../hosted/push.mjs) accepts HTTPS endpoints for supported browser relays, rejects redirects, encrypts the event type and limits the time to live to five minutes or the remaining session. Each endpoint has one session binding. Sign-out, administrative revocation and invalid endpoints remove bindings. Expiry prevents future sends. Already queued alerts can arrive late. Only the session and membership checks grant access to content. Treat stored endpoints as private. Delivery is best effort with no durable retry queue. For large campuses, measure Worker subrequest limits and add a queue before scaling fan-out.

## Build and verify

Use Node.js 22.13 or newer. Run `npm ci`, `npm test`, `npm run build`, `npm run build:site` and `npm run test:browser`. The hosted test loads the generated Worker using a loopback HTTP harness, fictional identities and a SQLite adapter for D1. Without a Sites manifest the Worker build writes to `.tmp/site-build` so the local release stays available.

## Deploy a separate instance

1. Register a Site and configure the reserved owner email secret. Use a separate Sites checkout. Generate a random single-use bootstrap password with at least 24 random bytes encoded as base64url. Save its SHA-256 digest (lowercase hexadecimal over the password text) as the hosted secret `NOTICEWISE_SUPER_ADMIN_BOOTSTRAP`. Provide the password privately to the owner. Never commit either value. Once the singleton account exists, changing this secret cannot replace its password.
2. Keep the generated `.openai/hosting.json` with its own project ID, `"d1": "DB"` and `"r2": null` in that checkout. Omit the static directory. Keep deployment metadata and personal details out of the public repository.
3. Set the Sites build script to `npm run build:site`. The builder produces `dist/server/index.js` and copies the deployment manifest and migrations. Preserve existing migrations and append schema changes in `drizzle/`.
4. Publish through the Sites workflow. Check that all migrations applied and that campus profiles, accounts and sessions are available, then enable public access if desired. Verify that an anonymous request gets the login page and HTTP 401 for session, super admin, roster and feed requests. Pushing the public GitHub branch does not deploy the Site.

See [notification operations](NOTIFICATIONS.md) for the per-device test, private Gmail sender, opt-in rules, scheduled checks and quota limits. Apply migrations 0008 and 0009 with the Worker. The mail sender stays disabled without its fingerprint. New opt-ins require a successful poll within the last 45 minutes.
