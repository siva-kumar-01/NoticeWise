# NoticeWise architecture

Faculty turn a circular into a reviewed notice in the browser. The hosted Worker decides who can publish it and which revisions each reader can see. Two universities can have identical departments and years without sharing a feed.

## From circular to inbox

```mermaid
flowchart TB
    subgraph device["Reader or publisher device"]
        file["PDF, DOCX, text or Markdown"] --> draft["Extract text and suggest fields"]
        draft --> review["Review audience, dates and text"]
        review -->|Explicit publish| app["NoticeWise web app"]
        app --- local["Personal deadlines and reading state"]
        sw["Service worker"] -->|Cached app shell| app
    end
    subgraph service["Hosted application"]
        dispatch["Sites dispatch"] --> worker["NoticeWise Worker"]
        worker -->|Session and campus checks| db[("Shared D1 database")]
        worker -->|Use protected configuration| secrets["Hosted secrets"]
    end
    app <-->|Same-origin requests and responses| dispatch
    worker -.->|Opt-in Web Push| relay["Browser push service"]
    relay -.->|Encrypted alert| sw
    classDef client fill:#e9f5ff,stroke:#2b6697,color:#10395a
    classDef server fill:#e7f6ef,stroke:#277052,color:#184631
    classDef external fill:#fff4dc,stroke:#976624,color:#593a10
    class file,draft,review,app,local,sw client
    class dispatch,worker,db,secrets server
    class relay external
```

The [importer](../src/import.ts) reads untrusted files as text. A [local classifier](../src/intelligence.mjs) and [date parser](../src/analyze.mjs) suggest editable fields without an external AI service. The [editor](../src/editor.tsx) sends the reviewed fields only when the publisher confirms. The source file stays on the device. Published text can include excerpts from it.

The dashed path shows the [opt-in Web Push delivery](../hosted/push.mjs). After a successful publication or revision, including a campus reminder, the Worker checks the audience, active membership and unexpired session for each opted-in subscription. VAPID authenticates the sender. The encrypted payload carries a generic alert. Opening the app still requires a valid session to read the notice. This path covers publication events. The open app evaluates approaching deadlines separately.

## Which data crosses the device boundary?

The [self-test](NOTIFICATIONS.md) uses only the opted-in session's subscription. A test ID links service worker receipt to the originating panel. A delayed send rechecks the session and membership. It never creates a notice.

For email, [migration 0008](../drizzle/0008_email_reminders.sql) adds one preference per enrolled member and read/completion state keyed by membership and notice. The [worker](../hosted/email.mjs) checks campus access and the current publication before accepting progress. A [private sender](../scripts/NoticeWiseMail.gs) pulls a single address and a fixed message instruction per claim. No campus data can be retrieved with an email confirmation link. Removing the preference cascades to progress records. [Setup and limits](NOTIFICATIONS.md#connect-the-dedicated-gmail-account).

| Mode | Notice storage and access |
| --- | --- |
| Hosted workspace | Public sign-in and directory. Launch requires an online session check. The Worker serves authorized notice data from D1 with `private, no-store`. The browser holds that feed in memory. |
| Local demonstration | The [loopback server](../server/http.mjs) uses a separate [SQLite store](../server/store.mjs) seeded with fictional notices. The two-role selector simulates faculty and student views. A saved feed supports offline reading after the initial load. |
| Guided demonstration | `?demo=1` uses fictional examples in memory. Interactions make no backend submissions and reloading resets the demonstration. |

The [service worker](../scripts/worker.js) caches only listed build assets. The [build script](../scripts/cache-assets.mjs) hashes their contents and the worker template to version the cache. Activation removes older NoticeWise caches. API responses and user imports stay out of this cache.

[Device storage](../src/model.ts) keeps hosted reading preferences and personal deadlines under an account-specific key. The read marker tracks the version. Completion and reminder markers track the due timestamp, so extending a deadline can reopen a completed item.

## Hosted access controls

**Registration limitation.** The Worker checks the AISHE code and email domain against the [directory](DIRECTORY.md). Registration immediately creates a student or faculty membership. Neither mailbox ownership nor the selected role is verified. A matching address alone cannot establish affiliation. Registration cannot claim an existing membership or grant administrative access.

All roles use NoticeWise credentials. The [Worker](../hosted/worker.mjs) requires same-origin JSON writes and ignores hosting identity headers. Each protected campus request resolves an unexpired [session](../hosted/accounts.mjs), an active membership and its university. The browser's membership header detects stale tabs. It grants no permissions.

| Signed-in role | Server-enforced scope |
| --- | --- |
| Student | Read campus notices addressed to students whose department and year match the audience. |
| Faculty | Publish to students, revise their own eligible notices and receive messages addressed to faculty. |
| University admin | Use a separate login issued by the super admin. Manage members, notices, published deadlines and shared reminders within one university. |
| Super admin | Manage campus domains and university administrator credentials through separate routes. This session cannot read campus rosters or notices. |

The hosted secret store holds the reserved owner email and one-time setup verifier. D1 stores salted scrypt password hashes and session digests. The browser uses a Secure, HttpOnly, SameSite=Strict cookie or a token held in tab memory when cookies are blocked. Campus sessions last 12 hours and super admin sessions last one hour.

## D1 relationships

The diagram shows selected keys from the [migrations](../drizzle/). Solid lines represent foreign keys. The dotted authorship link is a lookup in application code.

```mermaid
erDiagram
    universities ||--o| campus_profiles : "legacy mapping"
    universities ||--o| campus_registrations : "new mapping"
    universities ||--o{ memberships : "enrols"
    universities |o--o{ notice_versions : "scopes"
    memberships |o..o{ notice_versions : "authored via user_id"
    memberships |o--o| accounts : "links credentials"
    accounts ||--o{ login_sessions : "starts"
    login_sessions ||--o| push_subscriptions : "expires with session"

    universities {
        text id PK
        text name UK
    }
    campus_profiles {
        text code PK
        text university_id FK, UK
        text domain UK
    }
    campus_registrations {
        text code PK
        text university_id FK, UK
        text domain
        integer shared
    }
    memberships {
        text id PK
        text university_id FK
        text user_id UK
        text role
        integer admin
        integer active
    }
    notice_versions {
        text owner_id PK
        text notice_id PK
        integer version PK
        text university_id FK
        text content
    }
    accounts {
        text id PK
        text membership FK, UK
        text login UK
        text code
    }
    login_sessions {
        text digest PK
        text account_id FK
        integer expires
    }
    push_subscriptions {
        text session_digest PK, FK
        text endpoint UK
        text p256dh
        text auth
    }
```

- **Campus identity.** [Directory resolution](../hosted/directory.mjs) reads both mapping tables. New records use AISHE codes so campuses sharing a reviewed domain can retain distinct university IDs. Each campus has at most one administrator, represented by a faculty membership with `admin=1`.
- **Authorship.** [Issuing first credentials](../hosted/membership.mjs) preserves the membership ID and existing `user_id`. Published versions retain that author ID even after account deletion. Legacy rows with no university ID stay out of campus feeds.
- **Revision history.** [Publication](../hosted/notices.mjs) appends a JSON snapshot under the same owner and notice ID. A stale edit returns HTTP 409. The latest audience gates the whole notice, then each history entry is filtered again. An administrator's confirmed deletion removes all versions after checking the current version.
- **Session lifetime.** `push_subscriptions.session_digest` references `login_sessions.digest` with cascading deletion on logout. The sender also checks expiry because expired session rows may await cleanup.
- **Separate administration.** The singleton `super_admin` and `super_sessions` use a credential salt check independent of campus accounts. `auth_limits` tracks expiring login and registration attempt counters.
