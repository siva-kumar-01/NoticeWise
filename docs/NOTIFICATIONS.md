# Testing NoticeWise notifications

[Live app](https://noticewise.endlesshazelnut.chatgpt.site/) · [Test run](screens/push-run.json) · [Sender setup](#connect-the-dedicated-gmail-account)

## Verify one device without publishing a notice

1. Sign in as a student or faculty member in the hosted app. The fictional demo has no push subscribers.
2. Open **Notifications** using the bell and choose **Enable background alerts**. Allow browser notifications. On an iPhone use the [installed Home Screen app](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).
3. Select **Send Test Notification**. A relay acceptance means the request reached the push service. The message “Test received by this browser” requires a matching test ID from the service worker after it requests notification display. Check your notification center separately.
4. Dismiss the first notification. Check **Wait 10 seconds so I can close the app**, send another test and close all NoticeWise tabs when the panel says it is scheduled. Keep the browser online and stay signed in.
5. Open the notification. Use **Turn off background alerts** to revoke this device's subscription.

The server selects one endpoint by the current session digest and membership. The API accepts no address, audience, custom message or notice. Tests use a separate notification tag and expire after at most a minute. Delayed sends recheck access and the subscription after the wait. There is a limit of five tests per membership per ten minutes. The delayed path uses a short Worker background task and has no durable retry queue.

## Observed desktop delivery

The real relay check ran against a locally served, production-built Worker, a temporary Chrome profile and a fictional student in an isolated database. It used a fresh Web Push key pair and browser-issued subscription. No university records or production accounts were involved.

| Observation | UTC on 28 December 2026 |
| --- | --- |
| Immediate test received in Chrome | 00:33:52.912 |
| Last application tab closed | 00:33:53.623 |
| Browser notification timestamp | 00:34:04.022 |
| Application reopened | 00:34:13.626 |

The test cleared the first notification, then found exactly one new test notification with a timestamp between closing and reopening. Desktop Chrome stayed running. The narrow screenshot uses a 390 px viewport on the same desktop. Physical phone delivery, the lock screen and the production push relay remain separate checks.

[Desktop receipt](screens/push-received.png) · [Delayed test at 390 px](screens/push-scheduled.png) · [Reproduce it](../scripts/test-device-push.mjs)

Run `npm run build:site` then `node scripts/test-device-push.mjs` with desktop Chrome installed and push network access. This optional test contacts the browser relay. Regular CI uses controlled substitutes for the external network and permission prompts.

## University email reminders

Student and faculty registration and login do not require email verification. A separate, voluntary opt-in protects people whose address someone else used during testing. No email address can be supplied in a reminder request. The server uses the signed-in member's university address. If the sender stops checking in for over 45 minutes, the app pauses new opt-ins until the next successful poll. Members can still turn reminders off.

- **Notifications → Enable email reminders** queues a single-use opt-in link valid for 24 hours. Confirmation is a deliberate button click and has no login effect.
- Day 1 is the next calendar day in India after publication or revision. At or after 09:00 IST on days **1, 3, 5, 7 and 10**, a member with at least one eligible item can receive one combined reminder. Any unread current revision qualifies. A read notice with a deadline still qualifies until its current due date is marked complete.
- Audience and membership are reevaluated. Changes to department, year or recipients affect eligibility. Faculty receive reminders only for incoming notices. Revised deadlines reopen completed tasks. Correcting other text can make a revision unread while preserving completion.
- Only current university notice IDs, read versions and completion due times sync for the reminder service after opt-in is requested. Personal tasks and imported files stay on the device. The sender receives one address, a fixed message type and a single-purpose link key at a time. It receives no student names, departments, notice text or deadline details.
- Use **Turn off email reminders** or the stop link in a reminder to remove the preference and synced progress. Disabled and deleted accounts lose enrollment. A change in role or email requires a fresh opt-in.

### Connect the dedicated Gmail account

1. Sign in to the dedicated Gmail account. Keep the password in the account owner's password manager. Use two-step verification and configure recovery there. Do not use a personal inbox for the scheduled sender.
2. Create a [private standalone Apps Script](https://script.google.com/home/projects/create). Copy [NoticeWiseMail.gs](../scripts/NoticeWiseMail.gs) into the editor. Keep the project private and do not deploy it as a public web app.
3. Run `prepareNoticeWise`. It generates a random credential in Script Properties. The execution log displays only its SHA-256 fingerprint. Configure the fingerprint in the NoticeWise hosted secret store as `NOTICEWISE_MAIL_TOKEN_SHA256` and deploy the same build with that setting. Never copy the underlying script credential or Gmail password into the repository.
4. Apply [migration 0009](../drizzle/0009_sender.sql) with the updated Worker. Run `testNoticeWise` in the private project and review Google's authorization dialog. The authenticated check returns the five reminder days. It cannot take jobs from the queue. The test sends a single message to the account running the script. Check its inbox for **NoticeWise reminder delivery test**.
5. Run `startNoticeWise` to check the API, install the ten-minute trigger and perform the first poll. Repeating this step keeps the existing trigger. The script uses [MailApp](https://developers.google.com/apps-script/reference/mail/mail-app) for outbound messages. It does not request inbox access. Check **Executions** for time-driven runs. Stop the trigger and remove the hosted fingerprint to disconnect it.
6. With a university mailbox you control, request a link, confirm it, check that the setting is on and test opt-out. Use a private test campus to observe a scheduled reminder. Avoid broadcasts to real classes.

**Limits.** [Google's published consumer quota](https://developers.google.com/apps-script/guides/services/quotas) is 100 recipients per day and may change. Confirmations use this quota too. The private trigger processes at most 25 calls per run and checks quota before requesting work. Each reminder is claimed before dispatch to avoid duplicate deliveries. A failure after a claim can skip that day's email. Script authorization, quota, provider delivery and clock triggers need a real account to verify. This configuration is suitable for a small pilot.

[Consent and timing tests](../tests/email.test.mjs) use a simulated sender and fictional addresses. No messages were sent to university inboxes during these checks.
