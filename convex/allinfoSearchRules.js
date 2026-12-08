function schoolYearStart(value) {
  const match = String(value ?? '').match(/\d{4}/)
  return match ? Number(match[0]) : 0
}

function semesterOrder(value) {
  const semester = String(value ?? '').toLowerCase()
  if (/summer|midyear/.test(semester)) return 3
  if (/2nd|second|semester\s*2/.test(semester)) return 2
  if (/1st|first|semester\s*1/.test(semester)) return 1
  return 0
}

export function compareStudentRecords(first, second) {
  const yearDifference = schoolYearStart(first.schoolYear) - schoolYearStart(second.schoolYear)
  if (yearDifference) return yearDifference

  const semesterDifference = semesterOrder(first.semester) - semesterOrder(second.semester)
  if (semesterDifference) return semesterDifference

  const uploadDifference = (first.uploadedAt ?? 0) - (second.uploadedAt ?? 0)
  if (uploadDifference) return uploadDifference

  return (first._creationTime ?? 0) - (second._creationTime ?? 0)
}

function studentIdentity(record) {
  const studentId = String(record.studentId ?? '').trim()
  const awardNumber = String(record.tesAwardNumber ?? '').trim()
  // Some imported rows have the award number and School ID columns swapped.
  if (/^TES-\d{4,}-/i.test(studentId) && awardNumber) return awardNumber.toLowerCase()
  return studentId.toLowerCase() || awardNumber.toLowerCase() || String(record._id)
}

export function latestRecordPerStudent(records) {
  const latest = new Map()
  for (const record of records) {
    const identity = studentIdentity(record)
    const current = latest.get(identity)
    if (!current || compareStudentRecords(record, current) > 0) latest.set(identity, record)
  }
  return [...latest.values()].sort((first, second) => compareStudentRecords(second, first))
}
