import { matchesSearch, uid } from "./formatters.js";

export const BEAR_SORT_KEYS = [
  { key: "rally_score", label: "Bear Rally Score" },
  { key: "labyrinth", label: "Labyrinth Rank" },
  { key: "power", label: "Power" },
];

export const DEFAULT_SORT_ORDER = ["rally_score", "labyrinth", "power"];

export const TRAP_COLORS = ["#6FCBEA", "#F0AD4E", "#B14EFF", "#55C98E", "#FF6B9D", "#F2D44C"];

export const TRAP_PREF_OPTIONS = [
  { value: "", label: "No preference" },
  { value: "BT1", label: "BT1 (Trap 1)" },
  { value: "BT2", label: "BT2 (Trap 2)" },
  { value: "BT3", label: "BT3 (Trap 3)" },
  { value: "BT4", label: "BT4 (Trap 4)" },
  { value: "OUTER", label: "Outer / HQ Tail" },
];

export const FOOTPRINTS = {
  city: { w: 2, h: 2 },
  trap: { w: 3, h: 3 },
  hq: { w: 3, h: 3 },
  mine: { w: 2, h: 2 },
  banner: { w: 1, h: 1 },
  terrain: { w: 1, h: 1 },
  border: { w: 1, h: 1 },
};

export const MINE_KINDS = [
  { key: "iron", label: "Iron", color: "#94A3B8" },
  { key: "coal", label: "Coal", color: "#64748B" },
  { key: "wood", label: "Wood", color: "#A17C58" },
  { key: "meat", label: "Meat", color: "#D97777" },
];

export const tileKey = (x, y) => `${x},${y}`;

export function parseTileKey(k) {
  const [x, y] = String(k).split(",").map(Number);
  return { x, y };
}

export function centerOf(x, y, w, h) {
  return { cx: x + w / 2, cy: y + h / 2 };
}

export function distBetween(a, b) {
  return Math.hypot(a.cx - b.cx, a.cy - b.cy);
}

export function ringOfDistance(d) {
  if (!Number.isFinite(d)) return 4;
  if (d <= 3.65) return 1;
  if (d <= 5.85) return 2;
  if (d <= 8.35) return 3;
  return 4;
}

export function estMarchSeconds(d) {
  if (!Number.isFinite(d)) return 25;
  return Math.max(11, Math.round(11 + Math.max(0, d - 2.5) * 1.15));
}

export function normalizeConfig(raw) {
  const cfg = raw && typeof raw === "object" ? raw : {};
  const validSortKeys = new Set(BEAR_SORT_KEYS.map((k) => k.key));
  const rawSort = Array.isArray(cfg.sortOrder) ? cfg.sortOrder.filter((k) => validSortKeys.has(k)) : [];
  const sortOrder = [...new Set([...rawSort, ...DEFAULT_SORT_ORDER])];
  return {
    width: Math.max(24, Math.min(80, Number(cfg.width) || 52)),
    height: Math.max(24, Math.min(80, Number(cfg.height) || 52)),
    anchorX: Number.isFinite(Number(cfg.anchorX)) ? Number(cfg.anchorX) : 546,
    anchorY: Number.isFinite(Number(cfg.anchorY)) ? Number(cfg.anchorY) : 427,
    fixedLocked: cfg.fixedLocked !== false,
    mines: Array.isArray(cfg.mines) ? cfg.mines : [],
    terrain: Array.isArray(cfg.terrain) ? cfg.terrain : [],
    borders: Array.isArray(cfg.borders) ? cfg.borders : [],
    traps: Array.isArray(cfg.traps) ? cfg.traps : [],
    hqs: Array.isArray(cfg.hqs) ? cfg.hqs : [],
    banners: Array.isArray(cfg.banners) ? cfg.banners : [],
    cities: Array.isArray(cfg.cities) ? cfg.cities : [],
    sortOrder,
  };
}

/**
 * Builds an O(1) spatial occupancy lookup map for collision detection and Canvas hit-testing.
 */
export function buildOccupancyMap(rawConfig) {
  const cfg = normalizeConfig(rawConfig);
  const occ = new Map();
  const markRect = (x, y, w, h, entry) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        occ.set(tileKey(x + dx, y + dy), entry);
      }
    }
  };
  for (const k of cfg.terrain) {
    const { x, y } = parseTileKey(k);
    occ.set(k, { type: "terrain", id: k, x, y, w: 1, h: 1 });
  }
  for (const k of cfg.borders) {
    const { x, y } = parseTileKey(k);
    occ.set(k, { type: "border", id: k, x, y, w: 1, h: 1 });
  }
  for (const m of cfg.mines) {
    markRect(m.x, m.y, 2, 2, { type: "mine", id: m.id, item: m, x: m.x, y: m.y, w: 2, h: 2 });
  }
  for (const k of cfg.banners) {
    const { x, y } = parseTileKey(k);
    occ.set(k, { type: "banner", id: k, x, y, w: 1, h: 1 });
  }
  for (const h of cfg.hqs) {
    markRect(h.x, h.y, 3, 3, { type: "hq", id: h.id, item: h, x: h.x, y: h.y, w: 3, h: 3 });
  }
  for (const t of cfg.traps) {
    markRect(t.x, t.y, 3, 3, { type: "trap", id: t.id, item: t, x: t.x, y: t.y, w: 3, h: 3 });
  }
  for (const c of cfg.cities) {
    markRect(c.x, c.y, 2, 2, { type: "city", id: c.id, item: c, x: c.x, y: c.y, w: 2, h: 2 });
  }
  return occ;
}

export function canPlaceRect(rawConfig, x, y, w, h, { ignoreType = null, ignoreId = null, occ = null } = {}) {
  const cfg = normalizeConfig(rawConfig);
  if (x < 0 || y < 0 || x + w > cfg.width || y + h > cfg.height) return false;
  const map = occ || buildOccupancyMap(cfg);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const hit = map.get(tileKey(x + dx, y + dy));
      if (!hit) continue;
      if (ignoreType && hit.type === ignoreType && (ignoreId == null || hit.id === ignoreId)) continue;
      return false;
    }
  }
  return true;
}

/**
 * Generates an NFG State 713 starter layout:
 * - BT1 (SW), BT2 (NE), BT3 (right next to BT1 on the NW/W flank)
 * - SE Alliance HQ + tight banner cages around traps & HQ
 * - 6 fixed 2x2 Alliance Resource Mines + outer SW/N/E mountains
 */
export function buildPresetConfig(presetId) {
  if (presetId === "pinwheel_1b") {
    const traps = [{ id: "BT1", label: "BT1", alliance: "NFG", time: "14:00 UTC", color: TRAP_COLORS[0], x: 20, y: 20 }];
    // 1 banner touching the top-right corner of the 3x3 trap -> allows 8 direct-touch + 4 1-tile Ring-1 spots
    const banners = [tileKey(23, 20)];
    return normalizeConfig({
      width: 44,
      height: 44,
      anchorX: 546,
      anchorY: 427,
      fixedLocked: true,
      traps,
      hqs: [{ id: "hq1", label: "NFG HQ", x: 20, y: 31 }],
      banners,
      mines: [],
      terrain: [],
      borders: [],
      cities: [],
      sortOrder: [...DEFAULT_SORT_ORDER],
    });
  }

  if (presetId === "cross_3b") {
    const traps = [{ id: "BT1", label: "BT1", alliance: "NFG", time: "14:00 UTC", color: TRAP_COLORS[0], x: 20, y: 20 }];
    // 3 banners framing the trap in a symmetrical cross -> clean 4-quadrant alignment
    const banners = [tileKey(21, 19), tileKey(19, 21), tileKey(23, 21)];
    return normalizeConfig({
      width: 44,
      height: 44,
      anchorX: 546,
      anchorY: 427,
      fixedLocked: true,
      traps,
      hqs: [{ id: "hq1", label: "NFG HQ", x: 20, y: 31 }],
      banners,
      mines: [],
      terrain: [],
      borders: [],
      cities: [],
      sortOrder: [...DEFAULT_SORT_ORDER],
    });
  }

  if (presetId === "trap4_standalone") {
    const traps = [{ id: "BT4", label: "BT4", alliance: "NFG", time: "", color: TRAP_COLORS[3], x: 20, y: 20 }];
    const banners = [tileKey(23, 20)];
    return normalizeConfig({
      width: 44,
      height: 44,
      anchorX: 546,
      anchorY: 427,
      fixedLocked: true,
      traps,
      hqs: [{ id: "hq1", label: "HQ", x: 20, y: 31 }],
      banners,
      mines: [],
      terrain: [],
      borders: [],
      cities: [],
      sortOrder: [...DEFAULT_SORT_ORDER],
    });
  }

  // Default: NFG State 713 (BT1 SW + BT2 NE + BT3 right next to BT1 + SE HQ + banner cages + fixed mines + border mountains)
  const traps = [
    { id: "BT1", label: "BT1", alliance: "NFG", time: "14:00 UTC", color: TRAP_COLORS[0], x: 18, y: 25 },
    { id: "BT2", label: "BT2", alliance: "NFG", time: "20:00 UTC", color: TRAP_COLORS[1], x: 30, y: 15 },
    { id: "BT3", label: "BT3", alliance: "NFG", time: "", color: TRAP_COLORS[2], x: 11, y: 17 },
  ];
  const hqs = [{ id: "hq1", label: "NFG HQ", x: 28, y: 35 }];
  const mines = [
    { id: "mine1", x: 23, y: 32, kind: "iron" },
    { id: "mine2", x: 24, y: 9, kind: "coal" },
    { id: "mine3", x: 39, y: 17, kind: "wood" },
    { id: "mine4", x: 36, y: 31, kind: "meat" },
    { id: "mine5", x: 10, y: 33, kind: "iron" },
    { id: "mine6", x: 6, y: 21, kind: "coal" },
  ];
  // Banner rings loosely reflecting State 713 banner placements around BT1, BT2 & SE HQ
  const banners = [
    // Around BT1 (18,25..20,27)
    tileKey(17, 25), tileKey(17, 27), tileKey(21, 25), tileKey(21, 27), tileKey(19, 28),
    // Around BT2 (30,15..32,17)
    tileKey(29, 15), tileKey(29, 17), tileKey(33, 15), tileKey(33, 17), tileKey(31, 18),
    // Around BT3 (11,17..13,19)
    tileKey(14, 17),
    // Around SE HQ (28,35..30,37)
    tileKey(31, 36), tileKey(31, 37), tileKey(29, 38),
  ];
  // Outer SW, N, and E mountains (never blocking central hive)
  const terrain = [];
  const paintBlob = (cx, cy, r) => {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) terrain.push(tileKey(cx + dx, cy + dy));
      }
    }
  };
  paintBlob(7, 43, 3);  // SW mountain
  paintBlob(34, 4, 2);  // N mountain
  paintBlob(45, 29, 2); // E mountain

  return normalizeConfig({
    width: 54,
    height: 52,
    anchorX: 546,
    anchorY: 427,
    fixedLocked: true,
    traps,
    hqs,
    mines,
    banners: [...new Set(banners)],
    terrain: [...new Set(terrain)],
    borders: [],
    cities: [],
    sortOrder: [...DEFAULT_SORT_ORDER],
  });
}

export const BEAR_PRESETS = [
  { id: "nfg_713", label: "NFG State 713 (BT1 + BT2 + BT3)", hint: "SW BT1, NE BT2, adjacent BT3, SE HQ, banner cages & 6 fixed mines" },
  { id: "pinwheel_1b", label: "1-Banner Pinwheel (Max Density)", hint: "1 trap + 1 banner for maximum 11-second Ring-1 whale slots" },
  { id: "cross_3b", label: "3-Banner Symmetrical Cross", hint: "1 trap + 3 banners for clean 4-quadrant alignment after SvS" },
  { id: "trap4_standalone", label: "Standalone Trap 4 Hive (BT4)", hint: "Separate clean hive canvas for NFG's 4th Bear Trap" },
];

/**
 * Cascading multi-sort comparator strictly supporting the 3 approved keys:
 * - rally_score (Bear Rally Score, higher is better)
 * - labyrinth (Labyrinth Rank, lower rank # is better)
 * - power (Account Power, higher is better)
 * Missing values for a key automatically fall through cleanly to the next key.
 */
export function compareMembersForBear(aId, bId, sortOrder, { memberById, growthById, labyrinthRanks, profileById }) {
  const order = Array.isArray(sortOrder) && sortOrder.length ? sortOrder : DEFAULT_SORT_ORDER;
  for (const key of order) {
    if (key === "rally_score") {
      const sa = Number(profileById[aId]?.rallyScore);
      const sb = Number(profileById[bId]?.rallyScore);
      const hasA = Number.isFinite(sa) && sa > 0;
      const hasB = Number.isFinite(sb) && sb > 0;
      if (hasA && hasB && sa !== sb) return sb - sa;
      if (hasA !== hasB) return hasA ? -1 : 1;
    } else if (key === "labyrinth") {
      const ra = labyrinthRanks?.[aId]?.rank;
      const rb = labyrinthRanks?.[bId]?.rank;
      const hasA = Number.isFinite(ra) && ra > 0;
      const hasB = Number.isFinite(rb) && rb > 0;
      if (hasA && hasB && ra !== rb) return ra - rb;
      if (hasA !== hasB) return hasA ? -1 : 1;
    } else if (key === "power") {
      const pa = Number(growthById[aId]?.power);
      const pb = Number(growthById[bId]?.power);
      const hasA = Number.isFinite(pa) && pa > 0;
      const hasB = Number.isFinite(pb) && pb > 0;
      if (hasA && hasB && pa !== pb) return pb - pa;
      if (hasA !== hasB) return hasA ? -1 : 1;
    }
  }
  const na = memberById[aId]?.name || "";
  const nb = memberById[bId]?.name || "";
  return na.localeCompare(nb);
}

/**
 * Computes candidate 2x2 city positions around traps (preserving locked cities and avoiding all blockers).
 * Uses a greedy closest-first packing pass from each trap so cities tile densely around traps,
 * banners, and mines with true Euclidean center-to-center distance ordering.
 */
export function packCitySlotsAroundTraps(rawConfig, { maxSlots = 120, keepUnlockedSlots = false } = {}) {
  const cfg = normalizeConfig(rawConfig);
  const lockedCities = cfg.cities.filter((c) => c.locked);
  if (keepUnlockedSlots && cfg.cities.length > 0) {
    return cfg.cities.map((c) => ({ ...c }));
  }

  // Build base config without unlocked cities
  const baseCfg = { ...cfg, cities: lockedCities };
  const occ = buildOccupancyMap(baseCfg);
  const trapCenters = cfg.traps.map((t) => ({ id: t.id, ...centerOf(t.x, t.y, 3, 3) }));
  if (trapCenters.length === 0) return lockedCities;

  // Score every valid 2x2 origin (x, y) by its distance to the nearest trap center
  const candidates = [];
  for (let y = 0; y <= cfg.height - 2; y++) {
    for (let x = 0; x <= cfg.width - 2; x++) {
      if (!canPlaceRect(baseCfg, x, y, 2, 2, { occ })) continue;
      const c = centerOf(x, y, 2, 2);
      let minDist = Infinity;
      let nearestTrap = trapCenters[0].id;
      for (const tc of trapCenters) {
        const d = distBetween(c, tc);
        if (d < minDist) {
          minDist = d;
          nearestTrap = tc.id;
        }
      }
      // Small deterministic tie-breaker favoring cleaner alignment with trap coordinates
      candidates.push({ x, y, minDist, nearestTrap });
    }
  }
  candidates.sort((a, b) => a.minDist - b.minDist || a.y - b.y || a.x - b.x);

  const placed = [...lockedCities];
  const markCity = (x, y, id) => {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        occ.set(tileKey(x + dx, y + dy), { type: "city", id, x, y, w: 2, h: 2 });
      }
    }
  };

  for (const cand of candidates) {
    if (placed.length >= maxSlots) break;
    if (!canPlaceRect(baseCfg, cand.x, cand.y, 2, 2, { occ })) continue;
    const id = uid();
    markCity(cand.x, cand.y, id);
    placed.push({ id, x: cand.x, y: cand.y, memberId: "", locked: false, zone: cand.nearestTrap });
  }
  return placed;
}

/**
 * Multi-trap, bridge-smart, multi-sort Auto-Fill engine:
 * 1. Preserves all manually locked cities (`c.locked === true`) in place.
 * 2. Generates (or reuses) non-overlapping 2x2 slots around traps/banners/mines.
 * 3. Seats Dual-Trap (Bridge) members into optimal shared corridor tiles between their 2 traps.
 * 4. Seats Single-Trap members into closest Euclidean tiles around their preferred trap.
 * 5. Optionally seats members without a trap preference into the nearest remaining trap slots.
 * 6. Seats OUTER preference members into outer-ring / HQ-adjacent slots so they never steal Ring 1-2.
 */
export function autoFillBearMap({
  config: rawConfig,
  members,
  growth,
  labyrinthRanks,
  bearProfiles,
  sortOrder,
  includeUnassigned = true,
  keepUnlockedSlots = false,
  excludeMemberIds = null,
}) {
  const cfg = normalizeConfig(rawConfig);
  const activeSort = Array.isArray(sortOrder) && sortOrder.length ? sortOrder : cfg.sortOrder;
  const activeMembers = (members || []).filter((m) => m.status !== "left");
  const memberById = {};
  activeMembers.forEach((m) => {
    memberById[m.id] = m;
  });
  const growthById = {};
  (growth || []).forEach((g) => {
    growthById[g.memberId] = g;
  });
  const profileById = {};
  (bearProfiles || []).forEach((p) => {
    profileById[p.memberId] = p;
  });

  const trapMap = new Map();
  cfg.traps.forEach((t) => {
    trapMap.set(t.id, { ...t, ...centerOf(t.x, t.y, 3, 3) });
  });
  if (trapMap.size === 0) {
    return { config: cfg, placedCount: 0, skippedCount: activeMembers.length };
  }

  // Gather candidate slots (locked cities stay untouched!)
  const lockedIds = new Set(cfg.cities.filter((c) => c.locked && c.memberId).map((c) => c.memberId));
  const excluded = excludeMemberIds instanceof Set ? excludeMemberIds : new Set();

  const poolIds = activeMembers
    .map((m) => m.id)
    .filter((id) => !lockedIds.has(id) && !excluded.has(id));

  // Classify pool members into bridge / single-trap / unassigned / outer
  const bridgeMembers = [];
  const trapBuckets = new Map();
  cfg.traps.forEach((t) => trapBuckets.set(t.id, []));
  const unassignedMembers = [];
  const outerMembers = [];

  for (const id of poolIds) {
    const pref = profileById[id] || {};
    const p1 = pref.primaryTrap || "";
    const p2 = pref.secondaryTrap || "";
    if (p1 === "OUTER") {
      outerMembers.push(id);
    } else if (p1 && p2 && p1 !== p2 && trapMap.has(p1) && trapMap.has(p2)) {
      bridgeMembers.push({ id, trapA: p1, trapB: p2 });
    } else if (p1 && trapMap.has(p1)) {
      trapBuckets.get(p1).push(id);
    } else if (p2 && trapMap.has(p2)) {
      trapBuckets.get(p2).push(id);
    } else if (!p1 && includeUnassigned) {
      unassignedMembers.push(id);
    }
    // Note: if p1 is a trap NOT on this map (e.g., BT4 when editing the BT1-BT3 main map), skip them on this map!
  }

  const cmpCtx = { memberById, growthById, labyrinthRanks, profileById };
  const cmp = (a, b) => compareMembersForBear(a, b, activeSort, cmpCtx);

  bridgeMembers.sort((a, b) => cmp(a.id, b.id));
  for (const [, list] of trapBuckets) list.sort(cmp);
  unassignedMembers.sort(cmp);
  outerMembers.sort(cmp);

  const totalNeeded =
    cfg.cities.filter((c) => c.locked).length +
    bridgeMembers.length +
    [...trapBuckets.values()].reduce((s, l) => s + l.length, 0) +
    unassignedMembers.length +
    outerMembers.length;

  const allSlots = packCitySlotsAroundTraps(cfg, {
    maxSlots: Math.max(totalNeeded + 12, 100),
    keepUnlockedSlots,
  });

  const lockedSlots = allSlots.filter((s) => s.locked);
  const freeSlots = allSlots
    .filter((s) => !s.locked)
    .map((s) => ({ ...s, memberId: "", _center: centerOf(s.x, s.y, 2, 2), _used: false }));

  const takeBestSlot = (scoreFn) => {
    let bestIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < freeSlots.length; i++) {
      if (freeSlots[i]._used) continue;
      const sc = scoreFn(freeSlots[i]);
      if (sc < bestScore) {
        bestScore = sc;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) return null;
    freeSlots[bestIdx]._used = true;
    return freeSlots[bestIdx];
  };

  let placedCount = 0;

  // 1. Place top single-trap Ring-1 stars & Bridge members:
  //    First seat Bridge members into optimal shared corridor slots between trapA and trapB
  for (const bm of bridgeMembers) {
    const tA = trapMap.get(bm.trapA);
    const tB = trapMap.get(bm.trapB);
    const slot = takeBestSlot((s) => {
      const dA = distBetween(s._center, tA);
      const dB = distBetween(s._center, tB);
      return Math.max(dA, dB) + 0.35 * (dA + dB);
    });
    if (!slot) break;
    slot.memberId = bm.id;
    slot.zone = `${bm.trapA}+${bm.trapB}`;
    placedCount++;
  }

  // 2. Round-robin across traps by rank so adjacent traps (like BT1 & BT3!) share inner borders fairly
  const maxBucketLen = Math.max(0, ...[...trapBuckets.values()].map((l) => l.length));
  const trapIds = cfg.traps.map((t) => t.id);
  for (let rankIdx = 0; rankIdx < maxBucketLen; rankIdx++) {
    for (const tid of trapIds) {
      const list = trapBuckets.get(tid);
      if (!list || rankIdx >= list.length) continue;
      const mId = list[rankIdx];
      const tc = trapMap.get(tid);
      const slot = takeBestSlot((s) => distBetween(s._center, tc));
      if (!slot) continue;
      slot.memberId = mId;
      slot.zone = tid;
      placedCount++;
    }
  }

  // 3. Seat unassigned members into nearest available slot to any trap on this map
  for (const mId of unassignedMembers) {
    let bestTrap = trapIds[0];
    const slot = takeBestSlot((s) => {
      let dMin = Infinity;
      for (const tid of trapIds) {
        const d = distBetween(s._center, trapMap.get(tid));
        if (d < dMin) dMin = d;
      }
      return dMin;
    });
    if (!slot) break;
    let dMin = Infinity;
    for (const tid of trapIds) {
      const d = distBetween(slot._center, trapMap.get(tid));
      if (d < dMin) {
        dMin = d;
        bestTrap = tid;
      }
    }
    slot.memberId = mId;
    slot.zone = bestTrap;
    placedCount++;
  }

  // 4. Seat OUTER / HQ Tail members farthest from traps (or closest to HQ if HQ exists)
  const hqCenter = cfg.hqs.length > 0 ? centerOf(cfg.hqs[0].x, cfg.hqs[0].y, 3, 3) : null;
  for (const mId of outerMembers) {
    const slot = takeBestSlot((s) => {
      let minTrapDist = Infinity;
      for (const tid of trapIds) {
        const d = distBetween(s._center, trapMap.get(tid));
        if (d < minTrapDist) minTrapDist = d;
      }
      // Prefer outer slots (high trap distance); if HQ exists, bias slightly toward HQ
      const hqBonus = hqCenter ? distBetween(s._center, hqCenter) * 0.25 : 0;
      return -minTrapDist + hqBonus;
    });
    if (!slot) break;
    slot.memberId = mId;
    slot.zone = "OUTER";
    placedCount++;
  }

  // Keep locked cities + all occupied unlocked cities (drop unused empty auto-generated slots unless keeping layout)
  const finalUnlocked = freeSlots
    .filter((s) => s.memberId || keepUnlockedSlots)
    .map(({ _center, _used, ...rest }) => rest);

  return {
    config: { ...cfg, cities: [...lockedSlots, ...finalUnlocked], sortOrder: activeSort },
    placedCount,
    skippedCount: Math.max(0, totalNeeded - lockedSlots.length - placedCount),
  };
}

/**
 * Computes ring + distance + nearest trap metadata for any city tile.
 */
export function cityMetrics(city, config) {
  const cfg = normalizeConfig(config);
  if (!cfg.traps.length) return { trapId: "", trapColor: "#6FCBEA", dist: Infinity, ring: 4, marchSec: 25 };
  const c = centerOf(city.x, city.y, 2, 2);

  // If the city is assigned to a specific single trap on this map, measure to that trap
  const preferred = cfg.traps.find((t) => t.id === city.zone);
  if (preferred) {
    const d = distBetween(c, centerOf(preferred.x, preferred.y, 3, 3));
    return {
      trapId: preferred.id,
      trapColor: preferred.color || "#6FCBEA",
      dist: d,
      ring: ringOfDistance(d),
      marchSec: estMarchSeconds(d),
    };
  }

  // Otherwise measure to nearest trap on this map
  let best = cfg.traps[0];
  let bestDist = Infinity;
  for (const t of cfg.traps) {
    const d = distBetween(c, centerOf(t.x, t.y, 3, 3));
    if (d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return {
    trapId: city.zone && city.zone.includes("+") ? city.zone : best.id,
    trapColor: city.zone && city.zone.includes("+") ? "#55C98E" : best.color || "#6FCBEA",
    dist: bestDist,
    ring: ringOfDistance(bestDist),
    marchSec: estMarchSeconds(bestDist),
  };
}

/**
 * Parses shorthand Bear rally scores like "2.4B", "850M", "120K", or "2400000000".
 */
export function parseBearScore(raw) {
  if (raw == null) return null;
  const s = String(raw).trim().replace(/,/g, "");
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*([kmb])?$/i);
  if (!m) return null;
  const num = parseFloat(m[1]);
  if (!Number.isFinite(num)) return null;
  const unit = (m[2] || "").toUpperCase();
  if (unit === "B") return Math.round(num * 1e9);
  if (unit === "M") return Math.round(num * 1e6);
  if (unit === "K") return Math.round(num * 1e3);
  return Math.round(num);
}

/**
 * Bulk-parses pasted Bear preferences & rally scores, e.g.:
 *   SleepyWhale, BT1, 2.4B
 *   POP~ | BT1 + BT3 | 1.85B
 *   NEMESIS  BT2  950M
 *   RED PANDA - BT3
 */
export function parseBearProfilePaste(text, members) {
  const active = (members || []).filter((m) => m.status !== "left");
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const matched = [];
  const unmatched = [];

  for (const line of lines) {
    // Extract trap tokens (BT1..BT4, Trap 1..4, Outer)
    const trapMatches = [...line.matchAll(/\b(?:BT|TRAP\s*)([1-4])\b/gi)].map((m) => `BT${m[1]}`);
    const uniqueTraps = [...new Set(trapMatches)];
    const isOuter = /\b(?:OUTER|TAIL|HQ|ALT)\b/i.test(line);

    // Extract score token (e.g. 2.4B, 850M, 120K, or >= 5-digit number)
    let rallyScore = null;
    const scoreToken = line.match(/(?:^|[\s,|\-:/])(\d+(?:\.\d+)?\s*[kmb]|\d{1,3}(?:,\d{3})+|\d{5,})(?:$|[\s,|\-:/])/i);
    if (scoreToken) {
      rallyScore = parseBearScore(scoreToken[1]);
    }

    // Strip trap tokens, score token, and separators to isolate the player's name
    let namePart = line;
    if (scoreToken) namePart = namePart.replace(scoreToken[0], " ");
    namePart = namePart
      .replace(/\b(?:BT|TRAP\s*)[1-4]\b/gi, " ")
      .replace(/\b(?:OUTER|TAIL)\b/gi, " ")
      .replace(/[|,;+/]+/g, " ")
      .replace(/\s+-\s+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (!namePart) {
      unmatched.push({ line, reason: "No player name detected" });
      continue;
    }

    // Exact match (case-insensitive name or alias), then fallback to matchesSearch
    const lower = namePart.toLowerCase();
    let hit = active.find(
      (m) =>
        m.name.toLowerCase() === lower ||
        (m.gameId && m.gameId.toLowerCase() === lower) ||
        (m.aliases || []).some((a) => a.toLowerCase() === lower)
    );
    if (!hit) {
      const candidates = active.filter((m) => matchesSearch(m, namePart));
      if (candidates.length === 1) hit = candidates[0];
    }

    if (!hit) {
      unmatched.push({ line, reason: `Couldn't match "${namePart}"` });
      continue;
    }

    const primaryTrap = isOuter ? "OUTER" : uniqueTraps[0] || "";
    const secondaryTrap = !isOuter && uniqueTraps.length > 1 ? uniqueTraps[1] : "";
    if (!primaryTrap && rallyScore == null) {
      unmatched.push({ line, reason: `Matched ${hit.name}, but found no trap or score` });
      continue;
    }

    matched.push({
      memberId: hit.id,
      memberName: hit.name,
      primaryTrap,
      secondaryTrap,
      rallyScore,
    });
  }

  return { matched, unmatched };
}
