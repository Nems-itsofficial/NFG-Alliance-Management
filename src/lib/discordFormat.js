import { CANYON_TEAMS, FOUNDRY_BUILDINGS, FOUNDRY_PHASES } from "./constants.js";
import { fmtDate } from "./formatters.js";
import { formatSeatDisplay, getBuildingComments, getFoundryMeta, getPairedSub } from "./seats.js";

function toMemberMap(members) {
  const map = {};
  (members || []).forEach((m) => {
    map[m.id] = m;
  });
  return map;
}

export function formatCanyonDiscord(assignment, members) {
  const byId = toMemberMap(members);
  const seats = assignment.seats || {};
  const lines = [
    `## ⚔️ ${assignment.name || "Canyon Clash"}${assignment.date ? ` (${fmtDate(assignment.date)})` : ""}`,
  ];

  CANYON_TEAMS.forEach((team) => {
    const arr = Array.isArray(seats[team.key]) ? seats[team.key] : [];
    const filled = [];
    for (let i = 0; i < team.seats; i++) {
      const text = formatSeatDisplay(arr[i], getPairedSub(seats, team.key, i), byId);
      if (text) filled.push(`${i + 1}. ${text}`);
    }
    if (filled.length === 0) return;
    lines.push("", `**${team.label}** (${filled.length}/${team.seats})`, ...filled);
  });

  return lines.join("\n");
}

export function formatFoundryDiscord(assignment, members) {
  const byId = toMemberMap(members);
  const seats = assignment.seats || {};
  const meta = getFoundryMeta(seats);
  const hiddenSet = new Set(meta.hiddenBuildings || []);
  const legionLabel = assignment.legion === "LG2" ? "LG2" : "LG1";
  const lines = [
    `## 🔥 ${assignment.name || `Foundry ${legionLabel}`} — **${legionLabel}**${assignment.date ? ` (${fmtDate(assignment.date)})` : ""}`,
  ];

  FOUNDRY_PHASES.forEach((ph) => {
    const buildings = FOUNDRY_BUILDINGS.filter((b) => b.phase === ph.phase && !hiddenSet.has(b.key));
    const phaseLines = [];
    buildings.forEach((b) => {
      const arr = Array.isArray(seats[b.key]) ? seats[b.key] : [];
      const entries = [];
      for (let i = 0; i < b.seats; i++) {
        const text = formatSeatDisplay(arr[i], getPairedSub(seats, b.key, i), byId);
        if (!text) continue;
        let rolePrefix = "";
        if (i === 0 && b.firstRole) rolePrefix = `[${b.firstRole}] `;
        else if (b.numberedRole) rolePrefix = `[${b.numberedRole} ${i + 1}] `;
        entries.push(`- ${rolePrefix}${text}`);
      }
      if (entries.length === 0 && b.blankDefault) {
        entries.push(`- [${b.firstRole || "Role"}] ${b.blankDefault}`);
      }
      if (b.key === "offensive" && entries.length > 0 && !arr.slice(1).some(Boolean)) {
        entries.push(`- [Fillers] ${b.defaultFillersText}`);
      }
      if (entries.length > 0) {
        const cm = getBuildingComments(seats, b);
        const notes = [];
        if (cm.captain) notes.push(`> *Captain:* ${cm.captain.trim()}`);
        if (cm.customized && cm.team && seats?._meta?.comments?.[b.key]?.team !== undefined) {
          notes.push(`> ${cm.team.trim().replace(/\n+/g, "\n> ")}`);
        }
        phaseLines.push(`**${b.label}**`, ...notes, ...entries);
      }
    });

    if (phaseLines.length > 0) {
      lines.push("", `### ⏱️ ${ph.label}`, ...phaseLines);
    }
  });

  const rJoin = meta.rallyJoiners.filter(Boolean).join(", ");
  const gJoin = meta.garrisonJoiners.filter(Boolean).join(", ");
  lines.push(
    "",
    "### 🛡️ Troop Composition & Heroes",
    `- **Rally:** \`${meta.rallyRatio}\`${meta.rallyLead ? ` · Lead: **${meta.rallyLead}**` : ""}${rJoin ? ` · Joiners: ${rJoin}` : ""}`,
    `- **Garrison:** \`${meta.garrisonRatio}\`${meta.garrisonLead ? ` · Lead: **${meta.garrisonLead}**` : ""}${gJoin ? ` · Joiners: ${gJoin}` : ""}`
  );
  if (meta.generalNotice.trim()) {
    lines.push("", `> ${meta.generalNotice.trim()}`);
  }

  return lines.join("\n");
}

export function formatCustomDiscord(assignment, members) {
  const byId = toMemberMap(members);
  const lines = [
    `## 📋 ${assignment.name || "Custom Battle Plan"}${assignment.date ? ` (${fmtDate(assignment.date)})` : ""}`,
  ];

  (assignment.teams || []).forEach((team) => {
    const lead = byId[team.rallyLeadId]?.name || team.rallyLeadId || "—";
    const rosterNames = (team.memberIds || []).map((id) => byId[id]?.name || id).filter(Boolean);
    lines.push("", `**${team.name || "Team"}**`, `- **Rally Lead:** ${lead}`);
    if (team.rallyNotes) lines.push(`- **Rally Heroes / Ratio:** ${team.rallyNotes}`);
    if (team.joinerNotes) lines.push(`- **Joiner Heroes / Ratio:** ${team.joinerNotes}`);
    if (rosterNames.length) lines.push(`- **Members (${rosterNames.length}):** ${rosterNames.join(", ")}`);
  });

  return lines.join("\n");
}
