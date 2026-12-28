import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { DevicePush } from './push'
import { EmailReminders, ReminderLink, useEmailReminders } from './email'
import {
  LayoutDashboard,
  Megaphone,
  CalendarDays,
  History,
  Bookmark,
  Settings2,
  Settings as Gear,
  ArrowLeftRight,
  University,
  Users,
  Search,
  Bell,
  ChevronDown,
  ArrowRight,
  Sparkles,
  Menu,
  X,
  Check,
  Plus,
  Download,
  CalendarClock,
  SlidersHorizontal,
  CheckCheck,
  WifiOff,
  UserRound,
} from 'lucide-react'
import { categories, matches, upcoming, dueAt, needsAlert, isDone } from './domain.mjs'
import {
  type Notice,
  type Profile,
  type State,
  type States,
  initialProfile,
  relative,
  save,
  load,
  studentSections,
  facultySections,
  full,
  exportNotice,
  hosted,
  selectAccount,
} from './model'
import { Modal, Empty, DeadlineItem, NoticeCard, AskForm, Assistant, Detail } from './ui'
import { Welcome, Members, AdminSettings, api, scope, type Session } from './access'
import { SuperAdmin } from './super'
import { authHeaders, logout } from './auth'
import { Editor, Settings } from './editor'
import './style.css'
import './responsive.css'

const navIcons: Record<string, typeof Gear> = {
  Dashboard: LayoutDashboard,
  Inbox: Bell,
  Reminders: CalendarClock,
  'All notices': Megaphone,
  Published: Megaphone,
  Deadlines: CalendarDays,
  Saved: Bookmark,
  Revisions: History,
}
const dayText = () =>
  new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
const greeting = () => {
  const hour = new Date().getHours()
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}
const isUnread = (n: Notice, states: States) => (states[n.id]?.read ?? 0) < n.version
interface InstallPrompt extends Event {
  prompt: () => Promise<void>
}
function PrivateWorkspace() {
  const [account, setAccount] = useState<Session>()
  const [status, setStatus] = useState<'loading' | 'login' | 'denied' | 'offline' | 'expired'>('loading')
  useEffect(() => {
    let active = true
    const end = () => {
      active = false
      setAccount(undefined)
      setStatus('expired')
    }
    const verify = async () => {
      try {
        const response = await fetch('/api/session', {
          cache: 'no-store',
          headers: authHeaders(),
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
        })
        if (!active) return
        if (response.status === 403) {
          setStatus('denied')
          setAccount(undefined)
          return
        }
        if (response.status === 401) {
          setAccount(undefined)
          setStatus('login')
          return
        }
        if (!response.ok) throw Error()
        const user = await response.json()
        if (!active) return
        if (!user.id || !['student', 'faculty', 'superadmin'].includes(user.role) || !user.name)
          return end()
        if (user.role === 'student' && (!user.department || !user.year)) return end()
        if (user.membership)
          selectAccount([user.universityId, user.role, user.membership, user.id].join(':'))
        setAccount(user)
      } catch {
        if (active) {
          setStatus('offline')
          setAccount(undefined)
        }
      }
    }
    const resume = () => {
      if (document.visibilityState === 'visible') void verify()
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) void verify()
    }
    const signedIn = () => {
      active = true
      setStatus('loading')
      void verify()
    }
    void verify()
    window.addEventListener('signed-in', signedIn)
    window.addEventListener('online', resume)
    window.addEventListener('pageshow', restore)
    window.addEventListener('session-ended', end)
    document.addEventListener('visibilitychange', resume)
    return () => {
      active = false
      window.removeEventListener('signed-in', signedIn)
      window.removeEventListener('online', resume)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('session-ended', end)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [])
  if (account?.role === 'superadmin') return <SuperAdmin account={account} />
  if (account?.membership && account.universityId && ['student', 'faculty'].includes(account.role))
    return <App key={JSON.stringify(account)} account={account} />
  return <Welcome status={status} />
}
function App({ account }: { account?: Session }) {
  // The unauthenticated loopback demo is the only build with a role selector.
  const [demoFaculty, setDemoFaculty] = useState(() => !hosted && load<boolean>('faculty', false))
  const faculty = hosted ? account?.role === 'faculty' : demoFaculty
  const admin = !!account?.admin
  const staff = hosted && faculty && !admin
  const bell = !faculty || staff
  const [notices, setNotices] = useState<Notice[]>(() => load('notices', []))
  const [personal, setPersonal] = useState<Notice[]>(() =>
    hosted && faculty ? [] : load('personal', []),
  )
  const [states, setStates] = useState<States>(() => (admin ? {} : load('states', {})))
  const [profile, setProfile] = useState<Profile>(() => ({
    ...load('profile', initialProfile),
    ...(account
      ? { name: account.name, department: account.department || '', year: account.year || '' }
      : {}),
  }))
  const [page, setPage] = useState('Dashboard')
  const [tab, setTab] = useState('All')
  const [category, setCategory] = useState('All')
  const [sort, setSort] = useState('Latest first')
  const [popup, setPopup] = useState('')
  const [detail, setDetail] = useState('')
  const [editing, setEditing] = useState<Notice>()
  const [search, setSearch] = useState('')
  const [question, setQuestion] = useState('')
  const [drawer, setDrawer] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(!notices.length)
  const [message, setMessage] = useState('')
  const [install, setInstall] = useState<InstallPrompt>()
  const input = useRef<HTMLInputElement>(null)
  const timer = useRef<number>(0)
  const request = useRef(0)
  const toast = useCallback((text: string) => {
    setMessage(text)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), 3500)
  }, [])
  const reminders = useEmailReminders(account, toast)
  const refresh = useCallback(async () => {
    const number = ++request.current
    try {
      const response = await fetch(hosted ? '/api/' + account?.role + '/notices' : '/api/notices', {
        cache: 'no-store',
        redirect: 'manual',
        headers: scope(account?.membership),
        signal: AbortSignal.timeout(9000),
      })
      if (hosted && ([401, 403].includes(response.status) || response.type === 'opaqueredirect')) {
        window.dispatchEvent(new Event('session-ended'))
        return
      }
      if (!response.ok) throw Error()
      const data: Notice[] = await response.json()
      if (number !== request.current) return
      setNotices(data)
      save('notices', data)
      setError(false)
    } catch {
      if (number === request.current) setError(true)
    } finally {
      setLoading(false)
      setNow(Date.now())
    }
  }, [account?.role, account?.membership])
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 20000)
    const resume = () => {
      if (!document.hidden) refresh()
    }
    const ready = (e: Event) => {
      e.preventDefault()
      setInstall(e as InstallPrompt)
    }
    window.addEventListener('beforeinstallprompt', ready)
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', resume)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('beforeinstallprompt', ready)
    }
  }, [refresh])
  useEffect(() => {
    if (admin) return
    if (!save('states', states)) toast('Browser storage is full. Changes may not be saved.')
  }, [states, toast, admin])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        input.current?.focus()
      }
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        setPopup('')
        setDrawer(false)
        if (input.current === document.activeElement) setSearch('')
      }
    }
    const click = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.popWrap'))
        setPopup((p) => (p === 'account' || p === 'filters' ? '' : p))
    }
    window.addEventListener('keydown', key)
    document.addEventListener('pointerdown', click)
    return () => {
      window.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', click)
    }
  }, [])
  const list = faculty
    ? notices
    : [...personal, ...notices.filter((n) => matches(n, profile))].sort((a, b) =>
        b.created.localeCompare(a.created),
      )
  const inbox = staff ? list.filter((n) => n.incoming) : list
  const unread = inbox.filter((n) => isUnread(n, states))
  const future: Notice[] = upcoming(list, states, now)
  const thisWeek = future.filter((n) => dueAt(n) < now + 7 * 86400000)
  const alerts = future.filter(
    (n) =>
      (!faculty || n.incoming) &&
      n.reminderLead !== -1 &&
      (states[n.id]?.lead ?? n.reminderLead ?? profile.lead) >= 0 &&
      dueAt(n) - now <= (states[n.id]?.lead ?? n.reminderLead ?? profile.lead) * 60000,
  )
  useEffect(() => {
    if (!bell) return
    const pending = [...personal, ...notices].filter(
      (n) =>
        (faculty ? n.incoming : matches(n, profile)) && needsAlert(n, states[n.id], profile.lead, now),
    )
    if (!pending.length) return
    const changes: States = {}
    pending.forEach((n) => {
      changes[n.id] = { ...states[n.id], alerted: n.due }
      if (profile.system && 'Notification' in window && Notification.permission === 'granted') {
        const options = {
          body: 'Due ' + full(n.due),
          tag: [account?.membership, n.id].join(':'),
          icon: '/icon-192.png',
        }
        if (navigator.serviceWorker?.controller)
          navigator.serviceWorker.ready
            .then((worker) => worker.showNotification(n.title, options))
            .catch(() => toast('Open the bell to see reminders.'))
        else
          try {
            new Notification(n.title, options)
          } catch {
            toast('Open the bell to see reminders.')
          }
      }
    })
    if (Object.keys(states).length) toast('Due soon · ' + pending[0].title)
    setStates((s) => ({ ...s, ...changes }))
  }, [notices, personal, states, profile, now, faculty, bell, toast])
  function update(id: string, fields: State) {
    if (account && bell && (fields.read !== undefined || fields.done !== undefined)) {
      const notice = notices.find((n) => n.id === id && (!faculty || n.incoming))
      if (notice)
        reminders.sync([
          {
            id,
            version: notice.version,
            read: fields.read === notice.version || undefined,
            done: fields.done === undefined ? undefined : fields.done === notice.due,
          },
        ])
    }
    setStates((prev) => ({ ...prev, [id]: { ...prev[id], ...fields } }))
  }
  function navigate(next: string, cat = 'All', label = 'All') {
    setPage(next)
    setCategory(cat)
    setTab(label)
    setSearch('')
    setSort('Latest first')
    setPopup('')
    setDrawer(false)
    window.scrollTo(0, 0)
  }
  function switchDemoRole() {
    if (hosted) return
    save('faculty', !faculty)
    setDemoFaculty(!faculty)
    navigate('Dashboard')
    toast(faculty ? 'Student view' : 'Faculty view')
  }
  function open(n: Notice) {
    if (!faculty || n.incoming) update(n.id, { read: n.version })
    setDetail(n.id)
    setPopup('notice')
  }
  function edit(n?: Notice) {
    setEditing(n)
    setPopup('editor')
    setDrawer(false)
  }
  function ask(q: string) {
    setQuestion(q)
    setPopup('ask')
  }
  function published(n: Notice) {
    if (n.personal) {
      const updated = [n, ...personal.filter((p) => p.id !== n.id)]
      if (!save('personal', updated)) {
        toast('Storage full. Clear some browser space to save.')
        return
      }
      setPersonal(updated)
      setNow(Date.now())
      update(n.id, { read: n.version })
      navigate('Deadlines', 'All', dueAt(n) <= Date.now() ? 'Past due' : 'Upcoming')
      toast('Personal deadline saved')
      return
    }
    request.current++
    const data = [n, ...notices.filter((item) => item.id !== n.id)]
    setNotices(data)
    save('notices', data)
    setNow(Date.now())
    navigate(n.kind === 'reminder' ? 'Reminders' : 'Published')
    toast(
      n.version > 1
        ? 'Revision published'
        : n.kind === 'reminder'
          ? 'Reminder published'
          : 'Notice published',
    )
    refresh()
  }
  async function removeShared(n: Notice) {
    if (!account || !admin) return
    try {
      await api('admin/delete-notice', account, { id: n.id, version: n.version })
      request.current++
      setNotices((prev) => prev.filter((row) => row.id !== n.id))
      setPopup('')
      toast(n.kind === 'reminder' ? 'Reminder deleted' : 'Notice deleted')
      void refresh()
    } catch (e) {
      setPopup('')
      toast((e as Error).message)
      void refresh()
    }
  }
  function removePersonal(n: Notice) {
    if (!n.personal) return
    const updated = personal.filter((p) => p.id !== n.id)
    if (!save('personal', updated)) return toast('Could not update browser storage.')
    setPersonal(updated)
    setPopup('')
    toast('Personal deadline removed')
  }
  function readAll() {
    reminders.sync(
      inbox.filter((n) => !n.personal).map((n) => ({ id: n.id, version: n.version, read: true })),
    )
    const next = { ...states }
    for (const n of inbox) next[n.id] = { ...next[n.id], read: n.version }
    setStates(next)
    toast('All notices marked as read')
  }
  const selected = list.find((n) => n.id === detail)
  const dashboard = page === 'Dashboard' && !search.trim()
  const timeline = page === 'Deadlines' && !search.trim()
  const section = search.trim() ? 'Search results' : page
  const contentTitle = dashboard
    ? admin
      ? 'University notices'
      : staff
        ? 'Faculty dashboard'
        : faculty
          ? 'Published notices'
          : 'Notice feed'
    : section
  const deadlineTabs = ['Upcoming', 'Completed', 'Past due']
  const deadlineTab = deadlineTabs.includes(tab) ? tab : 'Upcoming'
  const activeTab = search.trim() ? 'All' : tab
  const feed = list.filter((n) => {
    if (search.trim())
      return search
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((word) =>
          [n.title, n.summary, n.category, n.body, n.source].join(' ').toLowerCase().includes(word),
        )
    if (page === 'Reminders' && n.kind !== 'reminder' && !n.due) return false
    if (page === 'Inbox' && !n.incoming) return false
    if (page === 'Published' && staff && n.incoming) return false
    if ((page === 'Saved' && !states[n.id]?.saved) || (page === 'Revisions' && n.version === 1))
      return false
    if (category !== 'All' && category !== n.category) return false
    if (tab === 'Unread') return isUnread(n, states)
    if (tab === 'Important') return n.important
    if (tab === 'Revised') return n.version > 1
    return true
  })
  if (sort === 'Oldest first') feed.reverse()
  if (sort === 'Deadline first') feed.sort((a, b) => (dueAt(a) || Infinity) - (dueAt(b) || Infinity))
  const deadlines =
    deadlineTab === 'Upcoming'
      ? future
      : list
          .filter(
            (n) =>
              n.due &&
              (deadlineTab === 'Completed' ? isDone(n, states) : !isDone(n, states) && dueAt(n) <= now),
          )
          .sort((a, b) => dueAt(b) - dueAt(a))
  const name = account?.name || (faculty ? 'Dr. Priya Nair' : profile.name)
  const initials = account
    ? name
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0])
        .join('')
        .toUpperCase()
    : faculty
      ? 'PN'
      : ''
  const role = admin ? 'Admin' : faculty ? 'Faculty' : 'Student'
  const anyFilter = category !== 'All' || sort !== 'Latest first'
  const close = () => setPopup('')
  const openSettings = () => {
    setDrawer(false)
    setPopup('settings')
  }
  const side = (
    <>
      <div className="brand">
        <img src="/mark.svg" alt="" />
        <span>
          Notice<span>Wise</span>
        </span>
        <button className="icon mobile" aria-label="Close navigation" onClick={() => setDrawer(false)}>
          <X />
        </button>
      </div>
      <div className="navScroll">
        {account && (
          <div className="campusLabel">
            <University />
            {account.university}
          </div>
        )}
        <nav aria-label="Main">
          {(admin
            ? ['Dashboard', 'Published', 'Reminders', 'Revisions']
            : staff
              ? ['Dashboard', 'Inbox', 'Published', 'Revisions']
              : faculty
                ? facultySections
                : studentSections
          ).map((label) => {
            const Icon = navIcons[label]
            const active = page === label && category === 'All' && !search
            return (
              <button
                className={active ? 'active' : ''}
                aria-current={active ? 'page' : undefined}
                key={label}
                onClick={() => navigate(label)}
              >
                <Icon />
                {label}
                {(label === 'All notices' || label === 'Inbox') && unread.length > 0 && (
                  <span className="count">{unread.length}</span>
                )}
              </button>
            )
          })}
        </nav>
        <nav className="cats" aria-label="Categories">
          <h4>Categories</h4>
          {categories.map((c) => (
            <button
              key={c}
              className={category === c ? 'active' : ''}
              onClick={() => navigate(faculty ? 'Published' : 'All notices', c)}
            >
              <i className={'dot ' + c} />
              {c}
            </button>
          ))}
        </nav>
      </div>
      <nav className="bottomNav">
        {account?.admin && faculty && (
          <button
            onClick={() => {
              setDrawer(false)
              setPopup('members')
            }}
          >
            <Users />
            Members
          </button>
        )}
        {admin && (
          <button
            onClick={() => {
              setDrawer(false)
              setPopup('adminSettings')
            }}
          >
            <Gear />
            Admin settings
          </button>
        )}
        {install && (
          <button
            onClick={() => {
              install.prompt()
              setInstall(undefined)
            }}
          >
            <Download />
            Install app
          </button>
        )}
        {!faculty && (
          <button onClick={openSettings}>
            <Gear />
            Settings
          </button>
        )}
        {!hosted && (
          <button onClick={switchDemoRole} className="switchRole">
            <ArrowLeftRight />
            {faculty ? 'Switch to student' : 'Switch to faculty'}
          </button>
        )}
      </nav>
    </>
  )
  return (
    <>
      <aside className="sidebar">{side}</aside>
      {drawer && (
        <div className="drawer" onClick={() => setDrawer(false)}>
          <aside className="sidebar" onClick={(e) => e.stopPropagation()}>
            {side}
          </aside>
        </div>
      )}
      <div className="workspace">
        <header className="top">
          <div className="pageName">
            <button aria-label="Open navigation" className="icon mobile" onClick={() => setDrawer(true)}>
              <Menu />
            </button>
            <span>{section}</span>
          </div>
          <div className="search">
            <Search />
            <input
              ref={input}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notices..."
              aria-label="Search notices"
            />
            {search ? (
              <button aria-label="Clear search" className="icon" onClick={() => setSearch('')}>
                <X />
              </button>
            ) : (
              <kbd>Ctrl K</kbd>
            )}
          </div>
          {bell && (
            <button
              className="icon bell"
              aria-label="Notifications"
              onClick={() => setPopup('notifications')}
            >
              <Bell />
              {(unread.length > 0 || alerts.length > 0) && <i />}
            </button>
          )}
          <div className="popWrap profile">
            <button
              className="account"
              onClick={() => setPopup(popup === 'account' ? '' : 'account')}
              aria-expanded={popup === 'account'}
              aria-label={`${initials} ${name} ${role} · Account menu`}
            >
              {initials ? (
                <span className="avatar" aria-hidden="true">
                  {initials}
                </span>
              ) : (
                <img src="/aarav.webp" alt="" />
              )}{' '}
              <span className="who">
                <b>{name}</b> <span>{role}</span>
              </span>
              <ChevronDown />
            </button>
            {popup === 'account' && (
              <div className="popover accountMenu">
                <strong>{name}</strong>
                {account && <p>{account.university}</p>}
                <p>{faculty ? role : profile.department + ' · Year ' + profile.year}</p>
                {!faculty && (
                  <button onClick={openSettings}>
                    <UserRound />
                    Student settings
                  </button>
                )}
                {!hosted && (
                  <button onClick={switchDemoRole}>
                    <ArrowLeftRight />
                    {faculty ? 'Switch to student' : 'Switch to faculty'}
                  </button>
                )}
                {account && (
                  <button className="btn outline" onClick={() => void logout()}>
                    Sign out
                  </button>
                )}
              </div>
            )}
          </div>
        </header>
        <main>
          {error && (
            <div className="offline">
              <WifiOff size={18} />
              {notices.length ? 'Offline · Showing saved notices' : 'Unable to connect to NoticeWise'}
              <button className="link" onClick={refresh}>
                Retry
              </button>
            </div>
          )}
          {dashboard && (
            <section className="hero">
              <div className="heroCopy">
                <div className="today">
                  <CalendarDays />
                  {dayText()}
                </div>
                <h1>
                  {greeting()}, {faculty && !account ? 'Dr. Nair' : name.split(' ')[0]}!
                </h1>
                {faculty ? (
                  <button onClick={() => edit()} className="btn primary">
                    <Plus />
                    Create notice
                  </button>
                ) : (
                  <p>
                    You have{' '}
                    <button onClick={() => navigate('All notices', 'All', 'Unread')}>
                      {unread.length} unread notice{unread.length !== 1 ? 's' : ''}
                    </button>{' '}
                    and{' '}
                    <button onClick={() => navigate('Deadlines')}>
                      {thisWeek.length} deadline{thisWeek.length !== 1 ? 's' : ''}
                    </button>{' '}
                    in the next 7 days.
                  </p>
                )}
              </div>
              <svg className="trail" viewBox="0 0 220 100" aria-hidden="true">
                <path
                  d="M2 80C32 87 110 94 114 57C117 24 56 53 87 73C106 85 138 67 172 34"
                  fill="none"
                  stroke="#158c71"
                  strokeWidth="1.7"
                  strokeDasharray="5 6"
                  strokeLinecap="round"
                />
                <g transform="translate(164 6) rotate(7 21 21) scale(1.15)">
                  <path fill="#079973" d="M1 14 40 1 28 39 18 26 34 7 13 22Z" />
                  <path fill="#006955" d="M13 22 34 7 18 26 13 34Z" />
                </g>
              </svg>
            </section>
          )}
          {dashboard && admin && (
            <section className="adminShortcuts" aria-label="University administration">
              <button onClick={() => setPopup('members')}>
                <Users />
                <span>
                  Manage members<small>Students and faculty</small>
                </span>
              </button>
              <button onClick={() => navigate('Reminders')}>
                <CalendarClock />
                <span>
                  Reminders<small>Deadlines and alerts</small>
                </span>
              </button>
              <button onClick={() => setPopup('adminSettings')}>
                <Gear />
                <span>
                  Admin account<small>University settings</small>
                </span>
              </button>
            </section>
          )}
          <div className={'layout ' + (!dashboard || faculty ? 'one' : '')}>
            <section className="feed">
              <div className="feedHead">
                <h2>{contentTitle}</h2>
                {timeline && (
                  <button className="btn primary" onClick={() => edit()}>
                    <Plus />
                    Add deadline
                  </button>
                )}
                {faculty && !dashboard && page !== 'Inbox' && (
                  <button className="btn primary" onClick={() => edit()}>
                    <Plus />
                    {admin && page === 'Reminders' ? 'Create reminder' : 'Create notice'}
                  </button>
                )}
                {!timeline && !search.trim() && (
                  <div className="popWrap filters">
                    <button
                      className={'btn outline ' + (anyFilter ? 'filterActive' : '')}
                      onClick={() => setPopup(popup === 'filters' ? '' : 'filters')}
                      aria-expanded={popup === 'filters'}
                    >
                      <SlidersHorizontal />
                      Filter{anyFilter ? ' •' : ''}
                    </button>
                    {popup === 'filters' && (
                      <div className="popover filterMenu">
                        <div className="row">
                          <strong>Filter notices</strong>
                          <button
                            className="link"
                            onClick={() => {
                              setCategory('All')
                              setSort('Latest first')
                            }}
                          >
                            Reset
                          </button>
                        </div>
                        <label>
                          Category
                          <select value={category} onChange={(e) => setCategory(e.target.value)}>
                            {['All', ...categories].map((c) => (
                              <option key={c}>{c}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Sort by
                          <select value={sort} onChange={(e) => setSort(e.target.value)}>
                            {['Latest first', 'Oldest first', 'Deadline first'].map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        </label>
                        <button className="btn primary" onClick={close}>
                          Show {feed.length} notice{feed.length !== 1 ? 's' : ''}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {!search.trim() && (
                <div className="tabs" aria-label="Notice filters">
                  {(timeline
                    ? deadlineTabs
                    : [
                        'All',
                        ...(!faculty ? ['Unread'] : []),
                        'Important',
                        ...(page !== 'Revisions' ? ['Revised'] : []),
                      ]
                  ).map((label) => (
                    <button
                      key={label}
                      aria-pressed={(timeline ? deadlineTab : activeTab) === label}
                      onClick={() => setTab(label)}
                    >
                      {label}
                      {label === 'Unread' && unread.length > 0 && <span>{unread.length}</span>}
                    </button>
                  ))}
                </div>
              )}
              {category !== 'All' && !search && (
                <button className="chip" onClick={() => setCategory('All')}>
                  {category}
                  <X size={14} />
                </button>
              )}
              {timeline ? (
                <div className="cards">
                  {deadlines.map((n) => (
                    <article className="card task" key={n.id}>
                      <DeadlineItem n={n} open={() => open(n)} />
                      <div className="taskButtons">
                        <button
                          className="btn outline"
                          onClick={() => update(n.id, { done: isDone(n, states) ? '' : n.due })}
                        >
                          <Check />
                          {isDone(n, states) ? 'Undo' : 'Complete'}
                        </button>
                        {deadlineTab === 'Upcoming' && (
                          <button
                            className="icon"
                            title="Add to calendar"
                            aria-label={'Add ' + n.title + ' to calendar'}
                            onClick={() =>
                              exportNotice(n, states[n.id]?.lead ?? n.reminderLead ?? profile.lead)
                            }
                          >
                            <CalendarClock />
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                  {!deadlines.length && (
                    <Empty
                      label={'No ' + deadlineTab.toLowerCase() + ' deadlines'}
                      description="Your deadlines follow the latest version of each notice."
                    />
                  )}
                </div>
              ) : (
                <div className="cards">
                  {feed.map((n) => (
                    <NoticeCard
                      key={n.id}
                      n={n}
                      state={states[n.id]}
                      faculty={faculty}
                      open={() => open(n)}
                      toggle={() => {
                        const saved = !states[n.id]?.saved
                        update(n.id, { saved })
                        toast(saved ? 'Notice saved' : 'Removed from saved')
                      }}
                    />
                  ))}
                  {!feed.length &&
                    (loading ? (
                      <p>Loading notices…</p>
                    ) : page === 'Saved' && !search ? (
                      <Empty
                        label="No saved notices here"
                        description="Use the bookmark on a notice to save it for later."
                      />
                    ) : (
                      <Empty />
                    ))}
                </div>
              )}
            </section>
            {dashboard && !faculty && (
              <aside className="rail">
                <section className="card upcoming">
                  <div className="row railHead">
                    <h2>Upcoming deadlines</h2>
                    <button className="link" onClick={() => navigate('Deadlines')}>
                      View all <ArrowRight />
                    </button>
                  </div>
                  <div className="upcomingItems">
                    {future.slice(0, 3).map((n) => (
                      <DeadlineItem key={n.id} n={n} open={() => open(n)} />
                    ))}
                  </div>
                  {!future.length && (
                    <Empty label="No upcoming deadlines" description="You’re all caught up." />
                  )}
                </section>
                <section className="card ask">
                  <div className="askHead">
                    <Sparkles />
                    <h2>Ask NoticeWise</h2>
                  </div>
                  <p>Get quick answers from your notices.</p>
                  <AskForm ask={ask} />
                  <button className="suggestion" onClick={() => ask('What’s due this week?')}>
                    What’s due this week? <ArrowRight />
                  </button>
                </section>
              </aside>
            )}
          </div>
        </main>
      </div>
      {popup === 'notice' && selected && (
        <Modal title={selected.personal ? 'Personal deadline' : 'Notice details'} close={close} large>
          <Detail
            n={selected}
            faculty={faculty}
            profile={profile}
            states={states}
            update={(s) => update(selected.id, s)}
            edit={() => edit(selected)}
            admin={admin}
            remove={() => (admin ? void removeShared(selected) : removePersonal(selected))}
          />
        </Modal>
      )}
      {popup === 'editor' && (
        <Modal
          title={
            admin && (editing ? editing.kind === 'reminder' : page === 'Reminders')
              ? editing
                ? 'Edit reminder'
                : 'Create reminder'
              : faculty
                ? editing
                  ? 'Revise notice'
                  : 'Create notice'
                : editing
                  ? 'Edit deadline'
                  : 'Add deadline'
          }
          close={close}
          large
        >
          <Editor
            admin={admin}
            reminder={admin && (editing ? editing.kind === 'reminder' : page === 'Reminders')}
            items={
              faculty ? notices.filter((n) => n.canEdit !== false && n.kind !== 'reminder') : personal
            }
            personal={!faculty}
            membership={account?.membership}
            existing={editing}
            profile={profile}
            published={published}
          />
        </Modal>
      )}
      {account?.admin && popup === 'adminSettings' && (
        <Modal title="Admin settings" close={close} large>
          <AdminSettings account={account} />
        </Modal>
      )}
      {faculty && account?.admin && popup === 'members' && (
        <Modal title="University members" close={close} large>
          <Members account={account} />
        </Modal>
      )}
      {!faculty && popup === 'settings' && (
        <Modal title="Settings" close={close}>
          <Settings
            profile={profile}
            submit={(p) => {
              setProfile(p)
              save('profile', p)
              close()
              toast('Settings saved')
            }}
          />
        </Modal>
      )}
      {bell && popup === 'notifications' && (
        <Modal title="Notifications" close={close}>
          <div className="dialogBody notifications">
            {hosted && account && <DevicePush account={account} />}
            {hosted && account && (
              <EmailReminders
                email={account.email}
                reminders={reminders}
                inbox={inbox}
                states={states}
              />
            )}
            {alerts.length > 0 && (
              <>
                <h3>Due soon</h3>
                {alerts.map((n) => (
                  <button key={n.id} className="result" onClick={() => open(n)}>
                    <strong>{n.title}</strong>
                    <span>{full(n.due)}</span>
                  </button>
                ))}
              </>
            )}
            <div className="row">
              <h3>Unread notices</h3>
              {unread.length > 0 && (
                <button className="link" onClick={readAll}>
                  <CheckCheck size={16} />
                  Mark all as read
                </button>
              )}
            </div>
            {unread.map((n) => (
              <button className="result" key={n.id} onClick={() => open(n)}>
                <strong>{n.title}</strong>
                <span>
                  {n.version > 1 ? 'Revised · ' : ''}
                  {n.source} · {relative(n.created)}
                </span>
              </button>
            ))}
            {!unread.length && <p className="muted">You’ve read all your notices.</p>}
            {!faculty && (
              <button className="link" onClick={openSettings}>
                <Settings2 size={16} />
                Reminder settings
              </button>
            )}
          </div>
        </Modal>
      )}
      {!faculty && popup === 'ask' && (
        <Modal title="Ask NoticeWise" close={close}>
          <Assistant initial={question} list={list} states={states} open={open} />
        </Modal>
      )}
      {message && (
        <div className="toast" role="status">
          <Check />
          {message}
        </div>
      )}
    </>
  )
}
const Tour = lazy(() => import('./tour'))
const demo = new URLSearchParams(location.search).get('demo') === '1'
const reminderLink = hosted && /^#reminders\/(confirm|stop)\/([0-9a-f-]{36})$/.exec(location.hash)
createRoot(document.getElementById('root')!).render(
  reminderLink ? (
    <ReminderLink action={reminderLink[1]} token={reminderLink[2]} />
  ) : demo ? (
    <Suspense fallback={<p role="status">Opening the interactive demo…</p>}>
      <Tour />
    </Suspense>
  ) : hosted ? (
    <PrivateWorkspace />
  ) : (
    <App />
  ),
)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('/sw.js').catch(() => console.warn('Offline shell unavailable.'))
