import test from 'node:test'
import assert from 'node:assert/strict'
import { hashPassword, verifyPassword } from '../convex/passwords.js'

test('password hashes are salted, non-reversible, and verify correctly', async () => {
  const first = await hashPassword('StrongPassword1!')
  const second = await hashPassword('StrongPassword1!')
  assert.match(first, /^pbkdf2-sha256-v1\$310000\$/)
  assert.notEqual(first, second)
  assert.notEqual(first, 'StrongPassword1!')
  assert.deepEqual(await verifyPassword('StrongPassword1!', first), { matches: true, needsUpgrade: false })
  assert.deepEqual(await verifyPassword('WrongPassword1!', first), { matches: false, needsUpgrade: false })
})

test('legacy plaintext passwords are accepted only for migration after a successful login', async () => {
  assert.deepEqual(await verifyPassword('LegacyPassword1!', 'LegacyPassword1!'), { matches: true, needsUpgrade: true })
  assert.deepEqual(await verifyPassword('WrongPassword1!', 'LegacyPassword1!'), { matches: false, needsUpgrade: true })
})
