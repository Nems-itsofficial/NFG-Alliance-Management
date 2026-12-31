import { supabase } from "../supabaseClient.js";
import { todayStr } from "./formatters.js";
import { remapSeats } from "./seats.js";
import { buildRosterCsv } from "./wosGear.js";
import {
  bearMapToRow,
  bearProfileToRow,
  canyonToRow,
  combatStatsToRow,
  customToRow,
  eventToRow,
  fetchAllCombatStats,
  fetchAllData,
  fetchBearData,
  fetchGrowthSnapshots,
  foundryToRow,
  growthPayload,
  growthSnapshotToRow,
  memberToRow,
  partToRow,
} from "./supabaseApi.js";

function remapBearMapConfig(cfg, memberIdMap) {
  if (!cfg || typeof cfg !== "object") return {};
  const cities = Array.isArray(cfg.cities)
    ? cfg.cities.map((c) => ({
        ...c,
        memberId: c.memberId && memberIdMap[c.memberId] ? memberIdMap[c.memberId] : c.memberId || "",
      }))
    : [];
  return { ...cfg, cities };
}

export async function exportBackupJson({
  config,
  members,
  growth,
  events,
  participation,
  canyonAssignments,
  foundryAssignments,
  customAssignments,
  bearMaps,
  bearProfiles,
  growthSnapshots,
}) {
  let finalBearMaps = bearMaps;
  let finalBearProfiles = bearProfiles;
  let finalCombatStats = [];
  let finalSnapshots = growthSnapshots;
  if (!Array.isArray(finalBearMaps) || !Array.isArray(finalBearProfiles)) {
    try {
      const freshBear = await fetchBearData();
      finalBearMaps = freshBear.bearMaps;
      finalBearProfiles = freshBear.bearProfiles;
    } catch {
      finalBearMaps = finalBearMaps || [];
      finalBearProfiles = finalBearProfiles || [];
    }
  }
  try {
    finalCombatStats = await fetchAllCombatStats();
  } catch {
    finalCombatStats = [];
  }
  if (!Array.isArray(finalSnapshots)) {
    try {
      finalSnapshots = await fetchGrowthSnapshots();
    } catch {
      finalSnapshots = [];
    }
  }
  const payload = {
    config,
    members,
    growth,
    events,
    participation,
    canyonAssignments,
    foundryAssignments,
    customAssignments,
    bearMaps: finalBearMaps,
    bearProfiles: finalBearProfiles,
    memberCombatStats: finalCombatStats,
    growthSnapshots: finalSnapshots,
    exportedAt: new Date().toISOString(),
    version: 5,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(config.allianceName || "alliance").replace(/[^a-z0-9]+/gi, "-")}-backup.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportRosterCsv({ config = {}, members = [], growth = [], combatPowerMap = {} } = {}) {
  const apiCfg = config?.wosApiConfig || {};
  const stateId = String(apiCfg.stateId || "713").trim();
  const externalPlayers =
    apiCfg.includeExternalInRosterFeed !== false && Array.isArray(apiCfg.externalRoster)
      ? apiCfg.externalRoster
      : [];
  const { csv, count } = buildRosterCsv({ members, growth, combatPowerMap, stateId, externalPlayers });
  const slug = String(config?.allianceName || "alliance")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "alliance";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug}-roster-${todayStr()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { count };
}

export function exportExtrasCsv({ config = {} } = {}) {
  const apiCfg = config?.wosApiConfig || {};
  const stateId = String(apiCfg.stateId || "713").trim();
  const externalPlayers = Array.isArray(apiCfg.externalRoster) ? apiCfg.externalRoster : [];
  const { csv, count } = buildRosterCsv({
    members: [],
    growth: [],
    combatPowerMap: {},
    stateId,
    externalPlayers,
  });
  const slug = String(config?.allianceName || "alliance")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "alliance";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug}-bot-extras-${todayStr()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { count };
}

export async function importBackupJson(file, fallbackConfig) {
  const text = await file.text();
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.members)) throw new Error("Invalid backup file");

  const oldMembers = data.members || [];
  const oldGrowth = data.growth || [];
  const oldEvents = data.events || [];
  const oldPart = data.participation || [];
  const oldCanyon = data.canyonAssignments || [];
  const oldFoundry = data.foundryAssignments || [];
  const oldCustom = data.customAssignments || [];
  const oldBearMaps = data.bearMaps || [];
  const oldBearProfiles = data.bearProfiles || [];
  const oldCombatStats = data.memberCombatStats || [];
  const hasSnapshots = Array.isArray(data.growthSnapshots);
  const oldSnapshots = hasSnapshots ? data.growthSnapshots : [];
  const cfg = data.config || fallbackConfig;

  for (const [table, col] of [
    ["participation", "id"],
    ["member_combat_stats", "member_id"],
    ["bear_profiles", "member_id"],
    ["bear_maps", "id"],
    ["growth", "member_id"],
    ["events", "id"],
    ["canyon_assignments", "id"],
    ["foundry_assignments", "id"],
    ["custom_assignments", "id"],
    ["members", "id"],
    ...(hasSnapshots ? [["growth_snapshots", "id"]] : []),
  ]) {
    const { error } = await supabase.from(table).delete().not(col, "is", null);
    if (error) throw new Error(`Failed clearing ${table}: ${error.message}`);
  }

  const memberIdMap = {};
  const canyonIdMap = {};
  const foundryIdMap = {};
  const eventIdMap = {};

  for (const m of oldMembers) {
    const { data: row, error } = await supabase.from("members").insert(memberToRow(m)).select().single();
    if (error || !row) throw new Error(`Failed restoring member "${m.name || ""}": ${error?.message || "unknown error"}`);
    memberIdMap[m.id] = row.id;
  }

  for (const c of oldCanyon) {
    const remapped = { ...c, seats: remapSeats(c.seats, memberIdMap) };
    const { data: row, error } = await supabase.from("canyon_assignments").insert(canyonToRow(remapped)).select().single();
    if (error || !row) throw new Error(`Failed restoring canyon plan "${c.name || ""}": ${error?.message || "unknown error"}`);
    canyonIdMap[c.id] = row.id;
  }

  for (const f of oldFoundry) {
    const remapped = { ...f, seats: remapSeats(f.seats, memberIdMap) };
    const { data: row, error } = await supabase.from("foundry_assignments").insert(foundryToRow(remapped)).select().single();
    if (error || !row) throw new Error(`Failed restoring foundry plan "${f.name || ""}": ${error?.message || "unknown error"}`);
    foundryIdMap[f.id] = row.id;
  }

  for (const cu of oldCustom) {
    const remappedTeams = (cu.teams || []).map((t) => ({
      ...t,
      rallyLeadId: t.rallyLeadId && memberIdMap[t.rallyLeadId] ? memberIdMap[t.rallyLeadId] : t.rallyLeadId || "",
      memberIds: (t.memberIds || []).map((id) => memberIdMap[id] || id),
    }));
    const { error } = await supabase.from("custom_assignments").insert(customToRow({ ...cu, teams: remappedTeams }));
    if (error) throw new Error(`Failed restoring custom plan "${cu.name || ""}": ${error.message}`);
  }

  for (const e of oldEvents) {
    let nextLinkedId = null;
    if (e.linkedType === "canyon" && e.linkedId) nextLinkedId = canyonIdMap[e.linkedId] || null;
    else if (e.linkedType === "foundry" && e.linkedId) nextLinkedId = foundryIdMap[e.linkedId] || null;
    const nextLinkedType = nextLinkedId ? e.linkedType : "";
    const { data: row, error } = await supabase
      .from("events")
      .insert(eventToRow({ ...e, linkedType: nextLinkedType, linkedId: nextLinkedId || "" }))
      .select()
      .single();
    if (error || !row) throw new Error(`Failed restoring event "${e.name || ""}": ${error?.message || "unknown error"}`);
    eventIdMap[e.id] = row.id;
  }

  for (const g of oldGrowth) {
    const newMemberId = memberIdMap[g.memberId];
    if (!newMemberId) continue;
    const { error } = await supabase.from("growth").insert(growthPayload({ ...g, memberId: newMemberId }));
    if (error) throw new Error(`Failed restoring growth data: ${error.message}`);
  }

  for (const p of oldPart) {
    const newEventId = eventIdMap[p.eventId];
    const newMemberId = memberIdMap[p.memberId];
    if (!newEventId || !newMemberId) continue;
    const { error } = await supabase
      .from("participation")
      .insert(partToRow({ ...p, eventId: newEventId, memberId: newMemberId }, { includeCreatedAt: true }));
    if (error) throw new Error(`Failed restoring participation: ${error.message}`);
  }

  for (const bm of oldBearMaps) {
    const remapped = { ...bm, config: remapBearMapConfig(bm.config, memberIdMap) };
    const { error } = await supabase.from("bear_maps").insert(bearMapToRow(remapped));
    if (error) throw new Error(`Failed restoring bear map "${bm.name || ""}": ${error.message}`);
  }

  for (const bp of oldBearProfiles) {
    const newMemberId = memberIdMap[bp.memberId];
    if (!newMemberId) continue;
    const { error } = await supabase.from("bear_profiles").insert(bearProfileToRow({ ...bp, memberId: newMemberId }));
    if (error) throw new Error(`Failed restoring bear profile: ${error.message}`);
  }

  for (const cs of oldCombatStats) {
    const newMemberId = memberIdMap[cs.memberId];
    if (!newMemberId) continue;
    const { error } = await supabase.from("member_combat_stats").insert(combatStatsToRow({ ...cs, memberId: newMemberId }));
    if (error) throw new Error(`Failed restoring combat stats: ${error.message}`);
  }

  for (const snap of oldSnapshots) {
    const remappedMetrics = {};
    for (const [oldId, val] of Object.entries(snap?.memberMetrics || {})) {
      const nextId = memberIdMap[oldId];
      if (nextId) remappedMetrics[nextId] = val;
    }
    const { error } = await supabase
      .from("growth_snapshots")
      .upsert(growthSnapshotToRow({ ...snap, memberMetrics: remappedMetrics }), { onConflict: "week_key" });
    if (error) throw new Error(`Failed restoring growth snapshot "${snap.weekKey || ""}": ${error.message}`);
  }

  const { error: cfgErr } = await supabase
    .from("settings")
    .update({
      alliance_name: cfg.allianceName,
      leader_name: cfg.leaderName,
      inactivity_days: cfg.inactivityDays,
      leaver_retention_days: cfg.leaverRetentionDays,
      rank_labels: cfg.rankLabels || {},
      discord_webhooks: Array.isArray(cfg.discordWebhooks) ? cfg.discordWebhooks : [],
      wos_api_config: cfg.wosApiConfig && typeof cfg.wosApiConfig === "object" ? cfg.wosApiConfig : {},
    })
    .eq("id", 1);
  if (cfgErr) throw new Error(`Failed restoring settings: ${cfgErr.message}`);

  const [all, bear] = await Promise.all([fetchAllData(), fetchBearData()]);
  return { ...all, ...bear };
}
