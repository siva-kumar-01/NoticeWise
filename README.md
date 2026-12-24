# NoticeWise

**The right notice. The right student. At the right time.**

NoticeWise is an installable academic notice board. Faculty can import a circular and check a suggested draft before publication. Students see notices for their department and year, compare revisions, add their own deadlines, and set reminders. The local release includes fictional sample data and requires no cloud credentials.

## Private hosted app

The hosted PWA uses managed ChatGPT sign-in on an owner-only Site. The owner starts in faculty view with an empty database. Choose **Create notice** to publish, then **Student preview** to check the audience. Use the account menu to sign out. A fresh launch requires a connection to verify the session. Public source access grants no access to the private workspace.

The server validates the owner on every request, scopes notice history to the site-specific user ID and assigns the publisher from the verified identity. The browser keeps preferences and personal deadlines on the device. Shared announcements are stored in D1. The service worker excludes API responses from its asset cache. See [hosting and tests](docs/HOSTING.md).

![Student dashboard](docs/screens/dashboard.png)

## Run the packaged release

Extract `NoticeWise-1.0.0.zip` to a writable folder. With Node.js 22.13 or newer on PATH, run **Start NoticeWise.cmd** on Windows or run `node server/start.mjs` from the extracted folder on any supported platform. Open [NoticeWise locally](http://127.0.0.1:4173). Keep the terminal running while publishing. The packaged app includes its built UI and uses Node’s built-in SQLite support.

## Try a revision in two minutes

1. From the student dashboard, open **DBMS Lab Assignment 4**. Review the previous date, change the reminder and mark the assignment complete.
2. Select **Switch to faculty**. Open the same item, choose **Revise notice**, change the deadline and review the change. Publish it.
3. Switch back to the student view. The assignment is unread again and appears once with the new due date. Open **Revisions** to compare versions.
4. In **Settings**, change the department from Computer Science to Electronics. The DBMS notice leaves the feed and the circuit lab notice appears. Use the sample profile to switch back.
5. In faculty view, try **Create notice → Try sample → Generate draft**. Confirm the fields, audience and date. A similar title can be linked to an existing version before publishing.
6. In student view, try **Deadlines → Add deadline** with a short message such as “Submit my portfolio by tomorrow at 3 PM.” This item stays in the browser. Use **Ask NoticeWise** to look up “What’s due this week?” or “What changed?”

## Install and offline behavior

Use the install option offered by a compatible browser on the production URL, or use Add to Home Screen on supported mobile browsers. Wait for the first online load before testing offline. The service worker caches local assets, fonts, document parsers and the example timetable. The last notice snapshot and personal state are stored in browser storage. Faculty publication requires the server. The client checks for updates every 20 seconds and on reconnection or return to the tab.

The bell shows unread notices and upcoming reminders. System alerts require permission and an active app. **Add to calendar** downloads an ICS file with a display alarm for an external calendar. Re-import it if the due date changes. Calendar clients decide how to handle updates and alarms.

## Develop and verify

Use Node.js 22.13+ and npm. From a source checkout run

```sh
npm ci
npm run dev
```

Development serves the React app on [port 5173](http://127.0.0.1:5173) and proxies the API on 5174. For a production build run

```sh
npm test
npm run evaluate
npm run release
npm run build:site
npm run test:release
npm start
```

With the server stopped or in another terminal, run `npx playwright install chromium` when Chromium is unavailable, then `npm run test:browser`. The test server uses its own database and port 4185. On Windows the tests will use a standard installed Chrome if present. Set `NOTICEWISE_BROWSER` to select another installed Playwright browser channel. The workflow in `.github/workflows/check.yml` runs the checks and packages an artifact on a configured GitHub repository.

## How it works

| Area | Implementation |
| --- | --- |
| Web client | React and TypeScript, Vite, self-hosted fonts, Lucide icons, a manifest and content-versioned service worker |
| Local drafting | PDF.js, DOCX XML extraction using fflate, plain text and Markdown. English category classifier, sentence scoring, department and year patterns, and chrono-node date ranking run in the browser |
| Reading | Audience filtering, full-text filtering, saved and read state, and a local question search using current notices and revision differences |
| Publishing | Node HTTP and SQLite. Validated writes append a version to a stable notice ID. Stale edits return HTTP 409 |
| Persistence | Shared demo notices in `data/notices.sqlite`. Personal deadlines, reminders, settings, saved and read status in local storage. Set `NOTICEWISE_DATA` to use another data directory, or `PORT` to change the production port |

## Scope and limits

The downloadable local release is a loopback-only demonstration. The role switch and student filters are for evaluation. The demo API returns the full fictional notice set. Anyone who can access the demo can change roles. Keep real student records out of it. The hosted app is restricted to one owner. A campus rollout would require a roster with separate faculty and student permissions, server-side audience enforcement, controlled data retention and background delivery.

Imported files stay in the browser. Reviewed text in a faculty announcement becomes part of the shared notice history when published. Imports accept up to 5 MB, 25 PDF pages and 16,000 characters of notice text. Scanned pages need text supplied separately. Review the suggested audience, date and summary, especially for numeric dates, tables and documents with several actions. Each notice tracks one deadline. Personal deadlines are specific to this browser and can be lost if its data is cleared.

See [Codex evidence](docs/EVIDENCE.md), [artwork and prompts](docs/ARTWORK.md), and [contributor guidance](AGENTS.md).
