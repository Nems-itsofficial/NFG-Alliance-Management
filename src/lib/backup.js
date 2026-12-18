import { supabase } from "../supabaseClient.js";
import {
  canyonToRow,
  customToRow,
  eventToRow,
  fetchAllData,
  foundryToRow,
  growthPayload,
  memberToRow,
  partToRow,
} from "./supabaseApi.js";

export function exportBackupJson({
  config,
  members,
  growth,
  events,
  participation,
  canyonAssignments,
  foundryAssignments,
  customAssignments,
}) {
  const payload = {
    config,
    members,
    growth,
    events,
    participation,
    canyonAssignments,
    foundryAssignments,
    customAssignments,
    exportedAt: new Date().toISOString(),
    version: 2,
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

const remapSeatMap = (seats, memberMap) => {
  const next = {};
  Object.entries(seats || {}).forEach(([k, arr]) => {
    next[k] = Array.isArray(arr) ? arr.map((v) => (v && memberMap[v] ? memberMap[v] : v)) : arr;
  });
  return next;
};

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
  const cfg = data.config || fallbackConfig;

  for (const [table, col] of [
    ["participation", "id"],
    ["growth", "member_id"],
    ["events", "id"],
    ["canyon_assignments", "id"],
    ["foundry_assignments", "id"],
    ["custom_assignments", "id"],
    ["members", "id"],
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
    const remapped = { ...c, seats: remapSeatMap(c.seats, memberIdMap) };
    const { data: row, error } = await supabase.from("canyon_assignments").insert(canyonToRow(remapped)).select().single();
    if (error || !row) throw new Error(`Failed restoring canyon plan "${c.name || ""}": ${error?.message || "unknown error"}`);
    canyonIdMap[c.id] = row.id;
  }

  for (const f of oldFoundry) {
    const remapped = { ...f, seats: remapSeatMap(f.seats, memberIdMap) };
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
      .insert(partToRow({ ...p, eventId: newEventId, memberId: newMemberId }));
    if (error) throw new Error(`Failed restoring participation: ${error.message}`);
  }

  const { error: cfgErr } = await supabase
    .from("settings")
    .update({
      alliance_name: cfg.allianceName,
      leader_name: cfg.leaderName,
      inactivity_days: cfg.inactivityDays,
      leaver_retention_days: cfg.leaverRetentionDays,
      rank_labels: cfg.rankLabels || {},
    })
    .eq("id", 1);
  if (cfgErr) throw new Error(`Failed restoring settings: ${cfgErr.message}`);

  return fetchAllData();
}
