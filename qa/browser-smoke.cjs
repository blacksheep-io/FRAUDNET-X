const assert = require('node:assert/strict')
const { spawn, spawnSync } = require('node:child_process')
const { randomBytes } = require('node:crypto')
const { once } = require('node:events')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const readline = require('node:readline')
const { chromium } = require('playwright')

const root = path.resolve(__dirname, '..')
const python = process.env.FRAUDNET_PYTHON || 'python'
const button = (page, name) => page.getByRole('button', { name, exact: true })

function provisionReviewer(dbPath, password) {
  const code = [
    'import sys',
    'from contextlib import closing',
    'from backend import store',
    'store.initialize(sys.argv[1])',
    'with closing(store.connect(sys.argv[1])) as db, db:',
    '    password = sys.stdin.read()',
    '    store.add_user(db, "test-reviewer", password, "supervisor")',
    '    store.add_user(db, "test-analyst", password, "analyst")',
  ].join('\n')
  const task = spawnSync(python, ['-c', code, dbPath], {
    cwd: root, input: password, encoding: 'utf8', windowsHide: true,
  })
  if (task.error) throw task.error
  assert.equal(task.status, 0, task.stderr)
}

function listen(server) {
  const lines = readline.createInterface({ input: server.stdout })
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Test server did not start.')), 10000)
    server.once('error', reject)
    server.once('exit', code => {
      clearTimeout(timer)
      reject(new Error('Test server exited (' + code + ').'))
    })
    lines.on('line', line => {
      const match = line.match(/http:\/\/127\.0\.0\.1:\d+/)
      if (match) {
        clearTimeout(timer)
        lines.close()
        resolve(match[0])
      }
    })
  })
}

async function navigate(page, name) {
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
  await page.getByRole('heading', { name, level: 1, exact: true }).waitFor()
}

async function openCase(page, title) {
  await page.locator('.nx-tx').first().click()
  await button(page, 'Open investigation').click()
  await page.getByLabel('Case title').fill(title)
  await button(page, 'Create case').click()
  await page.getByRole('heading', { name: title, exact: true }).waitFor()
}

async function exerciseDemo(page) {
  await button(page, 'Open synthetic demo').click()
  await page.locator('[data-node]').first().waitFor()
  const nodes = await page.locator('[data-node]').count()
  assert.ok(nodes > 2, 'The seeded data should supply connected accounts.')
  await button(page, 'Run detection').click()
  await page.getByText('Scoring run complete.', { exact: true }).waitFor()
  await navigate(page, 'Overview')
  await page.getByRole('heading', { name: 'Highest scored transfers' }).waitFor()
  await navigate(page, 'Transactions')
  const reference = await page.locator('tbody tr').first().locator('td').first().innerText()
  await page.getByLabel('Search transfers').fill(reference)
  const csvDownload = page.waitForEvent('download')
  await button(page, 'Export CSV').click()
  const csvFile = await csvDownload
  const csv = await fs.readFile(await csvFile.path(), 'utf8')
  assert.equal(csv.split(/\r?\n/).length, 2)
  assert.ok(csv.includes(reference))
  await navigate(page, 'Profile')
  await page.getByRole('heading', {name:'Sign-in credentials'}).waitFor()
  await navigate(page, 'Settings')
  await page.getByLabel('Use compact ledger rows').check()
  await page.reload()
  assert.ok(await page.getByLabel('Use compact ledger rows').isChecked())
  await navigate(page, 'Research lab')
  await page.getByRole('img', { name: /precision.recall curve/i }).waitFor()
  await page.locator('table tbody button').last().click()
  await navigate(page, 'Network explorer')
  if (process.argv.includes('--screenshot')) {
    await page.screenshot({ path: path.join(root, 'docs', 'network-explorer.png'), fullPage: true })
  }
  await button(page, '1 hop').click()
  assert.ok(await page.locator('[data-node]').count() <= nodes)
  await button(page, 'Network').click()
  const currentAccount = await page.locator('.nx-identity h3').innerText()
  const tx = await page.locator('.nx-tx').first().getAttribute('aria-label')
  const peer = await page.locator('.nx-tx-peer b').first().innerText()
  await page.getByLabel('Search accounts', { exact: true }).fill(peer)
  await page.getByLabel('Search accounts', { exact: true }).press('Enter')
  assert.equal(await page.locator('.nx-identity h3').innerText(), peer)
  await button(page, 'Trace path').click()
  const search = page.getByLabel('Search destination account')
  await search.fill(currentAccount)
  await search.press('Enter')
  await page.locator('.nx-path').getByText(/transfer link|No directed path/).waitFor()
  await button(page, 'Network').click()
  assert.ok(tx)
  await openCase(page, 'Synthetic network review')
  const note = 'Observed a transfer between the selected synthetic accounts.'
  await page.getByLabel('Add an observation').fill(note)
  await button(page, 'Save note').click()
  await page.getByText(note, { exact: true }).waitFor()
  await button(page, 'Submit for review').click()
  await page.getByText(/^In review · Assigned to/).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Close reviewed case' }).count(), 0)
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Export case report' }).click()
  const download = await downloadPromise
  const report = await fs.readFile(await download.path(), 'utf8')
  assert.ok(report.includes(note) && report.includes('Synthetic network review'))
  await page.reload()
  await page.getByRole('navigation').getByRole('button', { name: /^Case files/ }).click()
  await page.getByText(note, { exact: true }).waitFor()
  await navigate(page, 'Audit trail')
  await page.getByRole('cell', { name: /Exported.*report/i }).first().waitFor()
  await button(page, 'Sign out').click()
}

async function exerciseTeamReview(page, password) {
  await page.getByRole('heading', { name: 'Investigator sign-in', exact: true }).waitFor()
  await page.getByLabel('Username', { exact: true }).fill('test-reviewer')
  await page.getByLabel('Password', { exact: true }).fill(password)
  await button(page, 'Sign in').click()
  await button(page, 'Import dataset').click()
  const upload = page.getByLabel('Transaction file')
  await upload.setInputFiles({ name: 'invalid.csv', mimeType: 'text/csv', buffer: Buffer.from('wrong,header\n1,2\n') })
  await button(page, 'Validate and import').click()
  await page.getByRole('alert').waitFor()
  const csv = 'step,type,amount,nameOrig,nameDest\n1,TRANSFER,125,A,B\n2,TRANSFER,40,B,C\n3,TRANSFER,75,A,C\n'
  await upload.setInputFiles({ name: 'synthetic-example.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await button(page, 'Validate and import').click()
  await page.getByText('Dataset imported.', { exact: true }).waitFor()
  await button(page, 'Run detection').click()
  await page.getByText('Scoring run complete.', { exact: true }).waitFor()
  await openCase(page, 'Review of imported CSV')
  await page.getByLabel('Assigned investigator').selectOption('test-analyst')
  await button(page,'Save assignment').click()
  await page.getByText(/^Open · Assigned to test-analyst$/).waitFor()
  await button(page, 'Submit for review').click()
  await button(page, 'Return for more evidence').click()
  await button(page, 'Submit for review').click()
  await button(page, 'Close reviewed case').click()
  await page.getByText(/^Closed · Assigned to/).waitFor()
}

async function main() {
  await fs.access(path.join(root, 'frontend', 'dist', 'index.html'))
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fraudnet-browser-'))
  const db = path.join(dir, 'test.sqlite3')
  const password = randomBytes(24).toString('hex')
  let server, browser
  try {
    provisionReviewer(db, password)
    server = spawn(python, ['-m', 'backend.server', '--db', db, '--port', '0'], {
      cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'],
    })
    const url = await listen(server)
    browser = await chromium.launch({ headless: true, executablePath: process.env.FRAUDNET_BROWSER || undefined })
    const page = await browser.newPage({ viewport: { width: 1536, height: 1000 }, deviceScaleFactor: 1 })
    page.setDefaultTimeout(6500)
    const errors = []
    page.on('pageerror', error => { errors.push(error.message); console.error(error.message) })
    const apiRequests=[]
    page.on('request', request=>{if(request.url().startsWith(url+'/api/'))apiRequests.push(request.url())})
    await page.goto(url)
    await page.getByRole('heading',{name:/Trace a transfer/}).waitFor()
    await button(page,'Inspect sample transfer TX-041-00001').click()
    await page.getByText('856.77',{exact:true}).waitFor()
    assert.equal(apiRequests.length,0,'Public landing should read no private API')
    if(process.argv.includes('--screenshot'))await page.screenshot({path:path.join(root,'docs','landing-page.png')})
    assert.equal((await page.request.get(url+'/api/workspace')).status(),401)
    await page.goto(url+'/app/cases')
    await page.waitForURL(/\/signin\?next=%2Fapp%2Fcases$/)
    await page.getByLabel('Username',{exact:true}).waitFor()
    assert.equal(await page.getByRole('navigation').count(),0)
    await page.goto(url)
    await page.getByRole('link',{name:'Launch synthetic demo'}).first().click()
    await exerciseDemo(page)
    await exerciseTeamReview(page, password)
    const mobile=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true})
    mobile.setDefaultTimeout(6500)
    await mobile.goto(url)
    await mobile.getByRole('heading',{name:/Trace a transfer/}).waitFor()
    assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Landing mobile overflow')
    await mobile.goto(url+'/app/transactions')
    await mobile.getByRole('button',{name:'Try the synthetic demo'}).click()
    await button(mobile,'Open synthetic demo').click()
    await mobile.getByRole('heading',{name:'Transactions',exact:true,level:1}).waitFor()
    assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Transactions mobile overflow')
    await button(mobile,'Toggle navigation').click()
    await navigate(mobile,'Network explorer')
    await mobile.locator('[data-node]').first().waitFor()
    assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Network mobile overflow')
    await button(mobile,'Toggle navigation').click()
    await button(mobile,'Sign out').click()
    await mobile.getByLabel('Username',{exact:true}).waitFor()
    assert.equal((await mobile.request.get(url+'/api/workspace')).status(),401)
    await mobile.goto(url+'/app/research')
    await mobile.getByRole('heading',{name:'Investigator sign-in',exact:true}).waitFor()
    await mobile.close()
    assert.deepEqual(errors, [], 'Unexpected browser errors')
    console.log('Browser smoke test passed for demo and team workflows.')
  } finally {
    if (browser) await browser.close()
    if (server && server.exitCode === null && server.pid) {
      const exited = once(server, 'exit')
      server.kill()
      await exited
    }
    await fs.rm(dir, { recursive: true, force: true })
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
