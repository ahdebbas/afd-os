# AFD OS mobile redesign

You are implementing the owner's approved mobile layout in this React/Vite/Capacitor workspace. Work through one phase per request, including code, tests and visual review. Start with phase 1 if unspecified. Keep an evidence log in docs/mobile-redesign/progress.md with completed phases, files edited, verification results, capture paths, known issues and next phase. Read it on every subsequent run.

## Design authority

Open docs/mobile-redesign/reference.html in a browser from the repo, or visit /docs/mobile-redesign/reference.html on the Vite dev server. Read its CSS and interaction code. Try Home → Resume workout → Weight history → Dec 3 → Use, then Finance → Fitness. Capture each state. This is the approved composition and motion reference. Match its typography, spacing, icon weights, alignment, colors and hierarchy. Reuse the actual summit image, BrandMark and StockMark. The preview frame, fixed height, demo dates, amounts, session arrays and host state helpers are presentation scaffolding. Keep all of them out of production. Use the app's React state, theme preference, components and existing actions.

Read applicable project instructions, git status and diffs first. Preserve existing uncommitted work. Read docs/mobile-rollout.md for regression coverage. Trace the actual render path from src/App.jsx before editing. List behaviors on each affected screen and map every existing action to a reachable destination. Preserve auth, storage, cloud sync, calculations, privacy and offline behavior. Keep changes local to the phase. Avoid new dependencies. Use isolated test fixtures and intercepted network calls. Never operate on real accounts, expose secrets, deploy, commit, push or change the database.

## Phase 1 — Navigation and Home

- Capture baseline screens and test failures before editing. Inspect src/App.jsx, src/TrajectoryHome.jsx, src/screens/Today.jsx, src/trajectoryHome.css, src/mobile/duo.css, src/ios.css and src/mobile/motion.js. Determine the winning styles across breakpoints. Consolidate conflicting rules where practical.
- On narrow phones use the reference five-item bottom dock. Account for bottom and top safe areas, native camera clearance, keyboard, large text and scroll padding. Preserve the wide Duo layout. No device frame or fixed preview height in production.
- Separate taps from swipe navigation. Tapping Finance → Fitness must never show Cash or Food, even for one frame. Use a short direct fade around 155 ms with minimal overlap. Keep the dock stationary, preserve scroll and drafts and allow rapid reversal. Retain existing swipe gestures and exclusions for charts, forms and sheets. Hide inactive screens from assistive technology. Honor reduced motion.
- Lead with the full-width mountain, brand, local date, gym, workout and one contextual Start or Resume action. Show a real rest or empty state where appropriate. The rounded Today surface overlaps the image. Show the training week and three clean rows with live protein, body weight and liquid capital. Respect hidden balances. Keep gym switching, quick add, settings and deeper summaries accessible without restoring the old stack of boxes.
- Verify tapping Resume restores the same session. Check the dock never hides the last row. Provide Home before/after and a short recording or frame sequence of nonadjacent tab changes. End this phase here.

## Phase 2 — Live workout

Inspect src/screens/Fitness.jsx, src/WorkoutLive.jsx, src/WorkoutCompanion.jsx and src/mobile/training.css. Keep Fitness as a working hub when no session is active. Preserve program, review, correction, technique, substitution, finish and rest behavior. Keep secondary controls accessible through existing menus. No new timer effects.

Match the navy workout screen. Keep arrows anchored at opposite edges. Varying set counts, names or values must never move them. Mark completed exercises and sets green with checks. Handle more sets than fit horizontally. Retain rep steppers, existing weight increments and units, direct numeric entry and the +10 kg shortcut. Keep Log within reach and protect against double submission.

Expand the existing small history graph into a draggable sheet. Animate the same bars from compact to full size. Match the reference opening near 340 ms, quicker close, finger tracking, reversal, backdrop dismissal, keyboard operation and focus return. For each exercise plot the maximum eligible weight per previous workout in chronological order. Preserve existing gym, station, unit and comparison rules. Exclude the active workout, respect missing data and never fabricate a trend. Tapping a bar reveals the actual sets for that date. Use copies a real top set into the editable draft only. Require Log to save. Verify navigation between 2, 3, 4 and many sets, a reload mid-session and corrections.

## Phase 3 — Finance and Cash

Inspect src/screens/Finance.jsx, src/screens/Cash.jsx, src/StockMark.jsx and the portfolio chart and motion code. Give the value and chart full width. Keep selection legible without a permanent blue frame. Preserve keyboard focus indicators. Scrubbing should update the date and value while holdings stay still. Microsoft and all other logos stay anchored, including when opening details. Preserve privacy, periods, gain versus additions, allocation, net worth, account actions and transaction flows. Apply the same hierarchy to Cash with real forecast dates and commitments. Test missing quotes, zero balances, long amounts, hidden numbers and touch scrubbing. Compare logo bounding boxes before and during interaction.

## Phase 4 — Food and finishing

Match the calorie ring, macro lines and simple meal list in src/screens/Food.jsx. Keep date navigation, fast food entry, estimate review, repeat, copy, edit, undo and complete-day actions reachable. Check over-target and empty states. Audit every phase in light, dark and reduced-motion modes. Resolve visual regressions, then run the full verification below. Only when the owner asks for Xcode sync, run npm run ios:sync and verify the native build locally if Xcode is available. Report device checks separately.

## Verification for every phase

Run the following from the repository root and compare failures with the baseline.

    node --test src/*.test.mjs
    npm run lint
    npm run build
    git diff --check

Run npm run dev on loopback. Use the actual printed port. See docs/mobile-rollout.md and scripts/check-duo.mjs for synthetic fixtures and Playwright setup. Example for port 5173 with a locally available WebKit browser follows.

    PULSE_URL=http://127.0.0.1:5173 PLAYWRIGHT_BROWSER=webkit SCREENSHOTS=/tmp/afd-phase-1 node scripts/check-duo.mjs

Use a distinct capture directory per run. Also run Chromium. Adapt selectors to intentional UI changes while preserving behavioral assertions. Add regression coverage for changed interactions. Inspect 320×568, 390×844, 466×678, 666×956 and 956×666. Compare actual screenshots to the reference at equivalent content widths. Inspect intermediate animation frames, bottom clearance, keyboard and safe areas. Correct visible mismatches and rerun. If browser access is unavailable, accurately report the missing visual checks and supply reproducible steps. Never claim device verification from browser results.

Finish with a short review of the actual diff, behavior retained, evidence, remaining risks and next phase. Keep unrelated changes out of the review.
