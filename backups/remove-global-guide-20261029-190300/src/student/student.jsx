import { logSanitizedError } from '../errors/errorBus.js'
import { userErrorMessage } from '../errors/errorBus.js'
import { uploadWithProgress } from '../components/transfer.js'
import IBACMILoader from '../components/IBACMILoader.jsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery } from '../errors/convex.js'
import { api } from '../../convex/_generated/api'
import sampleSchoolIdFormat from '../assets/samp.jpg'
import StudentInbox from './StudentInbox.jsx'
import './student.css'
import ProfileCompletion from './ProfileCompletion.jsx'
import { selectStudentRecord } from '../../convex/studentProfileRules'
import { useGuideBridge } from '../guide/GuideContext.js'

const defaultConvexUrl = 'https://ideal-crane-292.convex.cloud'
const activeConvexUrl = import.meta.env.VITE_CONVEX_URL || defaultConvexUrl
const convexSiteUrl = (
  import.meta.env.VITE_CONVEX_SITE_URL ||
  activeConvexUrl.replace(/\.convex\.cloud\/?$/i, '.convex.site')
).replace(/\/+$/, '')

const initialForm = {
  tesAwardNo: '',
  studentId: '',
  batchNo: '',
  status: '',
  semester: '',
  schoolYear: '',
}

function StudentPdfPreview({ url }) {
  const containerRef = useRef(null)
  const [containerWidth, setContainerWidth] = useState(0)
  const [previewError, setPreviewError] = useState('')
  const [isRendering, setIsRendering] = useState(true)
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    const container = containerRef.current

    if (!container) return undefined

    const updateWidth = () => setContainerWidth(Math.floor(container.clientWidth))
    updateWidth()

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth)
      return () => window.removeEventListener('resize', updateWidth)
    }

    const resizeObserver = new ResizeObserver(updateWidth)
    resizeObserver.observe(container)

    return () => resizeObserver.disconnect()
  }, [])

  useEffect(() => {
    const container = containerRef.current

    if (!container || !url || !containerWidth) return undefined

    let cancelled = false
    let loadingTask
    let renderTask

    const renderPdf = async () => {
      setPreviewError('')
      setIsRendering(true)
      container.replaceChildren()
      container.setAttribute('aria-busy', 'true')

      try {
        const [{ getDocument, GlobalWorkerOptions }, { default: pdfWorkerUrl }] =
          await Promise.all([
            import('pdfjs-dist/legacy/build/pdf.mjs'),
            import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
          ])

        if (cancelled) return

        GlobalWorkerOptions.workerSrc = pdfWorkerUrl
        const response = await fetch(url, { mode: 'cors' })

        if (!response.ok) {
          throw new Error(`Unable to download PDF (${response.status}).`)
        }

        const pdfData = new Uint8Array(await response.arrayBuffer())

        if (cancelled) return
        if (!pdfData.length) throw new Error('The uploaded PDF is empty.')

        loadingTask = getDocument({
          data: pdfData,
          disableAutoFetch: true,
          disableRange: true,
          disableStream: true,
        })
        const pdf = await loadingTask.promise

        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (cancelled) return

          const page = await pdf.getPage(pageNumber)
          const initialViewport = page.getViewport({ scale: 1 })
          const scale = containerWidth / initialViewport.width
          const viewport = page.getViewport({ scale })
          const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
          const canvas = document.createElement('canvas')

          canvas.className = 'student-id-preview__page'
          canvas.setAttribute('aria-label', `Uploaded School ID page ${pageNumber}`)
          canvas.width = Math.floor(viewport.width * pixelRatio)
          canvas.height = Math.floor(viewport.height * pixelRatio)
          canvas.style.width = `${Math.floor(viewport.width)}px`
          canvas.style.height = `${Math.floor(viewport.height)}px`
          container.appendChild(canvas)

          renderTask = page.render({
            canvas,
            transform: pixelRatio === 1 ? null : [pixelRatio, 0, 0, pixelRatio, 0, 0],
            viewport,
          })
          await renderTask.promise
        }
      } catch (error) {
        if (!cancelled && error?.name !== 'RenderingCancelledException') {
          logSanitizedError(error, 'student.preview')
          container.replaceChildren()
          setPreviewError('Preview unavailable, but your file was uploaded successfully.')
        }
      } finally {
        if (!cancelled) { container.removeAttribute('aria-busy'); setIsRendering(false) }
      }
    }

    renderPdf()

    return () => {
      cancelled = true
      renderTask?.cancel()
      loadingTask?.destroy()
    }
  }, [containerWidth, retryCount, url])

  return (
    <>
      <div
        className={`student-id-preview__pages${
          previewError ? ' student-id-preview__pages--error' : ''
        }`}
        ref={containerRef}
      >

      </div>
      {isRendering && <IBACMILoader variant="compact" message="Preparing School ID preview…" />}
      {previewError && (
        <div className="student-id-preview__error">
          <span className="student-id-preview__status-icon" aria-hidden="true">
            <span className="material-symbols-outlined">check_circle</span>
          </span>
          <div className="student-id-preview__error-copy">
            <strong>School ID file is uploaded</strong>
            <span>{previewError}</span>
          </div>
          <div className="student-id-preview__error-actions">
            <a href={url} rel="noreferrer" target="_blank">
              Open file
            </a>
            <button onClick={() => setRetryCount((count) => count + 1)} type="button">
              Retry preview
            </button>
          </div>
        </div>
      )}
    </>
  )
}

export default function StudentInfoForm({ studentSession, onLogout }) {
  const studentSchoolId = String(studentSession?.schoolId ?? '').trim()
  const profileData = useQuery(
    api.studentProfile.get,
    studentSession?.sessionToken ? { sessionToken: studentSession.sessionToken } : 'skip',
  )
  const allInfoRecords = profileData?.records
  const saveStudentIdUploads = useMutation(api.allinfo.saveStudentIdUploads)
  const [frontIdFile, setFrontIdFile] = useState(null)
  const [uploadError, setUploadError] = useState('')
  const [uploadSuccess, setUploadSuccess] = useState('')
  const [isSavingUploads, setIsSavingUploads] = useState(false)
  const [idUploadProgress,setIdUploadProgress] = useState(undefined)
  const uploadSuccessButtonRef = useRef(null)
  const logoutSupportSession = useMutation(api.support.logout)

  const normalizedStudentSchoolId = studentSchoolId.toLowerCase()
  const studentRecord = useMemo(() => {
    if (!normalizedStudentSchoolId || !allInfoRecords) return null

    const matchingRecords = allInfoRecords.filter((record) => {
      const recordStudentId = String(record.studentId ?? '').trim().toLowerCase()
      return recordStudentId === normalizedStudentSchoolId
    })

    return selectStudentRecord(matchingRecords) ?? null
  }, [allInfoRecords, normalizedStudentSchoolId])

  const form = studentRecord
    ? {
        tesAwardNo: studentRecord.tesAwardNumber ?? '',
        studentId: studentRecord.studentId ?? '',
        lastName: studentRecord.lastName ?? '',
        firstName: studentRecord.firstName ?? '',
        middleInitial: studentRecord.middleInitial ?? '',
        batchNo: studentRecord.batchId ?? '',
        status: studentRecord.status ?? '',
        semester: studentRecord.semester ?? '',
        schoolYear: studentRecord.schoolYear ?? '',
      }
    : initialForm

  const isLoading = allInfoRecords === undefined
  const hasStudentSession = Boolean(normalizedStudentSchoolId)
  const showMissingRecord = !isLoading && hasStudentSession && !studentRecord
  const hasSavedFrontId = Boolean(studentRecord?.frontIdUrl || studentRecord?.frontIdStorageId)
  const [guidePage, setGuidePage] = useState('profile')
  useGuideBridge('student', guidePage, action => {
    if (action === 'support') { document.querySelector('.student-chat-launcher')?.click(); return true }
    const selector = action === 'upload' ? '#file-front-control' : action === 'update' ? '#profile-currentAddress' : ['profile', 'status'].includes(action) ? '.profile-completion' : null
    const target = selector && document.querySelector(selector)
    if (!target) return false
    setGuidePage(action === 'upload' ? 'upload' : 'profile')
    target.scrollIntoView({ block: 'center', behavior: 'instant' })
    target.focus?.({ preventScroll: true })
    return true
  })
  const uploadedIdUrl = studentRecord?.frontIdUrl ?? ''

  useEffect(() => {
    if (!uploadSuccess) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setUploadSuccess('')
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)
    uploadSuccessButtonRef.current?.focus()

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [uploadSuccess])

  const handleLogout = async () => {
    try {
      if (studentSession?.sessionToken) await logoutSupportSession({ sessionToken: studentSession.sessionToken })
    } catch {
      // Clear the browser session even when revocation cannot reach Convex.
    } finally {
      if (typeof onLogout === 'function') onLogout()
    }
  }

  const handleFileChange = (setter) => (event) => {
    const selectedFile = event.target.files?.[0] ?? null

    setUploadError('')
    setUploadSuccess('')

    if (
      selectedFile &&
      selectedFile.type !== 'application/pdf' &&
      !/\.pdf$/i.test(selectedFile.name)
    ) {
      setUploadError('Only PDF files are allowed.')
      event.target.value = ''
      setter(null)
      return
    }

    if (selectedFile && selectedFile.size > 5 * 1024 * 1024) {
      setUploadError('Each file must be 5MB or smaller.')
      event.target.value = ''
      setter(null)
      return
    }

    setter(selectedFile)
  }

  const uploadFileToGoogleDrive = async (file) => {
    const studentFullName = [
      studentRecord.lastName,
      studentRecord.firstName,
      studentRecord.middleInitial,
    ]
      .filter(Boolean)
      .join(' ')

    const uploadParams = new URLSearchParams({
      batchNo: studentRecord.batchId || 'no-batch',
      documentType: 'School-ID',
      fileName: file.name,
      fullName: studentFullName,
      schoolYear: studentRecord.schoolYear || 'unknown-school-year',
      studentId: studentRecord.studentId,
    })
    let uploadResult

    try {
      uploadResult = await uploadWithProgress(
        `${convexSiteUrl}/google-drive/student-upload?${uploadParams.toString()}`,
        file, {
          onProgress: setIdUploadProgress,
          headers: {
            'Content-Type': file.type || 'application/pdf',
            Authorization: `Bearer ${studentSession.sessionToken}`,
          },
        },
      )
    } catch (error) {
      throw new Error(userErrorMessage(error, 'Unable to upload your School ID. Please check your connection and try again.', 'student.student'), { cause: error })
    }

    if (!uploadResult.ok) {
      const errorResult = await uploadResult.json().catch(() => null)
      throw new Error(
        errorResult?.message || `Unable to upload ${file.name} to Google Drive.`,
      )
    }

    const { fileUrl } = await uploadResult.json()
    if (!fileUrl) {
      throw new Error(`Google Drive did not return a file link for ${file.name}.`)
    }

    return fileUrl
  }

  const handleSaveUploads = async () => {
    if (!profileData?.submission.canUploadId) { setUploadError('Palihog i-check ang imong login ug active school year para maka-upload sa School ID.'); return }
    setUploadError('')
    setUploadSuccess('')

    if (!studentRecord) {
      setUploadError('No allinfo record is available for your Student ID.')
      return
    }

    if (!frontIdFile) {
      setUploadError('Choose a PDF file before saving.')
      return
    }

    setIsSavingUploads(true)
    setIdUploadProgress(undefined)

    try {
      const frontIdUrl = await uploadFileToGoogleDrive(frontIdFile)

      const result = await saveStudentIdUploads({
        sessionToken: studentSession.sessionToken,
        studentId: studentRecord.studentId,
        schoolYear: studentRecord.schoolYear,
        frontIdUrl,
      })

      setFrontIdFile(null)
      setUploadSuccess(`ID file saved for School Year ${result.schoolYear || form.schoolYear}.`)
    } catch (error) {
      setUploadError(userErrorMessage(error, 'Unable to save uploaded files.', 'student.student'))
    } finally {
      setIsSavingUploads(false)
    }
  }

  const schoolIdUpload = (
          <section className="student-upload-section" aria-labelledby="student-upload-title">
            <div className="student-upload-copy">
              <h3 id="student-upload-title">
                Upload colored copy of School ID with 3 signatures and Batch No.
              </h3>
              <p>
                Files will be saved to your {form.schoolYear || 'current'} allinfo record. If you
                have records from other years, the portal automatically uses the current or latest
                School Year.
              </p>
            </div>

            <aside className="student-sample-card" aria-label="Sample School ID upload format">
              <div className="student-sample-card__header">
                <div>
                  <span className="student-sample-card__eyebrow">Sample Format</span>
                  <h4>Scan layout guide</h4>
                </div>
                <span className="student-sample-card__badge">Required</span>
              </div>
              <div className="student-sample-card__body">
                <a
                  className="student-sample-card__image-link"
                  href={sampleSchoolIdFormat}
                  rel="noreferrer"
                  target="_blank"
                  title="Open sample format"
                >
                  <img
                    alt="Sample scan format showing front and back School ID, three signatures, and Batch No."
                    src={sampleSchoolIdFormat}
                  />
                </a>
                <div className="student-sample-card__checklist">
                  <p>Before converting to PDF, make sure your scan includes:</p>
                  <ul>
                    <li>Colored front and back copy of your School ID</li>
                    <li>Three clear signatures below the ID copies</li>
                    <li>Readable Batch No. written on the same page</li>
                  </ul>
                  <span>Upload the final file as PDF only, maximum 5MB.</span>
                </div>
              </div>
            </aside>

            <div className="student-upload-field">
              <span className="student-upload-label">Upload File</span>
              <label
                id="file-front-control"
                role="button"
                tabIndex={profileData?.submission.canUploadId && !isSavingUploads ? 0 : -1}
                aria-disabled={!profileData?.submission.canUploadId || isSavingUploads}
                onKeyDown={event => {
                  if ((event.key === 'Enter' || event.key === ' ') && profileData?.submission.canUploadId && !isSavingUploads) {
                    event.preventDefault()
                    document.getElementById('file-front')?.click()
                  }
                }}
                className={`student-upload-card${
                  frontIdFile || hasSavedFrontId ? ' student-upload-card--selected' : ''
                }`}
                htmlFor="file-front"
              >
                <input
                  accept="application/pdf,.pdf"
                  disabled={!studentRecord || isSavingUploads || !profileData?.submission.canUploadId}
                  id="file-front"
                  type="file"
                  onChange={handleFileChange(setFrontIdFile)}
                />
                <span className="student-upload-icon">
                  <span className="material-symbols-outlined">id_card</span>
                </span>
                <span className="student-upload-title">
                  {frontIdFile?.name ||
                    (hasSavedFrontId ? 'File already uploaded' : 'Tap to upload File')}
                </span>
                <span className="student-upload-note">PDF only up to 5MB</span>
              </label>
            </div>

            {uploadedIdUrl && (
              <div className="student-id-preview">
                <div className="student-id-preview__header">
                  <div className="student-id-preview__title">
                    <span className="student-id-preview__title-icon" aria-hidden="true">
                      <span className="material-symbols-outlined">task_alt</span>
                    </span>
                    <div>
                      <span>Uploaded School ID</span>
                      <small>File received and ready for review</small>
                    </div>
                  </div>
                  <a href={uploadedIdUrl} rel="noreferrer" target="_blank">
                    View full file
                  </a>
                </div>

                <StudentPdfPreview url={uploadedIdUrl} />

                <noscript>
                  <a
                    className="student-id-preview__file"
                    href={uploadedIdUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <span className="student-id-preview__file-icon" aria-hidden="true">
                      <span className="material-symbols-outlined">picture_as_pdf</span>
                    </span>
                    <span>Open uploaded PDF</span>
                  </a>
                </noscript>
              </div>
            )}

            {uploadError && <p className="student-upload-message student-upload-message--error">{uploadError}</p>}
            <button
              className="student-save-button"
              disabled={!studentRecord || isSavingUploads || !profileData?.submission.canUploadId}
              onClick={handleSaveUploads}
              type="button"
            >
              <span>{isSavingUploads ? <IBACMILoader variant="inline" message={idUploadProgress>=100 ? "Saving uploaded School ID…" : "Uploading School ID…"} progress={idUploadProgress} /> : 'Save Uploaded ID'}</span>
              <span className="material-symbols-outlined" aria-hidden="true">check_circle</span>
            </button>
          </section>
  )

  return (
    <div className="student-page">
      <header className="student-topbar">
        <button
          aria-label="Log out and return to landing page"
          className="student-icon-button"
          onClick={handleLogout}
          type="button"
        >
          <span className="material-symbols-outlined">arrow_back</span>
        </button>
        <h1>Student Information</h1>
      </header>

      <main className="student-main" onFocusCapture={event => setGuidePage(event.target.closest('.student-upload-section, #file-front-control') ? 'upload' : 'profile')}>
        <section className="student-hero" aria-labelledby="student-title">
          <div className="student-badge">Academic Year Update</div>
          <h2 id="student-title">Unifast Portal</h2>
          <p>Please ensure all details match your official documents for successful validation.</p>
        </section>

        {hasStudentSession && <StudentInbox studentSession={studentSession} />}

        {!hasStudentSession && (
          <div className="student-state-box">
            Please sign in with a student account to view your grantee information.
          </div>
        )}

        {isLoading && hasStudentSession && <IBACMILoader message="Loading your grantee information…" />}

        {showMissingRecord && (
          <div className="student-state-box student-state-box--warning">
            No allinfo record was found for Student ID {studentSession?.schoolId}.
          </div>
        )}

        {profileData && <ProfileCompletion key={`${studentSession.sessionToken}:${profileData.submission.schoolYear}`} guideAccountId={studentSession.id} data={profileData} sessionToken={studentSession.sessionToken} record={studentRecord}>{schoolIdUpload}</ProfileCompletion>}


      </main>

      {uploadSuccess ? (
        <div
          aria-describedby="student-upload-success-description"
          aria-labelledby="student-upload-success-title"
          aria-modal="true"
          className="student-success-modal"
          role="dialog"
        >
          <button
            aria-label="Close upload success message"
            className="student-success-modal__backdrop"
            onClick={() => setUploadSuccess('')}
            type="button"
          />

          <section className="student-success-modal__card">
            <button
              aria-label="Close"
              className="student-success-modal__close"
              onClick={() => setUploadSuccess('')}
              type="button"
            >
              <span className="material-symbols-outlined" aria-hidden="true">close</span>
            </button>

            <div className="student-success-modal__icon" aria-hidden="true">
              <span className="material-symbols-outlined">check</span>
            </div>

            <span className="student-success-modal__eyebrow">Upload complete</span>
            <h2 id="student-upload-success-title">School ID uploaded</h2>
            <p id="student-upload-success-description">
              {uploadSuccess} Your document is now available for review.
            </p>

            <button
              className="student-success-modal__action"
              onClick={() => setUploadSuccess('')}
              ref={uploadSuccessButtonRef}
              type="button"
            >
              Done
            </button>
          </section>
        </div>
      ) : null}
    </div>
  )
}
