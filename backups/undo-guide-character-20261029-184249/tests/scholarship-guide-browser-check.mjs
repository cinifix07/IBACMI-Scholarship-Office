import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { guideFixture, guideIdentity } from './scholarshipGuideFixtures.mjs'
import { authHandlers, profileHandlers } from './studentProfileFixtures.mjs'
import { handlers as accountHandlers } from './studentAccountsFixtures.mjs'
const { chromium } = await import(pathToFileURL('C:/Users/ACER ASPIRE 3/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'))
const data = guideFixture(), out = 'tmp/scholarship-guide-check', base = 'http://127.0.0.1:5174/IBACMI-Scholarship-Office'
await fs.mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' }), errors = [], calls = []
  page.setDefaultTimeout(10000)
  page.on('pageerror', error => { errors.push(error.message); console.error('Browser error:', error.message) })
  await page.exposeFunction('billingCall', async (name, args) => {
    calls.push(name)
    if (name === 'scholarshipGuide:identity') return guideIdentity.handler(data.ctx, args)
    if (name === 'adminAuth:login') return authHandlers.login.handler(data.ctx, args)
    if (name === 'adminAuth:listStudentAccounts') return accountHandlers.listStudentAccounts.handler(data.ctx, args)
    if (name === 'studentProfile:get') return profileHandlers.get.handler(data.ctx, args)
    if (name === 'support:logout') { data.tables.supportSessions = data.tables.supportSessions.filter(row => row.token !== args.sessionToken); return { success: true } }
    if (name === 'allinfo:list' || name === 'allinfo:searchPublic') return data.tables.allinfo
    if (name === 'applicantPortal:get') return { isReceivingApplicants: false }
    if (name === 'validation:options') return [{ schoolYear: '2026-2027', batches: [{ id: '1', count: 1 }] }]
    if (name === 'batchExport:options') return [{ schoolYear: '2026-2027', batches: [{ id: '1', count: 1 }] }]
    if (['quickActions:list', 'activityLogs:list', 'applicants:list', 'support:listConversations', 'support:listStudentConversations', 'documentation:published', 'validation:history'].includes(name)) return []
    throw new Error(`Unexpected isolated operation ${name}`)
  })
  await page.route('**/node_modules/.vite/deps/convex_react.js*', route => route.fulfill({ contentType: 'text/javascript', body: "export {useQuery,useQueries,useConvex,useConvexConnectionState,useMutation,useMutation as useAction} from '/IBACMI-Scholarship-Office/tests/billingBridge.jsx';" }))
  await page.route('**/__guide-check', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/IBACMI-Scholarship-Office/tests/scholarshipGuideHarness.jsx"></script></body></html>' }))
  await page.goto(base + '/__guide-check')
  const panel = page.getByRole('dialog', { name: 'Scholarship Guide', exact: true }), launcher = page.getByRole('button', { name: 'Open IBACMI Scholarship Guide', exact: true })
  const open = async () => {
    try { await launcher.click(); await panel.waitFor() }
    catch (error) { await page.screenshot({ path: `${out}/failure.png` }); console.error((await page.locator('body').innerText()).slice(-1800)); throw error }
  }
  const ask = async text => { await panel.getByLabel('Ask the scholarship guide').fill(text); await panel.getByRole('button', { name: 'Send', exact: true }).click(); await panel.locator('.guide-message').last().locator('button').waitFor() }
  const tour = async () => {
    await panel.locator('.guide-toolbar button').click()
    const card = page.getByRole('dialog', { name: 'Website tour', exact: true })
    await card.waitFor(); await page.locator('.guide-tour-highlight').waitFor()
    await page.screenshot({ path: `${out}/${await page.locator('[data-guide-root]').getAttribute('data-role')}-${page.viewportSize().width}-tour.png`, animations: 'disabled' })
    for (let step = 0; step < 10; step++) {
      const next = card.getByRole('button', { name: 'Next', exact: true })
      if (await next.count()) {
        const before = await card.locator('.guide-eyebrow').textContent()
        await next.click()
        await page.waitForFunction(text => document.querySelector('.guide-tour-card .guide-eyebrow')?.textContent !== text, before)
      } else { await card.getByRole('button', { name: 'Finish', exact: true }).click(); break }
    }
    await panel.waitFor()
  }
  await open()
  assert.equal(await panel.locator('header .guide-avatar').getAttribute('data-pose'), 'welcome')
  assert.match(await panel.locator('header .guide-avatar-sprite').evaluate(el => getComputedStyle(el).backgroundImage), /scholarship-guide-character-sheet/)
  assert.equal(await page.locator('[data-guide-root]').count(), 1)
  await panel.getByLabel('Guide language').selectOption('en')
  assert.equal(await panel.getByRole('button', { name: 'Validation Management', exact: true }).count(), 0)
  await ask('How do I find my grantee record?')
  assert.equal(await panel.locator('header .guide-avatar').getAttribute('data-pose'), 'search')
  await panel.locator('.guide-message').last().getByRole('button').click()
  await panel.waitFor({ state: 'hidden' })
  assert.equal(await page.getByLabel('Search official grantee records').evaluate(el => el === document.activeElement), true)
  await open(); assert.equal(await panel.locator('.guide-message').count(), 3)
  await tour()
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const rect = await panel.boundingBox()
    assert.ok(rect.x >= 0 && rect.x + rect.width <= width + 1 && rect.height <= 900)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.screenshot({ path: `${out}/visitor-${width}px.png`, animations: 'disabled' })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await panel.getByRole('button', { name: 'Close scholarship guide' }).click()
  await page.locator('.landing-footer').scrollIntoViewIfNeeded()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const avatarRect = await launcher.boundingBox(), footerRect = await page.locator('.landing-footer').boundingBox()
  assert.ok(avatarRect.y + avatarRect.height <= footerRect.y)
  const login = async identifier => {
    await page.getByRole('button', { name: 'SIGN IN', exact: true }).click()
    await page.getByRole('button', { name: 'Oo, naa na koy account', exact: false }).click()
    const form = page.getByRole('dialog', { name: 'Sign in', exact: true })
    await form.getByLabel('Official Registered Email or School ID').fill(identifier)
    await form.getByLabel('Password', { exact: true }).fill('test-password')
    await form.getByRole('button', { name: 'Login', exact: true }).click()
    await form.waitFor({ state: 'hidden' })
  }
  await login('TEST-0001')
  await page.getByRole('heading', { name: 'Student Information', exact: true }).waitFor()
  await open(); await page.locator('[data-guide-root][data-role=student]').waitFor({ state: 'attached' })
  assert.equal(await panel.locator('.guide-message').count(), 1)
  await panel.getByLabel('Guide language').selectOption('en')
  await ask('What is my scholarship status?')
  assert.match(await panel.locator('.guide-message').last().textContent(), /Recorded status: Grantee/)
  await panel.getByRole('button', { name: 'Minimize scholarship guide' }).click()
  await page.getByLabel('Permanent Address', { exact: false }).fill('')
  assert.equal(await page.getByLabel('Permanent Address', { exact: false }).inputValue(), '')
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await open()
  await ask('How do I update my address?')
  assert.match(await panel.locator('.guide-message').last().textContent(), /Required fields still missing: Permanent Address/)
  await tour()
  await page.setViewportSize({ width: 320, height: 844 })
  await tour()
  await page.screenshot({ path: `${out}/student-320px.png`, animations: 'disabled' })
  await page.setViewportSize({ width: 375, height: 420 })
  await page.waitForFunction(() => document.querySelector('[data-guide-root]')?.classList.contains('is-compact'))
  const composer = await panel.getByLabel('Ask the scholarship guide').boundingBox()
  assert.ok(composer.y >= 0 && composer.y + composer.height <= 420)
  await page.screenshot({ path: `${out}/compact-composer.png`, animations: 'disabled' })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await panel.getByRole('button', { name: 'Minimize scholarship guide' }).click()
  await page.getByRole('button', { name: 'Log out and return to landing page' }).click()
  await page.getByRole('button', { name: 'SIGN IN', exact: true }).waitFor()
  await login('admin@example.invalid')
  await page.getByRole('button', { name: 'Validation Management', exact: true }).waitFor()
  await open(); await page.locator('[data-guide-root][data-role=admin]').waitFor({ state: 'attached' })
  assert.equal(await panel.locator('.guide-message').count(), 1)
  await panel.getByLabel('Guide language').selectOption('en')
  await ask('How do I compare an Excel file?')
  await panel.locator('.guide-message').last().getByRole('button').click()
  await page.getByRole('heading', { name: 'Validation Management', exact: true }).waitFor()
  await open()
  assert.equal(await panel.locator('.guide-message').count(), 3)
  assert.match(await panel.locator('.guide-page-context').textContent(), /Validation Management/i)
  await page.screenshot({ path: `${out}/admin-validation.png`, animations: 'disabled' })
  await tour()
  await page.setViewportSize({ width: 375, height: 844 })
  await page.locator('.admin-sidebar').waitFor({ state: 'hidden' })
  await tour()
  await page.screenshot({ path: `${out}/admin-375px.png`, animations: 'disabled' })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await ask('How do I download Batch 15?')
  await panel.locator('.guide-message').last().getByRole('button').click()
  await page.getByRole('dialog', { name: 'Download Batch', exact: true }).waitFor()
  assert.equal(await panel.isVisible(), false)
  await page.getByRole('button', { name: 'Close Download Batch', exact: true }).click()
  await open()
  assert.match(await panel.locator('.guide-message').last().textContent(), /Download Batch/)
  const guideMutations = calls.filter(name => !['adminAuth:login', 'support:logout'].includes(name)).filter(name => /send|delete|save|prepare|create|finalize/i.test(name))
  assert.deepEqual(guideMutations, [])
  await panel.getByRole('button', { name: 'Minimize scholarship guide' }).click()
  await page.getByRole('button', { name: 'Logout', exact: true }).click()
  await page.getByRole('button', { name: 'SIGN IN', exact: true }).waitFor()
  await open(); assert.equal(await panel.locator('.guide-message').count(), 1)
  assert.equal(await page.locator('[data-guide-root]').count(), 1)
  assert.deepEqual(errors, [])
  console.log('PASS global guide: real App visitor/student/admin login transitions, session-isolated history, actual profile validation/status, scoped navigation, three tours, 5 responsive widths, no guide mutations.')
} finally { await browser.close() }
