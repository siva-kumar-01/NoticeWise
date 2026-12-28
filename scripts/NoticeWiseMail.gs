// Install as a private standalone Google Apps Script in the dedicated Gmail account.
// Run prepareNoticeWise once. Only the fingerprint goes in the hosted secret store.
const noticeWiseSite = 'https://noticewise.endlesshazelnut.chatgpt.site/'

function prepareNoticeWise() {
  const store = PropertiesService.getScriptProperties()
  const token = store.getProperty('mailToken') || Utilities.getUuid() + Utilities.getUuid()
  store.setProperty('mailToken', token)
  const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)
    .map(b => (b & 255).toString(16).padStart(2, '0')).join('')
  console.log('Sender fingerprint: ' + hash)
}

function startNoticeWise() {
  // Check connectivity and quota before installing a recurring trigger.
  sendNoticeWiseMail()
  const triggers = ScriptApp.getProjectTriggers()
  if (!triggers.some(t => t.getHandlerFunction() === 'sendNoticeWiseMail'))
    ScriptApp.newTrigger('sendNoticeWiseMail').timeBased().everyMinutes(10).create()
}

function sendNoticeWiseMail() {
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(1000)) return
  try {
    const token = PropertiesService.getScriptProperties().getProperty('mailToken')
    if (!token) throw Error('Run prepareNoticeWise first.')
    for (let i = 0; i < 25 && MailApp.getRemainingDailyQuota() > 0; i++) {
      const response = UrlFetchApp.fetch(noticeWiseSite + 'api/reminders/run', {
        method: 'post', followRedirects: false, muteHttpExceptions: true,
        headers: { 'X-NoticeWise-Mail': token }
      })
      if (response.getResponseCode() !== 200)
        throw Error('NoticeWise sender unavailable. Check the fingerprint and Site settings.')
      const job = JSON.parse(response.getContentText())
      if (job.more) continue
      if (!job.to) return
      if (!/^[a-z0-9._%+\-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(job.to) ||
          !/^[0-9a-f-]{36}$/.test(job.key) || !['confirm','remind'].includes(job.action))
        throw Error('Invalid reminder. No message sent.')
      const confirm = job.action === 'confirm'
      const body = confirm ?
        'Someone requested NoticeWise reminders for this university address. To opt in, open this link and confirm within 24 hours.\n\n' +
        noticeWiseSite + '#reminders/confirm/' + job.key +
        '\n\nIf this was not you, ignore this message. This does not affect sign-in.' :
        'You have unread notices or unfinished activities. Sign in to review updates and mark completed work.\n\nOpen NoticeWise: ' +
        noticeWiseSite + '\n\nStop email reminders: ' + noticeWiseSite + '#reminders/stop/' + job.key
      try {
        MailApp.sendEmail({to:job.to, name:'NoticeWise', body,
          subject:confirm?'Turn on NoticeWise email reminders':'Your NoticeWise reminder'})
      } catch {
        throw Error('Gmail could not send a message. Check your account and quota.')
      }
    }
  } finally {
    lock.releaseLock()
  }
}
