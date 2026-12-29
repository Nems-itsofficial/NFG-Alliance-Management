import { MINE_KINDS, cityMatchesTrapFilter, cityMetrics, normalizeConfig, parseTileKey, tileKey } from "./bearMap.js";

const MINE_COLOR_MAP = Object.fromEntries(MINE_KINDS.map((m) => [m.key, m.color]));
const MINE_SHORT = { iron: "Fe", coal: "C", wood: "W", meat: "M" };

export const ISO_X = Math.SQRT1_2; // ~0.7071 — 45° diamond projection
export const ISO_Y = 0.56;

const RING_STYLES = {
  1: { fill: "rgba(111, 203, 234, 0.24)", stroke: "#6FCBEA", tag: "#97E0F8" },
  2: { fill: "rgba(240, 173, 78, 0.20)", stroke: "#F0AD4E", tag: "#FFD08A" },
  3: { fill: "rgba(177, 78, 255, 0.19)", stroke: "#B14EFF", tag: "#D8B4FE" },
  4: { fill: "rgba(101, 124, 148, 0.20)", stroke: "#657C94", tag: "#9BB0C4" },
};

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fitLabel(ctx, text, maxW) {
  if (!text) return "";
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

export function gridToScreen(gx, gy, viewport, viewAngle = "top") {
  if (viewAngle === "iso") {
    return {
      sx: viewport.offsetX + (gx - gy) * viewport.tileSize * ISO_X,
      sy: viewport.offsetY + (gx + gy) * viewport.tileSize * ISO_Y,
    };
  }
  return {
    sx: viewport.offsetX + gx * viewport.tileSize,
    sy: viewport.offsetY + gy * viewport.tileSize,
  };
}

export function screenToGrid(sx, sy, viewport, viewAngle = "top") {
  if (viewAngle === "iso") {
    const du = (sx - viewport.offsetX) / (viewport.tileSize * ISO_X);
    const dv = (sy - viewport.offsetY) / (viewport.tileSize * ISO_Y);
    return {
      gx: Math.floor((du + dv) / 2),
      gy: Math.floor((dv - du) / 2),
    };
  }
  const gx = Math.floor((sx - viewport.offsetX) / viewport.tileSize);
  const gy = Math.floor((sy - viewport.offsetY) / viewport.tileSize);
  return { gx, gy };
}

function getBoardScreenBounds(cfg, tileSize, viewAngle = "top") {
  if (viewAngle === "iso") {
    return {
      minX: -cfg.height * tileSize * ISO_X,
      maxX: cfg.width * tileSize * ISO_X,
      minY: 0,
      maxY: (cfg.width + cfg.height) * tileSize * ISO_Y,
    };
  }
  return {
    minX: 0,
    maxX: cfg.width * tileSize,
    minY: 0,
    maxY: cfg.height * tileSize,
  };
}

export function clampViewport(viewport, config, canvasW, canvasH, viewAngle = "top") {
  const cfg = normalizeConfig(config);
  const tileSize = Math.max(10, Math.min(56, viewport.tileSize));
  const b = getBoardScreenBounds(cfg, tileSize, viewAngle);
  const margin = Math.min(96, Math.round(Math.min(canvasW, canvasH) * 0.25));
  const minOX = margin - b.maxX;
  const maxOX = canvasW - margin - b.minX;
  const minOY = margin - b.maxY;
  const maxOY = canvasH - margin - b.minY;
  return {
    tileSize,
    offsetX: Math.max(minOX, Math.min(maxOX, viewport.offsetX)),
    offsetY: Math.max(minOY, Math.min(maxOY, viewport.offsetY)),
  };
}

export function computeFitViewport(config, canvasW, canvasH, viewAngle = "top") {
  const cfg = normalizeConfig(config);
  const pad = 16;
  const availW = Math.max(120, canvasW - pad * 2);
  const availH = Math.max(120, canvasH - pad * 2);
  const b1 = getBoardScreenBounds(cfg, 1, viewAngle);
  const spanW = Math.max(1, b1.maxX - b1.minX);
  const spanH = Math.max(1, b1.maxY - b1.minY);
  const tileSize = Math.max(10, Math.min(48, Math.min(availW / spanW, availH / spanH)));
  const b = getBoardScreenBounds(cfg, tileSize, viewAngle);
  return {
    tileSize,
    offsetX: Math.round((canvasW - (b.maxX - b.minX)) / 2 - b.minX),
    offsetY: Math.round((canvasH - (b.maxY - b.minY)) / 2 - b.minY),
  };
}

/**
 * Computes the union set of grid tiles covered by Alliance Territory:
 * - HQ (3x3): 15x15 footprint ([hq.x - 6, hq.x + 8] x [hq.y - 6, hq.y + 8])
 * - Banner (1x1): 7x7 footprint ([bx - 3, bx + 3] x [by - 3, by + 3])
 */
export function computeTerritoryTiles(rawConfig) {
  const cfg = normalizeConfig(rawConfig);
  const tiles = new Set();

  const addRect = (x0, y0, x1, y1) => {
    const startX = Math.max(0, x0);
    const endX = Math.min(cfg.width - 1, x1);
    const startY = Math.max(0, y0);
    const endY = Math.min(cfg.height - 1, y1);
    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        tiles.add(tileKey(x, y));
      }
    }
  };

  for (const hq of cfg.hqs) {
    addRect(hq.x - 6, hq.y - 6, hq.x + 8, hq.y + 8);
  }
  for (const k of cfg.banners) {
    const { x, y } = parseTileKey(k);
    addRect(x - 3, y - 3, x + 3, y + 3);
  }
  return tiles;
}

function tracePoly(ctx, gx, gy, gw, gh, viewport, viewAngle, inset = 0) {
  const p0 = gridToScreen(gx + inset, gy + inset, viewport, viewAngle);
  const p1 = gridToScreen(gx + gw - inset, gy + inset, viewport, viewAngle);
  const p2 = gridToScreen(gx + gw - inset, gy + gh - inset, viewport, viewAngle);
  const p3 = gridToScreen(gx + inset, gy + gh - inset, viewport, viewAngle);
  ctx.beginPath();
  ctx.moveTo(p0.sx, p0.sy);
  ctx.lineTo(p1.sx, p1.sy);
  ctx.lineTo(p2.sx, p2.sy);
  ctx.lineTo(p3.sx, p3.sy);
  ctx.closePath();
}

function traceRectOrIso(ctx, gx, gy, gw, gh, viewport, viewAngle, inset = 0, radius = 0) {
  if (viewAngle === "iso") {
    tracePoly(ctx, gx, gy, gw, gh, viewport, "iso", inset);
    return;
  }
  const ts = viewport.tileSize;
  const px = viewport.offsetX + gx * ts + inset * ts;
  const py = viewport.offsetY + gy * ts + inset * ts;
  const w = Math.max(1, (gw - inset * 2) * ts);
  const h = Math.max(1, (gh - inset * 2) * ts);
  if (radius > 0) roundRect(ctx, px, py, w, h, radius);
  else {
    ctx.beginPath();
    ctx.rect(px, py, w, h);
  }
}

function drawTerritoryOverlay(ctx, cfg, viewport, viewAngle) {
  const territory = computeTerritoryTiles(cfg);
  if (territory.size === 0) return;

  ctx.save();
  ctx.fillStyle = "rgba(168, 85, 247, 0.14)";
  for (const k of territory) {
    const { x, y } = parseTileKey(k);
    traceRectOrIso(ctx, x, y, 1, 1, viewport, viewAngle, 0, 0);
    ctx.fill();
  }

  ctx.strokeStyle = "rgba(192, 132, 252, 0.72)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (const k of territory) {
    const { x, y } = parseTileKey(k);
    // North edge
    if (!territory.has(tileKey(x, y - 1))) {
      const a = gridToScreen(x, y, viewport, viewAngle);
      const b = gridToScreen(x + 1, y, viewport, viewAngle);
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
    }
    // South edge
    if (!territory.has(tileKey(x, y + 1))) {
      const a = gridToScreen(x, y + 1, viewport, viewAngle);
      const b = gridToScreen(x + 1, y + 1, viewport, viewAngle);
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
    }
    // West edge
    if (!territory.has(tileKey(x - 1, y))) {
      const a = gridToScreen(x, y, viewport, viewAngle);
      const b = gridToScreen(x, y + 1, viewport, viewAngle);
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
    }
    // East edge
    if (!territory.has(tileKey(x + 1, y))) {
      const a = gridToScreen(x + 1, y, viewport, viewAngle);
      const b = gridToScreen(x + 1, y + 1, viewport, viewAngle);
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
    }
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders the full Bear Map grid onto a single hardware-accelerated HTML5 <canvas>.
 * Supports both Top-Down Grid ("top") and 45° In-Game Diamond View ("iso").
 */
export function renderBearCanvas(
  ctx,
  {
    width: canvasW,
    height: canvasH,
    config: rawConfig,
    viewport,
    layers,
    memberById,
    selected,
    hoverCell,
    ghost,
    trapFilter = "ALL",
    viewAngle = "top",
    clearBackground = true,
    moveArrows = [],
    activeMoveId = null,
  }
) {
  const cfg = normalizeConfig(rawConfig);
  const ts = viewport.tileSize;
  const isIso = viewAngle === "iso";

  if (clearBackground) {
    ctx.fillStyle = "#07101C";
    ctx.fillRect(0, 0, canvasW, canvasH);
  }

  // Board backdrop
  traceRectOrIso(ctx, 0, 0, cfg.width, cfg.height, viewport, viewAngle, 0, 0);
  ctx.fillStyle = "#0B1726";
  ctx.fill();

  // Grid lines
  if (ts >= 9) {
    ctx.strokeStyle = "rgba(111, 203, 234, 0.075)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= cfg.width; x++) {
      const a = gridToScreen(x, 0, viewport, viewAngle);
      const b = gridToScreen(x, cfg.height, viewport, viewAngle);
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
    }
    for (let y = 0; y <= cfg.height; y++) {
      const a = gridToScreen(0, y, viewport, viewAngle);
      const b = gridToScreen(cfg.width, y, viewport, viewAngle);
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
    }
    ctx.stroke();

    ctx.strokeStyle = "rgba(111, 203, 234, 0.15)";
    ctx.beginPath();
    for (let x = 0; x <= cfg.width; x += 5) {
      const a = gridToScreen(x, 0, viewport, viewAngle);
      const b = gridToScreen(x, cfg.height, viewport, viewAngle);
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
    }
    for (let y = 0; y <= cfg.height; y += 5) {
      const a = gridToScreen(0, y, viewport, viewAngle);
      const b = gridToScreen(cfg.width, y, viewport, viewAngle);
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
    }
    ctx.stroke();
  }

  // Alliance Territory coverage overlay (15x15 HQ & 7x7 Banners)
  if (layers.territory) {
    drawTerritoryOverlay(ctx, cfg, viewport, viewAngle);
  }

  // Board outline
  traceRectOrIso(ctx, 0, 0, cfg.width, cfg.height, viewport, viewAngle, 0, 0);
  ctx.strokeStyle = "rgba(111, 203, 234, 0.34)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Fixed World Layer
  if (layers.fixed !== false) {
    for (const k of cfg.borders) {
      const { x, y } = parseTileKey(k);
      traceRectOrIso(ctx, x, y, 1, 1, viewport, viewAngle, 0.03, 0);
      ctx.fillStyle = "rgba(236, 104, 91, 0.18)";
      ctx.fill();
      ctx.strokeStyle = "rgba(236, 104, 91, 0.42)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      const a = gridToScreen(x + 0.12, y + 0.88, viewport, viewAngle);
      const b = gridToScreen(x + 0.88, y + 0.12, viewport, viewAngle);
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }

    for (const k of cfg.terrain) {
      const { x, y } = parseTileKey(k);
      traceRectOrIso(ctx, x, y, 1, 1, viewport, viewAngle, 0.03, 0);
      ctx.fillStyle = "rgba(45, 92, 134, 0.48)";
      ctx.fill();
      ctx.strokeStyle = "rgba(111, 203, 234, 0.22)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    if (layers.mines !== false) {
      for (const m of cfg.mines) {
        const col = MINE_COLOR_MAP[m.kind] || "#94A3B8";
        traceRectOrIso(ctx, m.x, m.y, 2, 2, viewport, viewAngle, 0.08, Math.max(3, ts * 0.2));
        ctx.fillStyle = "rgba(30, 44, 62, 0.92)";
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        if (ts >= 11) {
          const c = gridToScreen(m.x + 1, m.y + 1, viewport, viewAngle);
          ctx.fillStyle = col;
          ctx.font = `700 ${Math.max(8, Math.min(12, Math.floor(ts * (isIso ? 0.4 : 0.46))))}px "Geist Mono", monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(MINE_SHORT[m.kind] || "RSS", c.sx, c.sy);
        }
      }
    }
  }

  // Banners (1x1)
  if (layers.banners !== false) {
    for (const k of cfg.banners) {
      const { x, y } = parseTileKey(k);
      traceRectOrIso(ctx, x, y, 1, 1, viewport, viewAngle, 0.1, 3);
      ctx.fillStyle = "rgba(242, 212, 76, 0.24)";
      ctx.fill();
      ctx.strokeStyle = "#F2D44C";
      ctx.lineWidth = 1.1;
      ctx.stroke();
      if (ts >= 13) {
        const c = gridToScreen(x + 0.5, y + 0.5, viewport, viewAngle);
        ctx.fillStyle = "#FFE985";
        ctx.font = `800 ${Math.max(7, Math.min(11, Math.floor(ts * (isIso ? 0.42 : 0.48))))}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("B", c.sx, c.sy + 0.5);
      }
    }
  }

  // Alliance HQ (3x3)
  for (const hq of cfg.hqs) {
    const isSel = selected?.type === "hq" && selected.id === hq.id;
    traceRectOrIso(ctx, hq.x, hq.y, 3, 3, viewport, viewAngle, 0.09, Math.max(4, ts * 0.24));
    ctx.fillStyle = "rgba(168, 85, 247, 0.22)";
    ctx.fill();
    ctx.strokeStyle = isSel ? "#FFFFFF" : "#C084FC";
    ctx.lineWidth = isSel ? 2.4 : 1.7;
    ctx.stroke();
    if (ts >= 10) {
      const c = gridToScreen(hq.x + 1.5, hq.y + 1.5, viewport, viewAngle);
      ctx.fillStyle = "#F3E8FF";
      ctx.font = `800 ${Math.max(9, Math.min(15, Math.floor(ts * (isIso ? 0.46 : 0.52))))}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(hq.label || "HQ", c.sx, c.sy);
    }
  }

  // Bear Traps (3x3)
  for (const trap of cfg.traps) {
    const color = trap.color || "#6FCBEA";
    const isSel = selected?.type === "trap" && selected.id === trap.id;
    const dimTrap = trapFilter !== "ALL" && trapFilter !== "BRIDGE" && trapFilter !== trap.id;

    ctx.save();
    if (dimTrap) ctx.globalAlpha = 0.32;
    ctx.shadowColor = color;
    ctx.shadowBlur = isSel ? 18 : 10;
    traceRectOrIso(ctx, trap.x, trap.y, 3, 3, viewport, viewAngle, 0.09, Math.max(5, ts * 0.28));
    ctx.fillStyle = "rgba(18, 30, 48, 0.94)";
    ctx.fill();
    ctx.strokeStyle = isSel ? "#FFFFFF" : color;
    ctx.lineWidth = isSel ? 2.6 : 2.1;
    ctx.stroke();
    ctx.shadowBlur = 0;

    traceRectOrIso(ctx, trap.x, trap.y, 3, 3, viewport, viewAngle, 0.22, Math.max(3, ts * 0.18));
    ctx.fillStyle = `${color}28`;
    ctx.fill();

    if (ts >= 9) {
      const c = gridToScreen(trap.x + 1.5, trap.y + 1.5, viewport, viewAngle);
      const maxW = isIso ? ts * 3.1 : ts * 3 - 10;
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `800 ${Math.max(9, Math.min(16, Math.floor(ts * (isIso ? 0.5 : 0.56))))}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(trap.label || trap.id, c.sx, c.sy - (trap.time && ts >= 15 ? ts * 0.2 : 0));
      if (trap.time && ts >= 15) {
        ctx.fillStyle = color;
        ctx.font = `700 ${Math.max(7, Math.min(10, Math.floor(ts * 0.29)))}px "Geist Mono", monospace`;
        ctx.fillText(fitLabel(ctx, trap.time, maxW), c.sx, c.sy + ts * 0.3);
      }
    }
    ctx.restore();
  }

  // Player Cities (2x2) — sort back-to-front in iso mode so labels stack naturally
  if (layers.cities !== false) {
    const cityList = isIso
      ? [...cfg.cities].sort((a, b) => a.x + a.y - (b.x + b.y))
      : cfg.cities;

    for (const city of cityList) {
      const member = city.memberId ? memberById[city.memberId] : null;
      const isLeft = member && member.status === "left";
      const isEmpty = !city.memberId || !member;
      const isSel = selected?.type === "city" && selected.id === city.id;
      const matches = cityMatchesTrapFilter(city, trapFilter, cfg);
      const metrics = cityMetrics(city, cfg);
      const rStyle = RING_STYLES[metrics.ring] || RING_STYLES[4];

      ctx.save();
      if (!matches && !isSel) ctx.globalAlpha = 0.2;

      traceRectOrIso(ctx, city.x, city.y, 2, 2, viewport, viewAngle, 0.08, Math.max(3, ts * 0.22));
      if (isLeft) {
        ctx.fillStyle = "rgba(236, 104, 91, 0.26)";
      } else if (isEmpty) {
        ctx.fillStyle = "rgba(23, 41, 64, 0.55)";
      } else if (layers.rings !== false) {
        ctx.fillStyle = rStyle.fill;
      } else {
        ctx.fillStyle = `${metrics.trapColor}26`;
      }
      ctx.fill();

      ctx.save();
      if (isEmpty || isLeft) ctx.setLineDash([4, 2]);
      ctx.strokeStyle = isSel
        ? "#FFFFFF"
        : isLeft
          ? "#EC685B"
          : isEmpty
            ? "rgba(148, 179, 208, 0.38)"
            : layers.rings !== false
              ? rStyle.stroke
              : metrics.trapColor;
      ctx.lineWidth = isSel ? 2.5 : city.locked ? 1.8 : 1.25;
      ctx.stroke();
      ctx.restore();

      // Live Shield / Burn status halos (when present from Game Sync)
      if (!isEmpty && !isLeft && (city.shielded || city.burning)) {
        ctx.save();
        traceRectOrIso(ctx, city.x, city.y, 2, 2, viewport, viewAngle, -0.06, Math.max(4, ts * 0.28));
        if (city.burning) {
          ctx.strokeStyle = "#F97316";
          ctx.lineWidth = 2.1;
          ctx.shadowColor = "#F97316";
          ctx.shadowBlur = 9;
        } else {
          ctx.strokeStyle = "#38BDF8";
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 2.5]);
        }
        ctx.stroke();
        ctx.restore();
      }

      const c = gridToScreen(city.x + 1, city.y + 1, viewport, viewAngle);

      if (!isEmpty && !isLeft && ts >= 12) {
        ctx.fillStyle = metrics.trapColor;
        if (isIso) {
          const topPt = gridToScreen(city.x + 0.3, city.y + 0.3, viewport, "iso");
          ctx.beginPath();
          ctx.arc(topPt.sx, topPt.sy + 3, Math.max(2, ts * 0.12), 0, Math.PI * 2);
          ctx.fill();
        } else {
          const px = viewport.offsetX + city.x * ts + 1.5;
          const py = viewport.offsetY + city.y * ts + 1.5;
          ctx.fillRect(px + 2, py + 2, Math.max(3, ts * 0.2), Math.max(3, ts * 0.2));
        }
      }

      if (city.locked && ts >= 11) {
        ctx.fillStyle = "#F2D44C";
        ctx.beginPath();
        if (isIso) {
          const pinPt = gridToScreen(city.x + 1.72, city.y + 0.3, viewport, "iso");
          ctx.arc(pinPt.sx, pinPt.sy + 2, Math.max(2.1, ts * 0.12), 0, Math.PI * 2);
        } else {
          const px = viewport.offsetX + city.x * ts + 1.5;
          const py = viewport.offsetY + city.y * ts + 1.5;
          const w = ts * 2 - 3;
          ctx.arc(px + w - 5, py + 5, Math.max(2.2, ts * 0.13), 0, Math.PI * 2);
        }
        ctx.fill();
      }

      if (ts >= 13) {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const label = isLeft ? "VACANT" : isEmpty ? "Empty" : member.name;
        const maxLabelW = isIso ? ts * 1.95 : ts * 2 - 8;
        const nameFont = Math.max(8, Math.min(12, Math.floor(ts * (isIso ? 0.33 : 0.38))));
        ctx.font = `${isLeft ? 800 : 600} ${nameFont}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = isLeft ? "#FF9E94" : isEmpty ? "#657C94" : "#ECF5FA";
        const showSub = ts >= (isIso ? 24 : 20) && !isEmpty;
        ctx.fillText(fitLabel(ctx, label, maxLabelW), c.sx, c.sy - (showSub ? ts * 0.18 : 0));

        if (showSub) {
          ctx.font = `700 ${Math.max(7, Math.min(9.5, Math.floor(ts * (isIso ? 0.25 : 0.29))))}px "Geist Mono", monospace`;
          ctx.fillStyle = isLeft ? "#EC685B" : rStyle.tag;
          const sub = isLeft ? member.name : `R${metrics.ring} · ${metrics.marchSec}s`;
          ctx.fillText(fitLabel(ctx, sub, maxLabelW), c.sx, c.sy + ts * 0.24);
        }
      }
      ctx.restore();
    }
  }

  // Directional move / swap suggestion arrows
  if (Array.isArray(moveArrows) && moveArrows.length > 0) {
    for (const arrow of moveArrows) {
      if (!arrow?.from || !arrow?.to) continue;
      const a = gridToScreen(arrow.from.x + 1, arrow.from.y + 1, viewport, viewAngle);
      const b = gridToScreen(arrow.to.x + 1, arrow.to.y + 1, viewport, viewAngle);
      const dx = b.sx - a.sx;
      const dy = b.sy - a.sy;
      const len = Math.hypot(dx, dy);
      if (len < 6) continue;

      const isActive = activeMoveId && arrow.id === activeMoveId;
      const isDimmed = activeMoveId && !isActive;
      const color = arrow.kind === "swap" ? "#C084FC" : "#F59E0B";

      // Slight quadratic curve perpendicular to segment so overlapping arrows stay legible
      const nx = -dy / len;
      const ny = dx / len;
      const bend = Math.min(28, len * 0.14);
      const cx = (a.sx + b.sx) / 2 + nx * bend;
      const cy = (a.sy + b.sy) / 2 + ny * bend;

      ctx.save();
      ctx.globalAlpha = isDimmed ? 0.25 : isActive ? 1 : 0.86;
      ctx.strokeStyle = color;
      ctx.lineWidth = isActive ? 3.2 : 2.1;
      if (arrow.kind === "swap") ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.quadraticCurveTo(cx, cy, b.sx, b.sy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Arrowhead at destination aligned to tangent
      const ang = Math.atan2(b.sy - cy, b.sx - cx);
      const headLen = isActive ? 11 : 8.5;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(b.sx, b.sy);
      ctx.lineTo(b.sx - headLen * Math.cos(ang - 0.42), b.sy - headLen * Math.sin(ang - 0.42));
      ctx.lineTo(b.sx - headLen * Math.cos(ang + 0.42), b.sy - headLen * Math.sin(ang + 0.42));
      ctx.closePath();
      ctx.fill();

      // Origin dot
      ctx.beginPath();
      ctx.arc(a.sx, a.sy, isActive ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Destination dot for swaps
      if (arrow.kind === "swap") {
        const ang2 = Math.atan2(a.sy - cy, a.sx - cx);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(a.sx - (headLen - 1) * Math.cos(ang2 - 0.42), a.sy - (headLen - 1) * Math.sin(ang2 - 0.42));
        ctx.lineTo(a.sx - (headLen - 1) * Math.cos(ang2 + 0.42), a.sy - (headLen - 1) * Math.sin(ang2 + 0.42));
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Placement ghost
  if (ghost && hoverCell) {
    traceRectOrIso(ctx, hoverCell.gx, hoverCell.gy, ghost.w, ghost.h, viewport, viewAngle, 0.05, 4);
    ctx.fillStyle = ghost.valid ? "rgba(85, 201, 142, 0.28)" : "rgba(236, 104, 91, 0.30)";
    ctx.fill();
    ctx.strokeStyle = ghost.valid ? "#55C98E" : "#EC685B";
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
}
