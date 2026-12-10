/**
 * The Change Explainer for the demo. Same answer shape as POST team-07-agent { action: "explain" }.
 * The demo data is generated from known drivers (mock/data.ts), so the split of a change into
 * holidays, Easter, season dates, season level and snow is exact; noise and the planted surprises
 * stay "unexplained", as they would with real data.
 */
import type { ChangeType, DriverGroup, Explanation, Fact, Finding, Observation, Reason, RuledOut, Scope, Severity } from "@/lib/agent";
import {
  ACTUALS_END, DATA_FROM, DATA_TO, EVENTS, MARKETS, MARKET_IDS, SOURCE,
  addDays, dateRange, dayMap, daysBetween, easterOf, fmtDay, fmtN, holiday, isoWeek, parts, pct, weather, weekday, weekStart,
  WEEKDAY_NAMES, type DemoDay,
} from "@/lib/mock/data";
import { sumPeriod } from "@/lib/mock/overview";

const TOL = 5;

export const CHANGE_TEXT: Record<ChangeType, string> = {
  real_drop: "Real drop: below the forecast and below last year",
  real_rise: "Real rise: above the forecast and above last year",
  expected_drop: "Expected drop: the forecast already expected fewer stays",
  expected_rise: "Expected rise: the forecast already expected more stays",
  forecast_too_high: "Forecast too high: stays are close to last year, the forecast was too optimistic",
  forecast_too_low: "Forecast too low: stays are close to last year, the forecast was too careful",
  forecast_drop: "The forecast is below last year",
  forecast_rise: "The forecast is above last year",
  no_change: "No real change: in line with the forecast and last year",
  data_issue: "Data issue: some numbers in this period are missing or zero",
};

const sign = (v: number | null) => (v === null ? 0 : v > TOL ? 1 : v < -TOL ? -1 : 0);

function classify(t: ReturnType<typeof sumPeriod>, gapFcPct: number | null, gapPyPct: number | null, fcPyPct: number | null): ChangeType {
  if (t.red_days > 0 || t.forecast_cmp === 0) return "data_issue";
  if (t.actual === null) return sign(fcPyPct) < 0 ? "forecast_drop" : sign(fcPyPct) > 0 ? "forecast_rise" : "no_change";
  const af = sign(gapFcPct);
  const ap = sign(gapPyPct);
  if (af === 0) return ap < 0 ? "expected_drop" : ap > 0 ? "expected_rise" : "no_change";
  if (af < 0) return ap < 0 ? "real_drop" : "forecast_too_high";
  return ap > 0 ? "real_rise" : "forecast_too_low";
}

function severity(type: ChangeType, pctMain: number | null): Severity {
  const a = Math.abs(pctMain ?? 0);
  if (type === "data_issue") return "warning";
  if (type === "real_drop" || type === "real_rise") return a >= 15 ? "high" : "medium";
  if (type === "forecast_too_high" || type === "forecast_too_low") return "medium";
  if (type === "forecast_drop" || type === "forecast_rise") return a >= 8 ? "medium" : "info";
  return "info";
}

// ---------- driver split ----------

function drivers(days: DemoDay[], basis: "actual" | "forecast") {
  const groups = { calendar: 0, season_calendar: 0, level: 0, snow: 0 };
  const sub: Record<string, number> = { easter: 0 };
  for (const m of MARKET_IDS) sub[m] = 0;
  let ya = 0;
  let yb = 0;
  for (const d of days) {
    const now = parts(d.date);
    const prev = parts(addDays(d.date, -364));
    ya += basis === "actual" ? d.actual ?? 0 : d.forecast;
    yb += d.previous_year;
    for (const m of MARKET_IDS) sub[m] += now.markets[m] * now.wk - prev.markets[m] * prev.wk;
    sub.easter += now.easter * now.wk - prev.easter * prev.wk;
    // base = level x shape: split its change into the season level and where in the season the day falls
    // (same weekday a year earlier, so the weekday factor is the same on both sides)
    const shapeNow = now.base / now.level;
    const shapePrev = prev.base / prev.level;
    groups.level += (now.level - prev.level) * shapeNow * now.wk;
    groups.season_calendar += prev.level * (shapeNow - shapePrev) * now.wk;
    groups.snow += now.snow - prev.snow;
  }
  groups.calendar = Object.values(sub).reduce((a, b) => a + b, 0);
  return { groups, sub, ya, yb };
}

const GROUP_LABEL: Record<string, string> = {
  calendar: "Holiday calendar (Easter, school holidays, Christmas)",
  season_calendar: "Season dates",
  level: "General level of the season",
  snow: "New snow",
  weekday: "Weekday mix",
};

// ---------- the answer ----------

let NEXT_ID = 101;
const STORE = new Map<number, Explanation>();
const BY_KEY = new Map<string, number>();

export function getStored(id: number): Explanation | null {
  return STORE.get(id) ?? null;
}
export function allStored(): Explanation[] {
  return [...STORE.values()];
}

export type Query = { scope?: string; date?: string; week?: string; from?: string; to?: string; compare?: "py" | "fc" };

function resolveScope(q: Query): Scope {
  const compare = q.compare === "fc" ? "fc" : "py";
  const clamp = (d: string) => (d < DATA_FROM ? DATA_FROM : d > DATA_TO ? DATA_TO : d);
  if (q.scope === "week" && q.week) {
    const from = weekStart(q.week);
    return { kind: "week", label: q.week, from: clamp(from), to: clamp(addDays(from, 6)), compare };
  }
  if (q.scope === "range" && q.from && q.to) {
    const from = clamp(q.from < q.to ? q.from : q.to);
    const to = clamp(q.from < q.to ? q.to : q.from);
    return { kind: "range", label: `${fmtDay(from)} – ${fmtDay(to)}`, from, to, compare };
  }
  const day = clamp(q.date ?? ACTUALS_END);
  return { kind: "day", label: fmtDay(day), from: day, to: day, compare };
}

const signed = (n: number, more = "more", fewer = "fewer") => `${fmtN(n)} ${n < 0 ? fewer : more}`;
const pctText = (p: number | null) => (p === null ? "" : `${Math.abs(p).toFixed(1)} % ${p < 0 ? "lower" : "higher"}`);

export function explainDemo(q: Query, opts: { force?: boolean } = {}): Explanation {
  const scope = resolveScope(q);
  const key = `${scope.from}|${scope.to}|${scope.compare}|${scope.kind}`;
  const known = BY_KEY.get(key);
  if (known && !opts.force) {
    const e = STORE.get(known)!;
    // the page may ask twice on load; only call it a saved answer once it is a little older
    return { ...e, cached: Date.now() - Date.parse(e.created_at) > 10_000 };
  }

  const map = dayMap();
  const days = dateRange(scope.from, scope.to).map((d) => map.get(d)!).filter(Boolean);
  const t = sumPeriod(days);
  const actual = t.actual;
  const gap_fc = actual === null ? undefined : actual - t.forecast_cmp;
  const gap_py = actual === null ? undefined : actual - t.previous_year_cmp;
  const gap_fc_pct = actual === null ? null : pct(actual, t.forecast_cmp);
  const gap_py_pct = actual === null ? null : pct(actual, t.previous_year_cmp);
  const fc_vs_py = t.forecast_cmp - t.previous_year_cmp;
  const fc_vs_py_pct = pct(t.forecast_cmp, t.previous_year_cmp);
  const type = classify(t, gap_fc_pct, gap_py_pct, fc_vs_py_pct);
  const basis = actual === null ? "forecast" : "actual";

  // drivers vs the same weekdays last year
  const daysUsed = basis === "actual" ? days.filter((d) => d.actual !== null) : days;
  const dr = drivers(daysUsed, basis);
  const gap = dr.ya - dr.yb;
  const explained = Math.round(dr.groups.calendar + dr.groups.season_calendar + dr.groups.level + dr.groups.snow);
  const residual = gap - explained;
  const threshold = Math.max(150, Math.round(Math.abs(gap) * 0.05));
  const sumAbs = Math.abs(explained) + Math.abs(residual);
  const unexplained_pct = sumAbs ? Math.min(100, Math.round((Math.abs(residual) / sumAbs) * 100)) : 0;
  const pctOfGap = (v: number) => (gap ? Math.round((v / gap) * 100) : null);
  const ci = (v: number): [number, number] => {
    const w = Math.abs(v) * 0.25 + 120;
    return [Math.round(v - w), Math.round(v + w)];
  };
  const subList = Object.entries(dr.sub)
    .map(([k, v]) => ({ key: k, label: k === "easter" ? "Easter" : `School holidays ${MARKETS[k].name}`, stays: Math.round(v) }))
    .filter((s) => Math.abs(s.stays) >= 50)
    .sort((a, b) => Math.abs(b.stays) - Math.abs(a.stays));
  const groups: DriverGroup[] = (["calendar", "season_calendar", "level", "snow"] as const).map((g) => {
    const stays = Math.round(dr.groups[g]);
    return {
      group: g,
      label: GROUP_LABEL[g],
      role: g === "level" ? "trend" : "cause",
      stays,
      ci: ci(stays),
      significant: Math.abs(stays) >= threshold,
      pct_of_gap: pctOfGap(stays),
      sub: g === "calendar" ? subList : [],
    };
  });
  groups.push({ group: "weekday", label: GROUP_LABEL.weekday, role: "cause", stays: 0, ci: [0, 0], significant: false, pct_of_gap: 0, sub: [] });

  // calendar facts
  const easterNow = easterOf(scope.from);
  const easterPrev = easterOf(addDays(scope.from, -364));
  const easterIn = (e: string, from: string, to: string) => e >= addDays(from, -9) && e <= addDays(to, 9);
  const easterMatters = easterIn(easterNow, scope.from, scope.to) || easterIn(easterPrev, addDays(scope.from, -364), addDays(scope.to, -364));
  const holDays = (m: string, shift: number) => days.filter((d) => holiday(m, addDays(d.date, shift)).cov > 0).length;
  const topMarkets = subList.filter((s) => s.key !== "easter" && Math.sign(s.stays) === Math.sign(dr.groups.calendar)).slice(0, 2);

  // reasons from the significant causes
  const findings: Finding[] = [];
  const statements: Record<string, { title: string; text: string; refs: string[] }> = {
    calendar: {
      title: dr.groups.calendar < 0 ? "Fewer source markets on holiday" : "More source markets on holiday",
      text: easterMatters && easterNow.slice(5) !== easterPrev.slice(5)
        ? `Easter Sunday is on ${fmtDay(easterNow)} this year and was on ${fmtDay(easterPrev)} last year, and the school holidays move with it. That accounts for about ${signed(dr.groups.calendar)} stays than on the same weekdays last year${topMarkets.length ? `, mostly from ${topMarkets.map((m) => m.label.replace("School holidays ", "")).join(" and ")}` : ""}.`
        : `${dr.groups.calendar < 0 ? "Fewer" : "More"} pupils in the source markets are on school holiday than on the same weekdays last year${topMarkets.length ? ` (${topMarkets.map((m) => m.label.replace("School holidays ", "")).join(", ")})` : ""}, worth about ${signed(dr.groups.calendar)} stays.`,
      refs: ["f5.easter", "f12.model", ...topMarkets.map((m) => `f4.hol_${m.key}`)],
    },
    season_calendar: {
      title: "Time of the season",
      text: `These days fall ${dr.groups.season_calendar < 0 ? "closer to" : "further from"} the start or end of the season than the same weekdays last year, worth about ${signed(dr.groups.season_calendar)} stays. Days near the season's start or end always have fewer guests.`,
      refs: ["f12.season", "f12.model"],
    },
    level: {
      title: "General level of the season",
      text: `The season as a whole runs ${dr.groups.level < 0 ? "below" : "above"} last year's level, about ${signed(dr.groups.level)} stays in this period.`,
      refs: ["f12.model"],
    },
    snow: {
      title: dr.groups.snow < 0 ? "Less fresh snow" : "More fresh snow",
      text: `There was ${dr.groups.snow < 0 ? "less" : "more"} fresh snow in the days before than last year, worth about ${signed(dr.groups.snow)} stays.`,
      refs: ["f7.weather", "f12.model"],
    },
  };
  const ranked = groups
    .filter((g) => g.group in statements)
    .sort((a, b) => Math.abs(b.stays) - Math.abs(a.stays));
  let rank = 0;
  for (const g of ranked) {
    const share = gap ? Math.round(Math.abs(g.stays / gap) * 100) : 0;
    const strong = g.significant && share >= 5 && Math.sign(g.stays) === Math.sign(gap || g.stays);
    const status: Finding["status"] = strong && rank < 3 ? "selected" : g.significant ? "ranked" : "too_weak";
    if (status === "selected") rank++;
    const s = statements[g.group];
    findings.push({
      rank: status === "selected" ? rank : null,
      finding_id: `drv_${g.group}`,
      title: s.title,
      statement: s.text,
      explains: "expected",
      direction: g.stays < 0 ? "down" : "up",
      share_pct: Math.min(100, share),
      strength: g.significant ? 1 : 0.3,
      reliability: 1,
      score: Math.round((Math.min(100, share) / 100) * (g.significant ? 1 : 0.3) * 100) / 100,
      confidence: g.group === "calendar" ? "medium" : "high",
      covers: true,
      evidence_refs: s.refs,
      suggested: false,
      status,
    });
  }
  const reasons: Reason[] = findings
    .filter((f) => f.status === "selected")
    .map((f) => ({
      rank: f.rank!,
      kind: "data",
      title: f.title,
      text: f.statement,
      evidence_refs: f.evidence_refs,
      explains: f.explains,
      confidence: f.confidence,
      from_feedback: false,
      edited_by_check: false,
      share_pct: f.share_pct,
      finding_id: f.finding_id,
      finding_rank: f.rank,
      score: f.score,
      covers: true,
      worded_by: "n8n",
    }));
  if (!reasons.length && type !== "no_change" && type !== "data_issue") {
    reasons.push({
      rank: 1,
      kind: "hypothesis",
      title: "Not explained by the calendar or the snow",
      text: "School holidays, Easter, season dates and snow explain little of this change. Ask the hotels about cancellations, group bookings or price changes in this period.",
      evidence_refs: ["f12.model"],
      explains: "miss",
      confidence: "low",
      from_feedback: false,
      edited_by_check: false,
      finding_id: null,
      covers: false,
      worded_by: "n8n",
    });
  }

  // observations
  const month = Number(scope.from.slice(5, 7));
  const p80 = [12, 11, 13, 17, 30, 22, 14, 13, 18, 25, 30, 16][month - 1];
  const observations: Observation[] = [];
  if (gap_fc_pct !== null) {
    const noiseOk = Math.abs(gap_fc_pct) <= p80;
    observations.push({
      kind: "noise",
      finding_id: "forecast_noise",
      title: noiseOk ? "Within the normal forecast error" : "Outside the normal forecast error",
      statement: `Actual stays are ${pctText(gap_fc_pct)} than the forecast. In this month the forecast is usually off by up to ${p80} %, so this gap ${noiseOk ? "is normal" : "is larger than usual and worth a look"}.`,
      evidence_refs: ["f1.gap_fc"],
      direction: gap_fc_pct < 0 ? "down" : "up",
    });
    if (days.length >= 7 && gap_fc !== undefined && gap_fc !== 0) {
      const wkend = days.filter((d) => d.actual !== null && weekday(d.date) >= 4);
      const wkday = days.filter((d) => d.actual !== null && weekday(d.date) < 4);
      const g = (l: DemoDay[]) => l.reduce((a, d) => a + (d.actual! - d.forecast), 0);
      const share = Math.round((g(wkend) / gap_fc) * 100);
      if (share >= 60 && share <= 100)
        observations.push({
          kind: "where",
          finding_id: "miss_weekdays",
          title: `The gap came on Friday to Sunday`,
          statement: `Against the forecast, Friday to Sunday was ${signed(g(wkend))} stays and Monday to Thursday ${signed(g(wkday))}. That is ${share} % of the gap to the forecast.`,
          evidence_refs: ["f1.gap_fc"],
          direction: gap_fc < 0 ? "down" : "up",
        });
    }
  }
  if (t.red_days || t.yellow_days)
    observations.push({
      kind: "data",
      finding_id: "data_flags",
      title: "Days with data warnings",
      statement: `${t.red_days} red and ${t.yellow_days} yellow day(s) in this period. Red means a zero that is almost certainly a data error; yellow means actual and forecast differ by more than 40 %.`,
      evidence_refs: ["f3.quality"],
      direction: "down",
    });

  const ruled_out: RuledOut[] = groups
    .filter((g) => !g.significant)
    .map((g) => ({ group: g.group, label: g.label, stays: g.stays, why: "no real difference to last year" }));
  const ev = EVENTS.filter((e) => e.date >= scope.from && e.date <= scope.to);
  ruled_out.push({ group: "events", label: "Events", stays: null, why: "event dates are not compared with last year" });

  // facts
  const ws = days.map((d) => weather(d.date));
  const wsPrev = days.map((d) => weather(addDays(d.date, -364)));
  const snowSum = (l: typeof ws) => Math.round(l.reduce((a, w) => a + w.snow, 0) * 10) / 10;
  const peak = [...daysUsed].sort((a, b) => ((a.actual ?? a.forecast) - a.previous_year) - ((b.actual ?? b.forecast) - b.previous_year))[0];
  const freeNow = Math.round(days.reduce((a, d) => a + d.available_beds, 0) / Math.max(1, days.length));
  const facts: Fact[] = [
    { id: "f1.actual", label: "Actual stays", now: actual, ref: null, source: SOURCE },
    { id: "f1.forecast", label: "Forecast stays (same days)", now: t.forecast_cmp, ref: null, source: SOURCE },
    { id: "f1.previous_year", label: "Stays last year (same days)", now: t.previous_year_cmp, ref: null, source: SOURCE },
    ...(gap_fc !== undefined ? [{ id: "f1.gap_fc", label: "Actual vs forecast", now: `${signed(gap_fc)} stays (${pctText(gap_fc_pct)})`, ref: null, source: SOURCE }] : []),
    ...(gap_py !== undefined ? [{ id: "f1.gap_py", label: "Actual vs last year", now: `${signed(gap_py)} stays (${pctText(gap_py_pct)})`, ref: null, source: SOURCE }] : []),
    { id: "f1.fc_vs_py", label: "Forecast vs last year (what was expected)", now: `${signed(fc_vs_py)} stays (${pctText(fc_vs_py_pct)})`, ref: null, source: SOURCE },
    { id: "f1.change_type", label: "Change type (computed, ±5 % tolerance)", now: CHANGE_TEXT[type], ref: null, source: "computed" },
    { id: "f3.quality", label: "Days with data warnings", now: `${t.red_days} red, ${t.yellow_days} yellow of ${t.days}`, ref: null, source: "computed", note: "red = a zero that should not be there; yellow = actual differs from forecast by more than 40 %" },
    ...(peak ? [{ id: "f2.peak_day", label: "Day with the biggest change vs last year", now: `${peak.date} (${WEEKDAY_NAMES[weekday(peak.date)]}): ${fmtN(peak.actual ?? peak.forecast)} vs ${fmtN(peak.previous_year)}`, ref: null, source: SOURCE }] : []),
    { id: "f5.easter", label: "Easter Sunday", now: easterNow, ref: easterPrev, source: "calendar (computed)", note: `this year's Easter is ${Math.abs(daysBetween(easterPrev.replace(easterPrev.slice(0, 4), easterNow.slice(0, 4)), easterNow))} days ${easterNow.slice(5) < easterPrev.slice(5) ? "earlier" : "later"} in the year than last year's` },
    ...MARKET_IDS.map((m) => ({ id: `f4.hol_${m}`, label: `School holiday days in ${m} (source market)`, now: `${holDays(m, 0)} of ${t.days}`, ref: `${holDays(m, -364)} of ${t.days}`, source: "Demo holiday calendar" })),
    { id: "f6.events", label: "Events in the valley", now: ev.length ? `${ev.length}: ${ev.map((e) => e.name).join(", ")}` : "none", ref: null, source: SOURCE },
    { id: "f7.weather", label: "Fresh snow in the period", now: `${snowSum(ws)} cm`, ref: `${snowSum(wsPrev)} cm`, source: "Demo weather" },
    { id: "f9.free_beds", label: "Free beds per day (average)", now: freeNow, ref: null, source: SOURCE },
    { id: "f12.model", label: "Driver model", now: "the demo data is generated from these drivers, so the split is exact", ref: null, source: "computed" },
    { id: "f12.season", label: "Season dates", now: "winter 2025/26: 27 Nov – 3 May; winter 2024/25: 28 Nov – 1 May", ref: null, source: "calendar" },
  ];

  const series = dateRange(addDays(scope.from, -14) < DATA_FROM ? DATA_FROM : addDays(scope.from, -14), addDays(scope.to, 14) > DATA_TO ? DATA_TO : addDays(scope.to, 14)).map((d) => {
    const x = map.get(d)!;
    return { date: d, actual: x.actual, forecast: x.forecast, previous_year: x.previous_year, in_period: d >= scope.from && d <= scope.to };
  });

  const expected = actual === null ? fc_vs_py : fc_vs_py;
  const miss = gap_fc ?? 0;
  const partSum = Math.abs(expected) + Math.abs(miss) || 1;
  const top = reasons[0];
  const dir = gap < 0 ? "drop" : "rise";
  let headline = CHANGE_TEXT[type].split(":")[0];
  if (type === "data_issue") headline = `Data problem: ${t.red_days} day(s) with missing or zero numbers`;
  else if (type === "no_change") headline = "Stays are in line with the forecast and last year";
  else if (top && top.kind === "data") headline = `${top.title} ${top.share_pct && top.share_pct >= 50 ? `caused most of the ${dir}` : `is the biggest measured part of the ${dir}`}`;
  else if (top) headline = `The ${dir} is not explained by the calendar`;
  const noiseNote = gap_fc_pct !== null && Math.abs(gap_fc_pct) <= p80 ? " The gap to the forecast is within its normal error for this month." : "";

  const id = NEXT_ID++;
  const now = new Date().toISOString();
  const e: Explanation = {
    explanation_id: id,
    root_id: id,
    version: 1,
    versions: [{ id, version: 1, change_note: null, created_at: now }],
    scope,
    totals: { ...t, gap_fc, gap_py, gap_fc_pct, gap_py_pct, fc_vs_py, fc_vs_py_pct },
    parts: { expected: { value: expected, share_pct: Math.round((Math.abs(expected) / partSum) * 100) }, ...(actual !== null ? { miss: { value: miss, share_pct: Math.round((Math.abs(miss) / partSum) * 100) } } : {}) },
    change_type: type,
    change_text: CHANGE_TEXT[type],
    severity: severity(type, gap_py_pct ?? fc_vs_py_pct),
    headline,
    caveat: `${unexplained_pct} % of the change is not explained by the causes we can measure (season dates, Easter, school holidays, Christmas, snow, weekdays).${noiseNote}`,
    reasons,
    unexplained_pct,
    findings,
    logic: "demo-drivers",
    drivers: {
      version: "demo-drivers",
      basis,
      coefficients: "known exactly: the demo data is generated from these drivers",
      comparison: "same weekdays last year (date - 364 days)",
      days: daysUsed.length,
      ya: dr.ya,
      yb: dr.yb,
      gap,
      gap_pct: pct(dr.ya, dr.yb),
      explained,
      residual,
      unexplained_pct,
      calendar_gap: gap,
      weekday_shift: 0,
      groups,
      backtest_mape_month: p80 * 2,
      backtest_mape: 11,
      forecast_noise: { p50: Math.round(p80 * 0.45 * 10) / 10, p80, n: 30 },
      miss_is_noise: gap_fc_pct !== null && Math.abs(gap_fc_pct) <= p80,
      threshold,
    },
    observations,
    ruled_out,
    facts,
    series,
    change_note: null,
    model: null,
    ai: false,
    error: null,
    created_at: now,
    alert_id: null,
    feedback_summary: { up: 0, down: 0, notes: 0 },
  };
  STORE.set(id, e);
  BY_KEY.set(key, id);
  return e;
}

/** Reanalysis: a new version that takes the user's note on board as a hypothesis. */
export function regenerateDemo(id: number, feedback: { reason_idx: number | null; vote: number | null; ignore: boolean; text: string }[], note: string): Explanation {
  const old = STORE.get(id);
  if (!old) throw new Error("Explanation not found");
  const root = STORE.get(old.root_id)!;
  const versions = root.versions;
  const drop = new Set(feedback.filter((f) => f.ignore || f.vote === -1).map((f) => f.reason_idx));
  const kept = old.reasons.filter((_, i) => !drop.has(i));
  const reasons = kept.slice(0, 2).map((r, i) => ({ ...r, rank: i + 1 }));
  const userText = [note, ...feedback.map((f) => f.text)].filter((s) => s && s.trim()).join(" ");
  if (userText) {
    reasons.push({
      rank: reasons.length + 1,
      kind: "hypothesis",
      title: "Your context",
      text: `You noted: "${userText.slice(0, 220).replace(/[.\s]+$/, "")}". The data cannot confirm this, but it fits the ${Math.max(old.unexplained_pct ?? 0, 5)} % of the change the measured causes leave open.`,
      evidence_refs: ["f12.model"],
      explains: "miss",
      confidence: "low",
      from_feedback: true,
      edited_by_check: false,
      finding_id: null,
      covers: false,
      worded_by: "n8n",
    });
  }
  const newId = NEXT_ID++;
  const now = new Date().toISOString();
  const version = versions.length + 1;
  versions.push({ id: newId, version, change_note: note || "feedback on the reasons", created_at: now });
  const e: Explanation = { ...old, explanation_id: newId, version, versions, reasons, change_note: note || "feedback on the reasons", created_at: now, cached: false };
  STORE.set(newId, e);
  BY_KEY.set(`${old.scope.from}|${old.scope.to}|${old.scope.compare}|${old.scope.kind}`, newId);
  for (const v of versions) {
    const x = STORE.get(v.id);
    if (x) x.versions = versions;
  }
  return e;
}

export { isoWeek };
