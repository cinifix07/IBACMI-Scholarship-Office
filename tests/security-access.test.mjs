import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { v } from 'convex/values'
import { hashPassword, verifyPassword } from '../convex/passwords.js'
import { isValidPhilippinePhoneNumber, normalizePhilippinePhoneNumber } from '../convex/phoneNumbers.js'

const guarded = async (_ctx, token) => {
  if (token !== 'valid-test-admin-session') throw new Error('Administrator session required')
}
const builders = { query: value => value, mutation: value => value, action: value => value, internalQuery: value => value, internalMutation: value => value, internalAction: value => value }
function loadConvexModule(filename, exportedNames, extra = {}) {
  const source = fs.readFileSync(new URL(`../convex/${filename}.js`, import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/export /g, '')
  const extraNames = Object.keys(extra).filter(name => name !== 'internal')
  const names = ['v', ...Object.keys(builders), 'requireAdmin', 'internal', ...extraNames]
  const values = [v, ...Object.values(builders), guarded, extra.internal ?? {}, ...extraNames.map(name => extra[name])]
  return new Function(...names, `${source};return {${exportedNames.join(',')}}`)(...values)
}

test('grantee, activity log, and archive operations require administrator sessions before database access', async () => {
  const allinfo = loadConvexModule('allinfo', ['list', 'bulkCreate', 'update', 'deleteMany'], {
    archiveRecord: async () => {}, requireStudentOwnership: async () => {}, requireSchoolIdUpload: async () => {},
    latestRecordPerStudent: rows => rows,
  })
  const activity = loadConvexModule('activityLogs', ['list', 'clearAll'], { archiveRecord: async () => {} })
  const archive = loadConvexModule('archive', ['list', 'restore', 'getById', 'remove'], { internal: { archive: { getById: {} } } })
  const ctx = { db: new Proxy({}, { get() { throw new Error('Database accessed before authorization') } }) }

  for (const handler of [
    allinfo.list.handler,
    allinfo.bulkCreate.handler,
    allinfo.update.handler,
    allinfo.deleteMany.handler,
    activity.list.handler,
    activity.clearAll.handler,
    archive.list.handler,
    archive.restore.handler,
    archive.getById.handler,
  ]) {
    await assert.rejects(() => handler(ctx, { sessionToken: 'invalid-session' }), /Administrator session required/)
  }

  const removeCtx = { ...ctx, runQuery: (_reference, args) => archive.getById.handler(ctx, args) }
  await assert.rejects(() => archive.remove.handler(removeCtx, { id: 'archive-test-id', sessionToken: 'invalid-session' }), /Administrator session required/)
})

test('public admin bootstrap credentials and password reset OTP response are absent from the client-facing code', () => {
  const authSource = fs.readFileSync(new URL('../convex/adminAuth.js', import.meta.url), 'utf8')
  assert.doesNotMatch(authSource, new RegExp(`seedDefault${'Admin'}|password:\\s*'admin${'123'}'`))
  assert.match(authSource, /export const requestPasswordResetOtp = action/)
  assert.doesNotMatch(authSource, /return\s*\{[^}]*\botp\s*,/s)
})

test('Drive file authorization rejects invalid sessions and files not referenced by official records', async () => {
  const auth = loadConvexModule('adminAuth', ['authorizeDriveFileDownload'])
  const ctx = {
    db: {
      query(table) {
        return { collect: async () => table === 'allinfo'
          ? [{ frontIdUrl: 'https://drive.google.com/file/d/AbcDef1234567890/view' }]
          : [{ psaFileUrl: 'https://drive.google.com/file/d/XyzDef1234567890/view' }] }
      },
    },
  }
  assert.equal(await auth.authorizeDriveFileDownload.handler(ctx, { sessionToken: 'valid-test-admin-session', fileId: 'AbcDef1234567890' }), true)
  assert.equal(await auth.authorizeDriveFileDownload.handler(ctx, { sessionToken: 'valid-test-admin-session', fileId: 'NotInDatabase123' }), false)
  await assert.rejects(() => auth.authorizeDriveFileDownload.handler(ctx, { sessionToken: 'wrong-session', fileId: 'AbcDef1234567890' }), /Administrator session required/)
})

test('password recovery locks the OTP after five incorrect verification codes', async () => {
  const source = fs.readFileSync(new URL('../convex/adminAuth.js', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/export /g, '')
  const identityRules = {
    requireAdmin: async () => {}, requireStudentOwnership: async () => {}, requireProfileEditable: async () => {},
    archiveRecord: async () => {}, studentAccountView: () => ({}), hashPassword, verifyPassword,
    isValidPhilippinePhoneNumber, normalizePhilippinePhoneNumber,
  }
  const definitions = new Function(
    'v', 'query', 'mutation', 'action', 'internalMutation', 'internalQuery', 'internal',
    ...Object.keys(identityRules), `${source};return {changePasswordWithOtp}`,
  )(v, builders.query, builders.mutation, builders.action, builders.internalMutation, builders.internalQuery, {}, ...Object.values(identityRules))
  const otpDigest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('123456')))
  const otpHash = Array.from(otpDigest, byte => byte.toString(16).padStart(2, '0')).join('')

  const account = {
    _id: 'student-1', email: 'student@example.invalid', schoolId: 'TEST-0001',
    phoneNumber: '09123456789', role: 'student', status: 'active', name: 'Test Student',
    resetPasswordOtpHash: otpHash, resetPasswordOtpExpiresAt: Date.now() + 60_000,
    resetPasswordOtpAttempts: 0,
  }
  const ctx = {
    db: {
      query(table) {
        return { withIndex(_index, callback) {
          let field, value
          callback({ eq(key, expected) { field = key; value = expected; return this } })
          return { first: async () => table === 'admins' && account[field] === value ? account : null }
        } }
      },
      patch: async (_id, values) => Object.assign(account, values),
      insert: async () => 'log-1',
    },
  }
  const request = {
    schoolId: account.schoolId, phoneNumber: account.phoneNumber, newPassword: 'NewPassword1!',
    otp: '000000',
  }
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const result = await definitions.changePasswordWithOtp.handler(ctx, request)
    assert.equal(result.success, false)
    assert.equal(account.resetPasswordOtpAttempts, attempt)
  }
  assert.equal(account.resetPasswordOtpHash, undefined)
  const locked = await definitions.changePasswordWithOtp.handler(ctx, { ...request, otp: '123456' })
  assert.equal(locked.success, false)
  assert.match(locked.message, /invalid or expired/)
})

test('password recovery uses the matching active admin email as the OTP destination', async () => {
  const source = fs.readFileSync(new URL('../convex/adminAuth.js', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/export /g, '')
  const dependencies = {
    requireAdmin: async () => {}, requireStudentOwnership: async () => {}, requireProfileEditable: async () => {},
    archiveRecord: async () => {}, studentAccountView: () => ({}), hashPassword, verifyPassword,
    isValidPhilippinePhoneNumber, normalizePhilippinePhoneNumber,
  }
  const definitions = new Function(
    'v', 'query', 'mutation', 'action', 'internalMutation', 'internalQuery', 'internal',
    ...Object.keys(dependencies), `${source};return {preparePasswordResetOtp}`,
  )(v, builders.query, builders.mutation, builders.action, builders.internalMutation, builders.internalQuery, {}, ...Object.values(dependencies))
  const account = {
    _id: 'admin-1', email: 'Official.Student@gmail.com', schoolId: 'TEST-0001',
    phoneNumber: '09070222791', role: 'student', status: 'active',
  }
  const ctx = {
    db: {
      query(table) {
        return { withIndex(_index, callback) {
          let field, value
          callback({ eq(key, expected) { field = key; value = expected; return this } })
          return { first: async () => table === 'admins' && account[field] === value ? account : null }
        } }
      },
      patch: async (_id, values) => Object.assign(account, values),
    },
  }

  const wrongPhone = await definitions.preparePasswordResetOtp.handler(ctx, {
    schoolId: account.schoolId, phoneNumber: '09111111111',
  })
  assert.equal(wrongPhone.matched, false)
  assert.equal(account.resetPasswordOtpHash, undefined)

  const prepared = await definitions.preparePasswordResetOtp.handler(ctx, {
    schoolId: account.schoolId, phoneNumber: '+639070222791',
  })
  assert.equal(prepared.matched, true)
  assert.equal(prepared.email, 'official.student@gmail.com')
  assert.equal(account.resetPasswordOtpHash.length, 64)
  assert.equal(account.resetPasswordOtp, undefined)
})
