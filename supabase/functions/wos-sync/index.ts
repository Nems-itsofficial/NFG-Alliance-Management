import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const WOS_BASE = "https://api.whiteoutstats.com/v1";

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function parseRateLimit(headers: Headers) {
  const num = (k: string) => {
    const v = headers.get(k);
    return v !== null && v !== "" ? Number(v) : null;
  };
  return {
    limitMinute: num("x-ratelimit-limit-minute"),
    remainingMinute: num("x-ratelimit-remaining-minute"),
    resetMinute: num("x-ratelimit-reset-minute"),
    limitDay: num("x-ratelimit-limit-day"),
    remainingDay: num("x-ratelimit-remaining-day"),
    resetDay: num("x-ratelimit-reset-day"),
    retryAfter: num("retry-after"),
  };
}

function friendlyWosError(status: number, rawBody: string, retryAfter: number | null) {
  let detail = "";
  try {
    const parsed = JSON.parse(rawBody);
    detail = parsed?.detail || parsed?.message || parsed?.error || "";
  } catch {
    detail = rawBody.slice(0, 180);
  }
  if (status === 401) return "Whiteout Stats API rejected the key (401). Check Settings → Game API.";
  if (status === 403) return `Access denied by Whiteout Stats API (403)${detail ? `: ${detail}` : ""}.`;
  if (status === 404) return `Target not found on Whiteout Stats API (404)${detail ? `: ${detail}` : ""}. Check State ID and case-sensitive Alliance Tag.`;
  if (status === 422) return `Invalid request parameters (422)${detail ? `: ${detail}` : ""}.`;
  if (status === 429) return `Rate limit reached (429). Wait ${retryAfter || 60}s and retry.`;
  if (status === 503) return `Game lookup temporarily unavailable (503). Retry in a minute.`;
  return `Whiteout Stats API error (HTTP ${status})${detail ? `: ${detail}` : ""}.`;
}

async function fetchWosJson(url: string, apiKey: string, timeoutMs = 55000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    });
    const rateLimit = parseRateLimit(res.headers);
    const text = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: friendlyWosError(res.status, text, rateLimit.retryAfter),
        rateLimit,
      };
    }
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(text);
    } catch {
      return {
        ok: false,
        status: 502,
        error: "Whiteout Stats API returned invalid JSON.",
        rateLimit,
      };
    }
    return { ok: true, status: res.status, data, rateLimit };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      status: isAbort ? 504 : 502,
      error: isAbort
        ? "Whiteout Stats API timed out before responding. Try again in a moment."
        : `Network error contacting Whiteout Stats API: ${err instanceof Error ? err.message : String(err)}`,
      rateLimit: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return jsonResponse({ error: "Missing officer Authorization header" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const sb = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authErr,
    } = await sb.auth.getUser();
    if (authErr || !user || (user as { is_anonymous?: boolean }).is_anonymous) {
      return jsonResponse({ error: "Unauthorized — officer sign-in required" }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const action = typeof body?.action === "string" ? body.action.trim() : "";

    const { data: settingsRow } = await sb
      .from("settings")
      .select("wos_api_config")
      .eq("id", 1)
      .single();

    const cfg = (settingsRow?.wos_api_config && typeof settingsRow.wos_api_config === "object"
      ? settingsRow.wos_api_config
      : {}) as { apiKey?: string; stateId?: string; allianceTag?: string };

    const envKey = (Deno.env.get("WOS_API_KEY") || "").trim();
    const savedKey = typeof cfg.apiKey === "string" ? cfg.apiKey.trim() : "";
    const testKey = action === "usage" && typeof body?.testKey === "string" ? body.testKey.trim() : "";
    const apiKey = testKey || envKey || savedKey;

    if (!apiKey) {
      return jsonResponse({ error: "No Whiteout Stats API key configured. Add one in Settings → Game API." }, 400);
    }
    if (!apiKey.startsWith("wos_") || apiKey.length < 16) {
      return jsonResponse({ error: "Configured Whiteout Stats API key format looks invalid." }, 400);
    }

    const rawState = String(body?.stateId ?? cfg.stateId ?? "713").trim();
    const rawTag = String(body?.allianceTag ?? cfg.allianceTag ?? "NFG").trim();

    if (action === "usage") {
      const r = await fetchWosJson(`${WOS_BASE}/usage`, apiKey, 15000);
      if (!r.ok) return jsonResponse({ error: r.error, _rateLimit: r.rateLimit }, r.status);
      return jsonResponse({ ...r.data, _rateLimit: r.rateLimit }, 200);
    }

    if (action === "alliance_full" || action === "alliance_stats") {
      if (!/^\d{1,5}$/.test(rawState)) {
        return jsonResponse({ error: "State ID must be a numeric ID (e.g. 713)." }, 400);
      }
      if (!/^[A-Za-z0-9]{1,8}$/.test(rawTag)) {
        return jsonResponse({ error: "Alliance tag must be 1–8 letters/numbers (case-sensitive, e.g. NFG)." }, 400);
      }
      const encTag = encodeURIComponent(rawTag);
      const url =
        action === "alliance_full"
          ? `${WOS_BASE}/alliances/${rawState}/${encTag}?include=info,members_full&wait=25`
          : `${WOS_BASE}/alliances/${rawState}/${encTag}/stats?wait=25`;
      const r = await fetchWosJson(url, apiKey, 55000);
      if (!r.ok) return jsonResponse({ error: r.error, _rateLimit: r.rateLimit }, r.status);
      return jsonResponse({ ...r.data, _rateLimit: r.rateLimit }, 200);
    }

    if (action === "player_single") {
      const chiefId = String(body?.chiefId ?? "").trim();
      if (!/^\d{4,15}$/.test(chiefId)) {
        return jsonResponse({ error: "Chief/Game ID must be numeric." }, 400);
      }
      const [profileRes, statsRes] = await Promise.all([
        fetchWosJson(`${WOS_BASE}/players/${chiefId}?include=base,heroes,ranks,chief_gear,troops&wait=15`, apiKey, 30000),
        fetchWosJson(`${WOS_BASE}/players/${chiefId}/stats?wait=10`, apiKey, 25000),
      ]);
      if (!profileRes.ok) {
        return jsonResponse({ error: profileRes.error, _rateLimit: profileRes.rateLimit }, profileRes.status);
      }
      return jsonResponse(
        {
          ok: true,
          profile: profileRes.data,
          stats: statsRes.ok ? statsRes.data : null,
          statsError: statsRes.ok ? null : statsRes.error,
          _rateLimit: statsRes.rateLimit || profileRes.rateLimit,
        },
        200
      );
    }

    if (action === "players_batch") {
      const rawIds = Array.isArray(body?.chiefIds) ? body.chiefIds : [];
      const ids = [...new Set(rawIds.map((x: unknown) => String(x ?? "").trim()).filter((s: string) => /^\d{4,15}$/.test(s)))].slice(0, 50);
      if (ids.length === 0) {
        return jsonResponse({ error: "Provide 1–50 numeric chief IDs." }, 400);
      }
      const r = await fetchWosJson(`${WOS_BASE}/players?ids=${ids.join(",")}&include=base&wait=15`, apiKey, 35000);
      if (!r.ok) return jsonResponse({ error: r.error, _rateLimit: r.rateLimit }, r.status);
      const payload = r.data as Record<string, unknown>;
      const players = Array.isArray(payload.players)
        ? payload.players
        : Array.isArray(payload.results)
          ? payload.results
          : [];
      return jsonResponse({ ok: true, players, _rateLimit: r.rateLimit }, 200);
    }

    if (action === "event_scores_list") {
      if (!/^\d{1,5}$/.test(rawState)) {
        return jsonResponse({ error: "State ID must be a numeric ID (e.g. 713)." }, 400);
      }
      const r = await fetchWosJson(`${WOS_BASE}/states/${rawState}/event-scores`, apiKey, 20000);
      if (!r.ok) return jsonResponse({ error: r.error, _rateLimit: r.rateLimit }, r.status);
      return jsonResponse({ ...r.data, _rateLimit: r.rateLimit }, 200);
    }

    if (action === "event_scores_detail") {
      const ALLOWED_SLUGS = ["officer_project", "armament_competition", "brothers_in_arms", "king_of_icefield"];
      const slug = String(body?.slug ?? "").trim().toLowerCase();
      const dateKey = String(body?.dateKey ?? "").trim();
      const aid = String(body?.aid ?? "").trim();
      if (!ALLOWED_SLUGS.includes(slug)) {
        return jsonResponse({ error: "Unsupported event slug." }, 400);
      }
      if (!/^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
        return jsonResponse({ error: "Invalid event dateKey format." }, 400);
      }
      if (!/^\d{1,5}$/.test(rawState)) {
        return jsonResponse({ error: "State ID must be a numeric ID (e.g. 713)." }, 400);
      }
      const url = /^\d{1,12}$/.test(aid)
        ? `${WOS_BASE}/alliances/${aid}/event-scores/${slug}/${dateKey}`
        : `${WOS_BASE}/states/${rawState}/event-scores/${slug}/${dateKey}`;
      const r = await fetchWosJson(url, apiKey, 25000);
      if (!r.ok) return jsonResponse({ error: r.error, _rateLimit: r.rateLimit }, r.status);
      return jsonResponse({ ...r.data, _rateLimit: r.rateLimit }, 200);
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return jsonResponse({ error: message || "Internal error" }, 500);
  }
});
