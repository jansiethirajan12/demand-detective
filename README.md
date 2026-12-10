# Demand Detective

**AI demand intelligence for a tourism board: explains *why* overnight stays fall behind the forecast, and what to do about it while there is still time.**

Built in 24 hours by Team 07 at the **TTF Hackathon 2026** (Tourism Technology Festival, Salzburg, 7–8 November 2026), Challenge 04 *"Overnight Data Without Explanation"* with Tourism Board Paznaun-Ischgl (Tyrol, Austria).

![Landing page](docs/screenshots/01-landing.png)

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
| `frontend-starter/` | The web app |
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

## Run it locally

```bash
cd frontend-starter
npm install
cp .env.local.example .env.local   # point NEXT_PUBLIC_N8N_WEBHOOK_BASE at your n8n
npm run dev
```

The app needs the n8n workflows and a Supabase database to show data. The hackathon's n8n instance and the tourism board's data are not public, so they are not included in this repository.

## Data and credits

- **Team 07:** Athish BL, Sahithi Chowdary B, Akula Satya Sesha Sai, Jansi Rani and teammates.
- Starter template by Friedemann Schütz for the buildbar_ setup at the TTF Hackathon (MIT).
- Overnight stays, forecast, free beds and booking lead time: TVB Paznaun-Ischgl, provided for the hackathon through the TTF Data Space. **This data is not included here.** The screenshots show it as presented at the hackathon.
- Holidays: [OpenHolidays API](https://www.openholidaysapi.org) (ODbL). Weather: [Open-Meteo.com](https://open-meteo.com) (CC BY 4.0).

This is a hackathon prototype. It is not an official product of TVB Paznaun-Ischgl or Ischgl, and their names and logo belong to them.

## License

MIT, see [LICENSE](LICENSE).
