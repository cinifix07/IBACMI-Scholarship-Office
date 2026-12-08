export const batchCsvHeaders = [
  'Record No.', 'Batch No.', 'Student ID', 'TES Award Number', 'Last Name', 'First Name', 'Middle Name', 'MI.', 'Extension Name',
  'School Year', 'Semester', 'Status', 'School ID File Uploaded', 'School ID Uploaded At', 'Official Record Imported At',
  'Profile Last Name', 'Profile First Name', 'Profile Middle Initial', 'Course', 'Year Level', 'Birth Date', 'Sex', 'ZIP Code',
  'Account School ID', 'Account Name', 'Account Role', 'Profile Email Address', 'Student Account Email', 'Phone No.',
  'Current Address', 'Facebook Profile URL', 'Account Status',
  'Account Created At', 'Account Updated At', 'Profile Updated At',
]
const sourceFields = ['no', 'batchId', 'studentId', 'tesAwardNumber', 'lastName', 'firstName', 'middleName', 'middleInitial', 'extensionName', 'schoolYear', 'semester', 'status']
export const cleanBatchValue = value => String(value ?? '').trim()
const exportDate = value => Number.isFinite(value) && value > 0 ? new Date(value).toISOString() : ''

// Remove identical export records, retaining distinct semesters and batch assignments.
export function uniqueBatchRecords(records) {
  const seen = new Set()
  return records.filter(record => {
    const key = JSON.stringify(sourceFields.map(field => String(record[field] ?? '')))
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function batchCsvRows(records, accounts) {
  const byStudent = new Map(accounts.filter(account => account.role === 'student').map(account => [cleanBatchValue(account.schoolId).toLowerCase(), account]))
  return [batchCsvHeaders, ...uniqueBatchRecords(records).map(record => {
    const account = byStudent.get(cleanBatchValue(record.studentId).toLowerCase())
    const profile = account?.studentInformation || {}
    const hasSchoolIdFile = Boolean(record.frontIdStorageId || record.frontIdUrl)
    const yearLevel = profile.yearLevelCode ? `Year ${profile.yearLevelCode}` : ''
    const sex = profile.sexCode === 0 ? 'Male' : profile.sexCode === 1 ? 'Female' : ''
    return [
      record.no ?? '', record.batchId ?? '', record.studentId ?? '', record.tesAwardNumber ?? '', record.lastName ?? '',
      record.firstName ?? '', record.middleName ?? '', record.middleInitial ?? '', record.extensionName ?? '',
      record.schoolYear ?? '', record.semester ?? '', record.status ?? '', hasSchoolIdFile ? 'Yes' : 'No',
      exportDate(record.idFilesUploadedAt), exportDate(record.uploadedAt), profile.lastName ?? '', profile.firstName ?? '',
      profile.middleInitial ?? '', profile.course ?? '', yearLevel, profile.birthDate ?? '', sex, profile.zipCode ?? '',
      account?.schoolId ?? '', account?.name ?? '', account?.role ?? '', profile.emailAddress ?? '', account?.email ?? '',
      account?.phoneNumber ?? '', account?.currentAddress ?? '', account?.facebookProfileUrl ?? '',
      account?.status ?? 'No student account', exportDate(account?.createdAt),
      exportDate(account?.updatedAt), exportDate(account?.studentInformationUpdatedAt),
    ]
  })]
}

const safePart = value => cleanBatchValue(value).replace(/[^a-zA-Z0-9.-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '').slice(0, 50) || 'batch'
export function batchFilename(schoolYear, batches, all) {
  const sorted = [...new Set(batches)].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  let label = sorted.length === 1 ? `Batch_${safePart(sorted[0])}` : `Batches_${sorted.map(safePart).join('-')}`
  if (label.length > 110) {
    let hash = 2166136261
    for (const character of JSON.stringify(sorted)) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0
    label = `Batches_${sorted.length}_${hash.toString(16)}`
  }
  return `IBACMI_${all ? 'All_Batches' : label}_SY${safePart(schoolYear)}.csv`
}
