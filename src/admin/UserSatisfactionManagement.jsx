import { useEffect, useRef, useState } from 'react'
import { useConvex } from 'convex/react'
import { useMutation, useQuery } from '../errors/convex.js'
import { userErrorMessage } from '../errors/errorBus.js'
import IBACMILoader from '../components/IBACMILoader.jsx'
import { api } from '../../convex/_generated/api'
import { downloadIndividualSurveyPdf, downloadSurveyReport } from './userSatisfactionPdf.js'
import './user-satisfaction-management.css'

const emptyChart = [0, 0, 0, 0, 0, 0]
const ratingLabels = { 1: 'Very dissatisfied', 2: 'Dissatisfied', 3: 'Neutral', 4: 'Satisfied', 5: 'Very satisfied' }

function StatCard({ icon, label, value, detail, tone = 'orange' }) {
  return <article className={`satisfaction-stat satisfaction-stat--${tone}`}><span className="material-symbols-outlined" aria-hidden="true">{icon}</span><div><p>{label}</p><strong>{value}</strong><small>{detail}</small></div></article>
}

function RatingChart({ title, values = emptyChart }) {
  const maximum = Math.max(1, ...values.slice(1))
  const total = values.slice(1).reduce((sum, value) => sum + value, 0)
  return <section className="satisfaction-chart"><div className="satisfaction-chart__heading"><h3>{title}</h3><span>{total} ratings</span></div><div className="satisfaction-chart__bars">{[1, 2, 3, 4, 5].map(rating => <div className="satisfaction-chart__item" key={rating} title={`${rating}: ${values[rating] || 0}`}><div className="satisfaction-chart__bar-track"><span style={{ height: `${Math.max(4, ((values[rating] || 0) / maximum) * 100)}%` }} /></div><strong>{values[rating] || 0}</strong><small>{rating}</small></div>)}</div></section>
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }) : '—'
}

function answerRows(response) {
  const answers = response.answers
  return [
    ['Frequently used modules', [...(answers.frequentlyUsedModules || []), answers.otherModule].filter(Boolean).join(', ') || '—'],
    ['Most helpful feature', answers.mostHelpfulFeature || '—'],
    ['Technical problems encountered', typeof answers.encounteredIssues === 'boolean' ? (answers.encounteredIssues ? 'Yes' : 'No') : '—'],
    ['Issue description', answers.issueDescription || '—'],
    ['Requested features', answers.requestedFeatures || '—'],
    ['Visited the office', typeof answers.visitedOffice === 'boolean' ? (answers.visitedOffice ? 'Yes' : 'No') : '—'],
    ['Visit purpose', [...(answers.officeVisitPurpose || []), answers.otherVisitPurpose].filter(Boolean).join(', ') || '—'],
    ['Staff professionalism', answers.staffProfessionalismRating ? `${answers.staffProfessionalismRating}/5` : '—'],
    ['Service speed', answers.serviceSpeedRating ? `${answers.serviceSpeedRating}/5` : '—'],
    ['Information clarity', answers.informationClarityRating ? `${answers.informationClarityRating}/5` : '—'],
    ['Overall office rating', answers.overallOfficeRating ? `${answers.overallOfficeRating}/5` : '—'],
    ['Office suggestions', answers.officeSuggestions || '—'],
    ['Overall system satisfaction', answers.overallSatisfaction ? `${answers.overallSatisfaction}/5` : '—'],
    ['Would recommend', answers.recommendation ? answers.recommendation.toUpperCase() : '—'],
    ['What the user likes', answers.likedFeatures || '—'],
    ['Difficulties experienced', answers.experiencedDifficulties || '—'],
    ['Improvement suggestions', answers.improvementSuggestions || '—'],
  ]
}

function reportStats(responses, base = {}) {
  const distributions = { overall: [0, 0, 0, 0, 0, 0], usability: [0, 0, 0, 0, 0, 0], performance: [0, 0, 0, 0, 0, 0], accessibility: [0, 0, 0, 0, 0, 0], officeService: [0, 0, 0, 0, 0, 0] }
  let satisfactionTotal = 0
  let officeTotal = 0
  let officeRatings = 0
  let officeVisitors = 0
  const add = (distribution, value) => { if (Number.isInteger(value) && value >= 1 && value <= 5) distribution[value] += 1 }
  for (const response of responses) {
    const answers = response.answers
    add(distributions.overall, answers.overallSatisfaction)
    satisfactionTotal += answers.overallSatisfaction || 0
    for (const value of [answers.overallExperience, answers.navigation, answers.findInformation, answers.featureUsefulness]) add(distributions.usability, value)
    add(distributions.performance, answers.systemPerformance)
    add(distributions.accessibility, answers.accessibility)
    if (answers.visitedOffice) {
      officeVisitors += 1
      for (const value of [answers.staffProfessionalismRating, answers.serviceSpeedRating, answers.informationClarityRating, answers.overallOfficeRating]) {
        add(distributions.officeService, value)
        if (Number.isInteger(value)) { officeTotal += value; officeRatings += 1 }
      }
    }
  }
  return {
    ...base,
    totalRespondents: responses.length,
    completedSurveys: responses.length,
    averageSatisfaction: responses.length ? satisfactionTotal / responses.length : 0,
    officeVisitors,
    averageOfficeSatisfaction: officeRatings ? officeTotal / officeRatings : 0,
    distributions,
  }
}

function ResponseDetails({ sessionToken, id, onClose }) {
  const ref = useRef(null)
  const response = useQuery(api.userSatisfaction.responseById, id ? { sessionToken, id } : 'skip')
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement
    dialog?.showModal()
    return () => { if (dialog?.open) dialog.close(); previous?.focus?.({ preventScroll: true }) }
  }, [])
  const download = async () => {
    if (!response || downloading) return
    setDownloading(true); setError('')
    try { await downloadIndividualSurveyPdf(response) }
    catch (downloadError) { setError(userErrorMessage(downloadError, 'Unable to create the individual survey PDF.', 'admin.UserSatisfactionManagement')) }
    finally { setDownloading(false) }
  }
  return <dialog ref={ref} className="satisfaction-detail-dialog" aria-labelledby="satisfaction-detail-title" onCancel={event => { event.preventDefault(); onClose() }}>
    <header className="satisfaction-manager-dialog__header"><div><p className="satisfaction-manager-eyebrow">Individual response</p><h2 id="satisfaction-detail-title">Survey details</h2></div><button type="button" className="satisfaction-manager-icon-button" aria-label="Close details" onClick={onClose}><span className="material-symbols-outlined">close</span></button></header>
    {!response ? <div className="satisfaction-detail-loading"><IBACMILoader variant="compact" message="Loading survey response…" /></div> : <>
      <div className="satisfaction-detail-body">
        <section className="satisfaction-respondent-card"><div className="satisfaction-respondent-avatar"><span className="material-symbols-outlined">person</span></div><div><strong>{response.userName}</strong><span>{response.userId} · {response.userRole === 'admin' ? 'Administrator' : 'Student'}</span><small>Submitted {formatDate(response.submittedAt)} · Overall {response.overallRating}/5</small></div></section>
        <DetailsSection title="1 · System usability and experience" rows={[
          ['Overall experience', response.answers.overallExperience], ['Ease of navigation', response.answers.navigation], ['Finding information', response.answers.findInformation], ['System performance', response.answers.systemPerformance], ['Feature usefulness', response.answers.featureUsefulness], ['Device accessibility', response.answers.accessibility],
        ].map(([label, value]) => [label, value ? `${value}/5 · ${ratingLabels[value]}` : '—'])} />
        <DetailsSection title="2 · Features and functionality" rows={answerRows(response).slice(0, 5)} />
        <DetailsSection title="3 · Office visit and service" rows={answerRows(response).slice(5, 12)} />
        <DetailsSection title="4 · Overall feedback and recommendations" rows={answerRows(response).slice(12)} />
        {error && <p className="satisfaction-manager-error" role="alert">{error}</p>}
      </div>
      <footer className="satisfaction-manager-dialog__footer"><button type="button" className="satisfaction-manager-secondary" onClick={onClose}>Close</button><button type="button" className="satisfaction-manager-primary" disabled={downloading} onClick={() => void download()}><span className="material-symbols-outlined">download</span>{downloading ? 'Preparing PDF…' : 'Download individual PDF'}</button></footer>
    </>}
  </dialog>
}

function DetailsSection({ title, rows }) {
  return <section className="satisfaction-detail-section"><h3>{title}</h3><dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl></section>
}

export default function UserSatisfactionManagement({ sessionToken, onClose }) {
  const dialogRef = useRef(null)
  const convex = useConvex()
  const [search, setSearch] = useState('')
  const [userRole, setUserRole] = useState('all')
  const [rating, setRating] = useState(0)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [sort, setSort] = useState('newest')
  const [cursorHistory, setCursorHistory] = useState([null])
  const [pageIndex, setPageIndex] = useState(0)
  const [configOpen, setConfigOpen] = useState(false)
  const [detailId, setDetailId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const filtersKey = JSON.stringify([search, userRole, rating, startDate, endDate, sort])
  const previousFiltersKey = useRef(filtersKey)
  const summary = useQuery(api.userSatisfaction.adminSummary, sessionToken ? { sessionToken } : 'skip')
  const config = useQuery(api.userSatisfaction.getConfiguration, sessionToken ? { sessionToken } : 'skip')
  const page = useQuery(api.userSatisfaction.responses, sessionToken ? {
    sessionToken,
    paginationOpts: { numItems: 10, cursor: cursorHistory[pageIndex] ?? null },
    search, userRole, rating, startDate, endDate, sort,
  } : 'skip')
  const setAvailability = useMutation(api.userSatisfaction.setAvailability)
  const currentPage = pageIndex + 1

  useEffect(() => {
    const dialog = dialogRef.current
    const previous = document.activeElement
    dialog?.showModal()
    return () => { if (dialog?.open) dialog.close(); previous?.focus?.({ preventScroll: true }) }
  }, [])
  useEffect(() => {
    if (previousFiltersKey.current === filtersKey) return
    previousFiltersKey.current = filtersKey
    setCursorHistory([null])
    setPageIndex(0)
  }, [filtersKey])

  const nextPage = () => {
    if (!page || page.isDone) return
    setCursorHistory(history => [...history.slice(0, pageIndex + 1), page.continueCursor])
    setPageIndex(index => index + 1)
  }
  const previousPage = () => { if (pageIndex > 0) setPageIndex(index => index - 1) }
  const attempt = async action => {
    setBusy(true); setError(''); setMessage('')
    try { await action() }
    catch (operationError) { setError(userErrorMessage(operationError, 'Survey operation could not be completed.', 'admin.UserSatisfactionManagement')) }
    finally { setBusy(false) }
  }
  const toggleAvailability = (enabled, semester) => attempt(async () => {
    const result = await setAvailability({ sessionToken, isEnabled: enabled, ...(semester ? { semester } : {}) })
    setMessage(enabled
      ? `Survey enabled for ${result.schoolYear}, ${result.semester}.`
      : 'Survey availability disabled.')
  })

  const downloadReport = () => attempt(async () => {
    const allResponses = []
    let cursor = null
    let done = false
    while (!done) {
      const result = await convex.query(api.userSatisfaction.responses, {
        sessionToken,
        paginationOpts: { numItems: 10, cursor },
        search, userRole, rating, startDate, endDate, sort,
      })
      allResponses.push(...result.page)
      cursor = result.continueCursor
      done = result.isDone
    }
    await downloadSurveyReport(allResponses, reportStats(allResponses, summary || {
      completedSurveys: 0, pendingSurveys: 0, averageSatisfaction: 0, officeVisitors: 0,
      averageOfficeSatisfaction: 0, completionRate: 0, distributions: { overall: emptyChart, usability: emptyChart, performance: emptyChart, accessibility: emptyChart, officeService: emptyChart },
    }), { startDate, endDate })
    setMessage(`PDF report downloaded with ${allResponses.length} matching response${allResponses.length === 1 ? '' : 's'}.`)
  })

  const distributions = summary?.distributions || { overall: emptyChart, usability: emptyChart, performance: emptyChart, accessibility: emptyChart, officeService: emptyChart }
  const rate = Math.round((summary?.completionRate || 0) * 100)

  return <>
    <dialog ref={dialogRef} className="satisfaction-manager-dialog" aria-labelledby="satisfaction-manager-title" onCancel={event => { event.preventDefault(); onClose() }}>
      <header className="satisfaction-manager-header"><div><p className="satisfaction-manager-eyebrow">Administration · Feedback analytics</p><h1 id="satisfaction-manager-title">User Satisfaction</h1><p>Survey responses, service ratings, and recommendations from registered users.</p></div><button type="button" className="satisfaction-manager-close" aria-label="Close User Satisfaction" onClick={onClose}><span className="material-symbols-outlined">close</span></button></header>
      <div className="satisfaction-manager-body">
        {error && <p className="satisfaction-manager-error" role="alert">{error}</p>}{message && <p className="satisfaction-manager-notice" role="status">{message}</p>}
        <div className="satisfaction-manager-toolbar"><div><span className={`satisfaction-availability ${summary?.isEnabled ? 'is-open' : ''}`}><i />{summary?.isEnabled ? 'Survey open' : 'Survey closed'}</span><span className="satisfaction-manager-version">{summary?.schoolYear ? `${summary.schoolYear} · ${summary.semester}` : `Version ${summary?.surveyVersion || '—'}`}</span></div><div><button type="button" className="satisfaction-manager-secondary" disabled={!page || busy} onClick={() => void downloadReport()}><span className="material-symbols-outlined">picture_as_pdf</span>Download PDF</button><button type="button" className="satisfaction-manager-primary" onClick={() => setConfigOpen(true)}><span className="material-symbols-outlined">tune</span>Open Survey</button></div></div>

        <section className="satisfaction-stats-grid" aria-label="Survey statistics">
          <StatCard icon="groups" label="Total respondents" value={summary?.totalRespondents ?? '—'} detail="Completed responses" />
          <StatCard icon="task_alt" label="Completed surveys" value={summary?.completedSurveys ?? '—'} detail={`${rate}% completion rate`} tone="green" />
          <StatCard icon="pending_actions" label="Pending surveys" value={summary?.pendingSurveys ?? '—'} detail="Eligible users not yet complete" tone="blue" />
          <StatCard icon="star" label="Average satisfaction" value={summary?.averageSatisfaction ? `${summary.averageSatisfaction.toFixed(2)} / 5` : '—'} detail="Overall system rating" tone="gold" />
          <StatCard icon="location_on" label="Office visitors" value={summary?.officeVisitors ?? '—'} detail="Respondents who visited" tone="violet" />
          <StatCard icon="support_agent" label="Office service" value={summary?.averageOfficeSatisfaction ? `${summary.averageOfficeSatisfaction.toFixed(2)} / 5` : '—'} detail="Average office rating" tone="green" />
        </section>

        <section className="satisfaction-charts-grid" aria-label="Survey rating charts">
          <RatingChart title="Overall satisfaction" values={distributions.overall} />
          <RatingChart title="System usability" values={distributions.usability} />
          <RatingChart title="System performance" values={distributions.performance} />
          <RatingChart title="System accessibility" values={distributions.accessibility} />
          <RatingChart title="Office service ratings" values={distributions.officeService} />
          <section className="satisfaction-chart satisfaction-completion-chart"><div className="satisfaction-chart__heading"><h3>Survey completion rate</h3><span>{summary?.completedSurveys ?? 0} / {summary?.eligibleUsers ?? 0}</span></div><div className="satisfaction-completion-meter"><span style={{ width: `${rate}%` }} /></div><strong>{rate}%</strong><p>Active registered users who completed this survey version.</p></section>
        </section>

        <section className="satisfaction-response-section" aria-labelledby="satisfaction-responses-title"><header><div><h2 id="satisfaction-responses-title">Survey records</h2><p>{summary?.totalRespondents ?? 0} total submitted response{summary?.totalRespondents === 1 ? '' : 's'} · 10 per page</p></div><button type="button" className="satisfaction-manager-text" onClick={() => { setSearch(''); setUserRole('all'); setRating(0); setStartDate(''); setEndDate(''); setSort('newest') }}><span className="material-symbols-outlined">restart_alt</span>Reset filters</button></header>
          <div className="satisfaction-filters"><label><span>Search respondent</span><div className="satisfaction-search"><span className="material-symbols-outlined">search</span><input value={search} maxLength={100} placeholder="Name starts with…" onChange={event => setSearch(event.target.value)} /></div></label><label><span>User type</span><select value={userRole} onChange={event => setUserRole(event.target.value)}><option value="all">All user types</option><option value="student">Student</option><option value="admin">Administrator</option></select></label><label><span>Overall rating</span><select value={rating} onChange={event => setRating(Number(event.target.value))}><option value={0}>All ratings</option>{[5, 4, 3, 2, 1].map(value => <option value={value} key={value}>{value} · {ratingLabels[value]}</option>)}</select></label><label><span>From date</span><input type="date" value={startDate} onChange={event => setStartDate(event.target.value)} /></label><label><span>To date</span><input type="date" value={endDate} onChange={event => setEndDate(event.target.value)} /></label><label><span>Sort submissions</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label></div>
          <div className="satisfaction-table-wrap"><table className="satisfaction-table"><thead><tr><th>No.</th><th>Respondent</th><th>User ID</th><th>User type</th><th>Submitted</th><th>Rating</th><th>Office visit</th><th>Action</th></tr></thead><tbody>
            {!page && <tr><td colSpan={8} className="satisfaction-table-state"><IBACMILoader variant="compact" message="Loading survey responses…" /></td></tr>}
            {page?.page.length === 0 && <tr><td colSpan={8} className="satisfaction-table-state"><span className="material-symbols-outlined">inbox</span><strong>No survey responses found</strong><small>Try changing or clearing your filters.</small></td></tr>}
            {page?.page.map((response, index) => <tr key={response._id}><td>{(currentPage - 1) * 10 + index + 1}</td><td><strong>{response.userName}</strong><small>{response.completionStatus === 'completed' ? 'Completed' : 'Draft'}</small></td><td>{response.userId}</td><td><span className="satisfaction-role-pill">{response.userRole === 'admin' ? 'Administrator' : 'Student'}</span></td><td>{formatDate(response.submittedAt)}</td><td><span className="satisfaction-rating-pill"><span className="material-symbols-outlined">star</span>{response.overallRating}/5</span></td><td>{response.visitedOffice ? <span className="satisfaction-office-pill is-yes">Yes</span> : <span className="satisfaction-office-pill">No</span>}</td><td><button type="button" className="satisfaction-view-button" onClick={() => setDetailId(response._id)}><span className="material-symbols-outlined">visibility</span>View details</button></td></tr>)}
          </tbody></table></div>
          <footer className="satisfaction-table-footer"><span>Page {currentPage} · {page?.page.length || 0} response{page?.page.length === 1 ? '' : 's'} shown</span><div><button type="button" className="satisfaction-page-button" disabled={pageIndex === 0} aria-label="Previous page" onClick={previousPage}><span className="material-symbols-outlined">chevron_left</span>Previous</button><button type="button" className="satisfaction-page-button" disabled={!page || page.isDone} aria-label="Next page" onClick={nextPage}>Next<span className="material-symbols-outlined">chevron_right</span></button></div></footer>
        </section>
      </div>
      <footer className="satisfaction-manager-footer"><span>Response access is restricted to signed-in administrators.</span><button type="button" className="satisfaction-manager-secondary" onClick={onClose}>Close</button></footer>

      {detailId && <ResponseDetails key={detailId} sessionToken={sessionToken} id={detailId} onClose={() => setDetailId(null)} />}
      {configOpen && <SurveyConfigurationDialog config={config} summary={summary} busy={busy} onToggle={toggleAvailability} onClose={() => setConfigOpen(false)} />}
    </dialog>
  </>
}

function SurveyConfigurationDialog({ config, summary, busy, onToggle, onClose }) {
  const ref = useRef(null)
  const [choosingSemester, setChoosingSemester] = useState(false)
  const [selectedSemester, setSelectedSemester] = useState('')
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => { if (dialog?.open) dialog.close() } }, [])
  const beginEnable = () => {
    const savedSemester = config?.schoolYear === config?.currentSchoolYear ? config.semester : ''
    setSelectedSemester(savedSemester || '')
    setChoosingSemester(true)
  }
  return <dialog ref={ref} className="satisfaction-config-dialog" aria-labelledby="satisfaction-config-title" onCancel={event => { event.preventDefault(); onClose() }}>
    <header className="satisfaction-manager-dialog__header"><div><p className="satisfaction-manager-eyebrow">Survey configuration</p><h2 id="satisfaction-config-title">Open Survey</h2></div><button type="button" className="satisfaction-manager-icon-button" aria-label="Close survey settings" onClick={onClose}><span className="material-symbols-outlined">close</span></button></header>
    {!config ? <div className="satisfaction-detail-loading"><IBACMILoader variant="compact" message="Loading survey configuration…" /></div> : <div className="satisfaction-config-body">
      <section className="satisfaction-config-status"><div><span className={`satisfaction-availability ${config.isEnabled ? 'is-open' : ''}`}><i />{config.isEnabled ? 'Survey available to users' : 'Survey currently disabled'}</span><p>{config.schoolYear && config.semester ? `${config.schoolYear} · ${config.semester}` : `Version ${config.surveyVersion}`} · {summary?.completedSurveys ?? 0} completed · {summary?.pendingSurveys ?? 0} pending</p></div><button type="button" className={config.isEnabled ? 'satisfaction-manager-secondary' : 'satisfaction-manager-primary'} disabled={busy} onClick={() => config.isEnabled ? void onToggle(false) : beginEnable()}>{busy ? 'Saving…' : config.isEnabled ? 'Disable survey' : 'Enable survey'}</button></section>
      {!config.isEnabled && choosingSemester && <section className="satisfaction-semester-picker" aria-labelledby="satisfaction-semester-title"><div><p className="satisfaction-manager-eyebrow">New survey period</p><h3 id="satisfaction-semester-title">Choose a semester</h3><p>Academic year is set automatically to <strong>{config.currentSchoolYear}</strong>.</p></div><div className="satisfaction-semester-options"><label className={selectedSemester === '1st Semester' ? 'is-selected' : ''}><input type="radio" name="survey-semester" value="1st Semester" checked={selectedSemester === '1st Semester'} onChange={event => setSelectedSemester(event.target.value)} /><span><strong>1st Semester</strong><small>First semester survey period</small></span></label><label className={selectedSemester === '2nd Semester' ? 'is-selected' : ''}><input type="radio" name="survey-semester" value="2nd Semester" checked={selectedSemester === '2nd Semester'} onChange={event => setSelectedSemester(event.target.value)} /><span><strong>2nd Semester</strong><small>Second semester survey period</small></span></label></div><div className="satisfaction-semester-actions"><button type="button" className="satisfaction-manager-secondary" disabled={busy} onClick={() => setChoosingSemester(false)}>Cancel</button><button type="button" className="satisfaction-manager-primary" disabled={busy || !selectedSemester} onClick={() => void onToggle(true, selectedSemester)}>{busy ? 'Enabling…' : 'Enable survey'}</button></div></section>}
      <div className="satisfaction-config-warning"><span className="material-symbols-outlined">info</span>Existing saved progress is preserved when the survey is disabled. Users cannot submit until it is enabled again.</div><h3>Questionnaire preview</h3><div className="satisfaction-config-sections">{config.sections.map((section, index) => <article key={section.title}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{section.title}</strong><ul>{section.questions.map(question => <li key={question}>{question}</li>)}</ul></div></article>)}</div><div className="satisfaction-config-note"><strong>Survey access</strong><p>All active student and administrator accounts can submit one response per survey version. Signed-in users can save a draft and return later.</p></div>
    </div>}
    <footer className="satisfaction-manager-dialog__footer"><button type="button" className="satisfaction-manager-secondary" onClick={onClose}>Done</button></footer>
  </dialog>
}
