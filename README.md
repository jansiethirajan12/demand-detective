# Demand Detective

**AI demand intelligence for a tourism board: explains *why* overnight stays fall behind the forecast, and what to do about it while there is still time.**

**[Live demo](https://jansiethirajan12.github.io/demand-detective/)** (synthetic data)

Built in 24 hours by Team 07 at the **TTF Hackathon 2026** (Tourism Technology Festival, Salzburg, 7–8 November 2026), Challenge 04 *"Overnight Data Without Explanation"* with Tourism Board Paznaun-Ischgl (Tyrol, Austria).

![Landing page](docs/screenshots/01-landing.png)

_Screenshots from the hackathon. The [live demo](#live-demo) runs on synthetic data._

## The problem

Every tourism office knows *what* happened last week. Nobody can tell them *why*, or what to do next.
In winter 2025/26 the destination finished about 60,700 overnight stays below forecast, Easter week was down 55 % on the year before, and 17 days in the data showed zero guests. The weekly report had no explanation for any of it. The people who need the answer (the director, marketing and the board) are decision-makers, not data analysts.

## What it does

1. **Watch.** n8n checks the data on a schedule and raises an alert when a week falls behind the forecast or last year, or when the data itself looks broken.
2. **Explain.** For any day, week or date range, an AI agent gives up to three ranked reasons in plain language (school holidays in source markets, the Easter date, weather, events, booking lead time, data gaps) and an honest *unexplained* share.
   *Example: Easter week dropped 55 % because Easter moved from 20 April to 5 April. Guests came earlier; they did not stay away.*
3. **Act.** A second agent suggests ranked campaigns for the coming season: which market, which week, and the date marketing must start by, based on how far ahead guests book.
4. **Decide.** The director accepts a suggestion, writes their own strategy, or dismisses it. Feedback on reasons ("that's wrong, there was a road closure") makes the agent write a new version.

| Explain | Reasons |
|---|---|
| ![Explain](docs/screenshots/06-explain-W16.png) | ![Reasons](docs/screenshots/07-explain-reasons.png) |
| **Alerts** | **Campaign plan** |
| ![Alerts](docs/screenshots/08-alerts.png) | ![Strategy plan](docs/screenshots/10-strategy-plan.png) |

![Season dashboard](docs/screenshots/02-dashboard-overview.png)

## How it works

```
Next.js app ──HTTP──▶ n8n webhooks ──SQL──▶ Supabase (PostgreSQL)
                          │
                          └──▶ LLM (text only)
```

- **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS 4. Landing page, season dashboard (overview, weeks, holiday calendar, data health), Explain, Alerts and Strategies pages. English and German, light and dark mode.
- **Backend:** n8n workflows (`workflows/`) serve the dashboard data, run the *Change Explainer* and *Campaign suggestion* agents, and push alerts.
- **Data:** Supabase tables (`supabase/`), loaded by `scripts/migrate_to_supabase.py`. Daily stays, forecast and free beds, combined with school and public holidays (OpenHolidays API), weather (Open-Meteo), events and booking lead time.
- **Numbers never come from the AI.** SQL classifies every change first (`real_drop`, `expected_drop`, `forecast_too_high`, `data_issue`, …) and builds a numbered fact pack. The LLM only writes the words, and every number in its text is checked against the facts before it is shown. See [AGENT_PLAN.md](AGENT_PLAN.md).

| Folder | Contents |
|---|---|
| `frontend-starter/` | The web app (`lib/mock/`: the demo backend with synthetic data) |
| `workflows/` | n8n workflows as JSON, plus their code and SQL nodes |
| `supabase/` | Database schema |
| `scripts/` | Data loading, driver model fitting, agent evaluation |
| `presentation/` | Scripts that made the screenshots and the pitch video |
| `PLAN.md`, `AGENT_PLAN.md`, `STRATEGY_PLAN.md`, `FRONTEND_PLAN.md` | Design documents written during the hackathon |

## My role

I (Jansi Rani) built most of the frontend:

- Redesigned the app in the destination's visual style and built the live landing page.
- Built the dashboard's tabs and the week detail drawer (verdict first, one recommended action).
- Redesigned the Explain and Alerts pages for business readers: plain-language reasons, a clean ranked list and evidence on demand.
- Produced the pitch: the deck, the automated screenshot script and the pitch video builder in `presentation/`.

## Live demo

**Try it: [jansiethirajan12.github.io/demand-detective](https://jansiethirajan12.github.io/demand-detective/)**

The hackathon backend and the tourism board's data are not public, so the demo runs in **demo mode**: every call the app would send to n8n is answered in the browser by [`frontend-starter/lib/mock`](frontend-starter/lib/mock) with **synthetic data**. All pages work. You can explain any day, week or date range, get campaign plans, check your own idea, reanalyse with a note, and manage alert rules.

The synthetic season is generated from known drivers: school holidays in seven source markets, the Easter date (20 April 2025, then 5 April 2026, then 28 March 2027), season dates, snow, weekdays and a few planted surprises and data glitches. Because the demo knows its own drivers, its explanations split each change exactly and leave the noise as "unexplained". None of the numbers are real figures from Paznaun-Ischgl. The demo mode was added after the hackathon for this portfolio version.

## Run it locally

```bash
cd frontend-starter
npm install
npm run dev        # demo mode: no backend needed
```

To run against a real backend, copy `.env.local.example` to `.env.local` and set `NEXT_PUBLIC_N8N_WEBHOOK_BASE` to your n8n, with the workflows from `workflows/` and the schema from `supabase/`.

## Deploy

The app builds as a static site (`output: "export"` in `next.config.mjs`), so any static host can serve it. Demo mode needs no environment variables.

- **GitHub Pages:** [`.github/workflows/pages.yml`](.github/workflows/pages.yml) builds and publishes the demo on every push to `main` (repository settings → Pages → Source: GitHub Actions). It sets `NEXT_PUBLIC_BASE_PATH` because the site lives under `/<repository>/`.
- **Netlify:** [`netlify.toml`](netlify.toml) has the settings (base `frontend-starter`, publish `out`).

## Data and credits

- **Team 07:** Athish BL, Sahithi Chowdary B, Akula Satya Sesha Sai, Jansi Rani and teammates.
- Starter template by Friedemann Schütz for the buildbar_ setup at the TTF Hackathon (MIT).
- Overnight stays, forecast, free beds and booking lead time: TVB Paznaun-Ischgl, provided for the hackathon through the TTF Data Space. **This data is not included here.** The screenshots show it as presented at the hackathon.
- Holidays: [OpenHolidays API](https://www.openholidaysapi.org) (ODbL). Weather: [Open-Meteo.com](https://open-meteo.com) (CC BY 4.0).

This is a hackathon prototype. It is not an official product of TVB Paznaun-Ischgl or Ischgl, and their names and logo belong to them.

## License

MIT, see [LICENSE](LICENSE).
