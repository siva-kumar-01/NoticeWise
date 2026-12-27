import { parse } from 'chrono-node'
import { draft } from './intelligence.mjs'
export function analyze(text, now = new Date()) {
  const parsed = parse(text, now, { forwardDate: true })
  const dates = parsed
    .flatMap((r, index) => {
      if (!r.start.isCertain('day') && !r.start.isCertain('weekday')) return []
      if (/^now$/i.test(r.text)) return []
      const context = text.slice(Math.max(0, r.index - 160), r.index)
      const revision =
        /\b(revised|rescheduled|extended|extension|new deadline|moved|postponed)\b[^.!\n]{0,140}$/i.test(
          context,
        )
      const action = /\b(due|deadline|submit|by|before|until|closes|last date)\b[^.!\n]{0,38}$/i.test(
        context,
      )
      const superseded = /\b(?:extended|changed|revised|moved|postponed|rescheduled)\s+from\s*$/i.test(
        context,
      )
      const header = /(?:^|\n)\s*(?:date|dated|issued|published)\s*(?:on)?\s*:?\s*$/i.test(context)
      const rank = revision ? 4 : action ? 2 : header ? 0 : 1
      const next = parsed[index + 1]
      const values = r.end ? [r.start, r.end] : [r.start]
      return values.map((value, pos) => {
        const date = value.date()
        let assumed = !value.isCertain('hour')
        // Some notices separate the time with a word such as "by".
        if (
          assumed &&
          next?.start.isCertain('hour') &&
          !next.start.isCertain('day') &&
          /^[ ,]*(?:by|before|at|until)?[ ,]*$/i.test(text.slice(r.index + r.text.length, next.index))
        ) {
          const time = next.start.date()
          date.setHours(time.getHours(), time.getMinutes(), 0, 0)
          assumed = false
        }
        if (assumed) date.setHours(23, 59, 0, 0)
        return {
          iso: date.toISOString(),
          text: r.text,
          rank: superseded && !pos ? 0 : rank + (pos && rank >= 2 ? 1 : 0),
          assumed,
        }
      })
    })
    .sort((a, b) => b.rank - a.rank)
  return { fields: { ...draft(text), due: dates[0]?.rank ? dates[0].iso : '' }, dates }
}
