import { matchesSearch, uid } from "./formatters.js";

export const BEAR_SORT_KEYS = [
  { key: "rally_score", label: "Bear Rally Score" },
  { key: "labyrinth", label: "Labyrinth Rank" },
  { key: "power", label: "Power" },
];

export const DEFAULT_SORT_ORDER = ["rally_score", "labyrinth", "power"];

export const TRAP_COLORS = ["#F59E0B", "#38BDF8", "#10B981", "#B14EFF", "#FF6B9D", "#F2D44C"];

export const TRAP_PREF_OPTIONS = [
  { value: "", label: "No preference" },
  { value: "BT1", label: "BT1 (15:30 UTC)" },
  { value: "BT2", label: "BT2 (20:30 UTC)" },
  { value: "BT3", label: "BT3 (SIN 1)" },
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

/**
 * Converts grid tile (x, y) to calibrated in-game Whiteout Survival (X, Y) coordinates.
 * Calibrated to NFG State 713: originX=533, originY=436 -> Red Panda (9,5)=X:542 Y:431, SeSe (21,5)=X:554 Y:431.
 */
export function tileToGameXY(x, y, rawConfig) {
  const cfg = normalizeConfig(rawConfig);
  return { x: cfg.originX + x, y: cfg.originY - y };
}

export function formatGameXY(x, y, rawConfig) {
  const pt = tileToGameXY(x, y, rawConfig);
  return `X:${pt.x} Y:${pt.y}`;
}

/**
 * Inverse of tileToGameXY: converts calibrated in-game (X, Y) coordinates back to grid tile (gx, gy).
 */
export function gameXYToTile(gx, gy, rawConfig) {
  const cfg = normalizeConfig(rawConfig);
  return { x: Math.round(gx) - cfg.originX, y: cfg.originY - Math.round(gy) };
}

/**
 * Plans a non-destructive live hive coordinate refresh from synced member_combat_stats.
 * Places cities strictly inside [0..width-2, 0..height-2] without overlapping fixed structures.
 */
export function planLiveHiveSync(rawConfig, combatStatsList, members) {
  const cfg = normalizeConfig(rawConfig);
  const memberById = Object.fromEntries((members || []).filter((m) => m.status !== "left").map((m) => [m.id, m]));
  const statsByMember = {};
  (combatStatsList || []).forEach((s) => {
    if (s?.memberId && s.mapX != null && s.mapY != null) statsByMember[s.memberId] = s;
  });

  const existingCities = cfg.cities.map((c) => ({ ...c }));
  const cityByMember = {};
  existingCities.forEach((c) => {
    if (c.memberId) cityByMember[c.memberId] = c;
  });

  const moved = [];
  const added = [];
  let unchanged = 0;
  const outOfBounds = [];
  const skippedCollision = [];

  // Fixed-world occupancy map (traps, hqs, mines, banners, terrain, borders)
  const fixedOcc = buildOccupancyMap({ ...cfg, cities: [] });
  const occupiedCities = new Set();
  const markCity = (x, y) => {
    occupiedCities.add(tileKey(x, y));
    occupiedCities.add(tileKey(x + 1, y));
    occupiedCities.add(tileKey(x, y + 1));
    occupiedCities.add(tileKey(x + 1, y + 1));
  };
  const canFit = (x, y) => {
    if (x < 0 || y < 0 || x + 2 > cfg.width || y + 2 > cfg.height) return false;
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const k = tileKey(x + dx, y + dy);
        if (fixedOcc.has(k) || occupiedCities.has(k)) return false;
      }
    }
    return true;
  };

  const candidates = Object.entries(statsByMember)
    .filter(([mId]) => Boolean(memberById[mId]))
    .map(([mId, s]) => ({
      memberId: mId,
      name: memberById[mId].name,
      tile: gameXYToTile(s.mapX, s.mapY, cfg),
      gameX: s.mapX,
      gameY: s.mapY,
    }));

  const nextCities = [];
  const handledMembers = new Set();

  for (const cand of candidates) {
    const { x, y } = cand.tile;
    const prev = cityByMember[cand.memberId];
    if (x < 0 || y < 0 || x + 2 > cfg.width || y + 2 > cfg.height) {
      outOfBounds.push(cand);
      continue;
    }
    if (!canFit(x, y)) {
      skippedCollision.push(cand);
      continue;
    }
    handledMembers.add(cand.memberId);
    markCity(x, y);
    if (prev) {
      if (prev.x === x && prev.y === y) unchanged += 1;
      else moved.push({ ...cand, fromX: prev.x, fromY: prev.y });
      nextCities.push({ ...prev, x, y });
    } else {
      added.push(cand);
      nextCities.push({ id: uid(), x, y, memberId: cand.memberId, locked: false, zone: "" });
    }
  }

  // Keep existing cities whose members weren't moved/updated (unless their slot was taken)
  for (const prev of existingCities) {
    if (prev.memberId && handledMembers.has(prev.memberId)) continue;
    if (canFit(prev.x, prev.y)) {
      markCity(prev.x, prev.y);
      nextCities.push(prev);
    }
  }

  return {
    config: { ...cfg, cities: nextCities },
    moved,
    added,
    unchanged,
    outOfBounds,
    skippedCollision,
  };
}

export const LOCK_MODES = [
  { id: "cities_only", label: "Cities Only", hint: "Locks HQ, traps, banners, mines, lakes & borders — only cities can move" },
  { id: "fixed", label: "Fixed World", hint: "Locks mines, lakes & borders; HQ, traps, banners & cities can move" },
  { id: "none", label: "Unlock All", hint: "Everything can be placed, moved, or erased" },
];

export function isTypeLocked(type, lockMode) {
  if (type === "city") return false;
  if (lockMode === "none") return false;
  if (["mine", "terrain", "border"].includes(type)) return true;
  if (lockMode === "cities_only" && ["hq", "trap", "banner"].includes(type)) return true;
  return false;
}

export function buildTrapPrefOptions(traps = []) {
  const out = [{ value: "", label: "No preference" }];
  const seen = new Set();
  for (const t of Array.isArray(traps) ? traps : []) {
    if (!t?.id || seen.has(t.id)) continue;
    seen.add(t.id);
    const title = t.label || t.id;
    out.push({ value: t.id, label: t.time ? `${title} (${t.time})` : title });
  }
  for (const opt of TRAP_PREF_OPTIONS) {
    if (!opt.value || opt.value === "OUTER" || seen.has(opt.value)) continue;
    seen.add(opt.value);
    out.push(opt);
  }
  out.push({ value: "OUTER", label: "Outer / HQ Tail" });
  return out;
}

function shiftTileKey(k, dx, dy) {
  const { x, y } = parseTileKey(k);
  return tileKey(x + dx, y + dy);
}

export function expandBearMapGrid(rawConfig, direction, delta = 4) {
  const cfg = normalizeConfig(rawConfig);
  const step = Math.max(0, Math.floor(Number(delta) || 0));
  if (step <= 0) return cfg;

  if (direction === "east") {
    const actual = Math.min(step, 80 - cfg.width);
    if (actual <= 0) return cfg;
    return { ...cfg, width: cfg.width + actual };
  }
  if (direction === "south") {
    const actual = Math.min(step, 80 - cfg.height);
    if (actual <= 0) return cfg;
    return { ...cfg, height: cfg.height + actual };
  }
  if (direction === "west") {
    const actual = Math.min(step, 80 - cfg.width);
    if (actual <= 0) return cfg;
    return {
      ...cfg,
      width: cfg.width + actual,
      originX: cfg.originX - actual,
      templateOffsetX: cfg.templateOffsetX + actual,
      cities: cfg.cities.map((c) => ({ ...c, x: c.x + actual })),
      traps: cfg.traps.map((t) => ({ ...t, x: t.x + actual })),
      hqs: cfg.hqs.map((h) => ({ ...h, x: h.x + actual })),
      mines: cfg.mines.map((m) => ({ ...m, x: m.x + actual })),
      banners: cfg.banners.map((k) => shiftTileKey(k, actual, 0)),
      terrain: cfg.terrain.map((k) => shiftTileKey(k, actual, 0)),
      borders: cfg.borders.map((k) => shiftTileKey(k, actual, 0)),
    };
  }
  if (direction === "north") {
    const actual = Math.min(step, 80 - cfg.height);
    if (actual <= 0) return cfg;
    return {
      ...cfg,
      height: cfg.height + actual,
      originY: cfg.originY + actual,
      templateOffsetY: cfg.templateOffsetY + actual,
      cities: cfg.cities.map((c) => ({ ...c, y: c.y + actual })),
      traps: cfg.traps.map((t) => ({ ...t, y: t.y + actual })),
      hqs: cfg.hqs.map((h) => ({ ...h, y: h.y + actual })),
      mines: cfg.mines.map((m) => ({ ...m, y: m.y + actual })),
      banners: cfg.banners.map((k) => shiftTileKey(k, 0, actual)),
      terrain: cfg.terrain.map((k) => shiftTileKey(k, 0, actual)),
      borders: cfg.borders.map((k) => shiftTileKey(k, 0, actual)),
    };
  }
  return cfg;
}

export function normalizeConfig(raw) {
  const cfg = raw && typeof raw === "object" ? raw : {};
  const validSortKeys = new Set(BEAR_SORT_KEYS.map((k) => k.key));
  const rawSort = Array.isArray(cfg.sortOrder) ? cfg.sortOrder.filter((k) => validSortKeys.has(k)) : [];
  const sortOrder = [...new Set([...rawSort, ...DEFAULT_SORT_ORDER])];
  const lockMode = ["cities_only", "fixed", "none"].includes(cfg.lockMode)
    ? cfg.lockMode
    : cfg.fixedLocked === false
      ? "none"
      : "fixed";
  return {
    template: cfg.template || "",
    width: Math.max(20, Math.min(80, Number(cfg.width) || 30)),
    height: Math.max(20, Math.min(80, Number(cfg.height) || 24)),
    originX: Number.isFinite(Number(cfg.originX)) ? Number(cfg.originX) : 533,
    originY: Number.isFinite(Number(cfg.originY)) ? Number(cfg.originY) : 436,
    templateOffsetX: Number.isFinite(Number(cfg.templateOffsetX)) ? Number(cfg.templateOffsetX) : 0,
    templateOffsetY: Number.isFinite(Number(cfg.templateOffsetY)) ? Number(cfg.templateOffsetY) : 0,
    lockMode,
    fixedLocked: lockMode !== "none",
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

// Exact calibrated 125 zero-gap 2x2 city slots for NFG's State 713 30x24 layout
const rng2 = (a, b) => Array.from({ length: (b - a) / 2 + 1 }, (_, i) => a + 2 * i);
const NFG_LEFT = [1, 3, 5];
const NFG_EDGE = [23, 25, 27];
const NFG_MID = [12, 14, 16];
const NFG_WIDE = [0, 2, 4, 6, 8, 10, 18, 20, 22, 24, 26, 28];
const NFG_SLOT_ROWS = [
  NFG_LEFT, rng2(7, 21), [...NFG_LEFT, 23], rng2(7, 21), [...NFG_LEFT, ...NFG_EDGE], rng2(7, 21), [...NFG_LEFT, ...NFG_EDGE],
  NFG_MID, [...NFG_LEFT, ...NFG_EDGE], NFG_MID, [...NFG_LEFT, ...NFG_EDGE], NFG_MID, NFG_WIDE, NFG_MID, NFG_WIDE, NFG_MID,
  [1, 3, 5, 7, 18, 20, 22, 24, 26, 28], NFG_MID, [0, 2, 4, 6, 8, 10, 18, 25], NFG_MID, [18, 25], NFG_MID, [18, 25],
];

export function getNfg713Slots() {
  const out = [];
  NFG_SLOT_ROWS.forEach((cols, r) => cols.forEach((c) => out.push({ x: c, y: r })));
  return out;
}

/**
 * Just 2 clean starting choices:
 * - nfg_713: Calibrated NFG State 713 30x24 template (BT 2, BT 1, SIN 1, Lake, Iron mine, NFG HQ, 22 banners)
 * - blank: Clean 30x24 canvas with 1 center trap to build any custom hive (e.g., Trap 4 or future move)
 */
export function buildPresetConfig(presetId) {
  if (presetId === "blank") {
    return normalizeConfig({
      template: "blank",
      width: 30,
      height: 24,
      originX: 533,
      originY: 436,
      lockMode: "none",
      fixedLocked: false,
      traps: [{ id: "BT1", label: "BT 1", alliance: "NFG", time: "", color: TRAP_COLORS[0], x: 13, y: 10 }],
      hqs: [],
      banners: [],
      mines: [],
      terrain: [],
      borders: [],
      cities: [],
      sortOrder: [...DEFAULT_SORT_ORDER],
    });
  }

  // Exact calibrated NFG State 713 30x24 hive template
  const traps = [
    { id: "BT2", label: "BT 2", alliance: "NFG", time: "20:30 UTC", color: "#38BDF8", x: 8, y: 8 },
    { id: "BT1", label: "BT 1", alliance: "NFG", time: "15:30 UTC", color: "#F59E0B", x: 19, y: 8 },
    { id: "BT3", label: "SIN 1", alliance: "SIN", time: "SIN ZONE", color: "#10B981", x: 21, y: 19 },
  ];
  const hqs = [{ id: "hq1", label: "NFG", x: 9, y: 21 }];
  const mines = [{ id: "iron1", x: 9, y: 16, kind: "iron" }];

  const terrain = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 25; c < 30; c++) {
      terrain.push(tileKey(c, r));
    }
  }

  const banners = [
    [7, 0], [14, 0], [21, 0], [0, 3], [29, 4], [0, 10],
    [7, 7], [11, 7], [18, 7], [22, 7], [7, 11], [11, 11],
    [18, 11], [22, 11], [29, 11], [0, 17], [5, 20],
    [20, 18], [24, 18], [20, 22], [24, 22], [28, 18],
  ].map(([c, r]) => tileKey(c, r));

  return normalizeConfig({
    template: "nfg_713",
    width: 30,
    height: 24,
    originX: 533,
    originY: 436,
    lockMode: "cities_only",
    fixedLocked: true,
    traps,
    hqs,
    mines,
    banners,
    terrain,
    borders: [],
    cities: [],
    sortOrder: [...DEFAULT_SORT_ORDER],
  });
}

export const BEAR_PRESETS = [
  {
    id: "nfg_713",
    label: "NFG State 713 Template",
    hint: "Your existing calibrated 30×24 layout (BT 2 · BT 1 · SIN 1, Lake, Iron mine, NFG HQ & 22 banners)",
  },
  {
    id: "blank",
    label: "New Blank Map",
    hint: "Clean 30×24 grid with 1 trap to build a custom layout (e.g., Trap 4 or future hive)",
  },
];

/**
 * Cascading multi-sort comparator strictly supporting the 3 approved keys:
 * - rally_score (Bear Rally Score, higher is better)
 * - labyrinth (Labyrinth Rank, lower rank # is better)
 * - power (Account Power, higher is better)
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

function isNfg713Geometry(cfg) {
  if (cfg.template === "nfg_713") return true;
  if (cfg.width !== 30 || cfg.height !== 24) return false;
  const hasBT2 = cfg.traps.some((t) => t.x === 8 && t.y === 8);
  const hasBT1 = cfg.traps.some((t) => t.x === 19 && t.y === 8);
  return hasBT2 && hasBT1;
}

/**
 * Generates tightly packed, zero-gap 2x2 city slots around traps:
 * - On NFG State 713 geometry: uses the exact calibrated 125 zero-gap slot matrix first,
 *   verifying every slot against current obstacles/banners/locked cities.
 * - On custom/blank maps: locks to a consistent 2x2 parity grid (testing all 4 parities and
 *   picking the tightest, highest-density zero-gap packing around the traps) so cities sit flush
 *   shoulder-to-shoulder without random 1-tile slivers.
 */
export function packCitySlotsAroundTraps(rawConfig, { maxSlots = 130, keepUnlockedSlots = false } = {}) {
  const cfg = normalizeConfig(rawConfig);
  const seedCities = keepUnlockedSlots
    ? cfg.cities.map((c) => ({ ...c }))
    : cfg.cities.filter((c) => c.locked).map((c) => ({ ...c }));

  if (seedCities.length >= maxSlots) return seedCities;

  const baseCfg = { ...cfg, cities: seedCities };
  const occ = buildOccupancyMap(baseCfg);
  const trapCenters = cfg.traps.map((t) => ({ id: t.id, ...centerOf(t.x, t.y, 3, 3) }));
  if (trapCenters.length === 0) return seedCities;

  const nearestTrapInfo = (x, y) => {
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
    return { minDist, nearestTrap };
  };

  const placed = [...seedCities];
  const markCity = (x, y, id) => {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        occ.set(tileKey(x + dx, y + dy), { type: "city", id, x, y, w: 2, h: 2 });
      }
    }
  };

  // 1. NFG State 713 exact zero-gap 125-slot blueprint (handles existing & expanded maps!)
  if (isNfg713Geometry(cfg)) {
    const blueprint = getNfg713Slots()
      .map((s) => ({ x: s.x + cfg.templateOffsetX, y: s.y + cfg.templateOffsetY }))
      .map((s) => ({ ...s, ...nearestTrapInfo(s.x, s.y) }))
      .sort((a, b) => a.minDist - b.minDist || a.y - b.y || a.x - b.x);
    for (const cand of blueprint) {
      if (placed.length >= maxSlots) break;
      if (!canPlaceRect(baseCfg, cand.x, cand.y, 2, 2, { occ })) continue;
      const id = uid();
      markCity(cand.x, cand.y, id);
      placed.push({ id, x: cand.x, y: cand.y, memberId: "", locked: false, zone: cand.nearestTrap });
    }
    if (placed.length >= maxSlots) return placed;
  }

  // 2. Parity-locked zero-gap 2x2 grid packing for custom / blank maps (or overflow beyond blueprint)
  let bestParity = { px: 0, py: 0, score: -Infinity };
  for (let py = 0; py < 2; py++) {
    for (let px = 0; px < 2; px++) {
      let innerCount = 0;
      let totalValid = 0;
      for (let y = py; y <= cfg.height - 2; y += 2) {
        for (let x = px; x <= cfg.width - 2; x += 2) {
          if (!canPlaceRect(baseCfg, x, y, 2, 2, { occ })) continue;
          totalValid++;
          if (nearestTrapInfo(x, y).minDist <= 4.5) innerCount++;
        }
      }
      const sc = innerCount * 100 + totalValid;
      if (sc > bestParity.score) bestParity = { px, py, score: sc };
    }
  }

  const parityCandidates = [];
  for (let y = bestParity.py; y <= cfg.height - 2; y += 2) {
    for (let x = bestParity.px; x <= cfg.width - 2; x += 2) {
      if (!canPlaceRect(baseCfg, x, y, 2, 2, { occ })) continue;
      parityCandidates.push({ x, y, ...nearestTrapInfo(x, y) });
    }
  }
  parityCandidates.sort((a, b) => a.minDist - b.minDist || a.y - b.y || a.x - b.x);

  for (const cand of parityCandidates) {
    if (placed.length >= maxSlots) break;
    if (!canPlaceRect(baseCfg, cand.x, cand.y, 2, 2, { occ })) continue;
    const id = uid();
    markCity(cand.x, cand.y, id);
    placed.push({ id, x: cand.x, y: cand.y, memberId: "", locked: false, zone: cand.nearestTrap });
  }

  return placed;
}

/**
 * Multi-trap, halfway-line bridge-smart, 3-key multi-sort Auto-Fill engine.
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

  const lockedIds = new Set(cfg.cities.filter((c) => c.locked && c.memberId).map((c) => c.memberId));
  const excluded = excludeMemberIds instanceof Set ? excludeMemberIds : new Set();

  const poolIds = activeMembers
    .map((m) => m.id)
    .filter((id) => !lockedIds.has(id) && !excluded.has(id));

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
    maxSlots: Math.max(totalNeeded + 12, 125),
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

  // 1. Bridge members first: strictly prefer the equidistant halfway line between their two traps, then closest
  for (const bm of bridgeMembers) {
    const tA = trapMap.get(bm.trapA);
    const tB = trapMap.get(bm.trapB);
    const slot = takeBestSlot((s) => {
      const dA = distBetween(s._center, tA);
      const dB = distBetween(s._center, tB);
      return Math.abs(dA - dB) * 4 + (dA + dB) / 2;
    });
    if (!slot) break;
    slot.memberId = bm.id;
    slot.zone = `${bm.trapA}+${bm.trapB}`;
    placedCount++;
  }

  // 2. Round-robin across traps by rank so neighboring traps share borders fairly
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

  // 3. Unassigned members -> nearest open slot to any trap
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

  // 4. Outer / HQ Tail members -> farthest from traps (biased slightly toward HQ)
  const hqCenter = cfg.hqs.length > 0 ? centerOf(cfg.hqs[0].x, cfg.hqs[0].y, 3, 3) : null;
  for (const mId of outerMembers) {
    const slot = takeBestSlot((s) => {
      let minTrapDist = Infinity;
      for (const tid of trapIds) {
        const d = distBetween(s._center, trapMap.get(tid));
        if (d < minTrapDist) minTrapDist = d;
      }
      const hqBonus = hqCenter ? distBetween(s._center, hqCenter) * 0.25 : 0;
      return -minTrapDist + hqBonus;
    });
    if (!slot) break;
    slot.memberId = mId;
    slot.zone = "OUTER";
    placedCount++;
  }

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
    trapColor: city.zone && city.zone.includes("+") ? "#E2E8F0" : best.color || "#6FCBEA",
    dist: bestDist,
    ring: ringOfDistance(bestDist),
    marchSec: estMarchSeconds(bestDist),
  };
}

/**
 * Checks whether a city matches a trap filter pill ("ALL", "BT1", "BT2", "BT3", "BT4", "BRIDGE").
 */
export function cityMatchesTrapFilter(city, filterId, config) {
  if (!filterId || filterId === "ALL") return true;
  if (!city.memberId) return false;
  const z = city.zone || "";
  if (filterId === "BRIDGE") return z.includes("+");
  if (z) return z.split("+").includes(filterId);
  return cityMetrics(city, config).trapId === filterId;
}

/**
 * Parses shorthand Bear rally scores like "2.4B", "8b-10b", "1,8b", "850M", "120K", or raw numbers.
 */
export function parseBearScore(raw) {
  if (raw == null) return null;
  let s = String(raw).trim().toLowerCase();
  if (!s || s === "—" || s === "-") return null;
  s = s.split(/\s*-\s*/)[0].trim();
  s = /^\d+,\d{1,2}\s*[kmb]?$/.test(s) ? s.replace(",", ".") : s.replace(/,/g, "");
  const m = s.match(/^(\d+(?:\.\d+)?)\s*([kmb])?$/);
  if (!m) return null;
  const num = parseFloat(m[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = (m[2] || "").toUpperCase();
  if (unit === "B") return Math.round(num * 1e9);
  if (unit === "M") return Math.round(num * 1e6);
  if (unit === "K") return Math.round(num * 1e3);
  return Math.round(num);
}

/**
 * Bulk-parses pasted Bear preferences & rally scores, supporting BOTH:
 *   - Explicit IDs: "SleepyWhale, BT1, 2.4B" / "POP~ | BT1 + BT3 | 1.85B"
 *   - NFG Form time slots: "vikenti, 20:30, 8b-10b" / "Neevilwtired, 15:30+SIN, 3.1b" / "Cossack UKR, BOTH, 2.5b"
 */
function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function parseBearProfilePaste(text, members, trapsConfig = []) {
  const active = (members || []).filter((m) => m.status !== "left");
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Extract dynamic time/label matchers from the active map's traps
  const dynamicMatchers = [];
  for (const t of Array.isArray(trapsConfig) ? trapsConfig : []) {
    if (!t?.id) continue;
    const timeMatch = String(t.time || "").match(/\b\d{1,2}:\d{2}\b/);
    if (timeMatch) {
      dynamicMatchers.push({ trapId: t.id, re: new RegExp(`\\b${escapeRegExp(timeMatch[0])}(?:\\s*UTC)?\\b`, "gi") });
    }
    const lbl = String(t.label || "").trim();
    if (lbl && lbl.length >= 2 && !/^(?:BT\s*[1-4]|SIN\s*1)$/i.test(lbl)) {
      dynamicMatchers.push({ trapId: t.id, re: new RegExp(`\\b${escapeRegExp(lbl)}\\b`, "gi") });
    }
  }

  const matched = [];
  const unmatched = [];

  for (const line of lines) {
    const traps = [];
    for (const m of line.matchAll(/\b(?:BT|TRAP\s*)([1-4])\b/gi)) {
      traps.push(`BT${m[1]}`);
    }
    if (/\b15:30\b/i.test(line)) traps.push("BT1");
    if (/\b20:30\b/i.test(line)) traps.push("BT2");
    if (/\bBOTH\b/i.test(line)) {
      traps.push("BT1", "BT2");
    }
    if (/\bSIN\b/i.test(line)) traps.push("BT3");
    for (const dm of dynamicMatchers) {
      dm.re.lastIndex = 0;
      if (dm.re.test(line)) traps.push(dm.trapId);
    }

    const uniqueTraps = [...new Set(traps)];
    const isOuter = /\b(?:OUTER|TAIL|HQ|ALT)\b/i.test(line);

    let rallyScore = null;
    const scoreToken = line.match(
      /(?:^|[\s,|\-:/])(\d+(?:[.,]\d+)?\s*[kmb](?:\s*-\s*\d+(?:[.,]\d+)?\s*[kmb])?|\d{1,3}(?:,\d{3})+|\d{5,})(?:$|[\s,|\-:/])/i
    );
    if (scoreToken) {
      rallyScore = parseBearScore(scoreToken[1]);
    }

    let namePart = line;
    if (scoreToken) namePart = namePart.replace(scoreToken[0], " ");
    namePart = namePart
      .replace(/\b(?:BT|TRAP\s*)[1-4]\b/gi, " ")
      .replace(/\b(?:15:30|20:30)(?:\s*UTC)?\b/gi, " ")
      .replace(/\b(?:BOTH|SIN|OUTER|TAIL|UTC)\b/gi, " ");
    for (const dm of dynamicMatchers) {
      dm.re.lastIndex = 0;
      namePart = namePart.replace(dm.re, " ");
    }
    namePart = namePart
      .replace(/[|,;+/]+/g, " ")
      .replace(/\s+-\s+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (!namePart) {
      unmatched.push({ line, reason: "No player name detected" });
      continue;
    }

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

/**
 * Builds an auto-framed Live Hive map config from synced member_combat_stats rows.
 * Expands the base hive frame up to `maxRadius` tiles around traps so nearby edge/tail
 * cities appear automatically while faraway roamers (e.g. Sunfire Castle) are listed
 * in `awayMembers` instead of zooming out the map.
 */
export function buildLiveHiveConfig(
  baseConfig,
  liveHiveRows,
  members,
  { maxRadius = 40, pad = 2 } = {}
) {
  const base = normalizeConfig(baseConfig || buildPresetConfig("nfg_713"));
  const activeMembers = (members || []).filter((m) => m.status !== "left");
  const statsByMember = {};
  (liveHiveRows || []).forEach((s) => {
    if (s?.memberId) statsByMember[s.memberId] = s;
  });

  // Hive anchor in calibrated game coordinates (average of traps, or board center)
  let anchorGX = base.originX + base.width / 2;
  let anchorGY = base.originY - base.height / 2;
  if (base.traps.length > 0) {
    let sx = 0;
    let sy = 0;
    for (const t of base.traps) {
      const pt = tileToGameXY(t.x + 1.5, t.y + 1.5, base);
      sx += pt.x;
      sy += pt.y;
    }
    anchorGX = sx / base.traps.length;
    anchorGY = sy / base.traps.length;
  }

  const prevCityByMember = {};
  base.cities.forEach((c) => {
    if (c.memberId) prevCityByMember[c.memberId] = c;
  });

  const nowSec = Math.floor(Date.now() / 1000);
  const inFrame = [];
  const awayMembers = [];
  const unpositionedMembers = [];
  let shieldedCount = 0;
  let burningCount = 0;

  for (const m of activeMembers) {
    const s = statsByMember[m.id];
    if (!s || s.mapX == null || s.mapY == null) {
      unpositionedMembers.push({ memberId: m.id, name: m.name, rank: m.rank });
      continue;
    }
    const shielded = Boolean(s.shieldEndtime && s.shieldEndtime > nowSec);
    const burning = Boolean(s.burnEndtime && s.burnEndtime > nowSec);
    if (shielded) shieldedCount += 1;
    if (burning) burningCount += 1;

    const dist = Math.hypot(s.mapX - anchorGX, s.mapY - anchorGY);
    if (dist <= maxRadius) {
      const tile = gameXYToTile(s.mapX, s.mapY, base);
      inFrame.push({
        memberId: m.id,
        mapX: s.mapX,
        mapY: s.mapY,
        tile,
        shielded,
        burning,
        vip: s.vip ?? null,
        kills: s.kills ?? null,
        syncedAt: s.syncedAt || "",
      });
    } else {
      awayMembers.push({
        memberId: m.id,
        name: m.name,
        rank: m.rank,
        mapX: s.mapX,
        mapY: s.mapY,
        dist: Math.round(dist),
        shielded,
        burning,
      });
    }
  }

  // Expand frame symmetrically around traps + in-frame cities while preserving game calibration
  let expanded = base;
  if (inFrame.length > 0) {
    let minGX = 0;
    let maxGX = base.width;
    let minGY = 0;
    let maxGY = base.height;
    for (const item of inFrame) {
      if (item.tile.x - pad < minGX) minGX = item.tile.x - pad;
      if (item.tile.x + 2 + pad > maxGX) maxGX = item.tile.x + 2 + pad;
      if (item.tile.y - pad < minGY) minGY = item.tile.y - pad;
      if (item.tile.y + 2 + pad > maxGY) maxGY = item.tile.y + 2 + pad;
    }
    const expandW = Math.max(0, -minGX);
    const expandN = Math.max(0, -minGY);
    const expandE = Math.max(0, maxGX - base.width);
    const expandS = Math.max(0, maxGY - base.height);
    if (expandW > 0) expanded = expandBearMapGrid(expanded, "west", expandW);
    if (expandN > 0) expanded = expandBearMapGrid(expanded, "north", expandN);
    if (expandE > 0) expanded = expandBearMapGrid(expanded, "east", expandE);
    if (expandS > 0) expanded = expandBearMapGrid(expanded, "south", expandS);
  }

  const liveCities = [];
  for (const item of inFrame) {
    const t = gameXYToTile(item.mapX, item.mapY, expanded);
    if (t.x < 0 || t.y < 0 || t.x + 2 > expanded.width || t.y + 2 > expanded.height) {
      awayMembers.push({
        memberId: item.memberId,
        name: activeMembers.find((m) => m.id === item.memberId)?.name || "",
        rank: activeMembers.find((m) => m.id === item.memberId)?.rank || "",
        mapX: item.mapX,
        mapY: item.mapY,
        dist: Math.round(Math.hypot(item.mapX - anchorGX, item.mapY - anchorGY)),
        shielded: item.shielded,
        burning: item.burning,
      });
      continue;
    }
    const prev = prevCityByMember[item.memberId];
    liveCities.push({
      id: `live-${item.memberId}`,
      x: t.x,
      y: t.y,
      memberId: item.memberId,
      locked: Boolean(prev?.locked),
      zone: prev?.zone || "",
      shielded: item.shielded,
      burning: item.burning,
      vip: item.vip,
      kills: item.kills,
      syncedAt: item.syncedAt,
    });
  }

  awayMembers.sort((a, b) => a.dist - b.dist);

  return {
    config: { ...expanded, cities: liveCities },
    inFrameCount: liveCities.length,
    awayMembers,
    unpositionedMembers,
    shieldedCount,
    burningCount,
    maxRadius,
  };
}

/**
 * Compares the Live Hive against an optimal multi-sort + trap-preference arrangement
 * and returns the top highest-impact minimal moves & 2-way swaps (plus arrow overlays).
 */
export function suggestBearMapMoves({
  liveConfig,
  baseConfig,
  members,
  growth,
  labyrinthRanks,
  bearProfiles,
  sortOrder,
  maxSuggestions = 12,
}) {
  const liveCfg = normalizeConfig(liveConfig);
  const optBase = normalizeConfig(baseConfig || liveConfig);
  const activeMembers = (members || []).filter((m) => m.status !== "left");
  const memberById = Object.fromEntries(activeMembers.map((m) => [m.id, m]));
  const profileById = Object.fromEntries((bearProfiles || []).map((p) => [p.memberId, p]));
  const growthById = Object.fromEntries((growth || []).map((g) => [g.memberId, g]));
  const activeSort = Array.isArray(sortOrder) && sortOrder.length ? sortOrder : optBase.sortOrder;

  if (optBase.traps.length === 0 || activeMembers.length === 0) {
    return { suggestions: [], moveArrows: [], targetConfig: optBase, avgBeforeSec: 0, avgAfterSec: 0 };
  }

  const { config: targetConfig } = autoFillBearMap({
    config: optBase,
    members,
    growth,
    labyrinthRanks,
    bearProfiles,
    sortOrder: activeSort,
    includeUnassigned: true,
    keepUnlockedSlots: false,
  });

  const liveByMember = {};
  liveCfg.cities.forEach((c) => {
    if (c.memberId) liveByMember[c.memberId] = c;
  });

  const optByMember = {};
  targetConfig.cities.forEach((c) => {
    if (c.memberId) optByMember[c.memberId] = c;
  });

  const trapIds = new Set(optBase.traps.map((t) => t.id));
  const trapLabel = (id) => optBase.traps.find((t) => t.id === id)?.label || id;

  // Compute rank bonus from multi-sort order so strongest rallies prioritize first
  const cmpCtx = { memberById, growthById, labyrinthRanks, profileById };
  const rankedIds = activeMembers.map((m) => m.id).sort((a, b) => compareMembersForBear(a, b, activeSort, cmpCtx));
  const rankBonusById = {};
  rankedIds.forEach((id, idx) => {
    rankBonusById[id] = Math.max(0, Math.round(25 * (1 - idx / Math.max(1, rankedIds.length))));
  });

  const nearestTrapId = (city, cfg) => cityMetrics({ ...city, zone: "" }, cfg).trapId;

  let beforeSum = 0;
  let beforeCnt = 0;
  let afterSum = 0;
  let afterCnt = 0;
  const candidates = [];

  for (const m of activeMembers) {
    const optCity = optByMember[m.id];
    if (!optCity) continue;
    const curCity = liveByMember[m.id];
    if (curCity?.locked) continue;

    const pref = profileById[m.id] || {};
    const p1 = pref.primaryTrap && trapIds.has(pref.primaryTrap) ? pref.primaryTrap : "";
    const p2 = pref.secondaryTrap && trapIds.has(pref.secondaryTrap) ? pref.secondaryTrap : "";
    const allowedPref = new Set([p1, p2].filter(Boolean));

    const optGame = tileToGameXY(optCity.x, optCity.y, targetConfig);
    const toTile = gameXYToTile(optGame.x, optGame.y, liveCfg);
    const optM = cityMetrics(optCity, targetConfig);
    const optTrap = nearestTrapId(optCity, targetConfig);
    afterSum += optM.marchSec;
    afterCnt += 1;

    if (!curCity) {
      if (optM.ring <= 3) {
        candidates.push({
          id: `in-${m.id}`,
          kind: "bring_in",
          memberId: m.id,
          memberName: m.name,
          fromGame: null,
          toGame: optGame,
          fromTile: null,
          toTile,
          fromTrap: "",
          toTrap: optTrap,
          fromRing: 4,
          toRing: optM.ring,
          secSaved: Math.max(4, 22 - optM.marchSec),
          wrongTrap: false,
          reason: `${p1 ? `${trapLabel(p1)} pref · ` : ""}Outside hive → ${trapLabel(optTrap)} R${optM.ring} (${optM.marchSec}s)`,
          score: 36 + (4 - optM.ring) * 10 + (rankBonusById[m.id] || 0),
        });
      }
      continue;
    }

    const curGame = tileToGameXY(curCity.x, curCity.y, liveCfg);
    const curM = cityMetrics({ ...curCity, zone: "" }, liveCfg);
    const curTrap = curM.trapId;
    beforeSum += curM.marchSec;
    beforeCnt += 1;

    // Skip tiny 1-2 tile nudges
    const tileShift = Math.hypot(toTile.x - curCity.x, toTile.y - curCity.y);
    if (tileShift < 2.2) continue;

    const wrongTrap = allowedPref.size > 0 && !allowedPref.has(curTrap) && allowedPref.has(optTrap);
    const secSaved = curM.marchSec - optM.marchSec;
    const ringGain = curM.ring - optM.ring;

    if (!wrongTrap && secSaved < 3 && !(ringGain >= 1 && optM.ring <= 2)) continue;

    const parts = [];
    if (wrongTrap) parts.push(`${trapLabel(curTrap)} → ${trapLabel(optTrap)} (${trapLabel(p1)} pref)`);
    else parts.push(trapLabel(optTrap));
    if (ringGain > 0) parts.push(`R${curM.ring} → R${optM.ring}`);
    if (secSaved > 0) parts.push(`-${secSaved}s`);

    candidates.push({
      id: `mv-${m.id}`,
      kind: "move",
      memberId: m.id,
      memberName: m.name,
      fromGame: curGame,
      toGame: optGame,
      fromTile: { x: curCity.x, y: curCity.y },
      toTile,
      fromTrap: curTrap,
      toTrap: optTrap,
      fromRing: curM.ring,
      toRing: optM.ring,
      secSaved: Math.max(0, secSaved),
      wrongTrap,
      reason: parts.join(" · "),
      score:
        (wrongTrap ? 42 : 0) +
        Math.max(0, secSaved) * 4 +
        Math.max(0, ringGain) * 14 +
        (rankBonusById[m.id] || 0),
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  // Pair natural 2-way swaps when destination tile is occupied by another unpinned member
  const findOccupantAt = (tile, excludeMemberId) =>
    liveCfg.cities.find(
      (c) =>
        c.memberId &&
        c.memberId !== excludeMemberId &&
        !c.locked &&
        Math.abs(c.x - tile.x) <= 1 &&
        Math.abs(c.y - tile.y) <= 1
    );

  const used = new Set();
  const suggestions = [];
  const moveArrows = [];

  for (const cand of candidates) {
    if (suggestions.length >= maxSuggestions) break;
    if (used.has(cand.memberId)) continue;

    const occ = cand.toTile ? findOccupantAt(cand.toTile, cand.memberId) : null;
    if (cand.kind === "move" && occ && !used.has(occ.memberId)) {
      const occName = memberById[occ.memberId]?.name || "Player";
      const occGame = tileToGameXY(occ.x, occ.y, liveCfg);
      const swapId = `sw-${cand.memberId}-${occ.memberId}`;
      suggestions.push({
        id: swapId,
        kind: "swap",
        memberId: cand.memberId,
        partnerId: occ.memberId,
        memberName: cand.memberName,
        partnerName: occName,
        fromGame: cand.fromGame,
        toGame: occGame,
        fromTile: cand.fromTile,
        toTile: { x: occ.x, y: occ.y },
        secSaved: cand.secSaved,
        wrongTrap: cand.wrongTrap,
        reason: cand.reason,
        score: cand.score,
      });
      moveArrows.push({
        id: swapId,
        kind: "swap",
        from: cand.fromTile,
        to: { x: occ.x, y: occ.y },
        label: cand.memberName,
      });
      used.add(cand.memberId);
      used.add(occ.memberId);
    } else {
      suggestions.push(cand);
      if (cand.fromTile && cand.toTile) {
        moveArrows.push({
          id: cand.id,
          kind: "move",
          from: cand.fromTile,
          to: cand.toTile,
          label: cand.memberName,
        });
      }
      used.add(cand.memberId);
    }
  }

  return {
    suggestions,
    moveArrows,
    targetConfig,
    avgBeforeSec: beforeCnt ? Number((beforeSum / beforeCnt).toFixed(1)) : 0,
    avgAfterSec: afterCnt ? Number((afterSum / afterCnt).toFixed(1)) : 0,
  };
}

export function formatBearMovesDiscord(suggestions, mapName = "NFG Live Hive") {
  if (!suggestions || suggestions.length === 0) {
    return `🐻 **${mapName} — Hive Check**\nEveryone is already in a great spot!`;
  }
  const lines = [`## 🐻 ${mapName} — Suggested Hive Moves`, ""];
  suggestions.forEach((s, i) => {
    const toXY = s.toGame ? `X:${s.toGame.x} Y:${s.toGame.y}` : "—";
    if (s.kind === "swap") {
      const fromXY = s.fromGame ? `X:${s.fromGame.x} Y:${s.fromGame.y}` : "—";
      lines.push(`${i + 1}. **SWAP** **${s.memberName}** (${fromXY}) ↔ **${s.partnerName}** (${toXY}) — *${s.reason}*`);
    } else if (s.kind === "bring_in") {
      lines.push(`${i + 1}. **JOIN HIVE** **${s.memberName}** → ${toXY} — *${s.reason}*`);
    } else {
      const fromXY = s.fromGame ? `X:${s.fromGame.x} Y:${s.fromGame.y}` : "—";
      lines.push(`${i + 1}. **MOVE** **${s.memberName}**: ${fromXY} → ${toXY} — *${s.reason}*`);
    }
  });
  return lines.join("\n");
}
