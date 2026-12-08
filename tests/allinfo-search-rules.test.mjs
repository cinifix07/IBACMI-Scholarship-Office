import assert from 'node:assert/strict'
import test from 'node:test'
import { latestRecordPerStudent } from '../convex/allinfoSearchRules.js'

test('search results keep only the newest school-year record for each student', () => {
  const results = latestRecordPerStudent([
    { _id: 'old', studentId: '5240256', tesAwardNumber: 'TES-2025-001', schoolYear: '2024-2025', semester: '2nd Semester' },
    { _id: 'latest', studentId: '5240256', tesAwardNumber: 'TES-2025-001', schoolYear: '2026-2027', semester: '1st Semester' },
    { _id: 'other', studentId: '9920144', tesAwardNumber: 'TES-2025-002', schoolYear: '2025-2026', semester: '1st Semester' },
  ])

  assert.deepEqual(results.map(({ _id }) => _id), ['latest', 'other'])
})

test('search results recognize swapped award-number and student-ID columns as one student', () => {
  const results = latestRecordPerStudent([
    { _id: 'normal', studentId: '5240256', tesAwardNumber: 'TES-2025-001', schoolYear: '2024-2025', semester: '2nd Semester' },
    { _id: 'swapped-latest', studentId: 'TES-2025-001', tesAwardNumber: '5240256', schoolYear: '2025-2026', semester: '1st Semester' },
  ])

  assert.equal(results.length, 1)
  assert.equal(results[0]._id, 'swapped-latest')
})
