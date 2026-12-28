// Private standalone project, owned by the dedicated NoticeWise sender.
const noticeWiseSite = 'https://noticewise.endlesshazelnut.chatgpt.site/'

function prepareNoticeWise() {
  const store = PropertiesService.getScriptProperties()
  const token = store.getProperty('mailToken') || Utilities.getUuid() + Utilities.getUuid()
  store.setProperty('mailToken', token)
  const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)
    .map(b => (b & 255).toString(16).padStart(2, '0')).join('')
  console.log('Sender fingerprint: ' + hash)
}

function requestNoticeWise_(check) {
  const token = PropertiesService.getScriptProperties().getProperty('mailToken')
  if (!token) throw Error('Run prepareNoticeWise first.')
  const headers = { 'X-NoticeWise-Mail': token }
  if (check) headers['X-NoticeWise-Check'] = 'self'
  const response = UrlFetchApp.fetch(noticeWiseSite + 'api/reminders/run', {
    method: 'post', followRedirects: false, muteHttpExceptions: true, headers
  })
  if (response.getResponseCode() !== 200)
    throw Error('NoticeWise sender unavailable. HTTP ' + response.getResponseCode())
  const job = JSON.parse(response.getContentText())
  if (check && (job.action !== 'test' || job.to || job.days.join(',') !== '1,3,5,7,10'))
    throw Error('Unexpected test response.')
  return job
}

function deliverNoticeWise_(to, subject, body) {
  try {
    MailApp.sendEmail({to, name:'NoticeWise', body, subject})
  } catch {
    throw Error('Gmail could not send a message. Check your account and quota.')
  }
}

function testNoticeWise() {
  const self = Session.getEffectiveUser().getEmail()
  if (!self || !MailApp.getRemainingDailyQuota()) throw Error('No sender or quota available.')
  const job = requestNoticeWise_(true)
  deliverNoticeWise_(self, 'NoticeWise reminder delivery test',
    'This is a private test of the NoticeWise email connection.\n\n' +
    'Reminder days after a notice or revision: ' + job.days.join(', ') +
    '.\n\nNo student or faculty member was contacted.\n\nOpen NoticeWise: ' + noticeWiseSite)
  console.log('NoticeWise accepted the private check. Gmail accepted one self-test.')
}

function startNoticeWise() {
  requestNoticeWise_(true)
  if (!MailApp.getRemainingDailyQuota()) throw Error('No daily email quota available.')
  const triggers = ScriptApp.getProjectTriggers()
  if (!triggers.some(t => t.getHandlerFunction() === 'sendNoticeWiseMail'))
    ScriptApp.newTrigger('sendNoticeWiseMail').timeBased().everyMinutes(10).create()
  sendNoticeWiseMail()
  console.log('NoticeWise sender connected. The trigger runs every ten minutes.')
}

function sendNoticeWiseMail() {
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(1000)) return
  try {
    for (let i = 0; i < 25 && MailApp.getRemainingDailyQuota() > 0; i++) {
      const job = requestNoticeWise_(false)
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
      deliverNoticeWise_(job.to, confirm?'Turn on NoticeWise email reminders':'Your NoticeWise reminder', body)
    }
  } finally {
    lock.releaseLock()
  }
}
