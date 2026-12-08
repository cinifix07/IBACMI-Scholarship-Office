import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import GuideAvatar from './GuideAvatar.jsx'
import { allowedTopic, answerQuestion, greetings, pageTopics, topicAnswer, topics } from './guideKnowledge.js'

const GuideTour = lazy(() => import('./GuideTour.jsx'))
const time = timestamp => new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }).format(timestamp)
const message = (text, sender = 'guide', action) => ({ text, sender, action, timestamp: Date.now(), id: crypto.randomUUID() })

export default function GlobalScholarshipGuide({ role, ready, page, student, expanded, setExpanded, navigate, bottomInset }) {
  const [language, setLanguage] = useState('ceb')
  const [messages, setMessages] = useState(() => [message(greetings[role].ceb)])
  const [draft, setDraft] = useState('')
  const [typing, setTyping] = useState(false)
  const [tour, setTour] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [compact, setCompact] = useState(false)
  const [notice, setNotice] = useState('')
  const timer = useRef(null), history = useRef(null), panel = useRef(null), launcher = useRef(null), input = useRef(null)
  const english = language === 'en'
  const contextual = allowedTopic(role, pageTopics[page])
  const lastAction = messages.at(-1)?.action
  const pose = typing ? 'thinking' : notice ? 'attention' : ({ search: 'search', upload: 'upload', update: 'encourage', status: 'details', support: 'support' }[lastAction] || (messages.length > 1 ? 'information' : 'welcome'))
  const close = useCallback(() => { setExpanded(false); requestAnimationFrame(() => launcher.current?.focus()) }, [setExpanded])
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (expanded && !blocked && !tour) input.current?.focus({ preventScroll: true })
  }, [expanded, blocked, tour])
  useEffect(() => {
    if (history.current) history.current.scrollTop = history.current.scrollHeight
  }, [messages, typing, expanded])
  useEffect(() => {
    let frame
    const check = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setBlocked([...document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"], .visitor-chat')].some(element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')))
    }
    const observer = new MutationObserver(check)
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'open', 'aria-modal'] })
    const viewport = () => { const height = window.visualViewport?.height || innerHeight; document.documentElement.style.setProperty('--guide-viewport-height', `${height}px`); setCompact(height < 560); check() }
    viewport()
    window.visualViewport?.addEventListener('resize', viewport)
    window.addEventListener('resize', viewport)
    return () => { observer.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('resize', viewport); window.visualViewport?.removeEventListener('resize', viewport); document.documentElement.style.removeProperty('--guide-viewport-height') }
  }, [])
  useEffect(() => {
    if (!expanded || tour || blocked) return
    const escape = event => { if (event.key === 'Escape') { event.stopPropagation(); close() } }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [expanded, tour, blocked, close])
  const append = items => setMessages(previous => [...previous, ...items].slice(-80))
  const respond = (question, answer) => {
    if (!ready || typing) return
    setNotice('')
    append([message(question, 'user')])
    setTyping(true)
    timer.current = setTimeout(() => { append([message(answer.text, 'guide', answer.action)]); setTyping(false) }, 240)
  }
  const act = id => {
    if (!ready || (id !== 'tour' && !allowedTopic(role, id))) return
    if (id === 'tour') { setTour(true); setExpanded(false); return }
    if (navigate(id, role)) { setNotice(''); setExpanded(false) }
    else setNotice(english ? 'This section is not available right now. Please close other dialogs or contact the office.' : 'Dili pa available kini nga section. Isira ang ubang dialogs o kontaka ang office.')
  }
  const finishTour = useCallback(() => { setTour(false); setExpanded(true) }, [setExpanded])
  return <div className={`scholarship-guide-root${role === 'admin' ? ' is-admin' : ''}${expanded ? ' is-expanded' : ''}${compact ? ' is-compact' : ''}`} style={{ '--guide-safe-bottom': `${bottomInset || 0}px` }} data-guide-root data-role={role} hidden={blocked}>
    {!tour && <button ref={launcher} className="scholarship-guide-launcher" type="button" aria-label="Open IBACMI Scholarship Guide" aria-expanded={expanded} aria-controls="scholarship-guide-panel" onClick={() => setExpanded(value => !value)}><GuideAvatar pose={expanded ? pose : 'wave'} /><span className="guide-launcher-bubble">{english ? 'Need a guide?' : 'Tabang?'}</span></button>}
    {expanded && !tour && <section ref={panel} id="scholarship-guide-panel" className="scholarship-guide-panel" role="dialog" aria-modal="false" aria-labelledby="scholarship-guide-title" lang={language}>
      <header><GuideAvatar pose={pose} /><div><p className="guide-eyebrow">IBACMI · Website assistant</p><h2 id="scholarship-guide-title">Scholarship Guide</h2><small>{role === 'admin' ? 'Admin' : role === 'student' ? 'Student' : 'Visitor'} · {english ? 'Website guidance' : 'Giya sa website'}</small></div><button type="button" aria-label="Minimize scholarship guide" onClick={close}>−</button><button type="button" aria-label="Close scholarship guide" onClick={close}>×</button></header>
      <div className="guide-toolbar"><label>Language<select aria-label="Guide language" value={language} onChange={event => setLanguage(event.target.value)}><option value="ceb">Bisaya</option><option value="en">English</option></select></label><button type="button" disabled={!ready} onClick={() => act('tour')}>{english ? 'Restart Tour' : 'Sugdi ang Tour'}</button></div>
      <p className="guide-disclosure">{english ? 'Website knowledge guide. This chat does not send messages to staff. Do not share passwords.' : 'Giya gamit ang website knowledge. Dili kini staff chat. Ayaw ipaambit ang password.'}</p>
      {!ready ? <p className="guide-notice" role="status">{english ? 'Your session could not be verified. Sign in again to use role-specific guidance.' : 'Wala pa ma-verify ang imong session. Pag-sign in pag-usab para sa imong portal guide.'}</p> : <>
        {contextual && <aside className="guide-page-context" aria-label="Current page guidance"><strong>{english ? contextual.en : contextual.ceb}</strong><p>{(english ? contextual.bodyEn : contextual.bodyCeb).split('. ')[0]}.</p></aside>}
        <div ref={history} className="guide-messages" role="log" aria-live="polite" aria-label="Scholarship Guide conversation">{messages.map(item => <article key={item.id} className={`guide-message${item.sender === 'user' ? ' is-own' : ''}`}><span className="guide-sr-only">{item.sender === 'user' ? 'You' : 'Guide'}: </span><p>{item.text}</p>{item.action && (item.action === 'tour' || allowedTopic(role, item.action)) && <button type="button" onClick={() => act(item.action)}>{item.action === 'tour' ? 'Start Tour' : `${english ? 'Open' : 'Ablihi'} ${english ? allowedTopic(role, item.action).en : allowedTopic(role, item.action).ceb} →`}</button>}<time dateTime={new Date(item.timestamp).toISOString()}>{time(item.timestamp)}</time></article>)}{typing && <p className="guide-typing" role="status">{english ? 'Preparing guidance' : 'Nag-andam sa giya'}<span>•••</span></p>}</div>
        <div className="guide-quick-replies" aria-label="Guide quick replies">{topics[role].map(item => <button key={item.id} type="button" disabled={typing} onClick={() => respond(english ? item.en : item.ceb, topicAnswer(role, item.id, language, student))}>{english ? item.en : item.ceb}</button>)}<button type="button" onClick={() => act('tour')}>{english ? `${role === 'admin' ? 'Admin Dashboard' : role === 'student' ? 'Student Portal' : 'Website'} Tour` : 'I-tour ko sa website'}</button></div>
        {notice && <p className="guide-notice" role="status">{notice}</p>}
        <form className="guide-composer" onSubmit={event => { event.preventDefault(); const question = draft.trim(); if (!question || typing) return; setDraft(''); respond(question, answerQuestion(role, question, language, student)) }}><label className="guide-sr-only" htmlFor="guide-question">Ask the scholarship guide</label><input ref={input} id="guide-question" value={draft} maxLength={700} autoComplete="off" placeholder={english ? 'Ask about using this website…' : 'Pangutana bahin sa website…'} onChange={event => setDraft(event.target.value)} /><button type="submit" className="guide-primary" disabled={!draft.trim() || typing}>{english ? 'Send' : 'Send'}</button></form>
      </>}
    </section>}
    {tour && <Suspense fallback={<p className="guide-tour-card">Loading tour…</p>}><GuideTour role={role} language={language} onClose={finishTour} paused={blocked} /></Suspense>}
  </div>
}
