import { validate, invalid } from '../server/validation.mjs'
import { changed, matches } from '../src/domain.mjs'

const scope = '(university_id=? OR (university_id IS NULL AND owner_id=? AND ?=1))'
const campus = (user) => [user.universityId, user.id, user.operator ? 1 : 0]
const canEdit = (n, user, owner) =>
  user.admin || (user.role === 'faculty' && owner === user.id && !n.byAdmin)
function visible(n, user, owner) {
  if (user.admin) return true
  if (user.role === 'faculty')
    return canEdit(n, user, owner) || ['faculty', 'both'].includes(n.recipients)
  return n.recipients !== 'faculty' && matches(n, user)
}
export async function list(db, user) {
  const { results } = await db
    .prepare(
      'SELECT owner_id,content FROM notice_versions WHERE ' + scope + ' ORDER BY notice_id,version DESC',
    )
    .bind(...campus(user))
    .all()
  const latest = new Map()
  for (const row of results) {
    const n = JSON.parse(row.content)
    const allowed = visible(n, user, row.owner_id)
    if (!latest.has(n.id)) {
      const access =
        user.role === 'faculty'
          ? {
              canEdit: !!canEdit(n, user, row.owner_id),
              incoming: (!user.admin && row.owner_id !== user.id) || (!user.admin && !!n.byAdmin),
            }
          : {}
      latest.set(n.id, allowed ? { ...n, ...access, history: [] } : null)
    } else if (allowed) latest.get(n.id)?.history.push(n)
  }
  return [...latest.values()].filter(Boolean).sort((a, b) => b.created.localeCompare(a.created))
}
const latestFor = (db, user, id) =>
  db
    .prepare(
      'SELECT owner_id,content,version FROM notice_versions WHERE notice_id=? AND ' +
        scope +
        ' ORDER BY version DESC LIMIT 1',
    )
    .bind(id, ...campus(user))
    .first()

function delivery(user, input) {
  const general = input.category === 'General'
  const targeted = input.department !== 'All' || input.year !== 'All'
  const recipients =
    input.recipients ?? (general ? (user.admin ? 'both' : 'students') : targeted ? 'cohort' : 'students')
  if (!['both', 'faculty', 'students', 'cohort'].includes(recipients))
    invalid('Choose a valid audience.')
  if (!user.admin && ['faculty', 'both'].includes(recipients))
    invalid('Only administrators can post to faculty.', 403)
  if (recipients === 'cohort' && !targeted) invalid('Choose a department or year.')
  const fields = validate({ ...input, source: user.name })
  if (recipients !== 'cohort') {
    fields.department = 'All'
    fields.year = 'All'
  }
  const kind = input.kind ?? 'notice'
  if (!['notice', 'reminder'].includes(kind)) invalid('Unknown notice type.')
  if (kind === 'reminder' && !user.admin) invalid('Only administrators can send campus reminders.', 403)
  if (kind === 'reminder' && !fields.due) invalid('Choose a reminder deadline.')
  const reminderLead = fields.due
    ? (input.reminderLead ?? (kind === 'reminder' ? 1440 : undefined))
    : undefined
  if (reminderLead !== undefined && ![-1, 15, 60, 180, 1440, 4320, 10080].includes(reminderLead))
    invalid('Choose a valid reminder time.')
  if (kind === 'reminder' && reminderLead === -1) invalid('Set a reminder time.')
  return { ...fields, recipients, kind, reminderLead, byAdmin: !!user.admin }
}

export async function publish(db, user, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('A notice is required.')
  const fields = delivery(user, input)
  const id = input.id ?? crypto.randomUUID()
  if (typeof id !== 'string' || !/^[-0-9a-f]{36}$/i.test(id)) invalid('Invalid notice ID.')
  let version = 1,
    owner = user.id
  if (input.id != null) {
    const prior = await latestFor(db, user, id)
    if (!prior) invalid('Notice not found.', 404)
    const previous = JSON.parse(prior.content)
    owner = prior.owner_id
    if (!canEdit(previous, user, owner)) invalid('Notice not found.', 404)
    if (input.version !== previous.version) invalid('A newer revision exists. Reopen the notice.', 409)
    if ((previous.kind ?? 'notice') !== fields.kind) invalid('Cannot change notice type.')
    if (!changed(previous, { ...fields, attachment: '' }).length)
      invalid('Make a change before publishing a revision.')
    version = previous.version + 1
  }
  const current = { ...fields, id, version, created: new Date().toISOString(), attachment: '' }
  // Check the previous version inside the insert, including after an administrator deletion.
  const result = await db
    .prepare(
      'INSERT INTO notice_versions (owner_id,notice_id,version,content,university_id) SELECT ?,?,?,?,? WHERE ?=1 OR EXISTS(SELECT 1 FROM notice_versions WHERE owner_id=? AND notice_id=? AND version=? AND ' +
        scope +
        ') ON CONFLICT(owner_id,notice_id,version) DO NOTHING',
    )
    .bind(
      owner,
      id,
      version,
      JSON.stringify(current),
      user.universityId,
      version,
      owner,
      id,
      version - 1,
      ...campus(user),
    )
    .run()
  if (result.meta.changes !== 1)
    invalid('The notice has changed or was deleted. Refresh and try again.', 409)
  return { ...current, canEdit: true, incoming: false }
}

export async function removeNotice(db, user, input) {
  if (!user.admin) invalid('Access denied.', 403)
  const id = String(input?.id)
  const prior = await latestFor(db, user, id)
  if (!prior) invalid('Notice not found.', 404)
  if (prior.version !== input.version) invalid('The notice has changed. Reopen it before deleting.', 409)
  const result = await db
    .prepare(
      'DELETE FROM notice_versions WHERE owner_id=? AND notice_id=? AND ' +
        scope +
        ' AND ?=(SELECT MAX(version) FROM notice_versions WHERE owner_id=? AND notice_id=? AND ' +
        scope +
        ')',
    )
    .bind(prior.owner_id, id, ...campus(user), input.version, prior.owner_id, id, ...campus(user))
    .run()
  if (!result.meta.changes) invalid('Notice changed or removed.', 409)
  return { deleted: id }
}
