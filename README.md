# TenCheck

AI pre-grader for Pokémon and sports cards. This repository is a **preview**: Expo Go on iPhone and Android, a companion web app, a mock paywall, a sample price table, and a deterministic grading stub.

**Not a PSA grade. Not affiliated with PSA or Collectors.** Nothing here is production, a live charge, a paid data feed, or a store submission.

## What works in this preview

- Guided front-then-back capture (camera + library) on web and in Expo Go
- Grade **range** + confidence, four subgrades, limiting factor, photo-quality flags, reshoot prompt
- Sample raw / 9 / 10 values on every values surface, labeled **Sample prices, not live market data**
- Submit / Don’t submit / Borderline / Reshoot math using published Value $39.99 / Standard $59.99 / Priority $79.99 tiers plus a labeled shipping-and-insurance **estimate, not verified**
- Server-rendered share card image
- 3 free scans per device, then a paywall
- First-party analytics table `events(event_name, user_id, scan_id, ts, props)` including `feedback_submitted`
- In-app feedback form (Settings + result screen) writing to a first-party `feedback` table — no email, no outside support tool
- Preview free-to-paid conversion: 35 days from first `scan_started` to `sandbox_purchase_completed`
- Per-scan `model_version` and `cost_usd` stored on the scan row and on `scan_completed`

## What is stubbed or mocked

| Piece | Preview behavior | Later seam |
| --- | --- | --- |
| Grading | Deterministic **stub** (`tencheck-stub-v0`, `cost_usd: 0`) behind `GradingProvider` when `GEMINI_API_KEY` is unset | Hybrid CV + Gemini findings + rules engine (`tencheck-hybrid-v1`) when `GEMINI_API_KEY` is set. The model never emits a grade. |
| Prices | Checked-in sample table in `packages/shared` | Licensed feed after Alex approves a vendor |
| Paywall | **MOCK** provider labeled **Preview mode, no real charge**. Receipts stored with `provider: mock` and `props.mock: true` | `RevenueCatPaymentsProvider` (mobile IAP) and `StripeTestPaymentsProvider` (web) |
| Native IAP | Not available in Expo Go | RevenueCat after Apple / Play accounts exist |

## Repo layout

```
apps/web          Next.js UI + API (SQLite via drizzle)
apps/mobile       Expo (SDK 54) / Expo Go
packages/shared   Types, rubric schema, verdict math, sample prices
docs/grading      Rubric, test-set plan, price-source research, rules-engine mapping
grading-eval/rules Grading Lead `grade-rules/1.0.0` JSON, Python engine, golden tests
ops/              Metrics, FAQ, disclaimer drafts
content/          DRAFT social pack (do not publish)
research/leads/   Public-source lead CSVs (outreach: zero)
```

## Run the API and web locally

Requires Node 20+ and pnpm 10.

```bash
pnpm install
cp .env.example apps/web/.env.local   # optional; defaults work with no keys
pnpm dev:web
```

Open [http://localhost:3000](http://localhost:3000).

- Scan: `/scan` (upload front and back)
- Result: `/scan/[id]`
- Share card: `/share/[id]` and `/api/share/[id]/image`
- Mock paywall: `/paywall`
- Dogfood events: `/events` or `GET /api/events` or `pnpm --filter @tencheck/web events`
- Feedback: `/feedback` and `/settings`, `GET/POST /api/feedback`

SQLite file: `apps/web/.data/tencheck.sqlite` (gitignored).

## Open the app in Expo Go

1. Leave the web API running (`pnpm dev:web`). Bind it on your LAN if you use a physical phone (`pnpm --filter @tencheck/web dev -- --hostname 0.0.0.0`).
2. Set the API URL for the phone:

```bash
# iOS Simulator
export EXPO_PUBLIC_API_URL=http://localhost:3000

# Android emulator
export EXPO_PUBLIC_API_URL=http://10.0.2.2:3000

# Physical iPhone or Android (same Wi-Fi as the computer)
export EXPO_PUBLIC_API_URL=http://YOUR_LAN_IP:3000
```

3. Start Expo, with a tunnel if the LAN is messy:

```bash
pnpm --filter @tencheck/mobile start
# or
pnpm --filter @tencheck/mobile start:tunnel
# equivalent: cd apps/mobile && npx expo start --tunnel
```

4. Scan the QR code with **Expo Go** (iOS Camera / Expo Go app on Android). SDK must match current Expo Go (this app targets Expo SDK 54).

No Apple Developer or Google Play account is required for this preview. There are no custom native modules.

## Env vars

See [`.env.example`](./.env.example). Defaults:

- `GRADING_PROVIDER=stub` (hybrid only if `GEMINI_API_KEY` is set)
- `PAYMENTS_PROVIDER=mock`
- `SHIPPING_ESTIMATE_USD=18`
- `EXPO_PUBLIC_API_URL=http://localhost:3000`

Do not put live payment keys, RevenueCat keys, or licensed price-feed secrets in the repo.

## Tests and CI

```bash
pnpm lint
pnpm typecheck
pnpm test
```

GitHub Actions runs those three on every pull request, plus the Python eval job (`eval/tests` and `grading-eval/rules/test_grade_rules.py`).

## Grading schema

The stub and the hybrid engine return the Grading Lead object in [`docs/grading/rubric-v0.md`](./docs/grading/rubric-v0.md) §8. Product UI fields (`grade: {low,high,confidence}`, photo-quality **flags**, `limiting_factor`, `model_version`, `cost_usd`) are derived or stored on the scan envelope. Per-company `{low,high,confidence}` is on `estimate.company_predictions`. Notes: [`docs/grading/schema-notes.md`](./docs/grading/schema-notes.md). Rules file and mapping: [`docs/grading/rules-engine.md`](./docs/grading/rules-engine.md).

A **10 is never predicted without a back photo**. The model never emits a grade.

## Per-scan cost tracking

Each completed scan stores `model_version` and `cost_usd` on the `scans` row and on `scan_completed` event props (`model_version`, `cost_usd`, `grade_low`, `grade_high`, `confidence`, `reshoot_required`, and when hybrid ran `prompt_tokens` / `completion_tokens`). The stub always records `cost_usd: 0`. The hybrid provider meters Gemini token in/out at the published 3.8 Flash intro price. Production cost-per-scan still needs provider invoices (`ops/metrics-definitions.md`).
