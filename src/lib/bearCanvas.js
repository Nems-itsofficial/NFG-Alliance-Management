import { MINE_KINDS, cityMatchesTrapFilter, cityMetrics, normalizeConfig, parseTileKey } from "./bearMap.js";

const MINE_COLOR_MAP = Object.fromEntries(MINE_KINDS.map((m) => [m.key, m.color]));
const MINE_SHORT = { iron: "Fe", coal: "C", wood: "W", meat: "M" };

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

export function screenToGrid(sx, sy, viewport) {
  const gx = Math.floor((sx - viewport.offsetX) / viewport.tileSize);
  const gy = Math.floor((sy - viewport.offsetY) / viewport.tileSize);
  return { gx, gy };
}

export function clampViewport(viewport, config, canvasW, canvasH) {
  const cfg = normalizeConfig(config);
  const tileSize = Math.max(10, Math.min(56, viewport.tileSize));
  const boardW = cfg.width * tileSize;
  const boardH = cfg.height * tileSize;
  const margin = Math.min(96, Math.round(Math.min(canvasW, canvasH) * 0.25));
  const minOX = margin - boardW;
  const maxOX = canvasW - margin;
  const minOY = margin - boardH;
  const maxOY = canvasH - margin;
  return {
    tileSize,
    offsetX: Math.max(minOX, Math.min(maxOX, viewport.offsetX)),
    offsetY: Math.max(minOY, Math.min(maxOY, viewport.offsetY)),
  };
}

export function computeFitViewport(config, canvasW, canvasH) {
  const cfg = normalizeConfig(config);
  const pad = 16;
  const availW = Math.max(120, canvasW - pad * 2);
  const availH = Math.max(120, canvasH - pad * 2);
  const tileSize = Math.max(10, Math.min(48, Math.min(availW / cfg.width, availH / cfg.height)));
  const gridW = cfg.width * tileSize;
  const gridH = cfg.height * tileSize;
  return {
    tileSize,
    offsetX: Math.round((canvasW - gridW) / 2),
    offsetY: Math.round((canvasH - gridH) / 2),
  };
}

/**
 * Renders the full Bear Map grid onto a single hardware-accelerated HTML5 <canvas>.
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
  }
) {
  const cfg = normalizeConfig(rawConfig);
  const ts = viewport.tileSize;
  const ox = viewport.offsetX;
  const oy = viewport.offsetY;

  ctx.fillStyle = "#07101C";
  ctx.fillRect(0, 0, canvasW, canvasH);

  const boardW = cfg.width * ts;
  const boardH = cfg.height * ts;
  ctx.fillStyle = "#0B1726";
  ctx.fillRect(ox, oy, boardW, boardH);

  if (ts >= 9) {
    ctx.strokeStyle = "rgba(111, 203, 234, 0.075)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= cfg.width; x++) {
      const px = ox + x * ts + 0.5;
      ctx.moveTo(px, oy);
      ctx.lineTo(px, oy + boardH);
    }
    for (let y = 0; y <= cfg.height; y++) {
      const py = oy + y * ts + 0.5;
      ctx.moveTo(ox, py);
      ctx.lineTo(ox + boardW, py);
    }
    ctx.stroke();

    ctx.strokeStyle = "rgba(111, 203, 234, 0.15)";
    ctx.beginPath();
    for (let x = 0; x <= cfg.width; x += 5) {
      const px = ox + x * ts + 0.5;
      ctx.moveTo(px, oy);
      ctx.lineTo(px, oy + boardH);
    }
    for (let y = 0; y <= cfg.height; y += 5) {
      const py = oy + y * ts + 0.5;
      ctx.moveTo(ox, py);
      ctx.lineTo(ox + boardW, py);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(111, 203, 234, 0.34)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(ox + 0.5, oy + 0.5, boardW - 1, boardH - 1);

  // Fixed World Layer
  if (layers.fixed !== false) {
    for (const k of cfg.borders) {
      const { x, y } = parseTileKey(k);
      const px = ox + x * ts;
      const py = oy + y * ts;
      ctx.fillStyle = "rgba(236, 104, 91, 0.18)";
      ctx.fillRect(px + 0.5, py + 0.5, ts - 1, ts - 1);
      ctx.strokeStyle = "rgba(236, 104, 91, 0.42)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(px + 2, py + ts - 2);
      ctx.lineTo(px + ts - 2, py + 2);
      ctx.stroke();
    }

    for (const k of cfg.terrain) {
      const { x, y } = parseTileKey(k);
      const px = ox + x * ts;
      const py = oy + y * ts;
      ctx.fillStyle = "rgba(45, 92, 134, 0.48)";
      ctx.fillRect(px + 0.5, py + 0.5, ts - 1, ts - 1);
      ctx.strokeStyle = "rgba(111, 203, 234, 0.22)";
      ctx.lineWidth = 0.8;
      ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);
    }

    if (layers.mines !== false) {
      for (const m of cfg.mines) {
        const px = ox + m.x * ts + 1.5;
        const py = oy + m.y * ts + 1.5;
        const w = ts * 2 - 3;
        const h = ts * 2 - 3;
        const col = MINE_COLOR_MAP[m.kind] || "#94A3B8";
        roundRect(ctx, px, py, w, h, Math.max(3, ts * 0.2));
        ctx.fillStyle = "rgba(30, 44, 62, 0.92)";
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        if (ts >= 11) {
          ctx.fillStyle = col;
          ctx.font = `700 ${Math.max(8, Math.min(12, Math.floor(ts * 0.46)))}px "Geist Mono", monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(MINE_SHORT[m.kind] || "RSS", px + w / 2, py + h / 2);
        }
      }
    }
  }

  // Banners (1x1)
  if (layers.banners !== false) {
    for (const k of cfg.banners) {
      const { x, y } = parseTileKey(k);
      const px = ox + x * ts;
      const py = oy + y * ts;
      roundRect(ctx, px + 1.5, py + 1.5, ts - 3, ts - 3, 3);
      ctx.fillStyle = "rgba(242, 212, 76, 0.24)";
      ctx.fill();
      ctx.strokeStyle = "#F2D44C";
      ctx.lineWidth = 1.1;
      ctx.stroke();
      if (ts >= 13) {
        ctx.fillStyle = "#FFE985";
        ctx.font = `800 ${Math.max(7, Math.min(11, Math.floor(ts * 0.48)))}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("B", px + ts / 2, py + ts / 2 + 0.5);
      }
    }
  }

  // Alliance HQ (3x3)
  for (const hq of cfg.hqs) {
    const px = ox + hq.x * ts + 2;
    const py = oy + hq.y * ts + 2;
    const w = ts * 3 - 4;
    const h = ts * 3 - 4;
    const isSel = selected?.type === "hq" && selected.id === hq.id;
    roundRect(ctx, px, py, w, h, Math.max(4, ts * 0.24));
    ctx.fillStyle = "rgba(168, 85, 247, 0.22)";
    ctx.fill();
    ctx.strokeStyle = isSel ? "#FFFFFF" : "#C084FC";
    ctx.lineWidth = isSel ? 2.4 : 1.7;
    ctx.stroke();
    if (ts >= 10) {
      ctx.fillStyle = "#F3E8FF";
      ctx.font = `800 ${Math.max(9, Math.min(15, Math.floor(ts * 0.52)))}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(hq.label || "HQ", px + w / 2, py + h / 2);
    }
  }

  // Bear Traps (3x3)
  for (const trap of cfg.traps) {
    const px = ox + trap.x * ts + 2;
    const py = oy + trap.y * ts + 2;
    const w = ts * 3 - 4;
    const h = ts * 3 - 4;
    const color = trap.color || "#6FCBEA";
    const isSel = selected?.type === "trap" && selected.id === trap.id;
    const dimTrap = trapFilter !== "ALL" && trapFilter !== "BRIDGE" && trapFilter !== trap.id;

    ctx.save();
    if (dimTrap) ctx.globalAlpha = 0.32;
    ctx.shadowColor = color;
    ctx.shadowBlur = isSel ? 18 : 10;
    roundRect(ctx, px, py, w, h, Math.max(5, ts * 0.28));
    ctx.fillStyle = "rgba(18, 30, 48, 0.94)";
    ctx.fill();
    ctx.strokeStyle = isSel ? "#FFFFFF" : color;
    ctx.lineWidth = isSel ? 2.6 : 2.1;
    ctx.stroke();
    ctx.shadowBlur = 0;

    roundRect(ctx, px + 3, py + 3, w - 6, h - 6, Math.max(3, ts * 0.18));
    ctx.fillStyle = `${color}28`;
    ctx.fill();

    if (ts >= 9) {
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `800 ${Math.max(9, Math.min(16, Math.floor(ts * 0.56)))}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(trap.label || trap.id, px + w / 2, py + h / 2 - (trap.time && ts >= 15 ? ts * 0.22 : 0));
      if (trap.time && ts >= 15) {
        ctx.fillStyle = color;
        ctx.font = `700 ${Math.max(7, Math.min(10, Math.floor(ts * 0.31)))}px "Geist Mono", monospace`;
        ctx.fillText(fitLabel(ctx, trap.time, w - 8), px + w / 2, py + h / 2 + ts * 0.32);
      }
    }
    ctx.restore();
  }

  // Player Cities (2x2)
  if (layers.cities !== false) {
    for (const city of cfg.cities) {
      const px = ox + city.x * ts + 1.5;
      const py = oy + city.y * ts + 1.5;
      const w = ts * 2 - 3;
      const h = ts * 2 - 3;
      const member = city.memberId ? memberById[city.memberId] : null;
      const isLeft = member && member.status === "left";
      const isEmpty = !city.memberId || !member;
      const isSel = selected?.type === "city" && selected.id === city.id;
      const matches = cityMatchesTrapFilter(city, trapFilter, cfg);
      const metrics = cityMetrics(city, cfg);
      const rStyle = RING_STYLES[metrics.ring] || RING_STYLES[4];

      ctx.save();
      if (!matches && !isSel) ctx.globalAlpha = 0.2;

      roundRect(ctx, px, py, w, h, Math.max(3, ts * 0.22));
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

      if (!isEmpty && !isLeft && ts >= 12) {
        ctx.fillStyle = metrics.trapColor;
        ctx.fillRect(px + 2, py + 2, Math.max(3, ts * 0.2), Math.max(3, ts * 0.2));
      }

      if (city.locked && ts >= 11) {
        ctx.fillStyle = "#F2D44C";
        ctx.beginPath();
        ctx.arc(px + w - 5, py + 5, Math.max(2.2, ts * 0.13), 0, Math.PI * 2);
        ctx.fill();
      }

      if (ts >= 13) {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const label = isLeft ? "VACANT" : isEmpty ? "Empty" : member.name;
        const nameFont = Math.max(8, Math.min(12, Math.floor(ts * 0.38)));
        ctx.font = `${isLeft ? 800 : 600} ${nameFont}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = isLeft ? "#FF9E94" : isEmpty ? "#657C94" : "#ECF5FA";
        ctx.fillText(fitLabel(ctx, label, w - 5), px + w / 2, py + h * (ts >= 20 ? 0.42 : 0.5));

        if (ts >= 20 && !isEmpty) {
          ctx.font = `700 ${Math.max(7, Math.min(9.5, Math.floor(ts * 0.29)))}px "Geist Mono", monospace`;
          ctx.fillStyle = isLeft ? "#EC685B" : rStyle.tag;
          const sub = isLeft ? member.name : `R${metrics.ring} · ${metrics.marchSec}s`;
          ctx.fillText(fitLabel(ctx, sub, w - 5), px + w / 2, py + h * 0.74);
        }
      }
      ctx.restore();
    }
  }

  if (ghost && hoverCell) {
    const px = ox + hoverCell.gx * ts + 1;
    const py = oy + hoverCell.gy * ts + 1;
    const w = ghost.w * ts - 2;
    const h = ghost.h * ts - 2;
    roundRect(ctx, px, py, w, h, 4);
    ctx.fillStyle = ghost.valid ? "rgba(85, 201, 142, 0.28)" : "rgba(236, 104, 91, 0.30)";
    ctx.fill();
    ctx.strokeStyle = ghost.valid ? "#55C98E" : "#EC685B";
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
}
