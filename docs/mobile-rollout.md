# afd-os mobile implementation

The December 17 Duo study guides this build. The mobile interface uses the existing account, Supabase app_state rows and Gemini endpoints. Storage, backup, provider and calculation changes are shared. All browser verification used synthetic records and intercepted network requests.

## Implementation checklist

- [x] A · Save acknowledgments, retryable edits, account-bound change journals, conditional writes, conflict review, staged restore and checkpoint recovery.
- [x] A · WHOOP linking via authenticated POST, one-use browser handoff and freshness checks. Existing installations still need the SQL changes below.
- [x] B · Responsive navigation, contextual Home, quick actions, active workout, rest deadlines, saved drafts, corrections, partial finish and history.
- [x] B · Training comparisons by gym and station, movement exclusions, exercise swaps and a time-budget preview.
- [x] C · Repeat meals, copy selected items, templates, text and photo estimate review, dated targets and complete-day coverage.
- [x] C · Scale-only trend, rolling average, weigh-in undo, scan revisions and comparisons with explicit gaps.
- [x] D · Dated balance, versioned commitments, settlement and reversal, income, daily allowance, monthly reconciliation and 90-day purchase timing.
- [x] D · Portfolio activity journal, flow-adjusted gains, cost basis, split review, cash scope, property, debt, projection and privacy controls.
- [x] E · Strength and weight comparisons, last-week review, target replay, quiet hours and evening close.
- [x] Automated checks, synthetic browser journeys and screenshot comparison.
- [ ] Physical Duo checks for installed PWA and Capacitor, keyboard, safe areas, VoiceOver, camera input, long background suspension and real folding.
- [ ] Isolated server verification, then separate approval before production database changes, push or deployment.

## Verification

Run `node --test src/*.test.mjs`, `npm run lint`, `npm run build` and `git diff --check`. The local run passed 111 tests, lint, build and whitespace checks. Vite still warns about the main chunk size and outdated Browserslist data.

Run the browser checks against a local Vite dev server with Playwright and a compatible browser installed. Set `PULSE_URL` to its loopback origin and, if needed, `PLAYWRIGHT_MODULE` to a Playwright module. Use `PLAYWRIGHT_BROWSER=webkit` for WebKit. An existing WebKit executable can be selected with `WEBKIT_PATH`.

- `node scripts/check-cloud-hydration.mjs` passed nine startup and recovery cases on both engines, including an unsynced account change and offline edits.
- `node scripts/check-duo.mjs` passed on Chromium and WebKit. It exercises saving and undoing weight, opening scan comparisons, starting on Home, resizing during a workout, reloading during rest, correcting an earlier set, finishing eight sets, copying and undoing food, reviewing a mock estimate, closing the day, reversing rent, testing a dated inflow, recording a contribution, checking net worth and hiding balances. It also opens the strength and weight comparison from Weekly review and checks dark mode.
- The seven main views use 320 × 568, 390 × 844, 466 × 678, 666 × 956 and 956 × 666 CSS pixels. Twelve more views use both Duo sizes. Set `SCREENSHOTS` for a local capture directory. The gallery is a snapshot of this test run. These browser dimensions simulate the study's layouts.

## Rollout notes

1. Preserve a JSON export. Check the restore preview with a test account and inspect differences before applying. If saving fails, keep the app open and retry before closing. The local checkpoint is scoped to the account. It is not a remote historical backup.
2. On an isolated Supabase project, verify the existing `app_state` primary key, update timestamp trigger and row policies in `supabase/schema.sql`. Use two test clients to verify insert collisions, a divergent edit, offline reconnection and recovery. Resolve either version of a conflict before restoring a backup.
3. Review `supabase/whoop_private.sql` after the base app and WHOOP tables exist. The code requires the service-role server handlers for provider tokens and a short-lived authorization record. Verify normal accounts cannot read provider tokens or the handoff row. Check the HTTPS callback, cookie, cancellation, reconnect and disconnect paths on the same origin. Native linking still uses the web app.
4. Verify the authenticated Gemini meal text and image routes, timeouts and free-tier quota behavior with nonpersonal fixtures. Financial arithmetic and record mutations stay in the app. Verify live quote timestamps and offline fallback separately.
5. Existing sessions without set evidence remain visible. A contribution changes broker cash only. Reconcile external cash manually. Older cash snapshots assume brokerage cash was included until an outside-brokerage balance is recorded. Investment gains require comparable daily observations. No synthetic history is added to accounts.

