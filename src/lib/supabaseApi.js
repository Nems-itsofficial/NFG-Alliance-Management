import { supabase } from "../supabaseClient.js";

export const rowToMember = (r) => ({
  id: r.id,
  name: r.name,
  gameId: r.game_id || "",
  rank: r.rank,
  status: r.status,
  customRole: r.custom_role || "",
  joinDate: r.join_date || "",
  leftDate: r.left_date || "",
  notes: r.notes || "",
  aliases: Array.isArray(r.aliases) ? r.aliases : [],
});

// aliases column is text[] NOT NULL DEFAULT '{}' in live Supabase, so always write it (including [] when cleared)
export const memberToRow = (m) => ({
  name: m.name,
  game_id: m.gameId || "",
  rank: m.rank,
  status: m.status,
  custom_role: m.customRole || "",
  join_date: m.joinDate || null,
  left_date: m.leftDate || null,
  notes: m.notes || "",
  aliases: Array.isArray(m.aliases) ? m.aliases : [],
});

export const rowToGrowth = (r) => ({
  memberId: r.member_id,
  power: r.power ?? "",
  previousPower: r.previous_power ?? "",
  furnaceLevel: r.furnace_level || "",
  classes: r.classes || {},
  updatedDate: r.updated_date || "",
  labyrinthScore: r.labyrinth_score ?? "",
  labyrinthPos: r.labyrinth_pos ?? "",
});

export const growthToRow = (g) => ({
  member_id: g.memberId,
  power: g.power === "" ? null : g.power,
  previous_power: g.previousPower === "" ? null : g.previousPower,
  furnace_level: g.furnaceLevel || "",
  classes: g.classes || {},
  updated_date: g.updatedDate || null,
  ...(g.labyrinthScore !== "" && g.labyrinthScore != null ? { labyrinth_score: g.labyrinthScore } : {}),
  ...(g.labyrinthPos !== "" && g.labyrinthPos != null ? { labyrinth_pos: g.labyrinthPos } : {}),
});

export const growthPayload = (g) => ({
  ...growthToRow(g),
  labyrinth_score: g.labyrinthScore === "" || g.labyrinthScore == null ? null : g.labyrinthScore,
  labyrinth_pos: g.labyrinthPos === "" || g.labyrinthPos == null ? null : g.labyrinthPos,
});

export const rowToEvent = (r) => ({
  id: r.id,
  date: r.date,
  type: r.type,
  name: r.name,
  session: r.session || "",
  mode: r.mode || "score",
  linkedType: r.linked_type || "",
  linkedId: r.linked_id || "",
});

export const eventToRow = (e) => ({
  date: e.date,
  type: e.type,
  name: e.name,
  session: e.session || "",
  mode: e.mode || "score",
  linked_type: e.linkedType || null,
  linked_id: e.linkedId || null,
});

export const rowToPart = (r) => ({
  id: r.id,
  eventId: r.event_id,
  memberId: r.member_id,
  signedUp: !!r.signed_up,
  attended: !!r.attended,
  durationStatus: r.duration_status || "full",
  role: r.role || "joiner",
  score: r.score ?? "",
  note: r.note || "",
  strategy: r.strategy || "",
  createdAt: r.created_at || "",
});

export const partToRow = (p, { includeCreatedAt = false } = {}) => ({
  event_id: p.eventId,
  member_id: p.memberId,
  signed_up: !!p.signedUp,
  attended: !!p.attended,
  duration_status: p.durationStatus || "full",
  role: p.role || "joiner",
  score: p.score === "" || p.score === undefined ? null : p.score,
  note: p.note || "",
  strategy: p.strategy || "",
  ...(includeCreatedAt && p.createdAt ? { created_at: p.createdAt } : {}),
});

export const rowToCanyon = (r) => ({
  id: r.id,
  name: r.name,
  date: r.date || "",
  seats: r.seats || {},
});
export const canyonToRow = (c) => ({
  name: c.name,
  date: c.date || null,
  seats: c.seats || {},
});

export const rowToFoundry = (r) => ({
  id: r.id,
  name: r.name,
  date: r.date || "",
  legion: r.legion || "LG1",
  seats: r.seats || {},
});
export const foundryToRow = (f) => ({
  name: f.name,
  date: f.date || null,
  legion: f.legion || "LG1",
  seats: f.seats || {},
});

export const rowToCustom = (r) => ({
  id: r.id,
  name: r.name,
  date: r.date || "",
  teams: r.teams || [],
});
export const customToRow = (c) => ({
  name: c.name,
  date: c.date || null,
  teams: c.teams || [],
});

export const rowToBearMap = (r) => ({
  id: r.id,
  name: r.name,
  date: r.date || "",
  config: r.config || {},
  createdAt: r.created_at || "",
  updatedAt: r.updated_at || "",
});
export const bearMapToRow = (m) => ({
  name: m.name,
  date: m.date || null,
  config: m.config || {},
  updated_at: new Date().toISOString(),
});

export const rowToBearProfile = (r) => ({
  memberId: r.member_id,
  primaryTrap: r.primary_trap || "",
  secondaryTrap: r.secondary_trap || "",
  rallyScore: r.rally_score ?? "",
  updatedDate: r.updated_date || "",
});
export const bearProfileToRow = (p) => ({
  member_id: p.memberId,
  primary_trap: p.primaryTrap || "",
  secondary_trap: p.secondaryTrap || "",
  rally_score: p.rallyScore === "" || p.rallyScore == null ? null : Number(p.rallyScore),
  updated_date: p.updatedDate || null,
});

export async function fetchBearData() {
  const [mapsRes, profilesRes] = await Promise.all([
    supabase.from("bear_maps").select("*").order("updated_at", { ascending: false }),
    supabase.from("bear_profiles").select("*"),
  ]);
  if (mapsRes.error) throw new Error(mapsRes.error.message);
  if (profilesRes.error) throw new Error(profilesRes.error.message);
  return {
    bearMaps: (mapsRes.data || []).map(rowToBearMap),
    bearProfiles: (profilesRes.data || []).map(rowToBearProfile),
  };
}

export async function fetchAllData() {
  const [
    settingsRes,
    membersRes,
    growthRes,
    eventsRes,
    partRes,
    canyonRes,
    foundryRes,
    customRes,
  ] = await Promise.all([
    supabase.from("settings").select("*").eq("id", 1).single(),
    supabase.from("members").select("*").order("created_at", { ascending: true }),
    supabase.from("growth").select("*"),
    supabase.from("events").select("*").order("date", { ascending: false }),
    supabase.from("participation").select("*").order("created_at", { ascending: true }),
    supabase.from("canyon_assignments").select("*").order("created_at", { ascending: false }),
    supabase.from("foundry_assignments").select("*").order("created_at", { ascending: false }),
    supabase.from("custom_assignments").select("*").order("created_at", { ascending: false }),
  ]);

  const config = settingsRes.data
    ? {
        allianceName: settingsRes.data.alliance_name || "",
        leaderName: settingsRes.data.leader_name || "",
        inactivityDays: settingsRes.data.inactivity_days ?? 10,
        leaverRetentionDays: settingsRes.data.leaver_retention_days ?? 90,
        rankLabels: settingsRes.data.rank_labels || {},
        discordWebhooks: Array.isArray(settingsRes.data.discord_webhooks) ? settingsRes.data.discord_webhooks : [],
      }
    : { allianceName: "", leaderName: "", inactivityDays: 10, leaverRetentionDays: 90, rankLabels: {}, discordWebhooks: [] };

  return {
    config,
    members: (membersRes.data || []).map(rowToMember),
    growth: (growthRes.data || []).map(rowToGrowth),
    events: (eventsRes.data || []).map(rowToEvent),
    participation: (partRes.data || []).map(rowToPart),
    canyonAssignments: (canyonRes.data || []).map(rowToCanyon),
    foundryAssignments: (foundryRes.data || []).map(rowToFoundry),
    customAssignments: (customRes.data || []).map(rowToCustom),
  };
}

export async function runTrackerImport(sb, plan, { members, growth, today }) {
  const memberById = {};
  members.forEach((m) => {
    memberById[m.id] = m;
  });
  const growthById = {};
  growth.forEach((g) => {
    growthById[g.memberId] = g;
  });
  const snapshot = { growthBefore: [], memberBefore: [], newMemberIds: [] };
  const out = { newMembers: [], growthRows: [], memberPatches: {} };
  const merged = [];

  for (const nm of plan.newMembers) {
    const { data, error } = await sb
      .from("members")
      .insert(
        memberToRow({
          name: nm.name,
          gameId: "",
          rank: nm.rank,
          status: "active",
          customRole: "",
          joinDate: today,
          leftDate: "",
          notes: "",
          aliases: [],
        })
      )
      .select()
      .single();
    if (error || !data) throw new Error(`Couldn't add "${nm.name}": ${error?.message || "unknown error"}`);
    snapshot.newMemberIds.push(data.id);
    out.newMembers.push(rowToMember(data));
    merged.push({
      memberId: data.id,
      furnaceLevel: "",
      classes: {},
      power: nm.power,
      previousPower: "",
      labyrinthScore: nm.score ?? "",
      labyrinthPos: nm.score != null ? nm.pos ?? "" : "",
      updatedDate: today,
    });
  }

  for (const e of plan.growth) {
    const base = growthById[e.memberId] || { memberId: e.memberId, furnaceLevel: "", classes: {} };
    snapshot.growthBefore.push({ memberId: e.memberId, before: growthById[e.memberId] || null });
    merged.push({
      ...base,
      power: e.power,
      previousPower: e.previousPower,
      labyrinthScore: e.labyrinthScore,
      labyrinthPos: e.labyrinthPos,
      updatedDate: e.updatedDate,
    });
  }

  for (let i = 0; i < merged.length; i += 50) {
    const { data, error } = await sb
      .from("growth")
      .upsert(merged.slice(i, i + 50).map(growthPayload), { onConflict: "member_id" })
      .select();
    if (error) throw new Error(`Couldn't save player data: ${error.message}`);
    (data || []).forEach((r) => out.growthRows.push(rowToGrowth(r)));
  }

  for (const u of plan.memberUpdates) {
    const { id, ...patch } = u;
    const m = memberById[id];
    snapshot.memberBefore.push({ id, name: m.name, rank: m.rank, aliases: m.aliases || [] });
    const { error } = await sb.from("members").update(patch).eq("id", id);
    if (error) throw new Error(`Couldn't update ${m.name}: ${error.message}`);
    out.memberPatches[id] = patch;
  }

  return { out, snapshot };
}

export async function runTrackerUndo(sb, snapshot) {
  const res = { removedMemberIds: [], restoredGrowth: [], clearedGrowthFor: [], memberPatches: {} };
  for (const id of snapshot.newMemberIds) {
    const { error } = await sb.from("members").delete().eq("id", id);
    if (error) throw new Error(`Couldn't undo: ${error.message}`);
    res.removedMemberIds.push(id);
  }
  const fresh = new Set(snapshot.newMemberIds);
  for (const { memberId, before } of snapshot.growthBefore) {
    if (fresh.has(memberId)) continue;
    if (before) {
      const { data, error } = await sb
        .from("growth")
        .upsert(growthPayload(before), { onConflict: "member_id" })
        .select()
        .single();
      if (error) throw new Error(`Couldn't undo: ${error.message}`);
      res.restoredGrowth.push(data ? rowToGrowth(data) : before);
    } else {
      const { error } = await sb.from("growth").delete().eq("member_id", memberId);
      if (error) throw new Error(`Couldn't undo: ${error.message}`);
      res.clearedGrowthFor.push(memberId);
    }
  }
  for (const b of snapshot.memberBefore) {
    const patch = { name: b.name, rank: b.rank, aliases: b.aliases };
    const { error } = await sb.from("members").update(patch).eq("id", b.id);
    if (error) throw new Error(`Couldn't undo: ${error.message}`);
    res.memberPatches[b.id] = patch;
  }
  return res;
}
