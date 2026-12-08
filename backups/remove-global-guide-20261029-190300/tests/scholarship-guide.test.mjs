import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guideIdentity, guideFixture } from './scholarshipGuideFixtures.mjs'
import { allowedTopic, answerQuestion, topicAnswer, topics } from '../src/guide/guideKnowledge.js'

test('guide identity verifies active account and session without returning credentials or profile', async () => {
  const data = guideFixture(), before = structuredClone(data.tables)
  for (const [sessionToken, role] of [[undefined, 'visitor'], ['', 'visitor'], ['invalid', 'visitor'], [data.token, 'student'], ['test-session', 'admin']]) {
    const identity = await guideIdentity.handler(data.ctx, { sessionToken })
    assert.equal(identity.role, role)
    assert.deepEqual(Object.keys(identity).sort(), ['accountId', 'expiresAt', 'role'])
  }
  assert.deepEqual(data.tables, before)
  for (const mode of ['expired', 'inactive', 'wrongRole', 'deleted']) {
    const state = guideFixture()
    if (mode === 'expired') state.tables.supportSessions[1].expiresAt = 0
    if (mode === 'inactive') state.account.status = 'inactive'
    if (mode === 'wrongRole') state.account.role = 'admin'
    if (mode === 'deleted') state.tables.admins = state.tables.admins.filter(row => row !== state.account)
    assert.equal((await guideIdentity.handler(state.ctx, { sessionToken: state.token })).role, 'visitor')
  }
})
test('role-specific knowledge and navigation never grant administrative actions to visitors or students', () => {
  for (const role of ['visitor', 'student']) for (const id of ['billing', 'form2', 'validation', 'users', 'archive', 'downloads', 'logs']) {
    assert.equal(allowedTopic(role, id), undefined)
    assert.equal(topicAnswer(role, id, 'en'), null)
  }
  for (const role of Object.keys(topics)) for (const language of ['ceb', 'en']) {
    for (const topic of topics[role]) assert.ok(topicAnswer(role, topic.id, language).text.length)
    assert.equal(answerQuestion(role, 'unrecognized quantum transport', language).action, 'support')
  }
})
test('student advice uses actual validation labels and recorded status, distinguishes submission from approval', () => {
  const student = { missing: ['ZIP Code', 'School ID Upload'], locked: true, status: 'Grantee' }
  const update = answerQuestion('student', 'Unsaon nako pag-update sa akong address?', 'ceb', student)
  assert.equal(update.action, 'update'); assert.match(update.text, /ZIP Code, School ID Upload/); assert.match(update.text, /locked/)
  const status = topicAnswer('student', 'status', 'en', student)
  assert.match(status.text, /Recorded status: Grantee/); assert.match(status.text, /separate from/)
  assert.match(topicAnswer('student', 'status', 'en').text, /not available yet/)
  assert.equal(answerQuestion('admin', 'Unsaon nako pag-download sa mga grantee sa Batch 15?', 'ceb').action, 'downloads')
  assert.equal(answerQuestion('visitor', 'Unsaon nako pagkahibalo kung naa ko sa grantee list?', 'ceb').action, 'search')
})
