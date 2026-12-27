import { CANYON_TEAMS, FOUNDRY_BUILDINGS, FOUNDRY_PHASES } from "./constants.js";
import { fmtDate } from "./formatters.js";
import { formatSeatDisplay, getFoundryMeta, getPairedSub } from "./seats.js";

function toMemberMap(members) {
  const map = {};
  (members || []).forEach((m) => {
    map[m.id] = m;
  });
  return map;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncate(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + "…").width > maxW) {
    s = s.slice(0, -1);
  }
  return s + "…";
}

function downloadCanvas(canvas, filename) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Could not generate PNG image"));
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      resolve();
    }, "image/png");
  });
}

function drawBackdrop(ctx, w, h) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#07101C");
  bg.addColorStop(0.5, "#0B1726");
  bg.addColorStop(1, "#08121E");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const glow1 = ctx.createRadialGradient(w * 0.85, h * 0.05, 10, w * 0.85, h * 0.05, w * 0.55);
  glow1.addColorStop(0, "rgba(111, 203, 234, 0.16)");
  glow1.addColorStop(1, "rgba(111, 203, 234, 0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, w, h);

  const glow2 = ctx.createRadialGradient(w * 0.12, h * 0.92, 10, w * 0.12, h * 0.92, w * 0.45);
  glow2.addColorStop(0, "rgba(59, 115, 140, 0.18)");
  glow2.addColorStop(1, "rgba(59, 115, 140, 0)");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, w, h);
}

function drawHeader(ctx, w, title, subtitle, badgeText, badgeColor) {
  const pad = 34;
  roundRect(ctx, pad, 24, w - pad * 2, 78, 14);
  const g = ctx.createLinearGradient(pad, 24, w - pad, 102);
  g.addColorStop(0, "rgba(22, 44, 70, 0.94)");
  g.addColorStop(1, "rgba(13, 27, 45, 0.94)");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "rgba(111, 203, 234, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#ECF5FA";
  ctx.font = "700 24px 'Plus Jakarta Sans', Segoe UI, Arial, sans-serif";
  ctx.fillText(truncate(ctx, title, w - pad * 2 - 210), pad + 20, 60);

  ctx.fillStyle = "#8DA5BD";
  ctx.font = "500 13px 'Plus Jakarta Sans', Segoe UI, Arial, sans-serif";
  ctx.fillText(subtitle, pad + 20, 84);

  // Badge on right
  ctx.font = "700 13px 'Geist Mono', Consolas, monospace";
  const bw = Math.max(110, ctx.measureText(badgeText).width + 28);
  const bx = w - pad - bw - 18;
  roundRect(ctx, bx, 46, bw, 34, 99);
  ctx.fillStyle = `${badgeColor}24`;
  ctx.fill();
  ctx.strokeStyle = `${badgeColor}99`;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = badgeColor;
  ctx.textAlign = "center";
  ctx.fillText(badgeText, bx + bw / 2, 68);
  ctx.textAlign = "left";
}

function drawTeamBox(ctx, x, y, w, h, title, accent, rows) {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = "rgba(16, 30, 48, 0.92)";
  ctx.fill();
  ctx.strokeStyle = "rgba(148, 179, 208, 0.16)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Accent top bar
  ctx.save();
  roundRect(ctx, x, y, w, h, 12);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, w, 4);
  ctx.restore();

  // Header
  ctx.fillStyle = accent;
  ctx.font = "700 13px 'Plus Jakarta Sans', Segoe UI, Arial, sans-serif";
  ctx.fillText(truncate(ctx, title.toUpperCase(), w - 28), x + 14, y + 26);

  ctx.strokeStyle = "rgba(148, 179, 208, 0.12)";
  ctx.beginPath();
  ctx.moveTo(x + 12, y + 36);
  ctx.lineTo(x + w - 12, y + 36);
  ctx.stroke();

  let ry = y + 57;
  rows.forEach((row) => {
    if (row.role) {
      ctx.font = "700 10.5px 'Geist Mono', Consolas, monospace";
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
    ctx.font = row.lead ? "700 13.5px 'Plus Jakarta Sans', Segoe UI, Arial, sans-serif" : "500 13px 'Plus Jakarta Sans', Segoe UI, Arial, sans-serif";
    ctx.fillText(truncate(ctx, row.text, x + w - textX - 14), textX, ry);
    ry += 25;
  });
}

/**
 * Generates a crisp high-DPI PNG graphic for a Foundry Battle legion plan.
 */
export async function exportFoundryPng(assignment, members, allianceName = "NFG") {
  const byId = toMemberMap(members);
  const seats = assignment.seats || {};
  const meta = getFoundryMeta(seats);
  const legion = assignment.legion === "LG2" ? "LG2" : "LG1";

  // Gather active buildings grouped by phase
  const phaseBlocks = FOUNDRY_PHASES.map((ph) => {
    const cards = FOUNDRY_BUILDINGS.filter((b) => b.phase === ph.phase)
      .map((b) => {
        const arr = Array.isArray(seats[b.key]) ? seats[b.key] : [];
        const rows = [];
        for (let i = 0; i < b.seats; i++) {
          const display = formatSeatDisplay(arr[i], getPairedSub(seats, b.key, i), byId);
          if (!display) continue;
          const role = i === 0 && b.firstRole ? b.firstRole : b.numberedRole ? `${b.numberedRole} ${i + 1}` : b.restRole || `#${i + 1}`;
          rows.push({ role, text: display, lead: i === 0 && !!b.firstRole });
        }
        if (rows.length === 0 && b.blankDefault) {
          rows.push({ role: b.firstRole || "Role", text: b.blankDefault, lead: true, muted: true });
        }
        if (b.key === "castle") {
          rows.push({ role: "Fillers", text: "All fillers send a march", muted: true });
        }
        if (b.key === "offensive" && rows.length > 0 && !arr.slice(1).some(Boolean)) {
          rows.push({ role: "Fillers", text: b.defaultFillersText || "Gathering team", muted: true });
        }
        if (rows.length === 0) return null;
        return { b, rows, height: 48 + rows.length * 25 + 8 };
      })
      .filter(Boolean);
    return { ph, cards };
  }).filter((p) => p.cards.length > 0);

  const W = 1080;
  const pad = 34;
  const gap = 16;
  const colW = (W - pad * 2 - gap) / 2;

  // Measure total height
  let y = 122;
  const placements = [];
  phaseBlocks.forEach(({ ph, cards }) => {
    placements.push({ kind: "phase", y, ph });
    y += 38;
    for (let i = 0; i < cards.length; i += 2) {
      const left = cards[i];
      const right = cards[i + 1];
      const fullWidth = !right && (left.b.key === "offensive" || cards.length === 1);
      const rowH = right ? Math.max(left.height, right.height) : left.height;
      placements.push({
        kind: "card",
        x: pad,
        y,
        w: fullWidth ? W - pad * 2 : colW,
        h: rowH,
        card: left,
      });
      if (right) {
        placements.push({ kind: "card", x: pad + colW + gap, y, w: colW, h: rowH, card: right });
      }
      y += rowH + gap;
    }
    y += 6;
  });

  // Footer note bar (includes customizable Heroes & Formations)
  const footerH = 74;
  const H = Math.max(380, y + footerH + 24);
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
    assignment.name || `Foundry Battle · ${legion}`,
    `${allianceName || "Alliance"} · ${assignment.date ? fmtDate(assignment.date) : "Foundry Lineup"} · RALLY ${meta.rallyRatio} · GARRISON ${meta.garrisonRatio}`,
    `FOUNDRY ${legion}`,
    "#F0AD4E"
  );

  placements.forEach((p) => {
    if (p.kind === "phase") {
      ctx.fillStyle = "#6FCBEA";
      ctx.font = "700 12.5px 'Geist Mono', Consolas, monospace";
      ctx.fillText(`PHASE ${p.ph.phase}  ·  ${p.ph.label.toUpperCase()}`, pad + 4, p.y + 20);
      ctx.strokeStyle = "rgba(111, 203, 234, 0.25)";
      ctx.beginPath();
      ctx.moveTo(pad, p.y + 28);
      ctx.lineTo(W - pad, p.y + 28);
      ctx.stroke();
    } else {
      drawTeamBox(ctx, p.x, p.y, p.w, p.h, p.card.b.label, p.card.b.accent, p.card.rows);
    }
  });

  const rJoin = meta.rallyJoiners.filter(Boolean).join(" / ");
  const gJoin = meta.garrisonJoiners.filter(Boolean).join(" / ");
  ctx.fillStyle = "#ECF5FA";
  ctx.font = "600 11.5px 'Geist Mono', Consolas, monospace";
  ctx.fillText(
    truncate(ctx, `RALLY (${meta.rallyRatio}): ${meta.rallyLead || "—"}${rJoin ? `  ·  Joiners: ${rJoin}` : ""}`, W - pad * 2),
    pad,
    H - 58
  );
  ctx.fillText(
    truncate(ctx, `GARRISON (${meta.garrisonRatio}): ${meta.garrisonLead || "—"}${gJoin ? `  ·  Joiners: ${gJoin}` : ""}`, W - pad * 2),
    pad,
    H - 40
  );

  ctx.fillStyle = "#657C94";
  ctx.font = "500 11.5px 'Plus Jakarta Sans', Segoe UI, Arial, sans-serif";
  ctx.fillText(
    "Primary / Sub format = paired backup · Join Discord voice & follow R4 calls · Generated by Alliance Command",
    pad,
    H - 20
  );

  await downloadCanvas(canvas, `${(assignment.name || `foundry-${legion.toLowerCase()}`).replace(/[^a-z0-9]+/gi, "-")}.png`);
}

/**
 * Generates a crisp high-DPI PNG graphic for a Canyon Clash plan.
 */
export async function exportCanyonPng(assignment, members, allianceName = "NFG") {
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

  // Layout: Row 1: Anchor (left) | Harass 3 (right); Row 2: Harass 1 (left) | Harass 2 (right); Row 3: Wall (full width, 2 cols inside or compact)
  const [anchor, h1, h2, h3, wall] = cards;
  const r1H = Math.max(anchor.height, h3.height);
  const r2H = Math.max(h1.height, h2.height);
  const wallHalf = Math.ceil(wall.rows.length / 2);
  const wallH = 48 + wallHalf * 25 + 10;
  const H = 124 + r1H + gap + r2H + gap + wallH + 54;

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

  let y = 122;
  drawTeamBox(ctx, pad, y, colW, r1H, `${anchor.team.label} (${anchor.rows.length}/${anchor.team.seats})`, anchor.team.accent, anchor.rows);
  drawTeamBox(ctx, pad + colW + gap, y, colW, r1H, `${h3.team.label} (${h3.rows.length}/${h3.team.seats})`, h3.team.accent, h3.rows);
  y += r1H + gap;

  drawTeamBox(ctx, pad, y, colW, r2H, `${h1.team.label} (${h1.rows.length}/${h1.team.seats})`, h1.team.accent, h1.rows);
  drawTeamBox(ctx, pad + colW + gap, y, colW, r2H, `${h2.team.label} (${h2.rows.length}/${h2.team.seats})`, h2.team.accent, h2.rows);
  y += r2H + gap;

  // Wall Team split into 2 clean columns inside a full-width card
  const wallW = W - pad * 2;
  drawTeamBox(ctx, pad, y, wallW, wallH, `${wall.team.label} (${wall.rows.length}/${wall.team.seats})`, wall.team.accent, wall.rows.slice(0, wallHalf));
  const rightWall = wall.rows.slice(wallHalf);
  let ry = y + 57;
  const rx = pad + wallW / 2 + 12;
  rightWall.forEach((row) => {
    ctx.font = "700 10.5px 'Geist Mono', Consolas, monospace";
    const rw = 74;
    roundRect(ctx, rx, ry - 13, rw, 19, 5);
    ctx.fillStyle = "rgba(148, 179, 208, 0.1)";
    ctx.fill();
    ctx.fillStyle = "#8DA5BD";
    ctx.textAlign = "center";
    ctx.fillText(row.role.toUpperCase(), rx + rw / 2, ry);
    ctx.textAlign = "left";
    ctx.fillStyle = "#ECF5FA";
    ctx.font = "500 13px 'Plus Jakarta Sans', Segoe UI, Arial, sans-serif";
    ctx.fillText(truncate(ctx, row.text, wallW / 2 - 110), rx + 84, ry);
    ry += 25;
  });

  ctx.fillStyle = "#657C94";
  ctx.font = "500 11.5px 'Plus Jakarta Sans', Segoe UI, Arial, sans-serif";
  ctx.fillText(
    "Primary / Sub format = paired backup · Never engage whales solo with Harassment · Generated by Alliance Command",
    pad,
    H - 22
  );

  await downloadCanvas(canvas, `${(assignment.name || "canyon-clash").replace(/[^a-z0-9]+/gi, "-")}.png`);
}
