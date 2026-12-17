import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DEFAULT_HOME_STATE } from '../src/homeGoals.js'
import { SAMPLE_FINANCE } from './fixtures/finance.mjs'
import { buildFinanceSnapshot, toMarketSnapshot } from '../src/financePerformance.js'
import { usd } from '../src/data.js'

const playwright = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const engine = process.env.PLAYWRIGHT_BROWSER || 'chromium'
const origin = process.env.PULSE_URL || 'http://127.0.0.1:5173'
const cashAsOf = new Date().toISOString()
const browser = await playwright[engine].launch({ ...(engine === 'chromium' ? { channel: 'chrome' } : {}), headless: true })
const errors = []
const viewports = [
  { width: 466, height: 678 },
  { width: 956, height: 666 },
  { width: 666, height: 956 },
  { width: 390, height: 844 },
  { width: 840, height: 760 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 360, height: 740 },
  { width: 540, height: 720 },
  { width: 720, height: 720 },
  { width: 1100, height: 820 },
  { width: 1280, height: 900 },
  { width: 844, height: 390 },
  { width: 375, height: 667 },
]

try {
  for (const standalone of [true, false]) {
    for (const dark of [false, true]) {
      for (const homeView of ['trajectory', 'classic']) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        reducedMotion: 'reduce',
      })
      await context.route('**/*', async route => {
        const url = new URL(route.request().url())
        if (url.origin !== origin) return route.abort()
        if (url.pathname === '/src/cloud.jsx') return route.fulfill({
          contentType: 'application/javascript',
          body: 'export function CloudProvider({children}) { return children } export function CloudStatus() { return null }',
        })
        if (standalone && url.pathname === '/src/index.css') {
          const response = await route.fetch()
          return route.fulfill({ response, body: (await response.text()).replaceAll('(display-mode: standalone)', '(min-width: 0px)') })
        }
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { connected: false } })
        if (url.pathname.startsWith('/yq/')) return route.fulfill({ status: 503, body: 'Offline fixture' })
        if (url.pathname === '/food-sync.json') return route.fulfill({ json: { logs: {} } })
        return route.continue()
      })
      const page = await context.newPage()
      page.on('pageerror', error => errors.push(error.message))
      await page.addInitScript(({ standalone, dark, homeView, homeState }) => {
        Object.defineProperty(navigator, 'standalone', { value: standalone })
        localStorage.setItem('afd-shell-mode', JSON.stringify('auto'))
        localStorage.setItem('afd-tab', JSON.stringify('finance'))
        localStorage.setItem('afd-theme-dark', JSON.stringify(dark))
        localStorage.setItem('afd-home-v1', JSON.stringify({ ...homeState, view: homeView }))
        localStorage.setItem('afd-inbody', '[]')
      }, { standalone, dark, homeView, homeState: DEFAULT_HOME_STATE })
      if (standalone && engine === 'chromium') {
        const cdp = await context.newCDPSession(page)
        await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34, left: 24, right: 24 } })
      }
      await page.goto(origin)
      const dock = page.getByRole('navigation', { name: 'Modules' })
      await dock.waitFor()
      const contrast = await page.evaluate(() => {
        const style = getComputedStyle(document.body)
        const luminance = token => {
          const value = style.getPropertyValue(token).trim().replace('#', '')
          const channels = [0, 2, 4].map(index => parseInt(value.slice(index, index + 2), 16) / 255)
            .map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
          return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722
        }
        return ['--ink', '--ink-2', '--ink-3', '--acc-fit'].flatMap(text => ['--bg', '--surface', '--chip', '--field'].map(background => {
          const values = [luminance(text), luminance(background)].sort((a, b) => b - a)
          return { text, background, ratio: (values[0] + .05) / (values[1] + .05) }
        }))
      })
      assert.ok(contrast.every(item => item.ratio >= 4.5), JSON.stringify(contrast))
      if (standalone) {
        // Model WebKit resolving fixed edges against a shorter containing block.
        await page.addStyleTag({ content: '#root { height: calc(100dvh - 54px); transform: translateZ(0); }' })
      }
      const checkDock = async () => {
        await page.waitForFunction(() => {
          const shell = document.querySelector('.mobile-app')
          const viewportBottom = (visualViewport?.height ?? innerHeight) + (visualViewport?.offsetTop ?? 0)
          return shell && Math.abs(shell.getBoundingClientRect().bottom - viewportBottom) < 1
        }, undefined, { timeout: 5000 }).catch(async error => {
          const geometry = await page.locator('.mobile-app').evaluate(element => ({
            bounds: element.getBoundingClientRect().toJSON(),
            height: getComputedStyle(element).height,
            declaredHeight: element.style.getPropertyValue('--app-viewport-height'),
            viewport: { height: visualViewport?.height, top: visualViewport?.offsetTop, width: innerWidth },
          }))
          throw new Error(`${error.message}: ${JSON.stringify(geometry)}`)
        })
        const metrics = await page.evaluate(() => {
          const dock = document.querySelector('.mobile-dock-rail')
          const style = getComputedStyle(dock)
          const buttons = [...dock.querySelectorAll('button')]
          const bounds = dock.getBoundingClientRect()
          const scroll = document.querySelector('.screen-scroll[aria-hidden="false"]')
          scroll.scrollTop = scroll.scrollHeight
          const fontMetrics = document.createElement('canvas').getContext('2d')
          const baseline = element => {
            const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()
            const character = [...text.data][0]
            const range = document.createRange()
            range.setStart(text, 0)
            range.setEnd(text, character.length)
            const style = getComputedStyle(element)
            fontMetrics.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
            return range.getBoundingClientRect().bottom - fontMetrics.measureText(character).fontBoundingBoxDescent
          }
          const cashRows = [...scroll.querySelectorAll('.cash-payment-row')]
            .map(row => [row.querySelector('span > strong'), row.querySelector(':scope > strong')])
          const nextPayment = scroll.querySelector('.cash-next-payment')
          if (nextPayment) cashRows.push([nextPayment.querySelector('div > strong'), nextPayment.querySelector(':scope > strong')])
          const mealRows = [...scroll.querySelectorAll('.food-journal-content')]
            .map(row => [row.querySelector('h3'), row.querySelector(':scope > div:first-child > div:last-child > div:first-child')])
          const active = dock.querySelector('[aria-current="page"]')
          const workout = scroll.querySelector('.fitness-workspace')
          const console = workout?.querySelector('.fitness-console')
          const exercises = workout?.querySelector('.fitness-exercises')
          const rows = exercises ? [...exercises.children].slice(0, 2).map(row => row.getBoundingClientRect().toJSON()) : []
          const finance = scroll.querySelector('.finance-layout')
          const cash = scroll.querySelector('.cash-layout')
          const food = scroll.querySelector('.food-workspace')
          const plates = food?.querySelector('.food-presets')
          let foodLayout = null
          if (plates) {
            const rect = plates.getBoundingClientRect()
            const categories = plates.querySelector('.food-plate-categories')
            const categoryBounds = categories.getBoundingClientRect()
            const textFits = element => {
              const bounds = element.getBoundingClientRect()
              const range = document.createRange()
              range.selectNodeContents(element)
              return [...range.getClientRects()].every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1)
            }
            foodLayout = {
              fullWidth: Math.abs(rect.width - food.getBoundingClientRect().width) <= 1,
              beforeJournal: rect.bottom <= food.querySelector('.food-logbook').getBoundingClientRect().top - 12,
              categoriesVisible: [...categories.children].every(button => {
                const bounds = button.getBoundingClientRect()
                return bounds.left >= categoryBounds.left - 1 && bounds.right <= categoryBounds.right + 1 && bounds.width >= 44 && bounds.height >= 44
              }),
              nutritionFits: [...plates.querySelectorAll('.food-preset-macros > span, .food-preset-calories')].every(textFits),
              columns: getComputedStyle(plates.querySelector('.food-plates-rail')).gridTemplateColumns.split(' ').length,
              available: plates.clientWidth - parseFloat(getComputedStyle(plates).paddingLeft) - parseFloat(getComputedStyle(plates).paddingRight),
              inlineNutrition: getComputedStyle(food.querySelector('.food-fuel-body')).gridTemplateColumns.split(' ').length === 2,
              macroTracks: [...food.querySelectorAll('.food-fuel-macro > div:last-child')].map(element => {
                const bounds = element.getBoundingClientRect()
                return bounds.top + bounds.height / 2
              }),
              calorieTrack: (() => {
                const bounds = food.querySelector('.food-fuel-track > div').getBoundingClientRect()
                return bounds.top + bounds.height / 2
              })(),
            }
          }
          let financeLayout = null
          if (finance) {
            const rect = selector => finance.querySelector(selector).getBoundingClientRect()
            const hero = rect('.finance-overview')
            const trading = rect('[aria-label="Trading"]')
            const performance = rect('[aria-label="Market value change"]')
            const funds = rect('.finance-funds')
            const property = rect('[aria-label="Real estate"]')
            financeLayout = {
              fullWidth: Math.abs(hero.width - finance.getBoundingClientRect().width) <= 1,
              wide: getComputedStyle(finance.querySelector('.finance-workspace')).display === 'grid',
              heroGap: Math.min(trading.top, performance.top) - hero.bottom,
              laneTopOffset: Math.abs(trading.top - performance.top),
              fundsGap: funds.top - performance.bottom,
              propertyGap: property.top - trading.bottom,
              foldedOrder: [performance, trading, funds, property].every((bounds, index, all) => index === 0 || bounds.top >= all[index - 1].bottom + 12),
            }
          }
          return {
            padding: parseFloat(style.paddingBottom),
            rail: innerWidth >= 800 || document.documentElement.hasAttribute('data-native-app'),
            height: bounds.height,
            radius: parseFloat(style.borderRadius),
            left: bounds.left,
            right: bounds.right,
            targetSizes: buttons.map(button => {
              const rect = button.getBoundingClientRect()
              return { width: rect.width, height: rect.height }
            }),
            activeCount: dock.querySelectorAll('[aria-current="page"]').length,
            activeBackground: getComputedStyle(active).backgroundColor,
            contentBottom: scroll.querySelector('.boot').getBoundingClientRect().bottom,
            dockTop: bounds.top,
            dockRight: bounds.right,
            workspace: document.querySelector('.app-workspace').getBoundingClientRect().toJSON(),
            scrollBottom: scroll.getBoundingClientRect().bottom,
            viewport: visualViewport?.height ?? innerHeight,
            overflow: document.documentElement.scrollWidth > window.innerWidth,
            shellWidth: document.querySelector('.mobile-app').getBoundingClientRect().width,
            clipped: [...scroll.querySelectorAll('.panel, .trajectory-mini-goal, .food-entry-panel, .food-hero, .food-presets, .food-logbook, .workout-exercise-row')]
              .filter(element => element.scrollWidth > element.clientWidth + 1)
              .map(element => ({ className: element.className, text: element.textContent.slice(0, 100), width: element.clientWidth, scroll: element.scrollWidth })),
            headerOverflow: [...document.querySelectorAll('.app-header, .island-idle')]
              .some(element => element.scrollWidth > element.clientWidth + 1),
            workout: workout ? {
              fullWidth: Math.abs(console.getBoundingClientRect().width - workout.getBoundingClientRect().width) <= 1,
              supportBelow: workout.querySelector('.fitness-support').getBoundingClientRect().top >= console.getBoundingClientRect().bottom + 16,
              contentWidth: console.clientWidth - parseFloat(getComputedStyle(console).paddingLeft) - parseFloat(getComputedStyle(console).paddingRight),
              columns: getComputedStyle(exercises).gridTemplateColumns.split(' ').length,
              rows,
              alignment: [...exercises.children].map(row => {
                const rect = selector => row.querySelector(selector).getBoundingClientRect()
                const name = rect('.workout-exercise-swap')
                const weight = rect('.workout-weight')
                const toggle = rect('.workout-exercise-toggle')
                const history = rect('.workout-exercise-history')
                const target = rect('.workout-exercise-target')
                return {
                  nameWeightOffset: Math.abs(name.top - weight.top),
                  nameToggleOffset: Math.abs(name.top - toggle.top),
                  metadataOffset: Math.abs(history.top - target.top),
                  overlap: name.right > weight.left || toggle.right > name.left,
                  weight: { width: weight.width, height: weight.height },
                }
              }),
            } : null,
            finance: financeLayout,
            cashPlans: cash ? {
              expanded: getComputedStyle(cash).display === 'grid',
              oneOffs: cash.querySelector('.cash-one-offs').getBoundingClientRect().toJSON(),
              commitments: cash.querySelector('.cash-commitments').getBoundingClientRect().toJSON(),
              overviewBottom: Math.max(...[...cash.querySelectorAll('.cash-main, .cash-support')].map(element => element.getBoundingClientRect().bottom)),
            } : null,
            food: foodLayout,
            listBaselineOffsets: [...cashRows, ...mealRows].map(([name, amount]) => Math.abs(baseline(name) - baseline(amount))),
          }
        })
        if (metrics.rail) {
          assert.ok(metrics.left >= metrics.workspace.right - 1, JSON.stringify(metrics))
        } else {
          assert.ok(metrics.scrollBottom <= metrics.dockTop + 1, JSON.stringify(metrics))
          assert.ok(metrics.height >= 70, JSON.stringify(metrics))
        }
        assert.ok(metrics.targetSizes.every(size => size.width >= 44 && size.height >= 44), JSON.stringify(metrics))
        assert.equal(metrics.activeCount, 1)
        assert.notEqual(metrics.activeBackground, 'rgba(0, 0, 0, 0)')
        assert.ok(metrics.contentBottom <= metrics.scrollBottom - 15, JSON.stringify(metrics))
        assert.equal(metrics.overflow, false)
        assert.deepEqual(metrics.clipped, [], JSON.stringify(metrics))
        assert.equal(metrics.headerOverflow, false, JSON.stringify(metrics))
        assert.equal(metrics.shellWidth, await page.evaluate(() => innerWidth))
        assert.ok(metrics.viewport > 0)
        assert.ok(metrics.listBaselineOffsets.every(offset => offset < 1), JSON.stringify(metrics))
        if (metrics.workout) {
          const workout = metrics.workout
          assert.ok(workout.fullWidth && workout.supportBelow, JSON.stringify(workout))
          assert.equal(workout.columns, workout.contentWidth >= 680 ? 2 : 1, JSON.stringify(workout))
          assert.ok(workout.alignment.every(row =>
            row.nameWeightOffset < 1 && row.nameToggleOffset < 1 && row.metadataOffset < 1 &&
            !row.overlap && row.weight.width >= 44 && row.weight.height >= 44), JSON.stringify(workout))
          if (workout.rows.length === 2) {
            const [first, second] = workout.rows
            assert.ok(workout.columns === 2
              ? Math.abs(first.top - second.top) < 1 && second.left > first.right
              : Math.abs((first.left + first.right) / 2 - (second.left + second.right) / 2) < 1 && second.top >= first.bottom, JSON.stringify(workout))
          }
        }
        if (metrics.finance) {
          const finance = metrics.finance
          assert.ok(finance.fullWidth && finance.heroGap >= 12 && finance.heroGap <= 24, JSON.stringify(finance))
          if (finance.wide) {
            assert.ok(finance.laneTopOffset < 1, JSON.stringify(finance))
            assert.ok(finance.fundsGap >= 12 && finance.fundsGap <= 24, JSON.stringify(finance))
            assert.ok(finance.propertyGap >= 12 && finance.propertyGap <= 24, JSON.stringify(finance))
          } else assert.equal(finance.foldedOrder, true, JSON.stringify(finance))
        }
        if (metrics.cashPlans) {
          const { expanded, oneOffs, commitments, overviewBottom } = metrics.cashPlans
          assert.ok(oneOffs.top >= overviewBottom + 12, JSON.stringify(metrics.cashPlans))
          assert.ok(expanded
            ? Math.abs(oneOffs.top - commitments.top) < 1 && commitments.left >= oneOffs.right + 12
            : commitments.top >= oneOffs.bottom + 12, JSON.stringify(metrics.cashPlans))
        }
        if (metrics.food) {
          assert.ok(metrics.food.fullWidth && metrics.food.beforeJournal && metrics.food.categoriesVisible && metrics.food.nutritionFits, JSON.stringify(metrics.food))
          assert.equal(metrics.food.columns, Math.max(1, Math.floor((metrics.food.available + 12) / 222)), JSON.stringify(metrics.food))
          const tracks = metrics.food.inlineNutrition ? [...metrics.food.macroTracks, metrics.food.calorieTrack] : metrics.food.macroTracks
          assert.ok(Math.max(...tracks) - Math.min(...tracks) < 1, JSON.stringify(metrics.food))
        }
      }
      for (const viewport of viewports) {
        await page.setViewportSize(viewport)
        for (const name of ['Finance', 'Cash', 'Food', 'Fitness', homeView === 'trajectory' ? 'Home' : 'Today']) {
          await dock.getByRole('button', { name, exact: true }).click().catch(async error => {
            const geometry = await dock.evaluate(element => ({
              native: document.documentElement.hasAttribute('data-native-app'),
              bounds: element.getBoundingClientRect().toJSON(),
              buttons: [...element.querySelectorAll('button')].map(button => ({
                label: button.getAttribute('aria-label'),
                bounds: button.getBoundingClientRect().toJSON(),
              })),
            }))
            throw new Error(`${name} ${JSON.stringify(viewport)}: ${error.message}; ${JSON.stringify(geometry)}`)
          })
          await checkDock()
          const layout = page.locator('.screen-scroll[aria-hidden="false"] :is(.finance-workspace, .cash-layout, .food-workspace, .fitness-workspace, .trajectory-home, .today-restored)')
          const layoutMetrics = await layout.evaluate(element => ({
            columns: getComputedStyle(element).display === 'grid' ? getComputedStyle(element).gridTemplateColumns.split(' ').length : 1,
            available: element.closest('.screen-scroll').clientWidth - parseFloat(getComputedStyle(element.closest('.screen-scroll')).paddingLeft) - parseFloat(getComputedStyle(element.closest('.screen-scroll')).paddingRight),
          }))
          const expanded = name === 'Fitness' || name === 'Food' ? false : layoutMetrics.available >= 680
          assert.equal(layoutMetrics.columns, expanded ? 2 : 1, `${name} ${JSON.stringify(viewport)}: ${JSON.stringify(layoutMetrics)}`)
          if (name === 'Home' && homeView === 'trajectory') {
            const homeMetrics = await layout.evaluate(element => {
              const rect = selector => element.querySelector(selector).getBoundingClientRect()
              const hero = rect('.hm-hero')
              const action = rect('.hm-action')
              const today = rect('.hm-today')
              const tasks = rect('.hm-daily-tasks')
              const workout = rect('.hm-workout')
              const week = rect('.hm-week')
              const portfolio = rect('.hm-capital')
              const scroll = element.closest('.screen-scroll')
              const header = scroll.closest('.mobile-app').querySelector('.app-header')
              const title = element.querySelector('.hm-page-head h1')
              const scrollBounds = scroll.getBoundingClientRect()
              const capital = element.querySelector('.trajectory-capital-total')
              const componentAmounts = [...element.querySelectorAll('.trajectory-capital-metric .trajectory-mini-number')]
              const textFits = element => {
                const bounds = element.getBoundingClientRect()
                const range = document.createRange()
                range.selectNodeContents(element.querySelector('.trajectory-money-number') || element)
                return [...range.getClientRects()].every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1)
              }
              return {
                titleBelowBrand: !!header.querySelector('.dayline-brand') && !header.querySelector('h1') &&
                  parseFloat(getComputedStyle(title).fontSize) >= 32 && title.getBoundingClientRect().bottom + 20 <= workout.top,
                actionInsideWorkout: action.left >= workout.left && action.right <= workout.right && action.height >= 48,
                tasksFit: tasks.left >= today.left - 1 && tasks.right <= today.right + 1,
                moneyBelowWeek: portfolio.top >= week.bottom + 20,
                weekAligned: Math.abs(week.top - tasks.top) < 1 && Math.abs(week.left - portfolio.left) < 1 && week.left >= tasks.right + 20,
                weekStacked: week.top >= tasks.bottom + 20 && Math.abs(week.width - tasks.width) < 1,
                capitalFits: textFits(capital),
                componentAmountsFit: componentAmounts.every(textFits),
                unknownFoodHasNoBar: !element.querySelector('.hm-lead-protein'),
                foldedSupportGap: hero.top - portfolio.bottom,
                goalAligned: Math.abs(hero.left - tasks.left) < 1 && hero.top >= today.bottom + 20,
                portfolioRightInset: scrollBounds.right - Math.max(hero.right, today.right, portfolio.right),
                wide: getComputedStyle(element).gridTemplateColumns.split(' ').length === 2,
              }
            })
            assert.ok(homeMetrics.titleBelowBrand && homeMetrics.actionInsideWorkout && homeMetrics.tasksFit && homeMetrics.moneyBelowWeek, JSON.stringify(homeMetrics))
            if (homeMetrics.wide) {
              assert.ok(homeMetrics.goalAligned && homeMetrics.weekAligned, JSON.stringify(homeMetrics))
              assert.ok(homeMetrics.portfolioRightInset >= 18 && homeMetrics.portfolioRightInset <= 26, JSON.stringify(homeMetrics))
            } else {
              assert.ok(homeMetrics.weekStacked && homeMetrics.foldedSupportGap >= 20 && homeMetrics.foldedSupportGap <= 28, JSON.stringify(homeMetrics))
            }
            assert.ok(homeMetrics.capitalFits, JSON.stringify(homeMetrics))
            assert.ok(homeMetrics.componentAmountsFit, JSON.stringify(homeMetrics))
            assert.ok(homeMetrics.unknownFoodHasNoBar, JSON.stringify(homeMetrics))
          }
        }
      }
      await page.setViewportSize({ width: 390, height: 844 })
      await page.evaluate(() => window.dispatchEvent(new Event('pageshow')))
      await checkDock()
      // During a fold, WebKit can report a tiny visual viewport for several frames.
      if (standalone) {
        await dock.getByRole('button', { name: 'Cash', exact: true }).click()
        await page.evaluate(async () => {
          Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: 100 })
          Object.defineProperty(window.visualViewport, 'offsetTop', { configurable: true, value: 32 })
          window.visualViewport.dispatchEvent(new Event('resize'))
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        })
        const geometry = await page.evaluate(() => {
          const workspace = document.querySelector('.app-workspace').getBoundingClientRect()
          const nav = document.querySelector('.mobile-dock-rail').getBoundingClientRect()
          return { workspaceHeight: workspace.height, dockGap: innerHeight - nav.bottom }
        })
        assert.ok(geometry.workspaceHeight > 300 && Math.abs(geometry.dockGap) < 1, JSON.stringify(geometry))
        assert.equal(await dock.locator('[aria-current="page"]').getAttribute('aria-label'), 'Cash')
        // The corrected dimensions may arrive after the resize event without another event.
        await page.evaluate(() => {
          Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: innerHeight - 60 })
          delete window.visualViewport.offsetTop
        })
        await checkDock()
        await page.evaluate(() => {
          delete window.visualViewport.height
          window.visualViewport.dispatchEvent(new Event('resize'))
        })
        await checkDock()
      }
      // A geometry change without text entry must never hide navigation.
      await page.evaluate(() => {
        Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: window.innerHeight * 0.55 })
        Object.defineProperty(window.visualViewport, 'offsetTop', { configurable: true, value: 32 })
        window.visualViewport.dispatchEvent(new Event('resize'))
        window.visualViewport.dispatchEvent(new Event('scroll'))
      })
      await checkDock()
      await page.evaluate(() => {
        delete window.visualViewport.height
        delete window.visualViewport.offsetTop
        window.visualViewport.dispatchEvent(new Event('resize'))
      })
      await checkDock()

      await dock.getByRole('button', { name: 'Fitness', exact: true }).click()
      const selectedDate = await page.locator('.screen-scroll[aria-hidden="false"] .day-chip[aria-pressed="true"]').getAttribute('data-date')
      const exercise = page.locator('.fitness-console .workout-exercise-row').first()
      const completed = exercise.locator('.workout-exercise-toggle')
      const wasComplete = await completed.getAttribute('aria-pressed')
      await exercise.scrollIntoViewIfNeeded()
      const measureWeight = () => exercise.evaluate(row => {
        const bounds = row.getBoundingClientRect()
        const weight = row.querySelector('.workout-weight').getBoundingClientRect()
        return { x: weight.left - bounds.left, y: weight.top - bounds.top, width: weight.width, height: weight.height }
      })
      const initialWeightBounds = await measureWeight()
      await completed.click()
      const completedWeightBounds = await measureWeight()
      for (const key of ['x', 'y', 'width', 'height']) {
        assert.ok(Math.abs(initialWeightBounds[key] - completedWeightBounds[key]) < 1, `Completion changed weight ${key}`)
      }
      await exercise.getByRole('button', { name: /^(Add weight|Edit weight,)/ }).click()
      const weight = exercise.getByRole('spinbutton', { name: 'Weight in kilograms' })
      const editingWeightBounds = await measureWeight()
      for (const key of ['x', 'y', 'width', 'height']) {
        assert.ok(Math.abs(completedWeightBounds[key] - editingWeightBounds[key]) < 1, `Editing changed weight ${key}`)
      }
      await weight.fill('77.5')
      for (const viewport of [viewports[1], viewports[0], viewports[1], viewports[0]]) {
        await page.setViewportSize(viewport)
        assert.equal(await weight.inputValue(), '77.5')
        assert.equal(await weight.evaluate(element => element === document.activeElement), true)
        assert.notEqual(await completed.getAttribute('aria-pressed'), wasComplete)
        assert.equal(await page.locator('.screen-scroll[aria-hidden="false"] .day-chip[aria-pressed="true"]').getAttribute('data-date'), selectedDate)
        assert.equal(await dock.locator('[aria-current="page"]').getAttribute('aria-label'), 'Fitness')
        await checkDock()
      }
      await page.evaluate(() => {
        Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: window.innerHeight * 0.55 })
        window.visualViewport.dispatchEvent(new Event('resize'))
      })
      await dock.waitFor({ state: 'hidden' })
      assert.equal(await page.locator('.screen-scroll[aria-hidden="false"]').evaluate(element => getComputedStyle(element).paddingBottom), '24px')
      await page.evaluate(() => {
        delete window.visualViewport.height
        window.visualViewport.dispatchEvent(new Event('resize'))
      })
      await dock.waitFor()
      await checkDock()
      assert.equal(await weight.inputValue(), '77.5')
      // Blur must recover navigation even if WebKit has not restored its height yet.
      await page.evaluate(() => {
        Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: window.innerHeight * 0.55 })
        window.visualViewport.dispatchEvent(new Event('resize'))
      })
      await dock.waitFor({ state: 'hidden' })
      await weight.evaluate(element => element.blur())
      await dock.waitFor()
      await checkDock()
      await page.evaluate(() => {
        delete window.visualViewport.height
        window.dispatchEvent(new Event('pageshow'))
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await checkDock()
      await exercise.getByRole('button', { name: 'Edit weight, 77.5 kilograms' }).waitFor()
      await dock.getByRole('button', { name: 'Food', exact: true }).click()
      const meal = page.getByRole('textbox', { name: 'Describe what you ate' })
      await meal.fill('Unsaved meal draft')
      for (const viewport of [viewports[1], viewports[0]]) {
        await page.setViewportSize(viewport)
        assert.equal(await meal.inputValue(), 'Unsaved meal draft')
        assert.equal(await meal.evaluate(element => element === document.activeElement), true)
      }
      await page.setViewportSize({ width: 956, height: 666 })
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.waitFor()
      const dialogBounds = await settings.locator('.sheet-panel').boundingBox()
      assert.ok(dialogBounds.width <= 560 && dialogBounds.y >= 0 && dialogBounds.y + dialogBounds.height <= 666)
      await page.keyboard.press('Escape')
      await settings.waitFor({ state: 'hidden' })
      assert.equal(await page.getByRole('button', { name: 'Settings', exact: true }).evaluate(element => element === document.activeElement), true)
      await dock.getByRole('button', { name: 'Cash', exact: true }).click()
      await page.getByRole('button', { name: 'Add planned payment', exact: true }).click()
      const payment = page.getByRole('dialog', { name: 'Planned payment', exact: true })
      const name = payment.getByLabel('Name', { exact: true })
      await name.fill('Unsaved payment')
      await payment.getByLabel('Amount (USD)', { exact: true }).fill('123.45')
      for (const viewport of [{ width: 466, height: 678 }, { width: 956, height: 400 }]) {
        await page.setViewportSize(viewport)
        assert.equal(await name.inputValue(), 'Unsaved payment')
        assert.equal(await payment.getByLabel('Amount (USD)', { exact: true }).inputValue(), '123.45')
        const save = payment.getByRole('button', { name: 'Save payment', exact: true })
        await save.scrollIntoViewIfNeeded()
        const bounds = await save.boundingBox()
        assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= viewport.height, JSON.stringify(bounds))
      }
      await page.keyboard.press('Escape')
      if (standalone && engine === 'chromium') {
        if (process.env.NATIVE_CSS_PATH) {
          const css = await readFile(process.env.NATIVE_CSS_PATH, 'utf8')
          await page.addStyleTag({ content: css.replace(/@import[^;]+;/g, '') })
        }
        await page.evaluate(() => {
          document.activeElement?.blur()
          document.documentElement.dataset.nativeApp = ''
        })
        const cdp = await context.newCDPSession(page)
        const checkNativeSheet = async (title, viewport) => {
          const dialog = page.getByRole('dialog', { name: title, exact: true })
          await dialog.getByRole('button', { name: 'Close sheet', exact: true }).click({ trial: true })
          const panel = await dialog.locator('.sheet-panel').boundingBox()
          assert.ok(panel.x >= 0 && panel.x + panel.width <= viewport.width - viewport.right + 1, `${title}: ${JSON.stringify(panel)}`)
          assert.ok(panel.y >= viewport.top && panel.y + panel.height <= viewport.height - 12 + 1, `${title}: ${JSON.stringify(panel)}`)
          assert.equal(await dialog.locator('.sheet-panel').evaluate(element => element.scrollWidth > element.clientWidth + 1), false, title)
          await page.keyboard.press('Escape')
          await dialog.waitFor({ state: 'hidden' })
        }
        for (const viewport of [
          { width: 951, height: 669, top: 0, right: 84 },
          { width: 466, height: 678, top: 0, right: 84 },
          { width: 466, height: 500, top: 0, right: 84 },
          { width: 390, height: 844, top: 47, right: 0 },
          { width: 320, height: 568, top: 47, right: 0 },
          { width: 951, height: 669, top: 0, right: 84 },
        ]) {
          await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: viewport.top, right: viewport.right, bottom: 34, left: 0 } })
          await page.setViewportSize({ width: viewport.width, height: viewport.height })
          await checkDock()
          const native = await page.evaluate(() => {
            const nav = document.querySelector('.mobile-dock-rail')
            const buttons = [...nav.querySelectorAll('button')].map(button => button.getBoundingClientRect().toJSON())
            const scroll = document.querySelector('.screen-scroll[aria-hidden="false"]')
            return {
              nav: nav.getBoundingClientRect().toJSON(),
              track: nav.querySelector('.dock-track').getBoundingClientRect().toJSON(),
              buttons,
              contentTop: scroll.getBoundingClientRect().top,
              contentBottom: scroll.getBoundingClientRect().bottom,
              contentRight: scroll.getBoundingClientRect().right,
              headerHeight: document.querySelector('.app-header').getBoundingClientRect().height,
              toastHeight: document.querySelector('.island-toast').getBoundingClientRect().height,
              headerPadding: getComputedStyle(document.querySelector('.app-header')).padding,
              idleHeight: document.querySelector('.island-idle').getBoundingClientRect().height,
              islandHeight: document.querySelector('.island-shell').getBoundingClientRect().height,
              contentPadding: parseFloat(getComputedStyle(scroll).paddingRight),
              navPadding: parseFloat(getComputedStyle(nav).paddingRight),
            }
          })
          if (viewport.width >= 800) {
            assert.equal(native.nav.width, 104)
            assert.equal(native.nav.right, viewport.width)
            assert.ok(native.buttons[0].y >= Math.max(viewport.top, viewport.right * 2), JSON.stringify(native))
            assert.ok(native.buttons.every(button => button.right <= viewport.width - 8 && button.bottom <= viewport.height - 34), JSON.stringify(native))
            await dock.getByRole('button', { name: 'Food', exact: true }).click()
            await meal.focus()
            await page.evaluate(() => {
              Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: innerHeight * .55 })
              window.visualViewport.dispatchEvent(new Event('resize'))
            })
            await dock.waitFor({ state: 'hidden' })
            await page.evaluate(() => {
              delete window.visualViewport.height
              document.activeElement?.blur()
              window.visualViewport.dispatchEvent(new Event('resize'))
            })
            await dock.waitFor()
          } else {
            assert.ok(native.headerHeight <= Math.max(viewport.top, 10) + 55 + native.toastHeight, JSON.stringify(native))
            assert.equal(native.nav.width, Math.max(80, viewport.right))
            assert.equal(native.contentRight, native.nav.left)
            assert.equal(native.nav.right, viewport.width)
            assert.equal(native.track.bottom, viewport.height - 34)
            assert.ok(native.track.top >= Math.max(12, viewport.top, viewport.right * 3), JSON.stringify(native))
            assert.equal(native.contentBottom, viewport.height)
            assert.equal(native.contentPadding, 16)
            assert.equal(native.navPadding, 8)
            for (const name of ['Finance', 'Cash', 'Food', 'Fitness', homeView === 'trajectory' ? 'Home' : 'Today']) {
              await dock.getByRole('button', { name, exact: true }).click()
              await checkDock()
              if (name === 'Food' || name === 'Fitness') {
                assert.equal(await page.locator('.screen-scroll[aria-hidden="false"] .day-chip').evaluateAll(elements => elements.every(element => element.getBoundingClientRect().width >= 44)), true)
              }
              if (name === 'Fitness') {
                assert.deepEqual(await page.locator('.screen-scroll[aria-hidden="false"] .fitness-body-metrics .display').allTextContents(), ['\u2014', '\u2014', '\u2014', '\u2014'])
                assert.match(await page.locator('.screen-scroll[aria-hidden="false"] .fitness-body-heading').innerText(), /No readings yet/)
                assert.equal(await page.locator('.screen-scroll[aria-hidden="false"] .fitness-support .lucide-triangle-alert').count(), 0)
              }
            }
            if (homeView === 'trajectory') {
              const screen = page.locator('.screen-scroll[aria-hidden="false"]')
              const headingInset = await screen.locator('.hm-page-head').evaluate(heading => {
                const scroll = heading.closest('.screen-scroll')
                return heading.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop
              })
              assert.ok(Math.abs(headingInset) < 1, `Folded native Dayline added ${headingInset}px above its heading`)
              const goalValue = await screen.locator('.hm-goal-value').boundingBox()
              assert.ok(goalValue.height <= 150, JSON.stringify(goalValue))
              const action = page.locator('.screen-scroll[aria-hidden="false"] .hm-action')
              await action.scrollIntoViewIfNeeded()
              const bounds = await action.boundingBox()
              assert.ok(bounds.y >= native.contentTop && bounds.y + bounds.height <= viewport.height - 24, JSON.stringify(bounds))
              await page.getByRole('button', { name: 'Edit goals', exact: true }).click()
              await checkNativeSheet('Your targets', viewport)
            }
            await dock.getByRole('button', { name: 'Cash', exact: true }).click()
            await page.getByRole('button', { name: 'Add planned payment', exact: true }).click()
            await checkNativeSheet('Planned payment', viewport)
          }
        }
        if (homeView === 'trajectory') {
          await dock.getByRole('button', { name: 'Home', exact: true }).click()
          const original = await page.evaluate(() => ({
            home: JSON.parse(localStorage.getItem('afd-home-v1')),
            cash: JSON.parse(localStorage.getItem('afd-cash-pulse')),
            finance: JSON.parse(localStorage.getItem('afd-finance')),
            food: JSON.parse(localStorage.getItem('afd-food-log')),
            sessions: JSON.parse(localStorage.getItem('afd-sessions')) || [],
          }))
          const today = await page.evaluate(async ({ cashAsOf }) => {
            const { applyCloudState } = await import('/src/cloudSync.js')
            const { dateKey } = await import('/src/dates.js')
            applyCloudState('afd-food-log', {})
            applyCloudState('afd-food-day', '2020-01-01')
            applyCloudState('afd-sessions', [])
            applyCloudState('afd-fit-exercise-progress', {})
            return dateKey(new Date(cashAsOf))
          }, { cashAsOf })
          const homeScreen = page.locator('.screen-scroll[aria-hidden="false"]')
          for (const [label, goal] of [['Body fat', 'body'], ['Training', 'training'], ['Cash', 'cash']]) {
            await homeScreen.getByRole('group', { name: 'Pinned goal', exact: true }).getByRole('button', { name: label, exact: true }).click()
            assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('afd-home-v1')).mainGoal), goal)
            assert.equal(await homeScreen.locator('.hm-action').innerText(), 'Open workout')
            assert.match(await homeScreen.locator('.hm-stop').filter({ hasText: 'Food today' }).innerText(), /No meals logged yet/)
            assert.equal(await homeScreen.locator('.hm-lead-protein').count(), 0)
          }
          await homeScreen.getByRole('button', { name: 'Log a meal', exact: true }).click()
          const mealSheet = page.getByRole('dialog', { name: 'Log a meal', exact: true })
          assert.match(await mealSheet.innerText(), /No recent meals yet/)
          await mealSheet.getByRole('button', { name: 'Open Food logger', exact: true }).click()
          await page.waitForFunction(() => document.activeElement?.classList.contains('food-entry-panel'))
          const foodScreen = page.locator('.screen-scroll[aria-hidden="false"]')
          await foodScreen.locator('.food-date-disclosure > summary').click()
          assert.equal(await foodScreen.getByLabel('Selected date', { exact: true }).inputValue(), today)
          await dock.getByRole('button', { name: 'Home', exact: true }).click()
          await homeScreen.locator('.hm-action').click()
          const workoutSheet = page.getByRole('dialog', { name: 'Upper A', exact: true })
          await workoutSheet.getByRole('button', { name: 'Mark exercise complete', exact: true }).click()
          await workoutSheet.getByRole('button', { name: 'Close sheet', exact: true }).click()
          assert.match(await homeScreen.locator('.hm-tape').innerText(), /1 \/ 7/)
          assert.equal(await homeScreen.locator('.hm-action').innerText(), 'Resume workout')
          assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('afd-sessions'))), [])
          await homeScreen.getByRole('group', { name: 'Pinned goal', exact: true }).getByRole('button', { name: 'Body fat', exact: true }).click()
          await homeScreen.getByRole('button', { name: 'Add a body check-in', exact: true }).click()
          await page.getByRole('group', { name: 'Add InBody result', exact: true }).waitFor({ state: 'visible' })
          await dock.getByRole('button', { name: 'Home', exact: true }).click()
          await page.evaluate(async ({ original, today }) => {
            const { applyCloudState } = await import('/src/cloudSync.js')
            applyCloudState('afd-food-log', { [today]: [{ uid: 'home-protein-fixture', name: 'Synthetic meal', kcal: 300, protein: 50, carbs: 20, fat: 10 }] })
            applyCloudState('afd-home-v1', { ...original.home, goals: { ...original.home.goals, protein: 150 } })
          }, { original, today })
          assert.match(await homeScreen.locator('.hm-stop').filter({ hasText: 'Food today' }).innerText(), /50 of 150 g protein logged/)
          await homeScreen.locator('.hm-action').click()
          while (await workoutSheet.getByRole('button', { name: 'Mark exercise complete', exact: true }).count()) {
            await workoutSheet.getByRole('button', { name: 'Mark exercise complete', exact: true }).click()
          }
          assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('afd-sessions'))), [])
          await workoutSheet.getByRole('button', { name: 'Log workout', exact: true }).click()
          assert.equal(await homeScreen.locator('#dayline-lead').innerText(), 'Log a meal')
          assert.equal(await homeScreen.locator('.hm-lead-protein strong').innerText(), '50 g')
          await homeScreen.locator('.hm-action').click()
          await mealSheet.getByRole('button', { name: /Synthetic meal/ }).click()
          assert.equal(await homeScreen.locator('.hm-lead-protein strong').innerText(), '100 g')
          await page.evaluate(async original => {
            const { applyCloudState } = await import('/src/cloudSync.js')
            applyCloudState('afd-home-v1', original.home)
            applyCloudState('afd-food-log', original.food)
            applyCloudState('afd-sessions', original.sessions)
          }, original)
          for (const viewport of [{ width: 466, height: 678 }, { width: 320, height: 568 }, { width: 951, height: 669 }]) {
            await page.setViewportSize(viewport)
            for (const [amount, expected, target] of [[50000, 'Covered', 20000], [1234567.89, '8,765,432.11', 10000000], [10000000, 'Covered', 10000000], [null, 'Set target', null]]) {
              await page.evaluate(async ({ original, amount, target, cashAsOf }) => {
                const { applyCloudState } = await import('/src/cloudSync.js')
                applyCloudState('afd-cash-pulse', { ...original.cash, currency: 'USD', currentCash: amount ?? 0, cashAsOf })
                applyCloudState('afd-home-v1', { ...original.home, mainGoal: 'cash', goals: { ...original.home.goals, cashBuffer: target } })
              }, { original, amount, target, cashAsOf })
              const value = page.locator('.screen-scroll[aria-hidden="false"] .trajectory-cash-value')
              await page.waitForFunction(expected => {
                const element = document.querySelector('.screen-scroll[aria-hidden="false"] .trajectory-cash-value')
                return element?.getAttribute('aria-label')?.replace(/^USD\s*/, '') === expected || element?.textContent === expected
              }, expected)
              const fit = await value.evaluate(element => {
                const copy = element.closest('.trajectory-cash-copy')
                const bounds = copy.getBoundingClientRect()
                const progress = copy.querySelector('.trajectory-bar span')
                const home = element.closest('.trajectory-home')
                return {
                  textFits: [...copy.querySelectorAll('.trajectory-money-number, .trajectory-cash-unavailable, .trajectory-cash-target strong')].every(item => {
                    const range = document.createRange()
                    range.selectNodeContents(item)
                    return [...range.getClientRects()].every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1)
                  }),
                  progress: progress ? new DOMMatrix(getComputedStyle(progress).transform).a : null,
                  hasRing: !!element.closest('.trajectory-pinned').querySelector('.trajectory-orbit'),
                  snapshotGap: home.querySelector('.hm-capital').getBoundingClientRect().top - home.querySelector('.hm-week').getBoundingClientRect().bottom,
                }
              })
              assert.ok(fit.textFits && !fit.hasRing, `${JSON.stringify(viewport)} ${expected}: ${JSON.stringify(fit)}`)
              assert.ok(target == null ? fit.progress == null : Math.abs(fit.progress - Math.min(1, amount / target)) < .00001, JSON.stringify(fit))
              if (viewport.width >= 800) assert.ok(fit.snapshotGap >= 20 && fit.snapshotGap <= 28, JSON.stringify(fit))
            }
          }
          await page.evaluate(async ({ original, cashAsOf }) => {
            const { applyCloudState } = await import('/src/cloudSync.js')
            const { monthKey, setCommitmentCoverage } = await import('/src/cashPulse.js')
            const month = monthKey(new Date(cashAsOf))
            applyCloudState('afd-cash-pulse', setCommitmentCoverage({
              ...original.cash, currency: 'USD', currentCash: 12345678.9, cashAsOf,
              commitments: [
                { id: 'polish-monthly', name: 'Household', amount: 1200, dueDay: 1, active: true, startMonth: month },
                { id: 'polish-long', name: 'A monthly subscription with a long descriptive label', amount: 25, dueDay: 15, active: true, startMonth: month },
              ],
              coverage: {},
            }, 'polish-monthly', month, true))
            applyCloudState('afd-finance', { ...original.finance, msft: { shares: 100000, price: 1234.56 } })
            const date = new Date()
            const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
            applyCloudState('afd-food-log', { [day]: [{ uid: 'polish-fixture', name: 'Grilled chicken with vegetables and wholegrain rice', kcal: 600, protein: 45, carbs: 60, fat: 18 }] })
          }, { original, cashAsOf })
          for (const viewport of [{ width: 951, height: 669, top: 0, right: 84 }, { width: 466, height: 678, top: 0, right: 84 }, { width: 320, height: 568, top: 47, right: 0 }]) {
            await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: viewport.top, right: viewport.right, bottom: 34, left: 0 } })
            await page.setViewportSize({ width: viewport.width, height: viewport.height })
            for (const [tab, selector, expected] of [['Cash', '.cash-balance', 'USD 12,345,679'], ['Finance', '.finance-total', 'USD 123,456,000']]) {
              await dock.getByRole('button', { name: tab, exact: true }).click()
              const number = page.locator(`.screen-scroll[aria-hidden="false"] ${selector}`)
              assert.equal((await number.getAttribute('aria-label')).replaceAll('\u00a0', ' '), expected)
              assert.equal(await number.evaluate(element => element.getBoundingClientRect().width <= element.parentElement.clientWidth - parseFloat(getComputedStyle(element.parentElement).paddingLeft) - parseFloat(getComputedStyle(element.parentElement).paddingRight) + 1), true, `${tab}: ${JSON.stringify(viewport)}`)
            }
            await dock.getByRole('button', { name: 'Cash', exact: true }).click()
            await checkDock()
            const commitments = page.getByRole('group', { name: 'Monthly commitments', exact: true })
            await commitments.locator('summary').click()
            const row = commitments.locator('.cash-commitment-row').first()
            const edit = row.getByRole('button', { name: 'Edit Household', exact: true })
            const cover = row.getByRole('button', { name: 'Cover months for Household', exact: true })
            const editBounds = await edit.boundingBox()
            const coverBounds = await cover.boundingBox()
            assert.equal(editBounds.y, coverBounds.y)
            assert.ok(editBounds.x >= coverBounds.x + coverBounds.width)
            assert.ok([editBounds, coverBounds].every(bounds => bounds.width >= 44 && bounds.height >= 44))
            if (viewport.width === 466) assert.ok((await row.boundingBox()).height <= 100)
            await cover.click()
            const picker = row.getByRole('group', { name: 'Household advance coverage', exact: true })
            assert.ok((await picker.boundingBox()).width >= (await row.boundingBox()).width - 1)
            await picker.getByRole('button', { name: 'Cancel coverage', exact: true }).click()
            await edit.click()
            await checkNativeSheet('Monthly commitment', viewport)
            await commitments.locator('summary').click()
            await dock.getByRole('button', { name: 'Home', exact: true }).click()
            const total = page.locator('.screen-scroll[aria-hidden="false"] .trajectory-capital-total')
            assert.equal((await total.getAttribute('aria-label')).replaceAll('\u00a0', ' '), 'USD 135,801,678.90')
            assert.equal(await total.locator('small').innerText(), '.90')
            const snapshotFit = await total.evaluate(element => {
              const range = document.createRange()
              range.selectNodeContents(element.querySelector('.trajectory-money-number'))
              const bounds = element.closest('.trajectory-capital-link').getBoundingClientRect()
              return [...range.getClientRects()].every(rect => rect.left >= bounds.left && rect.right <= bounds.right - 25)
            })
            assert.equal(snapshotFit, true)
            await dock.getByRole('button', { name: 'Food', exact: true }).click()
            await checkDock()
            const entry = page.locator('.screen-scroll[aria-hidden="false"] .food-journal-entry').first()
            await entry.scrollIntoViewIfNeeded()
            assert.equal(await entry.locator('h3').evaluate(element => getComputedStyle(element).whiteSpace), 'normal')
            for (const label of ['Edit', 'Remove']) {
              const target = entry.getByRole('button', { name: `${label} Grilled chicken with vegetables and wholegrain rice`, exact: true })
              const rect = await target.boundingBox()
              assert.ok(rect.width >= 44 && rect.height >= 44)
              assert.equal(await target.evaluate(element => getComputedStyle(element).opacity), '1')
            }
            await entry.getByRole('button', { name: 'Edit Grilled chicken with vegetables and wholegrain rice', exact: true }).click()
            await checkNativeSheet('Edit meal', viewport)
            await page.getByRole('button', { name: 'Choose portion for Keto Pizza', exact: true }).click()
            await checkNativeSheet('Choose portion', viewport)
            await page.getByRole('button', { name: 'Edit plates', exact: true }).click()
            await page.getByRole('button', { name: 'Edit Keto Pizza', exact: true }).click()
            await checkNativeSheet('Edit plate', viewport)
            for (const reducedMotion of ['no-preference', 'reduce']) {
              await page.emulateMedia({ reducedMotion })
              await page.getByRole('button', { name: 'Settings', exact: true }).click()
              await checkNativeSheet('Settings', viewport)
            }
          }
          const financeHistory = await page.evaluate(() => JSON.parse(localStorage.getItem('afd-finance-snapshots') || '[]'))
          const portfolio = buildFinanceSnapshot({ finance: SAMPLE_FINANCE })
          await page.evaluate(async ({ finance, snapshot }) => {
            const { applyCloudState } = await import('/src/cloudSync.js')
            const { dateKey } = await import('/src/dates.js')
            applyCloudState('afd-finance', finance)
            applyCloudState('afd-finance-snapshots', [1, 7, 30].map(days => {
              const date = new Date()
              date.setDate(date.getDate() - days)
              return { ...snapshot, date: dateKey(date), msft: snapshot.msft - days * 10, sarwa: snapshot.sarwa - days * 2, sarwaTrade: snapshot.sarwaTrade - days * 20, marketTotal: snapshot.marketTotal - days * 32 }
            }))
          }, { finance: SAMPLE_FINANCE, snapshot: toMarketSnapshot(portfolio) })
          await dock.getByRole('button', { name: 'Finance', exact: true }).click()
          await page.getByRole('region', { name: 'Market value change', exact: true }).getByRole('table').waitFor()
          const assetValues = [portfolio.msft.value + portfolio.sarwaTrade.value, portfolio.sarwa.value, portfolio.property.value]
          for (const width of [951, 466, 320]) {
            await page.setViewportSize({ width, height: 678 })
            await checkDock()
            const allocation = await page.locator('.finance-overview').evaluate(element => {
              const bar = element.querySelector('.finance-allocation-bar')
              const segments = [...bar.children]
              const entries = [...element.querySelectorAll('.finance-allocation-list dd')]
              return {
                available: bar.clientWidth - Math.max(0, segments.length - 1) * parseFloat(getComputedStyle(bar).gap),
                segments: segments.map(segment => segment.getBoundingClientRect().width),
                entries: entries.map(entry => ({ amount: Number(entry.childNodes[0].textContent.replaceAll(',', '')), share: parseFloat(entry.querySelector('small').textContent) })),
              }
            })
            assetValues.forEach((value, index) => {
              const share = value / portfolio.totalValue
              assert.equal(allocation.entries[index].amount, value)
              assert.equal(allocation.entries[index].share, Number((share * 100).toFixed(1)))
              assert.ok(Math.abs(allocation.segments[index] - allocation.available * share) <= 1, JSON.stringify(allocation))
            })
          }
          await page.evaluate(async finance => {
            const { applyCloudState } = await import('/src/cloudSync.js')
            applyCloudState('afd-finance', { ...finance, msft: { ...finance.msft, shares: 0 }, sarwa: { ...finance.sarwa, holdings: [] }, sarwaTrade: { ...finance.sarwaTrade, holdings: [] }, properties: [] })
          }, SAMPLE_FINANCE)
          await page.locator(`.finance-total[aria-label="${usd(0)}"]`).waitFor()
          assert.equal(await page.locator('.finance-allocation-bar').getAttribute('aria-label'), 'No assets recorded')
          assert.equal(await page.locator('.finance-allocation-bar > span').count(), 0)
          await page.getByText('No Sarwa Invest holdings recorded.', { exact: true }).waitFor()
          await checkDock()
          await page.evaluate(async history => {
            const { applyCloudState } = await import('/src/cloudSync.js')
            applyCloudState('afd-finance-snapshots', history)
          }, financeHistory)
          await page.evaluate(async original => {
            const { applyCloudState } = await import('/src/cloudSync.js')
            for (const [key, value] of [['afd-home-v1', original.home], ['afd-cash-pulse', original.cash], ['afd-finance', original.finance], ['afd-food-log', original.food]]) {
              applyCloudState(key, value)
            }
          }, original)
        }
        await dock.getByRole('button', { name: 'Fitness', exact: true }).click()
        await checkDock()
        await page.evaluate(() => delete document.documentElement.dataset.nativeApp)
        await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34, left: 24, right: 24 } })
      }
      await dock.getByRole('button', { name: 'Fitness', exact: true }).click()
      await exercise.getByRole('button', { name: 'Edit weight, 77.5 kilograms' }).waitFor()
      await page.evaluate(async () => {
        const { applyCloudState } = await import('/src/cloudSync.js')
        applyCloudState('afd-shell-mode', 'mobile')
      })
      await page.setViewportSize({ width: 1100, height: 820 })
      await checkDock()
      await page.evaluate(async () => {
        const { applyCloudState } = await import('/src/cloudSync.js')
        applyCloudState('afd-shell-mode', 'desktop')
      })
      await page.locator('.dsk').waitFor()
      assert.equal(await page.locator('[data-standalone]').count(), 0)
      assert.equal(await page.locator('[style*="--app-viewport-height"]').count(), 0)
      console.log(`PASS ${engine} ${standalone ? 'installed' : 'browser'} ${dark ? 'dark' : 'light'} ${homeView}: all tabs, adaptive columns, safe areas, folding, state, resume, keyboard, desktop switch`)
      await context.close()
      }
    }
  }
  const desktopContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
  await desktopContext.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === '/src/cloud.jsx') return route.fulfill({ contentType: 'application/javascript', body: 'export function CloudProvider({children}) { return children } export function CloudStatus() { return null }' })
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { connected: false } })
    if (url.pathname.startsWith('/yq/')) return route.fulfill({ status: 503, body: 'Offline fixture' })
    if (url.pathname === '/food-sync.json') return route.fulfill({ json: { logs: {} } })
    return route.continue()
  })
  const desktopPage = await desktopContext.newPage()
  desktopPage.on('pageerror', error => errors.push(error.message))
  await desktopPage.goto(origin)
  await desktopPage.locator('.dsk').waitFor()
  await desktopPage.setViewportSize({ width: 840, height: 760 })
  await desktopPage.getByRole('navigation', { name: 'Modules' }).waitFor()
  await desktopContext.close()
  console.log('PASS mouse-first Auto: desktop at wide width, touch layout below breakpoint')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
