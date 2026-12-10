/**
 * Synthetic demo data. Nothing here is real: every number is generated in the browser from a small,
 * deterministic model, so the public demo works without the hackathon backend or the tourism board's data.
 *
 * Daily stays = (season base + school holidays in source markets + Easter) x weekday + fresh snow, plus noise.
 * Because the demo knows its own drivers, the explanations in mock/explain.ts can split every change exactly.
 */

export const DATA_FROM = "2025-11-04";
export const DATA_TO = "2027-04-04";
export const ACTUALS_END = "2026-10-31";
export const AS_OF = "2026-11-07";
export const SOURCE = "Demo data (synthetic)";

// ---------- dates ----------

const MS_DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(iso + "T00:00:00Z");
export const addDays = (iso: string, n: number) => new Date(toMs(iso) + n * MS_DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / MS_DAY);
/** 0 = Monday ... 6 = Sunday */
export const weekday = (iso: string) => (new Date(toMs(iso)).getUTCDay() + 6) % 7;
export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function isoWeek(iso: string): string {
  const d = new Date(toMs(iso));
  d.setUTCDate(d.getUTCDate() - weekday(iso) + 3);
  const year = d.getUTCFullYear();
  // d is now the Thursday of the ISO week; its week number follows from its day of the year
  const week = 1 + Math.floor((d.getTime() - Date.UTC(year, 0, 1)) / MS_DAY / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export function weekStart(week: string): string {
  const [y, w] = week.split("-W").map(Number);
  const jan4 = `${y}-01-04`;
  return addDays(jan4, -weekday(jan4) + (w - 1) * 7);
}

export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDay = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
export const fmtShort = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
export const fmtN = (n: number) => Math.round(Math.abs(n)).toLocaleString("en-US");

// ---------- deterministic noise ----------

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Deterministic number in [-1, 1] for a key. */
export function noise(key: string): number {
  let t = hash(key) + 0x6d2b79f5;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2) - 1;
}

// ---------- calendar ----------

export const MARKETS: Record<string, { name: string; share: number }> = {
  DE: { name: "Germany", share: 0.42 },
  NL: { name: "Netherlands", share: 0.12 },
  UK: { name: "United Kingdom", share: 0.09 },
  CH: { name: "Switzerland", share: 0.08 },
  AT: { name: "Austria", share: 0.07 },
  BE: { name: "Belgium", share: 0.06 },
  SE: { name: "Sweden", share: 0.04 },
};
export const MARKET_IDS = Object.keys(MARKETS);

export const EASTER: Record<number, string> = { 2024: "2024-03-31", 2025: "2025-04-20", 2026: "2026-04-05", 2027: "2027-03-28" };

type Range = { from: string; to: string; cov: number; name: string };

/** Winter break dates per market and year: [from MM-DD, to MM-DD]. */
const WINTER_BREAK: Record<string, { cov: number; name: string; dates: Record<number, [string, string]> }> = {
  DE: { cov: 0.45, name: "Winter holidays", dates: { 2025: ["03-01", "03-09"], 2026: ["02-14", "02-22"], 2027: ["02-06", "02-14"] } },
  NL: { cov: 1, name: "Spring holiday", dates: { 2025: ["02-15", "03-02"], 2026: ["02-14", "03-01"], 2027: ["02-13", "02-28"] } },
  UK: { cov: 1, name: "February half term", dates: { 2025: ["02-15", "02-23"], 2026: ["02-14", "02-22"], 2027: ["02-13", "02-21"] } },
  BE: { cov: 1, name: "Carnival holiday", dates: { 2025: ["03-01", "03-09"], 2026: ["02-14", "02-22"], 2027: ["02-06", "02-14"] } },
  CH: { cov: 0.3, name: "Sports holidays", dates: { 2025: ["02-01", "03-02"], 2026: ["01-31", "03-01"], 2027: ["01-30", "02-28"] } },
  AT: { cov: 0.35, name: "Semester holidays", dates: { 2025: ["02-01", "02-23"], 2026: ["01-31", "02-22"], 2027: ["01-30", "02-21"] } },
  SE: { cov: 0.33, name: "Sports holiday", dates: { 2025: ["02-15", "03-09"], 2026: ["02-14", "03-08"], 2027: ["02-13", "03-07"] } },
};
/** Easter holidays relative to Easter Sunday. */
const EASTER_BREAK: Record<string, [number, number, number, string]> = {
  DE: [-8, 8, 0.85, "Easter holidays"],
  NL: [-2, 1, 0.5, "Easter"],
  UK: [-9, 8, 1, "Easter holidays"],
  BE: [-8, 6, 1, "Spring holidays"],
  CH: [-3, 9, 0.5, "Spring holidays"],
  AT: [-8, 1, 1, "Easter holidays"],
  SE: [-6, 1, 0.6, "Easter holiday"],
};
const SUMMER: Record<string, [string, string, number]> = {
  DE: ["07-01", "09-10", 0.55], NL: ["07-12", "08-31", 1], UK: ["07-23", "09-02", 1], BE: ["07-01", "08-31", 1],
  CH: ["07-05", "08-16", 0.8], AT: ["07-04", "09-07", 1], SE: ["06-14", "08-18", 1],
};
const AUTUMN: Record<string, [string, string, number]> = {
  DE: ["10-13", "10-31", 0.4], NL: ["10-18", "10-26", 1], AT: ["10-27", "11-02", 1], BE: ["10-25", "11-02", 1],
  UK: ["10-25", "11-02", 1], CH: ["10-04", "10-19", 0.5],
};

const RANGES: Record<string, Range[]> = {};
for (const m of MARKET_IDS) {
  const list: Range[] = [];
  for (const y of [2023, 2024, 2025, 2026, 2027]) {
    list.push({ from: `${y}-12-22`, to: `${y + 1}-01-06`, cov: 1, name: "Christmas holidays" });
    const wb = WINTER_BREAK[m].dates[y];
    if (wb) list.push({ from: `${y}-${wb[0]}`, to: `${y}-${wb[1]}`, cov: WINTER_BREAK[m].cov, name: WINTER_BREAK[m].name });
    if (EASTER[y]) {
      const [a, b, cov, name] = EASTER_BREAK[m];
      list.push({ from: addDays(EASTER[y], a), to: addDays(EASTER[y], b), cov, name });
    }
    const s = SUMMER[m];
    list.push({ from: `${y}-${s[0]}`, to: `${y}-${s[1]}`, cov: s[2], name: "Summer holidays" });
    const au = AUTUMN[m];
    if (au) list.push({ from: `${y}-${au[0]}`, to: `${y}-${au[1]}`, cov: au[2], name: "Autumn holidays" });
  }
  RANGES[m] = list;
}

/** Share of a market's pupils on school holiday that day (0-1), and the holiday's name. */
export function holiday(market: string, iso: string): { cov: number; name: string | null } {
  let best = { cov: 0, name: null as string | null };
  for (const r of RANGES[market]) if (iso >= r.from && iso <= r.to && r.cov > best.cov) best = { cov: r.cov, name: r.name };
  return best;
}

export function easterOf(iso: string): string {
  const y = Number(iso.slice(0, 4));
  return EASTER[y] ?? EASTER[2026];
}

// ---------- seasons ----------

export const WINTERS = [
  { id: "2024/25", from: "2024-11-28", to: "2025-05-01", level: 1.0 },
  { id: "2025/26", from: "2025-11-27", to: "2026-05-03", level: 1.015 },
  { id: "2026/27", from: "2026-11-26", to: "2027-05-02", level: 1.03 },
];
const WINTER_BASE = 7600;
const SUMMER_BASE = 2600;
const OFF_BASE = 180;

export function winterOf(iso: string) {
  return WINTERS.find((w) => iso >= w.from && iso <= w.to) ?? null;
}
function summerOf(iso: string) {
  const y = iso.slice(0, 4);
  return iso >= `${y}-06-26` && iso <= `${y}-09-27` ? { from: `${y}-06-26`, to: `${y}-09-27` } : null;
}

// ---------- weather ----------

export function weather(iso: string) {
  const doy = daysBetween(`${iso.slice(0, 4)}-01-01`, iso);
  const seasonal = Math.cos(((doy - 200) / 365) * 2 * Math.PI); // 1 in mid July, -1 in mid January
  const tMax = Math.round((6 + 12 * seasonal + 3 * noise("tx" + iso)) * 10) / 10;
  const tMin = Math.round((tMax - 8 + 1.5 * noise("tn" + iso)) * 10) / 10;
  const wet = noise("wet" + iso) > 0.35;
  const snow = wet && tMax < 3 ? Math.round((4 + 14 * Math.abs(noise("sn" + iso))) * 10) / 10 : 0;
  const precip = wet ? Math.round((2 + 10 * Math.abs(noise("pr" + iso))) * 10) / 10 : 0;
  return { tMax, tMin, wet, snow, precip };
}

// ---------- the model ----------

export interface Parts {
  base: number; // season level x shape, before weekday
  level: number; // season level factor
  shape: number; // 0-1, distance from season start/end
  markets: Record<string, number>; // holiday uplift per market, before weekday
  easter: number; // Easter bump, before weekday
  wk: number; // weekday factor
  snow: number; // fresh snow effect, after weekday
  expected: number;
}

export function parts(iso: string): Parts {
  const w = winterOf(iso);
  const s = summerOf(iso);
  let shape = 0;
  let base = OFF_BASE;
  let level = 1;
  let uplift = 1200;
  if (w) {
    const k = daysBetween(w.from, iso);
    const left = daysBetween(iso, w.to);
    const spring = Math.max(0, daysBetween(`${w.to.slice(0, 4)}-03-15`, iso) / 45);
    shape = Math.min(1, (k + 1) / 14) * Math.min(1, (left + 1) / 21) * (1 - 0.35 * Math.min(1, spring));
    level = w.level;
    base = WINTER_BASE * level * shape;
    uplift = 9500 * Math.max(0.15, shape);
  } else if (s) {
    shape = Math.min(1, (daysBetween(s.from, iso) + 1) / 10) * Math.min(1, (daysBetween(iso, s.to) + 1) / 14);
    base = SUMMER_BASE * shape;
    uplift = 3800 * shape;
  }
  const markets: Record<string, number> = {};
  for (const m of MARKET_IDS) markets[m] = MARKETS[m].share * holiday(m, iso).cov * uplift;
  const e = easterOf(iso);
  const de = daysBetween(e, iso);
  const easter = w && de >= -2 && de <= 1 ? 900 : 0;
  const wk = [0.97, 0.97, 0.98, 1.0, 1.02, 1.05, 0.96][weekday(iso)];
  let fresh = 0;
  if (w) for (let i = 1; i <= 3; i++) fresh += weather(addDays(iso, -i)).snow;
  const snow = w ? Math.min(fresh, 40) * 12 : 0;
  const sumMarkets = Object.values(markets).reduce((a, b) => a + b, 0);
  const expected = (base + sumMarkets + easter) * wk + snow;
  return { base, level, shape, markets, easter, wk, snow, expected };
}

/** Stays that actually happened (synthetic). */
function rawActual(iso: string): number {
  const p = parts(iso);
  let v = p.expected * (1 + 0.045 * noise("a" + iso));
  // a weak spring weekend in 2026 that the drivers do not explain (bad weather, cancellations)
  if (iso >= "2026-04-17" && iso <= "2026-04-19") v *= 0.8;
  // a strong January 2026 week from a large group booking
  if (iso >= "2026-01-12" && iso <= "2026-01-18") v *= 1.09;
  return Math.max(0, Math.round(v));
}

/** The forecast knows the calendar but not the snow or the surprises, and carries its own error. */
function rawForecast(iso: string): number {
  const p = parts(iso);
  let v = (p.expected - p.snow) * (1 + 0.05 * noise("f" + iso));
  // the forecast is too careful for January 2027 (no group bookings on the books yet)
  if (iso >= "2027-01-07" && iso <= "2027-01-24") v *= 0.88;
  return Math.max(0, Math.round(v));
}

const CAPACITY = 22078;

export interface DemoDay {
  date: string;
  actual: number | null;
  forecast: number;
  previous_year: number;
  available_beds: number;
  quality_flag: "green" | "yellow" | "red";
  reason: string | null;
}

let DAYS_CACHE: DemoDay[] | null = null;

export function demoDays(): DemoDay[] {
  if (DAYS_CACHE) return DAYS_CACHE;
  const out: DemoDay[] = [];
  for (const date of dateRange(DATA_FROM, DATA_TO)) {
    let actual: number | null = date <= ACTUALS_END ? rawActual(date) : null;
    let forecast = rawForecast(date);
    const previous_year = rawActual(addDays(date, -364));
    // data glitches: the forecast feed delivered zeros, and the stays feed dropped 11 days in May
    if (date >= "2025-11-07" && date <= "2025-11-12") forecast = 0;
    if (date >= "2026-12-28" && date <= "2026-12-30") forecast = 0;
    if (date >= "2026-05-11" && date <= "2026-05-21") actual = 0;
    const open = winterOf(date) ? CAPACITY : summerOf(date) ? Math.round(CAPACITY * 0.55) : Math.round(CAPACITY * 0.12);
    const booked = actual ?? Math.round(forecast * Math.min(1, 0.35 + 0.65 * Math.exp(-daysBetween(AS_OF, date) / 70)));
    const available_beds = Math.max(0, open - booked);
    let quality_flag: DemoDay["quality_flag"] = "green";
    let reason: string | null = null;
    if (forecast === 0 && previous_year > 0) {
      quality_flag = "red";
      reason = "forecast = 0";
    } else if (actual === 0 && previous_year > 50) {
      quality_flag = "red";
      reason = "actual = 0 although last year had guests";
    } else if (actual !== null && forecast > 0 && Math.abs(actual - forecast) / forecast > 0.4) {
      quality_flag = "yellow";
      reason = "actual differs from forecast by more than 40 %";
    }
    out.push({ date, actual, forecast, previous_year, available_beds, quality_flag, reason });
  }
  DAYS_CACHE = out;
  return out;
}

export function dayMap(): Map<string, DemoDay> {
  return new Map(demoDays().map((d) => [d.date, d]));
}

export const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 1000) / 10 : null);

export const VILLAGES = [
  { village: "Ischgl", beds: 10186 },
  { village: "Kappl", beds: 4788 },
  { village: "Galtür", beds: 3703 },
  { village: "See", beds: 1926 },
  { village: "Mathon", beds: 1365 },
  { village: "Pians", beds: 110 },
];

/** Invented events, so the event chips have something to show. */
export const EVENTS: { date: string; name: string; village: string; top: boolean }[] = [
  { date: "2025-11-29", name: "Season opening concert", village: "Ischgl", top: true },
  { date: "2025-12-13", name: "Advent market", village: "Galtür", top: false },
  { date: "2026-01-16", name: "Ski & jazz weekend", village: "Ischgl", top: false },
  { date: "2026-01-24", name: "Night sledging race", village: "Kappl", top: false },
  { date: "2026-02-21", name: "Freeride open", village: "See", top: false },
  { date: "2026-03-14", name: "Snow & gourmet week", village: "Ischgl", top: false },
  { date: "2026-04-11", name: "Spring snow festival", village: "Ischgl", top: true },
  { date: "2026-04-18", name: "Season closing party", village: "Ischgl", top: true },
  { date: "2026-07-04", name: "Summer opening", village: "Ischgl", top: false },
  { date: "2026-07-25", name: "Mountain bike marathon", village: "Ischgl", top: true },
  { date: "2026-08-15", name: "Alpine hiking festival", village: "Galtür", top: false },
  { date: "2026-09-19", name: "Cattle drive festival", village: "Kappl", top: false },
  { date: "2026-11-28", name: "Season opening concert", village: "Ischgl", top: true },
  { date: "2027-01-15", name: "Ski & jazz weekend", village: "Ischgl", top: false },
  { date: "2027-02-20", name: "Freeride open", village: "See", top: false },
  { date: "2027-03-27", name: "Spring snow festival", village: "Ischgl", top: true },
];
