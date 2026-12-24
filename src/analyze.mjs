import {parse} from 'chrono-node'
import {draft} from './intelligence.mjs'
export function analyze(text,now=new Date()){
 const dates=parse(text,now,{forwardDate:true}).filter(r=>r.start.isCertain('day')||r.start.isCertain('weekday')).map(r=>{
 const context=text.slice(Math.max(0,r.index-60),r.index)
 const date=r.start.date()
 const assumed=!r.start.isCertain('hour')
 if(assumed)date.setHours(23,59,0,0)
 const rank=/\b(due|deadline|submit|by|before|closes|extended to|last date)\b[^.!\n]{0,38}$/i.test(context)?2:/date\s*:\s*$/i.test(context)?0:1
 return {iso:date.toISOString(),text:r.text,rank,assumed}
 }).sort((a,b)=>b.rank-a.rank)
 return {fields:{...draft(text),due:dates[0]?.iso||''},dates}
}
