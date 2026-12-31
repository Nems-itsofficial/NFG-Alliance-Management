import { useMemo, useState } from "react";
import { Copy, Plus, RefreshCw, Search, Trash2, UserPlus } from "lucide-react";
import { fmtPower } from "../../lib/formatters.js";
import { parseExternalPlayerInput } from "../../lib/wosGear.js";
import { decodeFurnaceLevel, invokeWosSync } from "../../lib/wosSync.js";
import { EmptyState, Modal } from "../common/UI.jsx";

export default function BotExtrasModal({ config, members = [], onSaveExternal, onClose, notify }) {
  const apiCfg = config?.wosApiConfig || {};
  const defaultState = String(apiCfg.stateId || "713").trim() || "713";
  const allianceTag = String(apiCfg.allianceTag || "NFG").trim() || "NFG";
  const externalRoster = Array.isArray(apiCfg.externalRoster) ? apiCfg.externalRoster : [];
  const includeInNfg = apiCfg.includeExternalInRosterFeed !== false;

  const [rawInput, setRawInput] = useState("");
  const [stateOverride, setStateOverride] = useState(defaultState);
  const [busy, setBusy] = useState(""); // "" | "lookup" | "add" | "refresh"
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const activeGameIds = useMemo(
    () =>
      new Set(
        members
          .filter((m) => m.status !== "left" && m.gameId)
          .map((m) => String(m.gameId).trim())
      ),
    [members]
  );

  const fetchProfilesMap = async (ids) => {
    const map = {};
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      const res = await invokeWosSync({ action: "players_batch", chiefIds: chunk });
      const list = Array.isArray(res?.players) ? res.players : [];
      for (const item of list) {
        const p = item?.player && typeof item.player === "object" ? item.player : item;
        const cid = String(p?.chief_id ?? p?.fid ?? item?.chief_id ?? "").trim();
        if (!cid) continue;
        map[cid] = {
          name: String(p?.nick_name ?? p?.name ?? "").trim(),
          state: p?.kid ?? p?.state ?? null,
          furnaceLevel: decodeFurnaceLevel(p?.furnace_level),
          power: Number.isFinite(Number(p?.power)) ? Math.round(Number(p.power)) : 0,
        };
      }
    }
    return map;
  };

  const handleToggleInclude = async (checked) => {
    setErrorMsg("");
    try {
      await onSaveExternal({
        externalRoster,
        includeExternalInRosterFeed: checked,
      });
      setStatusMsg(
        checked
          ? `Extra players will be included in the ${allianceTag} /roster feed and CSV export.`
          : `Extra players are now served only at /roster/EXT and /players/{id}.`
      );
    } catch (err) {
      setErrorMsg(err?.message || "Couldn't save feed setting.");
    }
  };

  const handleAdd = async (withLookup) => {
    setErrorMsg("");
    setStatusMsg("");
    const parsed = parseExternalPlayerInput(rawInput, stateOverride || defaultState);
    if (parsed.length === 0) {
      setErrorMsg("Enter at least one valid numeric Game ID (4–15 digits).");
      return;
    }

    const existingMap = new Map(externalRoster.map((e) => [String(e.gameId).trim(), e]));
    const nowIso = new Date().toISOString();
    const skippedInNfg = [];
    const candidates = [];

    for (const entry of parsed) {
      if (activeGameIds.has(entry.gameId)) {
        skippedInNfg.push(entry.gameId);
        continue;
      }
      candidates.push(entry);
    }

    if (candidates.length === 0) {
      setStatusMsg(
        skippedInNfg.length > 0
          ? `All entered IDs are already on the active ${allianceTag} roster (${skippedInNfg.join(", ")}).`
          : "No new IDs to add."
      );
      return;
    }

    setBusy(withLookup ? "lookup" : "add");
    let lookedUp = {};
    if (withLookup) {
      try {
        lookedUp = await fetchProfilesMap(candidates.map((c) => c.gameId));
      } catch (err) {
        setErrorMsg(`Live lookup skipped (${err?.message || "API unavailable"}) — added manually.`);
      }
    }

    let added = 0;
    let updated = 0;
    for (const c of candidates) {
      const live = lookedUp[c.gameId] || null;
      const prev = existingMap.get(c.gameId);
      const next = {
        gameId: c.gameId,
        name: live?.name || c.name || prev?.name || "",
        state: String(live?.state ?? c.state ?? prev?.state ?? defaultState).trim(),
        furnaceLevel: live?.furnaceLevel || prev?.furnaceLevel || "",
        power: live?.power || prev?.power || 0,
        note: prev?.note || "",
        addedAt: prev?.addedAt || nowIso,
        updatedAt: live ? nowIso : prev?.updatedAt || nowIso,
      };
      if (prev) updated += 1;
      else added += 1;
      existingMap.set(c.gameId, next);
    }

    try {
      await onSaveExternal({
        externalRoster: [...existingMap.values()],
        includeExternalInRosterFeed: includeInNfg,
      });
      setRawInput("");
      const parts = [];
      if (added > 0) parts.push(`added ${added}`);
      if (updated > 0) parts.push(`updated ${updated}`);
      if (skippedInNfg.length > 0) parts.push(`skipped ${skippedInNfg.length} already in ${allianceTag}`);
      setStatusMsg(`Saved: ${parts.join(", ")}.`);
      notify?.(`Saved ${added + updated} extra bot player${added + updated !== 1 ? "s" : ""}.`, "ok");
    } catch (err) {
      setErrorMsg(err?.message || "Couldn't save extra players.");
    } finally {
      setBusy("");
    }
  };

  const handleRemove = async (gameId) => {
    setErrorMsg("");
    setStatusMsg("");
    const next = externalRoster.filter((e) => String(e.gameId).trim() !== String(gameId).trim());
    try {
      await onSaveExternal({
        externalRoster: next,
        includeExternalInRosterFeed: includeInNfg,
      });
      setStatusMsg(`Removed ID ${gameId}.`);
    } catch (err) {
      setErrorMsg(err?.message || "Couldn't remove player.");
    }
  };

  const handleRefreshAll = async () => {
    const ids = externalRoster
      .map((e) => String(e.gameId || "").trim())
      .filter((s) => /^\d{4,15}$/.test(s));
    if (ids.length === 0) return;
    setBusy("refresh");
    setErrorMsg("");
    setStatusMsg("");
    try {
      const lookedUp = await fetchProfilesMap(ids);
      const nowIso = new Date().toISOString();
      let hitCount = 0;
      const next = externalRoster.map((e) => {
        const gid = String(e.gameId || "").trim();
        const live = lookedUp[gid];
        if (!live) return e;
        hitCount += 1;
        return {
          ...e,
          name: live.name || e.name || "",
          state: String(live.state ?? e.state ?? defaultState).trim(),
          furnaceLevel: live.furnaceLevel || e.furnaceLevel || "",
          power: live.power || e.power || 0,
          updatedAt: nowIso,
        };
      });
      await onSaveExternal({
        externalRoster: next,
        includeExternalInRosterFeed: includeInNfg,
      });
      setStatusMsg(`Refreshed ${hitCount} of ${ids.length} extra players from Whiteout Stats.`);
      notify?.(`Refreshed ${hitCount} extra players.`, "ok");
    } catch (err) {
      setErrorMsg(err?.message || "Failed to refresh extra players.");
    } finally {
      setBusy("");
    }
  };

  const handleCopyIds = async () => {
    const ids = externalRoster.map((e) => String(e.gameId || "").trim()).filter(Boolean).join("\n");
    if (!ids) return;
    try {
      await navigator.clipboard.writeText(ids);
      notify?.(`Copied ${externalRoster.length} extra Game IDs.`, "ok");
    } catch {
      window.prompt("Copy extra Game IDs:", ids);
    }
  };

  const sortedExtras = useMemo(
    () =>
      [...externalRoster].sort(
        (a, b) => (Number(b.power || 0) - Number(a.power || 0)) || String(a.name || a.gameId).localeCompare(String(b.name || b.gameId))
      ),
    [externalRoster]
  );

  return (
    <Modal title="Bot Extra Players (Non-Alliance)" onClose={onClose} wide>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div
          style={{
            background: "var(--surface-sub)",
            border: "1px solid var(--border-soft)",
            borderRadius: 10,
            padding: "10px 13px",
            fontSize: 12.5,
            color: "var(--steel)",
            lineHeight: 1.45,
          }}
        >
          Alts, farms, or friends outside <strong style={{ color: "var(--white)" }}>[{allianceTag}]</strong> that are still sent to your Discord bot via <code style={{ fontFamily: "var(--font-mono)" }}>roster-feed</code>.
          They <strong style={{ color: "var(--white)" }}>never</strong> affect Dashboard power, Battle Plans, Attendance, Bear Map, or Guest Mode.
        </div>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 12.5,
            cursor: "pointer",
            color: "var(--white)",
          }}
        >
          <input
            type="checkbox"
            checked={includeInNfg}
            onChange={(e) => handleToggleInclude(e.target.checked)}
          />
          <span>
            Include in <strong style={{ fontFamily: "var(--font-mono)" }}>[{allianceTag}] /roster</strong> feed &amp; CSV export{" "}
            <span style={{ color: "var(--steel-dim)", fontSize: 11.5 }}>
              (always also available separately at <code style={{ fontFamily: "var(--font-mono)" }}>/roster/EXT</code> and <code style={{ fontFamily: "var(--font-mono)" }}>/players/&#123;id&#125;</code>)
            </span>
          </span>
        </label>

        <div className="wsc-class-block" style={{ margin: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 8, flexWrap: "wrap" }}>
            <div className="wsc-class-title" style={{ margin: 0 }}>Add Game IDs (single or bulk)</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
              <span style={{ color: "var(--steel-dim)" }}>Default State:</span>
              <input
                className="wsc-input"
                style={{ width: 72, padding: "4px 8px", fontFamily: "var(--font-mono)", fontSize: 12 }}
                value={stateOverride}
                onChange={(e) => setStateOverride(e.target.value)}
                placeholder={defaultState}
              />
            </div>
          </div>
          <textarea
            className="wsc-input"
            rows={3}
            style={{ width: "100%", fontFamily: "var(--font-mono)", fontSize: 12, resize: "vertical" }}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder={"One per line or comma-separated:\n12345678\n87654321, MyFarm"}
          />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            <button
              type="button"
              className="wsc-btn wsc-btn-sm wsc-btn-primary"
              disabled={Boolean(busy) || !rawInput.trim()}
              onClick={() => handleAdd(true)}
            >
              <Search size={12} /> {busy === "lookup" ? "Looking up…" : "Add & Lookup"}
            </button>
            <button
              type="button"
              className="wsc-btn wsc-btn-sm"
              disabled={Boolean(busy) || !rawInput.trim()}
              onClick={() => handleAdd(false)}
            >
              <Plus size={12} /> {busy === "add" ? "Saving…" : "Add without lookup"}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div style={{ fontSize: 12, color: "var(--danger)", padding: "7px 10px", borderRadius: 8, background: "rgba(236,104,91,0.1)", border: "1px solid rgba(236,104,91,0.35)" }}>
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div style={{ fontSize: 12, color: "var(--frost)", padding: "7px 10px", borderRadius: 8, background: "var(--accent-soft)", border: "1px solid var(--border-strong)" }}>
            {statusMsg}
          </div>
        )}

        {sortedExtras.length === 0 ? (
          <EmptyState
            title="No extra bot players yet"
            body="Paste Game IDs above for farms, alts, or friends outside the alliance that should still receive gift codes via your Discord bot."
          />
        ) : (
          <div className="wsc-scroll" style={{ maxHeight: 280, overflow: "auto", border: "1px solid var(--border-soft)", borderRadius: 10 }}>
            <table className="wsc-table">
              <thead style={{ position: "sticky", top: 0, background: "var(--panel-solid)", zIndex: 2 }}>
                <tr>
                  <th>Game ID</th>
                  <th>Name</th>
                  <th>State</th>
                  <th>FC</th>
                  <th>Power</th>
                  <th style={{ width: 42 }}></th>
                </tr>
              </thead>
              <tbody>
                {sortedExtras.map((e) => {
                  const gid = String(e.gameId || "").trim();
                  const joinedNfg = activeGameIds.has(gid);
                  return (
                    <tr key={gid}>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{gid}</td>
                      <td style={{ fontWeight: 600, color: "var(--white)" }}>
                        {e.name || <span style={{ color: "var(--steel-dim)", fontWeight: 400 }}>Unnamed</span>}
                        {joinedNfg && (
                          <span
                            className="wsc-pill"
                            style={{ marginLeft: 7, fontSize: 10, background: "rgba(52, 195, 143, 0.14)", color: "var(--success)" }}
                          >
                            In {allianceTag}
                          </span>
                        )}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--steel)" }}>
                        {e.state || defaultState}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--frost)" }}>
                        {e.furnaceLevel || "—"}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--steel)" }}>
                        {e.power ? fmtPower(e.power) : "—"}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className="wsc-btn wsc-btn-icon"
                          aria-label={`Remove ${e.name || gid}`}
                          title="Remove from extra list"
                          onClick={() => handleRemove(gid)}
                        >
                          <Trash2 size={13} color="var(--danger)" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", paddingTop: 6, borderTop: "1px solid var(--border-soft)" }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="wsc-btn wsc-btn-sm"
              disabled={Boolean(busy) || sortedExtras.length === 0}
              onClick={handleRefreshAll}
            >
              <RefreshCw size={12} /> {busy === "refresh" ? "Refreshing…" : "Refresh from Game"}
            </button>
            <button
              type="button"
              className="wsc-btn wsc-btn-sm"
              disabled={sortedExtras.length === 0}
              onClick={handleCopyIds}
            >
              <Copy size={12} /> Copy IDs ({sortedExtras.length})
            </button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 11.5, color: "var(--steel-dim)", display: "inline-flex", alignItems: "center", gap: 4 }}>
              <UserPlus size={12} /> {sortedExtras.length} extra
            </span>
            <button type="button" className="wsc-btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
