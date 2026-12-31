import { useRef, useState } from "react";
import { Database, Download, Eye, EyeOff, KeyRound, Plus, Save, Send, Settings, Shield, Trash2, Upload } from "lucide-react";
import { RANKS_DESC } from "../../lib/constants.js";
import {
  DISCORD_CHANNEL_CATEGORIES,
  isValidDiscordWebhookUrl,
  maskDiscordWebhookUrl,
  pushToDiscord,
} from "../../lib/discordPush.js";
import { fmtNum, uid } from "../../lib/formatters.js";
import { invokeWosSync, maskWosApiKey } from "../../lib/wosSync.js";
import { Modal, RankBadge } from "../common/UI.jsx";

export function ConfigModal({
  config,
  initialSection = "general",
  onClose,
  onSave,
  onExportExcel,
  onExportSummary,
  onExportRosterCsv,
  onExportBackup,
  onImportBackup,
  onSendDiscord,
  onOpenBotExtras,
}) {
  const [section, setSection] = useState(initialSection);
  const [name, setName] = useState(config.allianceName || "");
  const [leader, setLeader] = useState(config.leaderName || "");
  const [retention, setRetention] = useState(config.leaverRetentionDays ?? 90);
  const [rankLabels, setRankLabels] = useState({ ...(config.rankLabels || {}) });
  const [discordWebhooks, setDiscordWebhooks] = useState(
    Array.isArray(config.discordWebhooks) ? config.discordWebhooks : []
  );
  const [newHookName, setNewHookName] = useState("");
  const [newHookUrl, setNewHookUrl] = useState("");
  const [newHookCat, setNewHookCat] = useState("general");
  const [hookStatus, setHookStatus] = useState("");
  const [hookErr, setHookErr] = useState("");
  const [testingHookId, setTestingHookId] = useState("");
  const [wosKey, setWosKey] = useState(config.wosApiConfig?.apiKey || "");
  const [wosStateId, setWosStateId] = useState(config.wosApiConfig?.stateId || "713");
  const [wosTag, setWosTag] = useState(config.wosApiConfig?.allianceTag || "NFG");
  const [showWosKey, setShowWosKey] = useState(false);
  const [wosTestMsg, setWosTestMsg] = useState("");
  const [wosTestErr, setWosTestErr] = useState("");
  const [wosTesting, setWosTesting] = useState(false);
  const [importMsg, setImportMsg] = useState("");
  const [busyExport, setBusyExport] = useState("");
  const fileRef = useRef(null);

  const setRankLabel = (rank, val) => setRankLabels((r) => ({ ...r, [rank]: val }));
  const handleImportClick = () => fileRef.current?.click();

  const addWebhook = () => {
    setHookErr("");
    setHookStatus("");
    const cleanName = newHookName.trim().replace(/^#/, "");
    const cleanUrl = newHookUrl.trim();
    if (!cleanName) {
      setHookErr("Enter a channel name (e.g. foundry-lineups).");
      return;
    }
    if (!isValidDiscordWebhookUrl(cleanUrl)) {
      setHookErr("Paste a valid Discord Webhook URL (https://discord.com/api/webhooks/…).");
      return;
    }
    setDiscordWebhooks((prev) => [...prev, { id: uid(), name: cleanName, url: cleanUrl, defaultFor: newHookCat }]);
    setNewHookName("");
    setNewHookUrl("");
    setNewHookCat("general");
    setHookStatus(`Added #${cleanName}. Click "Save settings" below to persist.`);
  };

  const removeWebhook = (id) => {
    setDiscordWebhooks((prev) => prev.filter((w) => w.id !== id));
    setHookStatus("Channel removed. Click \"Save settings\" below to persist.");
  };

  const testWebhook = async (ch) => {
    setHookErr("");
    setHookStatus("");
    setTestingHookId(ch.id);
    try {
      await pushToDiscord({
        testUrl: ch.url,
        username: `${name || "NFG"} Alliance Command`,
        content: `✅ Alliance Command connected to **#${ch.name}**!`,
      });
      setHookStatus(`Test message sent to #${ch.name}!`);
    } catch (err) {
      setHookErr(`Test failed for #${ch.name}: ${err?.message || "unknown error"}`);
    } finally {
      setTestingHookId("");
    }
  };

  const testWosKey = async () => {
    setWosTestMsg("");
    setWosTestErr("");
    setWosTesting(true);
    try {
      const data = await invokeWosSync({ action: "usage", ...(wosKey.trim() ? { testKey: wosKey.trim() } : {}) });
      setWosTestMsg(
        `Connected! Quota: ${fmtNum(data.daily?.remaining ?? 0)} / ${fmtNum(data.daily?.limit ?? 5000)} daily left · ${data.minute?.remaining ?? "—"} / ${data.minute?.limit ?? 60} min.`
      );
    } catch (err) {
      setWosTestErr(err?.message || "Connection test failed.");
    } finally {
      setWosTesting(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (
      !window.confirm(
        "Importing replaces all current roster, growth, event, battle plan, and settings data in this app. Continue?"
      )
    ) {
      return;
    }
    try {
      await onImportBackup(file);
      setImportMsg("Import complete.");
    } catch (err) {
      setImportMsg(
        err?.message
          ? `Import failed: ${err.message}`
          : "Couldn't read that file — make sure it's a backup exported from this app."
      );
    }
  };

  const runExport = async (key, fn) => {
    setBusyExport(key);
    try {
      await fn();
    } finally {
      setBusyExport("");
    }
  };

  return (
    <Modal title="Alliance settings & data" onClose={onClose}>
      <div className="wsc-tabs" style={{ marginBottom: 18, width: "100%" }}>
        {[
          { id: "general", label: "General", Icon: Settings },
          { id: "ranks", label: "Ranks", Icon: Shield },
          { id: "discord", label: "Discord", Icon: Send },
          { id: "api", label: "Game API", Icon: KeyRound },
          { id: "data", label: "Exports", Icon: Database },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className={`wsc-tab ${section === id ? "active" : ""}`}
            style={{ flex: "1 1 auto", justifyContent: "center", padding: "6px 7px", fontSize: 12, gap: 4 }}
            onClick={() => setSection(id)}
          >
            <Icon size={12} /> {label}
          </button>
        ))}
      </div>

      {section === "general" && (
        <>
          <div className="wsc-field">
            <label className="wsc-label">Alliance name</label>
            <input
              className="wsc-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. NFG"
            />
          </div>
          <div className="wsc-field">
            <label className="wsc-label">Alliance leader name</label>
            <input
              className="wsc-input"
              value={leader}
              onChange={(e) => setLeader(e.target.value)}
              placeholder="e.g. Chief Frost"
            />
          </div>
          <div className="wsc-field">
            <label className="wsc-label">Leaver data retention (days)</label>
            <input
              className="wsc-input"
              type="number"
              min="1"
              value={retention}
              onChange={(e) => setRetention(Number(e.target.value))}
            />
            <div style={{ fontSize: 12, color: "var(--steel-dim)", marginTop: 5, lineHeight: 1.45 }}>
              Members marked &quot;left&quot; remain on the Leavers tab for this many days, then are purged automatically on next load.
            </div>
          </div>
        </>
      )}

      {section === "ranks" && (
        <div className="wsc-field">
          <label className="wsc-label">Custom rank labels (optional)</label>
          <div style={{ fontSize: 12, color: "var(--steel-dim)", marginBottom: 12, lineHeight: 1.45 }}>
            Give R1–R5 custom display titles (e.g. R5 → &quot;Alliance Leader&quot;). Leave blank to show the rank code only.
          </div>
          {RANKS_DESC.map((r) => (
            <div key={r} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <RankBadge rank={r} />
              <input
                className="wsc-input"
                style={{ flex: 1 }}
                value={rankLabels[r] || ""}
                onChange={(e) => setRankLabel(r, e.target.value)}
                placeholder={r}
              />
            </div>
          ))}
        </div>
      )}

      {section === "discord" && (
        <div>
          <div style={{ fontSize: 12, color: "var(--steel-dim)", marginBottom: 12, lineHeight: 1.45 }}>
            In Discord: <strong style={{ color: "var(--steel)" }}>Channel Settings → Integrations → Webhooks → New Webhook → Copy URL</strong>.
            Messages are relayed securely through your Supabase Edge Function so officers can push plans &amp; PNGs in one click.
          </div>

          {discordWebhooks.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 7, marginBottom: 14 }}>
              {discordWebhooks.map((ch) => (
                <div
                  key={ch.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    background: "var(--surface-sub)",
                    border: "1px solid var(--border-soft)",
                    borderRadius: 9,
                    padding: "8px 10px",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <strong style={{ fontSize: 13, color: "var(--white)" }}>#{ch.name}</strong>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontFamily: "var(--font-mono)",
                          color: "var(--frost)",
                          background: "var(--accent-soft)",
                          padding: "1px 6px",
                          borderRadius: 5,
                        }}
                      >
                        {DISCORD_CHANNEL_CATEGORIES.find((c) => c.id === ch.defaultFor)?.label || "General"}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--steel-dim)", fontFamily: "var(--font-mono)", marginTop: 2 }}>
                      {maskDiscordWebhookUrl(ch.url)}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="wsc-btn wsc-btn-sm"
                      disabled={testingHookId === ch.id}
                      onClick={() => testWebhook(ch)}
                    >
                      <Send size={11} /> {testingHookId === ch.id ? "Testing…" : "Test"}
                    </button>
                    <button
                      type="button"
                      className="wsc-btn wsc-btn-sm wsc-btn-danger"
                      onClick={() => removeWebhook(ch.id)}
                      aria-label={`Delete #${ch.name}`}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="wsc-class-block" style={{ marginBottom: 10 }}>
            <div className="wsc-class-title">Add Discord channel</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
              <input
                className="wsc-input"
                value={newHookName}
                onChange={(e) => setNewHookName(e.target.value)}
                placeholder="Channel name (e.g. foundry-lg1)"
              />
              <select className="wsc-select" value={newHookCat} onChange={(e) => setNewHookCat(e.target.value)}>
                {DISCORD_CHANNEL_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    Default for: {c.label}
                  </option>
                ))}
              </select>
            </div>
            <input
              className="wsc-input"
              style={{ marginBottom: 8, fontFamily: "var(--font-mono)", fontSize: 12 }}
              value={newHookUrl}
              onChange={(e) => setNewHookUrl(e.target.value)}
              placeholder="https://discord.com/api/webhooks/..."
            />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="wsc-btn wsc-btn-sm" onClick={addWebhook}>
                <Plus size={12} /> Add channel
              </button>
              {discordWebhooks.length > 0 && onSendDiscord && (
                <button
                  type="button"
                  className="wsc-btn wsc-btn-sm"
                  onClick={() => {
                    onClose();
                    onSendDiscord({ title: "Custom Announcement", category: "general", defaultText: "" });
                  }}
                >
                  <Send size={12} /> Send Custom Message
                </button>
              )}
            </div>
          </div>

          {hookErr && <div style={{ color: "var(--danger)", fontSize: 12, marginTop: 6 }}>{hookErr}</div>}
          {hookStatus && <div style={{ color: "var(--frost)", fontSize: 12, marginTop: 6 }}>{hookStatus}</div>}
        </div>
      )}

      {section === "api" && (
        <div>
          <div style={{ fontSize: 12, color: "var(--steel-dim)", marginBottom: 12, lineHeight: 1.45 }}>
            Connects Alliance Command to <strong style={{ color: "var(--steel)" }}>Whiteout Stats API</strong> through
            your private Supabase Edge Function (<code style={{ fontFamily: "var(--font-mono)" }}>wos-sync</code>).
            Your key is never exposed in browser code or GitHub.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div className="wsc-field">
              <label className="wsc-label">State ID</label>
              <input
                className="wsc-input"
                style={{ fontFamily: "var(--font-mono)" }}
                value={wosStateId}
                onChange={(e) => setWosStateId(e.target.value)}
                placeholder="713"
              />
            </div>
            <div className="wsc-field">
              <label className="wsc-label">Alliance Tag (case-sensitive)</label>
              <input
                className="wsc-input"
                style={{ fontFamily: "var(--font-mono)" }}
                value={wosTag}
                onChange={(e) => setWosTag(e.target.value)}
                placeholder="NFG"
              />
            </div>
          </div>
          {config.wosApiConfig?.useServerSecret && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "9px 11px",
                marginBottom: 12,
                borderRadius: 8,
                border: "1px solid color-mix(in srgb, var(--ok, #22c55e) 35%, transparent)",
                background: "color-mix(in srgb, var(--ok, #22c55e) 10%, transparent)",
                color: "var(--ok, #22c55e)",
                fontSize: 12,
                lineHeight: 1.4,
              }}
            >
              <Shield size={14} style={{ flexShrink: 0 }} />
              <span>
                Stored securely as hidden Supabase Secret (<code style={{ fontFamily: "var(--font-mono)" }}>WOS_API_KEY</code>)
                {config.wosApiConfig.keyHint ? ` (${config.wosApiConfig.keyHint})` : ""} — officers can sync without seeing the raw key.
              </span>
            </div>
          )}
          <div className="wsc-field">
            <label className="wsc-label">
              {config.wosApiConfig?.useServerSecret ? "Optional Override Key" : "Whiteout Stats API Key"}{" "}
              {wosKey ? `(${maskWosApiKey(wosKey)})` : ""}
            </label>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                className="wsc-input"
                style={{ flex: 1, fontFamily: "var(--font-mono)", fontSize: 12 }}
                type={showWosKey ? "text" : "password"}
                value={wosKey}
                onChange={(e) => setWosKey(e.target.value)}
                placeholder={
                  config.wosApiConfig?.useServerSecret
                    ? "Leave blank to keep using hidden WOS_API_KEY secret"
                    : "wos_..."
                }
              />
              <button
                type="button"
                className="wsc-btn wsc-btn-sm"
                onClick={() => setShowWosKey((v) => !v)}
                aria-label={showWosKey ? "Hide API key" : "Show API key"}
              >
                {showWosKey ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="wsc-btn wsc-btn-sm" disabled={wosTesting} onClick={testWosKey}>
              <KeyRound size={12} /> {wosTesting ? "Testing…" : "Test & Check Quota"}
            </button>
            {onOpenBotExtras && (
              <button
                type="button"
                className="wsc-btn wsc-btn-sm"
                onClick={() => {
                  onClose();
                  onOpenBotExtras();
                }}
              >
                Manage Bot Extra IDs ({Array.isArray(config.wosApiConfig?.externalRoster) ? config.wosApiConfig.externalRoster.length : 0})
              </button>
            )}
            <span style={{ fontSize: 11.5, color: "var(--steel-dim)" }}>
              Click &quot;Save settings&quot; below to persist changes.
            </span>
          </div>
          {wosTestErr && <div style={{ color: "var(--danger)", fontSize: 12, marginTop: 8 }}>{wosTestErr}</div>}
          {wosTestMsg && <div style={{ color: "var(--frost)", fontSize: 12, marginTop: 8 }}>{wosTestMsg}</div>}
        </div>
      )}

      {section === "data" && (
        <div>
          <div className="wsc-class-block" style={{ marginBottom: 12 }}>
            <div className="wsc-class-title">Structured Excel Exports (.xlsx)</div>
            <div style={{ fontSize: 12.5, color: "var(--steel)", marginBottom: 10, lineHeight: 1.45 }}>
              <b>Full Workbook:</b> 7 auto-formatted sheets — Roster (with aliases), Player Data (with reliability &amp; Labyrinth), Events, Participation, Canyon, Foundry &amp; Custom Plans.
              <br />
              <b>Executive Summary:</b> 1-page officer digest with Total Power, Rank Split, Top 10 Labyrinth, Attendance Watchlist, FC1–FC10 &amp; T12 breakdowns.
              <br />
              <b>Roster CSV:</b> Active IDs, Name, FC Level, State, Power &amp; Combat Power (ready for Discord bots or spreadsheets).
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                className="wsc-btn wsc-btn-sm wsc-btn-primary"
                disabled={!!busyExport}
                onClick={() => runExport("full", onExportExcel)}
              >
                <Download size={13} /> {busyExport === "full" ? "Building…" : "Full Workbook (.xlsx)"}
              </button>
              <button
                className="wsc-btn wsc-btn-sm"
                disabled={!!busyExport}
                onClick={() => runExport("summary", onExportSummary)}
              >
                <Download size={13} /> {busyExport === "summary" ? "Building…" : "Executive Summary (.xlsx)"}
              </button>
              {onExportRosterCsv && (
                <button
                  className="wsc-btn wsc-btn-sm"
                  disabled={!!busyExport}
                  onClick={() => runExport("csv", onExportRosterCsv)}
                >
                  <Download size={13} /> {busyExport === "csv" ? "Building…" : "Roster (.csv)"}
                </button>
              )}
            </div>
          </div>

          <div className="wsc-class-block">
            <div className="wsc-class-title">Lossless Recovery Backup (.json)</div>
            <div style={{ fontSize: 12.5, color: "var(--steel)", marginBottom: 10, lineHeight: 1.45 }}>
              Exports all 11 tables (including battle plans, Bear maps, combat stats &amp; settings) into a single restore-ready snapshot.
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="wsc-btn wsc-btn-sm" onClick={onExportBackup}>
                <Download size={13} /> Export backup (.json)
              </button>
              <button className="wsc-btn wsc-btn-sm" onClick={handleImportClick}>
                <Upload size={13} /> Restore backup (.json)
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                style={{ display: "none" }}
                onChange={handleFileChange}
              />
            </div>
            {importMsg && (
              <div style={{ color: "var(--frost)", marginTop: 8, fontSize: 12.5 }}>{importMsg}</div>
            )}
          </div>
        </div>
      )}

      {section !== "data" && (
        <div style={{ display: "flex", gap: 8, marginTop: 18, justifyContent: "flex-end" }}>
          <button className="wsc-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="wsc-btn wsc-btn-primary"
            onClick={() =>
              onSave({
                allianceName: name,
                leaderName: leader,
                inactivityDays: config.inactivityDays ?? 10,
                leaverRetentionDays: retention,
                rankLabels,
                discordWebhooks,
                wosApiConfig: (() => {
                  const base = {
                    ...(config.wosApiConfig || {}),
                    stateId: wosStateId.trim() || "713",
                    allianceTag: wosTag.trim() || "NFG",
                  };
                  const trimmed = wosKey.trim();
                  if (trimmed) {
                    base.apiKey = trimmed;
                    base.keyHint = maskWosApiKey(trimmed);
                  } else if (!base.useServerSecret) {
                    delete base.apiKey;
                  }
                  return base;
                })(),
              })
            }
          >
            <Save size={13} /> Save settings
          </button>
        </div>
      )}
    </Modal>
  );
}
