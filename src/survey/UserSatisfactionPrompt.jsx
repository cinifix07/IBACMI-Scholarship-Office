import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery } from '../errors/convex.js'
import { api } from '../../convex/_generated/api'
import './user-satisfaction.css'

const adminModuleOptions = [
  'Dashboard', 'Grantee Records', 'UniFAST Portal', 'Billing Management', 'Form 2 List',
  'Student Support', 'User Management', 'Documentation',
]
const studentModuleOptions = [
  'UniFAST Student Portal', 'Student Information', 'School ID Upload', 'Student Support Inbox',
]
const visitOptions = ['Inquiry', 'Document Submission', 'Scholarship Assistance', 'Follow-up / Status Verification', 'Releasing / Claiming', 'Technical Assistance']
const systemRatings = [
  ['overallExperience', 'Overall experience'],
  ['navigation', 'Ease of navigation'],
  ['findInformation', 'Finding information and features'],
  ['systemPerformance', 'System loading and performance'],
  ['featureUsefulness', 'Usefulness of system features'],
  ['accessibility', 'Accessibility on your device'],
]
const officeRatings = [
  ['staffProfessionalismRating', 'Staff friendliness and professionalism'],
  ['serviceSpeedRating', 'Speed of service'],
  ['informationClarityRating', 'Clarity of information provided'],
  ['overallOfficeRating', 'Overall office experience'],
]
const emptyAnswers = {
  overallExperience: 0, navigation: 0, findInformation: 0, systemPerformance: 0, featureUsefulness: 0, accessibility: 0,
  frequentlyUsedModules: [], otherModule: '', mostHelpfulFeature: '', encounteredIssues: undefined, issueDescription: '', requestedFeatures: '',
  visitedOffice: undefined, officeVisitPurpose: [], otherVisitPurpose: '', staffProfessionalismRating: 0, serviceSpeedRating: 0,
  informationClarityRating: 0, overallOfficeRating: 0, officeSuggestions: '', overallSatisfaction: 0, recommendation: '',
  likedFeatures: '', experiencedDifficulties: '', improvementSuggestions: '',
}
const sections = ['User information', 'System usability', 'Features and functionality', 'Office visit', 'Overall feedback']

function RatingQuestion({ name, label, value, onChange }) {
  return <fieldset className="satisfaction-question satisfaction-rating-question">
    <legend>{label}</legend>
    <div className="satisfaction-rating-options" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map(rating => <button key={rating} type="button" aria-pressed={value === rating} className={value === rating ? 'is-selected' : ''} onClick={() => onChange(name, rating)}>
        <strong>{rating}</strong><span>{rating === 1 ? 'Very dissatisfied' : rating === 2 ? 'Dissatisfied' : rating === 3 ? 'Neutral' : rating === 4 ? 'Satisfied' : 'Very satisfied'}</span>
      </button>)}
    </div>
  </fieldset>
}

function ChoiceQuestion({ label, value, onChange, choices }) {
  return <fieldset className="satisfaction-question">
    <legend>{label}</legend>
    <div className="satisfaction-choice-options" role="group" aria-label={label}>
      {choices.map(choice => <button key={choice.value} type="button" aria-pressed={value === choice.value} className={value === choice.value ? 'is-selected' : ''} onClick={() => onChange(choice.value)}>{choice.label}</button>)}
    </div>
  </fieldset>
}

function TextAnswer({ label, value, onChange, placeholder = 'Share your feedback (optional)', maxLength = 2000 }) {
  return <label className="satisfaction-question satisfaction-text-question"><span>{label}</span><textarea value={value || ''} maxLength={maxLength} rows={3} placeholder={placeholder} onChange={event => onChange(event.target.value)} /></label>
}

export default function UserSatisfactionPrompt({ sessionToken, userRole }) {
  const status = useQuery(api.userSatisfaction.myStatus, sessionToken ? { sessionToken } : 'skip')
  const saveProgress = useMutation(api.userSatisfaction.saveProgress)
  const submitSurvey = useMutation(api.userSatisfaction.submit)
  const [isOpen, setIsOpen] = useState(false)
  const [answers, setAnswers] = useState(emptyAnswers)
  const [step, setStep] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [saveMessage, setSaveMessage] = useState('')
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)
  const hydratedKey = useRef('')
  const progressRevision = useRef(0)
  const dialogRef = useRef(null)
  const isSurveyEnabled = status?.isEnabled ?? false
  const effectiveRole = userRole || status?.identity?.userRole
  const moduleOptions = effectiveRole === 'student' ? studentModuleOptions : adminModuleOptions
  const requirementsMet = useMemo(() => [
    answers.overallSatisfaction >= 1,
    ['yes', 'no', 'maybe'].includes(answers.recommendation),
  ], [answers.overallSatisfaction, answers.recommendation])

  useEffect(() => {
    if (!status?.identity) return
    let autoOpenTimer
    const hydrationId = `${status.identity.userId}:${status.surveyVersion}`
    if (hydratedKey.current === hydrationId) return undefined
    hydratedKey.current = hydrationId
    const saved = status.survey
    setAnswers({
      ...emptyAnswers,
      ...(saved?.answers || {}),
      frequentlyUsedModules: (saved?.answers?.frequentlyUsedModules || []).filter(option => (
        (status.identity.userRole === 'student' ? studentModuleOptions : adminModuleOptions).includes(option)
      )),
    })
    setStep(saved?.progressStep ?? 0)
    const isComplete = saved?.completionStatus === 'completed'
    setComplete(isComplete)
    if (!isComplete && status.isEnabled) {
      let dismissed = false
      try { dismissed = sessionStorage.getItem(`ibacmi.survey.dismissed.${hydrationId}`) === '1' } catch { /* Continue without browser storage. */ }
      if (!dismissed) autoOpenTimer = window.setTimeout(() => setIsOpen(true), 0)
    }
    return () => window.clearTimeout(autoOpenTimer)
  }, [status])

  useEffect(() => {
    if (!isOpen || !dirty || complete || saving || !status?.isEnabled) return undefined
    const timer = window.setTimeout(async () => {
      const revision = progressRevision.current
      setSaving(true)
      try {
        await saveProgress({ sessionToken, answers, progressStep: step })
        if (revision === progressRevision.current) setDirty(false)
        setSaveMessage('Progress saved')
      } catch (saveError) {
        setError(saveError?.message || 'Your progress could not be saved. Please try again.')
      } finally {
        setSaving(false)
      }
    }, 900)
    return () => window.clearTimeout(timer)
  }, [isOpen, dirty, complete, saving, status?.isEnabled, sessionToken, answers, step, saveProgress])

  useEffect(() => {
    if (!isOpen) return undefined
    const dialog = dialogRef.current
    const previous = document.activeElement
    dialog?.showModal()
    return () => {
      if (dialog?.open) dialog.close()
      previous?.focus?.({ preventScroll: true })
    }
  }, [isOpen])

  const setAnswer = (field, value) => {
    progressRevision.current += 1
    setAnswers(current => ({ ...current, [field]: value }))
    setDirty(true)
    setSaveMessage('')
    setError('')
  }

  const persistProgress = async (progressStep = step, answerSnapshot = answers, force = false) => {
    if (!status?.isEnabled || complete || (!dirty && !force)) return true
    const revision = progressRevision.current
    setSaving(true)
    try {
      await saveProgress({ sessionToken, answers: answerSnapshot, progressStep })
      if (revision === progressRevision.current) setDirty(false)
      setSaveMessage('Progress saved')
      return true
    } catch (saveError) {
      setError(saveError?.message || 'Your progress could not be saved. Please try again.')
      return false
    } finally {
      setSaving(false)
    }
  }

  async function closeSurvey() {
    const saved = await persistProgress()
    if (!saved) return
    const key = `${status?.identity?.userId}:${status?.surveyVersion}`
    try { sessionStorage.setItem(`ibacmi.survey.dismissed.${key}`, '1') } catch { /* Dismiss for this view only. */ }
    setIsOpen(false)
  }

  const openSurvey = () => {
    setError('')
    setIsOpen(true)
  }

  const validateStep = stepToCheck => {
    if (stepToCheck === 1) {
      const missing = systemRatings.find(([field]) => !Number.isInteger(answers[field]) || answers[field] < 1 || answers[field] > 5)
      if (missing) return 'Please rate each system experience question before continuing.'
    }
    if (stepToCheck === 2) {
      if (!answers.frequentlyUsedModules.length && !answers.otherModule.trim()) return 'Select or describe a feature you use.'
      if (typeof answers.encounteredIssues !== 'boolean') return 'Please answer whether you encountered a technical issue.'
      if (answers.encounteredIssues && !answers.issueDescription.trim()) return 'Please describe the technical issue.'
    }
    if (stepToCheck === 3 && answers.visitedOffice === undefined) return 'Please answer whether you have visited our office.'
    if (stepToCheck === 3 && answers.visitedOffice) {
      if (!answers.officeVisitPurpose.length && !answers.otherVisitPurpose.trim()) return 'Select or describe the purpose of your office visit.'
      if (officeRatings.some(([field]) => !Number.isInteger(answers[field]) || answers[field] < 1 || answers[field] > 5)) return 'Please complete all office visit ratings.'
    }
    if (stepToCheck === 4 && (!Number.isInteger(answers.overallSatisfaction) || answers.overallSatisfaction < 1 || !['yes', 'no', 'maybe'].includes(answers.recommendation))) return 'Complete the overall satisfaction and recommendation questions.'
    return ''
  }

  const nextStep = async () => {
    const validationMessage = validateStep(step)
    if (validationMessage) { setError(validationMessage); return }
    const next = step === 2 && answers.visitedOffice === false ? 4 : Math.min(4, step + 1)
    setStep(next)
    progressRevision.current += 1
    setDirty(true)
    setError('')
    await persistProgress(next, answers, true)
  }

  const previousStep = async () => {
    const previous = step === 4 && answers.visitedOffice === false ? 2 : Math.max(0, step - 1)
    setStep(previous)
    progressRevision.current += 1
    setDirty(true)
    await persistProgress(previous, answers, true)
  }

  const submit = async () => {
    const validationMessage = [1, 2, 3, 4].map(validateStep).find(Boolean)
    if (validationMessage) { setError(validationMessage); return }
    setSubmitting(true)
    setError('')
    try {
      await submitSurvey({ sessionToken, answers })
      setComplete(true)
      setDirty(false)
      setSaveMessage('')
    } catch (submitError) {
      setError(submitError?.message || 'Your survey could not be submitted. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const toggleChoice = (field, value) => {
    const selected = answers[field]
    setAnswer(field, selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value])
  }

  if (!sessionToken) return null

  return <>
    <button className={`satisfaction-launcher${effectiveRole === 'student' ? ' satisfaction-launcher--student' : ''}${complete ? ' is-complete' : ''}`} type="button" onClick={openSurvey} disabled={!status} aria-haspopup="dialog">
      <span className="material-symbols-outlined" aria-hidden="true">{complete ? 'task_alt' : 'rate_review'}</span>
      <span>{complete ? 'Feedback Submitted' : 'Survey Feedback'}</span>
      {!complete && isSurveyEnabled && <span className="satisfaction-launcher__dot" aria-hidden="true" />}
    </button>

    {isOpen && <dialog ref={dialogRef} className={`satisfaction-dialog${effectiveRole === 'student' && !isSurveyEnabled ? ' satisfaction-dialog--student-closed' : ''}`} aria-labelledby="satisfaction-title" onCancel={event => { event.preventDefault(); void closeSurvey() }}>
      <header className="satisfaction-header">
        <div className="satisfaction-brand"><span className="material-symbols-outlined" aria-hidden="true">school</span><div><strong>IBACMI Scholarship Office</strong><span>User experience feedback</span></div></div>
        <button className="satisfaction-close" type="button" aria-label="Save and close survey" onClick={() => void closeSurvey()}><span className="material-symbols-outlined">close</span></button>
      </header>

      {complete ? <section className="satisfaction-thankyou"><span className="material-symbols-outlined" aria-hidden="true">task_alt</span><p className="satisfaction-eyebrow">Feedback received</p><h2 id="satisfaction-title">Thank you for sharing</h2><p>Thank you for taking the time to share your feedback. Your responses will help us improve our services and provide a better user experience.</p><button type="button" className="satisfaction-primary" onClick={() => setIsOpen(false)}>Done</button></section>
          : !isSurveyEnabled ? <section className={`satisfaction-thankyou${effectiveRole === 'student' ? ' satisfaction-thankyou--closed' : ''}`}><span className="material-symbols-outlined" aria-hidden="true">event_busy</span><p className="satisfaction-eyebrow">Survey status</p><h2 id="satisfaction-title">Survey is currently closed</h2><p>Your saved progress will be available when the survey opens again.</p><button type="button" className="satisfaction-primary" onClick={() => void closeSurvey()}>Close</button></section>
          : <>
            <div className="satisfaction-titlebar"><p className="satisfaction-eyebrow">User satisfaction survey</p><h2 id="satisfaction-title">Help us improve your experience</h2><p>Share feedback about the web system and your visit to the Scholarship Office.</p></div>
            <div className="satisfaction-progress"><div className="satisfaction-progress__labels"><span>Step {step + 1} of 5</span><span>{sections[step]}</span></div><div className="satisfaction-progress__track"><span style={{ width: `${((step + 1) / 5) * 100}%` }} /></div><div className="satisfaction-step-dots">{sections.map((section, index) => <span key={section} className={index <= step ? 'is-current' : ''} aria-label={`Step ${index + 1}: ${section}`} />)}</div></div>

            <main className="satisfaction-content" key={step}>
              {step === 0 && <section className="satisfaction-panel"><h3>About you</h3><p className="satisfaction-panel__intro">We filled this in from your signed-in account.</p><div className="satisfaction-profile-grid"><div><span>Full name</span><strong>{status?.identity.userName || '—'}</strong></div><div><span>User ID</span><strong>{status?.identity.userId || '—'}</strong></div><div><span>User type</span><strong>{status?.identity.userRole === 'admin' ? 'Administrator' : 'Student'}</strong></div><div><span>Survey date</span><strong>{new Date().toLocaleDateString('en-PH', { dateStyle: 'long' })}</strong></div></div><div className="satisfaction-privacy"><span className="material-symbols-outlined" aria-hidden="true">verified_user</span>Your answers are linked to your account and can only be reviewed by authorized administrators.</div></section>}

              {step === 1 && <section className="satisfaction-panel"><h3>System usability and experience</h3><p className="satisfaction-panel__intro">Rate each statement from 1 (Very dissatisfied) to 5 (Very satisfied).</p>{systemRatings.map(([field, label]) => <RatingQuestion key={field} name={field} label={label} value={answers[field]} onChange={setAnswer} />)}</section>}

              {step === 2 && <section className="satisfaction-panel"><h3>Features and functionality</h3><p className="satisfaction-panel__intro">Tell us which parts of the system help with your work.</p><fieldset className="satisfaction-question"><legend>Which features or modules do you frequently use?</legend><div className="satisfaction-module-grid">{moduleOptions.map(option => <label key={option} className={answers.frequentlyUsedModules.includes(option) ? 'is-selected' : ''}><input type="checkbox" checked={answers.frequentlyUsedModules.includes(option)} onChange={() => toggleChoice('frequentlyUsedModules', option)} />{option}</label>)}</div><input className="satisfaction-inline-input" maxLength={100} placeholder="Other feature (optional)" value={answers.otherModule} onChange={event => setAnswer('otherModule', event.target.value)} /></fieldset><TextAnswer label="Which feature do you find most helpful?" value={answers.mostHelpfulFeature} onChange={value => setAnswer('mostHelpfulFeature', value)} /><ChoiceQuestion label="Have you encountered any errors, bugs, or technical problems?" value={answers.encounteredIssues} onChange={value => setAnswer('encounteredIssues', value)} choices={[{ value: true, label: 'Yes' }, { value: false, label: 'No' }]} />{answers.encounteredIssues && <TextAnswer label="Please describe the issue" value={answers.issueDescription} onChange={value => setAnswer('issueDescription', value)} placeholder="Describe what happened and where it occurred" />}<TextAnswer label="What additional features would you like us to implement?" value={answers.requestedFeatures} onChange={value => setAnswer('requestedFeatures', value)} /></section>}

              {step === 3 && <section className="satisfaction-panel"><h3>Office visit and service</h3><p className="satisfaction-panel__intro">If you have visited us in person, please rate your experience.</p><ChoiceQuestion label="Have you visited our office in person?" value={answers.visitedOffice} onChange={value => setAnswer('visitedOffice', value)} choices={[{ value: true, label: 'Yes, I have' }, { value: false, label: 'No, I have not' }]} />{answers.visitedOffice && <><fieldset className="satisfaction-question"><legend>What was the purpose of your visit?</legend><div className="satisfaction-module-grid">{visitOptions.map(option => <label key={option} className={answers.officeVisitPurpose.includes(option) ? 'is-selected' : ''}><input type="checkbox" checked={answers.officeVisitPurpose.includes(option)} onChange={() => toggleChoice('officeVisitPurpose', option)} />{option}</label>)}</div><input className="satisfaction-inline-input" maxLength={200} placeholder="Other purpose (optional)" value={answers.otherVisitPurpose} onChange={event => setAnswer('otherVisitPurpose', event.target.value)} /></fieldset>{officeRatings.map(([field, label]) => <RatingQuestion key={field} name={field} label={label} value={answers[field]} onChange={setAnswer} />)}<TextAnswer label="How can we improve our office services?" value={answers.officeSuggestions} onChange={value => setAnswer('officeSuggestions', value)} /></>}</section>}

              {step === 4 && <section className="satisfaction-panel"><h3>Overall feedback</h3><p className="satisfaction-panel__intro">A few final questions help us understand what matters most.</p><RatingQuestion name="overallSatisfaction" label="Overall, how satisfied are you with our web-based system?" value={answers.overallSatisfaction} onChange={setAnswer} /><ChoiceQuestion label="Would you recommend this system to other users?" value={answers.recommendation} onChange={value => setAnswer('recommendation', value)} choices={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'maybe', label: 'Maybe' }]} /><TextAnswer label="What do you like most about our system?" value={answers.likedFeatures} onChange={value => setAnswer('likedFeatures', value)} /><TextAnswer label="What problems or difficulties have you experienced?" value={answers.experiencedDifficulties} onChange={value => setAnswer('experiencedDifficulties', value)} /><TextAnswer label="What recommendations can you give to improve our system?" value={answers.improvementSuggestions} onChange={value => setAnswer('improvementSuggestions', value)} /></section>}
            </main>

            <div className="satisfaction-feedback" aria-live="polite">{error && <p className="satisfaction-error" role="alert">{error}</p>}{saveMessage && <p className="satisfaction-saved"><span className="material-symbols-outlined" aria-hidden="true">cloud_done</span>{saveMessage}</p>}</div>
            <footer className="satisfaction-actions"><button type="button" className="satisfaction-secondary satisfaction-save" disabled={saving || submitting || !dirty} onClick={() => void persistProgress()}>{saving ? 'Saving…' : 'Save progress'}</button><div className="satisfaction-actions__nav">{step > 0 && <button type="button" className="satisfaction-secondary" disabled={saving || submitting} onClick={() => void previousStep()}><span className="material-symbols-outlined" aria-hidden="true">arrow_back</span>Previous</button>}{step < 4 ? <button type="button" className="satisfaction-primary" disabled={saving || submitting} onClick={() => void nextStep()}>Next<span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span></button> : <button type="button" className="satisfaction-primary" disabled={saving || submitting || !requirementsMet.every(Boolean)} onClick={() => void submit()}>{submitting ? 'Submitting…' : 'Submit survey'}<span className="material-symbols-outlined" aria-hidden="true">check</span></button>}</div></footer>
          </>}
    </dialog>}
  </>
}
