# Owner-only hosting

The hosted and local apps share the React client and notice validation. The local Node server binds to loopback and has no authentication. Use the hosted build for the private deployment.

## Trust boundary

The production Worker depends on ChatGPT Sites dispatch to authenticate requests and supply trusted identity headers. Never expose it directly on a public Worker URL or behind a proxy that forwards identity headers from clients. Keep the Site audience owner-only. The Worker also requires a matching owner email in the secret store. The site-specific user ID partitions records. Student preview changes the owner's view only.

- Missing identity returns 401. A mismatched email or missing owner configuration returns 403. Identity-dependent responses use private, no-store cache headers.
- Writes require matching origin and JSON. The server validates fields and sizes, assigns the publisher, preserves immutable revisions and rejects concurrent writes to the same version.
- An online check gates each fresh launch. The browser rechecks access on return to a tab and drops the current view on an expired session. The service worker only caches built assets. Account-scoped preferences, personal deadlines and completion marks remain on the device until cleared.
- The hosted D1 database starts empty. Local demo records are never migrated.

## Build and verify

With Node.js 22.13 or newer, run `npm ci`, `npm test`, `npm run build`, `npm run build:site` and `npm run test:browser`. The hosted test uses a loopback-only HTTP harness, fictional identity and a SQLite adapter. It loads the real generated Worker. Without a Sites manifest the build writes to `.tmp/site-build` so the local release stays available.

## Deploy a separate instance

1. Register a private Site with a new project ID and an owner-only access policy. Use a separate Sites checkout. Configure its managed secret `NOTICEWISE_OWNER_EMAIL` with that owner's sign-in email.
2. In the private checkout, add the Sites-generated `.openai/hosting.json` with the project ID, `"d1": "DB"` and `"r2": null`. Omit the static directory. Keep deployment-specific metadata out of this public repository.
3. Set the private checkout's build script to `npm run build:site`. The supplied builder produces `dist/server/index.js` and copies the deployment manifest and migrations. Preserve existing migrations and append schema changes in `drizzle/`.
4. Use the Sites source and private publication workflow to package and deploy. Confirm the URL, the owner-only access policy and the `notice_versions` table. Test with the owner account. A GitHub push alone does not update the private deployment.
