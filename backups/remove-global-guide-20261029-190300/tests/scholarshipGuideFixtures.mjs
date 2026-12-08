import fs from 'node:fs'
import { v } from 'convex/values'
import { studentFixture, profileHandlers, completeInput } from './studentProfileFixtures.mjs'
const source = fs.readFileSync(new URL('../convex/scholarshipGuide.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/export /g, '')
export const guideIdentity = new Function('query', 'v', source + ';return identity;')(value => value, v)
export function guideFixture() {
  const data = studentFixture()
  data.tables.allinfo[0].schoolYear = '2026-2027'
  data.tables.allinfo[0].status = 'Grantee'
  const { phoneNumber, currentAddress, facebookProfileUrl, ...studentInformation } = completeInput
  Object.assign(data.account, { phoneNumber, currentAddress, facebookProfileUrl, studentInformation, name: 'Synthetic student', password: 'test-password' })
  data.tables.admins[0].email = 'admin@example.invalid'
  data.tables.admins[0].password = 'test-password'
  data.profile = () => profileHandlers.get.handler(data.ctx, { sessionToken: data.token })
  return data
}
