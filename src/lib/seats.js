import { CANYON_TEAMS, FOUNDRY_BUILDINGS, FOUNDRY_DEFAULT_META } from "./constants.js";

/**
 * Safely collects every non-empty primary AND paired-sub member ID from a seats object.
 * Backward-compatible with legacy plans that have no `_subs` key.
 */
export function allSeatedMemberIds(seats) {
  const out = new Set();
  if (!seats || typeof seats !== "object") return out;
  Object.entries(seats).forEach(([k, val]) => {
    if (k === "_meta") return;
    if (k === "_subs") {
      if (val && typeof val === "object") {
        Object.values(val).forEach((arr) => {
          if (Array.isArray(arr)) arr.forEach((v) => v && out.add(v));
        });
      }
      return;
    }
    if (Array.isArray(val)) val.forEach((v) => v && out.add(v));
  });
  return out;
}

/**
 * Counts filled primary seats for a Canyon or Foundry plan (bounded to visible slots).
 */
export function countPrimarySeats(seats, defs) {
  if (!seats || typeof seats !== "object") return 0;
  let total = 0;
  defs.forEach((d) => {
    const arr = Array.isArray(seats[d.key]) ? seats[d.key] : [];
    for (let i = 0; i < d.seats; i++) {
      if (arr[i]) total += 1;
    }
  });
  return total;
}

/**
 * Counts paired backup substitutes across `_subs`.
 */
export function countPairedSubs(seats) {
  if (!seats?._subs || typeof seats._subs !== "object") return 0;
  let total = 0;
  Object.values(seats._subs).forEach((arr) => {
    if (Array.isArray(arr)) arr.forEach((v) => { if (v) total += 1; });
  });
  return total;
}

export function getPairedSub(seats, groupKey, idx) {
  return seats?._subs?.[groupKey]?.[idx] || "";
}

export function setPairedSub(seats, groupKey, idx, subVal) {
  const nextSubs = { ...(seats?._subs || {}) };
  const arr = [...(nextSubs[groupKey] || [])];
  arr[idx] = subVal || null;
  if (arr.some(Boolean)) nextSubs[groupKey] = arr;
  else delete nextSubs[groupKey];
  const next = { ...(seats || {}) };
  if (Object.keys(nextSubs).length > 0) next._subs = nextSubs;
  else delete next._subs;
  return next;
}

/**
 * Formats a seat cell for Excel or Discord: "Primary / Sub" when paired, "Primary" otherwise.
 */
export function formatSeatDisplay(primaryVal, subVal, memberById) {
  const resolve = (v) => (v ? memberById[v]?.name || v : "");
  const p = resolve(primaryVal);
  const s = resolve(subVal);
  if (p && s) return `${p} / ${s}`;
  return p || s || "";
}

/**
 * Maps each memberId to the sorted Foundry phases (1, 2, 3) they are currently seated in.
 */
export function foundryPhasesByMember(seats) {
  const map = {};
  const add = (id, phase) => {
    if (!id) return;
    if (!map[id]) map[id] = new Set();
    map[id].add(phase);
  };
  FOUNDRY_BUILDINGS.forEach((b) => {
    const arr = Array.isArray(seats?.[b.key]) ? seats[b.key] : [];
    const subs = Array.isArray(seats?._subs?.[b.key]) ? seats._subs[b.key] : [];
    for (let i = 0; i < b.seats; i++) {
      if (arr[i]) add(arr[i], b.phase);
      if (subs[i]) add(subs[i], b.phase);
    }
  });
  const out = {};
  Object.entries(map).forEach(([id, set]) => {
    out[id] = [...set].sort((a, b) => a - b);
  });
  return out;
}

/**
 * Remaps both primary and `_subs` member UUIDs during JSON backup restore.
 */
export function getFoundryMeta(seats) {
  const raw = seats?._meta && typeof seats._meta === "object" ? seats._meta : {};
  const normJoiners = (arr, fallback) =>
    Array.from({ length: 4 }, (_, i) => (Array.isArray(arr) && arr[i] !== undefined ? String(arr[i]) : fallback[i] || ""));
  return {
    rallyRatio: raw.rallyRatio !== undefined ? String(raw.rallyRatio) : FOUNDRY_DEFAULT_META.rallyRatio,
    garrisonRatio: raw.garrisonRatio !== undefined ? String(raw.garrisonRatio) : FOUNDRY_DEFAULT_META.garrisonRatio,
    rallyLead: raw.rallyLead !== undefined ? String(raw.rallyLead) : FOUNDRY_DEFAULT_META.rallyLead,
    rallyJoiners: normJoiners(raw.rallyJoiners, FOUNDRY_DEFAULT_META.rallyJoiners),
    garrisonLead: raw.garrisonLead !== undefined ? String(raw.garrisonLead) : FOUNDRY_DEFAULT_META.garrisonLead,
    garrisonJoiners: normJoiners(raw.garrisonJoiners, FOUNDRY_DEFAULT_META.garrisonJoiners),
    generalNotice: raw.generalNotice !== undefined ? String(raw.generalNotice) : FOUNDRY_DEFAULT_META.generalNotice,
    comments: raw.comments && typeof raw.comments === "object" ? raw.comments : {},
    hiddenBuildings: Array.isArray(raw.hiddenBuildings)
      ? raw.hiddenBuildings.filter((k) => typeof k === "string")
      : [],
  };
}

export function getBuildingComments(seats, building) {
  const override = seats?._meta?.comments?.[building.key];
  const hasCap = override && override.captain !== undefined;
  const hasTeam = override && override.team !== undefined;
  return {
    captain: hasCap ? String(override.captain) : building.defaultCaptainComment || "",
    team: hasTeam ? String(override.team) : building.defaultComment || "",
    customized: Boolean(hasCap || hasTeam),
  };
}

export function updateFoundryMeta(seats, patch) {
  const base = seats && typeof seats === "object" ? seats : {};
  const prevMeta = base._meta && typeof base._meta === "object" ? base._meta : {};
  const nextMeta = { ...prevMeta, ...patch };
  if (patch.comments !== undefined) {
    nextMeta.comments = patch.comments;
  }
  return { ...base, _meta: nextMeta };
}

export function findFoundryMetaSource(foundryAssignments, legion) {
  const candidates = (foundryAssignments || []).filter(
    (p) => p?.seats?._meta && typeof p.seats._meta === "object" && Object.keys(p.seats._meta).length > 0
  );
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  if (legion) {
    const match = sorted.find((p) => (p.legion || "LG1") === legion);
    if (match) return match;
  }
  return sorted[0];
}

export function carryOverFoundryMeta(foundryAssignments, legion) {
  const src = findFoundryMetaSource(foundryAssignments, legion);
  if (!src) return {};
  return { _meta: JSON.parse(JSON.stringify(src.seats._meta)) };
}

export function remapSeats(seats, memberMap) {
  const next = {};
  Object.entries(seats || {}).forEach(([k, val]) => {
    if (k === "_meta") {
      next._meta = val && typeof val === "object" ? JSON.parse(JSON.stringify(val)) : val;
    } else if (k === "_subs" && val && typeof val === "object") {
      const subOut = {};
      Object.entries(val).forEach(([sk, arr]) => {
        subOut[sk] = Array.isArray(arr) ? arr.map((v) => (v && memberMap[v] ? memberMap[v] : v)) : arr;
      });
      next._subs = subOut;
    } else {
      next[k] = Array.isArray(val) ? val.map((v) => (v && memberMap[v] ? memberMap[v] : v)) : val;
    }
  });
  return next;
}

/**
 * Auto-fills Canyon Clash teams by Labyrinth Rank (best proxy for 3-squad March Power),
 * falling back to account power only for members without a Labyrinth score.
 * Cascade: Anchor (top 6) -> Harassment 1/2/3 (balanced snake-draft of next 15) -> Wall (remaining up to 14).
 */
export function autoFillCanyonByLabyrinth({ poolIds, poolRoles, members, growth, labyrinthRanks }) {
  const powerById = {};
  (growth || []).forEach((g) => {
    powerById[g.memberId] = g.power !== "" && g.power != null ? Number(g.power) : -1;
  });

  const active = (members || []).filter((m) => m.status !== "left");
  let candidates;
  if (poolIds && poolIds.size > 0) {
    // Prefer signed-up Joiners first (up to 30+); subs stay available for + Sub pairing
    candidates = active.filter((m) => poolIds.has(m.id) && poolRoles?.[m.id] !== "sub");
  } else {
    candidates = active.slice();
  }

  candidates.sort((a, b) => {
    const la = labyrinthRanks?.[a.id]?.rank ?? Infinity;
    const lb = labyrinthRanks?.[b.id]?.rank ?? Infinity;
    if (la !== lb) return la - lb;
    const pa = powerById[a.id] ?? -1;
    const pb = powerById[b.id] ?? -1;
    if (pa !== pb) return pb - pa;
    return a.name.localeCompare(b.name);
  });

  const totalSeats = CANYON_TEAMS.reduce((s, t) => s + t.seats, 0);
  const picked = candidates.slice(0, totalSeats).map((m) => m.id);

  const seats = {
    anchor: picked.slice(0, 6),
    harass1: [],
    harass2: [],
    harass3: [],
    wall: [],
  };

  // Balanced snake-draft across Harassment 1 (Right), Harassment 2 (Left), Harassment 3 (Middle)
  const harassPool = picked.slice(6, 21);
  const hOrder = ["harass1", "harass2", "harass3"];
  harassPool.forEach((id, idx) => {
    const round = Math.floor(idx / 3);
    const pos = idx % 3;
    const key = hOrder[round % 2 === 0 ? pos : 2 - pos];
    seats[key].push(id);
  });

  seats.wall = picked.slice(21, 35);
  return { seats, count: picked.length };
}
