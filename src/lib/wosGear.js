import { computeCombatPower } from "./wosSync.js";

/**
 * Authentic Whiteout Survival slot & tier mappers.
 * Whiteout Stats API sometimes returns generic / Kingshot slot labels.
 */
const HERO_GEAR_SLOT_MAP = {
  helmet: { label: "Goggles", short: "Gog" },
  goggles: { label: "Goggles", short: "Gog" },
  gloves: { label: "Gauntlets", short: "Gau" },
  gauntlets: { label: "Gauntlets", short: "Gau" },
  armor: { label: "Belt", short: "Belt" },
  belt: { label: "Belt", short: "Belt" },
  boots: { label: "Boots", short: "Boot" },
};

const CHIEF_GEAR_SLOT_MAP = {
  helmet: "Cap",
  cap: "Cap",
  charm: "Watch",
  watch: "Watch",
  chest: "Coat",
  coat: "Coat",
  legs: "Pants",
  pants: "Pants",
  accessory: "Ring",
  ring: "Ring",
  weapon: "Cudgel",
  cudgel: "Cudgel",
};

export function wosHeroGearSlot(slot, gearName = "") {
  const raw = String(slot || "").trim();
  const key = raw.toLowerCase();
  if (HERO_GEAR_SLOT_MAP[key]) return HERO_GEAR_SLOT_MAP[key];
  const nameLower = String(gearName || "").toLowerCase();
  if (nameLower.includes("goggle")) return { label: "Goggles", short: "Gog" };
  if (nameLower.includes("gauntlet")) return { label: "Gauntlets", short: "Gau" };
  if (nameLower.includes("belt")) return { label: "Belt", short: "Belt" };
  if (nameLower.includes("boot")) return { label: "Boots", short: "Boot" };
  return { label: raw || "Gear", short: (raw || "Gear").slice(0, 4) };
}

export function wosChiefGearSlot(slot) {
  const raw = String(slot || "").trim();
  const key = raw.toLowerCase();
  return CHIEF_GEAR_SLOT_MAP[key] || raw || "Gear";
}

export function formatChiefGearTier(tier, star) {
  const hasTier = tier !== null && tier !== undefined && String(tier).trim() !== "";
  const tierText = hasTier
    ? /^\d+$/.test(String(tier).trim())
      ? `T${String(tier).trim()}`
      : String(tier).trim()
    : "T?";
  const starNum = Number(star);
  return Number.isFinite(starNum) && starNum > 0 ? `${tierText} · ${starNum}★` : tierText;
}

/**
 * Hero Gear 100→200 Empowerment Color Tiers (visible across Dark & Day themes).
 */
export const HERO_GEAR_TIERS = [
  {
    key: "mythic",
    label: "≤100 Mythic",
    short: "≤100",
    color: "var(--gear-mythic)",
    bg: "var(--gear-mythic-bg)",
    border: "var(--gear-mythic-border)",
  },
  {
    key: "red1",
    label: "101–119 Red",
    short: "101+",
    color: "var(--gear-red-1)",
    bg: "var(--gear-red-1-bg)",
    border: "var(--gear-red-1-border)",
  },
  {
    key: "red2",
    label: "120–139 (+20)",
    short: "120+",
    color: "var(--gear-red-2)",
    bg: "var(--gear-red-2-bg)",
    border: "var(--gear-red-2-border)",
  },
  {
    key: "red3",
    label: "140–159 (+40)",
    short: "140+",
    color: "var(--gear-red-3)",
    bg: "var(--gear-red-3-bg)",
    border: "var(--gear-red-3-border)",
  },
  {
    key: "red4",
    label: "160–179 (+60)",
    short: "160+",
    color: "var(--gear-red-4)",
    bg: "var(--gear-red-4-bg)",
    border: "var(--gear-red-4-border)",
  },
  {
    key: "red5",
    label: "180–199 (+80)",
    short: "180+",
    color: "var(--gear-red-5)",
    bg: "var(--gear-red-5-bg)",
    border: "var(--gear-red-5-border)",
  },
  {
    key: "max200",
    label: "200 MAX (+100)",
    short: "200",
    color: "var(--gear-red-max)",
    bg: "var(--gear-red-max-bg)",
    border: "var(--gear-red-max-border)",
  },
];

export function getHeroGearStyle(gear) {
  const level = Math.max(0, Math.floor(Number(gear?.enhancement_level ?? gear?.gear_level ?? 0) || 0));
  const qLabel = String(gear?.quality_label || "").toLowerCase();
  const isRed = Boolean(gear?.red || level > 100 || qLabel.includes("red"));

  if (level >= 200) {
    return {
      key: "max200",
      bracket: "200 MAX",
      level,
      isRed: true,
      isMax: true,
      color: "var(--gear-red-max)",
      bg: "var(--gear-red-max-bg)",
      border: "var(--gear-red-max-border)",
    };
  }
  if (level >= 180) {
    return {
      key: "red5",
      bracket: "Empowered +80",
      level,
      isRed: true,
      isMax: false,
      color: "var(--gear-red-5)",
      bg: "var(--gear-red-5-bg)",
      border: "var(--gear-red-5-border)",
    };
  }
  if (level >= 160) {
    return {
      key: "red4",
      bracket: "Empowered +60",
      level,
      isRed: true,
      isMax: false,
      color: "var(--gear-red-4)",
      bg: "var(--gear-red-4-bg)",
      border: "var(--gear-red-4-border)",
    };
  }
  if (level >= 140) {
    return {
      key: "red3",
      bracket: "Empowered +40",
      level,
      isRed: true,
      isMax: false,
      color: "var(--gear-red-3)",
      bg: "var(--gear-red-3-bg)",
      border: "var(--gear-red-3-border)",
    };
  }
  if (level >= 120) {
    return {
      key: "red2",
      bracket: "Empowered +20",
      level,
      isRed: true,
      isMax: false,
      color: "var(--gear-red-2)",
      bg: "var(--gear-red-2-bg)",
      border: "var(--gear-red-2-border)",
    };
  }
  if (isRed) {
    return {
      key: "red1",
      bracket: "Legendary Red",
      level,
      isRed: true,
      isMax: false,
      color: "var(--gear-red-1)",
      bg: "var(--gear-red-1-bg)",
      border: "var(--gear-red-1-border)",
    };
  }
  if (qLabel.includes("epic") || qLabel.includes("purple") || Number(gear?.quality) === 4) {
    return {
      key: "epic",
      bracket: "Epic",
      level,
      isRed: false,
      isMax: false,
      color: "var(--gear-epic)",
      bg: "var(--gear-epic-bg)",
      border: "var(--gear-epic-border)",
    };
  }
  if (qLabel.includes("blue") || qLabel.includes("rare") || Number(gear?.quality) === 3) {
    return {
      key: "rare",
      bracket: "Rare",
      level,
      isRed: false,
      isMax: false,
      color: "var(--gear-rare)",
      bg: "var(--gear-rare-bg)",
      border: "var(--gear-rare-border)",
    };
  }
  return {
    key: "mythic",
    bracket: "Mythic",
    level,
    isRed: false,
    isMax: false,
    color: "var(--gear-mythic)",
    bg: "var(--gear-mythic-bg)",
    border: "var(--gear-mythic-border)",
  };
}

/**
 * Summarizes Hero Gear empowerment progress across a member's top synced heroes.
 */
export function summarizeHeroGear(heroes) {
  const list = Array.isArray(heroes) ? heroes : [];
  const counts = { max200: 0, red5: 0, red4: 0, red3: 0, red2: 0, red1: 0, mythic: 0 };
  let totalPieces = 0;
  let redCount = 0;
  let enhSum = 0;
  let maxMastery = 0;
  let maxWidget = 0;
  let gearScore = 0;

  for (const h of list.slice(0, 5)) {
    const wLvl = Number(h?.exclusive_gear_level ?? h?.exclusive_gear?.level ?? 0) || 0;
    if (wLvl > maxWidget) maxWidget = wLvl;
    const gearArr = Array.isArray(h?.gear) ? h.gear : [];
    for (const g of gearArr) {
      totalPieces += 1;
      const st = getHeroGearStyle(g);
      if (counts[st.key] !== undefined) counts[st.key] += 1;
      if (st.isRed) redCount += 1;
      enhSum += st.level;
      const mLvl = Number(g?.refine_level ?? 0) || 0;
      if (mLvl > maxMastery) maxMastery = mLvl;
      gearScore += st.level + mLvl * 5 + (st.isMax ? 60 : st.isRed ? 20 : 0);
    }
    gearScore += wLvl * 15;
  }

  const tierOrder = ["max200", "red5", "red4", "red3", "red2", "red1", "mythic"];
  const topBracket = tierOrder.find((k) => counts[k] > 0) || (totalPieces > 0 ? "mythic" : null);

  return {
    totalPieces,
    redCount,
    max200Count: counts.max200,
    high160Count: counts.max200 + counts.red5 + counts.red4,
    counts,
    avgEnh: totalPieces > 0 ? Math.round(enhSum / totalPieces) : 0,
    maxMastery,
    maxWidget,
    topBracket,
    gearScore,
    topHeroes: list
      .slice(0, 3)
      .map((h) => String(h?.name || "").trim())
      .filter(Boolean),
  };
}

/**
 * Returns ISO Monday YYYY-MM-DD (UTC) for weekly snapshot deduplication.
 */
export function getWeekKey(date = new Date()) {
  const d = date instanceof Date ? new Date(date.getTime()) : new Date(date);
  if (Number.isNaN(d.getTime())) return getWeekKey(new Date());
  const utcDay = d.getUTCDay(); // 0=Sun..6=Sat
  const diff = utcDay === 0 ? -6 : 1 - utcDay;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

/**
 * Builds a compact weekly snapshot row ready for public.growth_snapshots.
 * Per-member metrics use short keys to stay well under ~10 KB/week.
 */
export function buildWeeklySnapshotRow({ members = [], growth = [], combatStats = [], date = new Date() }) {
  const active = (members || []).filter((m) => m && m.status !== "left");
  const growthById = Object.fromEntries((growth || []).map((g) => [g.memberId, g]));
  const combatById = Object.fromEntries((combatStats || []).map((c) => [c.memberId, c]));

  let totalPower = 0;
  let totalCombatPower = 0;
  let totalKills = 0;
  let fc10Count = 0;
  let t12Count = 0;
  const memberMetrics = {};

  for (const m of active) {
    const g = growthById[m.id];
    const c = combatById[m.id];
    const p = Math.round(Number(g?.power || 0) || 0);
    const cp = Math.round(computeCombatPower(c?.powerStats));
    const k = Math.round(Number(c?.kills || 0) || 0);
    const isFc10 = String(g?.furnaceLevel || "").toUpperCase() === "FC10";
    const cls = g?.classes || {};
    const hasT12 = ["infantry", "lancer", "marksman"].some((key) => cls[key]?.troopTier === "T12");
    const gearSummary = summarizeHeroGear(c?.heroes);

    totalPower += p;
    totalCombatPower += cp;
    totalKills += k;
    if (isFc10) fc10Count += 1;
    if (hasT12) t12Count += 1;

    memberMetrics[m.id] = {
      p,
      cp,
      k,
      ...(isFc10 ? { f: 1 } : {}),
      ...(hasT12 ? { t12: 1 } : {}),
      ...(gearSummary.max200Count > 0 ? { g200: gearSummary.max200Count } : {}),
    };
  }

  return {
    weekKey: getWeekKey(date),
    capturedAt: (date instanceof Date ? date : new Date(date)).toISOString(),
    memberCount: active.length,
    totalPower,
    totalCombatPower,
    totalKills,
    fc10Count,
    t12Count,
    memberMetrics,
  };
}

/**
 * Computes a member's growth delta comparing the earliest vs latest snapshot that includes them.
 * Returns null if fewer than 2 snapshots contain the member.
 */
export function computeMemberGrowthDelta(memberId, snapshots = []) {
  if (!memberId || !Array.isArray(snapshots) || snapshots.length < 2) return null;
  const sorted = [...snapshots].sort((a, b) => String(a.weekKey || "").localeCompare(String(b.weekKey || "")));
  const withMember = sorted.filter((s) => s?.memberMetrics && s.memberMetrics[memberId]);
  if (withMember.length < 2) return null;

  const first = withMember[0];
  const last = withMember[withMember.length - 1];
  const prev = first.memberMetrics[memberId] || {};
  const curr = last.memberMetrics[memberId] || {};

  const prevCp = Number(prev.cp || 0);
  const currCp = Number(curr.cp || 0);
  const prevKills = Number(prev.k || 0);
  const currKills = Number(curr.k || 0);
  const prevPower = Number(prev.p || 0);
  const currPower = Number(curr.p || 0);

  return {
    fromDate: first.weekKey,
    toDate: last.weekKey,
    weeks: withMember.length - 1,
    prevCp,
    currCp,
    cpDelta: currCp - prevCp,
    prevKills,
    currKills,
    killsDelta: currKills - prevKills,
    prevPower,
    currPower,
    powerDelta: currPower - prevPower,
    newFc10: Boolean(!prev.f && curr.f),
    newT12: Boolean(!prev.t12 && curr.t12),
    newG200: Math.max(0, Number(curr.g200 || 0) - Number(prev.g200 || 0)),
  };
}

function escapeCsvCell(value) {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Parses single or multi-line / comma-separated external Game ID inputs.
 * Supports: "12345678", "12345678, FarmAlt", "12345678 - Alt2", "12345678\tAlt3", or "12345678 87654321".
 */
export function parseExternalPlayerInput(rawText, defaultState = "713") {
  const cleanState = String(defaultState || "713").trim() || "713";
  const seen = new Set();
  const out = [];
  const lines = String(rawText || "").split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Check "ID, Name" / "ID - Name" / "ID\tName" where the part after delimiter is NOT just another numeric ID
    const labeledMatch = line.match(/^(\d{4,15})\s*[,;\t\-–—]\s*(.+)$/);
    if (labeledMatch) {
      const id = labeledMatch[1];
      const rest = labeledMatch[2].trim();
      const allNumericIds = rest
        .split(/[\s,;]+/)
        .filter(Boolean)
        .every((tok) => /^\d{4,15}$/.test(tok));
      if (!allNumericIds) {
        if (!seen.has(id)) {
          seen.add(id);
          out.push({ gameId: id, name: rest, state: cleanState });
        }
        continue;
      }
    }

    // Otherwise extract all valid numeric IDs separated by commas, semicolons, or whitespace
    const tokens = line.split(/[\s,;]+/).filter(Boolean);
    for (const tok of tokens) {
      if (/^\d{4,15}$/.test(tok) && !seen.has(tok)) {
        seen.add(tok);
        out.push({ gameId: tok, name: "", state: cleanState });
      }
    }
  }
  return out;
}

/**
 * Merges incoming extra bot player entries into an existing externalRoster array,
 * deduplicating by trimmed numeric Game ID and preserving existing fields when omitted.
 */
export function mergeExternalRoster(
  existingList = [],
  incomingList = [],
  { activeGameIds = null, defaultState = "713", nowIso = new Date().toISOString() } = {}
) {
  const cleanDefaultState = String(defaultState || "713").trim() || "713";
  const map = new Map();
  for (const raw of Array.isArray(existingList) ? existingList : []) {
    const gid = String(raw?.gameId ?? "").trim();
    if (!gid) continue;
    map.set(gid, { ...raw, gameId: gid });
  }

  let added = 0;
  let updated = 0;
  const skippedActive = [];

  for (const raw of Array.isArray(incomingList) ? incomingList : []) {
    const gid = String(raw?.gameId ?? "").trim();
    if (!/^\d{4,15}$/.test(gid)) continue;
    if (activeGameIds && activeGameIds.has(gid)) {
      skippedActive.push(gid);
      continue;
    }
    const prev = map.get(gid) || null;
    const hasFreshLookup = Boolean(
      raw?.allianceAbbr !== undefined ||
      raw?.allianceName !== undefined ||
      (raw?.state !== undefined && raw?.state !== null && String(raw.state).trim() !== "") ||
      raw?.furnaceLevel ||
      raw?.power
    );
    const nextPower =
      raw?.power !== undefined && raw?.power !== null && Number.isFinite(Number(raw.power)) && Number(raw.power) > 0
        ? Math.round(Number(raw.power))
        : Number.isFinite(Number(prev?.power)) && Number(prev?.power) > 0
          ? Math.round(Number(prev.power))
          : 0;
    const nextState =
      raw?.state !== undefined && raw?.state !== null && String(raw.state).trim() !== ""
        ? String(raw.state).trim()
        : prev?.state !== undefined && prev?.state !== null && String(prev.state).trim() !== ""
          ? String(prev.state).trim()
          : cleanDefaultState;

    const next = {
      gameId: gid,
      name: String(raw?.name ?? "").trim() || String(prev?.name ?? "").trim() || "",
      state: nextState,
      allianceAbbr:
        raw?.allianceAbbr !== undefined
          ? String(raw.allianceAbbr ?? "").trim()
          : String(prev?.allianceAbbr ?? "").trim(),
      allianceName:
        raw?.allianceName !== undefined
          ? String(raw.allianceName ?? "").trim()
          : String(prev?.allianceName ?? "").trim(),
      furnaceLevel: String(raw?.furnaceLevel ?? "").trim() || String(prev?.furnaceLevel ?? "").trim() || "",
      power: nextPower,
      note: raw?.note !== undefined ? String(raw.note ?? "") : String(prev?.note ?? ""),
      addedAt: prev?.addedAt || raw?.addedAt || nowIso,
      updatedAt: hasFreshLookup ? (raw?.updatedAt || nowIso) : (prev?.updatedAt || raw?.updatedAt || nowIso),
    };
    if (prev) updated += 1;
    else added += 1;
    map.set(gid, next);
  }

  return { list: [...map.values()], added, updated, skippedActive };
}

/**
 * Builds an RFC-4180 UTF-8 CSV of active members with non-empty Game IDs.
 * Optionally appends deduplicated non-alliance externalPlayers (skipping IDs already in active members).
 * Columns: ID,Name,FC Level,State,Power,Combat Power
 */
export function buildRosterCsv({
  members = [],
  growth = [],
  combatPowerMap = {},
  stateId = "713",
  externalPlayers = [],
} = {}) {
  const growthById = Object.fromEntries((growth || []).map((g) => [g.memberId, g]));
  const cleanState = String(stateId || "713").trim();
  const seenIds = new Set();

  const formatFc = (raw) => {
    const rawFc = String(raw || "").trim();
    const fcMatch = rawFc.toUpperCase().match(/^FC\s*(\d+)$/);
    return fcMatch ? `FC ${fcMatch[1]}` : rawFc;
  };

  const rows = (members || [])
    .filter((m) => m && m.status !== "left" && String(m.gameId || "").trim() !== "")
    .map((m) => {
      const id = String(m.gameId).trim();
      seenIds.add(id);
      const g = growthById[m.id];
      const power = Math.max(0, Math.round(Number(g?.power || 0) || 0));
      const combatPower = Math.max(0, Math.round(Number(combatPowerMap?.[m.id] || 0) || 0));
      return {
        id,
        name: String(m.name || ""),
        fcLevel: formatFc(g?.furnaceLevel),
        state: cleanState,
        power,
        combatPower,
      };
    })
    .sort((a, b) => b.power - a.power || a.name.localeCompare(b.name));

  const extRows = [];
  for (const ext of Array.isArray(externalPlayers) ? externalPlayers : []) {
    const id = String(ext?.gameId || "").trim();
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    extRows.push({
      id,
      name: String(ext?.name || "").trim() || `Player ${id}`,
      fcLevel: formatFc(ext?.furnaceLevel),
      state: String(ext?.state || cleanState).trim() || cleanState,
      power: Math.max(0, Math.round(Number(ext?.power || 0) || 0)),
      combatPower: 0,
    });
  }
  extRows.sort((a, b) => b.power - a.power || a.name.localeCompare(b.name));

  const lines = ["ID,Name,FC Level,State,Power,Combat Power"];
  for (const r of [...rows, ...extRows]) {
    lines.push(
      [r.id, r.name, r.fcLevel, r.state, r.power, r.combatPower].map(escapeCsvCell).join(",")
    );
  }
  return { csv: `${lines.join("\r\n")}\r\n`, count: rows.length + extRows.length };
}
