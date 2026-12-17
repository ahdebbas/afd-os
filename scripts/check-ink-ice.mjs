import assert from 'node:assert/strict'
import { dateKey } from '../src/dates.js'
import { buildFinanceSnapshot } from '../src/financePerformance.js'
import { financeQuoteSymbols, mergeQuoteResults } from '../src/quoteCache.js'
import { SAMPLE_FINANCE } from './fixtures/finance.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const origin = process.env.PULSE_URL || 'http://127.0.0.1:5173'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const now = new Date()
const day = offset => dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset))
const today = day(0)
const symbols = financeQuoteSymbols(SAMPLE_FINANCE)
const positionsKey = buildFinanceSnapshot({ finance: SAMPLE_FINANCE }).positionsKey
const cache = mergeQuoteResults(null, symbols.map(() => ({
  status: 'fulfilled', value: { price: 100, changePct: 0, currency: 'USD' },
})), now.toISOString(), symbols)

try {
  for (const reduced of [false, true]) {
    let msft = 100
    let loseQuotes = false
    const errors = []
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block',
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    })
    await context.route('**/*', route => {
      const { origin: source, pathname } = new URL(route.request().url())
      if (source !== origin) return route.abort()
      if (pathname === '/src/cloud.jsx') return route.fulfill({ contentType: 'application/javascript', body: 'export const CloudProvider=({children})=>children; export const CloudStatus=()=>null;' })
      if (pathname === '/src/supabase.js') return route.fulfill({ contentType: 'application/javascript', body: 'export const supabase={auth:{getSession:async()=>({data:{session:{access_token:"test-only"}}})}};' })
      if (pathname === '/api/ai/parse-food-image') return route.fulfill({ json: { items: [
        { name: 'Sample lunch', kcal: 400, protein: 25, carbs: 35, fat: 12 },
      ] } })
      if (pathname.startsWith('/api/')) return route.fulfill({ json: { connected: false } })
      if (pathname.startsWith('/yq/')) return loseQuotes ? route.fulfill({ status: 503 }) : route.fulfill({ json: {
        chart: { result: [{ meta: { regularMarketPrice: pathname.endsWith('/MSFT') ? msft : 100, chartPreviousClose: 100, currency: 'USD' } }] },
      } })
      if (pathname === '/food-sync.json') return route.fulfill({ json: { logs: {} } })
      return route.continue()
    })
    await context.addInitScript(state => {
      for (const [key, value] of Object.entries(state)) localStorage.setItem(key, JSON.stringify(value))
      const animate = Element.prototype.animate
      window.designMotion = []
      Element.prototype.animate = function (frames, options) {
        window.designMotion.push({ target: this.className, duration: options?.duration })
        return animate.call(this, frames, options)
      }
      document.addEventListener('animationstart', event => window.designMotion.push({ name: event.animationName }))
    }, {
      'afd-tab': 'fitness', 'afd-shell-mode': 'mobile', 'afd-theme-dark': !reduced,
      'afd-active-workout-program': 'beirut', 'afd-finance': SAMPLE_FINANCE, 'afd-quotes': cache,
      'afd-fit-exercise-progress': {}, 'afd-sessions': [
        { date: day(-8), idx: 0, programId: 'beirut', name: 'Fixture session', weights: { 'Barbell Back Squat': 55 } },
      ],
      'afd-cash-pulse': {
        currentCash: 800, cashAsOf: now.toISOString(), commitments: [],
        oneOffs: [{ id: 'fixture-rent', name: 'Sample rent', amount: 300, dueDate: today }], coverage: {},
      },
      'afd-finance-snapshots': [2, 9].map(days => ({
        date: day(-days), positionsKey, msft: 1000, sarwa: 400, sarwaTrade: 1800, marketTotal: 3200 + days, msftNetWorthShare: 1,
      })),
    })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(origin)
    const mobile = page.getByRole('navigation', { name: 'Modules' })
    const open = name => mobile.getByRole('button', { name, exact: true }).click()
    const current = page.locator('.screen-scroll[aria-hidden="false"]')
    const focus = current.getByRole('region', { name: 'Workout progress' })
    const logs = () => page.evaluate(() => JSON.parse(localStorage.getItem('afd-food-log')) || {})
    const sessions = () => page.evaluate(() => JSON.parse(localStorage.getItem('afd-sessions')))
    const motion = () => page.evaluate(() => window.designMotion)
    const resetMotion = () => page.evaluate(() => { window.designMotion.length = 0 })

    await current.getByRole('button', { name: 'Beirut Workout', exact: true }).click()
    await current.getByRole('button', { name: /^Beirut Day A/ }).click()
    await focus.getByText('Last time: 55 kg').waitFor()
    await focus.getByRole('button', { name: '180s rest' }).click()
    await page.getByRole('button', { name: 'Cancel rest timer' }).waitFor()
    assert.ok(await focus.getByRole('button', { name: 'Rest running' }).isDisabled())
    await page.setViewportSize({ width: 956, height: 666 })
    await page.getByRole('button', { name: 'Cancel rest timer' }).click()
    await focus.getByRole('button', { name: 'Mark exercise complete' }).click()
    await focus.getByText('Barbell Bench Press', { exact: true }).waitFor()
    assert.equal(await focus.getByRole('progressbar').getAttribute('aria-valuenow'), '1')
    assert.equal((await sessions()).length, 1)
    if (!reduced) await page.waitForFunction(() => window.designMotion.some(item => item.name === 'workout-advance'))
    else assert.equal((await motion()).filter(item => item.name === 'workout-advance').length, 0)
    await resetMotion()
    await page.evaluate(async () => (await import('/src/cloudSync.js')).applyCloudState('afd-shell-mode', 'desktop'))
    const desktop = page.getByRole('navigation', { name: 'Sections' })
    await desktop.getByRole('button', { name: /Fitness/ }).waitFor()
    const desktopWorkout = page.getByRole('region', { name: 'Workout progress' })
    await desktopWorkout.getByText('Barbell Bench Press', { exact: true }).waitFor()
    assert.equal(await desktopWorkout.getByRole('progressbar').getAttribute('aria-valuenow'), '1')
    assert.equal((await motion()).filter(item => item.name === 'workout-advance').length, 0)
    await page.evaluate(async () => (await import('/src/cloudSync.js')).applyCloudState('afd-shell-mode', 'mobile'))
    await page.setViewportSize({ width: 390, height: 844 })
    await open('Food')
    const composer = current.getByRole('region', { name: 'Log a meal', exact: true })
    await composer.getByLabel('Describe what you ate').fill('rice and chicken')
    await composer.getByRole('button', { name: 'Estimate nutrition' }).click()
    await composer.getByRole('heading', { name: 'Review estimate' }).waitFor()
    assert.equal((await logs())[today]?.length ?? 0, 0)
    await composer.getByLabel('protein', { exact: true }).fill('27.5')
    await composer.getByRole('button', { name: 'Log meal' }).click()
    const receipt = page.locator('.island-toast')
    await receipt.getByText('Sample lunch logged', { exact: false }).waitFor()
    assert.match(await receipt.innerText(), /400 kcal · 27.5 g protein/)
    if (!reduced) await page.waitForFunction(() => window.designMotion.some(item => item.name === 'mark-confirmed'))
    else assert.equal((await motion()).filter(item => item.name === 'mark-confirmed').length, 0)
    assert.equal((await logs())[today][0].protein, 27.5)
    await receipt.getByRole('button', { name: 'Undo' }).click()
    assert.equal((await logs())[today].length, 0)
    assert.equal(await current.getByRole('progressbar', { name: 'Calorie target progress' }).getAttribute('aria-valuenow'), null)

    await open('Cash')
    await resetMotion()
    const forecast = current.locator('.cash-forecast-result')
    await forecast.getByText('USD\u00a0500', { exact: true }).waitFor()
    await current.getByRole('button', { name: /^Cover Sample rent/ }).click()
    await forecast.getByText('USD\u00a0800', { exact: true }).waitFor()
    assert.match(await current.getByRole('tabpanel').getByRole('status').textContent(), /Sample rent marked covered. Saved cash unchanged./)
    assert.equal(await current.getByRole('progressbar').getAttribute('aria-valuenow'), '1')
    if (!reduced) await page.waitForFunction(() => window.designMotion.some(item => item.name === 'mark-confirmed'))
    await current.getByRole('button', { name: /^Uncover Sample rent/ }).click()
    await forecast.getByText('USD\u00a0500', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('afd-cash-pulse')).currentCash), 800)

    await open('Finance')
    if (reduced) assert.equal((await motion()).filter(item => item.name === 'mark-confirmed' || item.name === 'workout-advance').length, 0)
    const refresh = current.getByRole('button', { name: 'Refresh market data' })
    const market = current.getByRole('region', { name: 'Market value change' })
    const result = () => market.locator('.capital-pulse-result > strong').textContent()
    let before = await result()
    await market.getByRole('button', { name: '2 days', exact: true }).click()
    assert.notEqual(await result(), before)
    assert.equal(await market.getByRole('button', { name: '2 days', exact: true }).getAttribute('aria-pressed'), 'true')
    await resetMotion()
    before = await result()
    await refresh.click()
    await refresh.getByText('Live', { exact: true }).waitFor()
    assert.equal(await result(), before)
    assert.equal((await motion()).filter(item => item.target === 'capital-pulse-result').length, 0)
    msft = 170
    await refresh.click()
    await market.locator('.market-contributors').getByText('+USD\u00a01,040', { exact: true }).waitFor()
    assert.notEqual(await result(), before)
    assert.equal((await motion()).filter(item => item.target === 'capital-pulse-result' && item.duration === 220).length, reduced ? 0 : 1)
    loseQuotes = true
    await resetMotion()
    await refresh.click()
    await market.getByText('Last known prices', { exact: true }).waitFor()
    assert.equal((await motion()).filter(item => item.target === 'capital-pulse-result').length, 0)
    assert.deepEqual(errors, [])
    console.log(`PASS ${reduced ? 'Reduce Motion' : 'normal motion'}: workout, review/receipt/Undo, reversible cash coverage, and selective quote emphasis`)
    await context.close()
  }
} finally {
  await browser.close()
}
