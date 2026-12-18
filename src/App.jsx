import { useState, useEffect, useMemo, useCallback, useRef, createContext, useContext } from "react";
import * as XLSX from "xlsx";
import JSZip from "jszip";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import {
  LayoutDashboard, Users, TrendingUp, CalendarDays, Plus, X, Pencil,
  Trash2, Snowflake, Search, Settings, Save,
  ArrowUp, ArrowDown, Minus, Check, UserX, RotateCcw, Ban, Download, Upload, LogOut, Zap, CheckSquare, Swords, ClipboardList
} from "lucide-react";
import { supabase } from "./supabaseClient.js";
import Login from "./Login.jsx";

const RANKS = ["R1", "R2", "R3", "R4", "R5"];
const FURNACE_LEVELS = ["", ...Array.from({ length: 30 }, (_, i) => `F${i + 1}`), ...Array.from({ length: 10 }, (_, i) => `FC${i + 1}`)];
const TROOP_TIERS = ["", ...Array.from({ length: 12 }, (_, i) => `T${i + 1}`)];
const FC_TROOP_LEVELS = ["", ...Array.from({ length: 10 }, (_, i) => `FC${i + 1}`)];
const CLASSES = [{ key: "infantry", label: "Infantry" }, { key: "marksman", label: "Marksman" }, { key: "lancer", label: "Lancer" }];
const EMPTY_CLASS = { troopTier: "", t12Skills: 0, fcTroopLevel: "" };

const EVENT_TYPES = ["Foundry Battle", "Canyon Clash", "Tyrant Battle", "SvS Battle", "Custom"];
// Matches public/templates/NFG_Canyon_Template.xlsx exactly: team key, display label,
// seat count, and the row where that team's seats start in the template (column C = Players).
const CANYON_TEAMS = [
  { key: "anchor", label: "Anchor Team", seats: 6, startRow: 4 },
  { key: "harass1", label: "Harassment 1 (Right Side)", seats: 5, startRow: 10 },
  { key: "harass2", label: "Harassment 2 (Left Side)", seats: 5, startRow: 15 },
  { key: "harass3", label: "Harassment 3 (Middle / Support)", seats: 5, startRow: 20 },
  { key: "wall", label: "Wall Team", seats: 14, startRow: 25 },
];
// Matches public/templates/Foundry_Template.xlsx exactly — identical layout on both the
// LG1 and LG2 sheets. Column B buildings use the Player-name column B; column F buildings
// use column F. Members can occupy more than one building (roles change across phases),
// so unlike Canyon there is no "already used elsewhere" exclusion here.
const FOUNDRY_BUILDINGS = [
  { key: "proto1", label: "Prototype 1", col: "B", startRow: 2, seats: 7 },
  { key: "proto2", label: "Prototype 2", col: "F", startRow: 2, seats: 7 },
  { key: "boiler", label: "Boiler", col: "B", startRow: 10, seats: 5 },
  { key: "transit", label: "Transit Station", col: "F", startRow: 10, seats: 5 },
  { key: "repair1", label: "Repair 1", col: "B", startRow: 16, seats: 3 },
  { key: "repair2", label: "Repair 2", col: "F", startRow: 16, seats: 3 },
  { key: "repair3", label: "Repair 3", col: "B", startRow: 20, seats: 3 },
  { key: "repair4", label: "Repair 4", col: "F", startRow: 20, seats: 3 },
  { key: "castle", label: "Center / Castle", col: "B", startRow: 25, seats: 5 },
  { key: "munition", label: "Munition", col: "F", startRow: 25, seats: 5 },
  { key: "mercenary", label: "Mercenary", col: "B", startRow: 31, seats: 5 },
  { key: "arsenal", label: "Gathering Team (Arsenal Supplies)", col: "F", startRow: 31, seats: 4 },
  { key: "offensive", label: "Offensive Group / Gathering Team", col: "B", startRow: 40, seats: 2 },
];
// Reads "Legion 1" / "LG2" style session labels; null when the label doesn't say.
const detectLegion = (session) => {
  const t = (session || "").toLowerCase();
  if (/(legion|lg)\s*[-:]?\s*2\b/.test(t)) return "LG2";
  if (/(legion|lg)\s*[-:]?\s*1\b/.test(t)) return "LG1";
  return null;
};
const planTypeOf = (eventType) => (eventType === "Canyon Clash" ? "canyon" : eventType === "Foundry Battle" ? "foundry" : "");
const sessionPlaceholder = (type) => (type === "Foundry Battle" || type === "Canyon Clash") ? 'e.g. "Legion 1" or "Legion 2"' : 'e.g. "Team 1" or "Team 2"';

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const todayStr = () => new Date().toISOString().slice(0, 10);
const fmtDate = (d) => {
  if (!d) return "—";
  const dt = new Date(d + "T00:00:00");
  if (isNaN(dt)) return d;
  return dt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
const daysAgo = (d) => {
  if (!d) return Infinity;
  const dt = new Date(d + "T00:00:00");
  if (isNaN(dt)) return Infinity;
  return Math.floor((Date.now() - dt.getTime()) / 86400000);
};
const fmtNum = (n) => (n === null || n === undefined || n === "" || isNaN(n)) ? "—" : Number(n).toLocaleString();
// Display-only power shorthand: 1.38B, 1.1B, 801M, 45.3M. Stored values and Excel exports stay raw numbers.
const trimZeros = (str) => str.replace(/\.?0+$/, "");
const fmtPower = (n) => {
  if (n === null || n === undefined || n === "" || isNaN(n)) return "—";
  n = Number(n);
  const wholeM = Math.round(n / 1e6);
  if (n >= 1e9 || wholeM >= 1000) return trimZeros((n / 1e9).toFixed(2)) + "B";
  if (n >= 1e8) return wholeM + "M";
  if (n >= 1e6) return trimZeros((n / 1e6).toFixed(1)) + "M";
  if (n >= 1e3) return Math.round(n / 1e3) + "K";
  return String(Math.round(n));
};
const formatTenure = (joinDate, endDate) => {
  if (!joinDate) return "Unknown";
  const start = new Date(joinDate + "T00:00:00");
  const end = endDate ? new Date(endDate + "T00:00:00") : new Date();
  if (isNaN(start)) return "Unknown";
  const days = Math.floor((end - start) / 86400000);
  if (days < 0) return "Unknown";
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo`;
  const years = Math.floor(months / 12), remM = months % 12;
  return remM > 0 ? `${years}y ${remM}mo` : `${years}y`;
};
const TenureLabel = ({ joinDate, endDate }) => {
  const val = formatTenure(joinDate, endDate);
  return val === "Unknown" ? <span style={{ color: "var(--steel-dim)", fontStyle: "italic" }}>Unknown</span> : <span>{val}</span>;
};
// ---------- Attendance reliability: ONE shared calculation for Dashboard, Player Data and exports ----------
const DURATION_LABELS = { full: "Full", left_early: "Left early", late: "Arrived late", vanished: "Offline in between" };
const ROLE_EVENT_TYPES = new Set(["Foundry Battle", "Canyon Clash"]); // events that use Joiner / Sub roles (30 / 10)
const STATE_EVENT_TYPES = new Set(["Tyrant Battle", "SvS Battle"]);   // state-wide events: heavier weights
const usesRoles = (type) => ROLE_EVENT_TYPES.has(type);
const RELIABILITY = {
  window: 5, minIncidents: 2, minRate: 0.5, trendThreshold: 0.1, trendMinSignUps: 3,
  weights: {
    joiner: { noShow: 0.5, partial: 0.25, worth: 0.5 },
    sub: { noShow: 0.25, partial: 0, worth: 0.25 },
    state: { noShow: 1, partial: 0.5, worth: 1 },
  },
};
const RELIABILITY_EPS = 1e-9;
// An event is "final" (counts in rates and reliability) once its game day (UTC) has passed,
// or on its own day once at least one attendee has been ticked. Future events are never final.
const attendedEventIds = (participation) => { const set = new Set(); participation.forEach((p) => { if (p.attended) set.add(p.eventId); }); return set; };
const isEventFinal = (ev, today, attendedSet) => ev.date < today || (ev.date === today && attendedSet.has(ev.id));
const weightGroup = (type, role) => (STATE_EVENT_TYPES.has(type) ? "state" : usesRoles(type) && role === "sub" ? "sub" : "joiner");
function computeReliability(participation, events, today) {
  const eventById = {}; events.forEach((e) => { eventById[e.id] = e; });
  const hasAttendance = attendedEventIds(participation);
  const perMember = {};
  participation.forEach((p) => {
    if (!p.signedUp) return;
    const ev = eventById[p.eventId];
    if (!ev || ev.date > today) return; // future-dated events never count
    // An event dated today (game day, UTC) counts only once someone has been ticked as attended;
    // from the next game day onward it always counts.
    if (ev.date === today && !hasAttendance.has(ev.id)) return;
    const w = RELIABILITY.weights[weightGroup(ev.type, p.role)];
    const isNoShow = !p.attended;
    const partial = p.attended && p.durationStatus && p.durationStatus !== "full" && w.partial > 0 ? p.durationStatus : null;
    if (!perMember[p.memberId]) perMember[p.memberId] = [];
    perMember[p.memberId].push({
      date: ev.date, eventId: ev.id, attended: !!p.attended, note: p.note || "", worth: w.worth,
      kind: isNoShow ? "noShow" : partial || "clean", lost: isNoShow ? w.noShow : partial ? w.partial : 0,
    });
  });
  const aggregate = (rows) => {
    const a = { signUps: rows.length, incidents: 0, lost: 0, atStake: 0, noShow: 0, left_early: 0, late: 0, vanished: 0, lastNote: "", lastDate: "" };
    rows.forEach((r) => {
      a.atStake += r.worth; a.lost += r.lost;
      if (r.kind !== "clean") {
        a.incidents += 1; a[r.kind] += 1;
        if (r.date >= a.lastDate) { a.lastDate = r.date; a.lastNote = r.note; }
      }
    });
    a.rate = a.atStake > 0 ? a.lost / a.atStake : 0;
    return a;
  };
  const out = {};
  Object.entries(perMember).forEach(([memberId, rows]) => {
    rows.sort((x, y) => x.date.localeCompare(y.date) || x.eventId.localeCompare(y.eventId));
    const all = aggregate(rows);
    const recent = aggregate(rows.slice(-RELIABILITY.window));
    const diff = recent.rate - all.rate;
    const T = RELIABILITY.trendThreshold;
    out[memberId] = {
      signUps: all.signUps, attended: rows.filter((r) => r.attended).length, all, recent,
      trend: diff >= T - RELIABILITY_EPS ? "worsening" : diff <= -T + RELIABILITY_EPS ? "improving" : "steady",
      trendVisible: all.signUps >= RELIABILITY.trendMinSignUps,
      flagged: recent.incidents >= RELIABILITY.minIncidents && recent.rate >= RELIABILITY.minRate - RELIABILITY_EPS,
    };
  });
  return out;
}
const breakdownParts = (a) => {
  const parts = [];
  if (a.noShow) parts.push(`No-show ×${a.noShow}`);
  if (a.left_early) parts.push(`Left early ×${a.left_early}`);
  if (a.late) parts.push(`Late ×${a.late}`);
  if (a.vanished) parts.push(`Offline ×${a.vanished}`);
  return parts;
};
function TrendMark({ trend, withLabel, detail }) {
  const map = { worsening: ["▲", "var(--danger)", "Worsening"], improving: ["▼", "var(--success)", "Improving"], steady: ["–", "var(--steel-dim)", "Steady"] };
  const [sym, color, label] = map[trend] || map.steady;
  return <span style={{ color, fontWeight: 700 }} title={`Unreliability trend: ${label.toLowerCase()}${detail ? " · " + detail : ""}`}>{sym}{withLabel ? ` ${label}` : ""}</span>;
}
// Lets pickers show a member's trend without threading props through every editor.
const ReliabilityContext = createContext({});

const matchesSearch = (member, query) => {
  if (!query) return true;
  const q = query.toLowerCase();
  return (
    (member.name || "").toLowerCase().includes(q) ||
    (member.gameId || "").toLowerCase().includes(q) ||
    (member.aliases || []).some(a => (a || "").toLowerCase().includes(q))
  );
};

function MemberTrend({ id }) {
  const r = useContext(ReliabilityContext)[id];
  if (!r || !r.trendVisible) return null;
  const pct = Math.round(r.recent.rate * 100);
  const title = `Recent unreliability ${pct}% (last ${RELIABILITY.window} sign-ups) vs ${Math.round(r.all.rate * 100)}% all-time${r.flagged ? " · flagged" : ""}`;
  return (
    <span title={title} style={{ fontSize: 12, marginRight: 8, display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "var(--font-mono)" }}>
      <span style={{ color: r.flagged ? "var(--danger)" : "var(--steel-dim)", fontWeight: r.flagged ? 700 : 400 }}>{pct}%</span>
      {r.trend !== "steady" && <TrendMark trend={r.trend} />}

    </span>
  );
}

// ---------- Tracker import: paste the tracker's Members page text ----------
// Row shape: "#01 name · 1.38B · 1.56% · F80 · R3 · 💎 2,223 (#7)". Only name, power, alliance rank and labyrinth score are used.
const TRACKER_BIG_CHANGE = 0.35; // flag a power change larger than this vs the stored value
const normName = (s) => (s || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
function nameSimilarity(a, b) {
  if (!a || !b) return 0;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  const sim = 1 - editDistance(a, b) / long.length;
  if (short.length >= 4 && (long.startsWith(short) || long.endsWith(short))) return Math.max(0.9, sim); // "Wingedbeast^NL" vs "Wingedbeast"
  return sim;
}
function parseTrackerText(text) {
  const src = (text || "").replace(/ /g, " ");
  const starts = [];
  const boundary = /(?:^|\s)#(\d{1,3})(?!\d)/g; // "(#7)" state ranks are preceded by "(" so they never match
  let b;
  while ((b = boundary.exec(src))) starts.push({ pos: parseInt(b[1], 10), from: b.index + b[0].length, at: b.index });
  const rows = []; let unreadable = 0;
  starts.forEach((st, i) => {
    const chunk = src.slice(st.from, i + 1 < starts.length ? starts[i + 1].at : src.length);
    const power = /(\d[\d,]*(?:\.\d+)?)\s*([KMB])\b\s*[·•|\-–—]?\s*(\d+(?:\.\d+)?)\s*%/gi;
    let last = null, m;
    while ((m = power.exec(chunk))) last = m;
    if (!last) { if (chunk.trim()) unreadable++; return; }
    const name = chunk.slice(0, last.index).replace(/[\s·•|\-–—]+$/, "").replace(/^[\s·•|\-–—]+/, "").replace(/\s*\n\s*/g, " ").trim();
    if (!name) { unreadable++; return; }
    // Discord-style emoji (":wos_mystic_9fa0c786:" or "<:name:123>") and the "(#7)" state rank are noise; their digits must not be read as the score.
    const tail = chunk.slice(last.index + last[0].length).replace(/<a?:\w+:\d+>/g, " ").replace(/:[A-Za-z0-9_]{2,}:/g, " ").replace(/\(#\d+\)/g, " ");
    const rk = tail.match(/\bR([1-5])\b/);
    const after = rk ? tail.slice(rk.index + rk[0].length) : tail;
    const sc = after.match(/(\d{1,3}(?:,\d{3})+|\d{3,6})/);
    const unit = { K: 1e3, M: 1e6, B: 1e9 }[last[2].toUpperCase()];
    rows.push({
      pos: st.pos, name,
      power: Math.round(parseFloat(last[1].replace(/,/g, "")) * unit),
      share: parseFloat(last[3]),
      rank: rk ? `R${rk[1]}` : null,
      score: sc ? parseInt(sc[1].replace(/,/g, ""), 10) : null,
    });
  });
  return { rows, unreadable };
}
// Matches parsed rows to roster members: exact (name or saved alias) -> automatic; close -> "check" (not ticked); otherwise needs a pick.
function matchTrackerRows(rows, roster) {
  const byKey = new Map();
  const add = (key, m) => { if (!key) return; const arr = byKey.get(key) || []; if (!arr.includes(m)) arr.push(m); byKey.set(key, arr); };
  roster.forEach((m) => { add(normName(m.name), m); (m.aliases || []).forEach((a) => add(normName(a), m)); });
  const claimed = new Set(), seen = new Set();
  let duplicates = 0;
  const out = [];
  rows.forEach((r) => {
    const key = normName(r.name);
    if (key && seen.has(key)) { duplicates++; return; }
    if (key) seen.add(key);
    const base = { ...r, key, status: "unmatched", choice: "", include: false };
    const list = key ? byKey.get(key) : null;
    if (list && list.length === 1 && !claimed.has(list[0].id)) { claimed.add(list[0].id); out.push({ ...base, status: "exact", choice: list[0].id, auto: list[0].id, include: true }); }
    else out.push(base);
  });
  out.forEach((r, i) => {
    if (r.status !== "unmatched" || !r.key) return;
    let best = null, second = 0;
    roster.forEach((m) => {
      if (claimed.has(m.id)) return;
      const keys = [normName(m.name), ...(m.aliases || []).map(normName)].filter(Boolean);
      if (!keys.length) return;
      const sc = Math.max(...keys.map((k) => nameSimilarity(r.key, k)));
      if (!best || sc > best.sc) { if (best) second = Math.max(second, best.sc); best = { m, sc }; } else second = Math.max(second, sc);
    });
    if (best && best.sc >= 0.82 && best.sc - second >= 0.05) { claimed.add(best.m.id); out[i] = { ...r, status: "check", choice: best.m.id, auto: best.m.id, include: false }; }
  });
  return { rows: out, duplicates };
}
// Turns the reviewed rows into the exact writes to make.
function planTrackerImport(rows, members, growth, today, { renameNames = true } = {}) {
  const memberById = {}; members.forEach((m) => { memberById[m.id] = m; });
  const growthById = {}; growth.forEach((g) => { growthById[g.memberId] = g; });
  const plan = { growth: [], memberUpdates: [], newMembers: [], conflicts: 0, rankChanges: 0, aliasAdds: 0, renames: 0 };
  const used = new Set();
  rows.forEach((r) => {
    if (!r.include || !r.choice || r.choice === "__skip") return;
    if (r.choice === "__new") { plan.newMembers.push({ name: r.name, rank: r.rank || "R1", power: r.power, score: r.score, pos: r.pos }); return; }
    const m = memberById[r.choice];
    if (!m) return;
    if (used.has(m.id)) { plan.conflicts++; return; }
    used.add(m.id);
    const g = growthById[m.id];
    const old = g && g.power !== "" && g.power != null ? Number(g.power) : null;
    plan.growth.push({
      memberId: m.id, power: r.power,
      previousPower: old != null && old !== r.power ? old : (g ? g.previousPower : ""),
      labyrinthScore: r.score != null ? r.score : (g ? g.labyrinthScore : ""),
      labyrinthPos: r.score != null ? r.pos : (g ? g.labyrinthPos ?? "" : ""),
      updatedDate: today,
    });
    const patch = {};
    if (r.rank && r.rank !== m.rank) { patch.rank = r.rank; plan.rankChanges++; }
    const nn = normName(r.name);
    if (renameNames && !r.keepName && r.name !== m.name) {
      // the tracker's name wins; the old name is kept as an alias so older lists still match
      patch.name = r.name; plan.renames++;
      const on = normName(m.name);
      if (on && on !== nn && !(m.aliases || []).some((a) => normName(a) === on)) { patch.aliases = [...(m.aliases || []), m.name]; plan.aliasAdds++; }
    } else if (nn && nn !== normName(m.name) && !(m.aliases || []).some((a) => normName(a) === nn)) { patch.aliases = [...(m.aliases || []), r.name]; plan.aliasAdds++; }
    if (Object.keys(patch).length) plan.memberUpdates.push({ id: m.id, ...patch });
  });
  return plan;
}
const growthPayload = (g) => ({ ...growthToRow(g), labyrinth_score: g.labyrinthScore === "" || g.labyrinthScore == null ? null : g.labyrinthScore, labyrinth_pos: g.labyrinthPos === "" || g.labyrinthPos == null ? null : g.labyrinthPos });
// Executes a plan against Supabase. Takes the client as a parameter so it can be tested with a stand-in.
async function runTrackerImport(sb, plan, { members, growth, today }) {
  const memberById = {}; members.forEach((m) => { memberById[m.id] = m; });
  const growthById = {}; growth.forEach((g) => { growthById[g.memberId] = g; });
  const snapshot = { growthBefore: [], memberBefore: [], newMemberIds: [] };
  const out = { newMembers: [], growthRows: [], memberPatches: {} };
  const merged = [];
  for (const nm of plan.newMembers) {
    const { data, error } = await sb.from("members").insert(memberToRow({ name: nm.name, gameId: "", rank: nm.rank, status: "active", customRole: "", joinDate: today, leftDate: "", notes: "" })).select().single();
    if (error || !data) throw new Error(`Couldn't add "${nm.name}": ${error?.message || "unknown error"}`);
    snapshot.newMemberIds.push(data.id); out.newMembers.push(rowToMember(data));
    merged.push({ memberId: data.id, furnaceLevel: "", classes: {}, power: nm.power, previousPower: "", labyrinthScore: nm.score ?? "", labyrinthPos: nm.score != null ? (nm.pos ?? "") : "", updatedDate: today });
  }
  for (const e of plan.growth) {
    const base = growthById[e.memberId] || { memberId: e.memberId, furnaceLevel: "", classes: {} };
    snapshot.growthBefore.push({ memberId: e.memberId, before: growthById[e.memberId] || null });
    merged.push({ ...base, power: e.power, previousPower: e.previousPower, labyrinthScore: e.labyrinthScore, labyrinthPos: e.labyrinthPos, updatedDate: e.updatedDate });
  }
  for (let i = 0; i < merged.length; i += 50) {
    const { data, error } = await sb.from("growth").upsert(merged.slice(i, i + 50).map(growthPayload), { onConflict: "member_id" }).select();
    if (error) throw new Error(`Couldn't save player data: ${error.message}`);
    (data || []).forEach((r) => out.growthRows.push(rowToGrowth(r)));
  }
  for (const u of plan.memberUpdates) {
    const { id, ...patch } = u;
    const m = memberById[id];
    snapshot.memberBefore.push({ id, name: m.name, rank: m.rank, aliases: m.aliases || [] });
    const { error } = await sb.from("members").update(patch).eq("id", id);
    if (error) throw new Error(`Couldn't update ${m.name}: ${error.message}`);
    out.memberPatches[id] = patch;
  }
  return { out, snapshot };
}
async function runTrackerUndo(sb, snapshot) {
  const res = { removedMemberIds: [], restoredGrowth: [], clearedGrowthFor: [], memberPatches: {} };
  for (const id of snapshot.newMemberIds) {
    const { error } = await sb.from("members").delete().eq("id", id); // cascades to their growth row
    if (error) throw new Error(`Couldn't undo: ${error.message}`);
    res.removedMemberIds.push(id);
  }
  const fresh = new Set(snapshot.newMemberIds);
  for (const { memberId, before } of snapshot.growthBefore) {
    if (fresh.has(memberId)) continue;
    if (before) {
      const { data, error } = await sb.from("growth").upsert(growthPayload(before), { onConflict: "member_id" }).select().single();
      if (error) throw new Error(`Couldn't undo: ${error.message}`);
      res.restoredGrowth.push(data ? rowToGrowth(data) : before);
    } else {
      const { error } = await sb.from("growth").delete().eq("member_id", memberId);
      if (error) throw new Error(`Couldn't undo: ${error.message}`);
      res.clearedGrowthFor.push(memberId);
    }
  }
  for (const b of snapshot.memberBefore) {
    const patch = { name: b.name, rank: b.rank, aliases: b.aliases };
    const { error } = await sb.from("members").update(patch).eq("id", b.id);
    if (error) throw new Error(`Couldn't undo: ${error.message}`);
    res.memberPatches[b.id] = patch;
  }
  return res;
}
// Labyrinth rank (#1, #2, ...) is worked out from the stored scores of current members. Everyone gets their own number:
// equal scores are ordered the way the tracker listed them (its #NN position), then by name.
function computeLabyrinthRanks(growth, members) {
  const byId = {}; members.forEach((m) => { byId[m.id] = m; });
  const rows = growth.filter((g) => byId[g.memberId] && byId[g.memberId].status !== "left" && g.labyrinthScore !== "" && g.labyrinthScore != null)
    .map((g) => ({ id: g.memberId, score: Number(g.labyrinthScore), pos: g.labyrinthPos === "" || g.labyrinthPos == null ? Infinity : Number(g.labyrinthPos), name: byId[g.memberId].name }))
    .sort((a, b) => b.score - a.score || (a.pos === b.pos ? 0 : a.pos < b.pos ? -1 : 1) || a.name.localeCompare(b.name));
  const out = {};
  rows.forEach((r, i) => { out[r.id] = { score: r.score, rank: i + 1 }; });
  return out;
}
const LabyrinthContext = createContext({});
function LabyrinthTag({ id }) {
  const l = useContext(LabyrinthContext)[id];
  if (!l) return null;
  return <span title={`Labyrinth rank #${l.rank} in the alliance (score ${fmtNum(l.score)})`} style={{ fontSize: 12, marginRight: 8, color: "var(--frost)", fontFamily: "var(--font-mono)", fontWeight: 600 }}>#{l.rank}</span>;
}

const SKILL_LABELS = ["No skill", "1st skill", "2nd skill", "3rd skill"];

// ---------------------------------------------------------------- data layer (Supabase)
const rowToMember = (r) => ({ id: r.id, name: r.name, gameId: r.game_id || "", rank: r.rank, status: r.status, customRole: r.custom_role || "", joinDate: r.join_date || "", leftDate: r.left_date || "", notes: r.notes || "", aliases: Array.isArray(r.aliases) ? r.aliases : [] });
// aliases column is text[] NOT NULL DEFAULT '{}' in live Supabase, so always write it (including [] when cleared)
const memberToRow = (m) => ({ name: m.name, game_id: m.gameId || "", rank: m.rank, status: m.status, custom_role: m.customRole || "", join_date: m.joinDate || null, left_date: m.leftDate || null, notes: m.notes || "", aliases: Array.isArray(m.aliases) ? m.aliases : [] });
const rowToGrowth = (r) => ({ memberId: r.member_id, power: r.power ?? "", previousPower: r.previous_power ?? "", furnaceLevel: r.furnace_level || "", classes: r.classes || {}, updatedDate: r.updated_date || "", labyrinthScore: r.labyrinth_score ?? "", labyrinthPos: r.labyrinth_pos ?? "" });
const growthToRow = (g) => ({ member_id: g.memberId, power: g.power === "" ? null : g.power, previous_power: g.previousPower === "" ? null : g.previousPower, furnace_level: g.furnaceLevel || "", classes: g.classes || {}, updated_date: g.updatedDate || null, ...(g.labyrinthScore !== "" && g.labyrinthScore != null ? { labyrinth_score: g.labyrinthScore } : {}), ...(g.labyrinthPos !== "" && g.labyrinthPos != null ? { labyrinth_pos: g.labyrinthPos } : {}) });
const rowToEvent = (r) => ({ id: r.id, date: r.date, type: r.type, name: r.name, session: r.session || "", mode: r.mode || "score", linkedType: r.linked_type || "", linkedId: r.linked_id || "" });
const eventToRow = (e) => ({ date: e.date, type: e.type, name: e.name, session: e.session || "", mode: e.mode || "score", linked_type: e.linkedType || null, linked_id: e.linkedId || null });
const rowToPart = (r) => ({ id: r.id, eventId: r.event_id, memberId: r.member_id, signedUp: !!r.signed_up, attended: !!r.attended, durationStatus: r.duration_status || "full", role: r.role || "joiner", score: r.score ?? "", note: r.note || "", strategy: r.strategy || "" });
const partToRow = (p) => ({ event_id: p.eventId, member_id: p.memberId, signed_up: !!p.signedUp, attended: !!p.attended, duration_status: p.durationStatus || "full", role: p.role || "joiner", score: p.score === "" || p.score === undefined ? null : p.score, note: p.note || "", strategy: p.strategy || "" });
const rowToCanyon = (r) => ({ id: r.id, name: r.name, date: r.date || "", seats: r.seats || {} });
const canyonToRow = (c) => ({ name: c.name, date: c.date || null, seats: c.seats || {} });
const rowToFoundry = (r) => ({ id: r.id, name: r.name, date: r.date || "", legion: r.legion || "LG1", seats: r.seats || {} });
const foundryToRow = (f) => ({ name: f.name, date: f.date || null, legion: f.legion || "LG1", seats: f.seats || {} });
const rowToCustom = (r) => ({ id: r.id, name: r.name, date: r.date || "", teams: r.teams || [] });
const customToRow = (c) => ({ name: c.name, date: c.date || null, teams: c.teams || [] });

async function fetchAllData() {
  const [settingsRes, membersRes, growthRes, eventsRes, partRes, canyonRes, foundryRes, customRes] = await Promise.all([
    supabase.from("settings").select("*").eq("id", 1).single(),
    supabase.from("members").select("*").order("created_at", { ascending: true }),
    supabase.from("growth").select("*"),
    supabase.from("events").select("*").order("date", { ascending: false }),
    supabase.from("participation").select("*"),
    supabase.from("canyon_assignments").select("*").order("created_at", { ascending: false }),
    supabase.from("foundry_assignments").select("*").order("created_at", { ascending: false }),
    supabase.from("custom_assignments").select("*").order("created_at", { ascending: false }),
  ]);
  const config = settingsRes.data
    ? { allianceName: settingsRes.data.alliance_name || "", leaderName: settingsRes.data.leader_name || "", inactivityDays: settingsRes.data.inactivity_days ?? 10, leaverRetentionDays: settingsRes.data.leaver_retention_days ?? 90, rankLabels: settingsRes.data.rank_labels || {} }
    : { allianceName: "", leaderName: "", inactivityDays: 10, leaverRetentionDays: 90, rankLabels: {} };
  return {
    config,
    members: (membersRes.data || []).map(rowToMember),
    growth: (growthRes.data || []).map(rowToGrowth),
    events: (eventsRes.data || []).map(rowToEvent),
    participation: (partRes.data || []).map(rowToPart),
    canyonAssignments: (canyonRes.data || []).map(rowToCanyon),
    foundryAssignments: (foundryRes.data || []).map(rowToFoundry),
    customAssignments: (customRes.data || []).map(rowToCustom),
  };
}


const STYLE = `
.wsc { --bg:#0B1420; --bg-elev:#0F1C2C; --panel:#132234; --panel-2:#18293C;
  --border:#24384C; --border-soft:#1B2C3E; --frost:#6FCBEA; --frost-dim:#3E6E85;
  --white:#E9F3F7; --steel:#8397AA; --steel-dim:#5C7086; --amber:#E8A33D;
  --danger:#E2604F; --success:#5FBF8C;
  --font-display: "Segoe UI Semibold", "SF Pro Display", -apple-system, "Helvetica Neue", Arial, sans-serif;
  --font-body: -apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-mono: "Cascadia Code", "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  background:var(--bg); color:var(--white); font-family:var(--font-body);
  min-height:100vh; overflow:hidden; border:none; border-radius:0;
  display:flex; }
.wsc * { box-sizing:border-box; }
.wsc-side { width:200px; flex-shrink:0; background:var(--bg-elev); border-right:1px solid var(--border-soft);
  padding:18px 12px; display:flex; flex-direction:column; gap:4px; }
.wsc-brand { display:flex; align-items:center; gap:8px; padding:4px 8px 18px 8px; }
.wsc-brand-mark { width:26px; height:26px; border-radius:7px; background:linear-gradient(180deg,var(--frost),var(--frost-dim));
  display:flex; align-items:center; justify-content:center; flex-shrink:0; }
.wsc-brand-text { font-family:var(--font-display); font-weight:700; font-size:14px; letter-spacing:0.06em;
  text-transform:uppercase; line-height:1.2; }
.wsc-brand-sub { font-size:11px; color:var(--steel-dim); letter-spacing:0.04em; }
.wsc-brand-mobile { display:none; align-items:center; gap:6px; font-family:var(--font-display); font-weight:700;
  font-size:12px; color:var(--frost); letter-spacing:0.04em; text-transform:uppercase; margin-bottom:2px; }
.wsc-nav-btn { display:flex; align-items:center; gap:10px; padding:9px 10px; border-radius:8px; border:none;
  background:transparent; color:var(--steel); font-size:14px; font-weight:500; cursor:pointer; text-align:left;
  font-family:var(--font-body); transition:background .12s,color .12s; }
.wsc-nav-btn:hover { background:var(--panel-2); color:var(--white); }
.wsc-nav-btn.active { background:var(--panel-2); color:var(--frost); box-shadow:inset 2px 0 0 var(--frost); }
.wsc-nav-count { margin-left:auto; font-family:var(--font-mono); font-size:11.5px; color:var(--steel-dim); }
.wsc-main { flex:1; min-width:0; display:flex; flex-direction:column; }
.wsc-topbar { padding:14px 22px; border-bottom:1px solid var(--border-soft); display:flex; align-items:center;
  justify-content:space-between; gap:12px; flex-shrink:0; }
.wsc-title { font-family:var(--font-display); font-size:17.5px; font-weight:700; letter-spacing:0.02em; }
.wsc-title-sub { font-size:12px; color:var(--steel-dim); margin-top:2px; }
.wsc-body { flex:1; overflow-y:auto; padding:20px 22px 28px; }
.wsc-card { background:var(--panel); border:1px solid var(--border-soft); border-radius:11px; padding:16px 18px; }
.wsc-grid { display:grid; gap:12px; }
.wsc-stat-label { font-size:12px; color:var(--steel-dim); text-transform:uppercase; letter-spacing:0.06em; margin-bottom:6px; }
.wsc-stat-val { font-family:var(--font-mono); font-size:26px; font-weight:600; color:var(--white); }
.wsc-btn { display:inline-flex; align-items:center; gap:6px; padding:8px 13px; border-radius:8px;
  border:1px solid var(--border); background:var(--panel-2); color:var(--white); font-size:13.5px; font-weight:600;
  cursor:pointer; font-family:var(--font-body); transition:border-color .12s,background .12s; white-space:nowrap; }
.wsc-btn:hover { border-color:var(--frost-dim); }
.wsc-btn-primary { background:var(--frost); color:#08202C; border-color:var(--frost); }
.wsc-btn-primary:hover { background:#8AD6EE; }
.wsc-btn-danger { background:transparent; color:var(--danger); border-color:#4A2A26; }
.wsc-btn-danger:hover { background:#251616; border-color:var(--danger); }
.wsc-btn-sm { padding:5px 9px; font-size:12.5px; }
.wsc-btn-icon { padding:7px; }
.wsc-input, .wsc-select, .wsc-textarea { width:100%; background:var(--bg-elev); border:1px solid var(--border);
  color:var(--white); border-radius:7px; padding:8px 10px; font-size:14px; font-family:var(--font-body); }
.wsc-input:focus, .wsc-select:focus, .wsc-textarea:focus { outline:none; border-color:var(--frost-dim); }
.wsc-label { font-size:12px; color:var(--steel); margin-bottom:5px; display:block; font-weight:600;
  text-transform:uppercase; letter-spacing:0.04em; }
.wsc-field { margin-bottom:12px; }
.wsc-table { width:100%; border-collapse:collapse; font-size:14px; }
.wsc-table th { text-align:left; font-size:11.5px; text-transform:uppercase; letter-spacing:0.05em;
  color:var(--steel-dim); font-weight:600; padding:8px 10px; border-bottom:1px solid var(--border-soft); }
.wsc-table td { padding:9px 10px; border-bottom:1px solid var(--border-soft); vertical-align:middle; }
.wsc-table tr:last-child td { border-bottom:none; }
.wsc-table tr:hover td { background:var(--panel-2); }
.wsc-badge { display:inline-flex; align-items:center; gap:5px; padding:3px 9px; border-radius:20px;
  font-size:12px; font-weight:700; font-family:var(--font-mono); }
.wsc-modal-wrap { position:fixed; inset:0; background:rgba(4,10,16,0.72); display:flex; align-items:center;
  justify-content:center; z-index:50; padding:20px; }
.wsc-modal { background:var(--panel); border:1px solid var(--border); border-radius:13px; padding:22px;
  width:100%; max-width:460px; max-height:85vh; overflow-y:auto; }
.wsc-modal.wide { width:820px; max-width:95vw; min-width:480px; height:620px; min-height:340px; max-height:90vh;
  resize:both; overflow:auto; display:flex; flex-direction:column; }
.wsc-modal-flex-scroll { flex:1 1 auto; overflow:auto; min-height:0; }
.wsc-modal h3 { font-family:var(--font-display); font-size:16px; margin:0 0 16px; letter-spacing:0.02em; }
.wsc-empty { text-align:center; padding:40px 20px; color:var(--steel-dim); }
.wsc-empty-title { color:var(--steel); font-weight:600; margin-bottom:4px; font-size:15px; }
.wsc-search { display:flex; align-items:center; gap:8px; background:var(--bg-elev); border:1px solid var(--border);
  border-radius:8px; padding:0 10px; }
.wsc-search input { border:none; background:transparent; padding:8px 0; font-size:14px; color:var(--white); flex:1; }
.wsc-search input:focus { outline:none; }
.wsc-pill { font-size:11.5px; padding:2px 8px; border-radius:20px; font-weight:700; letter-spacing:0.02em; white-space:nowrap; display:inline-block; }
.wsc-role-badge { display:inline-flex; align-items:center; padding:3px 9px; border-radius:20px; font-size:11.5px; font-weight:700;
  line-height:1; font-family:var(--font-mono); vertical-align:middle;
  letter-spacing:0.03em; text-transform:uppercase; border:1px solid; background:rgba(255,255,255,0.02); }
.wsc-checkbox { width:15px; height:15px; accent-color:var(--frost); cursor:pointer; }
.wsc-bulk-bar { display:flex; align-items:center; gap:10px; background:#6FCBEA14; border:1px solid var(--frost-dim);
  border-radius:8px; padding:8px 12px; margin-bottom:12px; font-size:13.5px; color:var(--frost); }
.wsc-class-block { border:1px solid var(--border-soft); border-radius:9px; padding:10px 12px; margin-bottom:10px; }
.wsc-class-title { font-size:13px; font-weight:700; color:var(--frost); margin-bottom:8px; }
.wsc-scroll::-webkit-scrollbar { width:8px; height:8px; }
.wsc-scroll::-webkit-scrollbar-thumb { background:var(--border); border-radius:8px; }
.wsc-grid-hero { display:grid; gap:12px; grid-template-columns: 220px 1fr; align-items:stretch; }
.wsc-grid-pair { display:grid; gap:12px; grid-template-columns: 1fr 1fr; margin-top:14px; }
.wsc-bottomnav { display:none; }
@media (max-width: 760px) {
  .wsc-side { display:none; }
  .wsc-body { padding:14px 14px 80px; }
  .wsc-topbar { padding:12px 14px; }
  .wsc-title-row { display:flex; flex-direction:column; }
  .wsc-brand-mobile { display:flex; }
  .wsc-grid-hero { grid-template-columns: 1fr; }
  .wsc-grid-pair { grid-template-columns: 1fr; margin-top:0; }
  .wsc-modal { max-width:94vw !important; padding:16px; }
  .wsc-modal.wide { max-width:94vw !important; width:94vw; height:80vh; min-width:0; resize:none; }
  .wsc-bottomnav { display:flex; position:fixed; bottom:0; left:0; right:0; background:var(--bg-elev);
    border-top:1px solid var(--border-soft); padding:6px 4px calc(6px + env(safe-area-inset-bottom, 0px));
    z-index:40; justify-content:space-around; }
  .wsc-bottomnav-btn { display:flex; flex-direction:column; align-items:center; gap:2px; background:none;
    border:none; color:var(--steel); font-size:11px; font-family:var(--font-body); padding:4px 8px; cursor:pointer;
    position:relative; flex:1; }
  .wsc-bottomnav-btn.active { color:var(--frost); }
  .wsc-bottomnav-count { position:absolute; top:-2px; right:14px; background:var(--danger); color:#fff;
    font-size:9px; font-weight:700; border-radius:20px; padding:1px 4px; font-family:var(--font-mono); }
}
.wsc-power-hero { display:flex; align-items:center; gap:18px; padding:20px 26px; border-radius:14px;
  background: linear-gradient(135deg, rgba(111,203,234,0.14), rgba(111,203,234,0.02) 60%);
  border:1px solid var(--frost-dim); margin-bottom:14px; }
.wsc-power-icon { width:50px; height:50px; border-radius:13px; flex-shrink:0;
  background:linear-gradient(160deg,var(--frost),var(--frost-dim));
  display:flex; align-items:center; justify-content:center; color:#08202C;
  box-shadow:0 0 22px rgba(111,203,234,0.35); }
.wsc-power-label { font-size:12px; color:var(--steel-dim); text-transform:uppercase; letter-spacing:0.09em; font-weight:700; }
.wsc-power-value { font-family:var(--font-mono); font-size:38px; font-weight:700; color:var(--frost);
  text-shadow:0 0 20px rgba(111,203,234,0.5); line-height:1.15; letter-spacing:0.01em; }
.wsc-power-sub { font-size:12.5px; color:var(--steel-dim); margin-top:2px; }
.wsc-toast-wrap { position:fixed; right:18px; bottom:18px; z-index:90; display:flex; flex-direction:column; gap:8px; max-width:360px; pointer-events:none; }
.wsc-toast { pointer-events:auto; background:var(--panel); border:1px solid var(--border); border-left:3px solid var(--frost);
  color:var(--white); border-radius:9px; padding:10px 14px; font-size:13px; box-shadow:0 8px 24px rgba(0,0,0,0.45);
  display:flex; align-items:center; justify-content:space-between; gap:10px; cursor:pointer; }
.wsc-toast-err { border-left-color:var(--danger); }
.wsc-toast-ok { border-left-color:var(--success); }
@media (max-width: 760px) { .wsc-toast-wrap { right:12px; left:12px; bottom:74px; max-width:none; } }
`;

function RankBadge({ rank }) {
  const colors = { R5: "#F2C94C", R4: "#6FCBEA", R3: "#8397AA", R2: "#5C7086", R1: "#3E4E5E" };
  const c = colors[rank] || "#5C7086";
  return <span className="wsc-badge" style={{ background: `${c}22`, color: c }}>{rank}</span>;
}
function RankBubble({ rank }) {
  const colors = { R5: "#F2C94C", R4: "#6FCBEA", R3: "#8397AA", R2: "#5C7086", R1: "#3E4E5E" };
  const c = colors[rank] || "#5C7086";
  const num = rank ? rank.replace("R", "") : "?";
  return (
    <span title={rank} style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center",
      width: 20, height: 20, borderRadius: "50%", background: `${c}22`, border: `1px solid ${c}66`,
      color: c, fontSize: 10.5, fontWeight: 700, fontFamily: "var(--font-mono)", flexShrink: 0,
    }}>{num}</span>
  );
}
const NEON_COLORS = ["#39FF88", "#00E5FF", "#FF3EC8", "#FFD23F", "#B14EFF", "#FF5F5F", "#4EFFE0"];
const roleColor = (label) => {
  if (!label) return "#5C7086";
  let hash = 0;
  for (let i = 0; i < label.length; i++) hash = (hash * 31 + label.charCodeAt(i)) >>> 0;
  return NEON_COLORS[hash % NEON_COLORS.length];
};
function RoleBadge({ label }) {
  const roles = splitRoles(label);
  if (roles.length === 0) return <span style={{ color: "var(--steel-dim)" }}>—</span>;
  return (
    <span style={{ display: "inline-flex", gap: 5, flexWrap: "wrap", justifyContent: "center" }}>
      {roles.map((r, i) => {
        const c = roleColor(r);
        return <span key={i} className="wsc-role-badge" style={{ color: c, borderColor: `${c}66`, background: `${c}14` }}>{r}</span>;
      })}
    </span>
  );
}
function RoleTagInput({ value, onChange }) {
  const [text, setText] = useState("");
  const roles = splitRoles(value);
  const addRole = () => {
    const t = text.trim();
    if (t && !roles.includes(t)) onChange([...roles, t].join(", "));
    setText("");
  };
  const removeRole = (r) => onChange(roles.filter((x) => x !== r).join(", "));
  return (
    <div>
      {roles.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          {roles.map((r) => {
            const c = roleColor(r);
            return (
              <span key={r} className="wsc-role-badge" style={{ color: c, borderColor: `${c}66`, background: `${c}14`, gap: 5 }}>
                {r}<X size={11} style={{ cursor: "pointer" }} onClick={() => removeRole(r)} />
              </span>
            );
          })}
        </div>
      )}
      <input className="wsc-input" value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addRole(); } }}
        onBlur={addRole}
        placeholder={roles.length ? "Add another role…" : "e.g. Rally Lead"} />
    </div>
  );
}
function Modal({ title, onClose, children, wide }) {
  return (
    <div className="wsc-modal-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`wsc-modal ${wide ? "wide" : ""}`}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3>{title}</h3>
          <button className="wsc-btn wsc-btn-icon" onClick={onClose} aria-label="Close"><X size={14} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
function EmptyState({ title, body }) {
  return <div className="wsc-empty"><div className="wsc-empty-title">{title}</div><div style={{ fontSize: 13.5 }}>{body}</div></div>;
}
function ReadinessGauge({ score }) {
  const color = score >= 70 ? "#5FBF8C" : score >= 40 ? "#E8A33D" : "#E2604F";
  const r = 60, cx = 74, cy = 74, startAngle = 135, endAngle = 405;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const arcPoint = (deg) => [cx + r * Math.cos(toRad(deg)), cy + r * Math.sin(toRad(deg))];
  const [sx, sy] = arcPoint(startAngle), [ex, ey] = arcPoint(endAngle);
  const valueAngle = startAngle + (Math.min(100, Math.max(0, score)) / 100) * (endAngle - startAngle);
  const [vx, vy] = arcPoint(valueAngle);
  return (
    <svg viewBox="0 0 148 148" width="148" height="148">
      <path d={`M ${sx} ${sy} A ${r} ${r} 0 1 1 ${ex} ${ey}`} fill="none" stroke="#1B2C3E" strokeWidth="10" strokeLinecap="round" />
      <path d={`M ${sx} ${sy} A ${r} ${r} 0 ${score / 100 > 0.5 ? 1 : 0} 1 ${vx} ${vy}`} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" />
      <text x="74" y="70" textAnchor="middle" fontFamily="SFMono-Regular, Consolas, monospace" fontSize="26" fontWeight="700" fill="#E9F3F7">{score}</text>
      <text x="74" y="90" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="10" letterSpacing="0.05em" fill="#8397AA">READINESS</text>
    </svg>
  );
}
function BottomNav({ tab, setTab, leaverCount }) {
  const items = [
    { id: "dashboard", label: "Home", icon: LayoutDashboard },
    { id: "roster", label: "Roster", icon: Users },
    { id: "growth", label: "Player Data", icon: TrendingUp },
    { id: "events", label: "Events", icon: CalendarDays },
    { id: "assignments", label: "Plans", icon: ClipboardList },
    { id: "leavers", label: "Leavers", icon: UserX, count: leaverCount },
  ];
  return (
    <div className="wsc-bottomnav">
      {items.map((it) => (
        <button key={it.id} className={`wsc-bottomnav-btn ${tab === it.id ? "active" : ""}`} onClick={() => setTab(it.id)}>
          <it.icon size={18} />
          <span>{it.label}</span>
          {!!it.count && <span className="wsc-bottomnav-count">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}
function Sidebar({ tab, setTab, allianceName, leaderName, leaverCount }) {
  const items = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "roster", label: "Roster", icon: Users },
    { id: "leavers", label: "Leavers", icon: UserX, count: leaverCount },
    { id: "growth", label: "Player Data", icon: TrendingUp },
    { id: "events", label: "Events", icon: CalendarDays },
    { id: "assignments", label: "Assignments", icon: ClipboardList },
  ];
  return (
    <div className="wsc-side">
      <div className="wsc-brand">
        <div className="wsc-brand-mark"><Snowflake size={14} color="#08202C" strokeWidth={2.5} /></div>
        <div>
          <div className="wsc-brand-text">{allianceName || "Alliance"}</div>
          <div className="wsc-brand-sub">{leaderName ? `Led by ${leaderName}` : "Command"}</div>
        </div>
      </div>
      {items.map((it) => (
        <button key={it.id} className={`wsc-nav-btn ${tab === it.id ? "active" : ""}`} onClick={() => setTab(it.id)}>
          <it.icon size={15} />{it.label}{!!it.count && <span className="wsc-nav-count">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}
function ConfigModal({ config, onClose, onSave, onExportExcel, onExportSummary, onExportBackup, onImportBackup }) {
  const [name, setName] = useState(config.allianceName || "");
  const [leader, setLeader] = useState(config.leaderName || "");
  const [retention, setRetention] = useState(config.leaverRetentionDays ?? 90);
  const [rankLabels, setRankLabels] = useState({ ...(config.rankLabels || {}) });
  const [importMsg, setImportMsg] = useState("");
  const fileRef = useRef(null);
  const setRankLabel = (rank, val) => setRankLabels((r) => ({ ...r, [rank]: val }));

  const handleImportClick = () => fileRef.current?.click();
  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!window.confirm("Importing replaces all current roster, growth, event, battle plan, and settings data in this app. Continue?")) return;
    try { await onImportBackup(file); setImportMsg("Import complete."); }
    catch (err) { setImportMsg(err?.message ? `Import failed: ${err.message}` : "Couldn't read that file — make sure it's a backup exported from this app."); }
  };

  return (
    <Modal title="Alliance settings" onClose={onClose}>
      <div className="wsc-field"><label className="wsc-label">Alliance name</label>
        <input className="wsc-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Frostbound" /></div>
      <div className="wsc-field"><label className="wsc-label">Alliance leader name</label>
        <input className="wsc-input" value={leader} onChange={(e) => setLeader(e.target.value)} placeholder="e.g. Chief Frost" /></div>
      <div className="wsc-field"><label className="wsc-label">Leaver data retention (days)</label>
        <input className="wsc-input" type="number" min="1" value={retention} onChange={(e) => setRetention(Number(e.target.value))} />
        <div style={{ fontSize: 12.5, color: "var(--steel-dim)", marginTop: 5 }}>Members marked "left" stay on the Leavers tab this long, then are wiped on next load.</div></div>
      <div className="wsc-field">
        <label className="wsc-label">Rank labels (optional)</label>
        <div style={{ fontSize: 12, color: "var(--steel-dim)", marginBottom: 8 }}>Give R1–R5 a custom display name (e.g. R5 → "Alliance Leader"). Leave blank to just show "R5".</div>
        {RANKS_DESC.map((r) => (
          <div key={r} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <RankBadge rank={r} />
            <input className="wsc-input" style={{ flex: 1 }} value={rankLabels[r] || ""} onChange={(e) => setRankLabel(r, e.target.value)} placeholder={r} />
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 18, justifyContent: "flex-end" }}>
        <button className="wsc-btn" onClick={onClose}>Cancel</button>
        <button className="wsc-btn wsc-btn-primary" onClick={() => onSave({ allianceName: name, leaderName: leader, inactivityDays: config.inactivityDays ?? 10, leaverRetentionDays: retention, rankLabels })}><Save size={13} /> Save</button>
      </div>
      <div style={{ borderTop: "1px solid var(--border-soft)", marginTop: 20, paddingTop: 16 }}>
        <label className="wsc-label">Data</label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
          <button className="wsc-btn wsc-btn-sm" onClick={onExportExcel}><Download size={12} /> Export Excel — full data (.xlsx)</button>
          <button className="wsc-btn wsc-btn-sm" onClick={onExportSummary}><Download size={12} /> Export Excel — summary (.xlsx)</button>
          <button className="wsc-btn wsc-btn-sm" onClick={onExportBackup}><Download size={12} /> Export backup (.json)</button>
          <button className="wsc-btn wsc-btn-sm" onClick={handleImportClick}><Upload size={12} /> Import backup</button>
          <input ref={fileRef} type="file" accept="application/json" style={{ display: "none" }} onChange={handleFileChange} />
        </div>
        <div style={{ fontSize: 12.5, color: "var(--steel-dim)" }}>
          Full data is every row, raw. Summary is a one-page digest — snapshot stats, who's reliable, who's not, troop spread, recent show-up rate — meant for sharing with officers who don't need the raw tables. The .json backup is a full, exact copy of everything here — use it to restore into this app later, or as a record if you ever move off Claude.
          {importMsg && <div style={{ color: "var(--frost)", marginTop: 6 }}>{importMsg}</div>}
        </div>
      </div>
    </Modal>
  );
}
function MemberModal({ member, onClose, onSave, onDelete }) {
  const [form, setForm] = useState(member || { name: "", gameId: "", rank: "R1", status: "active", customRole: "", joinDate: "", leftDate: "", notes: "", aliases: [] });
  const [aliasText, setAliasText] = useState((member?.aliases || []).join(", "));
  const isEdit = !!member;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const canSave = form.name.trim().length > 0;
  const isLeft = form.status === "left";
  const toggleLeft = (checked) => {
    if (checked && !form.leftDate) set("leftDate", todayStr());
    setForm((f) => ({ ...f, status: checked ? "left" : "active" }));
  };
  const parseAliases = (raw) => {
    const seen = new Set();
    return raw.split(",").map((s) => s.trim()).filter((s) => {
      if (!s) return false;
      const key = s.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  return (
    <Modal title={isEdit ? "Edit member" : "Add member"} onClose={onClose}>
      <div className="wsc-field"><label className="wsc-label">In-game name</label>
        <input className="wsc-input" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Chief name" /></div>
      <div className="wsc-field"><label className="wsc-label">Game ID (optional)</label>
        <input className="wsc-input" value={form.gameId} onChange={(e) => set("gameId", e.target.value)} placeholder="123456789" /></div>
      <div className="wsc-field">
        <label className="wsc-label">Search Tags / Plain-Text Name (Optional)</label>
        <input
          className="wsc-input"
          value={aliasText}
          onChange={(e) => setAliasText(e.target.value)}
          placeholder="e.g. Nemesis, Nem"
        />
        <div style={{ fontSize: 12, color: "var(--steel-dim)", marginTop: 4 }}>
          Separate multiple tags with commas. Add normal letters here if their name uses special characters, so you can still search them easily.
        </div>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <div className="wsc-field" style={{ flex: 1 }}><label className="wsc-label">Rank</label>
          <select className="wsc-select" value={form.rank} onChange={(e) => set("rank", e.target.value)}>{RANKS.map((r) => <option key={r} value={r}>{r}</option>)}</select></div>
        <div className="wsc-field" style={{ flex: 1 }}><label className="wsc-label">Custom role(s) (optional)</label>
          <RoleTagInput value={form.customRole} onChange={(v) => set("customRole", v)} /></div>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <div className="wsc-field" style={{ flex: 1 }}><label className="wsc-label">Join date</label>
          <input className="wsc-input" type="date" value={form.joinDate} onChange={(e) => set("joinDate", e.target.value)} />
          <div style={{ fontSize: 12, color: "var(--steel-dim)", marginTop: 4 }}>Blank by default — set it if you know it, otherwise tenure just shows "Unknown" instead of guessing.</div></div>
        {isLeft && (
          <div className="wsc-field" style={{ flex: 1 }}><label className="wsc-label">Left date</label>
            <input className="wsc-input" type="date" value={form.leftDate} onChange={(e) => set("leftDate", e.target.value)} /></div>
        )}
      </div>
      <div className="wsc-field" style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input type="checkbox" className="wsc-checkbox" id="left-toggle" checked={isLeft} onChange={(e) => toggleLeft(e.target.checked)} />
        <label htmlFor="left-toggle" style={{ fontSize: 13.5, color: "var(--steel)", cursor: "pointer" }}>This member has left the alliance</label>
      </div>
      <div className="wsc-field"><label className="wsc-label">Notes</label>
        <textarea className="wsc-textarea" rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Timezone, anything worth remembering" /></div>
      <div style={{ display: "flex", gap: 8, marginTop: 18, justifyContent: "space-between" }}>
        {isEdit ? <button className="wsc-btn wsc-btn-danger" onClick={() => onDelete(form.id)}><Trash2 size={13} /> Delete permanently</button> : <span />}
        <div style={{ display: "flex", gap: 8 }}>
          <button className="wsc-btn" onClick={onClose}>Cancel</button>
          <button className="wsc-btn wsc-btn-primary" disabled={!canSave} style={{ opacity: canSave ? 1 : 0.5 }}
            onClick={() => canSave && onSave({ ...form, aliases: parseAliases(aliasText), id: form.id || uid() })}><Save size={13} /> Save</button>
        </div>
      </div>
    </Modal>
  );
}
function BulkLeaveModal({ count, onClose, onConfirm }) {
  const [date, setDate] = useState(todayStr());
  return (
    <Modal title={`Mark ${count} member${count > 1 ? "s" : ""} as left`} onClose={onClose}>
      <div className="wsc-field"><label className="wsc-label">Left date (applied to all selected)</label>
        <input className="wsc-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      <div style={{ fontSize: 12.5, color: "var(--steel-dim)", marginBottom: 10 }}>They'll move to the Leavers tab and drop off active tracking.</div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button className="wsc-btn" onClick={onClose}>Cancel</button>
        <button className="wsc-btn wsc-btn-primary" onClick={() => onConfirm(date)}><Save size={13} /> Confirm</button>
      </div>
    </Modal>
  );
}
const CLASS_COLORS = { infantry: "#6FCBEA", marksman: "#E8A33D", lancer: "#B14EFF" };
function EndgameProgressChart({ members, growth }) {
  const byMember = useMemo(() => { const map = {}; growth.forEach((g) => { map[g.memberId] = g; }); return map; }, [growth]);
  const buckets = ["Below FC", ...FC_TROOP_LEVELS.filter(Boolean)];
  const chartData = useMemo(() => {
    const data = buckets.map((b) => ({ label: b, infantry: 0, marksman: 0, lancer: 0 }));
    members.forEach((m) => {
      const g = byMember[m.id];
      CLASSES.forEach((c) => {
        const cls = g?.classes?.[c.key];
        const bucketLabel = cls?.fcTroopLevel || "Below FC";
        const row = data.find((d) => d.label === bucketLabel);
        if (row) row[c.key] += 1;
      });
    });
    return data;
  }, [members, byMember]);
  return (
    <div className="wsc-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
        <div className="wsc-stat-label" style={{ margin: 0 }}>Endgame troop progress</div>
        <div style={{ display: "flex", gap: 12 }}>
          {CLASSES.map((c) => (
            <div key={c.key} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--steel)" }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: CLASS_COLORS[c.key], display: "inline-block" }} />{c.label}
            </div>
          ))}
        </div>
      </div>
      {members.length === 0 ? <EmptyState title="No members yet" body="Add members to see endgame progress here." /> : (
        <ResponsiveContainer width="100%" height={190}>
          <BarChart data={chartData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1B2C3E" />
            <XAxis dataKey="label" tick={{ fill: "#8397AA", fontSize: 10 }} axisLine={{ stroke: "#24384C" }} tickLine={false} interval={0} angle={-35} textAnchor="end" height={50} />
            <YAxis tick={{ fill: "#8397AA", fontSize: 11 }} axisLine={{ stroke: "#24384C" }} tickLine={false} allowDecimals={false} />
            <Tooltip contentStyle={{ background: "#132234", border: "1px solid #24384C", borderRadius: 8, fontSize: 12 }} labelStyle={{ color: "#E9F3F7" }} />
            <Bar dataKey="infantry" name="Infantry" fill={CLASS_COLORS.infantry} radius={[3, 3, 0, 0]} />
            <Bar dataKey="marksman" name="Marksman" fill={CLASS_COLORS.marksman} radius={[3, 3, 0, 0]} />
            <Bar dataKey="lancer" name="Lancer" fill={CLASS_COLORS.lancer} radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
function T12SkillCard({ members, growth }) {
  const byMember = useMemo(() => { const map = {}; growth.forEach((g) => { map[g.memberId] = g; }); return map; }, [growth]);
  const rows = useMemo(() => CLASSES.map((c) => {
    const counts = [0, 0, 0, 0];
    members.forEach((m) => {
      const cls = byMember[m.id]?.classes?.[c.key];
      if (cls?.troopTier === "T12") counts[cls.t12Skills || 0] += 1;
    });
    return { label: c.label, key: c.key, counts, total: counts.reduce((a, b) => a + b, 0) };
  }), [members, byMember]);
  const anyT12 = rows.some((r) => r.total > 0);
  return (
    <div className="wsc-card">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <Zap size={15} color="var(--frost)" /><div className="wsc-stat-label" style={{ margin: 0 }}>T12 skill progress</div>
      </div>
      {!anyT12 ? <EmptyState title="No T12 troops logged yet" body="Once members hit T12, their unlocked skills (0–3) show here." /> : (
        <table className="wsc-table">
          <thead><tr><th>Class</th><th>No skill</th><th>1st skill</th><th>2nd skill</th><th>3rd skill</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.key}>
              <td style={{ fontWeight: 600, color: CLASS_COLORS[r.key] }}>{r.label}</td>
              {r.counts.map((n, i) => <td key={i} style={{ fontFamily: "var(--font-mono)", color: i === 3 && n > 0 ? "var(--success)" : "var(--steel)" }}>{n}</td>)}
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}

function Dashboard({ members, growth, events, participation, config, reliability }) {
  const activeMembers = members.filter((m) => m.status !== "left");
  const leaverCount = members.length - activeMembers.length;
  const [view, setView] = useState("flagged");
  const today = todayStr();
  const unreliable = useMemo(() => activeMembers
    .map((m) => ({ member: m, r: reliability[m.id] }))
    .filter((x) => x.r && x.r.flagged)
    .sort((a, b) => b.r.recent.rate - a.r.recent.rate), [activeMembers, reliability]);
  const everyone = useMemo(() => activeMembers
    .map((m) => ({ member: m, r: reliability[m.id] }))
    .filter((x) => x.r)
    .sort((a, b) => b.r.recent.rate - a.r.recent.rate || b.r.all.rate - a.r.all.rate || a.member.name.localeCompare(b.member.name)), [activeMembers, reliability]);
  const rows = view === "flagged" ? unreliable : everyone;
  const activeCount = activeMembers.length;
  const signedByEvent = useMemo(() => { const m = {}; participation.forEach((p) => { if (p.signedUp) m[p.eventId] = (m[p.eventId] || 0) + 1; }); return m; }, [participation]);
  const finalSet = useMemo(() => attendedEventIds(participation), [participation]);
  const latestEvent = [...events].filter((e) => isEventFinal(e, today, finalSet) && signedByEvent[e.id] > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || signedByEvent[b.id] - signedByEvent[a.id])[0] || null;
  const latestEventSignups = latestEvent ? signedByEvent[latestEvent.id] : 0;
  const latestEventAttendance = latestEvent && latestEventSignups > 0 ? participation.filter((p) => p.eventId === latestEvent.id && p.attended).length / latestEventSignups : null;
  const readiness = latestEventAttendance !== null ? Math.round(latestEventAttendance * 100) : 0;
  const recentEvents = useMemo(() => [...events].filter((e) => isEventFinal(e, today, finalSet)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((ev) => {
    const rows = participation.filter((p) => p.eventId === ev.id);
    const signed = rows.filter((p) => p.signedUp).length, attended = rows.filter((p) => p.attended).length;
    const rate = signed > 0 ? Math.round((attended / signed) * 100) : 0;
    return { ev, signed, attended, rate };
  }), [events, participation]);
  const avgTurnout = useMemo(() => {
    const withSignups = events.filter((e) => isEventFinal(e, today, finalSet) && signedByEvent[e.id] > 0);
    if (withSignups.length === 0) return 0;
    const total = withSignups.reduce((sum, e) => {
      const rows = participation.filter((p) => p.eventId === e.id);
      const signed = rows.filter((p) => p.signedUp).length, attended = rows.filter((p) => p.attended).length;
      return sum + (signed > 0 ? attended / signed : 0);
    }, 0);
    return Math.round((total / withSignups.length) * 100);
  }, [events, participation]);
  const totalPower = useMemo(() => {
    const byMember = {}; growth.forEach((g) => { byMember[g.memberId] = g; });
    return activeMembers.reduce((sum, m) => {
      const p = byMember[m.id]?.power;
      return sum + (p !== "" && p !== undefined && p !== null ? Number(p) : 0);
    }, 0);
  }, [growth, activeMembers]);

  return (
    <div>
      <div className="wsc-power-hero">
        <div className="wsc-power-icon"><Swords size={24} /></div>
        <div>
          <div className="wsc-power-label">Total Alliance Power</div>
          <div className="wsc-power-value">{totalPower > 0 ? fmtPower(totalPower) : "0"}</div>
          <div className="wsc-power-sub">Across {activeMembers.length} member{activeMembers.length !== 1 ? "s" : ""}</div>
        </div>
      </div>
      <div className="wsc-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px,1fr))", marginBottom: 14 }}>
        <div className="wsc-card"><div className="wsc-stat-label">Total members</div><div className="wsc-stat-val">{activeMembers.length}</div></div>
        <div className="wsc-card"><div className="wsc-stat-label">Events logged</div><div className="wsc-stat-val">{events.length}</div></div>
        <div className="wsc-card"><div className="wsc-stat-label">Avg show-up rate</div><div className="wsc-stat-val">{events.length > 0 ? `${avgTurnout}%` : "—"}</div></div>
        <div className="wsc-card"><div className="wsc-stat-label">Leavers on file</div><div className="wsc-stat-val">{leaverCount}</div></div>
      </div>
      <div className="wsc-grid-hero">
        <div className="wsc-card" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6 }}>
          <ReadinessGauge score={isNaN(readiness) ? 0 : readiness} />
          <div style={{ fontSize: 12, color: "var(--steel-dim)", textAlign: "center" }}>{latestEvent ? "Show-up rate at the most recent event." : "Log an event to see the show-up rate here."}</div>
        </div>
        <EndgameProgressChart members={activeMembers} growth={growth} />
      </div>
      <div style={{ marginTop: 14 }}><T12SkillCard members={activeMembers} growth={growth} /></div>
      <div className="wsc-card" style={{ marginTop: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
          <LogOut size={15} color="var(--amber)" /><div className="wsc-stat-label" style={{ margin: 0 }}>Unreliable Attendance</div>
          <span style={{ fontSize: 11.5, color: "var(--steel-dim)" }}>
            {view === "flagged" ? (unreliable.length > 0 ? `${unreliable.length} flagged` : "") : `${everyone.length} of ${activeMembers.length} members have sign-ups`}
          </span>
          <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
            {[["flagged", "Flagged only"], ["all", "Everyone"]].map(([key, label]) => (
              <button key={key} type="button" className="wsc-btn wsc-btn-sm" onClick={() => setView(key)}
                style={{ background: view === key ? "var(--frost)" : "var(--panel-2)", color: view === key ? "#08202C" : "var(--white)", borderColor: view === key ? "var(--frost)" : "var(--border)" }}>{label}</button>
            ))}
          </div>
        </div>
        {rows.length === 0 ? (
          view === "flagged"
            ? <EmptyState title="No liability concerns" body="Members with 2+ incidents (no-show, late, offline in between or left early) making up half or more of their last 5 sign-ups will show here, with their most recent note. Older incidents roll off on their own as new sign-ups come in." />
            : <EmptyState title="No sign-ups yet" body="Once members sign up for events, their recent and all-time rates will show here." />
        ) : (
          <div style={{ maxHeight: 380, overflowY: "auto" }}>
            <table className="wsc-table"><thead><tr><th>Member</th><th>Breakdown</th><th title="Last 5 sign-ups">Recent</th><th title="All sign-ups">All-time</th><th title="Recent rate vs all-time rate">Trend</th><th>Last note</th></tr></thead>
              <tbody>{rows.map(({ member, r }) => {
                const parts = breakdownParts(r.recent);
                return (
                  <tr key={member.id}>
                    <td>{member.name}{view === "all" && r.flagged && <span className="wsc-pill" style={{ background: "#E2604F22", color: "var(--danger)", marginLeft: 8 }}>Flagged</span>}</td>
                    <td style={{ color: r.flagged ? "var(--danger)" : parts.length ? "var(--amber)" : "var(--steel-dim)" }}>{parts.length ? parts.join(" · ") : "—"}</td>
                    <td style={{ color: "var(--steel)", fontFamily: "var(--font-mono)" }}>{Math.round(r.recent.rate * 100)}%</td>
                    <td style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>{Math.round(r.all.rate * 100)}%</td>
                    <td style={{ whiteSpace: "nowrap" }}>{r.trendVisible ? <TrendMark trend={r.trend} withLabel /> : <span style={{ color: "var(--steel-dim)" }}>—</span>}</td>
                    <td style={{ color: "var(--steel-dim)", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.recent.lastNote}>{r.recent.lastNote || "—"}</td>
                  </tr>
                );
              })}</tbody></table>
          </div>
        )}
      </div>
      <div className="wsc-card" style={{ marginTop: 14 }}>
        <div className="wsc-stat-label" style={{ marginBottom: 10 }}>Recent event show-up rate</div>
        {recentEvents.length === 0 ? <EmptyState title="No events logged" body="Create one on the Events tab to start tracking who shows up." /> : (
          <table className="wsc-table"><thead><tr><th>Date</th><th>Event</th><th>Signed up</th><th>Attended</th><th>Show-up rate</th></tr></thead>
            <tbody>{recentEvents.map(({ ev, signed, attended, rate }) => (
              <tr key={ev.id}><td style={{ color: "var(--steel)" }}>{fmtDate(ev.date)}</td><td style={{ fontWeight: 600 }}>{ev.name}{ev.session ? ` · ${ev.session}` : ""}</td>
                <td style={{ fontFamily: "var(--font-mono)" }}>{signed}</td><td style={{ fontFamily: "var(--font-mono)", color: "var(--success)" }}>{attended}</td>
                <td style={{ fontFamily: "var(--font-mono)" }}>{rate}%</td></tr>
            ))}</tbody></table>
        )}
      </div>
    </div>
  );
}
const RANKS_DESC = [...RANKS].reverse();
const ROSTER_COLS = [
  { key: "role", label: "Role", width: 130, align: "center" },
  { key: "power", label: "Power", width: 130, align: "right" },
  { key: "joined", label: "Joined", width: 120, align: "center" },
  { key: "tenure", label: "Tenure", width: 100, align: "center" },
  { key: "last", label: "Last activity", width: 130, align: "center" },
];
function RankGroup({ rank, rankLabel, list, selectMode, selected, onToggleOne, onToggleAllInGroup, onEdit, lastActivityByMember, powerByMember }) {
  const allSelected = list.length > 0 && list.every((m) => selected.has(m.id));
  return (
    <div className="wsc-card" style={{ padding: 0, overflow: "hidden", marginBottom: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: "1px solid var(--border-soft)" }}>
        <RankBadge rank={rank} />
        {rankLabel && <span style={{ fontSize: 13, color: "var(--frost)", fontWeight: 600 }}>{rankLabel}</span>}
        <span style={{ fontSize: 13, color: "var(--steel-dim)" }}>·</span>
        <span style={{ fontSize: 13, color: "var(--steel-dim)" }}>{list.length} member{list.length !== 1 ? "s" : ""}</span>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="wsc-table" style={{ tableLayout: "fixed", width: "100%" }}>
          <thead><tr>
            {selectMode && <th style={{ width: 30 }}><input type="checkbox" className="wsc-checkbox" checked={allSelected} onChange={() => onToggleAllInGroup(list)} /></th>}
            <th style={{ width: 200 }}>Name</th>
            {ROSTER_COLS.map((c) => <th key={c.key} style={{ width: c.width, textAlign: c.align }}>{c.label}</th>)}
            <th>Notes</th>
            <th style={{ width: 36 }}></th>
          </tr></thead>
          <tbody>
            {list.map((m) => {
              const last = lastActivityByMember[m.id];
              const power = powerByMember[m.id];
              return (
                <tr key={m.id}>
                  {selectMode && <td onClick={(e) => e.stopPropagation()}><input type="checkbox" className="wsc-checkbox" checked={selected.has(m.id)} onChange={() => onToggleOne(m.id)} /></td>}
                  <td style={{ fontWeight: 600, cursor: "pointer" }} onClick={() => onEdit(m)}>{m.name}</td>
                  <td style={{ textAlign: "center" }}><RoleBadge label={m.customRole} /></td>
                  <td style={{ fontFamily: "var(--font-mono)", color: "var(--steel)", textAlign: "right" }}>{power !== undefined && power !== "" ? <span title={fmtNum(power)}>{fmtPower(power)}</span> : "—"}</td>
                  <td style={{ color: "var(--steel)", textAlign: "center" }}>{m.joinDate ? fmtDate(m.joinDate) : "Unknown"}</td>
                  <td style={{ color: "var(--steel)", fontFamily: "var(--font-mono)", textAlign: "center" }}><TenureLabel joinDate={m.joinDate} /></td>
                  <td style={{ color: "var(--steel)", textAlign: "center" }}>{last ? fmtDate(last) : "No data"}</td>
                  <td style={{ color: "var(--steel-dim)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={m.notes || ""}>{m.notes || "—"}</td>
                  <td style={{ textAlign: "right", cursor: "pointer" }} onClick={() => onEdit(m)}><Pencil size={13} color="var(--steel-dim)" /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
const splitRoles = (customRole) => (customRole || "").split(",").map((r) => r.trim()).filter(Boolean);
function RosterTab({ members, growth, lastActivityByMember, rankLabels, onEdit, onBulkLeave }) {
  const [query, setQuery] = useState("");
  const [rankFilter, setRankFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [showBulk, setShowBulk] = useState(false);
  const roster = members.filter((m) => m.status !== "left");
  const powerByMember = useMemo(() => {
    const map = {};
    growth.forEach((g) => { map[g.memberId] = g.power; });
    return map;
  }, [growth]);
  const roleOptions = useMemo(() => {
    const scoped = rankFilter === "all" ? roster : roster.filter((m) => m.rank === rankFilter);
    const set = new Set();
    scoped.forEach((m) => splitRoles(m.customRole).forEach((r) => set.add(r)));
    return [...set].sort();
  }, [roster, rankFilter]);
  useEffect(() => {
    if (roleFilter !== "all" && !roleOptions.includes(roleFilter)) setRoleFilter("all");
  }, [roleOptions, roleFilter]);
  const filtered = roster.filter((m) => {
    const matchesQuery = matchesSearch(m, query);
    const matchesRank = rankFilter === "all" || m.rank === rankFilter;
    const matchesRole = roleFilter === "all" || splitRoles(m.customRole).includes(roleFilter);
    return matchesQuery && matchesRank && matchesRole;
  });
  const groups = useMemo(() => RANKS_DESC.map((rank) => {
    const list = filtered.filter((m) => m.rank === rank).slice().sort((a, b) => {
      const pa = powerByMember[a.id], pb = powerByMember[b.id];
      const na = pa !== undefined && pa !== "" ? Number(pa) : -1;
      const nb = pb !== undefined && pb !== "" ? Number(pb) : -1;
      return nb - na;
    });
    return { rank, list };
  }).filter((g) => g.list.length > 0), [filtered, powerByMember]);
  const toggleOne = (id) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAllInGroup = (list) => setSelected((s) => {
    const n = new Set(s);
    const allIn = list.every((m) => n.has(m.id));
    list.forEach((m) => allIn ? n.delete(m.id) : n.add(m.id));
    return n;
  });
  const exitSelectMode = () => { setSelectMode(false); setSelected(new Set()); };
  return (
    <div>
      <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
        <div className="wsc-search" style={{ flex: 1, minWidth: 180 }}><Search size={14} color="var(--steel-dim)" /><input placeholder="Search name or ID" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <select className="wsc-select" style={{ width: 120 }} value={rankFilter} onChange={(e) => setRankFilter(e.target.value)}>
          <option value="all">All ranks</option>{RANKS.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select className="wsc-select" style={{ width: 160 }} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
          <option value="all">All roles</option>{roleOptions.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        {!selectMode ? (
          <button className="wsc-btn wsc-btn-sm" onClick={() => setSelectMode(true)}><CheckSquare size={13} /> Select</button>
        ) : (
          <button className="wsc-btn wsc-btn-sm" onClick={exitSelectMode}><X size={13} /> Cancel</button>
        )}
      </div>
      {selectMode && selected.size > 0 && (
        <div className="wsc-bulk-bar">
          <span>{selected.size} selected</span>
          <button className="wsc-btn wsc-btn-sm" onClick={() => setShowBulk(true)}><UserX size={12} /> Mark as left</button>
          <button className="wsc-btn wsc-btn-sm" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}
      {roster.length === 0 ? (
        <div className="wsc-card"><EmptyState title="No members yet" body='Add your first chief with "Add member" above to start the roster.' /></div>
      ) : groups.length === 0 ? (
        <div className="wsc-card"><EmptyState title="No matches" body="Try a different search or filter." /></div>
      ) : (
        groups.map((g) => (
          <RankGroup key={g.rank} rank={g.rank} rankLabel={rankLabels?.[g.rank]} list={g.list} selectMode={selectMode} selected={selected}
            onToggleOne={toggleOne} onToggleAllInGroup={toggleAllInGroup} onEdit={onEdit} lastActivityByMember={lastActivityByMember} powerByMember={powerByMember} />
        ))
      )}
      {showBulk && <BulkLeaveModal count={selected.size} onClose={() => setShowBulk(false)}
        onConfirm={(date) => { onBulkLeave([...selected], date); setSelected(new Set()); setShowBulk(false); exitSelectMode(); }} />}
    </div>
  );
}
function LeaversTab({ members, retentionDays, rankLabels, onReactivate, onPurgeNow, onEdit }) {
  const leavers = members.filter((m) => m.status === "left").sort((a, b) => (b.leftDate || "").localeCompare(a.leftDate || ""));
  return (
    <div>
      <div className="wsc-card" style={{ marginBottom: 14, fontSize: 13, color: "var(--steel)" }}>
        Members marked "Left alliance" land here. Their history stays for {retentionDays} days after leaving, then is wiped automatically the next time this app is opened.
      </div>
      <div className="wsc-card" style={{ padding: 0, overflow: "hidden" }}>
        {leavers.length === 0 ? <EmptyState title="No former members on file" body='Mark a member as "Left alliance" from the Roster tab to move them here.' /> : (
          <div style={{ overflowX: "auto" }}>
            <table className="wsc-table">
              <thead><tr><th>Name</th><th>Game ID</th><th>Rank</th><th>Role</th><th>Time in alliance</th><th>Left on</th><th>Purges in</th><th></th></tr></thead>
              <tbody>
                {leavers.map((m) => {
                  const elapsed = daysAgo(m.leftDate);
                  const remaining = Math.max(0, retentionDays - elapsed);
                  return (
                    <tr key={m.id}>
                      <td style={{ fontWeight: 600, cursor: "pointer" }} onClick={() => onEdit(m)}>{m.name}</td>
                      <td style={{ color: "var(--steel-dim)" }}>{m.gameId || "—"}</td>
                      <td><RankBadge rank={m.rank} /></td>
                      <td><RoleBadge label={m.customRole} /></td>
                      <td style={{ fontFamily: "var(--font-mono)" }}><TenureLabel joinDate={m.joinDate} endDate={m.leftDate} /></td>
                      <td style={{ color: "var(--steel)" }}>{fmtDate(m.leftDate)}</td>
                      <td style={{ color: remaining <= 7 ? "var(--amber)" : "var(--steel)", fontFamily: "var(--font-mono)" }}>{remaining} days</td>
                      <td style={{ textAlign: "right" }}>
                        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                          <button className="wsc-btn wsc-btn-sm" onClick={() => onReactivate(m)}><RotateCcw size={12} /> Reactivate</button>
                          <button className="wsc-btn wsc-btn-sm wsc-btn-danger" onClick={() => onPurgeNow(m.id)}><Trash2 size={12} /> Wipe now</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
function ClassFields({ label, value, onChange }) {
  const v = value || EMPTY_CLASS;
  const set = (k, val) => onChange({ ...v, [k]: val });
  return (
    <div className="wsc-class-block">
      <div className="wsc-class-title">{label}</div>
      <div style={{ display: "flex", gap: 8 }}>
        <div className="wsc-field" style={{ flex: 1, marginBottom: v.troopTier === "T12" ? 8 : 0 }}>
          <label className="wsc-label">Troop tier</label>
          <select className="wsc-select" value={v.troopTier} onChange={(e) => set("troopTier", e.target.value)}>
            {TROOP_TIERS.map((t) => <option key={t} value={t}>{t || "Not set"}</option>)}
          </select>
        </div>
        <div className="wsc-field" style={{ flex: 1, marginBottom: 0 }}>
          <label className="wsc-label">FC troop level</label>
          <select className="wsc-select" value={v.fcTroopLevel} onChange={(e) => set("fcTroopLevel", e.target.value)}>
            {FC_TROOP_LEVELS.map((t) => <option key={t} value={t}>{t || "Not set"}</option>)}
          </select>
        </div>
      </div>
      {v.troopTier === "T12" && (
        <div className="wsc-field" style={{ marginTop: 8, marginBottom: 0 }}>
          <label className="wsc-label">T12 skills unlocked</label>
          <select className="wsc-select" value={v.t12Skills} onChange={(e) => set("t12Skills", Number(e.target.value))}>
            {[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n} of 3</option>)}
          </select>
        </div>
      )}
    </div>
  );
}
function LogGrowthModal({ members, profiles, initialMemberId, onClose, onSave }) {
  const [memberId, setMemberId] = useState(initialMemberId || members[0]?.id || "");
  const existing = profiles.find((p) => p.memberId === memberId);
  const [power, setPower] = useState(existing?.power ?? "");
  const [furnaceLevel, setFurnaceLevel] = useState(existing?.furnaceLevel ?? "");
  const [classes, setClasses] = useState(existing?.classes ?? { infantry: { ...EMPTY_CLASS }, marksman: { ...EMPTY_CLASS }, lancer: { ...EMPTY_CLASS } });

  const selectMember = (id) => {
    setMemberId(id);
    const p = profiles.find((x) => x.memberId === id);
    setPower(p?.power ?? ""); setFurnaceLevel(p?.furnaceLevel ?? "");
    setClasses(p?.classes ?? { infantry: { ...EMPTY_CLASS }, marksman: { ...EMPTY_CLASS }, lancer: { ...EMPTY_CLASS } });
  };

  return (
    <Modal title="Log player data" onClose={onClose} wide>
      <div className="wsc-field"><label className="wsc-label">Member</label>
        <select className="wsc-select" value={memberId} onChange={(e) => selectMember(e.target.value)}>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
      <div style={{ display: "flex", gap: 10 }}>
        <div className="wsc-field" style={{ flex: 1 }}><label className="wsc-label">Power (optional)</label>
          <input className="wsc-input" type="number" placeholder="42000000" value={power} onChange={(e) => setPower(e.target.value)} /></div>
        <div className="wsc-field" style={{ flex: 1 }}><label className="wsc-label">Furnace level</label>
          <select className="wsc-select" value={furnaceLevel} onChange={(e) => setFurnaceLevel(e.target.value)}>{FURNACE_LEVELS.map((f) => <option key={f} value={f}>{f || "Not set"}</option>)}</select></div>
      </div>
      {CLASSES.map((c) => <ClassFields key={c.key} label={c.label} value={classes[c.key]} onChange={(v) => setClasses((cs) => ({ ...cs, [c.key]: v }))} />)}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 6 }}>
        <button className="wsc-btn" onClick={onClose}>Cancel</button>
        <button className="wsc-btn wsc-btn-primary" disabled={!memberId} style={{ opacity: memberId ? 1 : 0.5 }}
          onClick={() => memberId && onSave({
            memberId,
            power: power === "" ? "" : Number(power),
            previousPower: existing?.power ?? "",
            furnaceLevel, classes, updatedDate: todayStr(),
          })}><Save size={13} /> Save profile</button>
      </div>
    </Modal>
  );
}
function DeltaTag({ delta }) {
  if (delta === null || delta === undefined) return <span style={{ color: "var(--steel-dim)" }}>—</span>;
  if (delta === 0) return <span style={{ color: "var(--steel)", display: "inline-flex", alignItems: "center", gap: 3 }}><Minus size={11} />0</span>;
  const up = delta > 0;
  return <span style={{ color: up ? "var(--success)" : "var(--danger)", display: "inline-flex", alignItems: "center", gap: 3, fontFamily: "var(--font-mono)" }}>{up ? <ArrowUp size={11} /> : <ArrowDown size={11} />}{fmtNum(Math.abs(delta))}</span>;
}
const SKILL_SUFFIX = ["", "I", "II", "III"];
const tierLabel = (cls) => {
  if (!cls || !cls.troopTier) return "—";
  if (cls.troopTier === "T12") {
    const n = cls.t12Skills || 0;
    return n > 0 ? `T12 - ${SKILL_SUFFIX[n]}` : "T12";
  }
  return cls.troopTier;
};
const fcLabel = (cls) => cls?.fcTroopLevel || "—";
function MergedClassCell({ classes, mode }) {
  const order = [["infantry", "Infantry"], ["lancer", "Lancer"], ["marksman", "Marksman"]];
  return (
    <span style={{ fontFamily: "var(--font-mono)" }}>
      {order.map(([key], i) => {
        const cls = classes?.[key];
        let content;
        if (mode === "tier") {
          if (!cls || !cls.troopTier) content = "—";
          else if (cls.troopTier === "T12") {
            const n = cls.t12Skills || 0;
            content = <>T12{n > 0 && <sup style={{ fontSize: 9, marginLeft: 1, color: "var(--steel-dim)" }}>{SKILL_SUFFIX[n]}</sup>}</>;
          } else content = cls.troopTier;
        } else {
          content = fcLabel(cls);
        }
        return (
          <span key={key}>
            <span style={{ color: CLASS_COLORS[key] }}>{content}</span>
            {i < order.length - 1 && <span style={{ color: "var(--steel-dim)" }}> / </span>}
          </span>
        );
      })}
    </span>
  );
}
function TrackerImportModal({ members, growth, onApply, onUndo, onExportBackup, onClose }) {
  const roster = useMemo(() => members.filter((m) => m.status !== "left"), [members]);
  const sortedRoster = useMemo(() => [...roster].sort((a, b) => a.name.localeCompare(b.name)), [roster]);
  const memberById = useMemo(() => { const o = {}; members.forEach((m) => { o[m.id] = m; }); return o; }, [members]);
  const growthById = useMemo(() => { const o = {}; growth.forEach((g) => { o[g.memberId] = g; }); return o; }, [growth]);
  const [text, setText] = useState("");
  const [rows, setRows] = useState(null);
  const [dupes, setDupes] = useState(0);
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [renameNames, setRenameNames] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const parsed = useMemo(() => parseTrackerText(text), [text]);
  const review = () => { const m = matchTrackerRows(parsed.rows, roster); setRows(m.rows); setDupes(m.duplicates); };
  const update = (i, patch) => setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const choose = (i, choice) => update(i, { choice, include: choice !== "" && choice !== "__skip" });
  const plan = useMemo(() => (rows ? planTrackerImport(rows, members, growth, todayStr(), { renameNames }) : null), [rows, members, growth, renameNames]);
  const chosen = useMemo(() => new Set((rows || []).map((r) => r.choice).filter((c) => c && c[0] !== "_")), [rows]);
  const needsAttention = (r) => r.choice === "" || r.status === "check" || (r.choice && r.choice[0] !== "_" && memberById[r.choice] && growthById[r.choice]?.power !== "" && growthById[r.choice]?.power != null && Math.abs(r.power - Number(growthById[r.choice].power)) / Number(growthById[r.choice].power) > TRACKER_BIG_CHANGE);
  const apply = async () => {
    setBusy(true);
    const res = await onApply(plan);
    setBusy(false);
    setResult(res);
  };
  const undo = async () => {
    setBusy(true);
    const res = await onUndo(result.snapshot);
    setBusy(false);
    setResult(res.ok ? { ok: true, undone: true } : res);
  };

  if (result) {
    return (
      <Modal title="Import from tracker" onClose={onClose} wide>
        {result.ok ? (
          <div className="wsc-card" style={{ marginBottom: 14 }}>
            {result.undone ? <div style={{ fontWeight: 600 }}>Import undone. Everything is back as it was.</div> : (
              <>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>Import applied</div>
                <div style={{ fontSize: 13, color: "var(--steel)" }}>
                  {result.summary.updated} player{result.summary.updated !== 1 ? "s" : ""} updated · {result.summary.added} new member{result.summary.added !== 1 ? "s" : ""} · {result.summary.rankChanges} rank change{result.summary.rankChanges !== 1 ? "s" : ""} · {result.summary.renames} renamed{result.summary.aliasAdds > 0 ? ` · ${result.summary.aliasAdds} name${result.summary.aliasAdds !== 1 ? "s" : ""} remembered` : ""}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="wsc-card" style={{ marginBottom: 14, borderColor: "var(--danger)" }}>
            <div style={{ fontWeight: 600, color: "var(--danger)", marginBottom: 6 }}>Something went wrong</div>
            <div style={{ fontSize: 13 }}>{result.error}</div>
            <div style={{ fontSize: 12, color: "var(--steel-dim)", marginTop: 6 }}>Some changes may already be saved. Refresh the page to see what is stored. If it mentions a missing column, run the SQL for this feature first.</div>
          </div>
        )}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          {result.ok && !result.undone && <button className="wsc-btn" onClick={undo} disabled={busy}><RotateCcw size={13} /> Undo this import</button>}
          <button className="wsc-btn wsc-btn-primary" onClick={onClose}>Close</button>
        </div>
      </Modal>
    );
  }

  if (!rows) {
    return (
      <Modal title="Import from tracker" onClose={onClose} wide>
        <div style={{ fontSize: 13, color: "var(--steel)", marginBottom: 10 }}>
          Open the tracker's Members page, select all, copy, and paste it below. For a long list, paste the pages one after another. Only name, power, alliance rank and labyrinth score are read. You review everything before anything is saved.
        </div>
        <textarea className="wsc-textarea" rows={10} style={{ fontFamily: "var(--font-mono)", fontSize: 12 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="#01 lord64399716 · 1.38B · 1.56% · F80 · R3 · 💎 2,223 (#7)" />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, gap: 8, flexWrap: "wrap" }}>
          <div style={{ fontSize: 12.5, color: parsed.rows.length ? "var(--success)" : "var(--steel-dim)" }}>
            {text.trim() ? `${parsed.rows.length} player${parsed.rows.length !== 1 ? "s" : ""} found${parsed.unreadable ? ` · ${parsed.unreadable} line${parsed.unreadable !== 1 ? "s" : ""} couldn't be read` : ""}` : "Nothing pasted yet"}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="wsc-btn" onClick={onClose}>Cancel</button>
            <button className="wsc-btn wsc-btn-primary" disabled={parsed.rows.length === 0} style={{ opacity: parsed.rows.length ? 1 : 0.5 }} onClick={review}>Review &rarr;</button>
          </div>
        </div>
      </Modal>
    );
  }

  const exactN = rows.filter((r) => r.status === "exact").length;
  const checkN = rows.filter((r) => r.status === "check").length;
  const unresolvedN = rows.filter((r) => r.choice === "").length;
  const notSeen = roster.filter((m) => !chosen.has(m.id)).length;
  const applyCount = plan.growth.length + plan.newMembers.length;
  return (
    <Modal title="Import from tracker: review" onClose={onClose} wide>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <div style={{ fontSize: 12.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
          {rows.length} rows · {exactN} matched · <span style={{ color: checkN ? "var(--amber)" : undefined }}>{checkN} to check</span> · <span style={{ color: unresolvedN ? "var(--danger)" : undefined }}>{unresolvedN} need a match</span> · {notSeen} roster member{notSeen !== 1 ? "s" : ""} not in this list (left untouched){dupes ? ` · ${dupes} duplicate${dupes !== 1 ? "s" : ""} ignored` : ""}
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <label style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }} title="Roster names are changed to the name shown on the tracker. The old name is remembered, so older lists still match."><input type="checkbox" className="wsc-checkbox" checked={renameNames} onChange={() => setRenameNames((v) => !v)} />Update names to match the tracker</label>
          <label style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}><input type="checkbox" className="wsc-checkbox" checked={onlyAttention} onChange={() => setOnlyAttention((v) => !v)} />Only rows needing attention</label>
          {unresolvedN > 0 && <button className="wsc-btn wsc-btn-sm" onClick={() => setRows((prev) => prev.map((r) => (r.choice === "" ? { ...r, choice: "__new", include: true } : r)))}><Plus size={12} /> Add all unmatched as new members</button>}
        </div>
      </div>
      <div className="wsc-scroll wsc-modal-flex-scroll" style={{ overflow: "auto", maxHeight: "55vh" }}>
        <table className="wsc-table" style={{ minWidth: 820 }}>
          <thead><tr><th style={{ width: 30 }}></th><th>Tracker name</th><th>Matched to</th><th>Power</th><th>Rank</th><th>Labyrinth</th></tr></thead>
          <tbody>
            {rows.map((r, i) => {
              if (onlyAttention && !needsAttention(r)) return null;
              const isMember = r.choice && r.choice[0] !== "_";
              const m = isMember ? memberById[r.choice] : null;
              const g = m ? growthById[m.id] : null;
              const oldPower = g && g.power !== "" && g.power != null ? Number(g.power) : null;
              const pct = oldPower ? (r.power - oldPower) / oldPower : null;
              const big = pct != null && Math.abs(pct) > TRACKER_BIG_CHANGE;
              const rankChanged = m && r.rank && r.rank !== m.rank;
              const oldScore = g && g.labyrinthScore !== "" && g.labyrinthScore != null ? Number(g.labyrinthScore) : null;
              return (
                <tr key={r.pos + r.key} style={{ opacity: r.include ? 1 : 0.7 }}>
                  <td><input type="checkbox" className="wsc-checkbox" checked={!!r.include} disabled={r.choice === "" || r.choice === "__skip"} onChange={() => update(i, { include: !r.include })} /></td>
                  <td style={{ fontWeight: 600 }}><span style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontWeight: 400, marginRight: 6 }}>#{r.pos}</span>{r.name}</td>
                  <td>
                    <select className="wsc-select" style={{ minWidth: 170 }} value={r.choice} onChange={(e) => choose(i, e.target.value)}>
                      <option value="">- pick a member -</option>
                      <option value="__new">+ Add as new member</option>
                      <option value="__skip">Skip this row</option>
                      {sortedRoster.map((mm) => <option key={mm.id} value={mm.id} disabled={chosen.has(mm.id) && r.choice !== mm.id}>{mm.name}</option>)}
                    </select>
                    {r.status === "check" && r.choice === r.auto && <SeatTag tone="amber" title="Close but not exact: tick the row only if this is the right person">Check</SeatTag>}
                    {r.choice === "" && <SeatTag tone="amber">Needs match</SeatTag>}
                    {renameNames && m && r.name !== m.name && (
                      <div style={{ fontSize: 11.5, marginTop: 4, color: r.keepName ? "var(--steel-dim)" : "var(--amber)" }}>
                        {r.keepName ? <s>rename to {r.name}</s> : <>rename &rarr; <b>{r.name}</b></>}
                        <button type="button" className="wsc-btn wsc-btn-sm" style={{ marginLeft: 8, padding: "0 6px", fontSize: 10.5 }} onClick={() => update(i, { keepName: !r.keepName })}>{r.keepName ? "rename" : "keep name"}</button>
                      </div>
                    )}
                    {r.choice === "__new" && <SeatTag>New member</SeatTag>}
                  </td>
                  <td style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
                    {oldPower != null && <span style={{ color: "var(--steel-dim)" }}>{fmtPower(oldPower)} &rarr; </span>}<b>{fmtPower(r.power)}</b>
                    {pct != null && <span style={{ color: big ? "var(--amber)" : "var(--steel-dim)", marginLeft: 6 }} title={big ? "Large change: check this is the right person" : undefined}>{pct >= 0 ? "+" : ""}{(pct * 100).toFixed(1)}%</span>}
                  </td>
                  <td style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
                    {rankChanged ? <><span style={{ color: "var(--steel-dim)" }}>{m.rank} &rarr; </span><b style={{ color: "var(--amber)" }}>{r.rank}</b></> : (r.rank || m?.rank || "—")}
                  </td>
                  <td style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
                    {oldScore != null && oldScore !== r.score && <span style={{ color: "var(--steel-dim)" }}>{fmtNum(oldScore)} &rarr; </span>}{r.score != null ? fmtNum(r.score) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <div style={{ fontSize: 12.5, color: "var(--steel-dim)" }}>
          Will update {plan.growth.length} · add {plan.newMembers.length} new · change {plan.rankChanges} rank{plan.rankChanges !== 1 ? "s" : ""} · rename {plan.renames}{plan.conflicts ? ` · ${plan.conflicts} skipped (same member picked twice)` : ""}. Power from the tracker is rounded (like 1.38B).
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="wsc-btn wsc-btn-sm" onClick={onExportBackup}><Download size={12} /> Download backup first</button>
          <button className="wsc-btn" onClick={() => setRows(null)}>&larr; Back</button>
          <button className="wsc-btn wsc-btn-primary" disabled={busy || applyCount === 0} style={{ opacity: busy || applyCount === 0 ? 0.5 : 1 }} onClick={apply}><Save size={13} /> {busy ? "Saving…" : `Apply ${applyCount} update${applyCount !== 1 ? "s" : ""}`}</button>
        </div>
      </div>
    </Modal>
  );
}
function GrowthTab({ members, growth, reliability, onEditMember }) {
  const lab = useContext(LabyrinthContext);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const byMember = useMemo(() => { const map = {}; growth.forEach((g) => { map[g.memberId] = g; }); return map; }, [growth]);
  const attendanceByMember = useMemo(() => {
    const map = {};
    Object.entries(reliability).forEach(([id, r]) => { map[id] = { attended: r.attended, signedUp: r.signUps }; });
    return map;
  }, [reliability]);
  const filtered = members.filter((m) => matchesSearch(m, query));
  const sortValue = (m) => {
    const g = byMember[m.id];
    const a = attendanceByMember[m.id];
    switch (sortKey) {
      case "power": return g && g.power !== "" ? Number(g.power) : -1;
      case "labyrinth": return lab[m.id] ? -lab[m.id].rank : -Infinity;
      case "attendance": return a ? a.attended / a.signedUp : -1;
      case "updated": return g?.updatedDate || "";
      case "trend": return reliability[m.id]?.trendVisible ? reliability[m.id].recent.rate : -1;
      default: return m.name.toLowerCase();
    }
  };
  const sorted = [...filtered].sort((a, b) => {
    if (sortKey === "trend") {
      // members whose trend is still hidden (under 3 sign-ups) always sit at the bottom, either direction
      const ha = !!reliability[a.id]?.trendVisible, hb = !!reliability[b.id]?.trendVisible;
      if (ha !== hb) return ha ? -1 : 1;
    }
    const va = sortValue(a), vb = sortValue(b);
    if (va < vb) return sortDir === "asc" ? -1 : 1;
    if (va > vb) return sortDir === "asc" ? 1 : -1;
    return sortKey === "trend" ? a.name.localeCompare(b.name) : 0;
  });
  const toggleSort = (key) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir(key === "name" ? "asc" : "desc"); }
  };
  const SortHeader = ({ sortKeyName, title, children }) => (
    <th title={title} style={{ cursor: "pointer", userSelect: "none" }} onClick={() => toggleSort(sortKeyName)}>
      {children}{sortKey === sortKeyName && <span style={{ marginLeft: 4, fontSize: 10, color: "var(--frost)" }}>{sortDir === "asc" ? "↑" : "↓"}</span>}
    </th>
  );
  return (
    <div>
      {members.length === 0 ? <div className="wsc-card"><EmptyState title="Add members first" body="Player data tracking needs a roster — head to the Roster tab." /></div> : (
        <>
          <div className="wsc-search" style={{ marginBottom: 14, maxWidth: 320 }}><Search size={14} color="var(--steel-dim)" /><input placeholder="Search a player…" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          <div className="wsc-card" style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "10px 18px 0", fontSize: 12.5, color: "var(--steel-dim)" }}>Click a row, or the pencil, to update that member's profile. Troops shown as Infantry / Lancer / Marksman. Click a column header to sort.</div>
            <div style={{ overflowX: "auto" }}>
              <table className="wsc-table">
                <thead><tr>
                  <SortHeader sortKeyName="name">Member</SortHeader>
                  <SortHeader sortKeyName="power">Power</SortHeader>
                  <SortHeader sortKeyName="labyrinth" title="Labyrinth rank within the alliance, from the score imported from the tracker (equal scores follow the tracker order). #1 = strongest. Click to sort.">Labyrinth</SortHeader>
                  <SortHeader sortKeyName="attendance">Attendance</SortHeader>
                  <SortHeader sortKeyName="trend" title="Unreliability trend: recent rate (last 5 sign-ups) vs all-time. Red ▲ = getting worse, green ▼ = improving. Shown from 3 sign-ups. Click to sort by recent rate.">Trend</SortHeader>
                  <th>Furnace</th>
                  <th style={{ textAlign: "center" }}>Troop tier</th>
                  <th style={{ textAlign: "center" }}>FC level</th>
                  <SortHeader sortKeyName="updated">Updated</SortHeader>
                  <th style={{ width: 36 }}></th>
                </tr></thead>
                <tbody>
                  {sorted.length === 0 ? (
                    <tr><td colSpan={10} style={{ padding: 20 }}><EmptyState title="No matches" body="Try a different search." /></td></tr>
                  ) : sorted.map((m) => {
                    const g = byMember[m.id];
                    const a = attendanceByMember[m.id];
                    return (
                      <tr key={m.id} style={{ cursor: "pointer" }} onClick={() => onEditMember(m.id)}>
                        <td style={{ fontWeight: 600 }}><span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><RankBubble rank={m.rank} />{m.name}</span></td>
                        <td style={{ fontFamily: "var(--font-mono)" }}>{g && g.power !== "" ? <span title={fmtNum(g.power)}>{fmtPower(g.power)}</span> : "—"}</td>
                        <td style={{ fontFamily: "var(--font-mono)", color: "var(--frost)" }}>{lab[m.id] ? <span title={`Score ${fmtNum(lab[m.id].score)}`}>#{lab[m.id].rank}</span> : <span style={{ color: "var(--steel-dim)" }}>—</span>}</td>
                        <td style={{ fontFamily: "var(--font-mono)", color: "var(--steel)" }}>{a ? `${a.attended}/${a.signedUp}` : "—"}</td>
                        <td style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>{reliability[m.id]?.trendVisible ? <>{Math.round(reliability[m.id].recent.rate * 100)}% <TrendMark trend={reliability[m.id].trend} /></> : <span style={{ color: "var(--steel-dim)" }}>—</span>}</td>
                        <td style={{ fontFamily: "var(--font-mono)" }}>{g?.furnaceLevel || "—"}</td>
                        <td style={{ textAlign: "center" }}><MergedClassCell classes={g?.classes} mode="tier" /></td>
                        <td style={{ textAlign: "center" }}><MergedClassCell classes={g?.classes} mode="fc" /></td>
                        <td style={{ color: "var(--steel-dim)" }}>{g ? fmtDate(g.updatedDate) : "Never"}</td>
                        <td style={{ textAlign: "right" }} onClick={(e) => { e.stopPropagation(); onEditMember(m.id); }}><Pencil size={13} color="var(--steel-dim)" /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
function EventModal({ onClose, onSave, canyonAssignments, foundryAssignments }) {
  const [type, setType] = useState(EVENT_TYPES[0]);
  const [name, setName] = useState("");
  const [session, setSession] = useState("");
  const [date, setDate] = useState(todayStr());
  const [mode, setMode] = useState("score");
  const [linkedId, setLinkedId] = useState("");
  const canSave = type !== "Custom" || name.trim().length > 0;
  const linkOptions = type === "Canyon Clash" ? canyonAssignments : type === "Foundry Battle" ? foundryAssignments : [];
  const linkedType = type === "Canyon Clash" ? "canyon" : type === "Foundry Battle" ? "foundry" : "";
  return (
    <Modal title="Add event" onClose={onClose}>
      <div className="wsc-field"><label className="wsc-label">Event type</label>
        <select className="wsc-select" value={type} onChange={(e) => { setType(e.target.value); setLinkedId(""); }}>{EVENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
      {type === "Custom" && <div className="wsc-field"><label className="wsc-label">Event name</label>
        <input className="wsc-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Fishing tournament" /></div>}
      <div className="wsc-field"><label className="wsc-label">Session label (optional)</label>
        <input className="wsc-input" value={session} onChange={(e) => setSession(e.target.value)} placeholder={sessionPlaceholder(type)} /></div>
      <div className="wsc-field"><label className="wsc-label">Date</label><input className="wsc-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      {linkOptions.length > 0 && (
        <div className="wsc-field"><label className="wsc-label">Link to a plan (optional)</label>
          <select className="wsc-select" value={linkedId} onChange={(e) => setLinkedId(e.target.value)}>
            <option value="">None</option>
            {linkOptions.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <div style={{ fontSize: 11.5, color: "var(--steel-dim)", marginTop: 5 }}>Lets you one-click import everyone with a seat in that plan as participants once the event is created.</div>
        </div>
      )}
      <div className="wsc-field">
        <label className="wsc-label">Track by</label>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="wsc-btn" style={{ flex: 1, background: mode === "score" ? "var(--frost)" : "var(--panel-2)", color: mode === "score" ? "#08202C" : "var(--white)", borderColor: mode === "score" ? "var(--frost)" : "var(--border)" }} onClick={() => setMode("score")}>Score Record</button>
          <button type="button" className="wsc-btn" style={{ flex: 1, background: mode === "strategy" ? "var(--frost)" : "var(--panel-2)", color: mode === "strategy" ? "#08202C" : "var(--white)", borderColor: mode === "strategy" ? "var(--frost)" : "var(--border)" }} onClick={() => setMode("strategy")}>Battle Record</button>
        </div>
        <div style={{ fontSize: 12, color: "var(--steel-dim)", marginTop: 6 }}>
          {mode === "score" ? "Log a numeric score per member — good for events like SvS Battle or Tyrant Battle." : "Track who attended and whether they stayed the full time — good for coordinated events like Foundry Battle or Canyon Clash."}
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button className="wsc-btn" onClick={onClose}>Cancel</button>
        <button className="wsc-btn wsc-btn-primary" disabled={!canSave} style={{ opacity: canSave ? 1 : 0.5 }}
          onClick={() => canSave && onSave({ id: uid(), name: type === "Custom" ? name : type, type, session, date, mode, linkedType: linkedId ? linkedType : "", linkedId })}><Save size={13} /> Create event</button>
      </div>
    </Modal>
  );
}
const STRATEGY_LABELS = { followed: "Followed strategy", partial: "Partially followed", none: "Did not follow" };
function ModeBadge({ mode }) {
  const isStrategy = mode === "strategy";
  const c = isStrategy ? "#B14EFF" : "#6FCBEA";
  return (
    <span className="wsc-role-badge" style={{ color: c, borderColor: c, boxShadow: `0 0 6px ${c}66, 0 0 1px ${c}`, marginLeft: 8 }}>
      {isStrategy ? "Battle Record" : "Score Record"}
    </span>
  );
}
function AddParticipantPicker({ members, excludeIds, onAdd }) {
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const itemRefs = useRef([]);
  const candidates = query
    ? members.filter((m) => m.status !== "left" && !excludeIds.has(m.id) && matchesSearch(m, query)).slice(0, 20)
    : [];
  useEffect(() => { itemRefs.current[highlighted]?.scrollIntoView({ block: "nearest" }); }, [highlighted]);
  const select = (m) => { onAdd(m.id); setQuery(""); setHighlighted(0); };
  const handleKeyDown = (e) => {
    if (!candidates.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHighlighted((h) => Math.min(h + 1, candidates.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHighlighted((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); select(candidates[highlighted] || candidates[0]); }
    else if (e.key === "Escape") setQuery("");
  };
  return (
    <div style={{ position: "relative", marginBottom: 12 }}>
      <div className="wsc-search">
        <Search size={13} color="var(--steel-dim)" />
        <input placeholder="Search a member to add to this event…" value={query}
          onChange={(e) => { setQuery(e.target.value); setHighlighted(0); }}
          onKeyDown={handleKeyDown} />
      </div>
      {query && (
        <div style={{ position: "absolute", top: "100%", left: 0, right: 0, background: "var(--panel-2)", border: "1px solid var(--border)", borderRadius: 8, marginTop: 4, maxHeight: 180, overflowY: "auto", zIndex: 10 }}>
          {candidates.length === 0 ? (
            <div style={{ padding: 10, fontSize: 12.5, color: "var(--steel-dim)" }}>No matches</div>
          ) : candidates.map((m, i) => (
            <div key={m.id} ref={(el) => (itemRefs.current[i] = el)} style={{ padding: "8px 12px", cursor: "pointer", fontSize: 13, display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--border-soft)", background: i === highlighted ? "var(--bg-elev)" : "transparent" }}
              onMouseEnter={() => setHighlighted(i)}
              onClick={() => select(m)}>
              <span>{m.name}</span><MemberTrend id={m.id} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
function RolePill({ role, onToggle }) {
  const sub = role === "sub";
  return (
    <button type="button" onClick={onToggle} title={sub ? "Sub - click to switch to Joiner" : "Joiner - click to switch to Sub"}
      style={{ marginLeft: 8, padding: "1px 8px", borderRadius: 20, cursor: "pointer", fontSize: 10, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase",
        fontFamily: "var(--font-mono)", background: sub ? "#E8A33D22" : "transparent", color: sub ? "var(--amber)" : "var(--steel-dim)", border: `1px solid ${sub ? "#E8A33D88" : "var(--border)"}` }}>
      {sub ? "Sub" : "Joiner"}
    </button>
  );
}
function EventDetail({ event, members, participation, canyonAssignments, foundryAssignments, onClose, onDelete, onToggleSignUp, onToggleAttend, onSetDuration, onSetRole, onScore, onNote, onImportFromPlan, onCreatePlan, onOpenPlan }) {
  const [creating, setCreating] = useState(false);
  const isBattle = event.mode === "strategy"; // stored value stays "strategy"; shown as Battle Record
  const hasRoles = usesRoles(event.type);
  const partMap = {};
  participation.filter((p) => p.eventId === event.id).forEach((p) => { partMap[p.memberId] = p; });
  const participantIds = new Set(Object.entries(partMap).filter(([, p]) => p.signedUp).map(([id]) => id));
  const addedMembers = members.filter((m) => participantIds.has(m.id));
  const attendedCount = addedMembers.filter((m) => partMap[m.id]?.attended).length;
  const subCount = hasRoles ? addedMembers.filter((m) => partMap[m.id]?.role === "sub").length : 0;
  const joinerCount = addedMembers.length - subCount;
  const handleDelete = () => {
    if (window.confirm(`Delete "${event.name}${event.session ? ` · ${event.session}` : ""}" and all its participation data? This can't be undone.`)) onDelete(event.id);
  };
  const linkedPlan = event.linkedType === "canyon" ? canyonAssignments.find((a) => a.id === event.linkedId)
    : event.linkedType === "foundry" ? foundryAssignments.find((a) => a.id === event.linkedId) : null;
  const isPlanType = !!planTypeOf(event.type);
  const detectedLegion = detectLegion(event.session);
  const planSeatIds = linkedPlan ? [...new Set(Object.values(linkedPlan.seats || {}).flat().filter(Boolean))].filter((id) => members.some((m) => m.id === id)) : [];
  const missingFromEvent = planSeatIds.filter((id) => !participantIds.has(id)).length;
  const createPlan = async (legion) => {
    if (creating) return;
    setCreating(true);
    try { await onCreatePlan(event, legion); } finally { setCreating(false); }
  };
  return (
    <Modal title={`${event.name}${event.session ? ` · ${event.session}` : ""} — ${fmtDate(event.date)}`} onClose={onClose} wide>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontSize: 13, color: "var(--steel-dim)" }}>
          {addedMembers.length} added · {attendedCount} attended
          <ModeBadge mode={event.mode} />
          {hasRoles && (
            <span style={{ marginLeft: 10, fontFamily: "var(--font-mono)", fontSize: 12 }}>
              <span style={{ color: joinerCount > 30 ? "var(--amber)" : "var(--steel)" }} title={joinerCount > 30 ? "Over the 30-joiner limit" : undefined}>Joiners {joinerCount}/30</span>
              <span style={{ color: "var(--steel-dim)" }}> · </span>
              <span style={{ color: subCount > 10 ? "var(--amber)" : "var(--steel)" }} title={subCount > 10 ? "Over the 10-sub limit" : undefined}>Subs {subCount}/10</span>
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {isPlanType && !linkedPlan && (event.type === "Canyon Clash"
            ? <button className="wsc-btn wsc-btn-sm" disabled={creating} onClick={() => createPlan(null)}><Plus size={12} /> Create plan from sign-ups</button>
            : detectedLegion
              ? <button className="wsc-btn wsc-btn-sm" disabled={creating} onClick={() => createPlan(detectedLegion)}><Plus size={12} /> Create plan from sign-ups ({detectedLegion === "LG2" ? "Legion 2" : "Legion 1"})</button>
              : <>
                  <button className="wsc-btn wsc-btn-sm" disabled={creating} onClick={() => createPlan("LG1")}><Plus size={12} /> Create plan · Legion 1</button>
                  <button className="wsc-btn wsc-btn-sm" disabled={creating} onClick={() => createPlan("LG2")}><Plus size={12} /> Create plan · Legion 2</button>
                </>)}
          {linkedPlan && <button className="wsc-btn wsc-btn-sm" onClick={() => onOpenPlan(event.linkedType, linkedPlan.id)} title={`Open "${linkedPlan.name}"`}><Pencil size={12} /> Open plan</button>}
          {linkedPlan && <button className="wsc-btn wsc-btn-sm" disabled={missingFromEvent === 0} onClick={() => onImportFromPlan(event, linkedPlan)}
            title="Signs up anyone who has a seat in the linked plan but isn't in this event yet"><Users size={12} /> Add anyone seated but missing ({missingFromEvent})</button>}
          <button className="wsc-btn wsc-btn-sm wsc-btn-danger" onClick={handleDelete}><Trash2 size={12} /> Delete event</button>
        </div>
      </div>
      <AddParticipantPicker members={members} excludeIds={participantIds} onAdd={(id) => onToggleSignUp(event.id, id, true)} />
      <div className="wsc-scroll wsc-modal-flex-scroll" style={{ overflowX: "auto" }}>
        <table className="wsc-table" style={{ minWidth: 600 }}>
          <thead><tr>
            <th>Member</th>
            <th>{isBattle ? "Attended" : "Participated"}</th>
            <th>Duration</th>
            {!isBattle && <th>Score</th>}
            <th>Notes</th>
            <th></th>
          </tr></thead>
          <tbody>
            {addedMembers.length === 0 ? (
              <tr><td colSpan={7} style={{ padding: 20 }}><EmptyState title="No one added yet" body="Search above to add members who are taking part in this event." /></td></tr>
            ) : addedMembers.map((m) => {
              const p = partMap[m.id];
              const isSub = hasRoles && p?.role === "sub";
              const noShow = !p?.attended;
              const pending = !isEventFinal(event, todayStr(), attendedEventIds(participation));
              const accent = isBattle ? "var(--success)" : "var(--frost)";
              return (
                <tr key={m.id}>
                  <td>{m.name}<span style={{ marginLeft: 8 }}><MemberTrend id={m.id} /></span>
                    {hasRoles && <RolePill role={isSub ? "sub" : "joiner"} onToggle={() => onSetRole(event.id, m.id, isSub ? "joiner" : "sub")} />}
                    {isBattle && noShow && (pending
                      ? <span className="wsc-pill" style={{ background: "#8FA3B822", color: "var(--steel-dim)", marginLeft: 8 }} title="Not counted yet: tick who attended, or wait until the game day (UTC) ends">Pending</span>
                      : <span className="wsc-pill" style={{ background: "#E2604F22", color: "var(--danger)", marginLeft: 8 }}>{isSub ? "Not online" : "No-show"}</span>)}
                  </td>
                  <td><button className="wsc-btn wsc-btn-icon" style={{ background: p?.attended ? `${isBattle ? "#5FBF8C" : "#6FCBEA"}22` : "transparent", borderColor: p?.attended ? accent : "var(--border)" }}
                    onClick={() => onToggleAttend(event.id, m.id, !p?.attended)} aria-label={isBattle ? "Toggle attended" : "Toggle participated"}><Check size={13} color={p?.attended ? accent : "var(--steel-dim)"} /></button></td>
                  <td>
                    {p?.attended && !isSub ? (
                      <select className="wsc-select" style={{ width: 170, color: p?.durationStatus && p.durationStatus !== "full" ? "var(--amber)" : "var(--success)" }}
                        value={p?.durationStatus || "full"} onChange={(e) => onSetDuration(event.id, m.id, e.target.value)}>
                        {Object.entries(DURATION_LABELS).map(([val, label]) => <option key={val} value={val}>{label}</option>)}
                      </select>
                    ) : <span style={{ color: "var(--steel-dim)" }}>—</span>}
                  </td>
                  {!isBattle && <td><input className="wsc-input" style={{ width: 90 }} type="number" placeholder="—" defaultValue={p?.score ?? ""} onBlur={(e) => onScore(event.id, m.id, e.target.value)} /></td>}
                  <td><input className="wsc-input" style={{ width: 150 }} placeholder="e.g. left after 20 min" defaultValue={p?.note ?? ""} onBlur={(e) => onNote(event.id, m.id, e.target.value)} /></td>
                  <td><button className="wsc-btn wsc-btn-icon" onClick={() => onToggleSignUp(event.id, m.id, false)} aria-label="Remove from event" title="Remove from event"><X size={12} color="var(--steel-dim)" /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
function EventsTab({ events, members, participation, onOpenEvent }) {
  const [filter, setFilter] = useState("all");
  const activeMembers = members.filter((m) => m.status !== "left");
  const sorted = [...events].filter((e) => filter === "all" || e.type === filter).sort((a, b) => b.date.localeCompare(a.date));
  const finalSet = attendedEventIds(participation), today = todayStr();
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", marginBottom: 14, gap: 8 }}>
        <span style={{ fontSize: 12.5, color: "var(--steel-dim)" }}>Show</span>
        <select className="wsc-select" style={{ width: 190 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All types</option>{EVENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div className="wsc-card" style={{ padding: 0, overflow: "hidden" }}>
        {sorted.length === 0 ? <EmptyState title="No events logged" body='Use "Add event" up top to create an occurrence for any event type.' /> : (
          <div style={{ overflowX: "auto" }}>
            <table className="wsc-table">
              <thead><tr><th>Date</th><th>Type</th><th>Session</th><th>Signed up</th><th>Attended</th><th>Partial</th><th>No-shows</th><th>Show-up rate</th></tr></thead>
              <tbody>
                {sorted.map((ev) => {
                  const rows = participation.filter((p) => p.eventId === ev.id);
                  const signed = rows.filter((p) => p.signedUp).length, attended = rows.filter((p) => p.attended).length;
                  const partial = rows.filter((p) => p.attended && p.durationStatus && p.durationStatus !== "full" && !(usesRoles(ev.type) && p.role === "sub")).length;
                  const noShows = rows.filter((p) => p.signedUp && !p.attended).length;
                  const rate = signed > 0 ? Math.round((attended / signed) * 100) : 0;
                  const pending = !isEventFinal(ev, today, finalSet);
                  return (
                    <tr key={ev.id} style={{ cursor: "pointer" }} onClick={() => onOpenEvent(ev)}>
                      <td style={{ color: "var(--steel)" }}>{fmtDate(ev.date)}</td>
                      <td style={{ fontWeight: 600 }}>{ev.name}<ModeBadge mode={ev.mode} /></td>
                      <td style={{ color: "var(--steel-dim)" }}>{ev.session || "—"}</td>
                      <td style={{ fontFamily: "var(--font-mono)" }}>{signed}</td>
                      <td style={{ fontFamily: "var(--font-mono)", color: "var(--success)" }}>{attended}</td>
                      <td style={{ fontFamily: "var(--font-mono)", color: partial > 0 ? "var(--amber)" : "var(--steel-dim)" }}>{partial}</td>
                      <td style={{ fontFamily: "var(--font-mono)", color: noShows > 0 && !pending ? "var(--danger)" : "var(--steel-dim)" }}>{pending ? "—" : noShows}</td>
                      <td style={{ fontFamily: "var(--font-mono)", color: pending ? "var(--steel-dim)" : undefined }} title={pending ? "Pending: counts once attendance is ticked or the game day (UTC) ends" : undefined}>{pending ? "Pending" : `${rate}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
function AssignmentModal({ onClose, onSave, events }) {
  const [type, setType] = useState("canyon");
  const [name, setName] = useState("");
  const [date, setDate] = useState(todayStr());
  const [legion, setLegion] = useState("LG1");
  const [eventId, setEventId] = useState("");
  const canSave = name.trim().length > 0;
  const typeName = type === "canyon" ? "Canyon Clash" : type === "foundry" ? "Foundry Battle" : "";
  const today = todayStr();
  const ofType = typeName ? events.filter((e) => e.type === typeName) : [];
  const fromEvents = [...ofType.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date)), ...ofType.filter((e) => e.date < today).sort((a, b) => b.date.localeCompare(a.date))].slice(0, 15);
  const pickEvent = (id) => {
    setEventId(id);
    const ev = events.find((e) => e.id === id);
    if (!ev) return;
    setName(`${ev.type}${ev.session ? ` · ${ev.session}` : ""} — ${fmtDate(ev.date)}`);
    setDate(ev.date);
    const lg = detectLegion(ev.session); if (lg) setLegion(lg);
  };
  const placeholders = { canyon: 'e.g. "Canyon Clash — Aug 28"', foundry: 'e.g. "Foundry Battle — Aug 30"', custom: 'e.g. "Alliance Championship — Sep 2"' };
  const build = () => {
    const base = { id: uid(), name, date };
    if (type === "foundry") return { ...base, legion, seats: {} };
    if (type === "custom") return { ...base, teams: [] };
    return { ...base, seats: {} };
  };
  return (
    <Modal title="Create new event plan" onClose={onClose}>
      <div className="wsc-field"><label className="wsc-label">Type</label>
        <select className="wsc-select" value={type} onChange={(e) => { setType(e.target.value); setEventId(""); }}>
          <option value="canyon">Canyon Clash</option>
          <option value="foundry">Foundry Battle</option>
          <option value="custom">Custom event</option>
        </select>
      </div>
      {fromEvents.length > 0 && (
        <div className="wsc-field"><label className="wsc-label">Start from an existing event (optional)</label>
          <select className="wsc-select" value={eventId} onChange={(e) => pickEvent(e.target.value)}>
            <option value="">None - blank plan</option>
            {fromEvents.map((e) => <option key={e.id} value={e.id}>{fmtDate(e.date)}{e.session ? ` · ${e.session}` : ""}</option>)}
          </select>
          <div style={{ fontSize: 11.5, color: "var(--steel-dim)", marginTop: 5 }}>The plan links to that event and seats people from its sign-ups.</div>
        </div>
      )}
      <div className="wsc-field"><label className="wsc-label">Name</label>
        <input className="wsc-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholders[type]} /></div>
      {type === "foundry" && (
        <div className="wsc-field"><label className="wsc-label">Legion</label>
          <select className="wsc-select" value={legion} onChange={(e) => setLegion(e.target.value)}>
            <option value="LG1">Legion 1</option>
            <option value="LG2">Legion 2</option>
          </select>
        </div>
      )}
      <div className="wsc-field"><label className="wsc-label">Date</label>
        <input className="wsc-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button className="wsc-btn" onClick={onClose}>Cancel</button>
        <button className="wsc-btn wsc-btn-primary" disabled={!canSave} style={{ opacity: canSave ? 1 : 0.5 }}
          onClick={() => canSave && onSave(type, build(), eventId || null)}><Save size={13} /> Create</button>
      </div>
    </Modal>
  );
}
const SeatTag = ({ children, tone, title }) => (
  <span title={title} style={{ marginLeft: 6, padding: "0 6px", borderRadius: 10, fontSize: 9.5, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", fontFamily: "var(--font-mono)",
    color: tone === "amber" ? "var(--amber)" : "var(--steel-dim)", border: `1px solid ${tone === "amber" ? "#E8A33D88" : "var(--border)"}` }}>{children}</span>
);
// `pool` (optional) = { ids:Set of signed-up member ids, roles:{id:role}, seatedIds:Set, showAll:bool, onAddSignUp(id) }.
// With a pool, the dropdown lists the event's sign-ups (joiners first, then subs); "Show whole roster" also lists everyone else,
// and seating someone who isn't signed up adds them to the event as a Joiner.
function SeatPicker({ value, roster, usedIds, powerByMember, onSelect, pool }) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const itemRefs = useRef([]);
  const current = roster.find((m) => m.id === value) || null;
  const isFreeText = !!value && !current; // a value that isn't any real member's id

  const q = query.toLowerCase();
  let candidates = [];
  if (pool) {
    const avail = roster.filter((m) => (!usedIds.has(m.id) || m.id === value) && matchesSearch(m, q));
    const rank = (m) => (pool.seatedIds.has(m.id) ? 2 : 0) + (pool.roles[m.id] === "sub" ? 1 : 0); // unseated joiners, unseated subs, seated joiners, seated subs
    const inPool = avail.filter((m) => pool.ids.has(m.id)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    const outside = pool.showAll ? avail.filter((m) => !pool.ids.has(m.id)) : [];
    candidates = [...inPool, ...outside].slice(0, q ? 30 : 80);
  } else if (query) {
    candidates = roster.filter((m) => (!usedIds.has(m.id) || m.id === value) && matchesSearch(m, q)).slice(0, 15);
  }
  const showList = pool ? focused : !!query;
  useEffect(() => { itemRefs.current[highlighted]?.scrollIntoView({ block: "nearest" }); }, [highlighted]);

  if (value && !editing) {
    const outsider = current && pool && !pool.ids.has(current.id);
    const isSub = current && pool && pool.ids.has(current.id) && pool.roles[current.id] === "sub";
    return (
      <div style={{ display: "flex", gap: 6, flex: 1 }}>
        <div className="wsc-input" style={{ flex: 1, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between" }}
          onClick={() => { setEditing(true); setQuery(isFreeText ? value : ""); }}>
          <span>{current ? current.name : value}
            {outsider && <SeatTag tone="amber" title="Not in this event's sign-ups">Not signed up</SeatTag>}
            {isSub && <SeatTag title="Signed up as a sub">Sub</SeatTag>}
          </span>
          {current ? <span style={{ display: "inline-flex", alignItems: "center" }}><LabyrinthTag id={current.id} /><MemberTrend id={current.id} />{powerByMember[current.id] ? <span style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 12 }} title={fmtNum(powerByMember[current.id])}>{fmtPower(powerByMember[current.id])}</span> : null}</span> : null}
        </div>
        <button className="wsc-btn wsc-btn-icon" onClick={() => onSelect("")} aria-label="Clear seat"><X size={12} color="var(--steel-dim)" /></button>
      </div>
    );
  }

  const commitFreeText = () => { if (query.trim()) { onSelect(query.trim()); setQuery(""); setEditing(false); } };
  const selectCandidate = (m) => {
    if (pool && !pool.ids.has(m.id)) pool.onAddSignUp(m.id); // seated but not signed up -> add to the event as a Joiner
    onSelect(m.id); setQuery(""); setEditing(false); setHighlighted(0);
  };
  const handleKeyDown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setHighlighted((h) => Math.min(h + 1, Math.max(candidates.length - 1, 0))); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHighlighted((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") {
      e.preventDefault();
      if (candidates.length > 0) selectCandidate(candidates[highlighted] || candidates[0]);
      else commitFreeText();
    } else if (e.key === "Escape") setQuery("");
  };
  return (
    <div style={{ position: "relative", flex: 1 }}>
      <input className="wsc-input" placeholder={pool ? "Pick from sign-ups, or type any name…" : "Search a member, or type any name…"} value={query} autoFocus={editing}
        onChange={(e) => { setQuery(e.target.value); setHighlighted(0); }}
        onKeyDown={handleKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => { setFocused(false); setTimeout(commitFreeText, 150); }} />
      {showList && (
        <div style={{ position: "absolute", top: "100%", left: 0, right: 0, background: "var(--panel-2)", border: "1px solid var(--border)", borderRadius: 8, marginTop: 4, maxHeight: 220, overflowY: "auto", zIndex: 20 }}>
          {candidates.length === 0 ? (
            <div style={{ padding: 10, fontSize: 12.5, color: "var(--steel-dim)" }}>
              {pool
                ? (query ? `No sign-ups match - press Enter to use "${query}" as typed, or turn on "Show whole roster"` : 'No sign-ups left to seat. Add sign-ups in the event, or turn on "Show whole roster".')
                : `No roster matches — press Enter to use "${query}" as typed`}
            </div>
          ) : candidates.map((m, i) => {
            const inPool = !pool || pool.ids.has(m.id);
            return (
              <div key={m.id} ref={(el) => (itemRefs.current[i] = el)} style={{ padding: "8px 12px", cursor: "pointer", fontSize: 13, display: "flex", justifyContent: "space-between", background: i === highlighted ? "var(--bg-elev)" : "transparent", opacity: pool && pool.seatedIds.has(m.id) && m.id !== value ? 0.6 : 1 }}
                onMouseEnter={() => setHighlighted(i)}
                onMouseDown={() => selectCandidate(m)}>
                <span>{m.name}
                  {pool && inPool && pool.roles[m.id] === "sub" && <SeatTag tone="amber">Sub</SeatTag>}
                  {pool && inPool && pool.seatedIds.has(m.id) && <SeatTag>Seated</SeatTag>}
                  {pool && !inPool && <SeatTag title="Seating them adds them to the event as a Joiner">Not signed up</SeatTag>}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center" }}><LabyrinthTag id={m.id} /><MemberTrend id={m.id} />{powerByMember[m.id] ? <span style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 12 }} title={fmtNum(powerByMember[m.id])}>{fmtPower(powerByMember[m.id])}</span> : null}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
function PoolPanel({ pool, roster, onToggleAll }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (pool.showAll) setOpen(true); }, [pool.showAll]); // ticking "Show whole roster" shows the list straight away
  const pooled = roster.filter((m) => pool.ids.has(m.id));
  const isSub = (m) => pool.roles[m.id] === "sub";
  const unseated = pooled.filter((m) => !pool.seatedIds.has(m.id));
  const unJ = unseated.filter((m) => !isSub(m)), unS = unseated.filter(isSub);
  const ev = pool.event;
  const outsiders = pool.showAll ? roster.filter((m) => !pool.ids.has(m.id) && !pool.seatedIds.has(m.id)) : [];
  const nothingToShow = unseated.length === 0 && outsiders.length === 0;
  return (
    <div className="wsc-card" style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontSize: 13 }}>
          <span style={{ color: "var(--steel-dim)" }}>Seating from </span><b>{ev.name}{ev.session ? ` · ${ev.session}` : ""} — {fmtDate(ev.date)}</b>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--steel-dim)", marginTop: 3 }}>
            {pooled.length} signed up · {pooled.length - unseated.length} seated ·{" "}
            <span style={{ color: unJ.length ? "var(--amber)" : "var(--success)" }}>Not seated: {unJ.length} joiner{unJ.length !== 1 ? "s" : ""}</span>
            {unS.length > 0 && ` · ${unS.length} sub${unS.length !== 1 ? "s" : ""}`}
          </div>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <label style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }} title="Seating someone who isn't signed up adds them to the event as a Joiner">
            <input type="checkbox" className="wsc-checkbox" checked={pool.showAll} onChange={onToggleAll} />Show whole roster
          </label>
          <button className="wsc-btn wsc-btn-sm" onClick={() => setOpen((o) => !o)} disabled={nothingToShow}>{open ? "Hide" : "Show who's left"}</button>
        </div>
      </div>
      {open && !nothingToShow && (
        <div style={{ marginTop: 10, maxHeight: 260, overflowY: "auto" }}>
          {unseated.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {[...unJ, ...unS].map((m) => (
                <span key={m.id} className="wsc-pill" style={{ background: "var(--panel-2)", color: "var(--white)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                  {m.name}{isSub(m) && <SeatTag tone="amber">Sub</SeatTag>}<span style={{ marginLeft: 4 }}><LabyrinthTag id={m.id} /><MemberTrend id={m.id} /></span>
                </span>
              ))}
            </div>
          )}
          {outsiders.length > 0 && (
            <>
              <div style={{ fontSize: 11.5, color: "var(--steel-dim)", margin: "12px 0 6px" }} title="Seating one of these adds them to the event as a Joiner">Not signed up ({outsiders.length}) — seating one adds them to the event as a Joiner</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {outsiders.map((m) => (
                  <span key={m.id} className="wsc-pill" style={{ background: "transparent", color: "var(--steel)", border: "1px solid var(--border)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                    {m.name}<span style={{ marginLeft: 4 }}><LabyrinthTag id={m.id} /><MemberTrend id={m.id} /></span>
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
function CanyonEditor({ assignment, members, growth, pool, onChangeSeats, onExport, onDelete, onBack }) {
  const [showAll, setShowAll] = useState(false);
  const roster = members.filter((m) => m.status !== "left");
  const powerByMember = useMemo(() => { const map = {}; growth.forEach((g) => { map[g.memberId] = g.power; }); return map; }, [growth]);
  const seats = assignment.seats || {};
  const usedIds = new Set(Object.values(seats).flat().filter(Boolean));
  const setSeat = (teamKey, idx, memberId) => {
    const arr = [...(seats[teamKey] || [])];
    arr[idx] = memberId || null;
    onChangeSeats({ ...seats, [teamKey]: arr });
  };
  const filledCount = [...usedIds].length;
  const totalSeats = CANYON_TEAMS.reduce((s, t) => s + t.seats, 0);
  const poolFull = pool ? { ...pool, showAll, seatedIds: usedIds } : null;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <button className="wsc-btn wsc-btn-sm" onClick={onBack}>&larr; Back to plans</button>
        <div style={{ display: "flex", gap: 8 }}>
          <span style={{ fontSize: 12.5, color: "var(--steel-dim)", alignSelf: "center" }}>{filledCount} / {totalSeats} seats filled</span>
          <button className="wsc-btn wsc-btn-sm wsc-btn-danger" onClick={onDelete}><Trash2 size={12} /> Delete</button>
          <button className="wsc-btn wsc-btn-primary" onClick={onExport}><Download size={13} /> Export to Excel</button>
        </div>
      </div>
      {poolFull && <PoolPanel pool={poolFull} roster={roster} onToggleAll={() => setShowAll((v) => !v)} />}
      {CANYON_TEAMS.map((team) => (
        <div key={team.key} className="wsc-card" style={{ marginBottom: 12 }}>
          <div className="wsc-stat-label" style={{ marginBottom: 10 }}>{team.label} <span style={{ color: "var(--steel-dim)", fontWeight: 400 }}>({team.seats} seats)</span></div>
          {Array.from({ length: team.seats }).map((_, i) => {
            const currentId = seats[team.key]?.[i] || "";
            return (
              <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                <span style={{ width: 22, textAlign: "right", color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 12 }}>{i + 1}</span>
                <SeatPicker value={currentId} roster={roster} usedIds={usedIds} powerByMember={powerByMember} pool={poolFull}
                  onSelect={(id) => setSeat(team.key, i, id)} />
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
function FoundryEditor({ assignment, members, growth, pool, onChangeSeats, onExport, onDelete, onBack }) {
  const [showAll, setShowAll] = useState(false);
  const roster = members.filter((m) => m.status !== "left");
  const powerByMember = useMemo(() => { const map = {}; growth.forEach((g) => { map[g.memberId] = g.power; }); return map; }, [growth]);
  const seats = assignment.seats || {};
  const totalSeats = FOUNDRY_BUILDINGS.reduce((s, b) => s + b.seats, 0);
  const filled = Object.values(seats).flat().filter(Boolean).length;
  const poolFull = pool ? { ...pool, showAll, seatedIds: new Set(Object.values(seats).flat().filter(Boolean)) } : null;
  const setSeat = (buildingKey, idx, memberId) => {
    const arr = [...(seats[buildingKey] || [])];
    arr[idx] = memberId || null;
    onChangeSeats({ ...seats, [buildingKey]: arr });
  };
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <button className="wsc-btn wsc-btn-sm" onClick={onBack}>&larr; Back to plans</button>
        <div style={{ display: "flex", gap: 8 }}>
          <span style={{ fontSize: 12.5, color: "var(--steel-dim)", alignSelf: "center" }}>{filled} / {totalSeats} seats filled · {assignment.legion === "LG2" ? "Legion 2" : "Legion 1"}</span>
          <button className="wsc-btn wsc-btn-sm wsc-btn-danger" onClick={onDelete}><Trash2 size={12} /> Delete</button>
          <button className="wsc-btn wsc-btn-primary" onClick={onExport}><Download size={13} /> Export to Excel</button>
        </div>
      </div>
      {poolFull && <PoolPanel pool={poolFull} roster={roster} onToggleAll={() => setShowAll((v) => !v)} />}
      {FOUNDRY_BUILDINGS.map((b) => (
        <div key={b.key} className="wsc-card" style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8, color: "var(--steel)" }}>{b.label} <span style={{ color: "var(--steel-dim)", fontWeight: 400 }}>({b.seats} seats)</span></div>
          {Array.from({ length: b.seats }).map((_, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
              <span style={{ width: 22, textAlign: "right", color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 12 }}>{i + 1}</span>
              <SeatPicker value={seats[b.key]?.[i] || ""} roster={roster} usedIds={new Set()} powerByMember={powerByMember} pool={poolFull}
                onSelect={(id) => setSeat(b.key, i, id)} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
function CustomTeamCard({ team, roster, powerByMember, onChange, onRemove }) {
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const itemRefs = useRef([]);
  const memberIds = team.memberIds || [];
  const addMember = (id) => { if (!memberIds.includes(id)) onChange({ ...team, memberIds: [...memberIds, id] }); setQuery(""); setHighlighted(0); };
  const removeMember = (id) => onChange({ ...team, memberIds: memberIds.filter((m) => m !== id) });
  const candidates = query ? roster.filter((m) => !memberIds.includes(m.id) && matchesSearch(m, query)).slice(0, 15) : [];
  useEffect(() => { itemRefs.current[highlighted]?.scrollIntoView({ block: "nearest" }); }, [highlighted]);
  const handleKeyDown = (e) => {
    if (!candidates.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHighlighted((h) => Math.min(h + 1, candidates.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHighlighted((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); addMember((candidates[highlighted] || candidates[0]).id); }
    else if (e.key === "Escape") setQuery("");
  };
  return (
    <div className="wsc-card" style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <input className="wsc-input" style={{ maxWidth: 260, fontWeight: 600 }} value={team.name} onChange={(e) => onChange({ ...team, name: e.target.value })} placeholder="Team name" />
        <button className="wsc-btn wsc-btn-icon" onClick={onRemove} aria-label="Remove team"><Trash2 size={13} color="var(--danger)" /></button>
      </div>
      <div className="wsc-field">
        <label className="wsc-label">Members</label>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          {memberIds.map((id) => {
            const m = roster.find((r) => r.id === id);
            return m ? (
              <span key={id} className="wsc-pill" style={{ background: "var(--panel-2)", color: "var(--white)", display: "flex", alignItems: "center", gap: 6 }}>
                {m.name}<X size={11} style={{ cursor: "pointer" }} onClick={() => removeMember(id)} />
              </span>
            ) : null;
          })}
        </div>
        <div style={{ position: "relative" }}>
          <input className="wsc-input" placeholder="Search a member to add…" value={query}
            onChange={(e) => { setQuery(e.target.value); setHighlighted(0); }}
            onKeyDown={handleKeyDown} />
          {query && (
            <div style={{ position: "absolute", top: "100%", left: 0, right: 0, background: "var(--panel-2)", border: "1px solid var(--border)", borderRadius: 8, marginTop: 4, maxHeight: 180, overflowY: "auto", zIndex: 20 }}>
              {candidates.length === 0 ? <div style={{ padding: 10, fontSize: 12.5, color: "var(--steel-dim)" }}>No matches</div> :
                candidates.map((m, i) => <div key={m.id} ref={(el) => (itemRefs.current[i] = el)} style={{ padding: "8px 12px", cursor: "pointer", fontSize: 13, background: i === highlighted ? "var(--bg-elev)" : "transparent" }} onMouseEnter={() => setHighlighted(i)} onMouseDown={() => addMember(m.id)}>{m.name}</div>)}
            </div>
          )}
        </div>
      </div>
      <div className="wsc-field">
        <label className="wsc-label">Rally lead</label>
        <SeatPicker value={team.rallyLeadId || ""} roster={roster} usedIds={new Set()} powerByMember={powerByMember}
          onSelect={(id) => onChange({ ...team, rallyLeadId: id })} />
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <div className="wsc-field" style={{ flex: 1 }}>
          <label className="wsc-label">Rally heroes / ratio</label>
          <textarea className="wsc-textarea" rows={2} value={team.rallyNotes || ""} onChange={(e) => onChange({ ...team, rallyNotes: e.target.value })} placeholder="e.g. 50/10/40 — Hervor/Karol/Rufus" />
        </div>
        <div className="wsc-field" style={{ flex: 1 }}>
          <label className="wsc-label">Joiner heroes / ratio</label>
          <textarea className="wsc-textarea" rows={2} value={team.joinerNotes || ""} onChange={(e) => onChange({ ...team, joinerNotes: e.target.value })} placeholder="e.g. 50/15/35 — Karol/Lloyd/Ligeia" />
        </div>
      </div>
    </div>
  );
}
function CustomEditor({ assignment, members, growth, onChangeTeams, onExport, onDelete, onBack }) {
  const roster = members.filter((m) => m.status !== "left");
  const powerByMember = useMemo(() => { const map = {}; growth.forEach((g) => { map[g.memberId] = g.power; }); return map; }, [growth]);
  const teams = assignment.teams || [];
  const updateTeam = (idx, next) => { const arr = [...teams]; arr[idx] = next; onChangeTeams(arr); };
  const removeTeam = (idx) => onChangeTeams(teams.filter((_, i) => i !== idx));
  const addTeam = () => onChangeTeams([...teams, { id: uid(), name: `Team ${teams.length + 1}`, memberIds: [], rallyLeadId: "", rallyNotes: "", joinerNotes: "" }]);
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <button className="wsc-btn wsc-btn-sm" onClick={onBack}>&larr; Back to plans</button>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="wsc-btn wsc-btn-sm wsc-btn-danger" onClick={onDelete}><Trash2 size={12} /> Delete</button>
          <button className="wsc-btn wsc-btn-primary" onClick={onExport}><Download size={13} /> Export to Excel</button>
        </div>
      </div>
      {teams.length === 0 ? (
        <div className="wsc-card"><EmptyState title="No teams yet" body='Click "Add team" below to start building this plan.' /></div>
      ) : teams.map((team, idx) => (
        <CustomTeamCard key={team.id} team={team} roster={roster} powerByMember={powerByMember}
          onChange={(next) => updateTeam(idx, next)} onRemove={() => removeTeam(idx)} />
      ))}
      <button className="wsc-btn" onClick={addTeam}><Plus size={13} /> Add team</button>
    </div>
  );
}
function AssignmentsTab({ canyonAssignments, foundryAssignments, customAssignments, members, growth,
  events, participation, onAddSignUp, openRequest, onOpenRequestHandled,
  onCreateCanyon, onChangeCanyonSeats, onExportCanyon, onDeleteCanyon,
  onCreateFoundry, onChangeFoundrySeats, onExportFoundry, onDeleteFoundry,
  onCreateCustom, onChangeCustomTeams, onExportCustom, onDeleteCustom }) {
  const [showNew, setShowNew] = useState(false);
  const [openCanyonId, setOpenCanyonId] = useState(null);
  const [openFoundryId, setOpenFoundryId] = useState(null);
  const [openCustomId, setOpenCustomId] = useState(null);

  useEffect(() => {
    if (!openRequest) return;
    setOpenCanyonId(openRequest.type === "canyon" ? openRequest.id : null);
    setOpenFoundryId(openRequest.type === "foundry" ? openRequest.id : null);
    setOpenCustomId(null);
    onOpenRequestHandled();
  }, [openRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  // The event linked to a plan is its sign-up pool.
  const poolFor = (type, plan) => {
    const ev = events.find((e) => e.linkedType === type && e.linkedId === plan.id);
    if (!ev) return null;
    const ids = new Set(), roles = {};
    participation.forEach((p) => { if (p.eventId === ev.id && p.signedUp) { ids.add(p.memberId); roles[p.memberId] = p.role; } });
    return { event: ev, ids, roles, onAddSignUp: (memberId) => onAddSignUp(ev.id, memberId) };
  };
  const planIds = new Set([...canyonAssignments, ...foundryAssignments].map((a) => a.id));
  const availableEvents = events.filter((e) => planTypeOf(e.type) && !(e.linkedId && planIds.has(e.linkedId)));

  const openCanyon = canyonAssignments.find((a) => a.id === openCanyonId);
  const openFoundry = foundryAssignments.find((a) => a.id === openFoundryId);
  const openCustom = customAssignments.find((a) => a.id === openCustomId);

  if (openCanyon) {
    return <CanyonEditor assignment={openCanyon} members={members} growth={growth} pool={poolFor("canyon", openCanyon)}
      onChangeSeats={(seats) => onChangeCanyonSeats(openCanyon.id, seats)}
      onExport={() => onExportCanyon(openCanyon)}
      onDelete={() => { onDeleteCanyon(openCanyon.id); setOpenCanyonId(null); }}
      onBack={() => setOpenCanyonId(null)} />;
  }
  if (openFoundry) {
    return <FoundryEditor assignment={openFoundry} members={members} growth={growth} pool={poolFor("foundry", openFoundry)}
      onChangeSeats={(seats) => onChangeFoundrySeats(openFoundry.id, seats)}
      onExport={() => onExportFoundry(openFoundry)}
      onDelete={() => { onDeleteFoundry(openFoundry.id); setOpenFoundryId(null); }}
      onBack={() => setOpenFoundryId(null)} />;
  }
  if (openCustom) {
    return <CustomEditor assignment={openCustom} members={members} growth={growth}
      onChangeTeams={(teams) => onChangeCustomTeams(openCustom.id, teams)}
      onExport={() => onExportCustom(openCustom)}
      onDelete={() => { onDeleteCustom(openCustom.id); setOpenCustomId(null); }}
      onBack={() => setOpenCustomId(null)} />;
  }

  const combined = [
    ...canyonAssignments.map((a) => ({ ...a, _type: "canyon" })),
    ...foundryAssignments.map((a) => ({ ...a, _type: "foundry" })),
    ...customAssignments.map((a) => ({ ...a, _type: "custom" })),
  ].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const typeLabel = { canyon: "Canyon Clash", foundry: "Foundry Battle", custom: "Custom event" };
  const typeColor = { canyon: "#6FCBEA", foundry: "#E8A33D", custom: "#B14EFF" };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 14 }}>
        <button className="wsc-btn wsc-btn-primary" onClick={() => setShowNew(true)}><Plus size={13} /> Create new event plan</button>
      </div>
      {combined.length === 0 ? (
        <div className="wsc-card"><EmptyState title="No event plans yet" body='Click "Create new event plan" to assign members to teams for Canyon Clash, Foundry Battle, or a custom event.' /></div>
      ) : (
        <div className="wsc-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px,1fr))" }}>
          {combined.map((a) => {
            let summary;
            if (a._type === "canyon") {
              const filled = Object.values(a.seats || {}).flat().filter(Boolean).length;
              const total = CANYON_TEAMS.reduce((s, t) => s + t.seats, 0);
              summary = `${filled} / ${total} seats filled`;
            } else if (a._type === "foundry") {
              const filled = Object.values(a.seats || {}).flat().filter(Boolean).length;
              const total = FOUNDRY_BUILDINGS.reduce((s, b) => s + b.seats, 0);
              summary = `${filled} / ${total} seats filled`;
            } else {
              const teamCount = (a.teams || []).length;
              summary = `${teamCount} team${teamCount !== 1 ? "s" : ""}`;
            }
            if (a._type !== "custom") {
              const linkedEv = events.find((e) => e.linkedType === a._type && e.linkedId === a.id);
              if (linkedEv) summary += ` · ${participation.filter((p) => p.eventId === linkedEv.id && p.signedUp).length} signed up`;
            }
            const onClick = () => { if (a._type === "canyon") setOpenCanyonId(a.id); else if (a._type === "foundry") setOpenFoundryId(a.id); else setOpenCustomId(a.id); };
            return (
              <div key={`${a._type}-${a.id}`} className="wsc-card" style={{ cursor: "pointer" }} onClick={onClick}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 3 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{a.name}</div>
                  <span className="wsc-role-badge" style={{ color: typeColor[a._type], borderColor: typeColor[a._type], boxShadow: `0 0 6px ${typeColor[a._type]}66, 0 0 1px ${typeColor[a._type]}`, fontSize: 9.5, flexShrink: 0 }}>
                    {typeLabel[a._type]}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--steel-dim)", marginBottom: 10 }}>{a.date ? fmtDate(a.date) : "No date set"}</div>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--frost)" }}>{summary}</div>
              </div>
            );
          })}
        </div>
      )}
      {showNew && <AssignmentModal events={availableEvents} onClose={() => setShowNew(false)} onSave={(type, a, evId) => {
        if (type === "canyon") onCreateCanyon(a, evId); else if (type === "foundry") onCreateFoundry(a, evId); else onCreateCustom(a);
        setShowNew(false);
      }} />}
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = checking, null = signed out
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState("dashboard");
  const [config, setConfig] = useState({ allianceName: "", leaderName: "", inactivityDays: 10, leaverRetentionDays: 90 });
  const [members, setMembers] = useState([]);
  const [growth, setGrowth] = useState([]);
  const [events, setEvents] = useState([]);
  const [participation, setParticipation] = useState([]);
  const [canyonAssignments, setCanyonAssignments] = useState([]);
  const [foundryAssignments, setFoundryAssignments] = useState([]);
  const [customAssignments, setCustomAssignments] = useState([]);

  const [showConfig, setShowConfig] = useState(false);
  const [memberModal, setMemberModal] = useState(null);
  const [showAddMember, setShowAddMember] = useState(false);
  const [showLogGrowth, setShowLogGrowth] = useState(false);
  const [showAddEvent, setShowAddEvent] = useState(false);
  const [openEvent, setOpenEvent] = useState(null);
  const [openPlanRequest, setOpenPlanRequest] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [growthPreset, setGrowthPreset] = useState(null);
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);
  const notify = useCallback((message, tone = "info") => {
    const id = uid();
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), tone === "error" ? 6000 : 3500);
  }, []);

  const openGrowthFor = useCallback((memberId) => { setGrowthPreset(memberId); setShowLogGrowth(true); }, []);

  useEffect(() => {
    // onAuthStateChange fires immediately with the current, fully-settled session on load
    // (and again on any future change), so a separate getSession() call isn't needed —
    // that direct call could resolve with a session slightly before it's fully confirmed,
    // causing the first data fetch to silently come back empty under RLS.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    // Recharts' auto-sizing containers can get stuck thinking they have zero
    // width/height after a tab has been backgrounded, since nothing tells them
    // to recalculate. Nudging a resize event on return fixes it.
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        window.dispatchEvent(new Event("resize"));
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const userId = session?.user?.id || null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError("");
      try {
        const { config: cfg, members: mem, growth: gr, events: ev, participation: part, canyonAssignments: canyon, foundryAssignments: foundry, customAssignments: custom } = await fetchAllData();

        const retention = cfg.leaverRetentionDays ?? 90;
        const purgedIds = mem.filter((m) => m.status === "left" && daysAgo(m.leftDate) > retention).map((m) => m.id);
        let finalMembers = mem, finalGrowth = gr, finalPart = part;
        if (purgedIds.length > 0) {
          // FK cascade on members removes their growth/participation rows automatically.
          await supabase.from("members").delete().in("id", purgedIds);
          finalMembers = mem.filter((m) => !purgedIds.includes(m.id));
          finalGrowth = gr.filter((g) => !purgedIds.includes(g.memberId));
          finalPart = part.filter((p) => !purgedIds.includes(p.memberId));
        }
        if (cancelled) return;
        setConfig(cfg); setMembers(finalMembers); setGrowth(finalGrowth); setEvents(ev); setParticipation(finalPart); setCanyonAssignments(canyon); setFoundryAssignments(foundry); setCustomAssignments(custom);
      } catch (err) {
        console.error("Failed to load alliance data:", err);
        if (!cancelled) setLoadError(err?.message || "Failed to load data. Check your connection and try refreshing.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // Only re-run when the signed-in user actually changes (sign in/out),
    // not on every background token refresh (e.g. from switching browser tabs).
  }, [userId]);

  const reliability = useMemo(() => computeReliability(participation, events, todayStr()), [participation, events]);
  const labyrinthRanks = useMemo(() => computeLabyrinthRanks(growth, members), [growth, members]);
  const lastActivityByMember = useMemo(() => {
    const map = {};
    members.forEach((m) => { map[m.id] = null; });
    const consider = (memberId, date) => { if (!date) return; if (!map[memberId] || date > map[memberId]) map[memberId] = date; };
    growth.forEach((g) => consider(g.memberId, g.updatedDate));
    participation.forEach((p) => { if (!p.attended) return; const ev = events.find((e) => e.id === p.eventId); if (ev) consider(p.memberId, ev.date); });
    return map;
  }, [members, growth, participation, events]);

  const saveConfig = useCallback(async (next) => {
    const prev = config;
    setConfig(next); setShowConfig(false);
    const { error } = await supabase.from("settings").update({
      alliance_name: next.allianceName, leader_name: next.leaderName,
      inactivity_days: next.inactivityDays, leaver_retention_days: next.leaverRetentionDays,
      rank_labels: next.rankLabels || {},
    }).eq("id", 1);
    if (error) {
      console.error("Failed to save settings:", error);
      setConfig(prev);
      notify(`Couldn't save settings: ${error.message}`, "error");
    } else {
      notify("Alliance settings saved.", "ok");
    }
  }, [config, notify]);

  const saveMember = useCallback(async (m) => {
    if (memberModal) {
      const { data, error } = await supabase.from("members").update(memberToRow(m)).eq("id", m.id).select().single();
      if (error) {
        console.error("Failed to update member:", error);
        notify(`Couldn't save member: ${error.message}`, "error");
        return;
      }
      const saved = data ? rowToMember(data) : m;
      setMembers((prev) => prev.map((x) => x.id === m.id ? { ...x, ...saved } : x));
      notify(`Saved ${saved.name}.`, "ok");
    } else {
      const { data, error } = await supabase.from("members").insert(memberToRow(m)).select().single();
      if (error || !data) {
        console.error("Failed to add member:", error);
        notify(`Couldn't add member: ${error?.message || "unknown error"}`, "error");
        return;
      }
      setMembers((prev) => [...prev, rowToMember(data)]);
      notify(`Added ${data.name}.`, "ok");
    }
    setMemberModal(null); setShowAddMember(false);
  }, [memberModal, notify]);

  const deleteMember = useCallback(async (id) => {
    const { error } = await supabase.from("members").delete().eq("id", id); // cascades to growth + participation
    if (error) {
      console.error("Failed to delete member:", error);
      notify(`Couldn't delete member: ${error.message}`, "error");
      return;
    }
    setMembers((prev) => prev.filter((m) => m.id !== id));
    setGrowth((prev) => prev.filter((g) => g.memberId !== id));
    setParticipation((prev) => prev.filter((p) => p.memberId !== id));
    setMemberModal(null);
    notify("Member deleted.", "ok");
  }, [notify]);

  const reactivateMember = useCallback(async (m) => {
    const { error } = await supabase.from("members").update({ status: "active", left_date: null }).eq("id", m.id);
    if (error) {
      console.error("Failed to reactivate member:", error);
      notify(`Couldn't reactivate ${m.name}: ${error.message}`, "error");
      return;
    }
    setMembers((prev) => prev.map((x) => x.id === m.id ? { ...x, status: "active", leftDate: "" } : x));
    notify(`Reactivated ${m.name}.`, "ok");
  }, [notify]);

  const bulkMarkLeft = useCallback(async (ids, leftDate) => {
    const { error } = await supabase.from("members").update({ status: "left", left_date: leftDate }).in("id", ids);
    if (error) {
      console.error("Failed to mark members as left:", error);
      notify(`Couldn't mark members as left: ${error.message}`, "error");
      return;
    }
    setMembers((prev) => prev.map((m) => ids.includes(m.id) ? { ...m, status: "left", leftDate } : m));
    notify(`Marked ${ids.length} member${ids.length !== 1 ? "s" : ""} as left.`, "ok");
  }, [notify]);

  const saveGrowth = useCallback(async (profile) => {
    const { data, error } = await supabase.from("growth").upsert(growthToRow(profile), { onConflict: "member_id" }).select().single();
    if (error) {
      console.error("Failed to save player data:", error);
      notify(`Couldn't save player data: ${error.message}`, "error");
      return;
    }
    const saved = data ? rowToGrowth(data) : profile;
    setGrowth((prev) => prev.some((g) => g.memberId === saved.memberId) ? prev.map((g) => g.memberId === saved.memberId ? saved : g) : [...prev, saved]);
    setShowLogGrowth(false);
    notify("Player data saved.", "ok");
  }, [notify]);

  const applyTrackerImport = useCallback(async (plan) => {
    try {
      const { out, snapshot } = await runTrackerImport(supabase, plan, { members, growth, today: todayStr() });
      setMembers((prev) => [...prev.map((m) => (out.memberPatches[m.id] ? { ...m, ...out.memberPatches[m.id] } : m)), ...out.newMembers]);
      setGrowth((prev) => { const map = new Map(prev.map((g) => [g.memberId, g])); out.growthRows.forEach((g) => map.set(g.memberId, g)); return [...map.values()]; });
      return { ok: true, snapshot, summary: { updated: plan.growth.length, added: plan.newMembers.length, rankChanges: plan.rankChanges, renames: plan.renames, aliasAdds: plan.aliasAdds } };
    } catch (e) { return { ok: false, error: e.message }; }
  }, [members, growth]);

  const undoTrackerImport = useCallback(async (snapshot) => {
    try {
      const res = await runTrackerUndo(supabase, snapshot);
      const removed = new Set(res.removedMemberIds), cleared = new Set(res.clearedGrowthFor);
      setMembers((prev) => prev.filter((m) => !removed.has(m.id)).map((m) => (res.memberPatches[m.id] ? { ...m, ...res.memberPatches[m.id] } : m)));
      setGrowth((prev) => { const map = new Map(prev.filter((g) => !removed.has(g.memberId) && !cleared.has(g.memberId)).map((g) => [g.memberId, g])); res.restoredGrowth.forEach((g) => map.set(g.memberId, g)); return [...map.values()]; });
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  }, []);

  const addEvent = useCallback(async (ev) => {
    const { data, error } = await supabase.from("events").insert(eventToRow(ev)).select().single();
    if (error || !data) {
      console.error("Failed to create event:", error);
      notify(`Couldn't create event: ${error?.message || "unknown error"}`, "error");
      return;
    }
    setEvents((prev) => [rowToEvent(data), ...prev]);
    setShowAddEvent(false);
    notify(`Created event "${data.name}".`, "ok");
  }, [notify]);

  const deleteEvent = useCallback(async (id) => {
    const { error } = await supabase.from("events").delete().eq("id", id); // cascades to participation rows
    if (error) {
      console.error("Failed to delete event:", error);
      notify(`Couldn't delete event: ${error.message}`, "error");
      return;
    }
    setEvents((prev) => prev.filter((e) => e.id !== id));
    setParticipation((prev) => prev.filter((p) => p.eventId !== id));
    setOpenEvent(null);
    notify("Event deleted.", "ok");
  }, [notify]);

  const linkEventToPlan = useCallback(async (eventId, linkedType, planId) => {
    const { error } = await supabase.from("events").update({ linked_type: linkedType, linked_id: planId }).eq("id", eventId);
    if (error) { notify(`Plan created, but linking it to the event failed: ${error.message}`, "error"); return; }
    setEvents((prev) => prev.map((e) => e.id === eventId ? { ...e, linkedType, linkedId: planId } : e));
  }, [notify]);

  const createCanyonAssignment = useCallback(async (a, eventId) => {
    const { data, error } = await supabase.from("canyon_assignments").insert(canyonToRow(a)).select().single();
    if (error || !data) { notify(`Couldn't create plan: ${error?.message || "unknown error"}`, "error"); return null; }
    const saved = rowToCanyon(data);
    setCanyonAssignments((prev) => [saved, ...prev]);
    if (eventId) await linkEventToPlan(eventId, "canyon", saved.id);
    notify(`Created "${saved.name}".`, "ok");
    return saved;
  }, [linkEventToPlan, notify]);

  const changeCanyonSeats = useCallback(async (id, seats) => {
    let prevSeats = null;
    setCanyonAssignments((prev) => prev.map((a) => {
      if (a.id === id) { prevSeats = a.seats; return { ...a, seats }; }
      return a;
    })); // optimistic
    const { error } = await supabase.from("canyon_assignments").update({ seats }).eq("id", id);
    if (error) {
      console.error("Failed to save canyon seat change:", error);
      if (prevSeats !== null) setCanyonAssignments((prev) => prev.map((a) => a.id === id ? { ...a, seats: prevSeats } : a));
      notify(`Couldn't save seat change: ${error.message}`, "error");
    }
  }, [notify]);

  const deleteCanyonAssignment = useCallback(async (id) => {
    const { error } = await supabase.from("canyon_assignments").delete().eq("id", id);
    if (error) {
      console.error("Failed to delete canyon plan:", error);
      notify(`Couldn't delete plan: ${error.message}`, "error");
      return;
    }
    setCanyonAssignments((prev) => prev.filter((a) => a.id !== id));
    notify("Plan deleted.", "ok");
  }, [notify]);

  const exportCanyonAssignment = useCallback(async (assignment) => {
    try {
      const res = await fetch("templates/NFG_Canyon_Template.xlsx");
      if (!res.ok) throw new Error("Template not found at public/templates/NFG_Canyon_Template.xlsx");
      const buf = await res.arrayBuffer();
      const zip = await JSZip.loadAsync(buf);
      const sheetFile = zip.file("xl/worksheets/sheet1.xml");
      if (!sheetFile) throw new Error("Unexpected template structure — sheet1.xml not found");
      let sheetXml = await sheetFile.async("string");

      const escapeXml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      const seats = assignment.seats || {};

      for (const team of CANYON_TEAMS) {
        const arr = seats[team.key] || [];
        for (let i = 0; i < team.seats; i++) {
          const seatValue = arr[i];
          if (!seatValue) continue;
          const member = members.find((m) => m.id === seatValue);
          const displayName = member ? member.name : seatValue; // free-typed text falls back as-is
          const row = team.startRow + i;
          const cellRef = `C${row}`;
          const nameXml = `<is><t xml:space="preserve">${escapeXml(displayName)}</t></is>`;
          const replaceWith = (attrs) => {
            const styleMatch = attrs.match(/s="(\d+)"/);
            const s = styleMatch ? ` s="${styleMatch[1]}"` : "";
            return `<c r="${cellRef}"${s} t="inlineStr">${nameXml}</c>`;
          };
          const selfClose = new RegExp(`<c r="${cellRef}"([^>]*)/>`);
          const withBody = new RegExp(`<c r="${cellRef}"([^>]*)>.*?</c>`);
          if (selfClose.test(sheetXml)) sheetXml = sheetXml.replace(selfClose, (_, attrs) => replaceWith(attrs));
          else if (withBody.test(sheetXml)) sheetXml = sheetXml.replace(withBody, (_, attrs) => replaceWith(attrs));
        }
      }

      zip.file("xl/worksheets/sheet1.xml", sheetXml);
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(assignment.name || "canyon-clash").replace(/[^a-z0-9]+/gi, "-")}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Canyon export failed:", err);
      notify(`Couldn't export Canyon plan: ${err.message}`, "error");
    }
  }, [members, notify]);

  const createFoundryAssignment = useCallback(async (a, eventId) => {
    const { data, error } = await supabase.from("foundry_assignments").insert(foundryToRow(a)).select().single();
    if (error || !data) { notify(`Couldn't create plan: ${error?.message || "unknown error"}`, "error"); return null; }
    const saved = rowToFoundry(data);
    setFoundryAssignments((prev) => [saved, ...prev]);
    if (eventId) await linkEventToPlan(eventId, "foundry", saved.id);
    notify(`Created "${saved.name}".`, "ok");
    return saved;
  }, [linkEventToPlan, notify]);

  // Event-first: build a plan from an event (linked automatically) and jump straight into it.
  const createPlanFromEvent = useCallback(async (event, legion) => {
    const type = planTypeOf(event.type);
    if (!type) return;
    const base = { name: `${event.type}${event.session ? ` · ${event.session}` : ""} — ${fmtDate(event.date)}`, date: event.date, seats: {} };
    const saved = type === "canyon" ? await createCanyonAssignment(base, event.id) : await createFoundryAssignment({ ...base, legion: legion || detectLegion(event.session) || "LG1" }, event.id);
    if (!saved) return;
    setOpenEvent(null); setTab("assignments"); setOpenPlanRequest({ type, id: saved.id });
  }, [createCanyonAssignment, createFoundryAssignment]);
  const openPlan = useCallback((type, id) => { setOpenEvent(null); setTab("assignments"); setOpenPlanRequest({ type, id }); }, []);

  const changeFoundrySeats = useCallback(async (id, seats) => {
    let prevSeats = null;
    setFoundryAssignments((prev) => prev.map((a) => {
      if (a.id === id) { prevSeats = a.seats; return { ...a, seats }; }
      return a;
    }));
    const { error } = await supabase.from("foundry_assignments").update({ seats }).eq("id", id);
    if (error) {
      console.error("Failed to save foundry seat change:", error);
      if (prevSeats !== null) setFoundryAssignments((prev) => prev.map((a) => a.id === id ? { ...a, seats: prevSeats } : a));
      notify(`Couldn't save seat change: ${error.message}`, "error");
    }
  }, [notify]);

  const deleteFoundryAssignment = useCallback(async (id) => {
    const { error } = await supabase.from("foundry_assignments").delete().eq("id", id);
    if (error) {
      console.error("Failed to delete foundry plan:", error);
      notify(`Couldn't delete plan: ${error.message}`, "error");
      return;
    }
    setFoundryAssignments((prev) => prev.filter((a) => a.id !== id));
    notify("Plan deleted.", "ok");
  }, [notify]);

  const exportFoundryAssignment = useCallback(async (assignment) => {
    try {
      const res = await fetch("templates/Foundry_Template.xlsx");
      if (!res.ok) throw new Error("Template not found at public/templates/Foundry_Template.xlsx");
      const buf = await res.arrayBuffer();
      const zip = await JSZip.loadAsync(buf);
      const escapeXml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

      const sheetPath = assignment.legion === "LG2" ? "xl/worksheets/sheet2.xml" : "xl/worksheets/sheet1.xml";
      const file = zip.file(sheetPath);
      if (!file) throw new Error("Unexpected template structure");
      let xml = await file.async("string");
      const seats = assignment.seats || {};
      for (const b of FOUNDRY_BUILDINGS) {
        const arr = seats[b.key] || [];
        for (let i = 0; i < b.seats; i++) {
          const seatValue = arr[i];
          if (!seatValue) continue;
          const member = members.find((m) => m.id === seatValue);
          const displayName = member ? member.name : seatValue; // free-typed text falls back as-is
          const row = b.startRow + i;
          const cellRef = `${b.col}${row}`;
          const nameXml = `<is><t xml:space="preserve">${escapeXml(displayName)}</t></is>`;
          const replaceWith = (attrs) => {
            const sm = attrs.match(/s="(\d+)"/);
            const s = sm ? ` s="${sm[1]}"` : "";
            return `<c r="${cellRef}"${s} t="inlineStr">${nameXml}</c>`;
          };
          const selfClose = new RegExp(`<c r="${cellRef}"([^>]*)/>`);
          const withBody = new RegExp(`<c r="${cellRef}"([^>]*)>.*?</c>`);
          if (selfClose.test(xml)) xml = xml.replace(selfClose, (_, attrs) => replaceWith(attrs));
          else if (withBody.test(xml)) xml = xml.replace(withBody, (_, attrs) => replaceWith(attrs));
        }
      }
      zip.file(sheetPath, xml);

      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(assignment.name || "foundry-battle").replace(/[^a-z0-9]+/gi, "-")}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Foundry export failed:", err);
      notify(`Couldn't export Foundry plan: ${err.message}`, "error");
    }
  }, [members, notify]);

  const createCustomAssignment = useCallback(async (a) => {
    const { data, error } = await supabase.from("custom_assignments").insert(customToRow(a)).select().single();
    if (error || !data) { notify(`Couldn't create plan: ${error?.message || "unknown error"}`, "error"); return; }
    setCustomAssignments((prev) => [rowToCustom(data), ...prev]);
    notify(`Created "${data.name}".`, "ok");
  }, [notify]);

  const changeCustomTeams = useCallback(async (id, teams) => {
    let prevTeams = null;
    setCustomAssignments((prev) => prev.map((a) => {
      if (a.id === id) { prevTeams = a.teams; return { ...a, teams }; }
      return a;
    }));
    const { error } = await supabase.from("custom_assignments").update({ teams }).eq("id", id);
    if (error) {
      console.error("Failed to save custom teams:", error);
      if (prevTeams !== null) setCustomAssignments((prev) => prev.map((a) => a.id === id ? { ...a, teams: prevTeams } : a));
      notify(`Couldn't save team change: ${error.message}`, "error");
    }
  }, [notify]);

  const deleteCustomAssignment = useCallback(async (id) => {
    const { error } = await supabase.from("custom_assignments").delete().eq("id", id);
    if (error) {
      console.error("Failed to delete custom plan:", error);
      notify(`Couldn't delete plan: ${error.message}`, "error");
      return;
    }
    setCustomAssignments((prev) => prev.filter((a) => a.id !== id));
    notify("Plan deleted.", "ok");
  }, [notify]);

  const exportCustomAssignment = useCallback((assignment) => {
    const rows = [];
    (assignment.teams || []).forEach((team) => {
      rows.push([team.name || "Team"]);
      rows.push(["Rally lead", members.find((m) => m.id === team.rallyLeadId)?.name || ""]);
      rows.push(["Rally heroes / ratio", team.rallyNotes || ""]);
      rows.push(["Joiner heroes / ratio", team.joinerNotes || ""]);
      rows.push(["Members", ...(team.memberIds || []).map((id) => members.find((m) => m.id === id)?.name || "")]);
      rows.push([]);
    });
    const ws = XLSX.utils.aoa_to_sheet(rows.length ? rows : [["No teams added yet"]]);
    ws["!cols"] = [{ wch: 20 }, { wch: 20 }, { wch: 20 }, { wch: 20 }, { wch: 20 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Teams");
    XLSX.writeFile(wb, `${(assignment.name || "custom-event").replace(/[^a-z0-9]+/gi, "-")}.xlsx`);
  }, [members]);

  const upsertParticipation = useCallback(async (eventId, memberId, patch) => {
    const existing = participation.find((p) => p.eventId === eventId && p.memberId === memberId);
    const merged = existing ? { ...existing, ...patch } : { eventId, memberId, signedUp: false, attended: false, durationStatus: "full", role: "joiner", score: "", note: "", ...patch };
    const { data, error } = await supabase.from("participation").upsert(partToRow(merged), { onConflict: "event_id,member_id" }).select().single();
    if (error) {
      console.error("Failed to save participation:", error);
      notify(`Couldn't save attendance update: ${error.message}`, "error");
      return;
    }
    const saved = data ? rowToPart(data) : merged;
    setParticipation((prev) => existing ? prev.map((p) => p === existing ? saved : p) : [...prev, saved]);
  }, [participation, notify]);
  const toggleSignUp = useCallback((eventId, memberId, v) => upsertParticipation(eventId, memberId, { signedUp: v }), [upsertParticipation]);
  const toggleAttend = useCallback((eventId, memberId, v) => upsertParticipation(eventId, memberId, { attended: v, durationStatus: v ? undefined : "full" }), [upsertParticipation]);
  const setDuration = useCallback((eventId, memberId, status) => upsertParticipation(eventId, memberId, { durationStatus: status }), [upsertParticipation]);
  const setScore = useCallback((eventId, memberId, score) => upsertParticipation(eventId, memberId, { score }), [upsertParticipation]);
  const setNote = useCallback((eventId, memberId, note) => upsertParticipation(eventId, memberId, { note }), [upsertParticipation]);
  const setRole = useCallback((eventId, memberId, role) => upsertParticipation(eventId, memberId, { role }), [upsertParticipation]);
  const importFromPlan = useCallback(async (event, plan) => {
    const rosterIds = new Set(members.map((m) => m.id));
    const memberIds = [...new Set(Object.values(plan.seats || {}).flat().filter(Boolean))].filter((id) => rosterIds.has(id));
    for (const memberId of memberIds) await toggleSignUp(event.id, memberId, true);
  }, [toggleSignUp, members]);

  const roster = members.filter((m) => m.status !== "left");
  const leaverCount = members.filter((m) => m.status === "left").length;

  const exportExcel = useCallback(() => {
    const wsMembers = XLSX.utils.json_to_sheet(members.map((m) => ({
      Name: m.name, "Game ID": m.gameId || "", Rank: m.rank, "Custom role": m.customRole || "", Status: m.status,
      "Join date": m.joinDate || "", "Left date": m.leftDate || "",
      Tenure: formatTenure(m.joinDate, m.leftDate || null), Notes: m.notes || "",
    })));
    const growthRows = growth.map((g) => {
      const m = members.find((x) => x.id === g.memberId);
      const c = (k) => g.classes?.[k] || EMPTY_CLASS;
      return {
        Member: m ? m.name : g.memberId, Power: g.power, "Previous power": g.previousPower, "Furnace level": g.furnaceLevel,
        "Infantry tier": c("infantry").troopTier, "Infantry FC level": c("infantry").fcTroopLevel, "Infantry T12 skills": c("infantry").t12Skills,
        "Marksman tier": c("marksman").troopTier, "Marksman FC level": c("marksman").fcTroopLevel, "Marksman T12 skills": c("marksman").t12Skills,
        "Lancer tier": c("lancer").troopTier, "Lancer FC level": c("lancer").fcTroopLevel, "Lancer T12 skills": c("lancer").t12Skills,
        "Labyrinth score": g.labyrinthScore, "Labyrinth rank": labyrinthRanks[g.memberId]?.rank ?? "",
        Updated: g.updatedDate,
      };
    });
    const wsGrowth = XLSX.utils.json_to_sheet(growthRows);
    const wsEvents = XLSX.utils.json_to_sheet(events.map((e) => ({ Date: e.date, Type: e.type, Name: e.name, Session: e.session || "", Mode: e.mode === "strategy" ? "Battle Record" : "Score Record" })));
    const partRows = participation.map((p) => {
      const ev = events.find((e) => e.id === p.eventId), m = members.find((x) => x.id === p.memberId);
      return {
        Event: ev ? ev.name : p.eventId, Date: ev ? ev.date : "", Member: m ? m.name : p.memberId,
        "Signed up": p.signedUp ? "Yes" : "No", Attended: p.attended ? "Yes" : "No",
        Role: usesRoles(ev?.type) ? (p.role === "sub" ? "Sub" : "Joiner") : "",
        "Duration": p.attended && !(usesRoles(ev?.type) && p.role === "sub") ? DURATION_LABELS[p.durationStatus || "full"] : "",
        Score: p.score, Strategy: p.strategy ? (STRATEGY_LABELS[p.strategy] || p.strategy) : "", Notes: p.note || "",
      };
    });
    const wsPart = XLSX.utils.json_to_sheet(partRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsMembers, "Roster");
    XLSX.utils.book_append_sheet(wb, wsGrowth, "Player Data");
    XLSX.utils.book_append_sheet(wb, wsEvents, "Events");
    XLSX.utils.book_append_sheet(wb, wsPart, "Participation");
    XLSX.writeFile(wb, `${(config.allianceName || "alliance").replace(/[^a-z0-9]+/gi, "-")}-export.xlsx`);
  }, [members, growth, events, participation, config, labyrinthRanks]);

  const exportSummary = useCallback(() => {
    const activeMembers = members.filter((m) => m.status !== "left");
    const leaverCount = members.length - activeMembers.length;
    const growthByMember = {}; growth.forEach((g) => { growthByMember[g.memberId] = g; });
    const roleCounts = {};
    activeMembers.forEach((m) => { splitRoles(m.customRole).forEach((r) => { roleCounts[r] = (roleCounts[r] || 0) + 1; }); });
    const roleRows = Object.entries(roleCounts).sort((a, b) => b[1] - a[1]);

    const rel = computeReliability(participation, events, todayStr());
    const nameOf = (id) => members.find((m) => m.id === id)?.name || id;
    const topAttendees = Object.entries(rel).map(([id, r]) => ({ name: nameOf(id), n: r.attended })).filter((r) => r.n > 0).sort((a, b) => b.n - a.n).slice(0, 10);
    const trendWord = { worsening: "Worsening", improving: "Improving", steady: "Steady" };
    const flaggedRows = Object.entries(rel).filter(([id, r]) => r.flagged && activeMembers.some((m) => m.id === id))
      .sort((a, b) => b[1].recent.rate - a[1].recent.rate)
      .map(([id, r]) => [nameOf(id), breakdownParts(r.recent).join(" · "), `${Math.round(r.recent.rate * 100)}%`, `${Math.round(r.all.rate * 100)}%`, r.trendVisible ? trendWord[r.trend] : "—"]);

    const bucketOf = (cls) => {
      if (!cls) return "Not set";
      if (cls.fcTroopLevel) return "FC troops";
      if (cls.troopTier === "T12") return "T12";
      if (["T7", "T8", "T9", "T10", "T11"].includes(cls.troopTier)) return "T7\u2013T11";
      if (["T1", "T2", "T3", "T4", "T5", "T6"].includes(cls.troopTier)) return "T1\u2013T6";
      return "Not set";
    };
    const bucketOrder = ["Not set", "T1\u2013T6", "T7\u2013T11", "T12", "FC troops"];
    const tierRows = bucketOrder.map((b) => {
      const row = { Bucket: b, Infantry: 0, Marksman: 0, Lancer: 0 };
      activeMembers.forEach((m) => {
        const g = growthByMember[m.id];
        row.Infantry += bucketOf(g?.classes?.infantry) === b ? 1 : 0;
        row.Marksman += bucketOf(g?.classes?.marksman) === b ? 1 : 0;
        row.Lancer += bucketOf(g?.classes?.lancer) === b ? 1 : 0;
      });
      return row;
    });

    const exportFinalSet = attendedEventIds(participation);
    const recentEvents = [...events].filter((e) => isEventFinal(e, todayStr(), exportFinalSet)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map((ev) => {
      const rows = participation.filter((p) => p.eventId === ev.id);
      const signed = rows.filter((p) => p.signedUp).length;
      const attended = rows.filter((p) => p.attended).length;
      const rate = signed > 0 ? Math.round((attended / signed) * 100) : 0;
      return { Date: ev.date, Event: ev.name + (ev.session ? ` (${ev.session})` : ""), "Signed up": signed, Attended: attended, "Show-up rate %": rate };
    });

    const aoa = [
      [`${config.allianceName || "Alliance"} — Summary Report`],
      [`Generated ${todayStr()}${config.leaderName ? ` · Led by ${config.leaderName}` : ""}`],
      [],
      ["Alliance snapshot"],
      ["Total members", activeMembers.length],
      ["Total events logged", events.length],
      ["Leavers on file", leaverCount],
      [],
      ["Custom roles"],
      ...(roleRows.length ? roleRows.map(([role, n]) => [role, n]) : [["No custom roles assigned yet"]]),
      [],
      ["Most reliable attendees (events attended)"],
      ...(topAttendees.length ? topAttendees.map((r) => [r.name, r.n]) : [["No attendance logged yet"]]),
      [],
      ["Unreliable Attendance (flagged: 2+ incidents and 50%+ of points lost over the last 5 sign-ups)"],
      ["Member", "Breakdown (recent)", "Recent rate", "All-time rate", "Trend"],
      ...(flaggedRows.length ? flaggedRows : [["No members currently flagged"]]),
      [],
      ["Troop tier spread (active roster)"],
      ["Bucket", "Infantry", "Marksman", "Lancer"],
      ...tierRows.map((r) => [r.Bucket, r.Infantry, r.Marksman, r.Lancer]),
      [],
      ["Recent event show-up rate"],
      ["Date", "Event", "Signed up", "Attended", "Show-up rate %"],
      ...(recentEvents.length ? recentEvents.map((r) => [r.Date, r.Event, r["Signed up"], r.Attended, r["Show-up rate %"]]) : [["No events logged yet"]]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 30 }, { wch: 34 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Summary");
    XLSX.writeFile(wb, `${(config.allianceName || "alliance").replace(/[^a-z0-9]+/gi, "-")}-summary.xlsx`);
  }, [members, growth, events, participation, config]);

  const exportBackup = useCallback(() => {
    const payload = {
      config,
      members,
      growth,
      events,
      participation,
      canyonAssignments,
      foundryAssignments,
      customAssignments,
      exportedAt: new Date().toISOString(),
      version: 2,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${(config.allianceName || "alliance").replace(/[^a-z0-9]+/gi, "-")}-backup.json`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify("Full JSON backup downloaded.", "ok");
  }, [config, members, growth, events, participation, canyonAssignments, foundryAssignments, customAssignments, notify]);

  const importBackup = useCallback(async (file) => {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.members)) throw new Error("Invalid backup file");
    const oldMembers = data.members || [];
    const oldGrowth = data.growth || [];
    const oldEvents = data.events || [];
    const oldPart = data.participation || [];
    const oldCanyon = data.canyonAssignments || [];
    const oldFoundry = data.foundryAssignments || [];
    const oldCustom = data.customAssignments || [];
    const cfg = data.config || config;

    const remapSeatMap = (seats, memberMap) => {
      const next = {};
      Object.entries(seats || {}).forEach(([k, arr]) => {
        next[k] = Array.isArray(arr) ? arr.map((v) => (v && memberMap[v] ? memberMap[v] : v)) : arr;
      });
      return next;
    };

    // Wipe existing data (participation/growth first, they reference members & events).
    for (const [table, col] of [
      ["participation", "id"],
      ["growth", "member_id"],
      ["events", "id"],
      ["canyon_assignments", "id"],
      ["foundry_assignments", "id"],
      ["custom_assignments", "id"],
      ["members", "id"],
    ]) {
      const { error } = await supabase.from(table).delete().not(col, "is", null);
      if (error) throw new Error(`Failed clearing ${table}: ${error.message}`);
    }

    // Re-insert members first so every downstream table gets remapped to fresh Postgres UUIDs.
    const memberIdMap = {}, canyonIdMap = {}, foundryIdMap = {}, eventIdMap = {};
    for (const m of oldMembers) {
      const { data: row, error } = await supabase.from("members").insert(memberToRow(m)).select().single();
      if (error || !row) throw new Error(`Failed restoring member "${m.name || ""}": ${error?.message || "unknown error"}`);
      memberIdMap[m.id] = row.id;
    }
    for (const c of oldCanyon) {
      const remapped = { ...c, seats: remapSeatMap(c.seats, memberIdMap) };
      const { data: row, error } = await supabase.from("canyon_assignments").insert(canyonToRow(remapped)).select().single();
      if (error || !row) throw new Error(`Failed restoring canyon plan "${c.name || ""}": ${error?.message || "unknown error"}`);
      canyonIdMap[c.id] = row.id;
    }
    for (const f of oldFoundry) {
      const remapped = { ...f, seats: remapSeatMap(f.seats, memberIdMap) };
      const { data: row, error } = await supabase.from("foundry_assignments").insert(foundryToRow(remapped)).select().single();
      if (error || !row) throw new Error(`Failed restoring foundry plan "${f.name || ""}": ${error?.message || "unknown error"}`);
      foundryIdMap[f.id] = row.id;
    }
    for (const cu of oldCustom) {
      const remappedTeams = (cu.teams || []).map((t) => ({
        ...t,
        rallyLeadId: t.rallyLeadId && memberIdMap[t.rallyLeadId] ? memberIdMap[t.rallyLeadId] : (t.rallyLeadId || ""),
        memberIds: (t.memberIds || []).map((id) => memberIdMap[id] || id),
      }));
      const { error } = await supabase.from("custom_assignments").insert(customToRow({ ...cu, teams: remappedTeams }));
      if (error) throw new Error(`Failed restoring custom plan "${cu.name || ""}": ${error.message}`);
    }
    for (const e of oldEvents) {
      let nextLinkedId = null;
      if (e.linkedType === "canyon" && e.linkedId) nextLinkedId = canyonIdMap[e.linkedId] || null;
      else if (e.linkedType === "foundry" && e.linkedId) nextLinkedId = foundryIdMap[e.linkedId] || null;
      const nextLinkedType = nextLinkedId ? e.linkedType : "";
      const { data: row, error } = await supabase.from("events").insert(eventToRow({ ...e, linkedType: nextLinkedType, linkedId: nextLinkedId || "" })).select().single();
      if (error || !row) throw new Error(`Failed restoring event "${e.name || ""}": ${error?.message || "unknown error"}`);
      eventIdMap[e.id] = row.id;
    }
    for (const g of oldGrowth) {
      const newMemberId = memberIdMap[g.memberId];
      if (!newMemberId) continue;
      const { error } = await supabase.from("growth").insert(growthPayload({ ...g, memberId: newMemberId }));
      if (error) throw new Error(`Failed restoring growth data: ${error.message}`);
    }
    for (const p of oldPart) {
      const newEventId = eventIdMap[p.eventId], newMemberId = memberIdMap[p.memberId];
      if (!newEventId || !newMemberId) continue;
      const { error } = await supabase.from("participation").insert(partToRow({ ...p, eventId: newEventId, memberId: newMemberId }));
      if (error) throw new Error(`Failed restoring participation: ${error.message}`);
    }
    const { error: cfgErr } = await supabase.from("settings").update({
      alliance_name: cfg.allianceName,
      leader_name: cfg.leaderName,
      inactivity_days: cfg.inactivityDays,
      leaver_retention_days: cfg.leaverRetentionDays,
      rank_labels: cfg.rankLabels || {},
    }).eq("id", 1);
    if (cfgErr) throw new Error(`Failed restoring settings: ${cfgErr.message}`);

    const fresh = await fetchAllData();
    setConfig(fresh.config);
    setMembers(fresh.members);
    setGrowth(fresh.growth);
    setEvents(fresh.events);
    setParticipation(fresh.participation);
    setCanyonAssignments(fresh.canyonAssignments);
    setFoundryAssignments(fresh.foundryAssignments);
    setCustomAssignments(fresh.customAssignments);
    notify("Backup restored cleanly.", "ok");
  }, [config, notify]);

  if (session === undefined) {
    return <div className="wsc" style={{ alignItems: "center", justifyContent: "center", minHeight: 300 }}><style>{STYLE}</style><div style={{ color: "var(--steel)", fontSize: 14 }}>Loading…</div></div>;
  }
  if (!session) return <Login />;
  if (loading) return <div className="wsc" style={{ alignItems: "center", justifyContent: "center", minHeight: 300 }}><style>{STYLE}</style><div style={{ color: "var(--steel)", fontSize: 14 }}>Loading alliance data…</div></div>;
  if (loadError) return (
    <div className="wsc" style={{ alignItems: "center", justifyContent: "center", minHeight: 300 }}>
      <style>{STYLE}</style>
      <div style={{ textAlign: "center", maxWidth: 320 }}>
        <div style={{ color: "var(--danger)", fontSize: 14, marginBottom: 12 }}>{loadError}</div>
        <button className="wsc-btn wsc-btn-primary" onClick={() => window.location.reload()}>Retry</button>
      </div>
    </div>
  );

  return (
    <ReliabilityContext.Provider value={reliability}>
    <LabyrinthContext.Provider value={labyrinthRanks}>
    <div className="wsc">
      <style>{STYLE}</style>
      <Sidebar tab={tab} setTab={setTab} allianceName={config.allianceName} leaderName={config.leaderName} leaverCount={leaverCount} />
      <div className="wsc-main">
        <div className="wsc-topbar">
          <div>
            <div className="wsc-brand-mobile"><Snowflake size={12} />{config.allianceName || "Alliance"}</div>
            <div className="wsc-title">
              {tab === "dashboard" && "Dashboard"}{tab === "roster" && "Roster"}{tab === "leavers" && "Leavers"}
              {tab === "growth" && "Player Data"}{tab === "events" && "Events"}{tab === "assignments" && "Assignments"}
            </div>
            <div className="wsc-title-sub">{roster.length} members tracked{leaverCount > 0 ? ` · ${leaverCount} former` : ""}</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {tab === "dashboard" && <button className="wsc-btn wsc-btn-icon" onClick={() => setShowConfig(true)} aria-label="Settings"><Settings size={15} /></button>}
            {tab === "roster" && <button className="wsc-btn wsc-btn-primary" onClick={() => setShowAddMember(true)}><Plus size={13} /> Add member</button>}
            {tab === "growth" && <button className="wsc-btn" onClick={() => setShowImport(true)} disabled={roster.length === 0} style={{ opacity: roster.length === 0 ? 0.5 : 1 }}><Upload size={13} /> Import from tracker</button>}
            {tab === "growth" && <button className="wsc-btn wsc-btn-primary" onClick={() => openGrowthFor(null)} disabled={roster.length === 0} style={{ opacity: roster.length === 0 ? 0.5 : 1 }}><Plus size={13} /> Log data</button>}
            {tab === "events" && <button className="wsc-btn wsc-btn-primary" onClick={() => setShowAddEvent(true)}><Plus size={13} /> Add event</button>}
            <button className="wsc-btn wsc-btn-icon" onClick={() => supabase.auth.signOut()} aria-label="Sign out" title="Sign out"><LogOut size={15} /></button>
          </div>
        </div>
        <div className="wsc-body wsc-scroll">
          {tab === "dashboard" && <Dashboard members={members} growth={growth} events={events} participation={participation} config={config} reliability={reliability} />}
          {tab === "roster" && <RosterTab members={members} growth={growth} lastActivityByMember={lastActivityByMember} rankLabels={config.rankLabels} onEdit={(m) => setMemberModal(m)} onBulkLeave={bulkMarkLeft} />}
          {tab === "leavers" && <LeaversTab members={members} retentionDays={config.leaverRetentionDays ?? 90} rankLabels={config.rankLabels} onReactivate={reactivateMember} onPurgeNow={deleteMember} onEdit={(m) => setMemberModal(m)} />}
          {tab === "growth" && <GrowthTab members={roster} growth={growth} reliability={reliability} onEditMember={openGrowthFor} />}
          {tab === "events" && <EventsTab events={events} members={members} participation={participation} onOpenEvent={(ev) => setOpenEvent(ev)} />}
          {tab === "assignments" && <AssignmentsTab
            canyonAssignments={canyonAssignments} foundryAssignments={foundryAssignments} customAssignments={customAssignments}
            events={events} participation={participation} onAddSignUp={(evId, mId) => toggleSignUp(evId, mId, true)}
            openRequest={openPlanRequest} onOpenRequestHandled={() => setOpenPlanRequest(null)}
            members={members} growth={growth}
            onCreateCanyon={createCanyonAssignment} onChangeCanyonSeats={changeCanyonSeats} onExportCanyon={exportCanyonAssignment} onDeleteCanyon={deleteCanyonAssignment}
            onCreateFoundry={createFoundryAssignment} onChangeFoundrySeats={changeFoundrySeats} onExportFoundry={exportFoundryAssignment} onDeleteFoundry={deleteFoundryAssignment}
            onCreateCustom={createCustomAssignment} onChangeCustomTeams={changeCustomTeams} onExportCustom={exportCustomAssignment} onDeleteCustom={deleteCustomAssignment} />}
        </div>
      </div>
      <BottomNav tab={tab} setTab={setTab} leaverCount={leaverCount} />
      {showConfig && <ConfigModal config={config} onClose={() => setShowConfig(false)} onSave={saveConfig}
        onExportExcel={exportExcel} onExportSummary={exportSummary} onExportBackup={exportBackup} onImportBackup={importBackup} />}
      {(showAddMember || memberModal) && <MemberModal member={memberModal} onClose={() => { setShowAddMember(false); setMemberModal(null); }} onSave={saveMember} onDelete={deleteMember} />}
      {showImport && <TrackerImportModal members={members} growth={growth} onApply={applyTrackerImport} onUndo={undoTrackerImport} onExportBackup={exportBackup} onClose={() => setShowImport(false)} />}
      {showLogGrowth && <LogGrowthModal members={roster} profiles={growth} initialMemberId={growthPreset} onClose={() => { setShowLogGrowth(false); setGrowthPreset(null); }} onSave={saveGrowth} />}
      {showAddEvent && <EventModal onClose={() => setShowAddEvent(false)} onSave={addEvent} canyonAssignments={canyonAssignments} foundryAssignments={foundryAssignments} />}
      {openEvent && <EventDetail event={events.find((e) => e.id === openEvent.id) || openEvent} members={members} participation={participation} canyonAssignments={canyonAssignments} foundryAssignments={foundryAssignments} onClose={() => setOpenEvent(null)} onDelete={deleteEvent} onToggleSignUp={toggleSignUp} onToggleAttend={toggleAttend} onSetDuration={setDuration} onScore={setScore} onNote={setNote} onSetRole={setRole} onImportFromPlan={importFromPlan} onCreatePlan={createPlanFromEvent} onOpenPlan={openPlan} />}
      {toasts.length > 0 && (
        <div className="wsc-toast-wrap" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`wsc-toast ${t.tone === "error" ? "wsc-toast-err" : t.tone === "ok" ? "wsc-toast-ok" : ""}`} onClick={() => dismissToast(t.id)}>
              <span>{t.message}</span>
              <X size={13} color="var(--steel-dim)" />
            </div>
          ))}
        </div>
      )}
    </div>
    </LabyrinthContext.Provider>
    </ReliabilityContext.Provider>
  );
}
