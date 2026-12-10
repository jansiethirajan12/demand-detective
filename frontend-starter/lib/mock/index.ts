/**
 * Demo backend: answers the app's n8n webhook calls in the browser with synthetic data,
 * so the public demo works without n8n, Supabase or an AI model. Used when no n8n address is configured
 * (see DEMO_MODE in lib/n8n.ts). State (alert status, decisions, rules) lives in memory for the visit.
 */
import type { Alert, AlertRule, RulePeriod, RuleType, RulesState } from "@/lib/agent";
import { ACTUALS_END, AS_OF, WINTERS, addDays, demoDays, fmtN, weekStart } from "@/lib/mock/data";
import { explainDemo, getStored, regenerateDemo, type Query } from "@/lib/mock/explain";
import { overview, weeksOf } from "@/lib/mock/overview";
import * as strat from "@/lib/mock/strategy";

type Body = Record<string, unknown>;

// ---------- alert rules ----------

const RULES: AlertRule[] = [];
let NEXT_RULE = 1;
const LEAD_DAYS = 45;

function evaluate(type: RuleType, threshold: number): AlertRule["last_result"] {
  const periods: RulePeriod[] = [];
  if (type === "forecast_below_py") {
    const w = WINTERS[2];
    for (const wk of weeksOf(demoDays().filter((d) => d.date >= w.from))) {
      if (wk.days < 7 || wk.red_days > 0) continue; // a missing forecast is a data alert, not a weak week
      const v = wk.fc_vs_py_pct ?? 0;
      periods.push({ date: wk.week_start, label: wk.week, value: v, fire: v <= -threshold, act_by: addDays(wk.week_start, -LEAD_DAYS) });
    }
  } else if (type === "slow_bookings") {
    const ov = overview();
    const lw = ov.lead_time.weeks ?? [];
    const last = lw.slice(-5);
    const avg = last.slice(0, 4).reduce((a, x) => a + x.total, 0) / 4;
    const latest = last[4];
    const v = Math.round(((latest.total - avg) / avg) * 1000) / 10;
    periods.push({ date: latest.week_start, label: `Bookings made in the week of ${latest.week_start}`, value: v, fire: v <= -threshold });
  } else {
    const next = demoDays().filter((d) => d.date > AS_OF && d.date <= addDays(AS_OF, 56));
    const missing = next.filter((d) => d.forecast === 0 && d.previous_year > 0);
    periods.push({ date: AS_OF, label: "Next 56 days", value: missing.length, fire: missing.length >= threshold });
  }
  return { hits: periods.filter((p) => p.fire).length, as_of: AS_OF, periods };
}

function addRule(type: RuleType, threshold: number, label: string | null) {
  const rule: AlertRule = {
    id: NEXT_RULE++, type, threshold, label, enabled: true, created_at: "2026-11-07T09:00:00.000Z",
    last_checked_at: new Date().toISOString(), last_result: evaluate(type, threshold), alerts_open: 0,
  };
  RULES.push(rule);
  return rule;
}

// ---------- alerts ----------

const ALERTS: Alert[] = [];
let NEXT_ALERT = 1;

function ruleAlerts(rule: AlertRule): number {
  if (!rule.enabled || !rule.last_result) return 0;
  let added = 0;
  for (const p of rule.last_result.periods.filter((x) => x.fire)) {
    if (ALERTS.some((a) => a.rule_id === rule.id && a.date === p.date)) continue;
    const base = { id: NEXT_ALERT++, explanation_id: null, date: p.date, rule_id: rule.id, alert_type: rule.type, status: "unread" as const, created_at: new Date().toISOString() };
    if (rule.type === "forecast_below_py") {
      const days = demoDays().filter((d) => d.date >= p.date && d.date <= addDays(p.date, 6));
      const actOrFc = days.reduce((a, d) => a + d.forecast, 0);
      ALERTS.push({
        ...base, scope_label: p.label, change_type: "forecast_drop", delta_pct: p.value, severity: p.value <= -15 ? "high" : "medium",
        headline: `${p.label}: forecast ${Math.abs(p.value).toFixed(1)} % below last year`,
        detail: {
          metric: "forecast vs last year", from: p.date, to: addDays(p.date, 6), threshold: rule.threshold,
          forecast: actOrFc, reference: days.reduce((a, d) => a + d.previous_year, 0),
          act_by: p.act_by ?? null, days_left: Math.max(0, Math.round((Date.parse(p.act_by + "T00:00:00Z") - Date.parse(AS_OF + "T00:00:00Z")) / 86_400_000)),
          lead_days: LEAD_DAYS, reachable_pct: 55, markets: ["DE", "NL"],
        },
      });
    } else if (rule.type === "slow_bookings") {
      ALERTS.push({
        ...base, scope_label: p.label, change_type: "real_drop", delta_pct: p.value, severity: "medium",
        headline: `New bookings ${Math.abs(p.value).toFixed(1)} % below the 4-week average`,
        detail: { metric: "bookings vs 4-week average", from: p.date, to: addDays(p.date, 6), threshold: rule.threshold },
      });
    } else {
      ALERTS.push({
        ...base, scope_label: p.label, change_type: "data_issue", delta_pct: null, severity: "warning",
        headline: `${p.value} day(s) in the next 8 weeks have no forecast`,
        detail: { metric: "days without forecast", from: AS_OF, to: addDays(AS_OF, 56), threshold: rule.threshold },
      });
    }
    added++;
  }
  return added;
}

function reportAlert(q: Query, status: Alert["status"]) {
  const e = explainDemo(q);
  const a: Alert = {
    id: NEXT_ALERT++, explanation_id: e.explanation_id, date: e.scope.from, scope_label: e.scope.label, change_type: e.change_type,
    delta_pct: e.totals.gap_py_pct ?? null, severity: (e.severity ?? "info") as Alert["severity"], headline: e.headline, status,
    created_at: `${addDays(e.scope.to, 1)}T07:00:00.000Z`, rule_id: null, alert_type: null, detail: null,
  };
  e.alert_id = a.id;
  ALERTS.push(a);
  return e;
}

let SEEDED = false;
function seed() {
  if (SEEDED) return;
  SEEDED = true;
  // two explained weeks from last winter, one of them with a campaign plan already accepted
  const w16 = reportAlert({ scope: "week", week: "2026-W16", compare: "py" }, "read");
  const accepted = strat.strategize(w16);
  strat.decide(accepted.set_id, 0);
  reportAlert({ scope: "week", week: "2026-W03", compare: "fc" }, "unread");
  reportAlert({ scope: "week", week: "2025-W46", compare: "fc" }, "unread");
  addRule("forecast_below_py", 8, "Weak weeks this winter");
  addRule("slow_bookings", 20, null);
  addRule("data_gap", 3, null);
  for (const r of RULES) r.alerts_open = ruleAlerts(r);
}

function rulesState(newAlerts = 0): RulesState {
  for (const r of RULES) r.alerts_open = ALERTS.filter((a) => a.rule_id === r.id && a.status !== "dismissed").length;
  return {
    ok: true, rules: RULES, new_alerts: newAlerts, unread: ALERTS.filter((a) => a.status === "unread").length,
    as_of_date: AS_OF, lead_days: LEAD_DAYS, checked_at: new Date().toISOString(),
  };
}

function checkAll() {
  let added = 0;
  for (const r of RULES) {
    r.last_result = evaluate(r.type, r.threshold);
    r.last_checked_at = new Date().toISOString();
    added += ruleAlerts(r);
  }
  return rulesState(added);
}

// ---------- router ----------

const err = (message: string) => ({ error: "not_found", message });

function agent(b: Body): unknown {
  switch (b.action) {
    case "explain":
      return explainDemo(b as Query, { force: b.force === true });
    case "get":
      return getStored(Number(b.explanation_id)) ?? err("Explanation not found");
    case "regenerate":
      return regenerateDemo(Number(b.explanation_id), (b.feedback as never[]) ?? [], String(b.note ?? ""));
    case "feedback": {
      const e = getStored(Number(b.explanation_id));
      const fb = (b.feedback as { vote: number | null; text: string }[]) ?? [];
      if (e?.feedback_summary) {
        e.feedback_summary.up += fb.filter((f) => f.vote === 1).length;
        e.feedback_summary.down += fb.filter((f) => f.vote === -1).length;
        e.feedback_summary.notes += fb.filter((f) => f.text).length;
      }
      return { ok: true, saved: fb.length };
    }
    case "alerts": {
      const s = String(b.status ?? "open");
      const list = ALERTS.filter((a) => (s === "open" ? a.status !== "dismissed" : a.status === s)).sort((a, b) => b.id - a.id);
      return { alerts: list, unread: ALERTS.filter((a) => a.status === "unread").length, as_of_date: AS_OF, generated_at: new Date().toISOString() };
    }
    case "alert_status": {
      const a = ALERTS.find((x) => x.id === Number(b.id));
      if (a) a.status = b.status as Alert["status"];
      return { ok: true, unread: ALERTS.filter((x) => x.status === "unread").length };
    }
    case "report":
      // "check now": explain the last reported day
      return explainDemo({ scope: "day", date: String(b.date ?? ACTUALS_END), compare: "fc" });
    case "rules":
      return rulesState();
    case "check":
      return checkAll();
    case "rule_save": {
      if (b.rule_id) {
        const r = RULES.find((x) => x.id === Number(b.rule_id));
        if (r) {
          if (b.threshold !== undefined) r.threshold = Number(b.threshold);
          if (b.label !== undefined) r.label = (b.label as string) || null;
          if (b.enabled !== undefined) r.enabled = Boolean(b.enabled);
        }
      } else {
        addRule((b.type as RuleType) ?? "forecast_below_py", Number(b.threshold ?? 8), (b.label as string) || null);
      }
      return checkAll();
    }
    case "rule_delete": {
      const i = RULES.findIndex((x) => x.id === Number(b.rule_id));
      if (i >= 0) RULES.splice(i, 1);
      return rulesState();
    }
    default:
      return { error: "bad_request", message: `Unknown action ${String(b.action)}` };
  }
}

function strategy(b: Body): unknown {
  const explanation = (id: number) => getStored(id);
  switch (b.action) {
    case "strategize": {
      const e = explanation(Number(b.explanation_id));
      return e ? strat.strategize(e, b.force === true) : err("Explanation not found");
    }
    case "get": {
      const s = b.set_id ? strat.getSetById(Number(b.set_id)) : strat.getSetForExplanation(Number(b.explanation_id));
      return s ?? err("Strategy set not found");
    }
    case "regenerate": {
      const s = strat.getSetById(Number(b.set_id));
      const e = s && explanation(s.explanation_id);
      return s && e ? strat.regenerate(s.set_id, (b.feedback as never[]) ?? [], String(b.note ?? ""), e) : err("Strategy set not found");
    }
    case "custom":
      return strat.getSetById(Number(b.set_id)) ? strat.custom(Number(b.set_id), String(b.text ?? "")) : err("Strategy set not found");
    case "feedback":
      return { ok: true };
    case "decide":
      return strat.getSetById(Number(b.set_id)) ? strat.decide(Number(b.set_id), b.choice as number | "dismiss" | "reopen") : err("Strategy set not found");
    case "list":
      return strat.listSets();
    default:
      return { error: "bad_request", message: `Unknown action ${String(b.action)}` };
  }
}

/** Answers a webhook call like n8n would. A short pause makes the demo feel like a real round trip. */
export async function mockWebhook(path: string, data: unknown): Promise<unknown> {
  seed();
  const b = (data ?? {}) as Body;
  const slow = b.action === "explain" || b.action === "regenerate" || b.action === "strategize" || b.action === "custom";
  await new Promise((r) => setTimeout(r, slow ? 900 : 150));
  if (path.endsWith("team-07-overview")) return overview();
  if (path.endsWith("team-07-agent")) return agent(b);
  if (path.endsWith("team-07-strategy")) return strategy(b);
  if (path.endsWith("team-07-demo-actual")) return { ok: true, pending: false };
  return { error: "not_found", message: `No demo answer for webhook "${path}"` };
}

export { fmtN, weekStart };
