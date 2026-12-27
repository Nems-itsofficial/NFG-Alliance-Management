import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const DISCORD_WEBHOOK_RE =
  /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/webhooks\/\d{17,22}\/[A-Za-z0-9_-]{30,}$/;

const MAX_BASE64_LEN = 8 * 1024 * 1024;
const MAX_CHUNK_LEN = 1950;

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function splitDiscordMessage(text: string, maxLen = MAX_CHUNK_LEN): string[] {
  const clean = String(text || "").trim();
  if (!clean) return [];
  const lines = clean.split("\n");
  const chunks: string[] = [];
  let current = "";

  for (const line of lines) {
    if (line.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      for (let i = 0; i < line.length; i += maxLen) {
        chunks.push(line.slice(i, i + maxLen));
      }
      continue;
    }
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length > maxLen) {
      if (current) chunks.push(current);
      current = line;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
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

    const body = await req.json();
    const webhookId = typeof body?.webhookId === "string" ? body.webhookId.trim() : "";
    const testUrl = typeof body?.testUrl === "string" ? body.testUrl.trim() : "";
    const content = typeof body?.content === "string" ? body.content : "";
    const username =
      typeof body?.username === "string" && body.username.trim()
        ? body.username.trim().slice(0, 80)
        : "Alliance Command";
    const imageBase64 = typeof body?.imageBase64 === "string" ? body.imageBase64.trim() : "";
    const fileName =
      typeof body?.fileName === "string" && body.fileName.trim()
        ? body.fileName.trim().replace(/[^a-zA-Z0-9._-]+/g, "-")
        : "alliance-command.png";

    let webhookUrl = "";
    if (testUrl) {
      if (!DISCORD_WEBHOOK_RE.test(testUrl)) {
        return jsonResponse({ error: "Invalid Discord webhook URL" }, 400);
      }
      webhookUrl = testUrl;
    } else if (webhookId) {
      const { data: settings, error: setErr } = await sb
        .from("settings")
        .select("discord_webhooks")
        .eq("id", 1)
        .single();
      if (setErr) {
        return jsonResponse({ error: `Couldn't read Discord settings: ${setErr.message}` }, 500);
      }
      const list = Array.isArray(settings?.discord_webhooks) ? settings.discord_webhooks : [];
      const found = list.find((w: { id?: string; url?: string }) => w?.id === webhookId);
      const candidate = typeof found?.url === "string" ? found.url.trim() : "";
      if (!candidate) {
        return jsonResponse({ error: "Discord channel not found in saved settings" }, 404);
      }
      if (!DISCORD_WEBHOOK_RE.test(candidate)) {
        return jsonResponse({ error: "Saved Discord webhook URL is invalid" }, 400);
      }
      webhookUrl = candidate;
    } else {
      return jsonResponse({ error: "Provide either webhookId or testUrl" }, 400);
    }

    const chunks = splitDiscordMessage(content);
    if (chunks.length === 0 && !imageBase64) {
      return jsonResponse({ error: "Nothing to send — add a message or image" }, 400);
    }

    let pngBlob: Blob | null = null;
    if (imageBase64) {
      if (imageBase64.length > MAX_BASE64_LEN) {
        return jsonResponse({ error: "Image attachment exceeds 8 MB limit" }, 413);
      }
      pngBlob = new Blob([decodeBase64ToBytes(imageBase64)], { type: "image/png" });
    }

    const targetUrl = `${webhookUrl}?wait=true`;
    let messagesSent = 0;

    const sendJson = async (chunkText: string) => {
      const res = await fetch(targetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: chunkText, username }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return { ok: false, status: res.status, errText: errText.slice(0, 240) };
      }
      return { ok: true };
    };

    const sendMultipart = async (chunkText: string, blob: Blob) => {
      const form = new FormData();
      const payload: Record<string, unknown> = { username };
      if (chunkText) payload.content = chunkText;
      form.append("payload_json", JSON.stringify(payload));
      form.append("files[0]", blob, fileName);
      const res = await fetch(targetUrl, { method: "POST", body: form });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return { ok: false, status: res.status, errText: errText.slice(0, 240) };
      }
      return { ok: true };
    };

    if (pngBlob) {
      if (chunks.length > 1) {
        for (let i = 0; i < chunks.length - 1; i++) {
          const r = await sendJson(chunks[i]);
          if (!r.ok) {
            return jsonResponse({ error: `Discord rejected the message (HTTP ${r.status}): ${r.errText}` }, 502);
          }
          messagesSent += 1;
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
        const finalRes = await sendMultipart(chunks[chunks.length - 1], pngBlob);
        if (!finalRes.ok) {
          return jsonResponse({ error: `Discord rejected the message (HTTP ${finalRes.status}): ${finalRes.errText}` }, 502);
        }
        messagesSent += 1;
      } else {
        const r = await sendMultipart(chunks[0] || "", pngBlob);
        if (!r.ok) {
          return jsonResponse({ error: `Discord rejected the message (HTTP ${r.status}): ${r.errText}` }, 502);
        }
        messagesSent += 1;
      }
    } else {
      for (let i = 0; i < chunks.length; i++) {
        const r = await sendJson(chunks[i]);
        if (!r.ok) {
          return jsonResponse({ error: `Discord rejected the message (HTTP ${r.status}): ${r.errText}` }, 502);
        }
        messagesSent += 1;
        if (i < chunks.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
    }

    return jsonResponse({ ok: true, messagesSent }, 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return jsonResponse({ error: message || "Internal error" }, 500);
  }
});
