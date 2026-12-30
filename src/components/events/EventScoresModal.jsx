import { useEffect, useMemo, useState } from "react";
import { Copy, Send, Trophy } from "lucide-react";
import { fmtNum } from "../../lib/formatters.js";
import { invokeWosSync } from "../../lib/wosSync.js";
import { EmptyState, Modal } from "../common/UI.jsx";

function extractEventsList(data) {
  if (Array.isArray(data?.events)) return data.events;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

export default function EventScoresModal({ config, members = [], onSendDiscord, onClose, notify }) {
  const apiCfg = config?.wosApiConfig || {};
  const stateId = String(apiCfg.stateId || "713").trim() || "713";
  const allianceTag = String(apiCfg.allianceTag || "NFG").trim() || "NFG";
  const allianceAid = apiCfg.allianceInfo?.aid ? String(apiCfg.allianceInfo.aid).trim() : "";

  const [eventsList, setEventsList] = useState([]);
  const [selectedKey, setSelectedKey] = useState("");
  const [detail, setDetail] = useState(null);
  const [boardKey, setBoardKey] = useState("overall");
  const [scopeView, setScopeView] = useState("nfg"); // "nfg" | "state"
  const [windowMode, setWindowMode] = useState("60d"); // "60d" | "all"
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;
    setLoadingList(true);
    setErrorMsg("");
    invokeWosSync({ action: "event_scores_list", stateId })
      .then((res) => {
        if (!active) return;
        const list = extractEventsList(res).filter(
          (e) => e && e.slug && e.date_key && ["officer_project", "armament_competition", "brothers_in_arms", "king_of_icefield"].includes(String(e.slug).toLowerCase())
        );
        setEventsList(list);
        if (list.length > 0) {
          setSelectedKey(`${list[0].slug}::${list[0].date_key}`);
        }
      })
      .catch((err) => {
        if (active) setErrorMsg(err?.message || "Couldn't load event scoreboards.");
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [stateId]);

  useEffect(() => {
    if (!selectedKey) return;
    const [slug, dateKey] = selectedKey.split("::");
    if (!slug || !dateKey) return;
    let active = true;
    setLoadingDetail(true);
    setErrorMsg("");
    setDetail(null);
    invokeWosSync({
      action: "event_scores_detail",
      stateId,
      slug,
      dateKey,
    })
      .then((res) => {
        if (!active) return;
        setDetail(res);
        const boards = Array.isArray(res?.boards) ? res.boards.filter((b) => b?.type !== "states") : [];
        const overall = boards.find((b) => b.key === "overall");
        setBoardKey(overall ? "overall" : boards[0]?.key || "overall");
      })
      .catch((err) => {
        if (active) setErrorMsg(err?.message || "Leaderboard board not captured yet for this event.");
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedKey, stateId, allianceAid]);

  const filteredEvents = useMemo(() => {
    if (windowMode === "all") return eventsList;
    const cutoff = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const recent = eventsList.filter((e) => String(e.date_key || "").slice(0, 10) >= cutoff);
    return recent.length >= 3 ? recent : eventsList;
  }, [eventsList, windowMode]);

  const activeGameIds = useMemo(
    () =>
      new Set(
        members
          .filter((m) => m.status !== "left" && m.gameId)
          .map((m) => String(m.gameId).trim())
      ),
    [members]
  );

  const playerBoards = useMemo(
    () => (Array.isArray(detail?.boards) ? detail.boards.filter((b) => b && b.type !== "states") : []),
    [detail]
  );

  const activeBoard = useMemo(
    () => playerBoards.find((b) => b.key === boardKey) || playerBoards[0] || null,
    [playerBoards, boardKey]
  );

  const isNfgRow = (r) => {
    const abbr = String(r?.current?.alliance_abbr || r?.alliance_abbr || "").trim();
    const rowAid = String(r?.current?.aid || r?.aid || "").trim();
    const cid = String(r?.chief_id || "").trim();
    return (
      abbr.toLowerCase() === allianceTag.toLowerCase() ||
      Boolean(allianceAid && rowAid && rowAid === allianceAid) ||
      Boolean(cid && activeGameIds.has(cid))
    );
  };

  const allBoardRows = useMemo(
    () => (Array.isArray(activeBoard?.rows) ? activeBoard.rows : []),
    [activeBoard]
  );

  const nfgRows = useMemo(
    () => allBoardRows.filter(isNfgRow),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allBoardRows, allianceTag, allianceAid, activeGameIds]
  );

  const visibleRows = scopeView === "state" ? allBoardRows : nfgRows;

  const shoutoutText = useMemo(() => {
    if (!detail || nfgRows.length === 0) return "";
    const title = detail.title || detail.name || "Event Leaderboard";
    const boardLabel = activeBoard && activeBoard.key !== "overall" ? ` · ${activeBoard.name || activeBoard.key}` : "";
    const lines = [
      `🏆 **[${allianceTag}] ${title}${boardLabel}** (State ${stateId} Top 100)`,
      "",
      ...nfgRows.slice(0, 15).map((r) => {
        const name = r?.current?.nick_name || r?.nick_name || `ID ${r?.chief_id || "—"}`;
        return `• **#${r.rank}** ${name} — \`${fmtNum(r.score || 0)}\``;
      }),
    ];
    if (detail.snapshot && !detail.snapshot.is_final_result && detail.snapshot.minutes_before_end != null) {
      lines.push("", `_${detail.snapshot.minutes_before_end} min before end (Whiteout Stats snapshot)_`);
    }
    return lines.join("\n");
  }, [detail, activeBoard, nfgRows, allianceTag, stateId]);

  const copyShoutout = async () => {
    if (!shoutoutText) return;
    try {
      await navigator.clipboard.writeText(shoutoutText);
      notify?.("Copied Discord shoutout!", "ok");
    } catch {
      window.prompt("Copy this Discord shoutout:", shoutoutText);
    }
  };

  return (
    <Modal title="Event Scores — Top 100 Leaderboard" onClose={onClose} wide>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Trophy size={15} color="var(--amber)" />
          <select
            className="wsc-select"
            style={{ flex: 1, minWidth: 220 }}
            disabled={loadingList || filteredEvents.length === 0}
            value={selectedKey}
            onChange={(e) => setSelectedKey(e.target.value)}
          >
            {filteredEvents.length === 0 ? (
              <option value="">{loadingList ? "Loading State events…" : "No events found"}</option>
            ) : (
              filteredEvents.map((e) => (
                <option key={`${e.slug}::${e.date_key}`} value={`${e.slug}::${e.date_key}`}>
                  {e.title || `${e.name || e.slug} (${e.date_key})`}
                </option>
              ))
            )}
          </select>
          {eventsList.length > 0 && (
            <div className="wsc-tabs">
              {[
                ["60d", "60d"],
                ["all", "All"],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`wsc-tab ${windowMode === k ? "active" : ""}`}
                  style={{ padding: "4px 9px", fontSize: 11 }}
                  onClick={() => setWindowMode(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
        </div>

        {playerBoards.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            {playerBoards.length > 1 ? (
              <div className="wsc-tabs" style={{ flexWrap: "wrap" }}>
                {playerBoards.map((b) => (
                  <button
                    key={b.key}
                    type="button"
                    className={`wsc-tab ${boardKey === b.key ? "active" : ""}`}
                    style={{ padding: "4px 10px", fontSize: 11.5 }}
                    onClick={() => setBoardKey(b.key)}
                  >
                    {b.key === "overall" ? "Overall" : b.name || b.key.replace("_", " ")}
                  </button>
                ))}
              </div>
            ) : <span />}
            <div className="wsc-tabs">
              {[
                ["nfg", `[${allianceTag}] Only (${nfgRows.length})`],
                ["state", `State ${stateId} Top 100 (${allBoardRows.length})`],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`wsc-tab ${scopeView === k ? "active" : ""}`}
                  style={{ padding: "4px 10px", fontSize: 11.5 }}
                  onClick={() => setScopeView(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        )}

        {errorMsg && (
          <div style={{ fontSize: 12.5, color: "var(--danger)", padding: "8px 10px", borderRadius: 8, background: "rgba(236,104,91,0.1)", border: "1px solid rgba(236,104,91,0.35)" }}>
            {errorMsg}
          </div>
        )}

        {detail?.snapshot && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 11.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
            <span>
              {detail.snapshot.is_final_result
                ? "Final snapshot"
                : `Captured ${detail.snapshot.minutes_before_end ?? "?"}m before end`}
            </span>
            {activeBoard?.rank_cutoff_score ? (
              <span>· Top-100 cutoff: {fmtNum(activeBoard.rank_cutoff_score)}</span>
            ) : null}
            <span>· {nfgRows.length} [{allianceTag}] member{nfgRows.length !== 1 ? "s" : ""} placed</span>
          </div>
        )}

        {loadingList || loadingDetail ? (
          <div style={{ fontSize: 12.5, color: "var(--steel-dim)", padding: "18px 4px" }}>
            Loading leaderboard from Whiteout Stats…
          </div>
        ) : !detail ? (
          !errorMsg && (
            <EmptyState
              title="No event board selected"
              body="Pick an event above to view NFG's Top-100 state placements."
            />
          )
        ) : visibleRows.length === 0 ? (
          <EmptyState
            title={
              scopeView === "state"
                ? "No ranked players on this board"
                : `No [${allianceTag}] members on this Top-100 board`
            }
            body={
              scopeView === "state"
                ? "This event leaderboard has no rows yet."
                : `Missing members scored below the Top-100 cutoff (not zero). Switch to State ${stateId} Top 100 to view the full board.`
            }
          />
        ) : (
          <div className="wsc-scroll" style={{ maxHeight: 340, overflow: "auto", border: "1px solid var(--border-soft)", borderRadius: 10 }}>
            <table className="wsc-table">
              <thead style={{ position: "sticky", top: 0, background: "var(--panel-solid)", zIndex: 2 }}>
                <tr>
                  <th style={{ width: 64 }}>State #</th>
                  <th>Chief</th>
                  <th style={{ textAlign: "right" }}>Score</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((r, i) => {
                  const name = r?.current?.nick_name || r?.nick_name || `ID ${r?.chief_id || "—"}`;
                  const abbr = String(r?.current?.alliance_abbr || r?.alliance_abbr || "").trim();
                  const isMine = isNfgRow(r);
                  return (
                    <tr
                      key={`${r.chief_id || name}-${i}`}
                      style={scopeView === "state" && isMine ? { background: "var(--accent-soft)" } : undefined}
                    >
                      <td style={{ fontFamily: "var(--font-mono)", fontWeight: 700, color: r.rank <= 3 ? "var(--amber)" : "var(--frost)" }}>
                        #{r.rank}
                      </td>
                      <td style={{ fontWeight: 600, color: "var(--white)" }}>
                        {name}
                        {scopeView === "state" && abbr && (
                          <span
                            className="wsc-pill"
                            style={{
                              marginLeft: 7,
                              fontSize: 10,
                              fontFamily: "var(--font-mono)",
                              background: isMine ? "var(--accent-soft)" : "var(--panel-2)",
                              color: isMine ? "var(--frost)" : "var(--steel-dim)",
                              border: isMine ? "1px solid var(--border-strong)" : "1px solid var(--border-soft)",
                            }}
                          >
                            [{abbr}]
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: "right", fontFamily: "var(--font-mono)", color: "var(--steel)" }}>
                        {fmtNum(r.score || 0)}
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
            <button type="button" className="wsc-btn wsc-btn-sm" disabled={!shoutoutText} onClick={copyShoutout}>
              <Copy size={12} /> Copy Discord Shoutout
            </button>
            {onSendDiscord && (
              <button
                type="button"
                className="wsc-btn wsc-btn-sm wsc-btn-primary"
                disabled={!shoutoutText}
                onClick={() => {
                  onClose();
                  onSendDiscord({
                    title: `${detail?.name || "Event"} Leaderboard`,
                    category: "general",
                    defaultText: shoutoutText,
                  });
                }}
              >
                <Send size={12} /> Send to Discord
              </button>
            )}
          </div>
          <button type="button" className="wsc-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
