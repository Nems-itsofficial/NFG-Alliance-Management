import { useEffect, useMemo, useState } from "react";
import { Image as ImageIcon, MessageSquare, Send, Settings } from "lucide-react";
import { pickDefaultWebhookId, pushToDiscord, splitDiscordMessage } from "../../lib/discordPush.js";
import { Modal } from "./UI.jsx";

export function DiscordPushModal({
  payload,
  webhooks = [],
  allianceName = "NFG",
  onOpenSettings,
  onClose,
  notify,
}) {
  const list = Array.isArray(webhooks) ? webhooks : [];
  const hasImage = Boolean(payload?.hasImage && payload?.buildPngBlob);
  const initialMode = hasImage ? payload?.defaultMode || "both" : "text";

  const [webhookId, setWebhookId] = useState("");
  const [mode, setMode] = useState(initialMode);
  const [selectedTheme, setSelectedTheme] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!payload) return;
    setWebhookId(pickDefaultWebhookId(list, payload.category));
    setMode(payload.hasImage && payload.buildPngBlob ? payload.defaultMode || "both" : "text");
    setSelectedTheme(payload.defaultTheme || payload.themeOptions?.[0]?.id || "");
    setMessage(payload.defaultText || "");
    setSending(false);
  }, [payload]); // eslint-disable-line react-hooks/exhaustive-deps

  const chunks = useMemo(() => splitDiscordMessage(message), [message]);
  const selectedChannel = list.find((w) => w.id === webhookId);

  if (!payload) return null;

  const canSend =
    Boolean(webhookId) &&
    !sending &&
    (mode === "image" || mode === "both" ? true : message.trim().length > 0);

  const handleSend = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      let pngBlob = null;
      let fileName = "";
      if (hasImage && (mode === "image" || mode === "both")) {
        const rendered = await payload.buildPngBlob(selectedTheme || undefined);
        pngBlob = rendered.blob;
        fileName = rendered.filename;
      }
      const content = mode === "image" ? message.trim() : message;
      const result = await pushToDiscord({
        webhookId,
        content,
        username: `${allianceName || "NFG"} Alliance Command`,
        pngBlob,
        fileName,
      });
      const countNote = result?.messagesSent > 1 ? ` (${result.messagesSent} parts)` : "";
      notify?.(`Sent to #${selectedChannel?.name || "Discord"}${countNote}!`, "ok");
      onClose();
    } catch (err) {
      notify?.(`Couldn't send to Discord: ${err?.message || "unknown error"}`, "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal title={payload.title ? `Send to Discord — ${payload.title}` : "Send to Discord"} onClose={onClose}>
      {list.length === 0 ? (
        <div style={{ padding: "8px 0" }}>
          <div
            style={{
              background: "var(--surface-sub)",
              border: "1px solid var(--border-soft)",
              borderRadius: 10,
              padding: "14px 16px",
              fontSize: 13,
              color: "var(--steel)",
              lineHeight: 1.5,
              marginBottom: 14,
            }}
          >
            No Discord channels are connected yet. Add a Discord Webhook URL once in{" "}
            <strong style={{ color: "var(--white)" }}>Settings → Discord</strong> and you can push Foundry, Canyon,
            Custom plans, Bear Maps, and officer announcements in one click.
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="wsc-btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="wsc-btn wsc-btn-primary"
              onClick={() => {
                onClose();
                onOpenSettings?.();
              }}
            >
              <Settings size={13} /> Open Discord Settings
            </button>
          </div>
        </div>
      ) : (
        <div>
          <div className="wsc-field">
            <label className="wsc-label">Target Discord channel</label>
            <select className="wsc-select" value={webhookId} onChange={(e) => setWebhookId(e.target.value)}>
              {list.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  #{ch.name}
                  {ch.defaultFor && ch.defaultFor !== "general" ? ` (${ch.defaultFor})` : ""}
                </option>
              ))}
            </select>
          </div>

          {hasImage && (
            <div className="wsc-field">
              <label className="wsc-label">What to send</label>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  { id: "both", label: "Graphic + Message", icon: Send },
                  { id: "image", label: "Graphic Only", icon: ImageIcon },
                  { id: "text", label: "Text Only", icon: MessageSquare },
                ].map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`wsc-chip ${mode === opt.id ? "active" : ""}`}
                      style={{ padding: "6px 11px", fontSize: 12 }}
                      onClick={() => {
                        setMode(opt.id);
                        if (opt.id === "image" && message === payload.defaultText) {
                          setMessage(payload.defaultCaption || "");
                        } else if (opt.id !== "image" && !message.trim() && payload.defaultText) {
                          setMessage(payload.defaultText);
                        }
                      }}
                    >
                      <Icon size={12} /> {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {hasImage && Array.isArray(payload.themeOptions) && payload.themeOptions.length > 0 && mode !== "text" && (
            <div className="wsc-field">
              <label className="wsc-label">Graphic theme</label>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {payload.themeOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`wsc-chip ${selectedTheme === opt.id ? "active" : ""}`}
                    style={{ padding: "5px 11px", fontSize: 12 }}
                    onClick={() => {
                      setSelectedTheme(opt.id);
                      payload.onThemeChange?.(opt.id);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="wsc-field">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
              <label className="wsc-label" style={{ margin: 0 }}>
                {mode === "image" ? "Optional caption" : "Message"}
              </label>
              <span style={{ fontSize: 11, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
                {message.length} chars{chunks.length > 1 ? ` · auto-splits into ${chunks.length} msgs` : ""}
              </span>
            </div>
            <textarea
              className="wsc-textarea"
              rows={mode === "image" ? 3 : 8}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                mode === "image"
                  ? "Optional caption (e.g. @everyone Bear Map updated!)"
                  : "Write your message or edit the formatted lineup before sending…"
              }
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 14 }}>
            <button
              type="button"
              className="wsc-btn wsc-btn-sm"
              onClick={() => {
                onClose();
                onOpenSettings?.();
              }}
            >
              <Settings size={12} /> Manage channels
            </button>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="wsc-btn" onClick={onClose} disabled={sending}>
                Cancel
              </button>
              <button type="button" className="wsc-btn wsc-btn-primary" disabled={!canSend} onClick={handleSend}>
                <Send size={13} /> {sending ? "Sending…" : "Send to Discord"}
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
