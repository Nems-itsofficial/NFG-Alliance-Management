import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, KeyRound, RefreshCw, RotateCcw, Save, Settings, Shield, Zap } from "lucide-react";
import { fmtDateTime, fmtNum, fmtPower, todayStr } from "../../lib/formatters.js";
import {
  decodeWosTroops,
  formatAgeLabel,
  invokeWosSync,
  matchWosAllianceMembers,
  normalizeWosMember,
} from "../../lib/wosSync.js";
import { fetchAllCombatStats, upsertCombatStatsBatch } from "../../lib/supabaseApi.js";
import { Modal } from "../common/UI.jsx";

export function WosSyncModal({
  config,
  members,
  growth,
  onApply,
  onUndo,
  onStatsSynced,
  onExportBackup,
  onOpenSettings,
  onClose,
  notify,
}) {
  const apiCfg = config?.wosApiConfig || {};
  const hasKey = Boolean(
    apiCfg.useServerSecret ||
    (apiCfg.apiKey && String(apiCfg.apiKey).trim().startsWith("wos_"))
  );
  const stateId = String(apiCfg.stateId || "713").trim();
  const allianceTag = String(apiCfg.allianceTag || "NFG").trim();
  const externalIdSet = useMemo(
    () =>
      new Set(
        (Array.isArray(apiCfg.externalRoster) ? apiCfg.externalRoster : [])
          .map((e) => String(e?.gameId || "").trim())
          .filter(Boolean)
      ),
    [apiCfg.externalRoster]
  );

  const [usage, setUsage] = useState(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [busyMode, setBusyMode] = useState(""); // "" | "full" | "stats" | "apply" | "undo"
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [cooldownSec, setCooldownSec] = useState(0);

  const [syncMeta, setSyncMeta] = useState(null);
  const [rows, setRows] = useState(null);
  const [missingActive, setMissingActive] = useState([]);
  const [partialGuard, setPartialGuard] = useState(false);
  const [selectedMissingIds, setSelectedMissingIds] = useState(() => new Set());
  const [renameNames, setRenameNames] = useState(true);
  const [reviewTab, setReviewTab] = useState("all"); // "all" | "new" | "missing" | "changes"
  const [lastResult, setLastResult] = useState(null); // { summary, snapshot }

  const toggleMissingId = (id) => {
    setSelectedMissingIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllMissing = (checked) => {
    if (!checked || partialGuard) {
      setSelectedMissingIds(new Set());
    } else {
      setSelectedMissingIds(new Set(missingActive.map((m) => m.id)));
    }
  };

  const refreshUsage = async () => {
    if (!hasKey) return;
    setUsageLoading(true);
    try {
      const data = await invokeWosSync({ action: "usage" });
      setUsage(data);
    } catch {
      // keep silent here; sync buttons show explicit error banner
    } finally {
      setUsageLoading(false);
    }
  };

  useEffect(() => {
    refreshUsage();
  }, [hasKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = setInterval(() => setCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [cooldownSec]);

  const updateRow = (idx, patch) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const applyRateLimit = (rl) => {
    if (!rl) return;
    if (rl.limitDay !== null) {
      setUsage((prev) => ({
        ...(prev || {}),
        daily: {
          limit: rl.limitDay,
          remaining: rl.remainingDay ?? prev?.daily?.remaining ?? 0,
          used: rl.limitDay - (rl.remainingDay ?? 0),
        },
        minute: {
          limit: rl.limitMinute ?? 60,
          remaining: rl.remainingMinute ?? 0,
          used: (rl.limitMinute ?? 60) - (rl.remainingMinute ?? 0),
        },
      }));
    }
    if (rl.resetMinute && rl.remainingMinute === 0) {
      const wait = Math.max(5, Math.min(75, Math.ceil(rl.resetMinute - Date.now() / 1000) + 2));
      setCooldownSec(wait);
    }
  };

  const handleFetchFull = async () => {
    setErrorMsg("");
    setStatusMsg("");
    setLastResult(null);
    setBusyMode("full");
    try {
      const res = await invokeWosSync({ action: "alliance_full", stateId, allianceTag });
      applyRateLimit(res._rateLimit);
      const rawMembers = Array.isArray(res.members) ? res.members : [];
      if (rawMembers.length === 0) {
        setErrorMsg(`Whiteout Stats returned 0 members for State ${stateId} [${allianceTag}]. Nothing was changed.`);
        setPartialGuard(true);
        return;
      }
      const normalized = rawMembers.map(normalizeWosMember).filter(Boolean);
      const matched = matchWosAllianceMembers(normalized, members, growth);
      const taggedRows = matched.rows.map((r) => {
        if (r.matchKind === "new" || r.matchKind === "returning") {
          const cid = String(r.api.chiefId || "").trim();
          const alreadyInExtras = Boolean(cid && externalIdSet.has(cid));
          return {
            ...r,
            destination: alreadyInExtras ? "skip" : "roster",
            checked: !alreadyInExtras,
            alreadyInExtras,
          };
        }
        return { ...r, destination: "roster", alreadyInExtras: false };
      });
      setRows(taggedRows);
      setMissingActive(matched.missingActive);
      setPartialGuard(matched.partialGuardTriggered);
      setSelectedMissingIds(new Set());
      setReviewTab("all");
      setSyncMeta({
        allianceName: res.alliance?.name || allianceTag,
        allianceInfo: res.alliance
          ? {
              aid: res.alliance.aid ?? null,
              name: res.alliance.name || "",
              abbr: res.alliance.abbr || allianceTag,
              kid: res.alliance.kid ?? stateId,
              power: res.alliance.power ?? null,
              count: res.alliance.count ?? rawMembers.length,
              leaderName: res.alliance.leader_name || "",
              powerRank: res.alliance.power_rank ?? null,
            }
          : null,
        memberCount: rawMembers.length,
        fresh: Boolean(res.fresh),
        cachedAt: res.cached_at || null,
        refresh: res.refresh || "",
        membersFresh: res.members_fresh ?? null,
        membersPending: res.members_pending ?? 0,
      });
    } catch (err) {
      setErrorMsg(err?.message || "Sync failed — nothing was written to your database.");
    } finally {
      setBusyMode("");
    }
  };

  const handleFetchStats = async () => {
    setErrorMsg("");
    setStatusMsg("");
    setBusyMode("stats");
    try {
      const res = await invokeWosSync({ action: "alliance_stats", stateId, allianceTag });
      applyRateLimit(res._rateLimit);
      const list = Array.isArray(res.members) ? res.members : [];
      if (list.length === 0) {
        setErrorMsg(`Whiteout Stats returned 0 power breakdown entries for State ${stateId} [${allianceTag}].`);
        return;
      }
      const activeMembers = (members || []).filter((m) => m.status !== "left");
      const existingCombat = await fetchAllCombatStats().catch(() => []);
      const prevByMember = Object.fromEntries(existingCombat.map((c) => [c.memberId, c]));

      const matchedNorm = list.map((item) => ({
        chiefId: item?.chief_id ? String(item.chief_id) : "",
        name: String(item?.nick_name || item?.name || "").trim(),
        stats: item?.stats && typeof item.stats === "object" ? item.stats : {},
      }));
      const matchRes = matchWosAllianceMembers(matchedNorm, activeMembers, []);
      const upserts = [];
      for (const r of matchRes.rows) {
        if (!r.choice || r.choice === "__new" || r.matchKind === "check") continue;
        const prev = prevByMember[r.choice] || {};
        upserts.push({
          memberId: r.choice,
          chiefId: r.api.chiefId || prev.chiefId || "",
          mapX: prev.mapX ?? null,
          mapY: prev.mapY ?? null,
          kills: prev.kills ?? null,
          vip: prev.vip ?? null,
          shieldEndtime: prev.shieldEndtime ?? null,
          burnEndtime: prev.burnEndtime ?? null,
          powerStats: Object.keys(r.api.stats || {}).length > 0 ? r.api.stats : prev.powerStats || {},
          heroes: prev.heroes || [],
          chiefGear: prev.chiefGear || {},
        });
      }
      await upsertCombatStatsBatch(upserts);
      onStatsSynced?.();
      setStatusMsg(
        `Saved combat power breakdowns (Hero Gear, Chief Gear, Charms, Research, Pet, Expert) for ${upserts.length} members!`
      );
      notify?.(`Updated combat power stats for ${upserts.length} members.`, "ok");
    } catch (err) {
      setErrorMsg(err?.message || "Failed to fetch combat power breakdown.");
    } finally {
      setBusyMode("");
    }
  };

  const newRowsWithIdx = useMemo(
    () =>
      (rows || [])
        .map((r, idx) => ({ r, idx }))
        .filter(({ r }) => r.matchKind === "new" || r.matchKind === "returning"),
    [rows]
  );

  const changeRowsWithIdx = useMemo(
    () =>
      (rows || [])
        .map((r, idx) => ({ r, idx }))
        .filter(({ r }) => {
          const m = r.prevMember;
          return (
            r.matchKind === "check" ||
            Boolean(m && r.api.name && r.api.name !== m.name) ||
            Boolean(m && r.api.rank && r.api.rank !== m.rank)
          );
        }),
    [rows]
  );

  const setRowDestination = (idx, dest) => {
    if (dest === "roster") updateRow(idx, { destination: "roster", checked: true });
    else if (dest === "extras") updateRow(idx, { destination: "extras", checked: true });
    else updateRow(idx, { destination: "skip", checked: false });
  };

  const setAllNewDestination = (dest) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.matchKind !== "new" && r.matchKind !== "returning") return r;
        if (dest === "extras" && !r.api.chiefId) return { ...r, destination: "skip", checked: false };
        if (dest === "roster") return { ...r, destination: "roster", checked: true };
        if (dest === "extras") return { ...r, destination: "extras", checked: true };
        return { ...r, destination: "skip", checked: false };
      })
    );
  };

  const visibleRowsWithIdx = useMemo(() => {
    if (!rows) return [];
    if (reviewTab === "new") return newRowsWithIdx;
    if (reviewTab === "changes") return changeRowsWithIdx;
    return rows.map((r, idx) => ({ r, idx }));
  }, [rows, reviewTab, newRowsWithIdx, changeRowsWithIdx]);

  const planSummary = useMemo(() => {
    if (!rows) return null;
    const selected = rows.filter((r) => r.checked && r.choice);
    const seen = new Set();
    let updates = 0;
    let newCount = 0;
    let extrasCount = 0;
    let renames = 0;
    let rankChanges = 0;
    let conflicts = 0;

    for (const r of selected) {
      if (r.destination === "extras") {
        if (r.api.chiefId) extrasCount += 1;
        continue;
      }
      if (r.choice === "__new") {
        newCount += 1;
        continue;
      }
      if (seen.has(r.choice)) {
        conflicts += 1;
        continue;
      }
      seen.add(r.choice);
      updates += 1;
      const m = r.prevMember;
      if (m) {
        if (renameNames && !r.keepName && r.api.name && r.api.name !== m.name) renames += 1;
        if (r.api.rank && r.api.rank !== m.rank) rankChanges += 1;
      }
    }
    const selectedMissingCount = partialGuard
      ? 0
      : missingActive.filter((m) => selectedMissingIds.has(m.id)).length;
    return {
      total: updates + newCount,
      updates,
      newCount,
      extrasCount,
      renames,
      rankChanges,
      conflicts,
      markLeft: selectedMissingCount,
    };
  }, [rows, renameNames, selectedMissingIds, partialGuard, missingActive]);

  const handleApply = async () => {
    if (!rows || !planSummary || (planSummary.total === 0 && planSummary.extrasCount === 0 && planSummary.markLeft === 0)) return;
    setErrorMsg("");
    setBusyMode("apply");
    try {
      const today = todayStr();
      const selected = rows.filter((r) => r.checked && (r.choice || r.destination === "extras"));
      const seen = new Set();
      const memberUpdates = [];
      const growthUpdates = [];
      const combatUpdates = [];
      const newMembers = [];
      const newExtras = [];

      for (const r of selected) {
        const api = r.api;
        if (r.destination === "extras") {
          const cid = String(api.chiefId || "").trim();
          if (cid) {
            newExtras.push({
              gameId: cid,
              name: api.name || "",
              state: stateId,
              allianceAbbr: allianceTag,
              allianceName: syncMeta?.allianceName || "",
              furnaceLevel: api.furnaceLevel || "",
              power: Number.isFinite(Number(api.power)) ? Math.round(Number(api.power)) : 0,
            });
          }
          continue;
        }
        if (r.choice === "__new") {
          const classes = decodeWosTroops(api.troops, {});
          newMembers.push({
            member: {
              name: api.name || `Chief ${api.chiefId}`,
              gameId: api.chiefId || "",
              rank: api.rank || "R1",
              status: "active",
              customRole: "",
              joinDate: today,
              leftDate: "",
              notes: "",
              aliases: [],
            },
            growth: {
              power: api.power ?? "",
              previousPower: "",
              furnaceLevel: api.furnaceLevel || "",
              classes,
              labyrinthScore: api.labyrinthScore ?? "",
              labyrinthPos: api.labyrinthPos ?? "",
              updatedDate: today,
            },
            combat: {
              chiefId: api.chiefId || "",
              mapX: api.mapX,
              mapY: api.mapY,
              kills: api.kills,
              vip: api.vip,
              shieldEndtime: api.shieldEndtime,
              burnEndtime: api.burnEndtime,
              powerStats: {},
              heroes: api.heroes || [],
              chiefGear: api.chiefGear || {},
            },
          });
          continue;
        }

        if (seen.has(r.choice)) continue;
        seen.add(r.choice);
        const m = r.prevMember;
        const g = r.prevGrowth;

        if (m) {
          const patch = {};
          if (api.chiefId && api.chiefId !== (m.gameId || "")) patch.game_id = api.chiefId;
          if (api.rank && api.rank !== m.rank) patch.rank = api.rank;
          if (m.status === "left") {
            patch.status = "active";
            patch.left_date = null;
          }
          if (renameNames && !r.keepName && api.name && api.name !== m.name) {
            const nextAliases = Array.from(new Set([...(m.aliases || []), m.name]));
            patch.name = api.name;
            patch.aliases = nextAliases;
          }
          if (Object.keys(patch).length > 0) {
            memberUpdates.push({ id: m.id, ...patch });
          }
        }

        const mergedClasses = decodeWosTroops(api.troops, g?.classes || {});
        const nextPower = api.power ?? g?.power ?? "";
        const prevPower =
          g?.power !== "" && g?.power != null && api.power != null && Number(g.power) !== Number(api.power)
            ? g.power
            : g?.previousPower ?? "";
        growthUpdates.push({
          memberId: r.choice,
          power: nextPower,
          previousPower: prevPower,
          furnaceLevel: api.furnaceLevel || g?.furnaceLevel || "",
          classes: mergedClasses,
          labyrinthScore: api.labyrinthScore ?? g?.labyrinthScore ?? "",
          labyrinthPos: api.labyrinthPos ?? g?.labyrinthPos ?? "",
          updatedDate: today,
        });

        combatUpdates.push({
          memberId: r.choice,
          chiefId: api.chiefId || m?.gameId || "",
          mapX: api.mapX,
          mapY: api.mapY,
          kills: api.kills,
          vip: api.vip,
          shieldEndtime: api.shieldEndtime,
          burnEndtime: api.burnEndtime,
          heroes: api.heroes || [],
          chiefGear: api.chiefGear || {},
        });
      }

      if (!partialGuard && selectedMissingIds.size > 0) {
        for (const miss of missingActive) {
          if (selectedMissingIds.has(miss.id)) {
            memberUpdates.push({ id: miss.id, status: "left", left_date: today });
          }
        }
      }

      const { snapshot } = await onApply({
        newMembers,
        newExtras,
        memberUpdates,
        growthUpdates,
        combatUpdates,
        allianceInfo: syncMeta?.allianceInfo || null,
      });
      setLastResult({
        summary: `Updated ${planSummary.updates} member${planSummary.updates !== 1 ? "s" : ""}${
          planSummary.newCount ? `, added ${planSummary.newCount} new` : ""
        }${planSummary.extrasCount ? `, sent ${planSummary.extrasCount} to Bot Extras` : ""}${
          planSummary.markLeft ? `, marked ${planSummary.markLeft} as left` : ""
        }.`,
        snapshot,
      });
      setRows(null);
      notify?.("Alliance synced from live game data!", "ok");
    } catch (err) {
      setErrorMsg(err?.message || "Failed applying updates — check your connection and try again.");
    } finally {
      setBusyMode("");
    }
  };

  const handleUndo = async () => {
    if (!lastResult?.snapshot) return;
    setBusyMode("undo");
    setErrorMsg("");
    try {
      await onUndo(lastResult.snapshot);
      setLastResult(null);
      setStatusMsg("Last game sync undone cleanly.");
      notify?.("Undid last game sync.", "ok");
    } catch (err) {
      setErrorMsg(err?.message || "Undo failed.");
    } finally {
      setBusyMode("");
    }
  };

  return (
    <Modal title="Sync Alliance from Game (Whiteout Stats)" onClose={onClose} wide>
      {!hasKey ? (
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
            No <strong style={{ color: "var(--white)" }}>Whiteout Stats API key</strong> is saved yet. Add your key in{" "}
            <strong style={{ color: "var(--white)" }}>Settings → Game API</strong> to enable 1-click roster, troop,
            gear, and live hive syncing.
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
              <Settings size={13} /> Open Game API Settings
            </button>
          </div>
        </div>
      ) : !rows ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {/* Target & Quota bar */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
              background: "var(--surface-sub)",
              border: "1px solid var(--border-soft)",
              borderRadius: 10,
              padding: "10px 14px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, flexWrap: "wrap" }}>
              <KeyRound size={14} style={{ color: "var(--frost)" }} />
              <span>
                Target: <strong style={{ fontFamily: "var(--font-mono)" }}>State {stateId} · [{allianceTag}]</strong>
              </span>
              <span style={{ color: "var(--steel-dim)" }}>·</span>
              <span style={{ fontSize: 12, color: apiCfg.lastSyncedAt ? "var(--steel)" : "var(--steel-dim)" }}>
                Last synced:{" "}
                <strong style={{ fontFamily: "var(--font-mono)", color: apiCfg.lastSyncedAt ? "var(--frost)" : "var(--steel-dim)" }}>
                  {apiCfg.lastSyncedAt ? fmtDateTime(apiCfg.lastSyncedAt) : "Not synced yet"}
                </strong>
              </span>
            </div>
            <div style={{ fontSize: 12, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
              {usageLoading
                ? "Checking quota…"
                : usage?.daily
                  ? `${fmtNum(usage.daily.remaining)} / ${fmtNum(usage.daily.limit)} daily left · ${usage.minute?.remaining ?? "—"}/${usage.minute?.limit ?? 60} min`
                  : "Quota ready"}
            </div>
          </div>

          {lastResult && (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 8,
                background: "rgba(85, 201, 142, 0.12)",
                border: "1px solid rgba(85, 201, 142, 0.4)",
                borderRadius: 10,
                padding: "10px 14px",
                fontSize: 13,
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7, color: "var(--success)" }}>
                  <CheckCircle2 size={15} /> {lastResult.summary}
                </span>
                {busyMode !== "stats" && (
                  <span style={{ fontSize: 11.5, color: "var(--steel-dim)" }}>
                    Tip: wait ~60s for the burst window, then run Step 2 below to refresh Hero/Chief Gear &amp; Charm power.
                  </span>
                )}
              </div>
              <button
                type="button"
                className="wsc-btn wsc-btn-sm"
                disabled={busyMode === "undo"}
                onClick={handleUndo}
              >
                <RotateCcw size={12} /> {busyMode === "undo" ? "Undoing…" : "Undo last sync"}
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              style={{
                background: "rgba(236, 104, 91, 0.12)",
                border: "1px solid rgba(236, 104, 91, 0.45)",
                borderRadius: 10,
                padding: "10px 14px",
                fontSize: 12.5,
                color: "var(--danger)",
                display: "flex",
                gap: 8,
                alignItems: "flex-start",
              }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div
              style={{
                background: "var(--accent-soft)",
                border: "1px solid var(--frost-border)",
                borderRadius: 10,
                padding: "10px 14px",
                fontSize: 12.5,
                color: "var(--frost)",
              }}
            >
              {statusMsg}
            </div>
          )}

          {/* Two cleanly paced 1-click actions */}
          <div className="wsc-class-block" style={{ margin: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <div className="wsc-class-title" style={{ marginBottom: 4 }}>
                  1. Sync Roster, Troops, Gear &amp; Hive (~100 req)
                </div>
                <div style={{ fontSize: 12, color: "var(--steel-dim)", lineHeight: 1.45 }}>
                  Updates roster, ranks, power, furnace, Labyrinth, troops (keeps T12 skills), heroes, gear &amp; live coords with a review diff before saving.
                </div>
              </div>
              <button
                type="button"
                className="wsc-btn wsc-btn-primary"
                disabled={Boolean(busyMode) || cooldownSec > 0}
                onClick={handleFetchFull}
              >
                <RefreshCw size={13} className={busyMode === "full" ? "wsc-spin" : ""} />{" "}
                {busyMode === "full" ? "Fetching…" : cooldownSec > 0 ? `Wait ${cooldownSec}s` : "Fetch & Review"}
              </button>
            </div>
          </div>

          <div className="wsc-class-block" style={{ margin: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <div className="wsc-class-title" style={{ marginBottom: 4, display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Zap size={12} style={{ color: "var(--amber)" }} />
                  2. Sync Combat Power Breakdown (~100 req)
                </div>
                <div style={{ fontSize: 12, color: "var(--steel-dim)", lineHeight: 1.45 }}>
                  Updates Hero Gear, Chief Gear, Charms, Research, Pet &amp; Expert power totals in each Member Drawer.
                  {apiCfg.lastStatsSyncedAt && (
                    <span style={{ display: "inline-block", marginLeft: 6, color: "var(--frost)", fontFamily: "var(--font-mono)", fontSize: 11 }}>
                      Last updated: {fmtDateTime(apiCfg.lastStatsSyncedAt)}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="wsc-btn"
                disabled={Boolean(busyMode) || cooldownSec > 0}
                onClick={handleFetchStats}
              >
                <Shield size={13} />{" "}
                {busyMode === "stats" ? "Updating…" : cooldownSec > 0 ? `Wait ${cooldownSec}s` : "Update Gear/Charm Power"}
              </button>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 4 }}>
            <button
              type="button"
              className="wsc-btn wsc-btn-sm"
              onClick={() => {
                onClose();
                onOpenSettings?.();
              }}
            >
              <Settings size={12} /> Game API Settings
            </button>
            <button type="button" className="wsc-btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {partialGuard && (
            <div
              style={{
                background: "rgba(236, 104, 91, 0.14)",
                border: "1px solid rgba(236, 104, 91, 0.5)",
                borderRadius: 9,
                padding: "10px 12px",
                fontSize: 12.5,
                color: "var(--danger)",
                display: "flex",
                gap: 8,
                alignItems: "center",
              }}
            >
              <AlertTriangle size={15} />
              <span>
                Failsafe active: API returned fewer than 50% of your active roster. Marking missing members as left is blocked to prevent data loss.
              </span>
            </div>
          )}

          {syncMeta && (!syncMeta.fresh || syncMeta.membersPending > 0) && (
            <div
              style={{
                background: "rgba(242, 201, 76, 0.11)",
                border: "1px solid rgba(242, 201, 76, 0.4)",
                borderRadius: 9,
                padding: "8px 12px",
                fontSize: 12,
                color: "var(--amber)",
              }}
            >
              Snapshot cached {formatAgeLabel(syncMeta.cachedAt)}
              {syncMeta.membersPending > 0 ? ` · ${syncMeta.membersPending} profiles still refreshing in background` : ""}.
              You can apply this now or re-sync later for fresher troop/gear updates.
            </div>
          )}

          {errorMsg && (
            <div style={{ color: "var(--danger)", fontSize: 12.5 }}>{errorMsg}</div>
          )}

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div className="wsc-tabs">
              {[
                ["all", `All (${rows.length})`],
                ["new", `New Players (${newRowsWithIdx.length})`],
                ["missing", `Left / Missing (${missingActive.length})`],
                ...(changeRowsWithIdx.length > 0 ? [["changes", `Changes (${changeRowsWithIdx.length})`]] : []),
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`wsc-tab ${reviewTab === key ? "active" : ""}`}
                  onClick={() => setReviewTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 12 }}>
              <input type="checkbox" checked={renameNames} onChange={(e) => setRenameNames(e.target.checked)} />
              Apply name changes (saves alias)
            </label>
          </div>

          {reviewTab === "all" && (newRowsWithIdx.length > 0 || missingActive.length > 0) && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
                padding: "8px 12px",
                borderRadius: 9,
                background: "var(--surface-sub)",
                border: "1px solid var(--border-soft)",
                fontSize: 12,
              }}
            >
              {newRowsWithIdx.length > 0 && (
                <button
                  type="button"
                  className="wsc-btn wsc-btn-sm"
                  style={{ color: "var(--frost)", borderColor: "var(--border-strong)" }}
                  onClick={() => setReviewTab("new")}
                >
                  Review {newRowsWithIdx.length} new player{newRowsWithIdx.length !== 1 ? "s" : ""} →
                </button>
              )}
              {missingActive.length > 0 && (
                <button
                  type="button"
                  className="wsc-btn wsc-btn-sm"
                  style={{ color: "var(--amber)", borderColor: "rgba(242, 201, 76, 0.45)" }}
                  onClick={() => setReviewTab("missing")}
                >
                  Review {missingActive.length} missing / left →
                </button>
              )}
            </div>
          )}

          {reviewTab === "new" ? (
            <div
              style={{
                background: "var(--surface-sub)",
                border: "1px solid var(--border-strong)",
                borderRadius: 10,
                padding: "10px 12px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--frost)" }}>
                  New / Returning in live game roster ({newRowsWithIdx.length}) — choose Roster, Bot Extras, or Skip:
                </div>
                {newRowsWithIdx.length > 0 && (
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="wsc-btn wsc-btn-sm"
                      onClick={() => setAllNewDestination("roster")}
                    >
                      All &rarr; Roster
                    </button>
                    <button
                      type="button"
                      className="wsc-btn wsc-btn-sm"
                      onClick={() => setAllNewDestination("extras")}
                    >
                      All &rarr; Extras
                    </button>
                    <button
                      type="button"
                      className="wsc-btn wsc-btn-sm"
                      onClick={() => setAllNewDestination("skip")}
                    >
                      Skip all
                    </button>
                  </div>
                )}
              </div>
              {newRowsWithIdx.length === 0 ? (
                <div style={{ fontSize: 12.5, color: "var(--steel-dim)", padding: "12px 4px" }}>
                  No new or returning players detected in this sync.
                </div>
              ) : (
                <div className="wsc-scroll" style={{ maxHeight: 310, overflowY: "auto", display: "flex", flexDirection: "column", gap: 5 }}>
                  {newRowsWithIdx.map(({ r, idx }) => {
                    const troopsSummary = (r.api.troops || [])
                      .map((t) => `T${t.tier}${t.fire_crystal_level ? `FC${t.fire_crystal_level}` : ""}`)
                      .join("/");
                    const dest = r.destination || (r.checked ? "roster" : "skip");
                    const canSendExtras = Boolean(r.api.chiefId);
                    return (
                      <div
                        key={`${r.api.chiefId || r.api.name}-${idx}`}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "7px 9px",
                          borderRadius: 7,
                          background:
                            dest === "roster"
                              ? "rgba(52, 195, 143, 0.08)"
                              : dest === "extras"
                                ? "var(--accent-soft)"
                                : "transparent",
                          border: "1px solid var(--border-soft)",
                          fontSize: 12.5,
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          style={{
                            fontFamily: "var(--font-mono)",
                            fontSize: 11,
                            fontWeight: 700,
                            color: "var(--frost)",
                            minWidth: 24,
                          }}
                        >
                          {r.api.rank || "—"}
                        </span>
                        <span style={{ fontWeight: 600, color: "var(--white)" }}>{r.api.name}</span>
                        {r.matchKind === "returning" && (
                          <span
                            className="wsc-pill"
                            style={{ fontSize: 10, background: "rgba(242, 201, 76, 0.16)", color: "var(--amber)" }}
                          >
                            Returning
                          </span>
                        )}
                        {r.alreadyInExtras && (
                          <span
                            className="wsc-pill"
                            style={{ fontSize: 10, background: "var(--accent-soft)", color: "var(--frost)" }}
                          >
                            In Bot Extras
                          </span>
                        )}
                        <span style={{ fontSize: 11, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
                          ID {r.api.chiefId || "—"}
                        </span>
                        <span style={{ fontSize: 11, color: "var(--steel)", fontFamily: "var(--font-mono)" }}>
                          {r.api.power != null ? fmtPower(r.api.power) : "—"}
                          {r.api.furnaceLevel ? ` · ${r.api.furnaceLevel}` : ""}
                          {troopsSummary ? ` · ${troopsSummary}` : ""}
                        </span>
                        <div
                          style={{
                            marginLeft: "auto",
                            display: "inline-flex",
                            border: "1px solid var(--border-soft)",
                            borderRadius: 7,
                            overflow: "hidden",
                            background: "var(--surface-sub)",
                          }}
                        >
                          {[
                            ["roster", "Roster", true, "rgba(52, 195, 143, 0.18)", "var(--success)"],
                            ["extras", "Bot Extras", canSendExtras, "var(--accent-soft)", "var(--frost-bright)"],
                            ["skip", "Skip", true, "var(--panel-2)", "var(--steel)"],
                          ].map(([key, label, enabled, activeBg, activeColor]) => {
                            const active = dest === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                disabled={!enabled}
                                onClick={() => setRowDestination(idx, key)}
                                title={
                                  key === "extras" && !enabled
                                    ? "Needs a Game ID to send to Bot Extras"
                                    : undefined
                                }
                                style={{
                                  padding: "3px 9px",
                                  fontSize: 11,
                                  fontWeight: active ? 700 : 500,
                                  border: "none",
                                  cursor: enabled ? "pointer" : "not-allowed",
                                  opacity: enabled ? 1 : 0.4,
                                  background: active ? activeBg : "transparent",
                                  color: active ? activeColor : "var(--steel-dim)",
                                  fontFamily: "var(--font-body)",
                                }}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : reviewTab === "missing" ? (
            <div
              style={{
                background: "var(--surface-sub)",
                border: "1px solid rgba(242, 201, 76, 0.4)",
                borderRadius: 10,
                padding: "10px 12px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--amber)" }}>
                  Not in live game roster ({missingActive.length}) — select anyone who actually left (others stay active):
                </div>
                {missingActive.length > 0 && (
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      cursor: partialGuard ? "not-allowed" : "pointer",
                      opacity: partialGuard ? 0.5 : 1,
                      fontSize: 12,
                    }}
                  >
                    <input
                      type="checkbox"
                      disabled={partialGuard}
                      checked={
                        !partialGuard &&
                        missingActive.length > 0 &&
                        missingActive.every((m) => selectedMissingIds.has(m.id))
                      }
                      onChange={(e) => toggleAllMissing(e.target.checked)}
                    />
                    {missingActive.length === 1 ? "Mark as left" : `Mark all ${missingActive.length} as left`}
                  </label>
                )}
              </div>
              {missingActive.length === 0 ? (
                <div style={{ fontSize: 12.5, color: "var(--steel-dim)", padding: "12px 4px" }}>
                  Everyone on your active roster is still in the live game roster.
                </div>
              ) : (
                <div className="wsc-scroll" style={{ maxHeight: 310, overflowY: "auto", display: "flex", flexDirection: "column", gap: 5 }}>
                  {missingActive.map((miss) => {
                    const checked = !partialGuard && selectedMissingIds.has(miss.id);
                    return (
                      <label
                        key={miss.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "7px 9px",
                          borderRadius: 7,
                          cursor: partialGuard ? "not-allowed" : "pointer",
                          opacity: partialGuard ? 0.5 : 1,
                          background: checked ? "rgba(236, 104, 91, 0.12)" : "transparent",
                          border: "1px solid var(--border-soft)",
                          fontSize: 12.5,
                        }}
                      >
                        <input
                          type="checkbox"
                          disabled={partialGuard}
                          checked={checked}
                          onChange={() => toggleMissingId(miss.id)}
                        />
                        <span
                          style={{
                            fontFamily: "var(--font-mono)",
                            fontSize: 11,
                            fontWeight: 700,
                            color: "var(--frost)",
                            minWidth: 24,
                          }}
                        >
                          {miss.rank || "—"}
                        </span>
                        <span style={{ fontWeight: 600, color: "var(--white)" }}>{miss.name}</span>
                        <span style={{ fontSize: 11, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
                          {miss.gameId ? `ID ${miss.gameId}` : "No Game ID"}
                        </span>
                        <span
                          style={{
                            marginLeft: "auto",
                            fontSize: 11,
                            fontWeight: 600,
                            color: checked ? "var(--danger)" : "var(--steel-dim)",
                          }}
                        >
                          {checked ? "Will mark left" : "Keep active"}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
          <div
            className="wsc-scroll"
            style={{
              maxHeight: 340,
              overflow: "auto",
              border: "1px solid var(--border-soft)",
              borderRadius: 10,
            }}
          >
            <table className="wsc-table">
              <thead style={{ position: "sticky", top: 0, zIndex: 2, background: "var(--panel-solid)" }}>
                <tr>
                  <th style={{ width: 32 }}></th>
                  <th>Game Member</th>
                  <th>Match</th>
                  <th>Power</th>
                  <th>Furnace / Troops</th>
                  <th>Rank</th>
                  <th>Coords</th>
                </tr>
              </thead>
              <tbody>
                {visibleRowsWithIdx.map(({ r, idx: i }) => {
                  const m = r.prevMember;
                  const troopsSummary = (r.api.troops || [])
                    .map((t) => `T${t.tier}${t.fire_crystal_level ? `FC${t.fire_crystal_level}` : ""}`)
                    .join("/");
                  return (
                    <tr key={`${r.api.chiefId || r.api.name}-${i}`}>
                      <td>
                        <input
                          type="checkbox"
                          checked={r.checked}
                          onChange={(e) => {
                            const nextChecked = e.target.checked;
                            if (r.matchKind === "new" || r.matchKind === "returning") {
                              updateRow(i, {
                                checked: nextChecked,
                                destination: nextChecked
                                  ? r.destination === "extras"
                                    ? "extras"
                                    : "roster"
                                  : "skip",
                              });
                            } else {
                              updateRow(i, { checked: nextChecked });
                            }
                          }}
                        />
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{r.api.name}</div>
                        <div style={{ fontSize: 10.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
                          ID {r.api.chiefId || "—"}
                        </div>
                      </td>
                      <td>
                        {r.destination === "extras" && (
                          <span style={{ fontSize: 11, color: "var(--frost)", fontWeight: 700 }}>
                            &rarr; Bot Extras
                          </span>
                        )}
                        {r.destination !== "extras" && r.matchKind === "id" && (
                          <span style={{ fontSize: 11, color: "var(--success)", fontWeight: 700 }}>ID match</span>
                        )}
                        {r.destination !== "extras" && r.matchKind === "exact" && (
                          <span style={{ fontSize: 11, color: "var(--frost)", fontWeight: 600 }}>Exact</span>
                        )}
                        {r.destination !== "extras" && r.matchKind === "returning" && (
                          <span style={{ fontSize: 11, color: "var(--amber)", fontWeight: 700 }}>Returning</span>
                        )}
                        {r.destination !== "extras" && r.matchKind === "check" && (
                          <span style={{ fontSize: 11, color: "var(--amber)", fontWeight: 700 }}>
                            Check → {m?.name}
                          </span>
                        )}
                        {r.destination !== "extras" && r.matchKind === "new" && (
                          <span style={{ fontSize: 11, color: "var(--frost)", fontWeight: 700 }}>+ New</span>
                        )}
                        {renameNames && m && r.api.name && r.api.name !== m.name && (
                          <div style={{ fontSize: 10.5, color: "var(--amber)" }}>
                            {m.name} → {r.api.name}
                          </div>
                        )}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
                        {r.api.power != null ? fmtPower(r.api.power) : "—"}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: 11.5, whiteSpace: "nowrap" }}>
                        {r.api.furnaceLevel || "—"}
                        {troopsSummary ? ` · ${troopsSummary}` : ""}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)" }}>{r.api.rank || "—"}</td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: 11, whiteSpace: "nowrap" }}>
                        {r.api.mapX != null && r.api.mapY != null ? `${r.api.mapX}:${r.api.mapY}` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
              marginTop: 6,
              paddingTop: 10,
              borderTop: "1px solid var(--border-soft)",
            }}
          >
            <div style={{ fontSize: 12, color: "var(--steel-dim)" }}>
              {planSummary.updates} update{planSummary.updates !== 1 ? "s" : ""} · {planSummary.newCount} new
              {planSummary.extrasCount ? ` · ${planSummary.extrasCount} → Bot Extras` : ""} · {planSummary.rankChanges} rank change
              {planSummary.rankChanges !== 1 ? "s" : ""} · {planSummary.renames} rename
              {planSummary.renames !== 1 ? "s" : ""}
              {planSummary.markLeft ? ` · ${planSummary.markLeft} mark left` : ""}
              {planSummary.conflicts ? ` · ${planSummary.conflicts} duplicate skipped` : ""}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="wsc-btn wsc-btn-sm" onClick={onExportBackup}>
                <Download size={12} /> Backup first
              </button>
              <button type="button" className="wsc-btn" onClick={() => setRows(null)}>
                &larr; Back
              </button>
              <button
                type="button"
                className="wsc-btn wsc-btn-primary"
                disabled={
                  busyMode === "apply" ||
                  (planSummary.total === 0 && planSummary.extrasCount === 0 && planSummary.markLeft === 0)
                }
                onClick={handleApply}
              >
                <Save size={13} />{" "}
                {busyMode === "apply"
                  ? "Saving…"
                  : `Apply ${planSummary.total + planSummary.extrasCount + planSummary.markLeft} changes`}
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
