import {
  CANYON_TEAMS,
  CLASSES,
  DURATION_LABELS,
  EMPTY_CLASS,
  FC_TROOP_LEVELS,
  FOUNDRY_BUILDINGS,
  RANKS_DESC,
  STRATEGY_LABELS,
} from "./constants.js";
import { fmtPower, formatTenure, splitRoles, todayStr, usesRoles } from "./formatters.js";
import { attendedEventIds, breakdownParts, computeReliability, isEventFinal } from "./reliability.js";
import { formatSeatDisplay, getFoundryMeta, getPairedSub } from "./seats.js";
import { cityMetrics, formatGameXY, normalizeConfig } from "./bearMap.js";

// Strip illegal XML 1.0 control chars and escape XML entities so Unicode game names never corrupt .xlsx XML.
export const escapeXml = (s) =>
  String(s)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

function autoFitCols(rows, minW = 10, maxW = 42) {
  if (!rows || rows.length === 0) return [];
  const isObj = !Array.isArray(rows[0]);
  const keys = isObj ? Object.keys(rows[0]) : null;
  const colCount = isObj ? keys.length : Math.max(...rows.map((r) => r.length));
  const widths = Array.from({ length: colCount }, (_, i) =>
    isObj ? Math.max(minW, String(keys[i]).length + 2) : minW
  );
  rows.forEach((row) => {
    for (let i = 0; i < colCount; i++) {
      const val = isObj ? row[keys[i]] : row[i];
      if (val === null || val === undefined) continue;
      const len = String(val).length + 2;
      if (len > widths[i]) widths[i] = Math.min(maxW, len);
    }
  });
  return widths.map((wch) => ({ wch }));
}

function sheetFromObjects(XLSX, rows, emptyHeaders) {
  const ws =
    rows.length > 0
      ? XLSX.utils.json_to_sheet(rows)
      : XLSX.utils.aoa_to_sheet([emptyHeaders]);
  ws["!cols"] = rows.length > 0 ? autoFitCols(rows) : autoFitCols([emptyHeaders]);
  return ws;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Safe tag-boundary replacement that handles both self-closing (<c .../>) and body (<c ...>...</c>) cells
// without ever letting regex backtrack across adjacent cells or rows.
function replaceTemplateCell(xml, cellRef, buildReplacement) {
  const openRe = new RegExp(`<c r="${cellRef}"([^>]*)>`);
  const match = openRe.exec(xml);
  if (!match) return xml;
  const start = match.index;
  const tag = match[0];
  const rawAttrs = match[1];
  if (tag.endsWith("/>")) {
    const attrs = rawAttrs.slice(0, -1);
    return xml.slice(0, start) + buildReplacement(attrs, true) + xml.slice(start + tag.length);
  }
  const closeIdx = xml.indexOf("</c>", start + tag.length);
  if (closeIdx === -1) return xml;
  return xml.slice(0, start) + buildReplacement(rawAttrs, false) + xml.slice(closeIdx + 4);
}

// Writes inline string while preserving the exact template cell style `s="..."`.
export function injectTemplateCell(xml, cellRef, displayName) {
  const nameXml = `<is><t xml:space="preserve">${escapeXml(displayName)}</t></is>`;
  return replaceTemplateCell(xml, cellRef, (attrs) => {
    const styleMatch = attrs.match(/s="(\d+)"/);
    const s = styleMatch ? ` s="${styleMatch[1]}"` : "";
    return `<c r="${cellRef}"${s} t="inlineStr">${nameXml}</c>`;
  });
}

// Clears cell content while preserving the exact template cell style `s="..."`.
export function clearTemplateCell(xml, cellRef) {
  return replaceTemplateCell(xml, cellRef, (attrs) => {
    const styleMatch = attrs.match(/s="(\d+)"/);
    const s = styleMatch ? ` s="${styleMatch[1]}"` : "";
    return `<c r="${cellRef}"${s}/>`;
  });
}

/**
 * Full structured Excel workbook (7 sheets):
 * Roster, Player Data, Events, Participation, Canyon Plans, Foundry Plans, Custom Plans
 */
export async function exportFullExcel({
  config,
  members,
  growth,
  events,
  participation,
  canyonAssignments,
  foundryAssignments,
  customAssignments,
  labyrinthRanks,
}) {
  const XLSX = await import("xlsx");
  const today = todayStr();
  const rel = computeReliability(participation, events, today);
  const finalSet = attendedEventIds(participation);

  const memberById = {};
  members.forEach((m) => {
    memberById[m.id] = m;
  });
  const growthById = {};
  growth.forEach((g) => {
    growthById[g.memberId] = g;
  });
  const canyonById = {};
  (canyonAssignments || []).forEach((c) => {
    canyonById[c.id] = c;
  });
  const foundryById = {};
  (foundryAssignments || []).forEach((f) => {
    foundryById[f.id] = f;
  });
  const eventById = {};
  events.forEach((e) => {
    eventById[e.id] = e;
  });

  // 1. Roster
  const rankOrder = Object.fromEntries(RANKS_DESC.map((r, i) => [r, i]));
  const sortedMembers = [...members].sort((a, b) => {
    if ((a.status === "left") !== (b.status === "left")) return a.status === "left" ? 1 : -1;
    const ra = rankOrder[a.rank] ?? 99;
    const rb = rankOrder[b.rank] ?? 99;
    if (ra !== rb) return ra - rb;
    return Number(growthById[b.id]?.power || -1) - Number(growthById[a.id]?.power || -1);
  });

  const rosterRows = sortedMembers.map((m) => ({
    Name: m.name,
    "Game ID": m.gameId || "",
    "Search Tags / Aliases": (m.aliases || []).join(", "),
    Rank: m.rank,
    "Rank Label": config.rankLabels?.[m.rank] || "",
    "Custom Role": m.customRole || "",
    Status: m.status,
    Power: growthById[m.id]?.power ?? "",
    "Join Date": m.joinDate || "",
    "Left Date": m.leftDate || "",
    Tenure: formatTenure(m.joinDate, m.leftDate || null),
    Notes: m.notes || "",
  }));

  // 2. Player Data
  const growthMemberIds = new Set(growth.map((g) => g.memberId));
  const playerDataMembers = sortedMembers.filter(
    (m) => m.status !== "left" || growthMemberIds.has(m.id)
  );
  const growthRows = playerDataMembers.map((m) => {
    const g = growthById[m.id];
    const r = rel[m.id];
    const c = (k) => g?.classes?.[k] || EMPTY_CLASS;
    return {
      Member: m.name,
      Rank: m.rank,
      Status: m.status,
      Power: g?.power ?? "",
      "Power (Formatted)": g?.power !== "" && g?.power != null ? fmtPower(g.power) : "",
      "Previous Power": g?.previousPower ?? "",
      "Furnace Level": g?.furnaceLevel || "",
      "Infantry Tier": c("infantry").troopTier,
      "Infantry FC": c("infantry").fcTroopLevel,
      "Infantry T12 Skills": c("infantry").troopTier === "T12" ? c("infantry").t12Skills : "",
      "Lancer Tier": c("lancer").troopTier,
      "Lancer FC": c("lancer").fcTroopLevel,
      "Lancer T12 Skills": c("lancer").troopTier === "T12" ? c("lancer").t12Skills : "",
      "Marksman Tier": c("marksman").troopTier,
      "Marksman FC": c("marksman").fcTroopLevel,
      "Marksman T12 Skills": c("marksman").troopTier === "T12" ? c("marksman").t12Skills : "",
      "Labyrinth Score": g?.labyrinthScore ?? "",
      "Labyrinth Rank": labyrinthRanks[m.id]?.rank ?? "",
      "Events Attended": r ? `${r.attended}/${r.signUps}` : "",
      "Recent Unreliability %": r?.trendVisible ? Math.round(r.recent.rate * 100) : "",
      Flagged: r?.flagged ? "Yes" : "No",
      Updated: g?.updatedDate || "",
    };
  });

  // 3. Events
  const eventRows = [...events]
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .map((e) => {
      const rows = participation.filter((p) => p.eventId === e.id);
      const signed = rows.filter((p) => p.signedUp).length;
      const attended = rows.filter((p) => p.attended).length;
      const partial = rows.filter(
        (p) =>
          p.attended &&
          p.durationStatus &&
          p.durationStatus !== "full" &&
          !(usesRoles(e.type) && p.role === "sub")
      ).length;
      const noShows = rows.filter((p) => p.signedUp && !p.attended).length;
      const pending = !isEventFinal(e, today, finalSet);
      const linkedPlan =
        e.linkedType === "canyon"
          ? canyonById[e.linkedId]?.name || ""
          : e.linkedType === "foundry"
            ? foundryById[e.linkedId]?.name || ""
            : "";
      return {
        Date: e.date,
        Type: e.type,
        Name: e.name,
        Session: e.session || "",
        Mode: e.mode === "strategy" ? "Battle Record" : "Score Record",
        "Linked Plan": linkedPlan,
        "Signed Up": signed,
        Attended: attended,
        Partial: partial,
        "No-Shows": pending ? "Pending" : noShows,
        "Show-up Rate %": pending ? "Pending" : signed > 0 ? Math.round((attended / signed) * 100) : 0,
      };
    });

  // 4. Participation
  const partRows = participation
    .map((p) => {
      const ev = eventById[p.eventId];
      const m = memberById[p.memberId];
      return {
        Date: ev?.date || "",
        Event: ev ? ev.name : p.eventId,
        Session: ev?.session || "",
        Member: m ? m.name : p.memberId,
        Rank: m?.rank || "",
        "Signed Up": p.signedUp ? "Yes" : "No",
        Attended: p.attended ? "Yes" : "No",
        Role: usesRoles(ev?.type) ? (p.role === "sub" ? "Sub" : "Joiner") : "",
        Duration:
          p.attended && !(usesRoles(ev?.type) && p.role === "sub")
            ? DURATION_LABELS[p.durationStatus || "full"]
            : "",
        Score: p.score ?? "",
        Strategy: p.strategy ? STRATEGY_LABELS[p.strategy] || p.strategy : "",
        Notes: p.note || "",
      };
    })
    .sort((a, b) => (b.Date || "").localeCompare(a.Date || "") || a.Event.localeCompare(b.Event) || a.Member.localeCompare(b.Member));

  // 5. Canyon Plans
  const canyonRows = [];
  (canyonAssignments || []).forEach((plan) => {
    const seats = plan.seats || {};
    CANYON_TEAMS.forEach((team) => {
      const arr = seats[team.key] || [];
      for (let i = 0; i < team.seats; i++) {
        const display = formatSeatDisplay(arr[i], getPairedSub(seats, team.key, i), memberById);
        if (!display) continue;
        const m = memberById[arr[i]];
        canyonRows.push({
          Plan: plan.name,
          Date: plan.date || "",
          Team: team.label,
          Seat: i + 1,
          Player: display,
          "Labyrinth Rank": m && labyrinthRanks[m.id] ? `#${labyrinthRanks[m.id].rank}` : "",
        });
      }
    });
  });

  // 6. Foundry Plans
  const foundryRows = [];
  (foundryAssignments || []).forEach((plan) => {
    const seats = plan.seats || {};
    const hiddenSet = new Set(getFoundryMeta(seats).hiddenBuildings || []);
    FOUNDRY_BUILDINGS.forEach((b) => {
      if (hiddenSet.has(b.key)) return;
      const arr = seats[b.key] || [];
      for (let i = 0; i < b.seats; i++) {
        const display = formatSeatDisplay(arr[i], getPairedSub(seats, b.key, i), memberById);
        if (!display) continue;
        const m = memberById[arr[i]];
        foundryRows.push({
          Plan: plan.name,
          Date: plan.date || "",
          Legion: plan.legion || "LG1",
          Building: b.label,
          Seat: i + 1,
          Player: display,
          "Labyrinth Rank": m && labyrinthRanks[m.id] ? `#${labyrinthRanks[m.id].rank}` : "",
        });
      }
    });
  });

  // 7. Custom Plans
  const customRows = [];
  (customAssignments || []).forEach((plan) => {
    (plan.teams || []).forEach((team) => {
      const lead = memberById[team.rallyLeadId]?.name || team.rallyLeadId || "";
      const memberList = (team.memberIds || [])
        .map((id) => memberById[id]?.name || id)
        .filter(Boolean)
        .join(", ");
      customRows.push({
        Plan: plan.name,
        Date: plan.date || "",
        Team: team.name || "Team",
        "Rally Lead": lead,
        "Rally Heroes / Ratio": team.rallyNotes || "",
        "Joiner Heroes / Ratio": team.joinerNotes || "",
        "Member Count": (team.memberIds || []).length,
        Members: memberList,
      });
    });
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheetFromObjects(XLSX, rosterRows, ["Name", "Game ID", "Search Tags / Aliases", "Rank", "Custom Role", "Status"]), "Roster");
  XLSX.utils.book_append_sheet(wb, sheetFromObjects(XLSX, growthRows, ["Member", "Rank", "Status", "Power", "Furnace Level", "Labyrinth Score", "Labyrinth Rank"]), "Player Data");
  XLSX.utils.book_append_sheet(wb, sheetFromObjects(XLSX, eventRows, ["Date", "Type", "Name", "Session", "Mode", "Linked Plan", "Signed Up", "Attended", "Show-up Rate %"]), "Events");
  XLSX.utils.book_append_sheet(wb, sheetFromObjects(XLSX, partRows, ["Date", "Event", "Session", "Member", "Signed Up", "Attended", "Role", "Duration", "Score", "Notes"]), "Participation");
  XLSX.utils.book_append_sheet(wb, sheetFromObjects(XLSX, canyonRows, ["Plan", "Date", "Team", "Seat", "Player", "Labyrinth Rank"]), "Canyon Plans");
  XLSX.utils.book_append_sheet(wb, sheetFromObjects(XLSX, foundryRows, ["Plan", "Date", "Legion", "Building", "Seat", "Player", "Labyrinth Rank"]), "Foundry Plans");
  XLSX.utils.book_append_sheet(wb, sheetFromObjects(XLSX, customRows, ["Plan", "Date", "Team", "Rally Lead", "Rally Heroes / Ratio", "Joiner Heroes / Ratio", "Members"]), "Custom Plans");

  XLSX.writeFile(wb, `${(config.allianceName || "alliance").replace(/[^a-z0-9]+/gi, "-")}-export-${today}.xlsx`);
}

/**
 * Executive 1-page Summary Digest Excel workbook.
 */
export async function exportSummaryExcel({
  config,
  members,
  growth,
  events,
  participation,
  labyrinthRanks,
}) {
  const XLSX = await import("xlsx");
  const today = todayStr();
  const activeMembers = members.filter((m) => m.status !== "left");
  const leaverCount = members.length - activeMembers.length;
  const growthByMember = {};
  growth.forEach((g) => {
    growthByMember[g.memberId] = g;
  });

  const totalPower = activeMembers.reduce((sum, m) => {
    const p = growthByMember[m.id]?.power;
    return sum + (p !== "" && p !== undefined && p !== null ? Number(p) : 0);
  }, 0);

  const exportFinalSet = attendedEventIds(participation);
  const signedByEvent = {};
  participation.forEach((p) => {
    if (p.signedUp) signedByEvent[p.eventId] = (signedByEvent[p.eventId] || 0) + 1;
  });
  const finalEventsWithSignups = events.filter((e) => isEventFinal(e, today, exportFinalSet) && signedByEvent[e.id] > 0);
  const avgShowUp = finalEventsWithSignups.length
    ? Math.round(
        (finalEventsWithSignups.reduce((sum, e) => {
          const rows = participation.filter((p) => p.eventId === e.id);
          const s = rows.filter((p) => p.signedUp).length;
          const a = rows.filter((p) => p.attended).length;
          return sum + (s > 0 ? a / s : 0);
        }, 0) /
          finalEventsWithSignups.length) *
          100
      )
    : 0;

  const rankDistRows = RANKS_DESC.map((r) => [
    r,
    config.rankLabels?.[r] || "",
    activeMembers.filter((m) => m.rank === r).length,
  ]);

  const roleCounts = {};
  activeMembers.forEach((m) => {
    splitRoles(m.customRole).forEach((r) => {
      roleCounts[r] = (roleCounts[r] || 0) + 1;
    });
  });
  const roleRows = Object.entries(roleCounts).sort((a, b) => b[1] - a[1]);

  const topLabyrinth = activeMembers
    .filter((m) => labyrinthRanks[m.id])
    .sort((a, b) => labyrinthRanks[a.id].rank - labyrinthRanks[b.id].rank)
    .slice(0, 10)
    .map((m) => [
      `#${labyrinthRanks[m.id].rank}`,
      m.name,
      m.rank,
      labyrinthRanks[m.id].score,
      growthByMember[m.id]?.power ? fmtPower(growthByMember[m.id].power) : "—",
    ]);

  const rel = computeReliability(participation, events, today);
  const nameOf = (id) => members.find((m) => m.id === id)?.name || id;
  const topAttendees = Object.entries(rel)
    .map(([id, r]) => ({ name: nameOf(id), attended: r.attended, signUps: r.signUps }))
    .filter((r) => r.attended > 0)
    .sort((a, b) => b.attended - a.attended || a.name.localeCompare(b.name))
    .slice(0, 10);

  const trendWord = { worsening: "Worsening", improving: "Improving", steady: "Steady" };
  const flaggedRows = Object.entries(rel)
    .filter(([id, r]) => r.flagged && activeMembers.some((m) => m.id === id))
    .sort((a, b) => b[1].recent.rate - a[1].recent.rate)
    .map(([id, r]) => [
      nameOf(id),
      breakdownParts(r.recent).join(" · "),
      `${Math.round(r.recent.rate * 100)}%`,
      `${Math.round(r.all.rate * 100)}%`,
      r.trendVisible ? trendWord[r.trend] : "—",
      r.recent.lastNote || "—",
    ]);

  const fcBuckets = ["Below FC", ...FC_TROOP_LEVELS.filter(Boolean)];
  const fcRows = fcBuckets.map((label) => {
    const row = [label, 0, 0, 0];
    activeMembers.forEach((m) => {
      const g = growthByMember[m.id];
      CLASSES.forEach((c, idx) => {
        const b = g?.classes?.[c.key]?.fcTroopLevel || "Below FC";
        if (b === label) row[idx + 1] += 1;
      });
    });
    return row;
  });

  const t12Rows = CLASSES.map((c) => {
    const counts = [0, 0, 0, 0];
    activeMembers.forEach((m) => {
      const cls = growthByMember[m.id]?.classes?.[c.key];
      if (cls?.troopTier === "T12") counts[cls.t12Skills || 0] += 1;
    });
    return [c.label, counts[0], counts[1], counts[2], counts[3], counts.reduce((a, b) => a + b, 0)];
  });

  const recentEvents = [...events]
    .filter((e) => isEventFinal(e, today, exportFinalSet))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10)
    .map((ev) => {
      const rows = participation.filter((p) => p.eventId === ev.id);
      const signed = rows.filter((p) => p.signedUp).length;
      const attended = rows.filter((p) => p.attended).length;
      const rate = signed > 0 ? Math.round((attended / signed) * 100) : 0;
      return [ev.date, ev.name + (ev.session ? ` (${ev.session})` : ""), signed, attended, `${rate}%`];
    });

  const aoa = [
    [`${config.allianceName || "Alliance"} — Executive Summary Report`],
    [`Generated ${today}${config.leaderName ? ` · Led by ${config.leaderName}` : ""}`],
    [],
    ["ALLIANCE SNAPSHOT"],
    ["Total Alliance Power", totalPower > 0 ? `${fmtPower(totalPower)} (${totalPower.toLocaleString()})` : "0"],
    ["Active Members", activeMembers.length],
    ["Leavers on File", leaverCount],
    ["Events Logged", events.length],
    ["Average Show-up Rate", finalEventsWithSignups.length ? `${avgShowUp}%` : "—"],
    [],
    ["RANK DISTRIBUTION (ACTIVE ROSTER)"],
    ["Rank", "Custom Label", "Members"],
    ...rankDistRows,
    [],
    ["CUSTOM ROLES"],
    ["Role", "Assigned Members"],
    ...(roleRows.length ? roleRows.map(([role, n]) => [role, n]) : [["No custom roles assigned yet", ""]]),
    [],
    ["TOP 10 LABYRINTH RANKS"],
    ["Rank", "Member", "Alliance Rank", "Labyrinth Score", "Power"],
    ...(topLabyrinth.length ? topLabyrinth : [["No Labyrinth scores imported yet"]]),
    [],
    ["MOST RELIABLE ATTENDEES (TOP 10)"],
    ["Member", "Attended", "Signed Up"],
    ...(topAttendees.length ? topAttendees.map((r) => [r.name, r.attended, r.signUps]) : [["No attendance logged yet"]]),
    [],
    ["UNRELIABLE ATTENDANCE WATCHLIST (Flagged: 2+ incidents & 50%+ lost in last 5 sign-ups)"],
    ["Member", "Breakdown (Recent)", "Recent Rate", "All-time Rate", "Trend", "Last Note"],
    ...(flaggedRows.length ? flaggedRows : [["No members currently flagged"]]),
    [],
    ["ENDGAME FC TROOP PROGRESS (ACTIVE ROSTER)"],
    ["FC Tier", "Infantry", "Marksman", "Lancer"],
    ...fcRows,
    [],
    ["T12 SKILL PROGRESS (ACTIVE ROSTER)"],
    ["Class", "No Skill", "1st Skill", "2nd Skill", "3rd Skill", "Total T12"],
    ...t12Rows,
    [],
    ["RECENT EVENT SHOW-UP RATE"],
    ["Date", "Event", "Signed Up", "Attended", "Show-up Rate"],
    ...(recentEvents.length ? recentEvents : [["No finalized events logged yet"]]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [{ wch: 32 }, { wch: 32 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 28 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Summary");
  XLSX.writeFile(wb, `${(config.allianceName || "alliance").replace(/[^a-z0-9]+/gi, "-")}-summary-${today}.xlsx`);
}

/**
 * Exports Canyon Clash lineup into NFG_Canyon_Template.xlsx.
 * Preserves hidden column D, merges, fills, borders, and all 3 embedded map images pixel-for-pixel.
 */
export async function exportCanyonTemplate(assignment, members) {
  const { default: JSZip } = await import("jszip");
  const res = await fetch("templates/NFG_Canyon_Template.xlsx");
  if (!res.ok) throw new Error("Template not found at public/templates/NFG_Canyon_Template.xlsx");
  const buf = await res.arrayBuffer();
  const zip = await JSZip.loadAsync(buf);
  const sheetFile = zip.file("xl/worksheets/sheet1.xml");
  if (!sheetFile) throw new Error("Unexpected template structure — sheet1.xml not found");
  let sheetXml = await sheetFile.async("string");

  const memberById = {};
  members.forEach((m) => {
    memberById[m.id] = m;
  });
  const seats = assignment.seats || {};

  for (const team of CANYON_TEAMS) {
    const arr = Array.isArray(seats[team.key]) ? seats[team.key] : [];
    for (let i = 0; i < team.seats; i++) {
      const cellRef = `C${team.startRow + i}`;
      const display = formatSeatDisplay(arr[i], getPairedSub(seats, team.key, i), memberById);
      sheetXml = display ? injectTemplateCell(sheetXml, cellRef, display) : clearTemplateCell(sheetXml, cellRef);
    }
  }

  zip.file("xl/worksheets/sheet1.xml", sheetXml);
  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  downloadBlob(blob, `${(assignment.name || "canyon-clash").replace(/[^a-z0-9]+/gi, "-")}.xlsx`);
}

/**
 * Exports Foundry Battle lineup into single-sheet Foundry_Template.xlsx.
 * Stamps J1 and sheet tab with the plan's legion (LG1 / LG2) and preserves all fills, merges,
 * troop composition footer, and embedded Foundry Map image pixel-for-pixel.
 */
export async function exportFoundryTemplate(assignment, members) {
  const { default: JSZip } = await import("jszip");
  const res = await fetch("templates/Foundry_Template.xlsx");
  if (!res.ok) throw new Error("Template not found at public/templates/Foundry_Template.xlsx");
  const buf = await res.arrayBuffer();
  const zip = await JSZip.loadAsync(buf);
  const sheetPath = "xl/worksheets/sheet1.xml";
  const file = zip.file(sheetPath);
  if (!file) throw new Error("Unexpected template structure");
  let xml = await file.async("string");

  const legion = assignment.legion === "LG2" ? "LG2" : "LG1";
  xml = injectTemplateCell(xml, "J1", `FOUNDRY ${legion}`);

  // Update the single worksheet tab name cleanly to "Foundry LG1" / "Foundry LG2"
  const wbFile = zip.file("xl/workbook.xml");
  if (wbFile) {
    const wbXml = await wbFile.async("string");
    zip.file("xl/workbook.xml", wbXml.replace(/(<sheet\b[^>]*\bname=")[^"]*(")/, `$1Foundry ${legion}$2`));
  }

  const memberById = {};
  members.forEach((m) => {
    memberById[m.id] = m;
  });
  const seats = assignment.seats || {};
  const rawMeta = seats._meta && typeof seats._meta === "object" ? seats._meta : {};
  const meta = getFoundryMeta(seats);
  const hiddenSet = new Set(meta.hiddenBuildings || []);

  for (const b of FOUNDRY_BUILDINGS) {
    if (hiddenSet.has(b.key)) {
      for (let i = 0; i < b.seats; i++) {
        xml = clearTemplateCell(xml, `${b.col}${b.startRow + i}`);
      }
      continue;
    }
    const arr = Array.isArray(seats[b.key]) ? seats[b.key] : [];
    const offensiveHasAnyFiller = b.key === "offensive" && arr.slice(1, b.seats).some(Boolean);

    for (let i = 0; i < b.seats; i++) {
      const cellRef = `${b.col}${b.startRow + i}`;
      const display = formatSeatDisplay(arr[i], getPairedSub(seats, b.key, i), memberById);
      if (display) {
        xml = injectTemplateCell(xml, cellRef, display);
      } else if (b.key === "castle" && i === 0 && b.blankDefault) {
        xml = injectTemplateCell(xml, cellRef, b.blankDefault);
      } else if (b.key === "offensive" && i === 1 && !offensiveHasAnyFiller && b.defaultFillersText) {
        xml = injectTemplateCell(xml, cellRef, b.defaultFillersText);
      } else {
        xml = clearTemplateCell(xml, cellRef);
      }
    }
  }

  // Inject customized building comments & Troop Composition (heroes + formations) when overridden in _meta

  for (const b of FOUNDRY_BUILDINGS) {
    const override = rawMeta.comments?.[b.key];
    if (!override) continue;
    if (override.captain !== undefined && b.captainCommentCell) {
      const text = String(override.captain).trim();
      xml = text ? injectTemplateCell(xml, b.captainCommentCell, text) : clearTemplateCell(xml, b.captainCommentCell);
    }
    if (override.team !== undefined && b.commentCell) {
      const text = String(override.team).trim();
      xml = text ? injectTemplateCell(xml, b.commentCell, text) : clearTemplateCell(xml, b.commentCell);
    }
  }

  if (rawMeta.generalNotice !== undefined) {
    const notice = String(rawMeta.generalNotice).trim();
    xml = notice ? injectTemplateCell(xml, "D47", notice) : clearTemplateCell(xml, "D47");
  }

  if (rawMeta.rallyRatio !== undefined) {
    const r = meta.rallyRatio.trim();
    const label = /^rally\s*=/i.test(r) ? r : `RALLY = ${r}`;
    xml = r ? injectTemplateCell(xml, "B48", label) : clearTemplateCell(xml, "B48");
  }
  if (rawMeta.garrisonRatio !== undefined) {
    const g = meta.garrisonRatio.trim();
    const label = /^garrison\s*=/i.test(g) ? g : `GARRISON = ${g}`;
    xml = g ? injectTemplateCell(xml, "C48", label) : clearTemplateCell(xml, "C48");
  }
  if (rawMeta.rallyLead !== undefined) {
    const v = meta.rallyLead.trim();
    xml = v ? injectTemplateCell(xml, "B49", v) : clearTemplateCell(xml, "B49");
  }
  if (rawMeta.garrisonLead !== undefined) {
    const v = meta.garrisonLead.trim();
    xml = v ? injectTemplateCell(xml, "C49", v) : clearTemplateCell(xml, "C49");
  }
  const joinerRows = [52, 54, 56, 58];
  if (Array.isArray(rawMeta.rallyJoiners)) {
    joinerRows.forEach((row, i) => {
      const v = (meta.rallyJoiners[i] || "").trim();
      xml = v ? injectTemplateCell(xml, `B${row}`, v) : clearTemplateCell(xml, `B${row}`);
    });
  }
  if (Array.isArray(rawMeta.garrisonJoiners)) {
    joinerRows.forEach((row, i) => {
      const v = (meta.garrisonJoiners[i] || "").trim();
      xml = v ? injectTemplateCell(xml, `C${row}`, v) : clearTemplateCell(xml, `C${row}`);
    });
  }

  zip.file(sheetPath, xml);
  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  downloadBlob(blob, `${(assignment.name || `foundry-${legion.toLowerCase()}`).replace(/[^a-z0-9]+/gi, "-")}.xlsx`);
}

/**
 * Structured vertical layout for Custom Event plans (easy to read & screenshot).
 */
export async function exportCustomExcel(assignment, members, growth, labyrinthRanks) {
  const XLSX = await import("xlsx");
  const memberById = {};
  members.forEach((m) => {
    memberById[m.id] = m;
  });
  const powerById = {};
  (growth || []).forEach((g) => {
    powerById[g.memberId] = g.power;
  });

  const rows = [[assignment.name || "Custom Event Plan", assignment.date || ""], []];

  const teams = assignment.teams || [];
  if (teams.length === 0) {
    rows.push(["No teams added yet"]);
  } else {
    teams.forEach((team) => {
      const lead = memberById[team.rallyLeadId]?.name || team.rallyLeadId || "—";
      rows.push([`TEAM: ${team.name || "Team"}`]);
      rows.push(["Rally Lead", lead]);
      rows.push(["Rally Heroes / Ratio", team.rallyNotes || "—"]);
      rows.push(["Joiner Heroes / Ratio", team.joinerNotes || "—"]);
      rows.push(["#", "Member", "Rank", "Power", "Labyrinth"]);
      const memberIds = team.memberIds || [];
      if (memberIds.length === 0) {
        rows.push(["", "No members assigned"]);
      } else {
        memberIds.forEach((id, idx) => {
          const m = memberById[id];
          rows.push([
            idx + 1,
            m ? m.name : id,
            m?.rank || "",
            m && powerById[m.id] ? fmtPower(powerById[m.id]) : "",
            m && labyrinthRanks?.[m.id] ? `#${labyrinthRanks[m.id].rank}` : "",
          ]);
        });
      }
      rows.push([]);
    });
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 24 }, { wch: 28 }, { wch: 12 }, { wch: 14 }, { wch: 14 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Teams");
  XLSX.writeFile(wb, `${(assignment.name || "custom-event").replace(/[^a-z0-9]+/gi, "-")}.xlsx`);
}

/**
 * Exports a Bear Map hive layout as a structured 2-sheet Excel workbook (.xlsx).
 */
export async function exportBearMapExcel({ mapRecord, config: rawConfig, members, growth, bearProfiles, labyrinthRanks }) {
  const XLSX = await import("xlsx");
  const cfg = normalizeConfig(rawConfig || mapRecord?.config);
  const memberById = Object.fromEntries((members || []).map((m) => [m.id, m]));
  const growthById = Object.fromEntries((growth || []).map((g) => [g.memberId, g]));
  const profileById = Object.fromEntries((bearProfiles || []).map((p) => [p.memberId, p]));
  const trapById = Object.fromEntries(cfg.traps.map((t) => [t.id, t]));

  const coordRows = cfg.cities
    .map((c) => {
      const m = c.memberId ? memberById[c.memberId] : null;
      const metrics = cityMetrics(c, cfg);
      const trap = trapById[metrics.trapId] || null;
      const g = c.memberId ? growthById[c.memberId] : null;
      const bp = c.memberId ? profileById[c.memberId] : null;
      const lab = c.memberId ? labyrinthRanks?.[c.memberId] : null;
      const prefText = bp?.primaryTrap
        ? bp.secondaryTrap
          ? `${bp.primaryTrap} / ${bp.secondaryTrap}`
          : bp.primaryTrap
        : "";
      return {
        _trapOrder: metrics.trapId || "ZZZ",
        _ring: metrics.ring,
        _march: metrics.marchSec,
        _name: m ? m.name : "ZZZ Empty",
        Player: m ? (m.status === "left" ? `${m.name} (LEFT)` : m.name) : "(Empty Slot)",
        Rank: m?.rank || "",
        Trap: trap?.label || metrics.trapId || "",
        "Trap Time": trap?.time || "",
        Ring: `R${metrics.ring}`,
        "March (s)": metrics.marchSec,
        Coords: formatGameXY(c.x, c.y, cfg),
        Pinned: c.locked ? "Yes" : "No",
        "Trap Pref": prefText,
        "Bear Rally Score": bp?.rallyScore ? fmtPower(bp.rallyScore) : "",
        "Labyrinth Rank": lab ? `#${lab.rank}` : "",
        Power: g?.power ? fmtPower(g.power) : "",
      };
    })
    .sort(
      (a, b) =>
        a._trapOrder.localeCompare(b._trapOrder) ||
        a._ring - b._ring ||
        a._march - b._march ||
        a._name.localeCompare(b._name)
    )
    .map(({ _trapOrder, _ring, _march, _name, ...row }) => row);

  const seatedTotal = cfg.cities.filter((c) => c.memberId && memberById[c.memberId]).length;
  const vacantTotal = cfg.cities.filter((c) => c.memberId && memberById[c.memberId]?.status === "left").length;

  const trapRows = cfg.traps.map((t) => {
    const trapCities = cfg.cities.filter((c) => cityMetrics(c, cfg).trapId === t.id && c.memberId);
    const ring1 = trapCities.filter((c) => cityMetrics(c, cfg).ring === 1).length;
    return {
      "Trap ID": t.id,
      Label: t.label || t.id,
      Alliance: t.alliance || "NFG",
      "UTC Time": t.time || "",
      Coords: formatGameXY(t.x, t.y, cfg),
      "Seated Cities": trapCities.length,
      "Ring 1 Cities": ring1,
    };
  });

  const summaryAoa = [
    [mapRecord?.name || "Bear Map", mapRecord?.date || ""],
    [],
    ["Grid Size", `${cfg.width} × ${cfg.height}`],
    ["Alliance HQs", cfg.hqs.length],
    ["Banners", cfg.banners.length],
    ["Total City Slots", cfg.cities.length],
    ["Seated Members", seatedTotal],
    ["Vacant (Left)", vacantTotal],
    [],
    ["Trap ID", "Label", "Alliance", "UTC Time", "Coords", "Seated Cities", "Ring 1 Cities"],
    ...trapRows.map((r) => [
      r["Trap ID"],
      r.Label,
      r.Alliance,
      r["UTC Time"],
      r.Coords,
      r["Seated Cities"],
      r["Ring 1 Cities"],
    ]),
  ];

  const wb = XLSX.utils.book_new();
  const wsCoords = XLSX.utils.json_to_sheet(coordRows);
  wsCoords["!cols"] = [
    { wch: 22 },
    { wch: 8 },
    { wch: 10 },
    { wch: 12 },
    { wch: 7 },
    { wch: 10 },
    { wch: 14 },
    { wch: 8 },
    { wch: 16 },
    { wch: 16 },
    { wch: 15 },
    { wch: 12 },
  ];
  wsCoords["!autofilter"] = { ref: `A1:L${Math.max(1, coordRows.length + 1)}` };
  XLSX.utils.book_append_sheet(wb, wsCoords, "Hive Coordinates");

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
  wsSummary["!cols"] = [{ wch: 18 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, "Traps & Summary");

  const safeName = (mapRecord?.name || "bear-map").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "");
  XLSX.writeFile(wb, `${safeName || "bear-map"}-coordinates.xlsx`);
}
