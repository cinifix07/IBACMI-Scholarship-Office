import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '../errors/convex.js'
import { api } from '../../convex/_generated/api'
import { GuideContext } from './GuideContext.js'
import GuideAvatar from './GuideAvatar.jsx'
import './scholarship-guide.css'

const GlobalScholarshipGuide = lazy(() => import('./GlobalScholarshipGuide.jsx'))

export default function ScholarshipGuideProvider({ session, scope, children }) {
  const identity = useQuery(api.scholarshipGuide.identity, session?.sessionToken ? { sessionToken: session.sessionToken } : {})
  const [expired, setExpired] = useState(null)
  const [page, setPage] = useState({ scope: 'visitor', page: 'landing' })
  const [student, publishStudent] = useState(null)
  const [expanded, setExpanded] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [bottomInset, setBottomInset] = useState(0)
  const navigation = useRef(null)
  const register = useCallback((owner, navigate) => {
    const value = { owner, navigate }
    navigation.current = value
    return () => { if (navigation.current === value) navigation.current = null }
  }, [])
  useEffect(() => {
    let frame
    const footers = [...document.querySelectorAll('.landing-footer, .student-save-bar, .student-bottom-nav, .admin-bottom-nav')]
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const inset = footers.reduce((value, footer) => {
          const rect = footer.getBoundingClientRect()
          return rect.top < innerHeight && rect.bottom > innerHeight - 90 ? Math.max(value, innerHeight - rect.top + 8) : value
        }, 0)
        setBottomInset(Math.min(innerHeight * .4, Math.max(0, inset)))
      })
    }
    const observer = new ResizeObserver(update)
    footers.forEach(footer => observer.observe(footer))
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => { observer.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('scroll', update); window.removeEventListener('resize', update) }
  }, [scope])
  useEffect(() => {
    if (!identity?.expiresAt) return
    let timer
    const schedule = () => {
      const remaining = identity.expiresAt - Date.now()
      if (remaining <= 0) setExpired(identity.expiresAt)
      else timer = setTimeout(schedule, Math.min(remaining, 2147483647))
    }
    timer = setTimeout(schedule, Math.min(Math.max(0, identity.expiresAt - Date.now()), 2147483647))
    return () => clearTimeout(timer)
  }, [identity])
  const verified = identity && identity.role === scope && (!identity.expiresAt || identity.expiresAt !== expired)
  const role = verified ? identity.role : 'visitor'
  const accountKey = verified ? identity.accountId || 'visitor' : 'visitor'
  const navigate = useCallback((action, expectedRole) => {
    if (!identity || identity.role !== expectedRole || identity.role !== scope || (identity.expiresAt && identity.expiresAt <= Date.now())) return false
    if (navigation.current?.owner !== expectedRole) return false
    return navigation.current.navigate(action) !== false
  }, [identity, scope])
  const bridge = useMemo(() => ({ register, setPage, publishStudent }), [register])
  return <GuideContext.Provider value={bridge}>
    {children}
    {loaded ? <Suspense fallback={<button className="scholarship-guide-launcher" type="button" disabled aria-label="Loading scholarship guide"><GuideAvatar pose="thinking" /></button>}>
      <GlobalScholarshipGuide key={`${scope}:${accountKey}`} bottomInset={bottomInset} role={role} ready={Boolean(identity) && (scope === 'visitor' || Boolean(verified))} page={page.scope === role ? page.page : 'landing'} student={role === 'student' && student?.accountId === identity?.accountId ? student.snapshot : null} expanded={expanded} setExpanded={setExpanded} navigate={navigate} />
    </Suspense> : <div className={`scholarship-guide-root${scope === 'admin' ? ' is-admin' : ''}`} style={{ '--guide-safe-bottom': `${bottomInset}px` }}><button className="scholarship-guide-launcher" type="button" aria-label="Open IBACMI Scholarship Guide" onClick={() => { setLoaded(true); setExpanded(true) }}><GuideAvatar pose="wave" /><span className="guide-launcher-bubble">Tabang?</span></button></div>}
  </GuideContext.Provider>
}
