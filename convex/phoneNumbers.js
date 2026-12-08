export function normalizePhilippinePhoneNumber(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (digits.startsWith('63') && digits.length === 12) return `0${digits.slice(2)}`
  if (digits.length === 10 && digits.startsWith('9')) return `0${digits}`
  return digits
}

export function isValidPhilippinePhoneNumber(value) {
  return /^09\d{9}$/.test(normalizePhilippinePhoneNumber(value))
}
