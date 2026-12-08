import { useEffect, useRef, useState } from 'react'
import GuideAvatar from './GuideAvatar.jsx'

const steps = {
  visitor: [
    ['.landing-header .header-actions', 'Sign in ug account verification', 'Sign in and account verification', 'Dinhi magsugod ang pag-login ug pag-create og account.', 'Start sign-in and account verification here.'],
    ['.landing-page .filter-panel', 'Pangitaa ang imong record', 'Find your record', 'Gamita ang Student ID, batch o apelyido sa search.', 'Search by Student ID, batch or last name.'],
    ['.landing-page .table-card', 'Official grantee records', 'Official grantee records', 'I-review ang public records ug gamita ang pagination.', 'Review the public records and pagination.'],
    ['.visitor-launcher', 'Scholarship Office Support', 'Scholarship Office Support', 'Kini ang lahi nga chat para sa Scholarship Office staff.', 'This separate chat connects you with Scholarship Office staff.'],
  ],
  student: [
    ['.student-hero', 'Student Portal', 'Student Portal', 'Kini ang imong student portal; imong authorized profile lamang ang ipakita.', 'This portal shows your authorized student profile.'],
    ['.profile-heading', 'Profile completion', 'Profile completion', 'Tan-awa ang completion ug required fields. Dili kini scholarship approval.', 'Check required fields and completion. Completion does not mean scholarship approval.'],
    ['#profile-currentAddress', 'Personal information', 'Personal information', 'Kompletoha ang address ug uban pang required fields sa dili pa mag-submit. Kung locked, hulata ang mas bag-ong assigned school year.', 'Complete your address and required fields before submission. Locked profiles reopen with a newer assigned school year.'],
    ['#file-front-control', 'School ID upload', 'School ID upload', 'PDF hangtod 5 MB; kinahanglan i-save ang gi-upload. Pwede ilisan human profile submission.', 'Upload and save a PDF up to 5 MB. You can replace it after profile submission.'],
    ['.student-chat-launcher', 'Contact Scholarship Office', 'Contact Scholarship Office', 'Ablihi aron makita ang imong kaugalingong support conversations.', 'Open your own Scholarship Office conversations here.'],
  ],
  admin: [
    ['.admin-mobile-bar button[aria-label="Open navigation"]', 'Admin navigation', 'Admin navigation', 'Ablihi ang menu para sa scholarship modules.', 'Open this menu to access scholarship modules.'],
    ['.admin-sidebar-nav', 'Scholarship modules', 'Scholarship modules', 'Dinhi ang records, billing, Form 2, validation ug management modules.', 'Find records, billing, Form 2, validation and management modules here.'],
    ['#admin-dashboard', 'Dashboard overview', 'Dashboard overview', 'Tan-awa ang summary ug available quick actions.', 'Review the summary and available quick actions.'],
    ['#admin-records', 'Grantee records', 'Grantee records', 'Gamita ang search, filters ug pagination. I-review una ang bisan unsang record changes.', 'Use search, filters and pagination. Review any record changes yourself.'],
    ['.validation-page .validation-setup', 'Validation setup', 'Validation setup', 'Pilia ang year ug scope ug i-review ang file sa dili pa i-compare.', 'Choose year and scope, and review the file before comparing.'],
    ['.validation-page', 'Validation Management', 'Validation Management', 'Read-only nga comparison ug downloadable results; dili kini mo-usab sa official records.', 'Read-only comparison with downloadable results; official records remain unchanged.'],
  ],
}

function visibleTourTarget(selector) {
  return [...document.querySelectorAll(selector)].find(element => {
    const style = getComputedStyle(element)
    return element.getClientRects().length && style.visibility !== 'hidden' && style.display !== 'none' && !element.closest('[hidden], [inert], [aria-hidden="true"]')
  })
}

export default function GuideTour({ role, language, onClose, paused }) {
  const [index, setIndex] = useState(0)
  const [layout, setLayout] = useState(null)
  const card = useRef(null)
  useEffect(() => {
    const first = card.current?.querySelector('button')
    first?.focus()
  }, [])
  useEffect(() => {
    if (paused) return
    let cleanup
    const frame = requestAnimationFrame(() => {
    const candidates = steps[role] || []
    const available = candidates.filter(step => visibleTourTarget(step[0]))
    const current = available[Math.min(index, Math.max(0, available.length - 1))]
    if (!current) { setLayout({ empty: true }); return }
    const target = visibleTourTarget(current[0])
    target.scrollIntoView({ block: 'center', behavior: 'instant' })
    const update = () => {
      if (!visibleTourTarget(current[0])) { setLayout({ empty: true }); return }
      const rect = target.getBoundingClientRect()
      const top = Math.max(6, rect.top), left = Math.max(6, rect.left)
      setLayout({ current, total: available.length, number: Math.min(index, available.length - 1), top, left, width: Math.max(0, Math.min(innerWidth - 6, rect.right) - left), height: Math.max(0, Math.min(innerHeight - 6, rect.bottom) - top) })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(target)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    cleanup = () => { observer.disconnect(); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true) }
    })
    return () => { cancelAnimationFrame(frame); cleanup?.() }
  }, [index, role, paused])
  useEffect(() => { const escape = event => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }; window.addEventListener('keydown', escape); return () => window.removeEventListener('keydown', escape) }, [onClose])
  if (paused) return null
  const english = language === 'en'
  return <div className="guide-tour-layer">
    {layout && !layout.empty && <div className="guide-tour-highlight" style={{ top: layout.top, left: layout.left, width: layout.width, height: layout.height }} />}
    <section ref={card} className={`guide-tour-card${layout && layout.top > innerHeight / 2 ? ' is-top' : ''}`} role="dialog" aria-modal="false" aria-label={english ? 'Website tour' : 'Website tour'}>
      <GuideAvatar pose="tour" />
      <p className="guide-eyebrow">IBACMI · Website tour {layout && !layout.empty ? `${layout.number + 1}/${layout.total}` : ''}</p>
      <h2>{layout?.current?.[english ? 2 : 1] || (english ? 'No visible tour steps' : 'Walay makita nga tour steps')}</h2>
      <p>{layout?.current?.[english ? 4 : 3] || (english ? 'Close any open dialogs and restart the tour.' : 'Isira una ang open dialogs ug i-restart ang tour.')}</p>
      <nav aria-label="Tour controls"><button type="button" onClick={onClose}>{english ? 'Skip' : 'Skip'}</button><button type="button" disabled={!layout || layout.empty || layout.number === 0} onClick={() => setIndex(value => Math.max(0, value - 1))}>Previous</button>{layout?.number < layout?.total - 1 ? <button className="guide-primary" type="button" onClick={() => setIndex(value => value + 1)}>Next</button> : <button className="guide-primary" type="button" onClick={onClose}>Finish</button>}</nav>
    </section>
  </div>
}
