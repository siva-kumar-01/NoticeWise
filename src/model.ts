import { BookOpen, GraduationCap, CalendarDays, BriefcaseBusiness, Megaphone } from 'lucide-react'
import { calendar } from './domain.mjs'
export interface Draft {
  recipients?: 'students' | 'faculty' | 'both' | 'cohort'
  reminderLead?: number
  kind?: 'notice' | 'reminder'
  title: string
  summary: string
  body: string
  category: string
  year: string
  department: string
  source: string
  important: boolean
  due: string
}
export interface Version extends Draft {
  id: string
  version: number
  created: string
  attachment: string
  personal?: boolean
}
export interface Notice extends Version {
  canEdit?: boolean
  incoming?: boolean
  history: Version[]
}
export interface State {
  read?: number
  saved?: boolean
  done?: string
  lead?: number
  alerted?: string
}
export type States = Record<string, State>
export interface Profile {
  name: string
  department: string
  year: string
  lead: number
  system: boolean
}
export const initialProfile: Profile = {
  name: 'Aarav Sharma',
  department: 'Computer Science',
  year: '3',
  lead: 1440,
  system: false,
}
export const blank: Draft = {
  title: '',
  summary: '',
  body: '',
  category: 'General',
  year: 'All',
  department: 'All',
  source: 'Dr. Priya Nair',
  important: false,
  due: '',
}
export const icons: Record<string, typeof BookOpen> = {
  Exams: GraduationCap,
  Assignments: BookOpen,
  Events: CalendarDays,
  Placements: BriefcaseBusiness,
  General: Megaphone,
}
export const reminders = [
  [10080, '1 week before'],
  [4320, '3 days before'],
  [1440, '1 day before'],
  [180, '3 hours before'],
  [60, '1 hour before'],
  [15, '15 minutes before'],
  [-1, 'Off'],
] as const
export const time = (value: string) =>
  new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const short = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export const full = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
  ' · ' +
  time(value)
export function relative(value: string) {
  const minutes = Math.floor((Date.now() - Date.parse(value)) / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return minutes + ' min ago'
  if (minutes < 1440) return Math.floor(minutes / 60) + (minutes < 120 ? ' hour ago' : ' hours ago')
  if (minutes < 2880) return 'Yesterday'
  if (minutes < 10080) return Math.floor(minutes / 1440) + ' days ago'
  return short(value)
}
export function dateInput(iso: string) {
  if (!iso) return ''
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function exportNotice(n: Notice, lead: number) {
  const url = URL.createObjectURL(new Blob([calendar(n, lead)], { type: 'text/calendar;charset=utf-8' }))
  const a = document.createElement('a')
  a.download = 'NoticeWise-' + n.id + '.ics'
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
export const hosted = import.meta.env.MODE === 'hosted'
let storagePrefix = 'nw-'
export function selectAccount(id: string) {
  storagePrefix = 'nw-user-' + encodeURIComponent(id) + ':'
}
export function load<T>(key: string, fallback: T): T {
  if (hosted && key === 'notices') return fallback
  try {
    const value = localStorage.getItem(storagePrefix + key)
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}
export function save(key: string, value: unknown) {
  if (hosted && key === 'notices') return true
  try {
    localStorage.setItem(storagePrefix + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
export const studentSections = ['Dashboard', 'All notices', 'Deadlines', 'Saved', 'Revisions']
export const facultySections = ['Dashboard', 'Published', 'Revisions']
