import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-api-key, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const maxLen = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

function extractCallerKey(req: Request, url: URL): string {
  const auth = (req.headers.get("Authorization") || "").trim();
  if (auth.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  const xKey = (req.headers.get("x-api-key") || "").trim();
  if (xKey) return xKey;
  if (auth) return auth;
  const qKey = (url.searchParams.get("api_key") || url.searchParams.get("key") || "").trim();
  return qKey;
}

function formatFcLevel(raw: unknown): { label: string; num: number | null } {
  const s = String(raw ?? "").trim().toUpperCase();
  if (!s) return { label: "", num: null };
  const fcMatch = s.match(/^FC\s*(\d+)$/);
  if (fcMatch) {
    const fc = Number(fcMatch[1]);
    return {
      label: `FC ${fc}`,
      num: Number.isFinite(fc) ? 30 + fc * 5 : null,
    };
  }
  const fMatch = s.match(/^F\s*(\d+)$/);
  if (fMatch) {
    const f = Number(fMatch[1]);
    return {
      label: `F${f}`,
      num: Number.isFinite(f) ? f : null,
    };
  }
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    if (n > 34) {
      const fc = Math.floor((n - 30) / 5);
      return { label: `FC ${fc}`, num: n };
    }
    return { label: `F${n}`, num: n };
  }
  return { label: String(raw ?? "").trim(), num: null };
}

function parseTierNum(tierStr: unknown): number | null {
  const m = String(tierStr ?? "").trim().toUpperCase().match(/^T(\d+)$/);
  return m ? Number(m[1]) : null;
}

function statValue(ps: Record<string, unknown> | null | undefined, key: string): number {
  if (!ps || typeof ps !== "object") return 0;
  const raw = ps[key];
  const val = raw && typeof raw === "object" && "value" in (raw as Record<string, unknown>)
    ? (raw as Record<string, unknown>).value
    : raw;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function computeCombatPower(ps: Record<string, unknown> | null | undefined): number {
  const heroesAndGear =
    statValue(ps, "hero_power") + statValue(ps, "hero_gear_power") ||
    statValue(ps, "hero_total_power");
  return Math.round(
    heroesAndGear +
      statValue(ps, "chief_gear_power") +
      statValue(ps, "chief_charm_power") +
      statValue(ps, "research_power") +
      statValue(ps, "pet_power") +
      statValue(ps, "expert_power") +
      statValue(ps, "building_power")
  );
}

function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function normalizeRoutePath(pathname: string): string {
  let p = pathname || "/";
  // Strip Supabase edge function prefix if present
  p = p.replace(/^\/functions\/v1/, "");
  p = p.replace(/^\/roster-feed(?=\/|$)/, "");
  // Strip optional /v1 prefix
  p = p.replace(/^\/v1(?=\/|$)/, "");
  // Collapse trailing slash (except root)
  p = p.replace(/\/+$/, "");
  return p || "/";
}

interface RosterMemberOut {
  id: string;
  fid: string;
  name: string;
  rank: string;
  external: boolean;
  state: number;
  furnace_level: string;
  furnace_level_num: number | null;
  power: number;
  combat_power: number;
  kills: number;
  vip: number | null;
  troops: {
    infantry: string;
    lancer: string;
    marksman: string;
    infantry_tier: number | null;
    lancer_tier: number | null;
    marksman_tier: number | null;
    infantry_fc: string;
    lancer_fc: string;
    marksman_fc: string;
  };
  updated_at: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "GET") {
    return jsonResponse({ error: "Method not allowed — read-only GET endpoint" }, 405);
  }

  const expectedKey = (Deno.env.get("ROSTER_API_KEY") || "").trim();
  if (!expectedKey) {
    return jsonResponse(
      { error: "ROSTER_API_KEY secret is not configured in Supabase Edge Function Secrets." },
      503
    );
  }

  const url = new URL(req.url);
  const callerKey = extractCallerKey(req, url);
  if (!callerKey || !timingSafeEqual(callerKey, expectedKey)) {
    return jsonResponse({ error: "Unauthorized — valid API key required" }, 401);
  }

  try {
    const route = normalizeRoutePath(url.pathname);
    const segments = route === "/" ? [] : route.slice(1).split("/").map((s) => decodeURIComponent(s));

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Supabase runtime credentials unavailable" }, 500);
    }

    const sb = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Strictly whitelisted read-only queries — never expose notes, webhooks, API keys, gear, coords, plans, or leavers.
    const [settingsRes, membersRes, growthRes, combatRes] = await Promise.all([
      sb.from("settings").select("wos_api_config").eq("id", 1).maybeSingle(),
      sb
        .from("members")
        .select("id, game_id, name, rank, status")
        .neq("status", "left"),
      sb.from("growth").select("member_id, furnace_level, power, classes, updated_date"),
      sb.from("member_combat_stats").select("member_id, kills, vip, power_stats, synced_at"),
    ]);

    if (membersRes.error) return jsonResponse({ error: "Failed to read roster" }, 500);
    if (growthRes.error) return jsonResponse({ error: "Failed to read player data" }, 500);
    if (combatRes.error) return jsonResponse({ error: "Failed to read combat stats" }, 500);

    const wosCfg = (settingsRes.data?.wos_api_config && typeof settingsRes.data.wos_api_config === "object"
      ? settingsRes.data.wos_api_config
      : {}) as {
      stateId?: string | number;
      allianceTag?: string;
      lastSyncedAt?: string;
      externalRoster?: Array<{
        gameId?: string | number;
        name?: string;
        state?: string | number;
        furnaceLevel?: string | number;
        power?: number | string;
        addedAt?: string;
        updatedAt?: string;
      }>;
      includeExternalInRosterFeed?: boolean;
    };

    const stateNum = Number(String(wosCfg.stateId ?? "713").trim()) || 713;
    const allianceTag = String(wosCfg.allianceTag ?? "NFG").trim() || "NFG";
    const lastSyncedAt = String(wosCfg.lastSyncedAt ?? "").trim();
    const includeExternalInNfg = wosCfg.includeExternalInRosterFeed !== false;

    const growthById = new Map<string, Record<string, unknown>>();
    for (const g of growthRes.data || []) {
      growthById.set(String(g.member_id), g as Record<string, unknown>);
    }

    const combatById = new Map<string, Record<string, unknown>>();
    for (const c of combatRes.data || []) {
      combatById.set(String(c.member_id), c as Record<string, unknown>);
    }

    const roster: RosterMemberOut[] = [];
    for (const m of membersRes.data || []) {
      const fid = String(m.game_id ?? "").trim();
      if (!fid) continue;
      const g = growthById.get(String(m.id)) || {};
      const c = combatById.get(String(m.id)) || {};
      const fc = formatFcLevel(g.furnace_level);
      const classes = (g.classes && typeof g.classes === "object" ? g.classes : {}) as Record<
        string,
        { troopTier?: string; fcTroopLevel?: string }
      >;

      const infTier = String(classes.infantry?.troopTier ?? "").trim();
      const lanTier = String(classes.lancer?.troopTier ?? "").trim();
      const mmkTier = String(classes.marksman?.troopTier ?? "").trim();

      const updatedAt =
        String(c.synced_at || "").trim() ||
        String(g.updated_date || "").trim() ||
        lastSyncedAt;

      roster.push({
        id: fid,
        fid,
        name: String(m.name ?? ""),
        rank: String(m.rank ?? ""),
        external: false,
        state: stateNum,
        furnace_level: fc.label,
        furnace_level_num: fc.num,
        power: Math.max(0, Math.round(Number(g.power ?? 0) || 0)),
        combat_power: computeCombatPower(c.power_stats as Record<string, unknown> | undefined),
        kills: Math.max(0, Math.round(Number(c.kills ?? 0) || 0)),
        vip: c.vip !== null && c.vip !== undefined && Number.isFinite(Number(c.vip)) ? Number(c.vip) : null,
        troops: {
          infantry: infTier,
          lancer: lanTier,
          marksman: mmkTier,
          infantry_tier: parseTierNum(infTier),
          lancer_tier: parseTierNum(lanTier),
          marksman_tier: parseTierNum(mmkTier),
          infantry_fc: String(classes.infantry?.fcTroopLevel ?? "").trim(),
          lancer_fc: String(classes.lancer?.fcTroopLevel ?? "").trim(),
          marksman_fc: String(classes.marksman?.fcTroopLevel ?? "").trim(),
        },
        updated_at: updatedAt,
      });
    }

    roster.sort((a, b) => b.power - a.power || a.name.localeCompare(b.name));

    const activeFids = new Set(roster.map((r) => r.id));
    const seenExt = new Set<string>();
    const externalMembers: RosterMemberOut[] = [];
    for (const ext of Array.isArray(wosCfg.externalRoster) ? wosCfg.externalRoster : []) {
      const fid = String(ext?.gameId ?? "").trim();
      if (!fid || activeFids.has(fid) || seenExt.has(fid)) continue;
      seenExt.add(fid);
      const fc = formatFcLevel(ext?.furnaceLevel);
      const extStateNum = Number(String(ext?.state ?? stateNum).trim()) || stateNum;
      externalMembers.push({
        id: fid,
        fid,
        name: String(ext?.name ?? "").trim() || `Player ${fid}`,
        rank: "EXT",
        external: true,
        state: extStateNum,
        furnace_level: fc.label,
        furnace_level_num: fc.num,
        power: Math.max(0, Math.round(Number(ext?.power ?? 0) || 0)),
        combat_power: 0,
        kills: 0,
        vip: null,
        troops: {
          infantry: "",
          lancer: "",
          marksman: "",
          infantry_tier: null,
          lancer_tier: null,
          marksman_tier: null,
          infantry_fc: "",
          lancer_fc: "",
          marksman_fc: "",
        },
        updated_at: String(ext?.updatedAt || ext?.addedAt || lastSyncedAt).trim(),
      });
    }
    externalMembers.sort((a, b) => b.power - a.power || a.name.localeCompare(b.name));

    const allMembers = [...roster, ...externalMembers];

    // Single player lookup: /players/:id OR ?id= / ?fid= on root (searches active NFG + extra players)
    const queryFid = (url.searchParams.get("id") || url.searchParams.get("fid") || "").trim();
    if (segments.length === 2 && segments[0].toLowerCase() === "players") {
      const targetId = segments[1].trim();
      const found = allMembers.find((r) => r.id === targetId);
      if (!found) return jsonResponse({ error: "Player not found in active roster or extra list" }, 404);
      return jsonResponse(found as unknown as Record<string, unknown>, 200);
    }
    if (segments.length === 0 && queryFid) {
      const found = allMembers.find((r) => r.id === queryFid);
      if (!found) return jsonResponse({ error: "Player not found in active roster or extra list" }, 404);
      return jsonResponse(found as unknown as Record<string, unknown>, 200);
    }

    // Roster routes: /, /roster, /roster/:tag, /alliances/:tag, /alliances/:state/:tag
    let isRosterRoute = false;
    let requestedTag = "";
    let requestedState = "";

    if (segments.length === 0) {
      isRosterRoute = true;
    } else if (segments.length === 1 && segments[0].toLowerCase() === "roster") {
      isRosterRoute = true;
    } else if (segments.length === 2 && segments[0].toLowerCase() === "roster") {
      isRosterRoute = true;
      requestedTag = segments[1];
    } else if (segments.length === 2 && segments[0].toLowerCase() === "alliances") {
      isRosterRoute = true;
      requestedTag = segments[1];
    } else if (segments.length === 3 && segments[0].toLowerCase() === "alliances") {
      isRosterRoute = true;
      requestedState = segments[1];
      requestedTag = segments[2];
    }

    if (!isRosterRoute) {
      return jsonResponse({ error: "Not found" }, 404);
    }

    const tagLower = requestedTag.trim().toLowerCase();
    const isExtraAlias = ["ext", "alts", "extra"].includes(tagLower);
    if (requestedTag && !isExtraAlias && tagLower !== allianceTag.toLowerCase()) {
      return jsonResponse({ error: `Alliance [${requestedTag}] not found` }, 404);
    }
    if (!isExtraAlias && requestedState && requestedState.trim() !== String(stateNum)) {
      return jsonResponse({ error: `State ${requestedState} not found` }, 404);
    }

    const outMembers = isExtraAlias
      ? externalMembers
      : includeExternalInNfg
        ? allMembers
        : roster;
    const outTag = isExtraAlias ? "EXT" : allianceTag;

    if ((url.searchParams.get("format") || "").toLowerCase() === "csv") {
      const lines = ["ID,Name,FC Level,State,Power,Combat Power"];
      for (const r of outMembers) {
        lines.push(
          [r.id, r.name, r.furnace_level, r.state, r.power, r.combat_power].map(escapeCsvCell).join(",")
        );
      }
      return new Response(`${lines.join("\r\n")}\r\n`, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${outTag.toLowerCase()}-roster.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return jsonResponse(
      {
        alliance: outTag,
        state: stateNum,
        count: outMembers.length,
        external_count: isExtraAlias ? externalMembers.length : includeExternalInNfg ? externalMembers.length : 0,
        updated_at: lastSyncedAt || new Date().toISOString(),
        members: outMembers,
      },
      200
    );
  } catch (err) {
    return jsonResponse(
      { error: `Internal error: ${err instanceof Error ? err.message : String(err)}` },
      500
    );
  }
});
