import { CANYON_TEAMS, FOUNDRY_BUILDINGS, FOUNDRY_PHASES } from "./constants.js";
import { fmtDate } from "./formatters.js";
import { formatSeatDisplay, getFoundryMeta, getPairedSub } from "./seats.js";
import { normalizeConfig } from "./bearMap.js";
import { computeFitViewport, renderBearCanvas } from "./bearCanvas.js";

const FONT_SANS = "'Plus Jakarta Sans', 'Segoe UI', system-ui, Arial, sans-serif";
const FONT_MONO = "'Geist Mono', 'Cascadia Code', Consolas, monospace";

export const FOUNDRY_PNG_THEMES = {
  slate: {
    id: "slate",
    label: "Slate Dark",
    bgTop: "#0B121B",
    bgMid: "#0E1723",
    bgBot: "#091018",
    gridColor: "rgba(111, 203, 234, 0.045)",
    glowA: "rgba(111, 203, 234, 0.14)",
    glowB: "rgba(242, 201, 76, 0.08)",
    headerBgA: "rgba(21, 35, 53, 0.96)",
    headerBgB: "rgba(14, 24, 38, 0.96)",
    headerBorder: "rgba(111, 203, 234, 0.30)",
    badgeColor: "#F2C94C",
    title: "#F1F7FC",
    subtitle: "#94A9C1",
    phaseText: "#6FCBEA",
    phaseLine: "rgba(111, 203, 234, 0.24)",
    cardBg: "rgba(17, 28, 43, 0.94)",
    cardBorder: "rgba(148, 179, 208, 0.16)",
    cardDivider: "rgba(148, 179, 208, 0.13)",
    rowAlt: "rgba(255, 255, 255, 0.025)",
    leadRowBg: "rgba(242, 201, 76, 0.08)",
    primaryText: "#F2F7FC",
    subText: "#8BA5C0",
    slashText: "#56708A",
    mutedText: "#7C93AA",
    roleBg: "rgba(148, 179, 208, 0.11)",
    roleText: "#9CB3C9",
    leadRoleBg: "rgba(242, 201, 76, 0.20)",
    leadRoleText: "#F5D061",
    rallyAccent: "#4ADE80",
    garrisonAccent: "#6FCBEA",
    chipBg: "rgba(255, 255, 255, 0.055)",
    chipBorder: "rgba(148, 179, 208, 0.20)",
    chipText: "#ECF5FA",
    ratioText: "#FFFFFF",
    noticeBg: "rgba(242, 201, 76, 0.12)",
    noticeBorder: "rgba(242, 201, 76, 0.45)",
    noticeAccent: "#F2C94C",
    noticeText: "#FFF9E6",
    noticeBadgeInk: "#0B121B",
    footerText: "#6F869F",
    mapFrameBg: "#0D1724",
    accents: {
      proto1: "#38D39F",
      proto2: "#38D39F",
      boiler: "#F2C94C",
      transit: "#F59E0B",
      repair1: "#EC689A",
      repair2: "#EC689A",
      repair3: "#EC689A",
      repair4: "#EC689A",
      castle: "#6FCBEA",
      workshops: "#60A5FA",
      mercenary: "#A78BFA",
      arsenal: "#F59E0B",
      offensive: "#F87171",
    },
  },
  ember: {
    id: "ember",
    label: "Obsidian Ember",
    bgTop: "#121015",
    bgMid: "#18141B",
    bgBot: "#0E0C10",
    gridColor: "rgba(245, 158, 11, 0.04)",
    glowA: "rgba(251, 146, 60, 0.16)",
    glowB: "rgba(239, 68, 68, 0.10)",
    headerBgA: "rgba(38, 28, 30, 0.96)",
    headerBgB: "rgba(23, 19, 25, 0.96)",
    headerBorder: "rgba(251, 146, 60, 0.40)",
    badgeColor: "#FB923C",
    title: "#FAF6F2",
    subtitle: "#B8A9A0",
    phaseText: "#FBBF24",
    phaseLine: "rgba(251, 191, 36, 0.28)",
    cardBg: "rgba(28, 23, 30, 0.95)",
    cardBorder: "rgba(251, 191, 36, 0.14)",
    cardDivider: "rgba(255, 224, 190, 0.11)",
    rowAlt: "rgba(255, 224, 190, 0.025)",
    leadRowBg: "rgba(251, 146, 60, 0.10)",
    primaryText: "#FCF8F4",
    subText: "#B9A9A0",
    slashText: "#7D6A62",
    mutedText: "#97837A",
    roleBg: "rgba(255, 224, 190, 0.09)",
    roleText: "#C7B5AA",
    leadRoleBg: "rgba(251, 146, 60, 0.22)",
    leadRoleText: "#FDBA74",
    rallyAccent: "#4ADE80",
    garrisonAccent: "#38BDF8",
    chipBg: "rgba(255, 237, 213, 0.06)",
    chipBorder: "rgba(251, 191, 36, 0.22)",
    chipText: "#FFF7ED",
    ratioText: "#FFFFFF",
    noticeBg: "rgba(245, 158, 11, 0.14)",
    noticeBorder: "rgba(245, 158, 11, 0.52)",
    noticeAccent: "#FBBF24",
    noticeText: "#FFF7DF",
    noticeBadgeInk: "#121015",
    footerText: "#8C7870",
    mapFrameBg: "#120F14",
    accents: {
      proto1: "#34D399",
      proto2: "#34D399",
      boiler: "#FBBF24",
      transit: "#F97316",
      repair1: "#F472B6",
      repair2: "#F472B6",
      repair3: "#F472B6",
      repair4: "#F472B6",
      castle: "#FB923C",
      workshops: "#F59E0B",
      mercenary: "#C084FC",
      arsenal: "#F97316",
      offensive: "#F87171",
    },
  },
  day: {
    id: "day",
    label: "Day Light",
    bgTop: "#F1F5F9",
    bgMid: "#E8EEF5",
    bgBot: "#F4F7FA",
    gridColor: "rgba(15, 23, 42, 0.045)",
    glowA: "rgba(2, 132, 199, 0.10)",
    glowB: "rgba(217, 119, 6, 0.07)",
    headerBgA: "#FFFFFF",
    headerBgB: "#F8FAFC",
    headerBorder: "rgba(15, 23, 42, 0.14)",
    badgeColor: "#B45309",
    title: "#0F172A",
    subtitle: "#475569",
    phaseText: "#0369A1",
    phaseLine: "rgba(3, 105, 161, 0.22)",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(15, 23, 42, 0.12)",
    cardDivider: "rgba(15, 23, 42, 0.08)",
    rowAlt: "rgba(15, 23, 42, 0.025)",
    leadRowBg: "rgba(217, 119, 6, 0.08)",
    primaryText: "#0F172A",
    subText: "#475569",
    slashText: "#94A3B8",
    mutedText: "#64748B",
    roleBg: "rgba(15, 23, 42, 0.065)",
    roleText: "#334155",
    leadRoleBg: "rgba(217, 119, 6, 0.16)",
    leadRoleText: "#92400E",
    rallyAccent: "#15803D",
    garrisonAccent: "#0284C7",
    chipBg: "#F1F5F9",
    chipBorder: "rgba(15, 23, 42, 0.14)",
    chipText: "#0F172A",
    ratioText: "#0F172A",
    noticeBg: "#FFFBEB",
    noticeBorder: "#F59E0B",
    noticeAccent: "#B45309",
    noticeText: "#451A03",
    noticeBadgeInk: "#FFFFFF",
    footerText: "#64748B",
    mapFrameBg: "#E2E8F0",
    accents: {
      proto1: "#059669",
      proto2: "#059669",
      boiler: "#D97706",
      transit: "#EA580C",
      repair1: "#DB2777",
      repair2: "#DB2777",
      repair3: "#DB2777",
      repair4: "#DB2777",
      castle: "#0284C7",
      workshops: "#2563EB",
      mercenary: "#7C3AED",
      arsenal: "#EA580C",
      offensive: "#DC2626",
    },
  },
};

export const FOUNDRY_PNG_THEME_OPTIONS = Object.values(FOUNDRY_PNG_THEMES).map(({ id, label }) => ({ id, label }));

/**
 * Splits a phase's visible building cards into balanced rows with zero 1-card orphan slots for N >= 2.
 */
export function chunkFoundryCardsZeroOrphan(cards) {
  const n = cards.length;
  if (n <= 1) return [cards];
  if (n === 3 || n === 6) {
    const rows = [];
    for (let i = 0; i < n; i += 3) rows.push(cards.slice(i, i + 3));
    return rows;
  }
  if (n % 2 === 1 && n >= 5) {
    const rows = [cards.slice(0, 3)];
    for (let i = 3; i < n; i += 2) rows.push(cards.slice(i, i + 2));
    return rows;
  }
  const rows = [];
  for (let i = 0; i < n; i += 2) rows.push(cards.slice(i, i + 2));
  return rows;
}

let cachedFoundryMapPromise = null;
function loadFoundryMapImage() {
  if (cachedFoundryMapPromise) return cachedFoundryMapPromise;
  cachedFoundryMapPromise = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      cachedFoundryMapPromise = null;
      resolve(null);
    };
    img.src = "templates/foundry_map.jpg";
  });
  return cachedFoundryMapPromise;
}

function toMemberMap(members) {
  const map = {};
  (members || []).forEach((m) => {
    map[m.id] = m;
  });
  return map;
}

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function truncate(ctx, text, maxW) {
  if (!text || ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

function wrapText(ctx, text, maxW, maxLines = 5) {
  const paragraphs = String(text || "")
    .split(/\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length === 0 || maxLines <= 0) return [];
  const lines = [];
  let truncated = false;

  for (let pi = 0; pi < paragraphs.length; pi++) {
    const words = paragraphs[pi].split(/\s+/);
    let current = "";
    for (let wi = 0; wi < words.length; wi++) {
      const word = words[wi];
      const next = current ? `${current} ${word}` : word;
      if (ctx.measureText(next).width <= maxW) {
        current = next;
      } else {
        if (current) {
          lines.push(current);
          if (lines.length === maxLines) {
            truncated = true;
            break;
          }
          current = ctx.measureText(word).width <= maxW ? word : truncate(ctx, word, maxW);
        } else {
          lines.push(truncate(ctx, word, maxW));
          if (lines.length === maxLines) {
            truncated = wi < words.length - 1 || pi < paragraphs.length - 1;
            break;
          }
          current = "";
        }
      }
    }
    if (truncated) break;
    if (current) {
      lines.push(current);
      if (lines.length === maxLines) {
        if (pi < paragraphs.length - 1) truncated = true;
        break;
      }
    }
  }

  if (truncated && lines.length > 0) {
    const lastIdx = lines.length - 1;
    const base = lines[lastIdx].replace(/…$/, "").trimEnd();
    let withEllipsis = `${base}…`;
    while (withEllipsis.length > 1 && ctx.measureText(withEllipsis).width > maxW) {
      withEllipsis = `${withEllipsis.slice(0, -2).trimEnd()}…`;
    }
    lines[lastIdx] = withEllipsis;
  }
  return lines;
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Could not generate PNG image"));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

function downloadBlobFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function drawBackdrop(ctx, w, h, t = FOUNDRY_PNG_THEMES.slate) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, t.bgTop);
  bg.addColorStop(0.5, t.bgMid);
  bg.addColorStop(1, t.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = t.gridColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 40) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = 0; y <= h; y += 40) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();

  const glow1 = ctx.createRadialGradient(w * 0.88, h * 0.04, 10, w * 0.88, h * 0.04, w * 0.55);
  glow1.addColorStop(0, t.glowA);
  glow1.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, w, h);

  const glow2 = ctx.createRadialGradient(w * 0.1, h * 0.94, 10, w * 0.1, h * 0.94, w * 0.45);
  glow2.addColorStop(0, t.glowB);
  glow2.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, w, h);
}

function drawHeader(ctx, w, title, subtitle, badgeText, badgeColor, t = FOUNDRY_PNG_THEMES.slate) {
  const pad = 34;
  const hy = 26;
  const hh = 84;
  const hw = w - pad * 2;
  roundRect(ctx, pad, hy, hw, hh, 14);
  const g = ctx.createLinearGradient(pad, hy, pad + hw, hy + hh);
  g.addColorStop(0, t.headerBgA);
  g.addColorStop(1, t.headerBgB);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = t.headerBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = t.title;
  ctx.font = `800 28px ${FONT_SANS}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(truncate(ctx, title, hw - 220), pad + 24, hy + 42);

  ctx.fillStyle = t.subtitle;
  ctx.font = `500 13.5px ${FONT_SANS}`;
  ctx.fillText(truncate(ctx, subtitle, hw - 220), pad + 24, hy + 66);

  // Badge on right (clamped radius for crisp pill corners)
  ctx.font = `700 13px ${FONT_MONO}`;
  const bw = Math.max(132, ctx.measureText(badgeText).width + 32);
  const bh = 36;
  const bx = pad + hw - bw - 22;
  const by = hy + (hh - bh) / 2;
  roundRect(ctx, bx, by, bw, bh, bh / 2);
  ctx.fillStyle = `${badgeColor}22`;
  ctx.fill();
  ctx.strokeStyle = badgeColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = badgeColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(badgeText, bx + bw / 2, by + bh / 2 + 0.5);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}

function drawFoundryCard(ctx, x, y, w, h, title, accent, rows, t) {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = t.cardBg;
  ctx.fill();
  ctx.strokeStyle = t.cardBorder;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.save();
  roundRect(ctx, x, y, w, h, 12);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, w, 4);
  ctx.restore();

  ctx.fillStyle = accent;
  ctx.font = `800 13px ${FONT_SANS}`;
  ctx.textBaseline = "middle";
  ctx.fillText(truncate(ctx, title.toUpperCase(), w - 32), x + 16, y + 25);

  ctx.strokeStyle = t.cardDivider;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 14, y + 42);
  ctx.lineTo(x + w - 14, y + 42);
  ctx.stroke();

  const rowPitch = 30;
  let ry = y + 48;
  rows.forEach((row, idx) => {
    if (row.lead) {
      roundRect(ctx, x + 10, ry + 1, w - 20, rowPitch - 3, 6);
      ctx.fillStyle = t.leadRowBg;
      ctx.fill();
    } else if (idx % 2 === 1) {
      roundRect(ctx, x + 10, ry + 1, w - 20, rowPitch - 3, 6);
      ctx.fillStyle = t.rowAlt;
      ctx.fill();
    }

    const midY = ry + (rowPitch - 2) / 2;
    const rw = w < 390 ? 74 : 84;
    if (row.role) {
      roundRect(ctx, x + 16, midY - 10, rw, 20, 5);
      ctx.fillStyle = row.lead ? t.leadRoleBg : t.roleBg;
      ctx.fill();

      ctx.fillStyle = row.lead ? t.leadRoleText : t.roleText;
      ctx.font = `700 10px ${FONT_MONO}`;
      ctx.textAlign = "center";
      ctx.fillText(truncate(ctx, row.role.toUpperCase(), rw - 6), x + 16 + rw / 2, midY + 0.5);
      ctx.textAlign = "left";
    }

    const textX = row.role ? x + 16 + rw + 12 : x + 16;
    const availW = x + w - textX - 16;

    if (row.sub) {
      ctx.font = `700 14px ${FONT_SANS}`;
      const pW = ctx.measureText(row.primary).width;
      const sep = " / ";
      ctx.font = `500 13px ${FONT_SANS}`;
      const sepW = ctx.measureText(sep).width;

      if (pW + sepW + 24 < availW) {
        ctx.font = `700 14px ${FONT_SANS}`;
        ctx.fillStyle = t.primaryText;
        ctx.fillText(row.primary, textX, midY + 0.5);

        ctx.font = `500 13px ${FONT_SANS}`;
        ctx.fillStyle = t.slashText;
        ctx.fillText(sep, textX + pW, midY + 0.5);

        ctx.fillStyle = t.subText;
        ctx.fillText(truncate(ctx, row.sub, availW - pW - sepW), textX + pW + sepW, midY + 0.5);
      } else {
        ctx.font = `700 13.5px ${FONT_SANS}`;
        ctx.fillStyle = t.primaryText;
        ctx.fillText(truncate(ctx, `${row.primary} / ${row.sub}`, availW), textX, midY + 0.5);
      }
    } else {
      ctx.font = row.lead ? `800 14.5px ${FONT_SANS}` : row.muted ? `500 13px ${FONT_SANS}` : `600 14px ${FONT_SANS}`;
      ctx.fillStyle = row.muted ? t.mutedText : t.primaryText;
      ctx.fillText(truncate(ctx, row.primary, availW), textX, midY + 0.5);
    }

    ry += rowPitch;
  });
  ctx.textBaseline = "alphabetic";
}

function drawCompCard(ctx, x, y, w, h, title, accent, ratio, lead, joiners, t) {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = t.cardBg;
  ctx.fill();
  ctx.strokeStyle = t.cardBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.save();
  roundRect(ctx, x, y, w, h, 12);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, w, 5);
  ctx.restore();

  ctx.fillStyle = accent;
  ctx.font = `800 13px ${FONT_SANS}`;
  ctx.textBaseline = "middle";
  ctx.fillText(title, x + 20, y + 32);

  const ratioDisplay = String(ratio || "—").replace(/\s*\/\s*/g, " / ");
  ctx.font = `800 18px ${FONT_MONO}`;
  const rw = Math.max(122, ctx.measureText(ratioDisplay).width + 28);
  const rx = x + w - rw - 18;
  const ry = y + 16;
  const rh = 34;
  roundRect(ctx, rx, ry, rw, rh, 8);
  ctx.fillStyle = `${accent}20`;
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = t.ratioText;
  ctx.textAlign = "center";
  ctx.fillText(ratioDisplay, rx + rw / 2, ry + rh / 2 + 1);
  ctx.textAlign = "left";

  ctx.strokeStyle = t.cardDivider;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 18, y + 60);
  ctx.lineTo(x + w - 18, y + 60);
  ctx.stroke();

  ctx.fillStyle = t.mutedText;
  ctx.font = `700 10.5px ${FONT_MONO}`;
  ctx.fillText("LEAD HEROES", x + 20, y + 80);

  ctx.fillStyle = t.primaryText;
  ctx.font = `800 19px ${FONT_SANS}`;
  ctx.fillText(truncate(ctx, String(lead || "—").replace(/\s*\/\s*/g, " / "), w - 40), x + 20, y + 104);

  ctx.fillStyle = t.mutedText;
  ctx.font = `700 10.5px ${FONT_MONO}`;
  ctx.fillText("JOINER HEROES (FIRST SLOT)", x + 20, y + 136);

  const chipGap = 10;
  const chipW = (w - 40 - chipGap) / 2;
  const chipH = 34;
  const cleanJoiners = Array.from({ length: 4 }, (_, i) => String(joiners?.[i] || "").trim());
  cleanJoiners.forEach((hero, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = x + 20 + col * (chipW + chipGap);
    const cy = y + 150 + row * (chipH + 9);
    roundRect(ctx, cx, cy, chipW, chipH, 8);
    ctx.fillStyle = t.chipBg;
    ctx.fill();
    ctx.strokeStyle = t.chipBorder;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.font = `800 11px ${FONT_MONO}`;
    ctx.fillText(`${i + 1}`, cx + 13, cy + chipH / 2 + 0.5);

    ctx.fillStyle = hero ? t.chipText : t.mutedText;
    ctx.font = `700 14.5px ${FONT_SANS}`;
    ctx.fillText(truncate(ctx, hero || "—", chipW - 36), cx + 30, cy + chipH / 2 + 0.5);
  });

  ctx.textBaseline = "alphabetic";
}

function drawTeamBox(ctx, x, y, w, h, title, accent, rows) {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = "rgba(16, 30, 48, 0.92)";
  ctx.fill();
  ctx.strokeStyle = "rgba(148, 179, 208, 0.16)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.save();
  roundRect(ctx, x, y, w, h, 12);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, w, 4);
  ctx.restore();

  ctx.fillStyle = accent;
  ctx.font = `700 13px ${FONT_SANS}`;
  ctx.fillText(truncate(ctx, title.toUpperCase(), w - 28), x + 14, y + 26);

  ctx.strokeStyle = "rgba(148, 179, 208, 0.12)";
  ctx.beginPath();
  ctx.moveTo(x + 12, y + 36);
  ctx.lineTo(x + w - 12, y + 36);
  ctx.stroke();

  let ry = y + 57;
  rows.forEach((row) => {
    if (row.role) {
      ctx.font = `700 10.5px ${FONT_MONO}`;
      const rw = 74;
      roundRect(ctx, x + 14, ry - 13, rw, 19, 5);
      ctx.fillStyle = row.lead ? "rgba(242, 201, 76, 0.18)" : "rgba(148, 179, 208, 0.1)";
      ctx.fill();
      ctx.fillStyle = row.lead ? "#F2C94C" : "#8DA5BD";
      ctx.textAlign = "center";
      ctx.fillText(truncate(ctx, row.role.toUpperCase(), rw - 6), x + 14 + rw / 2, ry);
      ctx.textAlign = "left";
    }
    const textX = row.role ? x + 98 : x + 16;
    ctx.fillStyle = row.muted ? "#657C94" : "#ECF5FA";
    ctx.font = row.lead ? `700 13.5px ${FONT_SANS}` : `500 13px ${FONT_SANS}`;
    ctx.fillText(truncate(ctx, row.text, x + w - textX - 14), textX, ry);
    ry += 25;
  });
}

/**
 * Renders a crisp high-DPI PNG blob for a Foundry Battle legion plan.
 * Supports themes: "slate" (default), "ember", "day".
 */
export async function renderFoundryPngBlob(assignment, members, allianceName = "NFG", themeKey = "slate") {
  const t = FOUNDRY_PNG_THEMES[themeKey] || FOUNDRY_PNG_THEMES.slate;
  const byId = toMemberMap(members);
  const seats = assignment.seats || {};
  const meta = getFoundryMeta(seats);
  const hiddenSet = new Set(meta.hiddenBuildings || []);
  const legion = assignment.legion === "LG2" ? "LG2" : "LG1";
  const mCtx = document.createElement("canvas").getContext("2d");
  const mapImg = await loadFoundryMapImage();

  // Gather visible active buildings grouped by phase (no per-building comments)
  const resolveName = (v) => (v ? byId[v]?.name || v : "");
  const phaseBlocks = FOUNDRY_PHASES.map((ph) => {
    const cards = FOUNDRY_BUILDINGS.filter((b) => b.phase === ph.phase && !hiddenSet.has(b.key))
      .map((b) => {
        const arr = Array.isArray(seats[b.key]) ? seats[b.key] : [];
        const rows = [];
        for (let i = 0; i < b.seats; i++) {
          const pName = resolveName(arr[i]);
          const sName = resolveName(getPairedSub(seats, b.key, i));
          if (!pName && !sName) continue;
          const role = i === 0 && b.firstRole ? b.firstRole : b.numberedRole ? `${b.numberedRole} ${i + 1}` : b.restRole || `#${i + 1}`;
          rows.push({
            role,
            primary: pName || sName,
            sub: pName && sName ? sName : "",
            lead: i === 0 && Boolean(b.firstRole),
          });
        }
        if (rows.length === 0 && b.blankDefault) {
          rows.push({ role: b.firstRole || "Role", primary: b.blankDefault, sub: "", lead: true, muted: true });
        }
        if (b.key === "castle") {
          rows.push({ role: "Fillers", primary: "All fillers send a march", sub: "", muted: true });
        }
        if (b.key === "offensive" && rows.length > 0 && !arr.slice(1).some(Boolean)) {
          rows.push({ role: "Fillers", primary: b.defaultFillersText || "Gathering team", sub: "", muted: true });
        }
        if (rows.length === 0) return null;
        return { b, rows };
      })
      .filter(Boolean);
    return { ph, cards };
  }).filter((p) => p.cards.length > 0);

  const W = 1200;
  const pad = 34;
  const gap = 16;
  const innerW = W - pad * 2;
  const cardH = (c) => 48 + c.rows.length * 30 + 14;

  // Measure full vertical layout
  let y = 132;
  const phaseLayouts = [];
  phaseBlocks.forEach(({ ph, cards }) => {
    const headerY = y;
    y += 38;
    const placements = [];
    const rows = chunkFoundryCardsZeroOrphan(cards);
    rows.forEach((rowCards) => {
      const cols = rowCards.length;
      const colW = (innerW - gap * (cols - 1)) / cols;
      const rowH = Math.max(...rowCards.map(cardH));
      rowCards.forEach((c, i) => {
        placements.push({ x: pad + i * (colW + gap), y, w: colW, h: rowH, card: c });
      });
      y += rowH + gap;
    });
    phaseLayouts.push({ ph, headerY, placements });
    y += 10;
  });

  // Bottom Tactical Section: Foundry Map (left) + Enlarged Rally/Garrison Cards (right)
  const tacticalHeaderY = y;
  y += 38;
  const compCardH = 242;
  const compStackH = compCardH * 2 + gap;
  const tacticalY = y;
  const mapW = Math.round(innerW * 0.565);
  const compW = innerW - mapW - gap;
  y += compStackH + 18;

  // Enlarged General Notice / Instructions banner
  mCtx.font = `600 17px ${FONT_SANS}`;
  const noticeLines = meta.generalNotice.trim()
    ? wrapText(mCtx, meta.generalNotice.trim(), innerW - 68, 5)
    : [];
  const noticeY = y;
  const noticeH = noticeLines.length > 0 ? 52 + noticeLines.length * 26 + 18 : 0;
  if (noticeH > 0) y += noticeH + 14;
  y += 34;

  const H = y;
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  drawBackdrop(ctx, W, H, t);
  drawHeader(
    ctx,
    W,
    assignment.name || `Foundry Battle · ${legion}`,
    `${allianceName || "Alliance"}  ·  ${assignment.date ? fmtDate(assignment.date) : "Foundry Lineup"}  ·  30 Active / 10 Subs Roster`,
    `FOUNDRY ${legion}`,
    t.badgeColor,
    t
  );

  // Phases & building cards
  phaseLayouts.forEach(({ ph, headerY, placements }) => {
    ctx.fillStyle = t.phaseText;
    ctx.font = `700 13px ${FONT_MONO}`;
    ctx.fillText(`PHASE ${ph.phase}  ·  ${ph.label.toUpperCase()}`, pad + 4, headerY + 20);
    ctx.strokeStyle = t.phaseLine;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(pad, headerY + 29);
    ctx.lineTo(W - pad, headerY + 29);
    ctx.stroke();

    placements.forEach((p) => {
      const accent = t.accents[p.card.b.key] || p.card.b.accent || t.phaseText;
      drawFoundryCard(ctx, p.x, p.y, p.w, p.h, p.card.b.label, accent, p.card.rows, t);
    });
  });

  // Tactical section header
  ctx.fillStyle = t.phaseText;
  ctx.font = `700 13px ${FONT_MONO}`;
  ctx.fillText("BATTLEFIELD MAP  ·  TROOP COMPOSITIONS & HEROES", pad + 4, tacticalHeaderY + 20);
  ctx.strokeStyle = t.phaseLine;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(pad, tacticalHeaderY + 29);
  ctx.lineTo(W - pad, tacticalHeaderY + 29);
  ctx.stroke();

  // Left: Foundry Battle Map card
  roundRect(ctx, pad, tacticalY, mapW, compStackH, 12);
  ctx.fillStyle = t.cardBg;
  ctx.fill();
  ctx.strokeStyle = t.cardBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = t.phaseText;
  ctx.font = `800 13px ${FONT_SANS}`;
  ctx.textBaseline = "middle";
  ctx.fillText("FOUNDRY BATTLE MAP", pad + 18, tacticalY + 24);
  ctx.fillStyle = t.mutedText;
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.textAlign = "right";
  ctx.fillText("ARSENAL 1–4 MARKED", pad + mapW - 18, tacticalY + 24);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  const imgX = pad + 12;
  const imgY = tacticalY + 42;
  const imgW = mapW - 24;
  const imgH = compStackH - 54;
  ctx.save();
  roundRect(ctx, imgX, imgY, imgW, imgH, 9);
  ctx.fillStyle = t.mapFrameBg;
  ctx.fill();
  ctx.clip();
  if (mapImg && mapImg.naturalWidth > 0) {
    const iw = mapImg.naturalWidth;
    const ih = mapImg.naturalHeight;
    const ratio = Math.min(imgW / iw, imgH / ih);
    const dw = iw * ratio;
    const dh = ih * ratio;
    ctx.drawImage(mapImg, imgX + (imgW - dw) / 2, imgY + (imgH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = t.mutedText;
    ctx.font = `600 13px ${FONT_SANS}`;
    ctx.textAlign = "center";
    ctx.fillText("Foundry map unavailable", imgX + imgW / 2, imgY + imgH / 2);
    ctx.textAlign = "left";
  }
  ctx.restore();
  roundRect(ctx, imgX, imgY, imgW, imgH, 9);
  ctx.strokeStyle = t.cardDivider;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Right: Large Rally & Garrison Formation Cards
  const compX = pad + mapW + gap;
  drawCompCard(ctx, compX, tacticalY, compW, compCardH, "RALLY FORMATION & HEROES", t.rallyAccent, meta.rallyRatio, meta.rallyLead, meta.rallyJoiners, t);
  drawCompCard(ctx, compX, tacticalY + compCardH + gap, compW, compCardH, "GARRISON FORMATION & HEROES", t.garrisonAccent, meta.garrisonRatio, meta.garrisonLead, meta.garrisonJoiners, t);

  // Enlarged Important Notice / Instructions Banner
  if (noticeLines.length > 0) {
    roundRect(ctx, pad, noticeY, innerW, noticeH, 12);
    ctx.fillStyle = t.noticeBg;
    ctx.fill();
    ctx.strokeStyle = t.noticeBorder;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.save();
    roundRect(ctx, pad, noticeY, innerW, noticeH, 12);
    ctx.clip();
    ctx.fillStyle = t.noticeAccent;
    ctx.fillRect(pad, noticeY, 7, noticeH);
    ctx.restore();

    roundRect(ctx, pad + 26, noticeY + 17, 22, 22, 6);
    ctx.fillStyle = t.noticeAccent;
    ctx.fill();
    ctx.fillStyle = t.noticeBadgeInk;
    ctx.font = `800 14px ${FONT_SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", pad + 37, noticeY + 28.5);
    ctx.textAlign = "left";

    ctx.fillStyle = t.noticeAccent;
    ctx.font = `800 14px ${FONT_MONO}`;
    ctx.fillText("IMPORTANT NOTICE  /  INSTRUCTIONS", pad + 58, noticeY + 28.5);
    ctx.textBaseline = "alphabetic";

    ctx.fillStyle = t.noticeText;
    ctx.font = `600 17px ${FONT_SANS}`;
    noticeLines.forEach((line, i) => {
      ctx.fillText(line, pad + 26, noticeY + 64 + i * 26);
    });
  }

  // Footer credit
  ctx.fillStyle = t.footerText;
  ctx.font = `500 12px ${FONT_SANS}`;
  ctx.textAlign = "center";
  ctx.fillText(
    "Primary / Sub = paired backup  ·  Join Discord voice & follow R4 calls  ·  Generated by Alliance Command",
    W / 2,
    H - 16
  );
  ctx.textAlign = "left";

  const blob = await canvasToBlob(canvas);
  const safeName = (assignment.name || `foundry-${legion.toLowerCase()}`).replace(/[^a-z0-9]+/gi, "-");
  const suffix = t.id !== "slate" ? `-${t.id}` : "";
  return { blob, filename: `${safeName}${suffix}.png` };
}

export async function exportFoundryPng(assignment, members, allianceName = "NFG", themeKey = "slate") {
  const { blob, filename } = await renderFoundryPngBlob(assignment, members, allianceName, themeKey);
  downloadBlobFile(blob, filename);
}

/**
 * Renders a crisp high-DPI PNG blob for a Canyon Clash plan.
 */
export async function renderCanyonPngBlob(assignment, members, allianceName = "NFG") {
  const byId = toMemberMap(members);
  const seats = assignment.seats || {};

  const cards = CANYON_TEAMS.map((team) => {
    const arr = Array.isArray(seats[team.key]) ? seats[team.key] : [];
    const rows = [];
    for (let i = 0; i < team.seats; i++) {
      const display = formatSeatDisplay(arr[i], getPairedSub(seats, team.key, i), byId);
      if (display) rows.push({ role: `Seat ${i + 1}`, text: display, lead: team.key === "anchor" && i === 0 });
    }
    if (rows.length === 0) rows.push({ role: "Empty", text: "No players assigned", muted: true });
    return { team, rows, height: 48 + rows.length * 25 + 8 };
  });

  const W = 1080;
  const pad = 34;
  const gap = 16;
  const colW = (W - pad * 2 - gap) / 2;

  const [anchor, h1, h2, h3, wall] = cards;
  const r1H = Math.max(anchor.height, h3.height);
  const r2H = Math.max(h1.height, h2.height);
  const wallHalf = Math.ceil(wall.rows.length / 2);
  const wallH = 48 + wallHalf * 25 + 10;
  const H = 132 + r1H + gap + r2H + gap + wallH + 54;

  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  drawBackdrop(ctx, W, H);
  drawHeader(
    ctx,
    W,
    assignment.name || "Canyon Clash",
    `${allianceName || "Alliance"} · ${assignment.date ? fmtDate(assignment.date) : "Canyon Lineup"} · Equalize all 3 squads & Conscript in safe buildings`,
    "CANYON CLASH",
    "#6FCBEA"
  );

  let y = 130;
  drawTeamBox(ctx, pad, y, colW, r1H, `${anchor.team.label} (${anchor.rows.length}/${anchor.team.seats})`, anchor.team.accent, anchor.rows);
  drawTeamBox(ctx, pad + colW + gap, y, colW, r1H, `${h3.team.label} (${h3.rows.length}/${h3.team.seats})`, h3.team.accent, h3.rows);
  y += r1H + gap;

  drawTeamBox(ctx, pad, y, colW, r2H, `${h1.team.label} (${h1.rows.length}/${h1.team.seats})`, h1.team.accent, h1.rows);
  drawTeamBox(ctx, pad + colW + gap, y, colW, r2H, `${h2.team.label} (${h2.rows.length}/${h2.team.seats})`, h2.team.accent, h2.rows);
  y += r2H + gap;

  const wallW = W - pad * 2;
  drawTeamBox(ctx, pad, y, wallW, wallH, `${wall.team.label} (${wall.rows.length}/${wall.team.seats})`, wall.team.accent, wall.rows.slice(0, wallHalf));
  const rightWall = wall.rows.slice(wallHalf);
  let ry = y + 57;
  const rx = pad + wallW / 2 + 12;
  rightWall.forEach((row) => {
    ctx.font = `700 10.5px ${FONT_MONO}`;
    const rw = 74;
    roundRect(ctx, rx, ry - 13, rw, 19, 5);
    ctx.fillStyle = "rgba(148, 179, 208, 0.1)";
    ctx.fill();
    ctx.fillStyle = "#8DA5BD";
    ctx.textAlign = "center";
    ctx.fillText(row.role.toUpperCase(), rx + rw / 2, ry);
    ctx.textAlign = "left";
    ctx.fillStyle = "#ECF5FA";
    ctx.font = `500 13px ${FONT_SANS}`;
    ctx.fillText(truncate(ctx, row.text, wallW / 2 - 110), rx + 84, ry);
    ry += 25;
  });

  ctx.fillStyle = "#657C94";
  ctx.font = `500 11.5px ${FONT_SANS}`;
  ctx.fillText(
    "Primary / Sub format = paired backup · Never engage whales solo with Harassment · Generated by Alliance Command",
    pad,
    H - 22
  );

  const blob = await canvasToBlob(canvas);
  return {
    blob,
    filename: `${(assignment.name || "canyon-clash").replace(/[^a-z0-9]+/gi, "-")}.png`,
  };
}

export async function exportCanyonPng(assignment, members, allianceName = "NFG") {
  const { blob, filename } = await renderCanyonPngBlob(assignment, members, allianceName);
  downloadBlobFile(blob, filename);
}

/**
 * Renders a high-DPI PNG blob for a Bear Map hive layout (respects 45° / Top-Down view, Territory overlay & Trap filter).
 */
export async function renderBearMapPngBlob({
  mapRecord,
  config: rawConfig,
  members,
  layers = { cities: true, banners: true, mines: true, rings: true, fixed: true, territory: false },
  trapFilter = "ALL",
  viewAngle = "top",
  allianceName = "NFG",
}) {
  const cfg = normalizeConfig(rawConfig || mapRecord?.config);
  const memberById = toMemberMap(members);
  const seatedCount = cfg.cities.filter((c) => c.memberId && memberById[c.memberId]).length;
  const isIso = viewAngle === "iso";

  const W = 1440;
  const pad = 34;
  const mapW = W - pad * 2;
  const aspect = isIso
    ? ((cfg.width + cfg.height) * 0.56) / ((cfg.width + cfg.height) * Math.SQRT1_2)
    : cfg.height / Math.max(1, cfg.width);
  const mapH = Math.max(560, Math.min(920, Math.round(mapW * Math.max(0.54, Math.min(0.84, aspect)) + 44)));
  const headerBottom = 124;
  const footerH = 66;
  const H = headerBottom + mapH + footerH;

  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  drawBackdrop(ctx, W, H);

  const trapSummary = cfg.traps
    .map((t) => `${t.label || t.id}${t.time ? ` ${t.time}` : ""}`)
    .join(" · ");
  drawHeader(
    ctx,
    W,
    mapRecord?.name || "Bear Trap Hive Map",
    `${allianceName || "NFG"} · ${seatedCount} seated · ${cfg.width}×${cfg.height} grid${trapSummary ? ` · ${trapSummary}` : ""}`,
    isIso ? "45° IN-GAME VIEW" : "TOP-DOWN GRID",
    "#6FCBEA"
  );

  ctx.save();
  roundRect(ctx, pad, headerBottom, mapW, mapH, 14);
  ctx.fillStyle = "#07101C";
  ctx.fill();
  ctx.clip();

  ctx.save();
  ctx.translate(pad, headerBottom);
  const fitVp = computeFitViewport(cfg, mapW, mapH, viewAngle);
  renderBearCanvas(ctx, {
    width: mapW,
    height: mapH,
    config: cfg,
    viewport: fitVp,
    layers,
    memberById,
    selected: null,
    hoverCell: null,
    ghost: null,
    trapFilter,
    viewAngle,
    clearBackground: false,
  });
  ctx.restore();
  ctx.restore();

  roundRect(ctx, pad, headerBottom, mapW, mapH, 14);
  ctx.strokeStyle = "rgba(111, 203, 234, 0.34)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const legendItems = [
    { color: "#6FCBEA", label: "Ring 1" },
    { color: "#F0AD4E", label: "Ring 2" },
    { color: "#B14EFF", label: "Ring 3" },
    { color: "#657C94", label: "Ring 4" },
    { color: "#C084FC", label: "HQ (3×3)" },
    { color: "#F2D44C", label: "Banner" },
  ];
  if (layers.territory) {
    legendItems.push({ color: "rgba(192, 132, 252, 0.72)", label: "Territory (15×15 / 7×7)", soft: true });
  }

  let lx = pad;
  const ly = H - 30;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  legendItems.forEach((item) => {
    ctx.fillStyle = item.soft ? "rgba(168, 85, 247, 0.25)" : item.color;
    roundRect(ctx, lx, ly - 6, 12, 12, 3);
    ctx.fill();
    if (item.soft) {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    lx += 18;
    ctx.fillStyle = "#9FB6CC";
    ctx.font = `600 12px ${FONT_SANS}`;
    ctx.fillText(item.label, lx, ly + 0.5);
    lx += ctx.measureText(item.label).width + 20;
  });

  ctx.textAlign = "right";
  ctx.fillStyle = "#657C94";
  ctx.font = `500 12px ${FONT_SANS}`;
  ctx.fillText(
    `${trapFilter !== "ALL" ? `Filter: ${trapFilter} · ` : ""}Generated by Alliance Command`,
    W - pad,
    ly + 0.5
  );
  ctx.textAlign = "left";

  const blob = await canvasToBlob(canvas);
  const safe = (mapRecord?.name || "bear-map").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "");
  return {
    blob,
    filename: `${safe || "bear-map"}-${isIso ? "iso" : "top"}.png`,
  };
}

export async function exportBearMapPng(opts) {
  const { blob, filename } = await renderBearMapPngBlob(opts);
  downloadBlobFile(blob, filename);
}
