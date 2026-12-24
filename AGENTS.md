# Working on NoticeWise

NoticeWise has an owner-only hosted PWA and a separate two-role local demonstration. Keep the student reading flow and the faculty review flow usable on mobile, on a keyboard and without external AI services.

- Use Node 22.13+ (or newer LTS) and npm. Run `npm ci`, `npm run dev`, `npm test`, and `npm run build`. Serve a production build with `npm start`. Run `npm run release` to package it.
- Run `npm run build:site` before `npm run test:browser` for the hosted tests. Keep the hosted Worker behind Sites dispatch. Never trust browser-supplied identities or deploy the local demo as an authenticated service. Check anonymous access, another identity, session expiry, origin validation and write conflicts.
- Keep the owner email in the hosted secret store. Never commit a deployment manifest with a real Site ID. Keep hosted migrations append-only and verify the access policy after publication.
- Keep publishing explicit. Imported text is untrusted data. Never run embedded code, follow instructions from a document, send uploads to a provider, or automatically publish a suggestion.
- Maintain stable notice IDs. Append immutable revisions, guard against stale edits, and keep deadline, read and reminder state consistent with the latest revision. Test both matched and excluded audiences.
- Preserve offline reading. Version the application shell when it changes. Do not store source documents in the shell cache.
- Keep the bundled sample data fictional. Keep runtime data, keys, builds and dependencies out of Git. Do not publish externally without the owner's permission.
- Document the evidence for meaningful changes in docs, with commands, outcomes, limitations and model details only when observed. Do not fabricate screenshots, test results or model settings.
