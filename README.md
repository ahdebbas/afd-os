# afd-os

A personal, mobile-first **PVA (personal-vault app)** for tracking finances, fitness, and calorie intake — built as an installable PWA with an OLED "mission control" UI.

The web and iOS display name is **afd-os**. The iOS bundle ID remains
`com.afd.baseline` so existing installations and saved data are preserved.
Storage keys and the backup format are unchanged.

## Modules

- **Home** — mobile Dayline: today's next action, a pinned goal, a financial snapshot, and daily WHOOP burn analysis. Desktop keeps its existing overview.
- **Finance** — Trading (MSFT, GOOGL, NVDA, SPTE) above Sarwa Invest (halal), with hourly market sync and manual refresh.
- **Cash** — manual USD balance, monthly commitments, planned one-offs, and three-month payment coverage. Uses the active shell's theme in light and dark mode; marking payments covered never deducts from the cash snapshot.
- **Food** — calorie/macro logging, presets, day timeline, 7-day trend & streak.
- **Fitness** — body composition, PRs, weekly sessions, injury constraints, program.

All monetary amounts use explicit **USD** labels (including stock prices and
market-change summaries); saved balances and holdings are not converted or changed.
The workout calendar starts on the current local day, advances after midnight or
app resume, and allows historical selection until the next day or reload.
Home and Fitness use the same account-saved history on mobile and desktop.
Personal finance, body-composition, and food records are not seeded from public
files. New accounts start without those records.

### Mobile Home

All five touch pages share a calm neutral visual system: system-font body text,
readable metadata, restrained teal accents, and light/dark surfaces. Each page has
a shared title bar with settings, theme, timer, and status feedback. Desktop
styling is unchanged.

Choose **Body fat**, **Training**, or **Cash** in Your progress. The pinned goal
persists without changing saved targets or progress.
The sliders button edits body-fat, weekly workout, daily protein, and optional USD
cash-buffer targets. Food, Fitness, WHOOP protein guidance, and monthly workout
pace use those same targets. Home's gym control switches the existing independent
Qatar / Beirut Workout programs.

Body-fat progress measures distance closed from the first valid InBody reading;
the last reading's date is always shown, and gaps use percentage points. Training
counts logged days across both gyms in the current local Monday-first week.
No food logs means intake is unknown, not zero. Cash has no invented default
target: progress uses the dated manual balance **before planned payments**, not a
bank feed or projected spendable cash.

The **Liquid capital** KPI adds the dated Cash balance to Trading and Sarwa Invest
securities, excluding property and before planned payments. Include any brokerage
cash in the Cash snapshot: USD holdings are not added separately. No cash-buffer
target is needed. Missing/invalid/future cash snapshots or unpriced holdings
suppress the total rather than treating unknown amounts as zero; known zero
balances and empty securities portfolios remain valid. Stale cash is labelled.
Cash and Invested assets also have separate tappable KPI cards, opening Cash and
Finance respectively. Tap the Liquid capital total for the cash snapshot, portfolio allocation, individual price
sources/dates, and links to Cash and Finance. Recorded, cached, and mixed-date
prices are labelled. Cash and price dates may differ; this is a saved-data
overview, not a synchronized live account balance. Allocation compares securities
only. Insights and goal explanations are calculated locally, not by external AI.

Trading groups Microsoft with the fractional GOOGL, NVDA, and SPTE positions in
one mobile/desktop Finance card, above Sarwa Invest. It shows a combined total,
editable shares, individual values and daily moves, plus live 52-week range bars
for MSFT, GOOGL, NVDA, and SPTE (explicitly unavailable when the feed has no range);
it does not infer cost bases or lifetime returns. Trading is included in net worth,
invested/liquid capital, allocations, and market-change snapshots. Purchases, sales,
and cash updates restart the whole portfolio's market-change baseline: invested
principal is never shown as a gain. Changes resume after another daily snapshot
with the same holdings; older snapshots are retained but are not compared across
holding changes. Snapshots missing quantity metadata also start a new baseline.
Existing Microsoft, Sarwa Trade, and Sarwa Invest saved quantities and history retain
their storage format; this grouping does not move, reset, or duplicate holdings.
Market refresh uses the same Yahoo Finance proxy as MSFT. Older cache formats
refresh automatically to fetch range data; a failed symbol does not block successful quotes. Cached
prices or the supplied screenshot values remain labelled fallbacks when offline.
Edited quantities scale the recorded fallback proportionally; screenshot quantities
are rounded, so a live shares-times-price value may differ from the screenshot.

Use **Add stock** in Trading to enter a Yahoo Finance ticker (for example `AAPL`
or `BRK-B`) and fractional shares. A valid USD price is required before saving;
unsupported symbols, non-USD prices and duplicate Trading entries show an error.
Each saved stock gets its own row, value, daily move and 52-week range when
available, and automatically joins hourly/manual quote refreshes. The verified
price is retained as a labelled offline fallback, not a purchase cost.
Use **Edit Trading shares** to change quantities or **Remove** an entry, with
confirmation. Removing stocks (including Microsoft) only changes the dashboard;
it never places a broker order. Empty Trading lists stay empty after reload.
Microsoft's legacy record is retained with zero shares when removed, and reused
when re-added, so other portfolio totals stay consistent without a migration.
Stock additions/removals use the existing finance storage, cloud sync and backups,
and restart the market-performance baseline just like quantity changes.

Real estate supports multiple named properties on mobile and desktop. Add, edit,
or delete entries with a location, an optional purchase value, and a current value
(all amounts are USD). Only current values count toward net worth and allocations;
purchase values are records, not additional assets or market gains. Deletion asks
for confirmation. The existing single property migrates into the first entry
without inferring a purchase value; deleting all properties leaves an empty list.
Entries use the existing finance storage, cloud sync, and backup payload.
In Cash, Monthly commitments sits beside Planned one-offs on expanded screens,
stacks below it when folded, and starts collapsed.
Click or keyboard-toggle its header to manage entries; collapsing it does not
change payment schedules, coverage, or the cash forecast.

The persistent dock still opens Home, Finance, Cash, Food, and Fitness. Contextual
Home actions open today's Food/Fitness; a body check-in opens the actual InBody
form. Normal tab navigation preserves historical browsing.
The daily WHOOP calorie-burn analysis remains on Home, using the same energy
widget and shared polling as the Original layout, including its loading,
disconnected, and error states. In the browser/PWA, folded navigation occupies a dedicated bottom
row above the home-indicator safe area. At 800 CSS pixels of viewport width it
becomes a labeled trailing rail. Neither layout floats over page content.
The touch interface uses system typography, grouped surfaces, and platform-aware
light/dark colors; the expanded rail stays at the right edge.
All touch modules share Dayline's Ink & Ice top bar and page headings.
Fitness puts the next unchecked exercise, previous weight, and a rest timer
when the program specifies one above the workout list. The date bar opens the
calendar and monthly recap. Completing an exercise does not log the session.
Exercise names,
completion controls and weight fields share a top row, with history and targets
aligned underneath in both one- and two-column workouts. Weight editing and
completion do not shift the controls. A swap icon replaces the repeated mobile
instruction. Cash payment amounts align with their names, not due-date metadata;
food journal calorie values align with the meal name's first baseline. The trend
summary and macro legend wrap without clipping on very narrow screens.
Nutrition summary tracks align across calories and macros when expanded, and
across all three macros when folded, even when their labels wrap.
Dayline uses the Ink & Ice palette in both themes. Its timeline leads with a
workout or meal action, independently of the pinned goal. The workout sheet resumes
the next unchecked exercise from Fitness, including today's substitutions. Only
logging the workout updates session history and weekly progress. The full workout
editor remains available from the sheet.
The meal sheet repeats a recent meal with the existing Undo action or opens today's
full logger. After a workout is logged, Home brings the meal action forward if the
protein target is not met. An upcoming or overdue payment can be marked covered
without changing the cash balance. No payment is sent.
Dayline briefly highlights the next exercise and the workout-to-meal handoff
after a tap. Food opens on the logger: describe a meal, upload a photo, or enter
macros; estimates only appear in the journal after **Log meal**. A receipt
shows the saved meal and nutrition with Undo. Cash separates saved cash from
the three-month forecast and confirms coverage without changing the saved
balance. Finance compares actual recorded periods; select a period to see
the Trading and Sarwa Invest contributions. Quotes are labeled synced or
cached; unchanged quotes and holding changes don't animate the comparison.
Reduce Motion skips the feedback animations without delaying any updates.
Your progress and Liquid capital follow as quieter, unboxed sections. Three named
goal controls replace the hidden KPI carousel; goal actions open the relevant
check-ins, training or cash screen. Cash progress shows the amount still to save
(or Covered), while the saved balance appears in the financial breakdown.
Unknown food intake never appears as zero progress. Calculation notes, balance
sources and WHOOP burn/history expand on demand. Unfolded, the timeline sits
beside the training week and liquid capital; folded, the same components stack without remounting or
resetting drafts.
The trailing navigation track owns the right safe-area inset so
the content does not reserve it twice.
The Capacitor app instead uses a 104px trailing rail with conservative vertical
clearance (twice the right safe inset, or the top inset if larger) beneath the
Duo's status cluster. UIKit does not expose that cluster's exact rectangle.
In folded mode the navigation sits at the bottom of the right-side system gutter,
not across the bottom of the screen. The rail reserves three times the right safe
inset above its controls for the expanded call/status cluster (or the top inset
if larger), and scrolls independently on shorter screens.
A compact header and denser Home/Food layouts preserve
usable vertical space across all five tabs. Native safe-area adjustments do not
add browser/PWA gutters.
Goal amounts and financial totals scale to their available card width without
abbreviating saved values. Home goals use a slim progress bar with exact numeric
values rather than decorative rings. Goal selection, calculation help and target
editing stay together in Your progress. Financial
totals separate the currency and de-emphasize cents
without rounding them away. Monthly commitments use compact rows with aligned
coverage/edit actions and expand their coverage picker across the available width.
Meal names wrap
above separate edit/remove controls, and date buttons retain 44px touch targets.
Native dialogs stay inside the system safe areas, including with Reduce Motion
enabled. Missing InBody readings are shown as unavailable rather than zero.
The touch shell fills the measured visible viewport, in both browser tabs and
Home Screen installations, rather than relying on Safari's fixed-edge height.
It remeasures on resize, rotation, folding/unfolding, focus changes, and app resume.
If WebKit briefly reports a collapsed visual viewport during a fold or resume,
the shell uses the layout viewport and rechecks once the display settles.
Navigation respects the system safe areas. It hides for a significant keyboard-sized viewport
reduction only while an editable field is focused, and returns after keyboard
dismissal or blur. A viewport change without text entry does not hide navigation.

All five tabs use the available screen width. At 680px of usable module width,
Food keeps a compact nutrition summary and meal composer above a full-width
Plates library. All plate categories remain visible; the library adapts from
compact folded rows to multiple columns, with readable macros and explicit
portion controls. Portion selection and plate editing open accessible sheets,
not forms below the library. Journal and weekly trend follow the primary logging
tools, side by side when space permits, with concise empty states.
Recent meals stay with the plate library, and detailed WHOOP energy balance
expands on demand instead of displacing the logging controls.
Fitness gives the workout the full content width, with two
exercise columns when the console has at least 680px of usable width and one
column otherwise. WHOOP, body metrics, and other supporting panels sit below,
in two columns when space permits;
Finance starts with a full-width portfolio total and proportional asset mix.
Below it, holdings/property and market-change/funds form independent columns,
so a tall performance report does not push Trading down or create a blank row.
Folded Finance keeps performance, Trading, funds, and property in a single flow.
Cash pairs payment management with the
manual balance and forecast. Home adapts at the navigation breakpoint. Narrow
screens stack content, keeping Food's nutrition summary above its logging tools.
Shared date controls show the last seven days plus a date picker for older dates.
Exercise controls stack when their console is narrow. Layout changes retain the
same mounted modules, selected dates, workout progress, and form drafts.

Trading's price sources and 52-week ranges expand per holding on touch screens.
Finance's tracked-assets total includes stocks, funds and property, not the
separate Cash balance. Shared editors use bottom sheets folded and bounded
dialogs unfolded. Sign-in supports password visibility and autofill; password
recovery is not part of this redesign.

**Settings → Shell mode → Auto** uses the desktop shell only with a wide
(at least 1024px), hover-capable, fine-pointer viewport. Touch-first devices keep
touch navigation (a right-side rail when unfolded). Explicit Mobile and Desktop settings still
override Auto. Desktop uses the same palette and next-action logic in Overview,
with keyboard navigation, the command palette, and desktop-sized workspaces.

With the dev server running, `node scripts/check-mobile-viewport.mjs` checks
320–1280px viewports, repeated fold/unfold transitions, all tabs, both Home
layouts/themes, reserved navigation space, safe-area clearance, palette contrast,
keyboard recovery, dialog sizing, and workout/meal/payment draft state.
The harness requires Playwright and Chrome; set `PLAYWRIGHT_MODULE` to an existing
Playwright module path if it is not installed locally. Use
`PLAYWRIGHT_BROWSER=webkit` for the installed Playwright WebKit engine.
`node scripts/check-ink-ice.mjs` verifies workout continuity, explicit meal
logging and Undo, cash coverage, and selective quote motion in both motion modes.
Installed-mode viewport behavior is simulated: confirm folding, unfolding, and
app resume on the actual installed device as well.
**Settings → Mobile Home → Original** restores the previous mobile dashboard
without changing saved data. Home layout, selected goal, and targets sync and
are included in JSON backups.

### Switching workout gyms

Use **Fitness → Qatar / Beirut Workout** on mobile or desktop. Qatar runs the
4-Day Hypertrophy Program (12 weeks before reassessment): Upper A (upper chest,
shoulders, arms, abs; 23 sets), Lower (quadriceps, glutes, hamstrings, calves; 20
sets), Upper B (chest, back, shoulders, abs; 26 sets) and Full Body (glutes, upper
chest, shoulders, arms, abs; 25 sets). The Full Body Lat Pulldown offers Pull-Ups
as a swap. Beirut Workout (Beirut) has Full Body A (chest, quads,
shoulders; 23 sets), Full Body B (glutes, back, upper body; 25 sets), and optional
Specialization C (chest, delts, arms; 21 sets). A/B take approximately 75–90 minutes.
The goal is hypertrophy emphasizing chest, shoulders, arms and glutes while reducing
body fat. Use 1–2 reps in reserve on compounds and 0–2 on isolations.

The mandatory rotation remains A/B; C is manually selectable and never automatically
adds volume or advances A/B. Full Beirut week: Monday A, Wednesday B, optional
Saturday C. With two sessions, do A/B only. Travel week: Monday Qatar Upper A,
Tuesday Qatar Lower, Thursday Qatar Upper B, Saturday Beirut B (select B manually).
Beirut sessions replace Qatar sessions rather than adding workouts.

Each program retains working weights, template additions, and its own rotation,
even after weeks away. Exercise history, dated last logged weights, PRs and monthly progression
are shared across programs. Known spelling aliases reuse one exercise identity;
different equipment and ambiguous legacy combined exercises stay separate.
Loads remain editable per program; never assume different machines use equivalent loads.
The compact exercise row retains one editable weight; there are no per-set weight
or rep-entry fields. Prescribed sets, rep ranges and rest are shown as guidance.
Use double progression: increase weight after completing all prescribed sets at
the upper rep target with good form. Tap an exercise name to swap for that day's
workout without changing the program template. Its own last recorded weight is
used, never the replaced exercise's load. Respect existing injury constraints and
swap or stop for discomfort.

The 4-day Qatar program keeps recorded weights for renamed lifts: Smith Machine
Incline Press → Incline Smith Machine Press, Chest Press Machine → Machine Chest
Press, Hip Thrust Machine → Hip Thrust, Triceps Pushdown (rope) → Cable Triceps
Pushdown, Leg Press (feet high/wide) → Leg Press, Leg Curl Machine / Seated Leg
Curl → Seated Hamstring Curl, Calf Raise Machine → Standing Calf Raise, Pec Deck /
Cable Fly (high-to-low) → Pec Deck and Romanian Deadlift (dumbbell) → Romanian
Deadlift. Working weights, last recorded weights, PRs and monthly progression follow
the lift. If several spellings hold a weight, the one from the previous Qatar
template wins, otherwise the heaviest. Different equipment stays separate (Barbell
Hip Thrust, Reverse Pec Deck vs Rear Delt Cable Fly, Smith vs machine shoulder
press, Pull-Ups), and exercises new to the program start without a weight.

Sessions and weekly totals remain combined. Existing sessions belong to Current
gym. A logged date always displays its original gym; changing the selector on a
logged date sets the gym for the next unlogged day without changing that session.
Gym selection, templates, weights and daily exercise swaps are included in cloud
sync and JSON backups. Existing sessions, weights, legacy Beirut templates and Qatar
data are retained. The updated Beirut template uses a separate versioned key;
custom additions carry forward without duplicating prescribed exercises. The 4-day
Qatar template likewise uses `afd-program-v3`; the previous template stays in
`afd-program-v2` so earlier logged days keep their original exercises. Exercises
added to the previous Qatar template are not copied, but remain available through
swap. New sessions snapshot their exercises so later template edits do not rewrite
history.

## Tech

- React 19 + Vite
- Tailwind CSS v4
- `vite-plugin-pwa` (offline + installable)
- `lucide-react` icons

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm run lint
npm run build    # outputs dist/
npm run preview  # serve the production build locally
```

Cash calculation checks: `node --test src/cashPulse.test.mjs`.
Finance, quote-cache, and portfolio checks:
`node --test src/trading.test.mjs src/financePerformance.test.mjs src/properties.test.mjs src/quoteCache.test.mjs src/homeInsights.test.mjs src/currency.test.mjs src/cloudSync.test.mjs`.
Trading add/remove, lookup, dynamic refresh and persistence browser checks:
`node scripts/check-trading.mjs` with the dev server running (supports
the same `PLAYWRIGHT_MODULE` / `PULSE_URL` overrides).
Property editing, migration, net-worth, and backup browser checks:
`node scripts/check-real-estate.mjs` with the dev server running (supports
the same `PLAYWRIGHT_MODULE` / `PULSE_URL` overrides).
Cash section ordering, disclosure, and editing checks:
`node scripts/check-cash-commitments.mjs` with the same server and overrides.
Installed-app dock/viewport browser checks: `node scripts/check-mobile-viewport.mjs`
After `npm run build:native`, set `NATIVE_CSS_PATH` to the generated CSS file
under `dist/assets` to also check native geometry against minified production CSS.
with the dev server running (uses the same `PLAYWRIGHT_MODULE` / `PULSE_URL`
overrides as `scripts/check-pulse.mjs`).
Real-provider cloud hydration and recovery checks:
`node scripts/check-cloud-hydration.mjs` with the dev server running. This mocks
Supabase responses, not the cloud provider, and uses synthetic data only. It accepts
the same URL/module overrides and `PLAYWRIGHT_BROWSER=webkit` for Safari coverage.
Currency and workout date checks:
`node --test src/currency.test.mjs src/monthlyWorkoutRecap.test.mjs`.
Workout checks: `node --test src/workoutPrograms.test.mjs src/workoutHistory.test.mjs src/monthlyWorkoutRecap.test.mjs`.
Home goal, source, and target checks:
`node --test src/homeInsights.test.mjs src/monthlyWorkoutRecap.test.mjs`.
For Cash UI checks, exercise balance editing, recurring and one-off payment forms,
month selection, and advance coverage in both themes and shells. On mobile, sheets
follow the visible viewport above the keyboard, and form touches do not trigger
module swipes.

## Data & privacy

Personal data is cached **locally in the browser** (`localStorage`) and eligible
datasets sync to your authenticated account when cloud sync is configured.
Signed-in startup waits for a successful cloud read before mounting modules or
enabling uploads. An authentication token alone does not count as a hydrated cache.
If the read fails, previously hydrated data for that account remains available
offline, with uploads paused; use **Settings → Retry cloud sync** to reconnect.
On a new device, the loading error screen provides the same retry action.
Clean local caches yield to cloud records; unsynced same-account edits are preserved.
Home insights are calculated locally and do not make external AI requests.

| Key               | Contents                          |
| ----------------- | --------------------------------- |
| `afd-food-log`    | Daily food entries                |
| `afd-presets`     | Saved food presets                |
| `afd-sessions`    | Logged workout sessions           |
| `afd-theme-dark`  | Theme preference                  |
| `afd-quotes`      | Cached market quotes (derived)    |
| `afd-home-v1`     | Mobile Home layout, main goal, and shared targets |

Use **Settings → Export backup** to download a JSON snapshot, and **Restore backup**
to import one. Clearing browser data removes the local copy; unsynced changes are
lost unless backed up.

Use account sync or the JSON backup importer for personal records. Do not put
them in source files or `public/`. Removing old defaults from the current build
does not remove them from prior Git commits or deployments.

## Market data

Quotes come from Yahoo Finance via a same-origin proxy (no API key, avoids CORS):

- **dev / preview** — Vite proxy (`vite.config.js`)
- **production** — Netlify redirect (`netlify.toml`)

If the proxy is unreachable the UI falls back to cached/static values and shows a
**Stale**/**Offline** indicator in the Finance module; tap it to retry.

## Deploy to Netlify

`netlify.toml` is already configured:

- Build command `npm run build`, publish directory `dist`
- `/yq/*` → Yahoo Finance proxy (keeps live quotes working in production)
- SPA fallback so all routes resolve to the app shell

Connect the repo in Netlify (or `netlify deploy --prod`) — no extra settings needed.
