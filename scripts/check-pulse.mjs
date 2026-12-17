import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_HOME_STATE } from '../src/homeGoals.js'
import { FITNESS, TARGETS } from '../src/data.js'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const origin = process.env.PULSE_URL || 'http://127.0.0.1:5173'
const output = join(tmpdir(), 'baseline-pulse-check')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const errors = []
const today = new Date()
const localDate = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const todayKey = localDate(today)
const yesterday = new Date(today)
yesterday.setDate(yesterday.getDate() - 1)
const yesterdayKey = localDate(yesterday)
const month = todayKey.slice(0, 7)
const fixture = {
  'afd-theme-dark': false,
  'afd-tab': 'today',
  'afd-shell-mode': 'auto',
  'afd-home-v1': { ...DEFAULT_HOME_STATE, view: 'classic' },
  'afd-food-log': { [yesterdayKey]: [{ uid: 'fixture-meal', name: 'Test lunch', kcal: 600, protein: 40, carbs: 60, fat: 20, time: '12:00 PM' }] },
  'afd-cash-pulse': {
    currency: 'QAR', currentCash: 30000, cashAsOf: today.toISOString(), coverage: {}, oneOffs: [],
    commitments: [{ id: 'parents', name: 'Parents', amount: 2000, dueDay: 1, active: true, startMonth: month }],
  },
}

try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true })
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === '/src/cloud.jsx') return route.fulfill({ contentType: 'application/javascript', body: 'export function CloudProvider({children}) { return children } export function CloudStatus() { return null }' })
    if (url.pathname === '/food-sync.json') return route.fulfill({ json: { logs: {} } })
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { connected: false } })
    return route.continue()
  })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(data => {
    if (sessionStorage.getItem('pulse-fixture-ready')) return
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value))
    sessionStorage.setItem('pulse-fixture-ready', 'true')
  }, fixture)
  await page.goto(origin)
  await page.getByRole('button', { name: "Open today's workout", exact: true }).waitFor()
  assert.equal(await page.getByText('Daily briefing', { exact: true }).count(), 0)
  await page.screenshot({ path: join(output, 'today-mobile.png') })

  await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Cash', exact: true }).click()
  await page.locator('.cash-forecast-result').getByText('USD\u00a024,000', { exact: true }).waitFor()
  await page.locator('.cash-next-payment').getByText('Parents', { exact: true }).waitFor()
  const tabs = page.getByRole('tablist', { name: 'Payment months' }).getByRole('tab')
  await tabs.nth(1).click()
  assert.match(await page.getByRole('tabpanel').innerText(), /Due /)
  await tabs.nth(1).press('ArrowRight')
  assert.equal(await tabs.nth(2).getAttribute('aria-selected'), 'true')
  await tabs.nth(2).press('Home')
  assert.equal(await tabs.nth(0).getAttribute('aria-selected'), 'true')
  if (today.getDate() > 1) await page.locator('.cash-payment-row.is-overdue').waitFor()
  await page.locator('details[aria-label="Monthly commitments"] summary').click()
  await page.getByRole('button', { name: 'Cover months for Parents', exact: true }).click()
  const picker = page.getByRole('group', { name: 'Parents advance coverage' })
  for (const checkbox of (await picker.getByRole('checkbox').all()).slice(0, 3)) await checkbox.check()
  await picker.getByText('Cover USD\u00a06,000', { exact: true }).waitFor()
  await picker.getByRole('button', { name: 'Save coverage' }).click()
  await page.getByText('Covered through', { exact: false }).waitFor()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('afd-cash-pulse')))
  assert.equal(saved.currentCash, 30000)
  assert.equal(saved.currency, 'USD')
  assert.equal(Object.keys(saved.coverage.parents).length, 3)
  await page.getByRole('button', { name: 'Cover months for Parents', exact: true }).click()
  await picker.getByRole('checkbox').nth(4).check()
  await picker.getByText('Cover USD\u00a02,000', { exact: true }).waitFor()
  await picker.getByRole('button', { name: 'Save coverage' }).click()
  await page.getByRole('button', { name: 'Cover months for Parents', exact: true }).click()
  await picker.getByRole('checkbox').nth(4).uncheck()
  await picker.getByText('Reopen USD\u00a02,000', { exact: true }).waitFor()
  await picker.getByRole('button', { name: 'Save coverage' }).click()
  const reversed = await page.evaluate(() => JSON.parse(localStorage.getItem('afd-cash-pulse')))
  assert.equal(reversed.currentCash, 30000)
  assert.equal(Object.keys(reversed.coverage.parents).length, 3)
  await page.getByRole('button', { name: 'Add monthly commitment', exact: true }).click()
  const newPaymentDialog = page.getByRole('dialog', { name: 'Monthly commitment', exact: true })
  const amountInput = newPaymentDialog.getByLabel('Amount (USD)', { exact: true })
  for (let iteration = 0; iteration < 3; iteration++) {
    await newPaymentDialog.getByLabel('Name', { exact: true }).tap()
    await amountInput.tap()
    await amountInput.fill('1200.50')
    await page.evaluate(async iteration => {
      Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: iteration % 2 ? innerHeight : 350 })
      window.visualViewport.dispatchEvent(new Event('resize'))
      const { applyCloudState } = await import('/src/cloudSync.js')
      applyCloudState('afd-cash-pulse', { ...JSON.parse(localStorage.getItem('afd-cash-pulse')), cashAsOf: new Date().toISOString() })
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }, iteration)
    assert.ok(await amountInput.evaluate(element => element === document.activeElement), 'Amount lost focus after keyboard resize or data update')
    assert.equal(await amountInput.inputValue(), '1200.50')
  }
  await page.evaluate(() => {
    delete window.visualViewport.height
    window.visualViewport.dispatchEvent(new Event('resize'))
  })
  const closeSheetButton = newPaymentDialog.getByRole('button', { name: 'Close sheet', exact: true })
  await closeSheetButton.focus()
  await page.keyboard.press('Shift+Tab')
  assert.equal(await newPaymentDialog.getByRole('switch').evaluate(element => element === document.activeElement), true)
  await page.keyboard.press('Tab')
  assert.equal(await closeSheetButton.evaluate(element => element === document.activeElement), true)
  await page.keyboard.press('Escape')
  assert.equal(await newPaymentDialog.count(), 0)
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('afd-cash-pulse')))).commitments.length, 1)
  console.log('PASS: Cash amount retains focus and decimal draft after touch, keyboard resize and data updates; focus trap and Escape still work')
  await page.getByRole('button', { name: 'Edit Parents', exact: true }).click()
  let paymentDialog = page.getByRole('dialog', { name: 'Monthly commitment', exact: true })
  await paymentDialog.getByLabel('Amount (USD)', { exact: true }).fill('2500')
  const endMonth = localDate(new Date(today.getFullYear(), today.getMonth() + 1, 1)).slice(0, 7)
  await paymentDialog.getByLabel('Last payment month (optional)', { exact: true }).fill(endMonth)
  await paymentDialog.getByRole('button', { name: 'Delete Parents', exact: true }).click()
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('afd-cash-pulse')))).commitments.length, 1)
  await paymentDialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await paymentDialog.getByRole('button', { name: 'Save payment', exact: true }).click()
  await page.reload()
  const edited = await page.evaluate(() => JSON.parse(localStorage.getItem('afd-cash-pulse')))
  assert.equal(edited.commitments[0].endMonth, endMonth)
  assert.equal(edited.commitments[0].amount, 2500)
  assert.equal(edited.currentCash, 30000)
  await page.getByRole('button', { name: 'Add planned payment', exact: true }).click()
  paymentDialog = page.getByRole('dialog', { name: 'Planned payment', exact: true })
  await paymentDialog.getByLabel('Name', { exact: true }).fill('Test insurance')
  await paymentDialog.getByLabel('Amount (USD)', { exact: true }).fill('700')
  await paymentDialog.getByLabel('Due date', { exact: true }).fill(todayKey)
  await paymentDialog.getByRole('button', { name: 'Save payment', exact: true }).click()
  await page.getByRole('button', { name: 'Edit Test insurance', exact: true }).click()
  await paymentDialog.getByRole('button', { name: 'Delete Test insurance', exact: true }).click()
  await paymentDialog.getByRole('button', { name: 'Confirm delete', exact: true }).click()
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('afd-cash-pulse')))).oneOffs.length, 0)
  await page.getByRole('button', { name: 'Edit current cash', exact: true }).click()
  await page.getByRole('dialog', { name: 'Current cash', exact: true }).getByRole('spinbutton').fill('35000')
  await page.getByRole('button', { name: 'Update snapshot', exact: true }).click()
  await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Today', exact: true }).click()
  await page.locator('.today-cash-balance').filter({ hasText: 'USD\u00a035,000' }).waitFor()
  console.log('PASS: reversible advance coverage, preview totals, keyboard month tabs, end-month persistence, edit amounts, deletion confirmation and cash synchronization')

  await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Food', exact: true }).click()
  const foodPage = page.locator('.screen-scroll[aria-hidden="false"]')
  await foodPage.locator('.food-date-disclosure > summary').click()
  await foodPage.getByLabel('Selected date', { exact: true }).fill(yesterdayKey)
  await page.getByRole('button', { name: 'Edit Test lunch', exact: true }).click()
  await page.getByLabel('Portion multiplier', { exact: true }).fill('0.5')
  await page.getByRole('button', { name: 'Save meal', exact: true }).click()
  await page.getByRole('button', { name: 'Remove Test lunch', exact: true }).click()
  await page.locator('.food-undo').getByRole('button', { name: 'Undo', exact: true }).click()
  let log = await page.evaluate(day => JSON.parse(localStorage.getItem('afd-food-log'))[day], yesterdayKey)
  assert.equal(log.length, 1)
  assert.equal(log[0].kcal, 300)
  await page.getByRole('button', { name: 'Add Keto Pizza', exact: true }).click()
  log = await page.evaluate(day => JSON.parse(localStorage.getItem('afd-food-log'))[day], yesterdayKey)
  assert.equal(log.length, 2)
  const plateCalories = log[1].kcal
  await page.getByRole('button', { name: 'Choose portion for Keto Pizza', exact: true }).click()
  const portionDialog = page.getByRole('dialog', { name: 'Choose portion', exact: true })
  const multiplier = portionDialog.getByRole('spinbutton', { name: 'Custom portion multiplier', exact: true })
  await multiplier.fill('0.5')
  for (const width of [956, 390]) {
    await page.setViewportSize({ width, height: 844 })
    assert.equal(await multiplier.inputValue(), '0.5')
    assert.equal(await multiplier.evaluate(element => element === document.activeElement), true)
    const bounds = await portionDialog.locator('.sheet-panel').boundingBox()
    assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= width + 1 && bounds.y + bounds.height <= 845)
  }
  await portionDialog.getByRole('button', { name: 'Add ½ portion', exact: true }).click()
  await portionDialog.waitFor({ state: 'hidden' })
  log = await page.evaluate(day => JSON.parse(localStorage.getItem('afd-food-log'))[day], yesterdayKey)
  assert.equal(log.length, 3)
  assert.equal(log[2].kcal, Math.round(plateCalories / 2))
  assert.equal(log[2].portion, 0.5)
  await page.getByRole('button', { name: 'Edit plates', exact: true }).click()
  await foodPage.getByRole('region', { name: 'Plates', exact: true }).getByRole('button', { name: 'Edit Keto Pizza', exact: true }).click()
  const plateEditor = page.getByRole('dialog', { name: 'Edit plate', exact: true })
  await plateEditor.getByLabel('kcal', { exact: true }).fill(String(plateCalories + 1))
  await plateEditor.getByRole('button', { name: 'Save preset', exact: true }).click()
  await plateEditor.waitFor({ state: 'hidden' })
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('afd-presets')))).find(plate => plate.name === 'Keto Pizza').kcal, plateCalories + 1)
  await page.evaluate(async ({ day, target }) => {
    const { applyCloudState } = await import('/src/cloudSync.js')
    applyCloudState('afd-food-log', { [day]: [{ uid: 'over-target', name: 'Example meal', kcal: target + 250, protein: 40, carbs: 60, fat: 20 }] })
  }, { day: yesterdayKey, target: TARGETS.kcal })
  await foodPage.locator('.food-fuel-label').filter({ hasText: 'kcal over' }).waitFor()
  assert.equal(await foodPage.locator('.food-fuel-kcal').getAttribute('aria-label'), '250')
  assert.equal(await foodPage.getByRole('progressbar', { name: 'Calorie target progress', exact: true }).getAttribute('aria-valuenow'), '100')
  await page.evaluate(async ({ day, log }) => {
    const { applyCloudState } = await import('/src/cloudSync.js')
    applyCloudState('afd-food-log', { [day]: log })
  }, { day: yesterdayKey, log })
  await page.reload()
  await foodPage.locator('.food-date-disclosure > summary').click()
  assert.equal(await foodPage.getByLabel('Selected date', { exact: true }).inputValue(), yesterdayKey)
  assert.equal(await foodPage.locator('.food-preset-card').filter({ has: page.getByRole('button', { name: 'Add Keto Pizza', exact: true }) }).locator('.food-preset-calories').innerText(), `${plateCalories + 1} kcal`)
  await page.screenshot({ path: join(output, 'food-mobile.png') })
  console.log('PASS: backfill, portion sheets and resizing, plate editing and persistence, over-target summary, delete/undo and preserved date after reload')

  await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Fitness', exact: true }).click()
  await page.getByRole('region', { name: 'Workout progress', exact: true }).getByRole('button', { name: 'Mark exercise complete' }).waitFor()
  await page.screenshot({ path: join(output, 'fitness-mobile.png') })

  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(async width => {
      const { applyCloudState } = await import('/src/cloudSync.js')
      applyCloudState('afd-shell-mode', width < 1024 ? 'mobile' : 'desktop')
    }, width)
    const nav = width < 1024 ? page.getByRole('navigation', { name: 'Modules' }) : page.getByRole('navigation', { name: 'Sections' })
    await nav.getByRole('button', { name: width < 1024 ? 'Today' : /Overview/ }).click()
    await page.locator(width < 1024 ? '.today-restored' : '.overview-restored').waitFor()
    const dimensions = await page.evaluate(() => ({ viewport: innerWidth, content: document.body.scrollWidth }))
    assert.ok(dimensions.content <= dimensions.viewport, `Viewport overflow at ${width}`)
    const homeWidgets = page.locator(width < 1024 ? '.today-restored button.today-card' : '.overview-restored > .grid > .d-card')
    assert.equal(await homeWidgets.count(), width < 1024 ? 4 : 5)
    const widgetBounds = await homeWidgets.evaluateAll(widgets => widgets.map(widget => {
      const bounds = widget.getBoundingClientRect()
      return { left: bounds.left, right: bounds.right, overflow: widget.scrollWidth > widget.clientWidth + 1 }
    }))
    await page.screenshot({ path: join(output, `today-${width}.png`) })
    assert.ok(widgetBounds.every(bounds => bounds.left >= 0 && bounds.right <= width && !bounds.overflow), `Widget overflow at ${width}: ${JSON.stringify(widgetBounds)}`)
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await page.screenshot({ path: join(output, `today-dark-${width}.png`) })
    await page.evaluate(() => document.documentElement.classList.remove('dark'))
    await nav.getByRole('button', { name: width < 1024 ? 'Cash' : /Cash/ }).click()
    await page.getByRole('tablist', { name: 'Payment months' }).waitFor()
    const cashFits = await page.locator(width < 1024 ? '.cash-page' : '.cash-desktop').evaluate(section => {
      const elements = [section, ...section.querySelectorAll('.cash-forecast-result, .cash-forecast-details, .cash-next-payment, .cash-month-tabs, .cash-payment-row, button[role="tab"]')]
      return elements.every(element => {
        const bounds = element.getBoundingClientRect()
        return bounds.left >= 0 && bounds.right <= innerWidth + 1 && element.scrollWidth <= element.clientWidth + 1
      })
    })
    assert.ok(cashFits, `Cash overflow at ${width}`)
    await page.screenshot({ path: join(output, `cash-${width}.png`) })
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await page.screenshot({ path: join(output, `cash-dark-${width}.png`) })
    await page.evaluate(() => document.documentElement.classList.remove('dark'))
  }
  await page.locator('details[aria-label="Monthly commitments"] summary').click()
  await page.getByRole('button', { name: 'Cover months for Parents', exact: true }).click()
  await picker.getByRole('checkbox').nth(0).uncheck()
  await picker.getByRole('button', { name: 'Save coverage' }).click()
  await page.getByRole('button', { name: 'Edit Parents', exact: true }).click()
  await page.getByLabel('Last payment month (optional)', { exact: true }).fill('')
  await page.getByLabel('Active commitment', { exact: true }).uncheck()
  await page.getByRole('button', { name: 'Save payment', exact: true }).click()
  await page.getByRole('tablist', { name: 'Payment months' }).getByRole('tab').nth(1).click()
  await page.getByRole('tabpanel').getByText('No payments scheduled.', { exact: true }).waitFor()
  await page.getByRole('tablist', { name: 'Payment months' }).getByRole('tab').nth(0).click()
  await page.getByRole('tabpanel').getByText('Parents', { exact: true }).waitFor()
  const paused = await page.evaluate(() => JSON.parse(localStorage.getItem('afd-cash-pulse')))
  assert.equal(paused.currentCash, 35000)
  assert.equal(paused.commitments[0].active, false)
  assert.equal(paused.commitments[0].endMonth, null)
  assert.equal(paused.commitments[0].pausedPeriods.length, 1)
  console.log('PASS: desktop pause preserves current obligations and removes future payments')
  await page.setViewportSize({ width: 390, height: 900 })
  await page.evaluate(async () => {
    const { applyCloudState } = await import('/src/cloudSync.js')
    applyCloudState('afd-shell-mode', 'mobile')
  })
  await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Finance', exact: true }).click()
  let marketChange = page.getByRole('region', { name: 'Market value change', exact: true })
  await marketChange.getByText('No earlier snapshot to compare.', { exact: true }).waitFor()
  assert.equal(await marketChange.getByRole('table').count(), 0)
  const positionsKey = await page.evaluate(async () => {
    const { FINANCE, reconcileFinance } = await import('/src/data.js')
    const { buildFinanceSnapshot } = await import('/src/financePerformance.js')
    const finance = reconcileFinance(JSON.parse(localStorage.getItem('afd-finance')) || FINANCE)
    return buildFinanceSnapshot({ finance }).positionsKey
  })
  const history = [3, 9, 35].map(days => {
    const date = new Date(today)
    date.setDate(date.getDate() - days)
    return { date: localDate(date), msft: 80000000 + days, sarwa: 20000000, sarwaTrade: 39000, marketTotal: 100039000 + days, msftNetWorthShare: 80, positionsKey }
  })
  await page.addInitScript(() => {
    const history = sessionStorage.getItem('finance-history-fixture')
    if (history) localStorage.setItem('afd-finance-snapshots', history)
  })
  await page.evaluate(history => sessionStorage.setItem('finance-history-fixture', JSON.stringify(history)), history)
  await page.reload()
  marketChange = page.getByRole('region', { name: 'Market value change', exact: true })
  await marketChange.getByRole('table').waitFor()
  for (const days of [3, 9, 35]) await marketChange.getByRole('rowheader', { name: `${days} days`, exact: true }).waitFor()
  await page.setViewportSize({ width: 956, height: 666 })
  const portfolioLayout = await page.locator('.screen-scroll[aria-hidden="false"] .finance-layout').evaluate(element => {
    const hero = element.querySelector('.finance-overview').getBoundingClientRect()
    const trading = element.querySelector('[aria-label="Trading"]').getBoundingClientRect()
    const performance = element.querySelector('[aria-label="Market value change"]').getBoundingClientRect()
    return { topOffset: Math.abs(trading.top - performance.top), heroGap: trading.top - hero.bottom }
  })
  assert.ok(portfolioLayout.topOffset < 1 && portfolioLayout.heroGap >= 12 && portfolioLayout.heroGap <= 24, JSON.stringify(portfolioLayout))
  await page.setViewportSize({ width: 390, height: 900 })
  await marketChange.getByText('Purchases, sales, and property excluded.', { exact: false }).waitFor()
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const fits = await marketChange.evaluate(section => {
      const bounds = section.getBoundingClientRect()
      return bounds.left >= 0 && bounds.right <= innerWidth && section.scrollWidth <= section.clientWidth + 1 && [...section.querySelectorAll('th, td, dd, strong')].every(element => element.scrollWidth <= element.clientWidth + 1)
    })
    assert.ok(fits, `Market change overflow at ${width}`)
  }
  await page.evaluate(history => sessionStorage.setItem('finance-history-fixture', JSON.stringify(history)), history.slice(-1))
  await page.reload()
  await marketChange.locator('.capital-pulse-result').waitFor()
  assert.equal(await marketChange.getByRole('table').count(), 0)
  await page.evaluate(history => sessionStorage.setItem('finance-history-fixture', JSON.stringify(history.map(item => ({ ...item, positionsKey: 'before-purchase' })))), history)
  await page.reload()
  await marketChange.getByText('Purchases and sales are not gains.', { exact: false }).waitFor()
  assert.equal(await marketChange.locator('.capital-pulse-result').count(), 0)
  assert.equal(await marketChange.getByRole('table').count(), 0)
  console.log('PASS: market change empty state, actual periods, baseline resets, deduplication and large-value layout')
  const reviewContext = await browser.newContext({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' })
  await reviewContext.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === '/src/cloud.jsx') return route.fulfill({ contentType: 'application/javascript', body: 'export function CloudProvider({children}) { return children } export function CloudStatus() { return null }' })
    if (url.pathname === '/src/supabase.js') return route.fulfill({ contentType: 'application/javascript', body: 'export const hasSupabaseConfig=true; export const supabase={auth:{getSession:async()=>({data:{session:window.reviewUser ? {access_token:window.reviewUser,user:{id:window.reviewUser}}:null}})}};' })
    if (url.pathname === '/food-sync.json') return route.fulfill({ json: { logs: { [todayKey]: [{ uid: 'review-sync', name: 'Imported review meal', kcal: 300, protein: 20, carbs: 30, fat: 10 }] } } })
    if (url.pathname.startsWith('/api/whoop/')) return route.fulfill({ json: { connected: true, kcal: 1200, cycles: [], owner: route.request().headers().authorization } })
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} })
    if (url.pathname.startsWith('/yq/')) return route.abort()
    return route.continue()
  })
  await reviewContext.addInitScript(({ day, homeState }) => {
    window.reviewUser = null
    if (sessionStorage.getItem('review-ready')) return
    localStorage.setItem('afd-tab', JSON.stringify('food'))
    localStorage.setItem('afd-home-v1', JSON.stringify({ ...homeState, view: 'classic' }))
    localStorage.setItem('afd-food-day', JSON.stringify(day))
    localStorage.setItem('afd-food-log', JSON.stringify({ [day]: [{ uid: 'review-sync', name: 'Imported review meal', kcal: 300, protein: 20, carbs: 30, fat: 10 }] }))
    localStorage.setItem('afd-presets', JSON.stringify([{ id: 'p2', name: 'Edited pizza', kcal: 999, protein: 40, carbs: 30, fat: 20, category: 'Meals' }]))
    sessionStorage.setItem('review-ready', 'true')
  }, { day: todayKey, homeState: DEFAULT_HOME_STATE })
  const review = await reviewContext.newPage()
  review.on('pageerror', error => errors.push(error.message))
  await review.goto(origin)
  await review.getByRole('button', { name: 'Remove Imported review meal', exact: true }).click()
  await review.reload()
  await review.getByRole('button', { name: 'Add Edited pizza', exact: true }).waitFor()
  assert.equal(await review.getByRole('button', { name: 'Remove Imported review meal', exact: true }).count(), 0)
  const restoredPresets = await review.evaluate(() => JSON.parse(localStorage.getItem('afd-presets')))
  assert.equal(restoredPresets.length, 1)
  assert.equal(restoredPresets[0].kcal, 999)
  assert.deepEqual(await review.evaluate(async () => {
    const api = await import('/src/whoop.js')
    const before = await api.fetchWhoopCalories()
    window.reviewUser = 'review-A'
    const first = await api.fetchWhoopCalories()
    window.reviewUser = 'review-B'
    const second = await api.fetchWhoopCalories()
    return { before: before.connected, first: first.owner, second: second.owner }
  }), { before: false, first: 'Bearer review-A', second: 'Bearer review-B' })
  assert.deepEqual(await review.evaluate(async () => {
    const { importData } = await import('/src/backup.js')
    const cloud = await import('/src/cloudSync.js')
    localStorage.removeItem('afd-cloud-dirty-keys')
    await importData(new Blob([JSON.stringify({ app: 'afd-os', version: 1, data: { 'afd-cash-pulse': { currency: 'QAR', currentCash: 12345, commitments: [], oneOffs: [], coverage: {} } } })]))
    return {
      cash: JSON.parse(localStorage.getItem('afd-cash-pulse')).currentCash,
      preserve: cloud.shouldPreserveHydrationChange('user1', 'user1', false, cloud.isCloudStateDirty('afd-cash-pulse')),
      programSynced: cloud.CLOUD_STATE_KEYS.includes('afd-program-v3'),
      progressSynced: cloud.CLOUD_STATE_KEYS.includes('afd-fit-exercise-progress'),
    }
  }), { cash: 12345, preserve: true, programSynced: true, progressSynced: true })
  assert.deepEqual(await review.evaluate(async () => {
    const { holdingValue, sarwaTotal } = await import('/src/data.js')
    const { SAMPLE_FINANCE } = await import('/scripts/fixtures/finance.mjs')
    const empty = { ...SAMPLE_FINANCE.sarwa, holdings: SAMPLE_FINANCE.sarwa.holdings.map(holding => ({ ...holding, units: 0 })) }
    return [holdingValue(empty.holdings[0], { 'ISDW.L': { price: 100 } }), sarwaTotal(empty, null)]
  }), [0, 0])
  await review.getByRole('button', { name: 'Add Edited pizza', exact: true }).click()
  for (const width of [320, 390, 430, 1024, 1440]) {
    await review.setViewportSize({ width, height: 900 })
    const desktop = width >= 1024
    const navigation = review.getByRole('navigation', { name: desktop ? 'Sections' : 'Modules' })
    for (const module of ['Today', 'Finance', 'Cash', 'Food', 'Fitness']) {
      await navigation.getByRole('button', { name: desktop ? new RegExp(module === 'Today' ? 'Overview' : module) : module, exact: !desktop }).click()
      const root = desktop ? review.locator('.d-enter').first() : module === 'Today' ? review.locator('.today-restored') : review.locator('.screen-scroll[aria-hidden="false"] .boot > div').first()
      for (const dark of [false, true]) {
        await review.evaluate(dark => document.documentElement.classList.toggle('dark', dark), dark)
        const overflowing = await root.evaluate(root => [...root.querySelectorAll('.panel,.d-card,.today-card,.food-hero,.food-journal-entry')].filter(element => {
          const bounds = element.getBoundingClientRect()
          return bounds.right > innerWidth + 2 || element.scrollWidth > element.clientWidth + 2
        }).map(element => element.textContent.slice(0, 70)))
        assert.deepEqual(overflowing, [], `${module} overflow at ${width}, dark=${dark}`)
        if (!desktop && module === 'Today') {
          const gaps = await root.evaluate(root => [...root.children].slice(1).map((node, index) => Math.round(node.getBoundingClientRect().top - root.children[index].getBoundingClientRect().bottom)))
          assert.deepEqual(gaps, [16, 16, 16])
        }
        await review.screenshot({ path: join(output, `review-${module.toLowerCase()}-${width}-${dark ? 'dark' : 'light'}.png`) })
      }
    }
  }
  await review.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: /Food/ }).click()
  await review.getByPlaceholder('kcal', { exact: true }).fill('-100')
  await review.getByRole('button', { name: 'Log meal', exact: true }).click()
  assert.equal(await review.getByPlaceholder('kcal', { exact: true }).inputValue(), '-100')
  assert.ok(await review.evaluate(() => Object.values(JSON.parse(localStorage.getItem('afd-food-log'))).flat().every(entry => entry.kcal >= 0)))
  await review.evaluate(({ day, name }) => {
    localStorage.setItem('afd-sessions', JSON.stringify([{ date: day, idx: 0, name, weights: {} }]))
    localStorage.setItem('afd-tab', JSON.stringify('fitness'))
  }, { day: todayKey, name: FITNESS.program[0].name })
  await review.reload()
  await review.getByRole('button', { name: 'Undo workout', exact: true }).waitFor()
  assert.equal(await review.locator('.workout-focus h2').innerText(), FITNESS.program[0].name)
  await review.keyboard.press('Meta+l')
  const quickLog = review.getByRole('dialog', { name: 'Quick log', exact: true })
  await quickLog.waitFor()
  for (const width of [320, 390, 1440]) {
    await review.setViewportSize({ width, height: 900 })
    assert.ok(await quickLog.evaluate(root => {
      const panel = root.querySelector('.panel')
      return panel.scrollWidth <= panel.clientWidth + 1
    }), `Quick Log overflow at ${width}`)
  }
  await reviewContext.close()
  console.log('PASS: reload persistence, WHOOP isolation, restore preservation, zero holdings, input validation, recorded workout and all-page spacing in both themes')
  assert.deepEqual(errors, [])
  console.log('PASS: mobile/desktop layout smoke tests; no uncaught browser errors')
  console.log(`Screenshots: ${output}`)
} finally {
  await browser.close()
}