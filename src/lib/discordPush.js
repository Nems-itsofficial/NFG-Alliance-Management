import { supabase } from "../supabaseClient.js";

export const DISCORD_WEBHOOK_RE =
  /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/webhooks\/\d{17,22}\/[A-Za-z0-9_-]{30,}$/;

export const DISCORD_CHANNEL_CATEGORIES = [
  { id: "general", label: "General / Any" },
  { id: "foundry", label: "Foundry" },
  { id: "canyon", label: "Canyon" },
  { id: "bear", label: "Bear Map" },
  { id: "custom", label: "Custom" },
];

export function isValidDiscordWebhookUrl(url) {
  return typeof url === "string" && DISCORD_WEBHOOK_RE.test(url.trim());
}

export function maskDiscordWebhookUrl(url) {
  const s = String(url || "").trim();
  if (!s) return "";
  const match = s.match(/\/webhooks\/(\d+)\/([A-Za-z0-9_-]+)$/);
  if (!match) return "Invalid webhook URL";
  const id = match[1];
  const token = match[2];
  return `…/webhooks/…${id.slice(-4)}/…${token.slice(-4)}`;
}

export function splitDiscordMessage(text, maxLen = 1950) {
  const clean = String(text || "").trim();
  if (!clean) return [];
  const lines = clean.split("\n");
  const chunks = [];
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

export function pickDefaultWebhookId(webhooks, category) {
  const list = Array.isArray(webhooks) ? webhooks : [];
  if (list.length === 0) return "";
  if (category) {
    const exact = list.find((w) => w.defaultFor === category);
    if (exact?.id) return exact.id;
  }
  const gen = list.find((w) => !w.defaultFor || w.defaultFor === "general");
  if (gen?.id) return gen.id;
  return list[0]?.id || "";
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === "string" ? reader.result : "";
      const idx = res.indexOf(",");
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error("Could not encode PNG attachment"));
    reader.readAsDataURL(blob);
  });
}

export async function pushToDiscord({ webhookId, testUrl, content = "", username = "", pngBlob = null, fileName = "" }) {
  const body = {
    ...(webhookId ? { webhookId } : {}),
    ...(testUrl ? { testUrl: testUrl.trim() } : {}),
    content: String(content || ""),
    ...(username ? { username: String(username).trim() } : {}),
    ...(fileName ? { fileName } : {}),
  };

  if (pngBlob) {
    body.imageBase64 = await blobToBase64(pngBlob);
  }

  const { data, error } = await supabase.functions.invoke("discord-push", { body });
  if (error) {
    // Try extracting JSON error body from FunctionsHttpError context when available
    let detail = error.message || "Failed to reach Discord push function";
    try {
      const ctx = error.context;
      if (ctx && typeof ctx.json === "function") {
        const parsed = await ctx.json();
        if (parsed?.error) detail = parsed.error;
      }
    } catch {
      // keep fallback detail
    }
    throw new Error(detail);
  }
  if (data?.error) {
    throw new Error(data.error);
  }
  return data;
}
