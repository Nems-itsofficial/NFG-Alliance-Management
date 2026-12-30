import { supabase } from "../supabaseClient.js";
import { EMPTY_CLASS } from "./constants.js";
import { nameSimilarity, normName } from "./trackerParser.js";

export function maskWosApiKey(key) {
  const s = String(key || "").trim();
  if (!s) return "";
  if (s.length <= 12) return "wos_••••";
  return `${s.slice(0, 8)}…${s.slice(-4)}`;
}

/**
 * Converts Whiteout Stats numeric furnace_level (1..30 = F1..F30, 35..80 = FC1..FC10)
 * or string labels into Alliance Command furnace strings.
 */
export function decodeFurnaceLevel(raw) {
  if (raw === null || raw === undefined || raw === "") return "";
  if (typeof raw === "string") {
    const s = raw.trim().toUpperCase();
    if (/^(F\d{1,2}|FC\d{1,2})$/.test(s)) return s;
    const n = Number(s);
    if (!Number.isFinite(n)) return "";
    raw = n;
  }
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n <= 34) return `F${Math.min(30, n)}`;
  return `FC${Math.min(10, Math.floor((n - 30) / 5))}`;
}

/**
 * Maps API troops array into Alliance Command classes while preserving:
 * - existing manual T12 skills (API does not expose them)
 * - existing tier/FC levels when API returns an empty troops list
 */
export function decodeWosTroops(troopsArr, existingClasses = {}) {
  const out = {
    infantry: { ...EMPTY_CLASS, ...(existingClasses?.infantry || {}) },
    lancer: { ...EMPTY_CLASS, ...(existingClasses?.lancer || {}) },
    marksman: { ...EMPTY_CLASS, ...(existingClasses?.marksman || {}) },
  };
  if (!Array.isArray(troopsArr) || troopsArr.length === 0) {
    return out;
  }
  for (const t of troopsArr) {
    const key = String(t?.type || "").toLowerCase();
    if (!out[key]) continue;
    const tierNum = Number(t?.tier);
    if (Number.isFinite(tierNum) && tierNum >= 1 && tierNum <= 12) {
      out[key].troopTier = `T${Math.floor(tierNum)}`;
    }
    const fcNum = Number(t?.fire_crystal_level);
    if (Number.isFinite(fcNum)) {
      if (fcNum >= 1 && fcNum <= 10) out[key].fcTroopLevel = `FC${Math.floor(fcNum)}`;
      else if (fcNum === 0) out[key].fcTroopLevel = "";
    }
  }
  return out;
}

/**
 * Computes "Power without troops" (1:1 with Whiteout Stats).
 * Uses (hero_power + hero_gear_power) || hero_total_power so hero_total_power is never double-counted,
 * plus chief gear, charms, research, pet, expert, and building power. Explicitly excludes troop_power.
 */
export function computeCombatPower(powerStats) {
  if (!powerStats || typeof powerStats !== "object") return 0;
  const val = (k) => {
    const v = powerStats[k]?.value ?? powerStats[k];
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const heroesAndGear = val("hero_power") + val("hero_gear_power") || val("hero_total_power");
  return (
    heroesAndGear +
    val("chief_gear_power") +
    val("chief_charm_power") +
    val("research_power") +
    val("pet_power") +
    val("expert_power") +
    val("building_power")
  );
}

/**
 * Normalizes a member record from either `/alliances/{kid}/{tag}?include=members_full`
 * or `/players/{id}?include=base,heroes,ranks,chief_gear,troops`.
 */
export function normalizeWosMember(raw) {
  if (!raw || typeof raw !== "object") return null;
  const base = raw.player && typeof raw.player === "object" ? raw.player : raw;
  const chiefId = base.chief_id ?? base.fid ?? raw.chief_id ?? raw.fid ?? "";
  const name = String(base.nick_name ?? raw.nick_name ?? base.name ?? "").trim();
  if (!name && !chiefId) return null;

  const rankRaw =
    base.alliance_rank_label ??
    base.alliance?.rank_label ??
    raw.alliance_rank_label ??
    (base.alliance_rank >= 1 && base.alliance_rank <= 5 ? `R${base.alliance_rank}` : "");
  const rank = /^R[1-5]$/.test(String(rankRaw || "").trim()) ? String(rankRaw).trim() : "";

  const powerRaw = base.power ?? raw.power ?? raw.ranks?.power;
  const power = Number.isFinite(Number(powerRaw)) ? Math.round(Number(powerRaw)) : null;

  const labScoreRaw = raw.ranks?.labyrinth;
  const labyrinthScore =
    labScoreRaw !== null && labScoreRaw !== undefined && Number.isFinite(Number(labScoreRaw))
      ? Math.round(Number(labScoreRaw))
      : null;

  const labRankRaw = raw.ranks?.labyrinth_rank;
  const labyrinthPos =
    labRankRaw !== null && labRankRaw !== undefined && Number.isFinite(Number(labRankRaw))
      ? Math.round(Number(labRankRaw))
      : null;

  const troops = Array.isArray(raw.troops) ? raw.troops : Array.isArray(raw.troop_levels) ? raw.troop_levels : [];
  const heroes = Array.isArray(raw.heroes) ? raw.heroes : [];
  const chiefGear = raw.chief_gear && typeof raw.chief_gear === "object" ? raw.chief_gear : {};

  const mapX = Number.isFinite(Number(base.x)) && base.x !== null ? Math.round(Number(base.x)) : null;
  const mapY = Number.isFinite(Number(base.y)) && base.y !== null ? Math.round(Number(base.y)) : null;

  return {
    chiefId: chiefId !== null && chiefId !== undefined && chiefId !== "" ? String(chiefId) : "",
    name,
    rank,
    power,
    furnaceLevel: decodeFurnaceLevel(base.furnace_level ?? raw.furnace_level),
    labyrinthScore,
    labyrinthPos,
    troops,
    mapX,
    mapY,
    kills: Number.isFinite(Number(base.kills ?? raw.kills)) ? Math.round(Number(base.kills ?? raw.kills)) : null,
    vip: Number.isFinite(Number(base.vip)) && base.vip !== null ? Math.round(Number(base.vip)) : null,
    shieldEndtime:
      Number.isFinite(Number(base.shield_endtime)) && base.shield_endtime
        ? Math.round(Number(base.shield_endtime))
        : null,
    burnEndtime:
      Number.isFinite(Number(base.burn_endtime)) && base.burn_endtime ? Math.round(Number(base.burn_endtime)) : null,
    heroes,
    chiefGear,
  };
}

/**
 * Matches normalized API members against existing roster using:
 * 1) Exact chief_id === gameId
 * 2) Exact normalized name or alias
 * 3) Fuzzy name similarity (>= 0.72, flagged "check")
 */
export function matchWosAllianceMembers(apiMembers, existingMembers, existingGrowth = []) {
  const activeMembers = (existingMembers || []).filter((m) => m.status !== "left");
  const allById = Object.fromEntries((existingMembers || []).map((m) => [m.id, m]));
  const growthById = Object.fromEntries((existingGrowth || []).map((g) => [g.memberId, g]));

  const usedIds = new Set();
  const rows = [];

  for (const api of apiMembers || []) {
    if (!api) continue;
    let match = null;
    let matchKind = "new";
    let sim = 0;

    // 1. Exact Game ID match (across all members so returning members can be spotted too)
    if (api.chiefId) {
      const idHit =
        activeMembers.find((m) => !usedIds.has(m.id) && String(m.gameId || "").trim() === api.chiefId) ||
        (existingMembers || []).find((m) => !usedIds.has(m.id) && String(m.gameId || "").trim() === api.chiefId);
      if (idHit) {
        match = idHit;
        matchKind = idHit.status === "left" ? "returning" : "id";
        sim = 1;
      }
    }

    // 2. Exact normalized name or alias
    if (!match && api.name) {
      const targetNorm = normName(api.name);
      if (targetNorm) {
        const nameHit = activeMembers.find((m) => {
          if (usedIds.has(m.id)) return false;
          if (normName(m.name) === targetNorm) return true;
          return (m.aliases || []).some((a) => normName(a) === targetNorm);
        });
        if (nameHit) {
          match = nameHit;
          matchKind = "exact";
          sim = 1;
        }
      }
    }

    // 3. Fuzzy match fallback
    if (!match && api.name) {
      const targetNorm = normName(api.name);
      let best = null;
      let bestSim = 0;
      for (const m of activeMembers) {
        if (usedIds.has(m.id)) continue;
        const candidates = [m.name, ...(m.aliases || [])];
        for (const c of candidates) {
          const s = nameSimilarity(targetNorm, normName(c));
          if (s > bestSim) {
            bestSim = s;
            best = m;
          }
        }
      }
      if (best && bestSim >= 0.72) {
        match = best;
        matchKind = "check";
        sim = bestSim;
      }
    }

    if (match) usedIds.add(match.id);
    const prevGrowth = match ? growthById[match.id] || null : null;
    const autoChoice = match ? match.id : "__new";
    rows.push({
      api,
      matchKind,
      sim,
      auto: autoChoice,
      choice: autoChoice,
      checked: matchKind !== "check",
      keepName: false,
      prevMember: match ? allById[match.id] : null,
      prevGrowth,
    });
  }

  const matchedActiveIds = new Set(
    rows.map((r) => r.choice).filter((c) => c && c !== "__new")
  );
  const missingActive = activeMembers.filter((m) => !matchedActiveIds.has(m.id));
  const partialGuardTriggered =
    (apiMembers || []).length === 0 ||
    (activeMembers.length >= 10 && (apiMembers || []).length < activeMembers.length * 0.5);

  return { rows, missingActive, partialGuardTriggered, activeCount: activeMembers.length };
}

export function formatAgeLabel(tsSecondsOrMs) {
  if (!tsSecondsOrMs) return "unknown";
  const ms = tsSecondsOrMs > 1e12 ? tsSecondsOrMs : tsSecondsOrMs * 1000;
  const diffSec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (diffSec < 60) return "just now";
  const min = Math.round(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.round(min / 60);
  if (hrs < 48) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export async function invokeWosSync(body) {
  const { data, error } = await supabase.functions.invoke("wos-sync", { body });
  if (error) {
    let detail = error.message || "Failed to reach wos-sync Edge Function";
    let status = null;
    try {
      const ctx = error.context;
      if (ctx) {
        status = ctx.status ?? null;
        if (typeof ctx.json === "function") {
          const parsed = await ctx.json();
          if (parsed?.error) detail = parsed.error;
        }
      }
    } catch {
      // keep fallback detail
    }
    const err = new Error(detail);
    err.status = status;
    throw err;
  }
  if (data?.error) {
    throw new Error(data.error);
  }
  return data;
}
