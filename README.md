# afd-os

A personal, mobile-first PWA for tracking finances, fitness, and calorie intake.

The web and iOS display name is **afd-os**. The iOS bundle ID remains
`com.afd.baseline` so existing installations and saved data are preserved.
Daily weights use a new account and backup key, `afd-weigh-ins`. Existing records keep their keys.

## Modules

- **Home** prioritizes your day, shows weekly training and weight, and opens quick logging, review, targets and account settings.
- **Finance** separates investment gain from contributions. Open Trading or Sarwa Invest to inspect a position, its quote dates and cost basis.
- **Cash** tracks a dated USD balance, planned payments, settlement history and purchase scenarios over the next 90 days.
- **Food** supports text and photo estimates, manual entry, presets, portions, editable ingredients, repeat meals and completed-day averages.
- **Fitness** combines live set logging, gym-specific programs, weekly volume, scale history and InBody comparisons.

See the [mobile implementation checklist and rollout notes](docs/mobile-rollout.md) for verification and remaining device and server checks.

### Mobile Home

**Settings → Mobile Home** switches between the new dashboard and the original view. Targets and program settings use your existing account. The Home header opens questions and settings. Quick add opens the most common logging actions. In-app reminders respect quiet hours. The review uses the previous full Monday–Sunday week.

Home prioritizes unfinished workouts, save issues, near-term cash shortfalls and morning or evening reviews. Use the weekly strip to open review and the weight row to open Progress. Daily weight charts use scale records only. Scan history stays separate. Weekly training counts days across both gyms. Only food days you mark complete count toward nutrition averages. Changing a reviewed log reopens that day.

**Meal estimates** use the authenticated Gemini food endpoint, with a review step before logging.

### Money and privacy

The balance eye controls Home, Cash and Finance together on this device. Home liquid capital combines tracked securities and cash. Legacy Cash snapshots assume they include brokerage cash. Enter a new **Cash → Balance** snapshot for cash outside brokerage to count broker cash separately. The Cash buffer goal measures today's saved balance. The forecast subtracts scheduled payments and your daily allowance. Expected income stays outside the forecast until you confirm receipt. Record whether a payment was already reflected in the last balance or happened afterward.

Record contributions, withdrawals, transfers, fees and dividends with **Finance → +**. Edits affect the tracker only. Reconcile outside cash separately for external movements. Gain equals ending value less opening value and net external flows within the comparable period. A correction, unsupported change or split starts a new baseline. A split also requires confirmation of a refreshed adjusted price. Position detail supports fractional shares and cost basis. USD prices use the existing Yahoo proxy. Missing quotes use recorded values where available and suspend verified performance.

Property and debt changes retain dated history. Net worth requires a dated outside cash balance, dated properties and explicit confirmation of asset and liability coverage. A projection saves only the goal. No page places orders, moves money or connects to a bank.

### Layout

The five mobile destinations use a trailing rail from 371 CSS pixels, a bottom dock on narrower screens and paired panes from 790 pixels. Live sessions use the full viewport. The Food date control and Fitness calendar open historical records. Folding, resizing and resuming preserve the active workout.

### Switching workout gyms

Use **Fitness → Doha / Beirut** to choose where you train. Both gyms run the same
4-day hypertrophy rotation: Upper A (20 working sets), Lower (19), Upper B (22) and
Full Body (21), with gym-specific equipment where the machines differ. A block is
8 weeks, or 32 sessions. Week 1 uses 2–3 reps in reserve and later weeks 1–2, with
program reviews at weeks 4 and 8.

The rotation and weekly totals continue across both gyms. A logged date always
shows its original gym. Changing the selector on a logged date sets the gym for the
next unlogged day without changing that session. Each gym keeps its own template
and working weights. Templates, weights and daily exercise swaps are included in
cloud sync and JSON backups. The selected gym is saved on each device; a new device
starts from the gym saved in your account.

In the mobile logger, set the station and load convention to compare matching sessions. Log the actual load and reps for each working set. Tap a logged set to correct it. A swap affects the current session. Finish early to save just the completed sets. Historical sessions without confirmed reps stay visible and are excluded from set records and volume.

Earlier Qatar and Beirut templates stay under their original keys, so previously
logged days keep their original exercises. Recorded weights follow renamed lifts;
different equipment stays separate. New sessions snapshot their exercises so later
template edits do not rewrite history.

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

Run `node --test src/*.test.mjs`, `npm run lint` and `npm run build`. With a local dev server running, `node scripts/check-duo.mjs` covers the current mobile journeys. `node scripts/check-cloud-hydration.mjs` exercises the real cloud provider against synthetic responses. Both accept `PULSE_URL`, `PLAYWRIGHT_MODULE` and `PLAYWRIGHT_BROWSER=webkit`. `scripts/check-mobile-viewport.mjs` is an older layout script and may reference previous controls.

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
| `afd-food-coverage` | Reviewed days and targets |
| `afd-live-workout` | Resumable workout draft |
| `afd-training-preferences` | Stations, exclusions and rest options |
| `afd-reminders` | In-app reminders and quiet hours |
| `afd-finance` | Holdings, activity, property and debt |
| `afd-finance-snapshots` | Daily market observations |
| `afd-cash-pulse` | Balance, schedule and settlement journal |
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

If the proxy is unreachable, open **Finance → Price sources** to inspect fallback values and retry.

## Deploy to Netlify

`netlify.toml` is already configured:

- Build command `npm run build`, publish directory `dist`
- `/yq/*` → Yahoo Finance proxy (keeps live quotes working in production)
- SPA fallback so all routes resolve to the app shell

Connect the repo in Netlify (or `netlify deploy --prod`) — no extra settings needed.
