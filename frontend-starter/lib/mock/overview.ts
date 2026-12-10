/** The dashboard answer (same shape as GET team-07-overview), built from the synthetic days. */
import type { DashboardData, Day, Week, HolidayWeek, EventWeek, WeatherWeek, PeerWeek } from "@/lib/dashboard";
import {
  AS_OF, ACTUALS_END, DATA_FROM, DATA_TO, EVENTS, MARKET_IDS, SOURCE, VILLAGES, WINTERS,
  addDays, dateRange, demoDays, holiday, isoWeek, noise, pct, weather, weekStart, type DemoDay,
} from "@/lib/mock/data";

const round4 = (v: number) => Math.round(v * 10000) / 10000;

function toDay(d: DemoDay): Day {
  const has = d.actual !== null;
  return {
    date: d.date,
    actual: d.actual,
    forecast: d.forecast,
    previous_year: d.previous_year,
    available_beds: d.available_beds,
    occupancy: has && d.actual! + d.available_beds > 0 ? round4(d.actual! / (d.actual! + d.available_beds)) : null,
    gap_fc: has ? d.actual! - d.forecast : null,
    gap_fc_pct: has ? pct(d.actual!, d.forecast) : null,
    gap_py: has ? d.actual! - d.previous_year : null,
    gap_py_pct: has ? pct(d.actual!, d.previous_year) : null,
    quality_flag: d.quality_flag,
  };
}

export function sumPeriod(days: DemoDay[]) {
  const withActual = days.filter((d) => d.actual !== null);
  const sum = (list: DemoDay[], k: "actual" | "forecast" | "previous_year") => list.reduce((a, d) => a + (d[k] ?? 0), 0);
  const cmp = withActual.length ? withActual : days;
  return {
    days: days.length,
    days_with_actual: withActual.length,
    actual: withActual.length ? sum(withActual, "actual") : null,
    forecast: sum(days, "forecast"),
    previous_year: sum(days, "previous_year"),
    forecast_cmp: sum(cmp, "forecast"),
    previous_year_cmp: sum(cmp, "previous_year"),
    red_days: days.filter((d) => d.quality_flag === "red").length,
    yellow_days: days.filter((d) => d.quality_flag === "yellow").length,
  };
}

function toWeek(week: string, days: DemoDay[]): Week {
  const s = sumPeriod(days);
  const occDays = days.filter((d) => d.actual !== null && d.actual + d.available_beds > 0);
  const occ = occDays.length ? occDays.reduce((a, d) => a + d.actual! / (d.actual! + d.available_beds), 0) / occDays.length : null;
  return {
    week,
    week_start: days[0].date,
    week_end: days[days.length - 1].date,
    ...s,
    occupancy: occ === null ? null : round4(occ),
    gap_fc: s.actual === null ? null : s.actual - s.forecast_cmp,
    gap_fc_pct: s.actual === null ? null : pct(s.actual, s.forecast_cmp),
    gap_py: s.actual === null ? null : s.actual - s.previous_year_cmp,
    gap_py_pct: s.actual === null ? null : pct(s.actual, s.previous_year_cmp),
    fc_vs_py: s.forecast - s.previous_year,
    fc_vs_py_pct: pct(s.forecast, s.previous_year),
  };
}

export function weeksOf(days: DemoDay[]): Week[] {
  const groups = new Map<string, DemoDay[]>();
  for (const d of days) {
    const w = isoWeek(d.date);
    if (!groups.has(w)) groups.set(w, []);
    groups.get(w)!.push(d);
  }
  return [...groups.entries()].map(([w, list]) => toWeek(w, list));
}

const seasonLabel = (w: { id: string; from: string; to: string }, end: string) => {
  const f = (iso: string) => `${Number(iso.slice(8))} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(iso.slice(5, 7)) - 1]}`;
  return `Winter ${w.id} (${f(w.from)} - ${f(end)})`;
};

let CACHE: DashboardData | null = null;

export function overview(): DashboardData {
  if (CACHE) return { ...CACHE, generated_at: new Date().toISOString() };
  const all = demoDays();
  const weeks = weeksOf(all);

  // KPIs: last full winter and the coming one
  const w1 = WINTERS[1];
  const w2 = WINTERS[2];
  const last = sumPeriod(all.filter((d) => d.date >= w1.from && d.date <= w1.to));
  const next = sumPeriod(all.filter((d) => d.date >= w2.from && d.date <= DATA_TO));
  const occList = all.filter((d) => d.date >= w1.from && d.date <= w1.to && d.actual);
  const asOfDay = all.find((d) => d.date === AS_OF)!;

  const quality = {
    days: all.length,
    red_days: all.filter((d) => d.quality_flag === "red").length,
    yellow_days: all.filter((d) => d.quality_flag === "yellow").length,
    green_days: all.filter((d) => d.quality_flag === "green").length,
    last_actual: ACTUALS_END,
    red_list: all.filter((d) => d.quality_flag === "red").map((d) => ({ date: d.date, forecast: d.forecast, previous_year: d.previous_year, actual: d.actual, reason: d.reason! })),
    yellow_list: all.filter((d) => d.quality_flag === "yellow").map((d) => ({ date: d.date, forecast: d.forecast, actual: d.actual, gap_fc_pct: pct(d.actual ?? 0, d.forecast), reason: d.reason! })),
  };

  // holidays, events and weather per ISO week
  const holidays_by_week: Record<string, HolidayWeek> = {};
  const events_by_week: Record<string, EventWeek> = {};
  const weather_by_week: Record<string, WeatherWeek> = {};
  for (const wk of weeks) {
    const dates = dateRange(wk.week_start, wk.week_end);
    const markets: HolidayWeek["markets"] = {};
    for (const m of MARKET_IDS) {
      const list = dates.map((d) => holiday(m, d)).filter((h) => h.cov > 0);
      if (!list.length) continue;
      markets[m] = {
        coverage: Math.round((list.reduce((a, h) => a + h.cov, 0) / 7) * 100) / 100,
        days: list.length,
        names: [...new Set(list.map((h) => h.name!))],
      };
    }
    const pub: string[] = [];
    for (const d of dates) {
      if (d.slice(5) === "12-25") pub.push("All: Christmas Day");
      if (d.slice(5) === "01-01") pub.push("All: New Year's Day");
      if (d.slice(5) === "01-06") pub.push("AT: Epiphany");
    }
    holidays_by_week[wk.week] = { markets, public: pub };
    const ev = EVENTS.filter((e) => e.date >= wk.week_start && e.date <= wk.week_end);
    if (ev.length) events_by_week[wk.week] = { count: ev.length, top: ev.filter((e) => e.top).map((e) => ({ date: e.date, name: e.name, village: e.village })) };
    const ws = dates.map(weather);
    weather_by_week[wk.week] = {
      snowfall_cm: Math.round(ws.reduce((a, w) => a + w.snow, 0) * 10) / 10,
      temp_max_avg: Math.round((ws.reduce((a, w) => a + w.tMax, 0) / ws.length) * 10) / 10,
      temp_min_avg: Math.round((ws.reduce((a, w) => a + w.tMin, 0) / ws.length) * 10) / 10,
      wet_days: ws.filter((w) => w.wet).length,
      days: ws.length,
    };
  }

  // booking lead time: three winters, bookings made per week
  const mix = [0.17, 0.18, 0.16, 0.12, 0.25, 0.12];
  const leadSeasons = ["2023/24", "2024/25", "2025/26"].map((id, i) => {
    const total = Math.round(18000 * (1 + 0.05 * i));
    const shift = i * 0.012; // guests book a little later every year
    const parts = mix.map((p, j) => Math.round(total * (p + (j < 2 ? shift : j > 3 ? -shift : 0))));
    return { season: `Winter ${id}`, d0: parts[0], d8: parts[1], d31: parts[2], d61: parts[3], d90: parts[4], d180: parts[5], total: parts.reduce((a, b) => a + b, 0) };
  });
  const leadWeeks: { week_start: string; total: number }[] = [];
  for (let ws = weekStart("2023-W44"); ws <= AS_OF; ws = addDays(ws, 7)) {
    const m = Number(ws.slice(5, 7));
    const busy = m >= 9 || m <= 3 ? 1 : 0.25;
    leadWeeks.push({ week_start: ws, total: Math.max(0, Math.round(560 * busy * (1 + 0.35 * noise("lw" + ws)))) });
  }

  // peers: an index of stays vs each region's own average (invented regions)
  const regions = [
    { reg_id: "R54", region: "Paznaun-Ischgl (demo)" },
    { reg_id: "RA", region: "Peer region A" },
    { reg_id: "RB", region: "Peer region B" },
    { reg_id: "RC", region: "Peer region C" },
    { reg_id: "RD", region: "Peer region D" },
  ];
  const peerWeeks: PeerWeek[] = [];
  for (let ws = weekStart("2023-W44"); ws <= ACTUALS_END; ws = addDays(ws, 7)) {
    const values: Record<string, number> = {};
    const m = Number(ws.slice(5, 7));
    const base = m >= 12 || m <= 3 ? 1.2 : m >= 7 && m <= 8 ? 0.3 : -0.9;
    for (const r of regions) values[r.reg_id] = Math.round((base + 0.25 * noise(r.reg_id + ws)) * 100) / 100;
    const rank = 1 + regions.filter((r) => values[r.reg_id] > values.R54).length;
    peerWeeks.push({ week_start: ws, values, rank_r54: rank });
  }

  CACHE = {
    generated_at: new Date().toISOString(),
    days: all.map(toDay),
    weeks,
    kpis: {
      season: seasonLabel(w1, w1.to),
      actual: last.actual ?? 0,
      forecast: last.forecast_cmp,
      previous_year: last.previous_year_cmp,
      gap_fc: (last.actual ?? 0) - last.forecast_cmp,
      gap_fc_pct: pct(last.actual ?? 0, last.forecast_cmp) ?? 0,
      gap_py: (last.actual ?? 0) - last.previous_year_cmp,
      gap_py_pct: pct(last.actual ?? 0, last.previous_year_cmp) ?? 0,
      occupancy_avg: round4(occList.reduce((a, d) => a + d.actual! / (d.actual! + d.available_beds), 0) / occList.length),
      free_beds_latest: { date: AS_OF, beds: asOfDay.available_beds },
      next_season: {
        season: seasonLabel(w2, DATA_TO),
        forecast: next.forecast,
        previous_year: next.previous_year,
        fc_vs_py: next.forecast - next.previous_year,
        fc_vs_py_pct: pct(next.forecast, next.previous_year) ?? 0,
      },
    },
    quality,
    village_beds: VILLAGES.map((v, i) => ({ ...v, host_count: Math.round(v.beds / (28 + 6 * i)) })),
    holidays_by_week,
    events_by_week,
    weather_by_week,
    lead_time: { buckets: ["0-7 days", "8-30 days", "31-60 days", "61-89 days", "90-179 days", "180+ days"], seasons: leadSeasons, weeks: leadWeeks },
    peers: { regions, weeks: peerWeeks },
    sources: [SOURCE, `Data from ${DATA_FROM} to ${DATA_TO}`],
  };
  return CACHE;
}
