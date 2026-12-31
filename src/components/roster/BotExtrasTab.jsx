import { useMemo, useState } from "react";
import { Copy, Download, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { fmtDate } from "../../lib/formatters.js";
import { mergeExternalRoster, parseExternalPlayerInput } from "../../lib/wosGear.js";
import { decodeFurnaceLevel, invokeWosSync } from "../../lib/wosSync.js";
import { EmptyState } from "../common/UI.jsx";

export default function BotExtrasTab({ config, members = [], onSaveExternal, onExportExtrasCsv, notify }) {
  const apiCfg = config?.wosApiConfig || {};
  const defaultState = String(apiCfg.stateId || "713").trim() || "713";
  const allianceTag = String(apiCfg.allianceTag || "NFG").trim() || "NFG";
  const externalRoster = useMemo(
    () => (Array.isArray(apiCfg.externalRoster) ? apiCfg.externalRoster : []),
    [apiCfg.externalRoster]
  );
  const includeInNfg = apiCfg.includeExternalInRosterFeed !== false;
  const checkedAt = String(apiCfg.externalRosterCheckedAt || "").trim();

  const [rawInput, setRawInput] = useState("");
  const [stateOverride, setStateOverride] = useState(defaultState);
  const [query, setQuery] = useState("");
  const [filterMode, setFilterMode] = useState("all"); // "all" | "out_of_state"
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
        const al = p?.alliance && typeof p.alliance === "object" ? p.alliance : {};
        map[cid] = {
          name: String(p?.nick_name ?? p?.name ?? "").trim(),
          state: p?.kid ?? p?.state ?? null,
          allianceAbbr: String(al.abbr ?? p?.alliance_abbr ?? "").trim(),
          allianceName: String(al.name ?? p?.alliance_name ?? "").trim(),
          furnaceLevel: decodeFurnaceLevel(p?.furnace_level),
          power: Number.isFinite(Number(p?.power)) ? Math.round(Number(p.power)) : 0,
        };
      }
    }
    return map;
  };

  const handleToggleInclude = async (checked) => {
    setErrorMsg("");
    setStatusMsg("");
    try {
      await onSaveExternal({
        externalRoster,
        includeExternalInRosterFeed: checked,
        externalRosterCheckedAt: checkedAt,
      });
      setStatusMsg(
        checked
          ? `Extra players will be included in the [${allianceTag}] /roster feed & CSV export.`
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

    const candidates = parsed.filter((entry) => !activeGameIds.has(entry.gameId));
    const skippedInNfg = parsed.filter((entry) => activeGameIds.has(entry.gameId)).map((e) => e.gameId);

    if (candidates.length === 0) {
      setStatusMsg(
        skippedInNfg.length > 0
          ? `All entered IDs are already on the active [${allianceTag}] roster (${skippedInNfg.join(", ")}).`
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

    const nowIso = new Date().toISOString();
    const incoming = candidates.map((c) => {
      const live = lookedUp[c.gameId] || null;
      return {
        gameId: c.gameId,
        name: live?.name || c.name || "",
        state: live?.state !== null && live?.state !== undefined ? String(live.state) : c.state || defaultState,
        ...(live
          ? {
              allianceAbbr: live.allianceAbbr,
              allianceName: live.allianceName,
              furnaceLevel: live.furnaceLevel,
              power: live.power,
            }
          : {}),
      };
    });

    const merged = mergeExternalRoster(externalRoster, incoming, {
      activeGameIds,
      defaultState,
      nowIso,
    });

    try {
      await onSaveExternal({
        externalRoster: merged.list,
        includeExternalInRosterFeed: includeInNfg,
        externalRosterCheckedAt: withLookup && Object.keys(lookedUp).length > 0 ? nowIso : checkedAt,
      });
      setRawInput("");
      const parts = [];
      if (merged.added > 0) parts.push(`added ${merged.added}`);
      if (merged.updated > 0) parts.push(`updated ${merged.updated}`);
      if (skippedInNfg.length > 0) parts.push(`skipped ${skippedInNfg.length} already in [${allianceTag}]`);
      setStatusMsg(`Saved: ${parts.join(", ")}.`);
      notify?.(`Saved ${merged.added + merged.updated} extra bot player${merged.added + merged.updated !== 1 ? "s" : ""}.`, "ok");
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
        externalRosterCheckedAt: checkedAt,
      });
      setStatusMsg(`Removed ID ${gameId}.`);
    } catch (err) {
      setErrorMsg(err?.message || "Couldn't remove player.");
    }
  };

  const handleCheckStates = async () => {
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
      const incoming = Object.entries(lookedUp).map(([gameId, live]) => ({
        gameId,
        name: live.name,
        state: live.state !== null && live.state !== undefined ? String(live.state) : "",
        allianceAbbr: live.allianceAbbr,
        allianceName: live.allianceName,
        furnaceLevel: live.furnaceLevel,
        power: live.power,
      }));
      const merged = mergeExternalRoster(externalRoster, incoming, {
        defaultState,
        nowIso,
      });
      await onSaveExternal({
        externalRoster: merged.list,
        includeExternalInRosterFeed: includeInNfg,
        externalRosterCheckedAt: nowIso,
      });
      const outCount = merged.list.filter((e) => {
        const st = String(e.state || "").trim();
        return st && st !== defaultState;
      }).length;
      setStatusMsg(
        `Checked ${incoming.length} of ${ids.length} extra players${outCount > 0 ? ` · ${outCount} out of state` : " · all in State " + defaultState}.`
      );
      notify?.(`Checked ${incoming.length} extra player${incoming.length !== 1 ? "s" : ""}.`, "ok");
    } catch (err) {
      setErrorMsg(err?.message || "Failed to check states from Whiteout Stats.");
    } finally {
      setBusy("");
    }
  };

  const handleCopyIds = async () => {
    const ids = externalRoster
      .map((e) => String(e.gameId || "").trim())
      .filter((s) => /^\d{4,15}$/.test(s))
      .join("\n");
    if (!ids) return;
    const count = ids.split("\n").length;
    try {
      await navigator.clipboard.writeText(ids);
      notify?.(`Copied ${count} extra Game ID${count !== 1 ? "s" : ""}.`, "ok");
    } catch {
      window.prompt("Copy extra Game IDs:", ids);
    }
  };

  const outOfStateCount = useMemo(
    () =>
      externalRoster.filter((e) => {
        const st = String(e.state || "").trim();
        return st && st !== defaultState;
      }).length,
    [externalRoster, defaultState]
  );

  const visibleExtras = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...externalRoster]
      .filter((e) => {
        const st = String(e.state || "").trim();
        if (filterMode === "out_of_state" && (!st || st === defaultState)) return false;
        if (!q) return true;
        return [e.name, e.gameId, e.allianceAbbr, e.allianceName, st]
          .some((v) => String(v || "").toLowerCase().includes(q));
      })
      .sort((a, b) => {
        const aOut = Boolean(String(a.state || "").trim() && String(a.state).trim() !== defaultState);
        const bOut = Boolean(String(b.state || "").trim() && String(b.state).trim() !== defaultState);
        if (aOut !== bOut) return aOut ? -1 : 1;
        return String(a.name || a.gameId).localeCompare(String(b.name || b.gameId));
      });
  }, [externalRoster, query, filterMode, defaultState]);

  const activeFilterMode = outOfStateCount === 0 ? "all" : filterMode;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Top info + feed toggle */}
      <div className="wsc-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 12.5, color: "var(--steel)", lineHeight: 1.45 }}>
          Non-alliance Game IDs (alts, farms, or friends) sent to your Discord bot via{" "}
          <code style={{ fontFamily: "var(--font-mono)" }}>roster-feed</code>. Never included in Dashboard power,
          Battle Plans, Attendance, Bear Map, or Guest Mode.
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
            Include in <strong style={{ fontFamily: "var(--font-mono)" }}>[{allianceTag}] /roster</strong> feed &amp; CSV{" "}
            <span style={{ color: "var(--steel-dim)", fontSize: 11.5 }}>
              (always served separately at <code style={{ fontFamily: "var(--font-mono)" }}>/roster/EXT</code> and{" "}
              <code style={{ fontFamily: "var(--font-mono)" }}>/players/&#123;id&#125;</code>)
            </span>
          </span>
        </label>
      </div>

      {/* Add Game IDs card */}
      <div className="wsc-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ fontWeight: 700, fontSize: 13, color: "var(--white)" }}>Add Game IDs (single or bulk)</div>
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
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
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
        {errorMsg && (
          <div
            style={{
              fontSize: 12,
              color: "var(--danger)",
              padding: "7px 10px",
              borderRadius: 8,
              background: "rgba(236,104,91,0.1)",
              border: "1px solid rgba(236,104,91,0.35)",
            }}
          >
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div
            style={{
              fontSize: 12,
              color: "var(--frost)",
              padding: "7px 10px",
              borderRadius: 8,
              background: "var(--accent-soft)",
              border: "1px solid var(--border-strong)",
            }}
          >
            {statusMsg}
          </div>
        )}
      </div>

      {/* Action & filter bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", flex: 1, minWidth: 200 }}>
          {externalRoster.length > 5 && (
            <div className="wsc-search" style={{ minWidth: 190, maxWidth: 280 }}>
              <Search size={14} color="var(--steel-dim)" />
              <input
                placeholder="Search name, ID, tag, state…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="wsc-search-clear"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          )}
          {outOfStateCount > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`wsc-chip ${activeFilterMode === "all" ? "active" : ""}`}
                onClick={() => setFilterMode("all")}
              >
                All ({externalRoster.length})
              </button>
              <button
                type="button"
                className={`wsc-chip ${activeFilterMode === "out_of_state" ? "active" : ""}`}
                onClick={() => setFilterMode("out_of_state")}
              >
                Out of state ({outOfStateCount})
              </button>
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {checkedAt && (
            <span style={{ fontSize: 11.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
              Checked {fmtDate(checkedAt.slice(0, 10))}
            </span>
          )}
          <button
            type="button"
            className="wsc-btn wsc-btn-sm"
            disabled={Boolean(busy) || externalRoster.length === 0}
            onClick={handleCheckStates}
            title="Refresh live State and Alliance from Whiteout Stats API"
          >
            <RefreshCw size={12} className={busy === "refresh" ? "wsc-spin" : ""} />{" "}
            {busy === "refresh" ? "Checking…" : "Check States"}
          </button>
          <button
            type="button"
            className="wsc-btn wsc-btn-sm"
            disabled={externalRoster.length === 0}
            onClick={handleCopyIds}
          >
            <Copy size={12} /> Copy IDs ({externalRoster.length})
          </button>
          <button
            type="button"
            className="wsc-btn wsc-btn-sm"
            disabled={externalRoster.length === 0}
            onClick={onExportExtrasCsv}
          >
            <Download size={12} /> Export CSV
          </button>
        </div>
      </div>

      {/* Lean table: Name | Game ID | State | Alliance | Remove */}
      <div className="wsc-card" style={{ padding: 0, overflow: "hidden" }}>
        {externalRoster.length === 0 ? (
          <EmptyState
            title="No extra bot players yet"
            body="Paste Game IDs above for farms, alts, or friends outside the alliance that should still receive gift codes via your Discord bot."
          />
        ) : visibleExtras.length === 0 ? (
          <EmptyState title="No matches" body="Try a different search or filter." />
        ) : (
          <div className="wsc-scroll" style={{ overflowX: "auto" }}>
            <table className="wsc-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Game ID</th>
                  <th>State</th>
                  <th>Alliance</th>
                  <th style={{ width: 46 }}></th>
                </tr>
              </thead>
              <tbody>
                {visibleExtras.map((e) => {
                  const gid = String(e.gameId || "").trim();
                  const joinedNfg = activeGameIds.has(gid);
                  const st = String(e.state || defaultState).trim();
                  const isOutOfState = Boolean(st && st !== defaultState);
                  const abbr = String(e.allianceAbbr || "").trim();
                  const aName = String(e.allianceName || "").trim();
                  const hasCheckedAlliance = e.allianceAbbr !== undefined || e.allianceName !== undefined;
                  return (
                    <tr key={gid}>
                      <td style={{ fontWeight: 600, color: "var(--white)" }}>
                        {e.name || <span style={{ color: "var(--steel-dim)", fontWeight: 400 }}>Unnamed</span>}
                        {joinedNfg && (
                          <span
                            className="wsc-pill"
                            style={{
                              marginLeft: 7,
                              fontSize: 10,
                              background: "rgba(52, 195, 143, 0.14)",
                              color: "var(--success)",
                            }}
                          >
                            In [{allianceTag}]
                          </span>
                        )}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--steel-dim)" }}>
                        {gid}
                      </td>
                      <td>
                        {isOutOfState ? (
                          <span
                            className="wsc-pill"
                            style={{
                              fontSize: 10.5,
                              background: "rgba(229, 169, 59, 0.15)",
                              color: "var(--amber)",
                              width: "fit-content",
                            }}
                          >
                            State {st} · Out of state
                          </span>
                        ) : (
                          <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--steel)" }}>
                            State {st}
                          </span>
                        )}
                      </td>
                      <td>
                        {abbr ? (
                          <span
                            className="wsc-pill"
                            title={aName || abbr}
                            style={{
                              fontSize: 10.5,
                              background: "var(--accent-soft)",
                              color: "var(--frost)",
                              width: "fit-content",
                            }}
                          >
                            [{abbr}]
                          </span>
                        ) : aName ? (
                          <span style={{ fontSize: 12, color: "var(--steel-dim)" }}>{aName}</span>
                        ) : hasCheckedAlliance ? (
                          <span style={{ fontSize: 12, color: "var(--steel-dim)" }}>Unaligned</span>
                        ) : (
                          <span style={{ fontSize: 12, color: "var(--steel-dim)" }}>—</span>
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className="wsc-btn wsc-btn-icon"
                          aria-label={`Remove ${e.name || gid}`}
                          title="Remove from Bot Extras"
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
      </div>
    </div>
  );
}
