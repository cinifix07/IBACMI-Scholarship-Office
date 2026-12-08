import test from 'node:test'
import assert from 'node:assert/strict'
import { isValidPhilippinePhoneNumber, normalizePhilippinePhoneNumber } from '../convex/phoneNumbers.js'

test('normalizes common Philippine mobile number formats to the registered local format', () => {
  for (const value of ['09070222791', '+639070222791', '639070222791', '9070222791']) {
    assert.equal(normalizePhilippinePhoneNumber(value), '09070222791')
    assert.equal(isValidPhilippinePhoneNumber(value), true)
  }
})

test('rejects malformed Philippine phone numbers', () => {
  for (const value of ['', '1234567890', '+12025550123', '0907022279']) {
    assert.equal(isValidPhilippinePhoneNumber(value), false)
  }
})
