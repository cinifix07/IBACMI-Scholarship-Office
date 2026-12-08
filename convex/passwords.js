const PBKDF2_ITERATIONS = 310000
const PASSWORD_HASH_VERSION = 'pbkdf2-sha256-v1'

function toHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function fromHex(value) {
  if (!/^(?:[a-f0-9]{2})+$/i.test(value)) return null
  return Uint8Array.from(value.match(/.{2}/g), (byte) => Number.parseInt(byte, 16))
}

function equalConstantTime(first, second) {
  if (first.length !== second.length) return false
  let difference = 0
  for (let index = 0; index < first.length; index += 1) {
    difference |= first.charCodeAt(index) ^ second.charCodeAt(index)
  }
  return difference === 0
}

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256,
  ))
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const digest = await derive(password, salt, PBKDF2_ITERATIONS)
  return `${PASSWORD_HASH_VERSION}$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(digest)}`
}

export async function verifyPassword(password, storedPassword) {
  const [version, iterationsText, saltText, expectedText, extra] = String(storedPassword).split('$')
  if (version !== PASSWORD_HASH_VERSION || extra !== undefined) {
    return { matches: equalConstantTime(password, String(storedPassword)), needsUpgrade: true }
  }
  const iterations = Number(iterationsText)
  const salt = fromHex(saltText)
  const expected = fromHex(expectedText)
  if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 1000000 || !salt || !expected) {
    return { matches: false, needsUpgrade: false }
  }
  const actual = await derive(password, salt, iterations)
  return { matches: equalConstantTime(toHex(actual), toHex(expected)), needsUpgrade: false }
}
