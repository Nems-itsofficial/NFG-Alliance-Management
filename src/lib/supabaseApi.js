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
  createdAt: r.created_at ? String(r.created_at).slice(0, 10) : "",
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
        wosApiConfig:
          settingsRes.data.wos_api_config && typeof settingsRes.data.wos_api_config === "object"
            ? settingsRes.data.wos_api_config
            : {},
      }
    : {
        allianceName: "",
        leaderName: "",
        inactivityDays: 10,
        leaverRetentionDays: 90,
        rankLabels: {},
        discordWebhooks: [],
        wosApiConfig: {},
      };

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

export const rowToCombatStats = (r) => ({
  memberId: r.member_id,
  chiefId: r.chief_id || "",
  mapX: r.map_x ?? null,
  mapY: r.map_y ?? null,
  kills: r.kills ?? null,
  vip: r.vip ?? null,
  shieldEndtime: r.shield_endtime ?? null,
  burnEndtime: r.burn_endtime ?? null,
  powerStats: r.power_stats && typeof r.power_stats === "object" ? r.power_stats : {},
  heroes: Array.isArray(r.heroes) ? r.heroes : [],
  chiefGear: r.chief_gear && typeof r.chief_gear === "object" ? r.chief_gear : {},
  syncedAt: r.synced_at || "",
});

export const combatStatsToRow = (c) => ({
  member_id: c.memberId,
  chief_id: c.chiefId || "",
  map_x: c.mapX ?? null,
  map_y: c.mapY ?? null,
  kills: c.kills ?? null,
  vip: c.vip ?? null,
  shield_endtime: c.shieldEndtime ?? null,
  burn_endtime: c.burnEndtime ?? null,
  power_stats: c.powerStats && typeof c.powerStats === "object" ? c.powerStats : {},
  heroes: Array.isArray(c.heroes) ? c.heroes : [],
  chief_gear: c.chiefGear && typeof c.chiefGear === "object" ? c.chiefGear : {},
  synced_at: new Date().toISOString(),
});

export async function fetchMemberCombatStats(memberId) {
  if (!memberId) return null;
  const { data, error } = await supabase
    .from("member_combat_stats")
    .select("*")
    .eq("member_id", memberId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? rowToCombatStats(data) : null;
}

export async function fetchAllCombatStats() {
  const { data, error } = await supabase.from("member_combat_stats").select("*");
  if (error) throw new Error(error.message);
  return (data || []).map(rowToCombatStats);
}

export async function fetchLiveHiveRows() {
  const { data, error } = await supabase
    .from("member_combat_stats")
    .select("member_id, chief_id, map_x, map_y, kills, vip, shield_endtime, burn_endtime, power_stats, synced_at");
  if (error) return [];
  return (data || []).map((r) => ({
    memberId: r.member_id,
    chiefId: r.chief_id || "",
    mapX: r.map_x ?? null,
    mapY: r.map_y ?? null,
    kills: r.kills ?? null,
    vip: r.vip ?? null,
    shieldEndtime: r.shield_endtime ?? null,
    burnEndtime: r.burn_endtime ?? null,
    powerStats: r.power_stats && typeof r.power_stats === "object" ? r.power_stats : {},
    syncedAt: r.synced_at || "",
  }));
}

export const rowToGrowthSnapshot = (r) => ({
  id: r.id,
  weekKey: r.week_key,
  capturedAt: r.captured_at || "",
  memberCount: Number(r.member_count || 0),
  totalPower: Number(r.total_power || 0),
  totalCombatPower: Number(r.total_combat_power || 0),
  totalKills: Number(r.total_kills || 0),
  fc10Count: Number(r.fc10_count || 0),
  t12Count: Number(r.t12_count || 0),
  memberMetrics: r.member_metrics && typeof r.member_metrics === "object" ? r.member_metrics : {},
});

export const growthSnapshotToRow = (s) => ({
  week_key: s.weekKey,
  captured_at: s.capturedAt || new Date().toISOString(),
  member_count: Math.round(Number(s.memberCount || 0)),
  total_power: Math.round(Number(s.totalPower || 0)),
  total_combat_power: Math.round(Number(s.totalCombatPower || 0)),
  total_kills: Math.round(Number(s.totalKills || 0)),
  fc10_count: Math.round(Number(s.fc10Count || 0)),
  t12_count: Math.round(Number(s.t12Count || 0)),
  member_metrics: s.memberMetrics && typeof s.memberMetrics === "object" ? s.memberMetrics : {},
});

export async function fetchGrowthSnapshots() {
  const { data, error } = await supabase
    .from("growth_snapshots")
    .select("*")
    .order("week_key", { ascending: true })
    .limit(52);
  if (error) throw new Error(error.message);
  return (data || []).map(rowToGrowthSnapshot);
}

export async function upsertGrowthSnapshot(row) {
  const { data, error } = await supabase
    .from("growth_snapshots")
    .upsert(growthSnapshotToRow(row), { onConflict: "week_key" })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return rowToGrowthSnapshot(data);
}

/**
 * Fetches the sanitized, read-only Guest snapshot via public.get_guest_snapshot() RPC.
 * Stripped server-side in Postgres: no API keys, webhooks, notes, game IDs, leavers,
 * battle plans, hero/chief gear, or live shield/burn timers.
 */
export async function fetchGuestSnapshot() {
  const { data, error } = await supabase.rpc("get_guest_snapshot");
  if (error) throw new Error(error.message);
  const raw = data && typeof data === "object" ? data : {};
  const cfg = raw.config || {};
  return {
    config: {
      allianceName: cfg.allianceName || "",
      leaderName: cfg.leaderName || "",
      inactivityDays: 10,
      leaverRetentionDays: 90,
      rankLabels: cfg.rankLabels || {},
      discordWebhooks: [],
      wosApiConfig: {
        ...(cfg.allianceInfo ? { allianceInfo: cfg.allianceInfo } : {}),
        ...(cfg.lastSyncedAt ? { lastSyncedAt: cfg.lastSyncedAt } : {}),
      },
    },
    members: Array.isArray(raw.members)
      ? raw.members.map((m) => ({
          id: m.id,
          name: m.name,
          gameId: "",
          rank: m.rank,
          status: m.status || "active",
          customRole: m.customRole || "",
          joinDate: m.joinDate || "",
          leftDate: "",
          createdAt: m.createdAt || "",
          notes: "",
          aliases: Array.isArray(m.aliases) ? m.aliases : [],
        }))
      : [],
    growth: Array.isArray(raw.growth)
      ? raw.growth.map((g) => ({
          memberId: g.memberId,
          power: g.power ?? "",
          previousPower: "",
          furnaceLevel: g.furnaceLevel || "",
          classes: g.classes || {},
          updatedDate: g.updatedDate || "",
          labyrinthScore: g.labyrinthScore ?? "",
          labyrinthPos: g.labyrinthPos ?? "",
        }))
      : [],
    events: Array.isArray(raw.events)
      ? raw.events.map((e) => ({
          id: e.id,
          date: e.date,
          type: e.type,
          name: e.name,
          session: e.session || "",
          mode: e.mode || "score",
          linkedType: "",
          linkedId: "",
        }))
      : [],
    participation: Array.isArray(raw.participation)
      ? raw.participation.map((p) => ({
          id: p.id,
          eventId: p.eventId,
          memberId: p.memberId,
          signedUp: !!p.signedUp,
          attended: !!p.attended,
          durationStatus: p.durationStatus || "full",
          role: p.role || "joiner",
          score: p.score ?? "",
          note: "",
          strategy: "",
          createdAt: p.createdAt || "",
        }))
      : [],
    liveHiveRows: Array.isArray(raw.liveHive)
      ? raw.liveHive.map((r) => ({
          memberId: r.memberId,
          chiefId: "",
          mapX: r.mapX ?? null,
          mapY: r.mapY ?? null,
          kills: r.kills ?? null,
          vip: r.vip ?? null,
          shieldEndtime: null,
          burnEndtime: null,
          syncedAt: "",
        }))
      : [],
    bearMaps: raw.bearMap ? [raw.bearMap] : [],
  };
}

export async function upsertCombatStatsBatch(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const saved = [];
  for (let i = 0; i < rows.length; i += 40) {
    const chunk = rows.slice(i, i + 40).map(combatStatsToRow);
    const { data, error } = await supabase
      .from("member_combat_stats")
      .upsert(chunk, { onConflict: "member_id" })
      .select();
    if (error) throw new Error(`Couldn't save combat stats: ${error.message}`);
    (data || []).forEach((r) => saved.push(rowToCombatStats(r)));
  }
  return saved;
}

/**
 * Applies a reviewed Whiteout Stats alliance sync (members + growth + lazy combat stats)
 * and returns a full snapshot for 1-click undo.
 */
export async function runWosSyncApply(sb, plan, { members, growth }) {
  const memberById = Object.fromEntries((members || []).map((m) => [m.id, m]));
  const growthById = Object.fromEntries((growth || []).map((g) => [g.memberId, g]));
  const snapshot = { newMemberIds: [], growthBefore: [], memberBefore: [], combatBefore: [] };
  const out = { newMembers: [], growthRows: [], memberPatches: {} };

  const targetIds = new Set();
  (plan.growthUpdates || []).forEach((g) => {
    if (g.memberId) targetIds.add(g.memberId);
  });
  (plan.combatUpdates || []).forEach((c) => {
    if (c.memberId) targetIds.add(c.memberId);
  });

  if (targetIds.size > 0) {
    const { data: prevCombat } = await sb
      .from("member_combat_stats")
      .select("*")
      .in("member_id", [...targetIds]);
    const prevByMember = Object.fromEntries((prevCombat || []).map((r) => [r.member_id, r]));
    for (const id of targetIds) {
      snapshot.combatBefore.push({ memberId: id, before: prevByMember[id] ? rowToCombatStats(prevByMember[id]) : null });
    }
  }

  // Insert brand-new members first
  const newGrowthPayloads = [];
  const newCombatPayloads = [];
  for (const nm of plan.newMembers || []) {
    const { data, error } = await sb
      .from("members")
      .insert(memberToRow(nm.member))
      .select()
      .single();
    if (error || !data) throw new Error(`Couldn't add ${nm.member.name}: ${error?.message || "unknown error"}`);
    const created = rowToMember(data);
    out.newMembers.push(created);
    snapshot.newMemberIds.push(created.id);
    if (nm.growth) newGrowthPayloads.push({ ...nm.growth, memberId: created.id });
    if (nm.combat) newCombatPayloads.push({ ...nm.combat, memberId: created.id });
  }

  // Update existing members (game_id, name + aliases, rank, returning status, optional mark-left)
  for (const u of plan.memberUpdates || []) {
    const { id, ...patch } = u;
    const m = memberById[id];
    if (!m) continue;
    snapshot.memberBefore.push({
      id,
      name: m.name,
      game_id: m.gameId || "",
      rank: m.rank,
      status: m.status,
      left_date: m.leftDate || null,
      aliases: m.aliases || [],
    });
    const { error } = await sb.from("members").update(patch).eq("id", id);
    if (error) throw new Error(`Couldn't update ${m.name}: ${error.message}`);
    out.memberPatches[id] = {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.game_id !== undefined ? { gameId: patch.game_id } : {}),
      ...(patch.rank !== undefined ? { rank: patch.rank } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.left_date !== undefined ? { leftDate: patch.left_date || "" } : {}),
      ...(patch.aliases !== undefined ? { aliases: patch.aliases } : {}),
    };
  }

  // Upsert growth rows in batches
  const growthMerged = [...newGrowthPayloads];
  for (const g of plan.growthUpdates || []) {
    snapshot.growthBefore.push({ memberId: g.memberId, before: growthById[g.memberId] || null });
    growthMerged.push(g);
  }
  for (let i = 0; i < growthMerged.length; i += 40) {
    const { data, error } = await sb
      .from("growth")
      .upsert(growthMerged.slice(i, i + 40).map(growthPayload), { onConflict: "member_id" })
      .select();
    if (error) throw new Error(`Couldn't save player data: ${error.message}`);
    (data || []).forEach((r) => out.growthRows.push(rowToGrowth(r)));
  }

  // Upsert combat stats (merge preserving existing powerStats when only alliance_full ran)
  const prevCombatMap = Object.fromEntries(snapshot.combatBefore.map((x) => [x.memberId, x.before]));
  const combatMerged = [...newCombatPayloads];
  for (const c of plan.combatUpdates || []) {
    const prev = prevCombatMap[c.memberId];
    combatMerged.push({
      memberId: c.memberId,
      chiefId: c.chiefId || prev?.chiefId || "",
      mapX: c.mapX ?? prev?.mapX ?? null,
      mapY: c.mapY ?? prev?.mapY ?? null,
      kills: c.kills ?? prev?.kills ?? null,
      vip: c.vip ?? prev?.vip ?? null,
      shieldEndtime: c.shieldEndtime ?? prev?.shieldEndtime ?? null,
      burnEndtime: c.burnEndtime ?? prev?.burnEndtime ?? null,
      powerStats: c.powerStats && Object.keys(c.powerStats).length > 0 ? c.powerStats : prev?.powerStats || {},
      heroes: Array.isArray(c.heroes) && c.heroes.length > 0 ? c.heroes : prev?.heroes || [],
      chiefGear:
        c.chiefGear && Object.keys(c.chiefGear).length > 0 && !c.chiefGear.hidden
          ? c.chiefGear
          : prev?.chiefGear && Object.keys(prev.chiefGear).length > 0
            ? prev.chiefGear
            : c.chiefGear || {},
    });
  }
  await upsertCombatStatsBatch(combatMerged);

  return { out, snapshot };
}

export async function runWosSyncUndo(sb, snapshot) {
  const res = { removedMemberIds: [], restoredGrowth: [], clearedGrowthFor: [], memberPatches: {} };
  for (const id of snapshot.newMemberIds || []) {
    const { error } = await sb.from("members").delete().eq("id", id);
    if (error) throw new Error(`Couldn't undo new member: ${error.message}`);
    res.removedMemberIds.push(id);
  }
  const fresh = new Set(snapshot.newMemberIds || []);
  for (const { memberId, before } of snapshot.growthBefore || []) {
    if (fresh.has(memberId)) continue;
    if (before) {
      const { data, error } = await sb
        .from("growth")
        .upsert(growthPayload(before), { onConflict: "member_id" })
        .select()
        .single();
      if (error) throw new Error(`Couldn't undo growth row: ${error.message}`);
      res.restoredGrowth.push(data ? rowToGrowth(data) : before);
    } else {
      const { error } = await sb.from("growth").delete().eq("member_id", memberId);
      if (error) throw new Error(`Couldn't undo growth row: ${error.message}`);
      res.clearedGrowthFor.push(memberId);
    }
  }
  for (const b of snapshot.memberBefore || []) {
    const patch = {
      name: b.name,
      game_id: b.game_id,
      rank: b.rank,
      status: b.status,
      left_date: b.left_date,
      aliases: b.aliases,
    };
    const { error } = await sb.from("members").update(patch).eq("id", b.id);
    if (error) throw new Error(`Couldn't undo member update: ${error.message}`);
    res.memberPatches[b.id] = {
      name: b.name,
      gameId: b.game_id || "",
      rank: b.rank,
      status: b.status,
      leftDate: b.left_date || "",
      aliases: b.aliases,
    };
  }
  for (const { memberId, before } of snapshot.combatBefore || []) {
    if (fresh.has(memberId)) continue;
    if (before) {
      await sb.from("member_combat_stats").upsert(combatStatsToRow(before), { onConflict: "member_id" });
    } else {
      await sb.from("member_combat_stats").delete().eq("member_id", memberId);
    }
  }
  return res;
}
