import { useRef, useState } from "react";
import { Database, Download, Save, Settings, Shield, Upload } from "lucide-react";
import { RANKS_DESC } from "../../lib/constants.js";
import { Modal, RankBadge } from "../common/UI.jsx";

export function ConfigModal({
  config,
  onClose,
  onSave,
  onExportExcel,
  onExportSummary,
  onExportBackup,
  onImportBackup,
}) {
  const [section, setSection] = useState("general");
  const [name, setName] = useState(config.allianceName || "");
  const [leader, setLeader] = useState(config.leaderName || "");
  const [retention, setRetention] = useState(config.leaverRetentionDays ?? 90);
  const [rankLabels, setRankLabels] = useState({ ...(config.rankLabels || {}) });
  const [importMsg, setImportMsg] = useState("");
  const [busyExport, setBusyExport] = useState("");
  const fileRef = useRef(null);

  const setRankLabel = (rank, val) => setRankLabels((r) => ({ ...r, [rank]: val }));
  const handleImportClick = () => fileRef.current?.click();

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
        <button
          type="button"
          className={`wsc-tab ${section === "general" ? "active" : ""}`}
          style={{ flex: 1, justifyContent: "center" }}
          onClick={() => setSection("general")}
        >
          <Settings size={13} /> General
        </button>
        <button
          type="button"
          className={`wsc-tab ${section === "ranks" ? "active" : ""}`}
          style={{ flex: 1, justifyContent: "center" }}
          onClick={() => setSection("ranks")}
        >
          <Shield size={13} /> Ranks
        </button>
        <button
          type="button"
          className={`wsc-tab ${section === "data" ? "active" : ""}`}
          style={{ flex: 1, justifyContent: "center" }}
          onClick={() => setSection("data")}
        >
          <Database size={13} /> Exports
        </button>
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

      {section === "data" && (
        <div>
          <div className="wsc-class-block" style={{ marginBottom: 12 }}>
            <div className="wsc-class-title">Structured Excel Exports (.xlsx)</div>
            <div style={{ fontSize: 12.5, color: "var(--steel)", marginBottom: 10, lineHeight: 1.45 }}>
              <b>Full Workbook:</b> 7 auto-formatted sheets — Roster (with aliases), Player Data (with reliability &amp; Labyrinth), Events, Participation, Canyon, Foundry &amp; Custom Plans.
              <br />
              <b>Executive Summary:</b> 1-page officer digest with Total Power, Rank Split, Top 10 Labyrinth, Attendance Watchlist, FC1–FC10 &amp; T12 breakdowns.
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
            </div>
          </div>

          <div className="wsc-class-block">
            <div className="wsc-class-title">Lossless Recovery Backup (.json)</div>
            <div style={{ fontSize: 12.5, color: "var(--steel)", marginBottom: 10, lineHeight: 1.45 }}>
              Exports all 8 tables (including battle plans &amp; rank labels) into a single restore-ready snapshot.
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
