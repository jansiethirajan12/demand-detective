/** The Campaign Strategist for the demo. Same answer shapes as POST team-07-strategy. */
import type { Explanation } from "@/lib/agent";
import type { CustomStrategy, Mode, Strategy, StrategySet, StrategySetSummary, Target } from "@/lib/strategy";
import { AS_OF, DATA_TO, MARKETS, addDays, daysBetween, fmtN, fmtShort, fmtDay } from "@/lib/mock/data";

const LEAD_DAYS = 45;
let NEXT_ID = 501;
const SETS = new Map<number, StrategySet>();

function modeOf(e: Explanation): Mode {
  if (e.change_type === "data_issue") return "none";
  if (e.change_type === "no_change") return "monitor";
  if (/rise|too_low/.test(e.change_type)) return "capitalise";
  return "recover";
}

const MODE_TEXT: Record<Mode, string> = {
  recover: "Stays fell. The campaigns aim at the same weeks next season, or the weak weeks themselves if they are still ahead.",
  capitalise: "Stays are up. Protect prices, move extra demand into weaker weeks and turn guests into rebookings.",
  monitor: "Stays are in line with the forecast and last year. No campaign is needed.",
  none: "The numbers for this period are incomplete, so no campaign is suggested.",
};

function targetOf(e: Explanation): Target {
  const ahead = e.scope.from > "2026-10-31";
  const shift = ahead ? 0 : 364;
  const from = addDays(e.scope.from, shift);
  const to = addDays(e.scope.to, shift);
  const launch_by = addDays(from, -LEAD_DAYS);
  return {
    from,
    to,
    label: from === to ? fmtDay(from) : `${fmtShort(from)} – ${fmtDay(to)}`,
    launch_by,
    late: launch_by < AS_OF,
    ideal_launch: addDays(from, -LEAD_DAYS - 21),
    lead_days: LEAD_DAYS,
    alignment: ahead ? "the weak period itself, which is still ahead" : "the same weekdays next season (date + 364 days)",
    kind: ahead ? "same_period" : "next_season",
    has_forecast: to <= DATA_TO,
    basis: ahead ? "py_forecast" : "py",
  };
}

function markets(e: Explanation): string[] {
  const cal = e.drivers?.groups.find((g) => g.group === "calendar");
  const list = (cal?.sub ?? []).filter((s) => s.key in MARKETS).map((s) => s.key);
  for (const m of ["DE", "NL", "UK"]) if (!list.includes(m)) list.push(m);
  return list.slice(0, 3);
}

function build(e: Explanation, t: Target, mode: Mode): Strategy[] {
  const [m1, m2, m3] = markets(e);
  const name = (m: string) => MARKETS[m]?.name ?? m;
  const slack = daysBetween(AS_OF, t.launch_by);
  const timing = { from: t.from, to: t.to, label: t.label, launch_by: t.launch_by, late: t.late, ideal_launch: t.ideal_launch, lead_days: t.lead_days };
  const scores = (impact: number, feas: number, conf: number) => ({
    impact, lead_time: t.late ? 30 : 85, feasibility: feas, confidence: conf, slack_days: slack, basis: "impact x lead time x feasibility x confidence",
  });
  const prio = (s: ReturnType<typeof scores>) => Math.round((s.impact * 0.4 + s.lead_time * 0.2 + s.feasibility * 0.25 + s.confidence * 0.15));
  if (mode === "recover") {
    const list: Strategy[] = [
      {
        type: "holiday_market", title: `School-holiday campaign for ${name(m1)}`, goal: "recover", addresses: [1], markets: [m1],
        audience: `Families in ${name(m1)} whose school holidays fall in ${t.label}`,
        timing, channels: ["Paid social", "Newsletter to past guests", "Tour operator partners"],
        hook: "Your holiday week, with snow you can count on",
        message_idea: "Show the dates of their school holidays next to snow-sure slopes and a family package with ski school and kids' pass.",
        kpi: `Bookings from ${name(m1)} for ${t.label} vs the same week last year`, effort: "medium", confidence: "medium",
        evidence_refs: ["f5.easter", `f4.hol_${m1}`], why: "The holiday calendar explains most of the change; this market's holidays decide whether the week fills.",
        scores: scores(82, 70, 60),
      },
      {
        type: "short_break", title: "Spring-skiing short breaks", goal: "shift", addresses: [1, 2], markets: ["AT", "CH", "DE"],
        audience: "Couples and groups of friends within a four-hour drive, who decide late",
        timing: { ...timing, launch_by: addDays(t.from, -21), late: addDays(t.from, -21) < AS_OF },
        channels: ["Search ads", "Instagram", "Regional radio"],
        hook: "Sun, snow and long lunches: three nights, two ski days",
        message_idea: "Package three nights with a two-day pass at the price of one weekend, bookable up to a week ahead.",
        kpi: "Short-break bookings made 0–30 days ahead", effort: "low", confidence: "medium",
        evidence_refs: ["f12.season"], why: "Late-season weeks fill from nearby markets that book late, so a short lead time still works.",
        scores: scores(64, 85, 65),
      },
      {
        type: "rebooking", title: "Rebook last year's guests early", goal: "retain", addresses: [1], markets: [m2, m3].filter(Boolean),
        audience: "Guests who stayed in these weeks before and have not booked again",
        timing: { ...timing, launch_by: addDays(t.from, -90), late: addDays(t.from, -90) < AS_OF },
        channels: ["Email via the hotels", "Guest card app"],
        hook: "Your week is waiting: book by the early date and keep last year's price",
        message_idea: "Personal note from the host, last year's room and price held until the early-bird date.",
        kpi: "Share of last year's guests rebooked by the launch date", effort: "low", confidence: "high",
        evidence_refs: ["f1.gap_py"], why: "Returning guests are the cheapest bookings to win, and the hotels already have them.",
        scores: scores(55, 90, 80),
      },
    ];
    return list.map((s) => ({ ...s, priority: prio(s.scores!) })).sort((a, b) => b.priority! - a.priority!).map((s, i) => ({ ...s, rank: i + 1 }));
  }
  if (mode === "capitalise") {
    const list: Strategy[] = [
      {
        type: "protect_price", title: "Hold prices in the strong week", goal: "protect", addresses: [1], markets: [m1],
        audience: "All guests booking this week", timing, channels: ["Rate guidance to hotels"],
        hook: "No discounts needed", message_idea: "Advise hosts to keep rates and drop last-minute discounts for this week.",
        kpi: "Average rate vs last year", effort: "low", confidence: "medium", evidence_refs: ["f1.gap_py"],
        why: "Demand is above last year, so discounts would give away revenue.", scores: scores(70, 90, 65),
      },
      {
        type: "shift", title: "Move overflow into the weeks around it", goal: "shift", addresses: [1], markets: [m1, m2],
        audience: "Guests who cannot find a bed in the strong week", timing, channels: ["Booking engine prompts", "Tourist office"],
        hook: "One week earlier, more space on the slopes", message_idea: "Show free dates in the neighbouring weeks when the strong week is full.",
        kpi: "Bookings in the neighbouring weeks", effort: "medium", confidence: "medium", evidence_refs: ["f9.free_beds"],
        why: "The weeks around a strong week usually have free beds.", scores: scores(60, 70, 60),
      },
      {
        type: "rebooking", title: "Turn this year's guests into rebookers", goal: "retain", addresses: [1], markets: [m1, m2],
        audience: "Guests staying in this week", timing, channels: ["Email via the hotels", "Guest card app"],
        hook: "Same week next year, same price", message_idea: "Offer to hold the room for next year at check-out.",
        kpi: "Rebookings at check-out", effort: "low", confidence: "high", evidence_refs: ["f1.gap_py"],
        why: "Happy guests in a busy week are the easiest rebookings.", scores: scores(55, 90, 80),
      },
    ];
    return list.map((s) => ({ ...s, priority: prio(s.scores!) })).sort((a, b) => b.priority! - a.priority!).map((s, i) => ({ ...s, rank: i + 1 }));
  }
  return [];
}

export function strategize(e: Explanation, force = false): StrategySet {
  if (!force) {
    const existing = [...SETS.values()].filter((s) => s.explanation_id === e.explanation_id).sort((a, b) => b.set_id - a.set_id)[0];
    if (existing) return { ...existing, cached: Date.now() - Date.parse(existing.created_at) > 10_000 };
  }
  const mode = modeOf(e);
  const target = targetOf(e);
  const gap = e.totals.gap_py ?? e.totals.fc_vs_py;
  const id = NEXT_ID++;
  const now = new Date().toISOString();
  const set: StrategySet = {
    set_id: id,
    root_id: id,
    version: 1,
    versions: [{ id, version: 1, change_note: null, created_at: now }],
    explanation_id: e.explanation_id,
    explanation: {
      id: e.explanation_id,
      scope: e.scope,
      change_type: e.change_type,
      headline: e.headline,
      reasons: e.reasons.map((r) => ({ rank: r.rank, title: r.title, kind: r.kind, confidence: r.confidence })),
    },
    mode,
    mode_text: MODE_TEXT[mode],
    target,
    room: mode === "recover" || mode === "capitalise" ? { value: Math.abs(gap), label: mode === "recover" ? "stays to win back" : "extra stays to protect" } : null,
    headline:
      mode === "recover" ? `Win back about ${fmtN(gap)} stays in ${target.label}`
        : mode === "capitalise" ? `Make the most of about ${fmtN(gap)} extra stays in ${target.label}`
          : MODE_TEXT[mode],
    caveat: "The demo data has no split of stays by market: market choices rest on holiday calendars and assumed market shares, so confidence is at most medium.",
    strategies: build(e, target, mode),
    custom: null,
    facts: [
      ...e.facts.filter((f) => /^f1\.(gap_py|fc_vs_py)|^f5|^f4/.test(f.id)),
      { id: "t.launch_by", label: "Launch campaigns by", now: target.launch_by, ref: null, source: "computed", note: `half of all bookings come at least ${LEAD_DAYS} days ahead` },
    ],
    change_note: null,
    model: null,
    ai: false,
    error: null,
    status: "open",
    accepted_idx: null,
    decided_at: null,
    created_at: now,
    feedback_summary: { up: 0, down: 0 },
  };
  SETS.set(id, set);
  return set;
}

export function getSetById(id: number) {
  return SETS.get(id) ?? null;
}
export function getSetForExplanation(explanationId: number) {
  return [...SETS.values()].filter((s) => s.explanation_id === explanationId).sort((a, b) => b.set_id - a.set_id)[0] ?? null;
}

export function regenerate(setId: number, feedback: { strategy_idx: number | null; vote: number | null; ignore: boolean }[], note: string, e: Explanation): StrategySet {
  const old = SETS.get(setId)!;
  const drop = new Set(feedback.filter((f) => f.ignore || f.vote === -1).map((f) => f.strategy_idx));
  let strategies = old.strategies.filter((_, i) => !drop.has(i));
  if (strategies.length < 3 && old.mode === "recover") {
    strategies.push({
      type: "event_package", title: "Package the valley's spring event", goal: "recover", addresses: [1], markets: ["DE", "NL"],
      audience: "Event fans and groups who travel for a weekend", timing: old.strategies[0]?.timing ?? { ...old.target },
      channels: ["Event partners", "Paid social"], hook: "Ski by day, festival by night",
      message_idea: "Bundle the event ticket with two nights and a ski pass.", kpi: "Package bookings", effort: "medium",
      confidence: "low", evidence_refs: ["f6.events"], why: note ? `Added after your note: "${note.slice(0, 120)}".` : "Added to replace a strategy you rejected.",
      priority: 58,
    });
  }
  strategies = strategies.slice(0, 3).map((s, i) => ({ ...s, rank: i + 1 }));
  const id = NEXT_ID++;
  const now = new Date().toISOString();
  const versions = [...old.versions, { id, version: old.versions.length + 1, change_note: note || "feedback on the strategies", created_at: now }];
  const set: StrategySet = { ...old, set_id: id, version: versions.length, versions, strategies, change_note: note || "feedback on the strategies", created_at: now, cached: false, explanation_id: e.explanation_id };
  SETS.set(id, set);
  for (const v of versions) {
    const x = SETS.get(v.id);
    if (x) x.versions = versions;
  }
  return set;
}

export function custom(setId: number, text: string): StrategySet {
  const set = SETS.get(setId)!;
  const lower = text.toLowerCase();
  const warnings: string[] = [];
  if (/discount|rabatt|cheap|% off|sale/.test(lower)) warnings.push("Discounts reach guests who would have booked anyway; try a package or added value first.");
  if (set.target.late) warnings.push(`The launch date (${fmtDay(set.target.launch_by)}) has passed: most guests for this period have booked already.`);
  if (!/(germany|german|netherlands|dutch|uk|british|swiss|switzerland|austria|belgium|sweden|famil|couple|group)/.test(lower)) warnings.push("No market or audience named: say who the campaign is for.");
  const ms = Object.entries(MARKETS).filter(([, m]) => lower.includes(m.name.toLowerCase())).map(([k]) => k);
  const c: CustomStrategy = {
    from_user: true,
    original: text,
    verdict: warnings.length === 0 ? "fits" : warnings.length === 1 ? "risky" : "conflicts",
    warnings,
    title: text.split(/[.!?\n]/)[0].slice(0, 70),
    goal: set.mode === "capitalise" ? "protect" : "recover",
    markets: ms,
    audience: ms.length ? `Guests from ${ms.map((m) => MARKETS[m].name).join(", ")}` : "Not named",
    timing: { from: set.target.from, to: set.target.to, label: set.target.label, launch_by: set.target.launch_by, late: set.target.late, ideal_launch: set.target.ideal_launch, lead_days: set.target.lead_days },
    channels: [],
    why: warnings.length ? "Checked against the timing, the markets and the data for this period." : "It targets the right period and names who it is for.",
    confidence: warnings.length ? "low" : "medium",
    evidence_refs: ["t.launch_by"],
  };
  set.custom = c;
  return { ...set };
}

export function decide(setId: number, choice: number | "dismiss" | "reopen") {
  const set = SETS.get(setId)!;
  if (choice === "dismiss") {
    set.status = "dismissed";
    set.accepted_idx = null;
  } else if (choice === "reopen") {
    set.status = "open";
    set.accepted_idx = null;
  } else {
    set.status = "accepted";
    set.accepted_idx = choice;
  }
  set.decided_at = choice === "reopen" ? null : new Date().toISOString();
  return { ok: true, status: set.status, accepted_idx: set.accepted_idx, decided_at: set.decided_at ?? null };
}

export function listSets(): { sets: StrategySetSummary[]; generated_at: string } {
  const latest = new Map<number, StrategySet>();
  for (const s of SETS.values()) {
    const cur = latest.get(s.root_id);
    if (!cur || s.set_id > cur.set_id) latest.set(s.root_id, s);
  }
  const sets = [...latest.values()]
    .sort((a, b) => b.set_id - a.set_id)
    .map((s) => ({
      set_id: s.set_id, version: s.version, mode: s.mode, status: s.status, accepted_idx: s.accepted_idx, target: s.target,
      explanation_id: s.explanation_id, scope: s.explanation.scope, change_type: s.explanation.change_type, headline: s.headline,
      count: s.strategies.length, titles: s.strategies.map((x) => x.title), custom_title: s.custom?.title ?? null,
      created_at: s.created_at, decided_at: s.decided_at ?? null,
    }));
  return { sets, generated_at: new Date().toISOString() };
}
