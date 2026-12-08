import { useEffect, useRef, useState } from 'react'
import './user-guide.css'

const studentSteps = [
  {
    title: 'Search for your student record',
    description: 'On the landing page, use the Grantee Records search box. Enter your School ID, batch number, or last name, then review the latest matching record. Use Reset to clear the search.',
    tip: 'If you cannot find your record, check the spelling and ID, then contact the Scholarship Office for help.',
  },
  {
    title: 'Create your student account',
    description: 'Select Login, choose that you do not have an account, and confirm that your name appears in the official grantee list. Enter your email, School ID, phone number, and a password to register.',
    tip: 'Registration is available only for School IDs listed in the official grantee records. Keep your email and phone number current.',
  },
  {
    title: 'Sign in and complete Student Information',
    description: 'Sign in with your registered email or School ID. Complete every required profile field with information that matches your official documents, then select Save Student Information.',
    tip: 'Review your answers carefully. Some submitted profile fields may be locked until a new academic year opens.',
  },
  {
    title: 'Upload your School ID or valid ID as a PDF',
    description: 'In Student Information, upload a clear PDF of your School ID or another valid ID accepted by the Scholarship Office. Follow the upload instructions shown in your account; the School ID sample format asks for colored front and back copies, three clear specimen signatures, and your Batch No. on the same page.',
    tip: 'Student ID uploads accept PDF files up to 5 MB. The upload control is available when your account has an active school-year submission.',
  },
  {
    title: 'Reset a forgotten password',
    description: 'Open Login, select Forgot Password, and enter the registered email address or School ID together with the registered phone number. Verify the OTP, then enter and confirm a new password.',
    tip: 'Your new password needs at least 8 characters, a letter, a number, and a special character.',
  },
]

const applicantSteps = [
  {
    title: 'Open the application form',
    description: 'Start from the UniFAST Portal section on the landing page. When applications are open, select Apply and choose No when asked whether you are already a grantee.',
    tip: 'The application form is available only during an application period announced by the Scholarship Office.',
  },
  {
    title: 'Complete each application step',
    description: 'Fill in Student Information, Parent Information, Permanent Address, and Additional Information, then complete Required Documents and Review & Submit. Follow the stepper and complete every required field before moving forward.',
    tip: 'Use the Back and Next controls to review your answers. Provide accurate information that matches your documents.',
  },
  {
    title: 'Upload the required PDF documents',
    description: 'Upload a PSA Birth Certificate PDF and a School ID or valid ID PDF. Add the Certificate of Registration, PWD ID, or 4Ps ID when applicable.',
    tip: 'Each application PDF must be valid and no larger than 10 MB. Check the document labels to see which files are required or optional.',
  },
  {
    title: 'Review and submit your application',
    description: 'Check the application summary and selected documents. Confirm the certification that your information is true and accurate, then select Submit Application.',
    tip: 'Wait for the success message before closing the form. Contact the Scholarship Office if the submission reports an error.',
  },
  {
    title: 'Check for application results',
    description: 'Wait for results and announcements from the Scholarship Office. Updates are posted on the official Facebook page, Iba College of Mindanao Inc. - Scholarship Office. When grantee records are published, you can also search them in the landing page Grantee Records section.',
    tip: 'Submitting an application does not guarantee approval. Follow official Scholarship Office announcements for the latest status.',
  },
]

function GuideSteps({ steps }) {
  return <ol className="user-guide-steps">{steps.map((step, index) => (
    <li className="user-guide-step" key={step.title}>
      <span className="user-guide-step__number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
      <div className="user-guide-step__content">
        <h3>{step.title}</h3>
        <p>{step.description}</p>
        <aside><span className="material-symbols-outlined" aria-hidden="true">tips_and_updates</span>{step.tip}</aside>
      </div>
    </li>
  ))}</ol>
}

export default function UserGuideModal({ onClose }) {
  const dialogRef = useRef(null)
  const [activeGuide, setActiveGuide] = useState('student')

  useEffect(() => {
    const dialog = dialogRef.current
    const previous = document.activeElement
    const previousOverflow = document.body.style.overflow
    dialog?.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      if (dialog?.open) dialog.close()
      document.body.style.overflow = previousOverflow
      previous?.focus?.({ preventScroll: true })
    }
  }, [])

  const isStudentGuide = activeGuide === 'student'
  return <dialog ref={dialogRef} className="user-guide-dialog" aria-labelledby="user-guide-title" onCancel={event => { event.preventDefault(); onClose() }}>
    <header className="user-guide-header">
      <div className="user-guide-header__icon"><span className="material-symbols-outlined" aria-hidden="true">menu_book</span></div>
      <div><p className="user-guide-eyebrow">IBACMI Scholarship Office</p><h2 id="user-guide-title">Portal Guides</h2><p>Follow these steps to use the student and applicant services.</p></div>
      <button className="user-guide-close" type="button" aria-label="Close guides" onClick={onClose}><span className="material-symbols-outlined">close</span></button>
    </header>
    <nav className="user-guide-tabs" aria-label="Choose a guide">
      <button type="button" className={isStudentGuide ? 'is-active' : ''} aria-pressed={isStudentGuide} onClick={() => setActiveGuide('student')}><span className="material-symbols-outlined" aria-hidden="true">school</span>Students Guide</button>
      <button type="button" className={!isStudentGuide ? 'is-active' : ''} aria-pressed={!isStudentGuide} onClick={() => setActiveGuide('applicant')}><span className="material-symbols-outlined" aria-hidden="true">assignment</span>Applicants Guide</button>
    </nav>
    <div className="user-guide-body" key={activeGuide}>
      <div className="user-guide-intro"><span>{isStudentGuide ? 'EXISTING GRANTEES' : 'NEW APPLICANTS'}</span><h3>{isStudentGuide ? 'Student guide' : 'Applicant guide'}</h3><p>{isStudentGuide ? 'Search your record, set up your account, and finish your student profile.' : 'Complete your application, upload documents, and find out where results are announced.'}</p></div>
      <GuideSteps steps={isStudentGuide ? studentSteps : applicantSteps} />
    </div>
    <footer className="user-guide-footer"><span><span className="material-symbols-outlined" aria-hidden="true">info</span>Use official information and clear, readable documents.</span><button type="button" onClick={onClose}>Done</button></footer>
  </dialog>
}
