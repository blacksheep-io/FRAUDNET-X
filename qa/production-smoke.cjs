// npm --prefix qa ci; install Chromium with "npx playwright install chromium" in qa.
// node qa/production-smoke.cjs https://app.example.org --public-origin https://example.org
// --public-only checks public rendering and signed-out routes without creating records.
// --named uses FRAUDNET_SMOKE_USERNAME and FRAUDNET_SMOKE_PASSWORD for a dedicated QA
// account. This creates a three-row synthetic dataset and case in its team workspace.
// Default full mode creates only an isolated demo workspace. Optional FRAUDNET_BROWSER
// selects an installed Chromium executable, for example Microsoft Edge.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { parseArgs } = require('node:util')
const fs = require('node:fs/promises')
const { chromium } = require('playwright')

const timeout = 125_000 // Allow a first request to wake the backend.
const button = (page, name) => page.getByRole('button', { name, exact: true })
const unavailable = status => [502, 503, 504].includes(status)

function origin(value) {
  const url = new URL(value)
  assert.ok(url.protocol === 'https:' && url.pathname === '/' && !url.username &&
    !url.password && !url.search && !url.hash, 'Supply an explicit HTTPS origin.')
  return url.origin
}

async function getStatus(page, route) {
  const response = await page.request.get(route, { timeout, maxRedirects: 0 })
  const status = response.status()
  if ([200, 401].includes(status)) {
    assert.match(response.headers()['content-type'] || '', /application\/json/i, 'Expected a JSON API response.')
  }
  return response
}

async function checkVisitor(browser, app, site, mobile) {
  const device = mobile ? 'Mobile' : 'Desktop'
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1,
  })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(timeout)
    const landing = await page.goto(site + '/', { waitUntil: 'domcontentloaded' })
    assert.equal(landing?.status(), 200, device + ' landing HTML')
    await page.getByRole('heading', { name: /Trace a transfer/i }).waitFor()
    await button(page, 'Inspect sample transfer TX-041-00001').click()
    await page.getByText('856.77', { exact: true }).waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), device + ' landing overflows')
    const signIn = await page.getByRole('link', { name: /^Sign in/i }).first().getAttribute('href')
    assert.equal(new URL(signIn, site).origin, app, 'Sign-in link points outside the supplied app origin')
    console.log(device + ' landing passed (HTTP 200, interactive synthetic transfer, viewport fits).')

    const route = mobile ? '/app/transactions' : '/app/cases'
    const sessionRequest = page.waitForResponse(response => response.url() === app + '/api/session')
    const [sessionResponse, shell] = await Promise.all([
      sessionRequest, page.goto(app + route, { waitUntil: 'domcontentloaded' }),
    ])
    assert.equal(shell?.status(), 200, device + ' private route shell')
    await page.getByRole('heading', { name: 'Investigator sign-in', exact: true }).waitFor()
    const session = sessionResponse.status()
    if (session === 200) {
      assert.equal((await sessionResponse.json()).user, null, 'Fresh session should be anonymous')
      await page.waitForURL(url => url.origin === app && url.pathname === '/signin' && url.searchParams.get('next') === route)
      await page.getByLabel('Username', { exact: true }).waitFor()
    } else {
      assert.ok(unavailable(session), 'Unexpected status from /api/session: ' + session)
      await button(page, 'Retry connection').waitFor()
    }
    assert.equal(await page.getByRole('navigation').count(), 0, 'Signed-out visitor saw workspace navigation')
    assert.equal(await button(page, 'Import dataset').count(), 0, 'Signed-out visitor saw dataset actions')
    const permission = await getStatus(page, app + '/api/workspace')
    const status = permission.status()
    if (status === 401) {
      assert.equal(typeof (await permission.json()).error, 'string', 'Expected an application authorization error')
    } else {
      assert.ok(unavailable(status), 'Expected HTTP 401 from signed-out /api/workspace; received HTTP ' + status)
    }
    console.log(device + ' ' + route + ' showed sign-in; /api/session HTTP ' + session +
      ', /api/workspace HTTP ' + status + (status === 401 ? ' (access denied).' : ' (authorization unverified).'))
    return session === 200 && status === 401
  } finally {
    await context.close()
  }
}

async function investigate(browser, app, named) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, acceptDownloads: true })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(timeout)
    await page.goto(app + '/signin' + (named ? '' : '?mode=demo'))
    const { user, demo_enabled: demoEnabled } = await (await getStatus(page, app + '/api/session')).json()
    assert.equal(user, null, 'Investigation must start with a fresh browser session')
    const runId = randomUUID()
    let workspaceUrl = app + '/api/workspace'
    if (named) {
      await page.getByLabel('Username', { exact: true }).waitFor()
      assert.equal(new URL(page.url()).origin, app, 'Unexpected credential destination')
      await page.getByLabel('Username', { exact: true }).fill(process.env.FRAUDNET_SMOKE_USERNAME)
      await page.getByLabel('Password', { exact: true }).fill(process.env.FRAUDNET_SMOKE_PASSWORD)
      await button(page, 'Sign in').click()
      await button(page, 'Import dataset').click()
      const csv = 'step,type,amount,nameOrig,nameDest\n1,TRANSFER,125,QA-A,QA-B\n2,TRANSFER,40,QA-B,QA-C\n3,PAYMENT,22,QA-A,QA-C\n'
      await page.getByLabel('Transaction file').setInputFiles({
        name: 'production-qa-' + runId + '.csv', mimeType: 'text/csv', buffer: Buffer.from(csv),
      })
      const [imported] = await Promise.all([
        page.waitForResponse(r => r.url() === app + '/api/datasets' && r.request().method() === 'POST'),
        button(page, 'Validate and import').click(),
      ])
      assert.ok(imported.ok(), 'Synthetic dataset import failed (HTTP ' + imported.status() + ')')
      const { id } = await imported.json()
      assert.ok(Number.isSafeInteger(id) && id > 0, 'Import returned no dataset identifier')
      workspaceUrl += '?dataset_id=' + id
      await page.getByText('Dataset imported.', { exact: true }).waitFor()
    } else {
      assert.ok(demoEnabled, 'The hosted demo is disabled. Run --named with a dedicated QA account.')
      await button(page, 'Open synthetic demo').click()
    }
    await page.locator('[data-node]').first().waitFor()
    await button(page, 'Run detection').click()
    await page.getByText('Scoring run complete.', { exact: true }).waitFor()
    const current = await getStatus(page, workspaceUrl)
    assert.equal(current.status(), 200)
    const ws = await current.json()
    if (named) assert.equal(ws.dataset.name, 'production-qa-' + runId + '.csv', 'Unexpected selected test fixture')
    else assert.equal(ws.dataset.synthetic, true, 'Demo requires a synthetic dataset')
    assert.ok(ws.transactions.some(tx => Number.isFinite(tx.score) && tx.model_version), 'No versioned score persisted')
    console.log('Authenticated workflow passed dataset access, detection and network rendering.')

    const title = 'Production QA synthetic transfer ' + runId
    const note = 'Synthetic acceptance check ' + runId
    await page.locator('.nx-tx').first().click()
    await button(page, 'Open investigation').click()
    await page.getByLabel('Case title').fill(title)
    await button(page, 'Create case').click()
    await page.getByRole('heading', { name: title, exact: true }).waitFor()
    await page.getByLabel('Add an observation').fill(note)
    await button(page, 'Save note').click()
    await page.getByText(note, { exact: true }).waitFor()
    await button(page, 'Submit for review').click()
    await page.getByText(/^In review · Assigned to/).waitFor()
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('link', { name: 'Export case report' }).click(),
    ])
    const contents = await fs.readFile(await download.path(), 'utf8')
    assert.ok(contents.includes(title) && contents.includes(note), 'Report is missing the synthetic evidence')
    await page.reload()
    await page.getByRole('button').filter({ hasText: title }).click()
    await page.getByText(note, { exact: true }).waitFor()
    await page.getByRole('navigation').getByRole('button', { name: 'Audit trail', exact: true }).click()
    await page.getByRole('cell', { name: /Exported.*report/i }).first().waitFor()
    await button(page, 'Sign out').click()
    await page.getByLabel('Username', { exact: true }).waitFor()
    assert.equal((await getStatus(page, app + '/api/workspace')).status(), 401, 'Logout must revoke workspace access')
    console.log('Case, note, submission, report contents, reload, audit and logout → HTTP 401 passed.')
  } finally {
    await context.close()
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: {
      'public-origin': { type: 'string' }, 'public-only': { type: 'boolean' }, named: { type: 'boolean' },
    },
  })
  assert.equal(positionals.length, 1, 'Usage: node qa/production-smoke.cjs HTTPS_APP_ORIGIN [--public-origin HTTPS_PUBLIC_ORIGIN] [--public-only | --named]')
  const app = origin(positionals[0])
  const site = values['public-origin'] ? origin(values['public-origin']) : app
  assert.ok(!(values.named && values['public-only']), 'Choose either --public-only or --named')
  if (values.named) assert.ok(process.env.FRAUDNET_SMOKE_USERNAME && process.env.FRAUDNET_SMOKE_PASSWORD,
    '--named requires FRAUDNET_SMOKE_USERNAME and FRAUDNET_SMOKE_PASSWORD in the environment')
  const browser = await chromium.launch({ executablePath: process.env.FRAUDNET_BROWSER || undefined, headless: true })
  try {
    const desktop = await checkVisitor(browser, app, site, false)
    const mobile = await checkVisitor(browser, app, site, true)
    if (values['public-only']) {
      console.log('Public-only checks passed. Investigation workflow skipped.' +
        (desktop && mobile ? '' : ' Backend acceptance is blocked by service availability.'))
      return
    }
    assert.ok(desktop && mobile, 'Backend acceptance blocked: healthy session and signed-out HTTP 401 are required.')
    await investigate(browser, app, values.named)
    console.log('Production investigation smoke test passed at ' + app)
  } finally {
    await browser.close()
  }
}
main().catch(error => {
  let message = String(error.message)
  for (const value of [process.env.FRAUDNET_SMOKE_PASSWORD, process.env.FRAUDNET_SMOKE_USERNAME]) {
    if (value) message = message.split(value).join('[redacted]')
  }
  console.error(message)
  process.exitCode = 1
})
