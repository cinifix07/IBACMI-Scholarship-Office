import assert from 'node:assert/strict'
import { ConvexHttpClient } from 'convex/browser'
import { api } from '../convex/_generated/api.js'
const client = new ConvexHttpClient('https://ideal-crane-292.convex.cloud', { logger: false })
try {
  for (const args of [{}, { sessionToken: 'invalid-guide-access-probe' }]) {
    assert.deepEqual(await client.query(api.scholarshipGuide.identity, args), { role: 'visitor', accountId: null, expiresAt: null })
  }
  console.log('PASS live guide identity: missing and invalid credentials grant only visitor access; no private fields returned.')
} catch { console.error('Could not verify live guide identity.'); process.exitCode = 1 }
