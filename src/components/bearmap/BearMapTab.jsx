import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Compass,
  Copy,
  Download,
  Edit3,
  Eraser,
  Eye,
  Flag,
  Home,
  Image as ImageIcon,
  Layers,
  Lock,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  MousePointer,
  Mountain,
  Pickaxe,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Scan,
  Search,
  Send,
  Shield,
  Sliders,
  Sparkles,
  Target,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  BEAR_PRESETS,
  BEAR_SORT_KEYS,
  FOOTPRINTS,
  LOCK_MODES,
  MINE_KINDS,
  TRAP_COLORS,
  autoFillBearMap,
  buildOccupancyMap,
  buildPresetConfig,
  buildTrapPrefOptions,
  canPlaceRect,
  cityMetrics,
  expandBearMapGrid,
  formatGameXY,
  isTypeLocked,
  normalizeConfig,
  parseBearProfilePaste,
  parseBearScore,
  planLiveHiveSync,
  tileKey,
} from "../../lib/bearMap.js";
import { fetchAllCombatStats } from "../../lib/supabaseApi.js";
import { clampViewport, computeFitViewport, gridToScreen, renderBearCanvas, screenToGrid } from "../../lib/bearCanvas.js";
import { exportBearMapPng, renderBearMapPngBlob } from "../../lib/pngExports.js";
import { exportBearMapExcel } from "../../lib/excelExports.js";
import { fmtDate, fmtPower, matchesSearch, todayStr, uid } from "../../lib/formatters.js";
import { LabyrinthContext } from "../../context/AppContexts.jsx";
import { ActionMenu, EmptyState, Modal } from "../common/UI.jsx";
import LiveHiveView from "./LiveHiveView.jsx";

function NewBearMapModal({ onClose, onCreate, bearMaps }) {
  const [name, setName] = useState("NFG Main Hive — State 713");
  const [presetId, setPresetId] = useState("nfg_713");
  const [cloneId, setCloneId] = useState("");

  const handleSave = () => {
    if (!name.trim()) return;
    let config;
    if (cloneId) {
      const src = bearMaps.find((m) => m.id === cloneId);
      config = src ? JSON.parse(JSON.stringify(normalizeConfig(src.config))) : buildPresetConfig(presetId);
    } else {
      config = buildPresetConfig(presetId);
    }
    onCreate({ name: name.trim(), date: todayStr(), config });
  };

  return (
    <Modal title="New Bear Map" onClose={onClose}>
      <div className="wsc-field">
        <label className="wsc-label">Map Name</label>
        <input
          className="wsc-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. NFG Main Hive or Trap 4 Hive"
          autoFocus
        />
      </div>
      <div className="wsc-field">
        <label className="wsc-label">Start From</label>
        <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
          {BEAR_PRESETS.map((p) => {
            const active = !cloneId && presetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setCloneId("");
                  setPresetId(p.id);
                  if (p.id === "blank") setName("New Bear Map");
                  else setName("NFG Main Hive — State 713");
                }}
                style={{
                  textAlign: "left",
                  padding: "10px 12px",
                  borderRadius: 9,
                  cursor: "pointer",
                  border: `1px solid ${active ? "var(--frost)" : "var(--border-soft)"}`,
                  background: active ? "var(--accent-soft)" : "var(--surface-sub)",
                  color: "var(--white)",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13 }}>{p.label}</div>
                <div style={{ fontSize: 11.5, color: "var(--steel)", marginTop: 2 }}>{p.hint}</div>
              </button>
            );
          })}
        </div>
      </div>
      {bearMaps.length > 0 && (
        <div className="wsc-field">
          <label className="wsc-label">Or Clone Existing Map</label>
          <select
            className="wsc-select"
            value={cloneId}
            onChange={(e) => {
              const id = e.target.value;
              setCloneId(id);
              const src = bearMaps.find((m) => m.id === id);
              if (src) setName(`${src.name} (Copy)`);
            }}
          >
            <option value="">None — use template above</option>
            {bearMaps.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({(m.config?.traps || []).length} traps · {(m.config?.cities || []).length} cities)
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="wsc-modal-foot">
        <button className="wsc-btn" onClick={onClose}>
          Cancel
        </button>
        <button className="wsc-btn wsc-btn-primary" disabled={!name.trim()} onClick={handleSave}>
          <Plus size={14} /> Create Map
        </button>
      </div>
    </Modal>
  );
}

function BearProfilesModal({ members, growth, bearProfiles, activeTraps = [], onSaveBatch, onClose }) {
  const labyrinthRanks = useContext(LabyrinthContext);
  const trapPrefOptions = useMemo(() => buildTrapPrefOptions(activeTraps), [activeTraps]);
  const trapLabelMap = useMemo(() => {
    const map = {};
    trapPrefOptions.forEach((o) => {
      if (o.value) map[o.value] = o.label;
    });
    return map;
  }, [trapPrefOptions]);
  const activeMembers = useMemo(
    () => (members || []).filter((m) => m.status !== "left").sort((a, b) => a.name.localeCompare(b.name)),
    [members]
  );
  const growthById = useMemo(() => Object.fromEntries((growth || []).map((g) => [g.memberId, g])), [growth]);

  const [draft, setDraft] = useState(() => {
    const map = {};
    (bearProfiles || []).forEach((p) => {
      map[p.memberId] = {
        primaryTrap: p.primaryTrap || "",
        secondaryTrap: p.secondaryTrap || "",
        rallyScoreStr: p.rallyScore ? fmtPower(p.rallyScore) : "",
        rallyScore: p.rallyScore ?? "",
      };
    });
    return map;
  });
  const [search, setSearch] = useState("");
  const [filterTrap, setFilterTrap] = useState("all");
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteResult, setPasteResult] = useState(null);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    return activeMembers.filter((m) => {
      if (search && !matchesSearch(m, search)) return false;
      const d = draft[m.id] || {};
      if (filterTrap === "none") return !d.primaryTrap;
      if (filterTrap !== "all") return d.primaryTrap === filterTrap || d.secondaryTrap === filterTrap;
      return true;
    });
  }, [activeMembers, search, filterTrap, draft]);

  const updateMember = (id, patch) => {
    setDraft((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || { primaryTrap: "", secondaryTrap: "", rallyScoreStr: "", rallyScore: "" }), ...patch },
    }));
  };

  const applyPaste = () => {
    const parsed = parseBearProfilePaste(pasteText, activeMembers, activeTraps);
    setPasteResult(parsed);
    if (parsed.matched.length > 0) {
      setDraft((prev) => {
        const next = { ...prev };
        for (const row of parsed.matched) {
          const cur = next[row.memberId] || { primaryTrap: "", secondaryTrap: "", rallyScoreStr: "", rallyScore: "" };
          next[row.memberId] = {
            primaryTrap: row.primaryTrap || cur.primaryTrap,
            secondaryTrap: row.primaryTrap ? row.secondaryTrap : cur.secondaryTrap,
            rallyScore: row.rallyScore != null ? row.rallyScore : cur.rallyScore,
            rallyScoreStr: row.rallyScore != null ? fmtPower(row.rallyScore) : cur.rallyScoreStr,
          };
        }
        return next;
      });
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const today = todayStr();
      const rows = activeMembers
        .map((m) => {
          const d = draft[m.id];
          if (!d) return null;
          const parsedScore = d.rallyScoreStr?.trim() ? parseBearScore(d.rallyScoreStr) : null;
          if (!d.primaryTrap && !d.secondaryTrap && parsedScore == null) {
            // Check if this member previously had a profile so we can clear it
            const hadPrev = (bearProfiles || []).some((p) => p.memberId === m.id);
            if (!hadPrev) return null;
          }
          return {
            memberId: m.id,
            primaryTrap: d.primaryTrap || "",
            secondaryTrap: d.primaryTrap === "OUTER" ? "" : d.secondaryTrap || "",
            rallyScore: parsedScore,
            updatedDate: today,
          };
        })
        .filter(Boolean);
      await onSaveBatch(rows);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const configuredCount = activeMembers.filter((m) => {
    const d = draft[m.id];
    return d && (d.primaryTrap || d.rallyScoreStr?.trim());
  }).length;

  return (
    <Modal title="Bear Trap Preferences & Rally Scores" onClose={onClose} wide>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 }}>
        <div className="wsc-search" style={{ flex: "1 1 200px" }}>
          <Search size={14} color="var(--steel-dim)" />
          <input
            placeholder="Search member, alias, or Game ID…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="wsc-search-clear"
              onClick={() => setSearch("")}
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>
        <select className="wsc-select" style={{ width: 175 }} value={filterTrap} onChange={(e) => setFilterTrap(e.target.value)}>
          <option value="all">All ({activeMembers.length})</option>
          {trapPrefOptions
            .filter((o) => o.value)
            .map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          <option value="none">No preference</option>
        </select>
        <button className={`wsc-btn wsc-btn-sm ${showPaste ? "wsc-btn-primary" : ""}`} onClick={() => setShowPaste((v) => !v)}>
          <Upload size={13} /> Bulk Paste
        </button>
      </div>

      {showPaste && (
        <div
          style={{
            background: "var(--surface-sub)",
            border: "1px solid var(--border-strong)",
            borderRadius: 10,
            padding: 12,
            marginBottom: 12,
          }}
        >
          <div style={{ fontSize: 12, color: "var(--steel)", marginBottom: 6 }}>
            Paste lines from Discord or NFG Bear Form — supports <code>Name, 15:30, 4.8b</code>, <code>Name | 15:30+SIN | 3.1b</code>, <code>Name, BOTH, 2.5b</code>, or <code>Name, BT1, 2.4B</code>:
          </div>
          <textarea
            className="wsc-input"
            rows={4}
            style={{ width: "100%", fontFamily: "var(--font-mono)", fontSize: 12 }}
            placeholder={"vikenti, 20:30, 8b-10b\nNeevilwtired, 15:30+SIN, 3.1b\nCossack UKR, BOTH, 2.5b"}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
          />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, gap: 10 }}>
            <div style={{ fontSize: 12, color: "var(--steel)" }}>
              {pasteResult && (
                <>
                  <span style={{ color: "var(--success)", fontWeight: 700 }}>{pasteResult.matched.length} matched</span>
                  {pasteResult.unmatched.length > 0 && (
                    <span style={{ color: "var(--amber)", marginLeft: 8 }}>{pasteResult.unmatched.length} skipped</span>
                  )}
                </>
              )}
            </div>
            <button className="wsc-btn wsc-btn-sm wsc-btn-primary" onClick={applyPaste} disabled={!pasteText.trim()}>
              Parse &amp; Apply to Draft
            </button>
          </div>
          {pasteResult?.unmatched?.length > 0 && (
            <div style={{ marginTop: 6, fontSize: 11.5, color: "var(--amber)", maxHeight: 72, overflowY: "auto" }}>
              {pasteResult.unmatched.map((u, i) => (
                <div key={i}>
                  • {u.reason}: <code>{u.line}</code>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ fontSize: 12, color: "var(--steel-dim)", marginBottom: 8 }}>
        Shared across all Bear Maps &amp; drafts · <strong>{configuredCount}</strong> / {activeMembers.length} configured · Dual-trap (1st + 2nd) auto-targets the shared Bridge between both traps.
      </div>

      <div style={{ maxHeight: 380, overflowY: "auto", border: "1px solid var(--border-soft)", borderRadius: 10 }}>
        <table className="wsc-table" style={{ margin: 0 }}>
          <thead>
            <tr>
              <th>Member</th>
              <th style={{ width: 132 }}>Primary Trap</th>
              <th style={{ width: 132 }}>2nd Trap (Bridge)</th>
              <th style={{ width: 118 }}>Bear Rally Score</th>
              <th style={{ width: 72, textAlign: "right" }}>Lab / Pwr</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((m) => {
              const d = draft[m.id] || { primaryTrap: "", secondaryTrap: "", rallyScoreStr: "" };
              const g = growthById[m.id];
              const lab = labyrinthRanks[m.id]?.rank;
              return (
                <tr key={m.id}>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{m.name}</div>
                    <div style={{ fontSize: 11, color: "var(--steel-dim)" }}>{m.rank}</div>
                  </td>
                  <td>
                    <select
                      className="wsc-select"
                      style={{ padding: "5px 7px", fontSize: 12 }}
                      value={d.primaryTrap}
                      onChange={(e) => updateMember(m.id, { primaryTrap: e.target.value })}
                    >
                      {trapPrefOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      className="wsc-select"
                      style={{ padding: "5px 7px", fontSize: 12 }}
                      disabled={!d.primaryTrap || d.primaryTrap === "OUTER"}
                      value={d.primaryTrap === "OUTER" ? "" : d.secondaryTrap}
                      onChange={(e) => updateMember(m.id, { secondaryTrap: e.target.value })}
                    >
                      <option value="">None</option>
                      {trapPrefOptions
                        .filter((o) => o.value && o.value !== "OUTER" && o.value !== d.primaryTrap)
                        .map((o) => (
                          <option key={o.value} value={o.value}>
                            {trapLabelMap[o.value] || o.value}
                          </option>
                        ))}
                    </select>
                  </td>
                  <td>
                    <input
                      className="wsc-input"
                      style={{ padding: "5px 8px", fontSize: 12, fontFamily: "var(--font-mono)" }}
                      placeholder="e.g. 2.4B"
                      value={d.rallyScoreStr}
                      onChange={(e) => updateMember(m.id, { rallyScoreStr: e.target.value })}
                    />
                  </td>
                  <td style={{ textAlign: "right", fontSize: 11.5, fontFamily: "var(--font-mono)", color: "var(--steel)" }}>
                    <div>{lab ? `#${lab}` : "—"}</div>
                    <div style={{ color: "var(--steel-dim)" }}>{g?.power ? fmtPower(g.power) : "—"}</div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="wsc-modal-foot">
        <button className="wsc-btn" onClick={onClose}>
          Cancel
        </button>
        <button className="wsc-btn wsc-btn-primary" disabled={saving} onClick={handleSave}>
          <Save size={14} /> {saving ? "Saving…" : "Save Preferences & Scores"}
        </button>
      </div>
    </Modal>
  );
}

function BearMapEditor({
  mapRecord,
  allMaps,
  members,
  growth,
  bearProfiles,
  allianceName = "NFG",
  initialEdit = false,
  onBack,
  onSave,
  onDelete,
  onOpenProfiles,
  onSendDiscord,
  notify,
}) {
  const labyrinthRanks = useContext(LabyrinthContext);
  const [config, setConfig] = useState(() => normalizeConfig(mapRecord.config));
  const [isEditing, setIsEditing] = useState(initialEdit);
  const [history, setHistory] = useState([]);
  const [future, setFuture] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const [tool, setTool] = useState("select"); // select | city | trap | banner | hq | mine | terrain | border | eraser
  const [mineKind, setMineKind] = useState("iron");
  const [layers, setLayers] = useState({ cities: true, banners: true, mines: true, rings: true, fixed: true, territory: false });
  const [viewAngle, setViewAngle] = useState("top"); // top | iso
  const [trapFilter, setTrapFilter] = useState("ALL");
  const [selected, setSelected] = useState(null); // { type, id }
  const [placingMemberId, setPlacingMemberId] = useState("");
  const [panelTab, setPanelTab] = useState("autofill"); // autofill | inspector
  const [poolSearch, setPoolSearch] = useState("");
  const [poolFilter, setPoolFilter] = useState("all");
  const [includeUnassigned, setIncludeUnassigned] = useState(true);
  const [keepUnlockedSlots, setKeepUnlockedSlots] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [syncingHive, setSyncingHive] = useState(false);

  const editorWrapRef = useRef(null);
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const hoverCoordsRef = useRef(null);
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });
  const canvasSizeRef = useRef({ w: 0, h: 0 });
  const viewportRef = useRef({ tileSize: 20, offsetX: 20, offsetY: 20 });
  const hoverCellRef = useRef(null);
  const rafRef = useRef(null);
  const dragRef = useRef(null); // { mode: 'pan'|'move'|'paint', ... }
  const pointersRef = useRef(new Map()); // active touch/pointer positions for 2-finger pinch zoom
  const pinchRef = useRef(null); // { startDist, startTS, startOX, startOY, midX, midY }

  const memberById = useMemo(() => Object.fromEntries((members || []).map((m) => [m.id, m])), [members]);
  const growthById = useMemo(() => Object.fromEntries((growth || []).map((g) => [g.memberId, g])), [growth]);
  const profileById = useMemo(() => Object.fromEntries((bearProfiles || []).map((p) => [p.memberId, p])), [bearProfiles]);
  const trapPrefOptions = useMemo(() => buildTrapPrefOptions(config.traps), [config.traps]);
  const trapLabelById = useMemo(() => {
    const out = {};
    trapPrefOptions.forEach((o) => {
      if (o.value) out[o.value] = o.label;
    });
    return out;
  }, [trapPrefOptions]);

  const formatMemberPref = useCallback(
    (memberId) => {
      const bp = memberId ? profileById[memberId] : null;
      if (!bp?.primaryTrap) return "";
      const p1 = trapLabelById[bp.primaryTrap] || bp.primaryTrap;
      const p2 = bp.secondaryTrap ? trapLabelById[bp.secondaryTrap] || bp.secondaryTrap : "";
      return p2 ? `${p1} + ${p2}` : p1;
    },
    [profileById, trapLabelById]
  );

  // Cross-map seated awareness (so Trap 4 map knows who is already on Main Hive, and vice versa)
  const otherMapByMember = useMemo(() => {
    const out = {};
    (allMaps || []).forEach((m) => {
      if (m.id === mapRecord.id) return;
      (m.config?.cities || []).forEach((c) => {
        if (c.memberId && !out[c.memberId]) out[c.memberId] = m.name;
      });
    });
    return out;
  }, [allMaps, mapRecord.id]);

  const commitConfig = useCallback((updater) => {
    setConfig((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (next === prev) return prev;
      setHistory((h) => [...h.slice(-29), prev]);
      setFuture([]);
      setDirty(true);
      return next;
    });
  }, []);

  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h.length) return h;
      const last = h[h.length - 1];
      setConfig((cur) => {
        setFuture((f) => [cur, ...f.slice(0, 29)]);
        return last;
      });
      setDirty(true);
      return h.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0];
      setConfig((cur) => {
        setHistory((h) => [...h.slice(-29), cur]);
        return next;
      });
      setDirty(true);
      return f.slice(1);
    });
  }, []);

  const configRef = useRef(config);
  configRef.current = config;
  const occ = useMemo(() => buildOccupancyMap(config), [config]);
  const occRef = useRef(occ);
  occRef.current = occ;
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const memberByIdRef = useRef(memberById);
  memberByIdRef.current = memberById;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const trapFilterRef = useRef(trapFilter);
  trapFilterRef.current = trapFilter;
  const viewAngleRef = useRef(viewAngle);
  viewAngleRef.current = viewAngle;
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;
  const toolRef = useRef(tool);
  toolRef.current = tool;

  const drawNow = useCallback(() => {
    rafRef.current = null;
    const canvas = canvasRef.current;
    const size = canvasSizeRef.current;
    if (!canvas || size.w <= 0 || size.h <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(size.w * dpr);
    const targetH = Math.round(size.h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cfg = configRef.current;
    const hover = hoverCellRef.current;
    let ghost = null;
    const curTool = toolRef.current;
    if (isEditingRef.current && hover && ["city", "trap", "hq", "mine", "banner", "terrain", "border"].includes(curTool)) {
      if (!isTypeLocked(curTool, cfg.lockMode)) {
        const fp = FOOTPRINTS[curTool];
        ghost = { w: fp.w, h: fp.h, valid: canPlaceRect(cfg, hover.gx, hover.gy, fp.w, fp.h, { occ: occRef.current }) };
      }
    }

    renderBearCanvas(ctx, {
      width: size.w,
      height: size.h,
      config: cfg,
      viewport: viewportRef.current,
      layers: layersRef.current,
      memberById: memberByIdRef.current,
      selected: selectedRef.current,
      hoverCell: hover,
      ghost,
      trapFilter: trapFilterRef.current,
      viewAngle: viewAngleRef.current,
    });
  }, []);

  const scheduleRender = useCallback(() => {
    if (rafRef.current != null) return;
    rafRef.current = requestAnimationFrame(drawNow);
  }, [drawNow]);

  useEffect(() => {
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const updateHoverReadout = useCallback((cell) => {
    const el = hoverCoordsRef.current;
    if (!el) return;
    el.textContent = cell ? formatGameXY(cell.gx, cell.gy, configRef.current) : "";
  }, []);

  const applyViewport = useCallback(
    (next) => {
      const size = canvasSizeRef.current;
      viewportRef.current =
        size.w > 0 && size.h > 0
          ? clampViewport(next, configRef.current, size.w, size.h, viewAngleRef.current)
          : next;
      scheduleRender();
    },
    [scheduleRender]
  );

  const toggleViewAngle = () => {
    const next = viewAngle === "top" ? "iso" : "top";
    setViewAngle(next);
    viewAngleRef.current = next;
    const size = canvasSizeRef.current;
    if (size.w > 0 && size.h > 0) {
      viewportRef.current = computeFitViewport(configRef.current, size.w, size.h, next);
      scheduleRender();
    }
  };

  // Warn before closing tab with unsaved Bear Map changes
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // Fullscreen tracking
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === editorWrapRef.current);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement === editorWrapRef.current) {
        await document.exitFullscreen();
      } else if (editorWrapRef.current?.requestFullscreen) {
        await editorWrapRef.current.requestFullscreen();
      }
    } catch {
      notify("Fullscreen isn't available in this browser view.", "info");
    }
  }, [notify]);

  // Keyboard shortcuts: Ctrl+Z / Ctrl+Y (Undo/Redo in Edit Mode) & F (Fullscreen)
  useEffect(() => {
    const onKeyDown = (e) => {
      const el = e.target;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) return;
      if (e.key.toLowerCase() === "f" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if (!isEditingRef.current) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo, toggleFullscreen]);

  // ResizeObserver for crisp responsive canvas + auto-fit on mount, View<->Edit, and Fullscreen transitions
  const lastFittedKeyRef = useRef("");
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(280, Math.floor(rect.width));
      const h = isFullscreen
        ? Math.max(400, window.innerHeight - 108)
        : isEditing
          ? Math.max(420, Math.min(760, Math.floor(window.innerHeight * 0.65)))
          : Math.max(460, window.innerHeight - 196);
      canvasSizeRef.current = { w, h };
      setCanvasSize({ w, h });
      const fitKey = `${isEditing ? "edit" : "view"}:${isFullscreen ? "fs" : "win"}`;
      if (lastFittedKeyRef.current !== fitKey) {
        viewportRef.current = computeFitViewport(configRef.current, w, h, viewAngleRef.current);
        lastFittedKeyRef.current = fitKey;
      } else {
        viewportRef.current = clampViewport(viewportRef.current, configRef.current, w, h, viewAngleRef.current);
      }
      scheduleRender();
    };
    const raf = requestAnimationFrame(updateSize);
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [isEditing, isFullscreen, scheduleRender]);

  // Re-draw canvas whenever React-owned visual state changes (never triggered by pan/zoom/hover!)
  useEffect(() => {
    scheduleRender();
  }, [canvasSize, config, layers, viewAngle, memberById, selected, trapFilter, isEditing, tool, scheduleRender]);

  // Native non-passive wheel listener: proportional exponential cursor-anchored zoom that NEVER scrolls Edge
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handleWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const canvas = canvasRef.current;
      const rect = (canvas || container).getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const rawDy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * 300 : e.deltaY;
      const dy = Math.max(-120, Math.min(120, rawDy));
      const factor = Math.exp(-dy * 0.0018);
      const v = viewportRef.current;
      const nextTS = Math.max(10, Math.min(56, v.tileSize * factor));
      if (Math.abs(nextTS - v.tileSize) < 0.005) return;
      const ratio = nextTS / v.tileSize;
      applyViewport({
        tileSize: nextTS,
        offsetX: mx - (mx - v.offsetX) * ratio,
        offsetY: my - (my - v.offsetY) * ratio,
      });
    };
    container.addEventListener("wheel", handleWheel, { passive: false });
    return () => container.removeEventListener("wheel", handleWheel);
  }, [applyViewport]);

  const getPointerCoords = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
  };

  const setLockMode = (nextMode) => {
    commitConfig((prev) => ({ ...prev, lockMode: nextMode, fixedLocked: nextMode !== "none" }));
    if (isTypeLocked(tool, nextMode)) {
      setTool("select");
    }
  };

  const expandGrid = (dir) => {
    const next = expandBearMapGrid(config, dir, 4);
    if (next === config) {
      notify("Map has reached the maximum 80×80 grid size.", "info");
      return;
    }
    commitConfig(next);
    const size = canvasSizeRef.current;
    if (size.w > 0 && size.h > 0) {
      viewportRef.current = computeFitViewport(next, size.w, size.h, viewAngleRef.current);
      scheduleRender();
    }
    notify(`Expanded grid ${dir} (+4 tiles) to ${next.width}×${next.height}. Coordinates stayed calibrated.`, "ok");
  };

  const eraseAt = useCallback(
    (gx, gy) => {
      const hit = occ.get(tileKey(gx, gy));
      if (!hit) return;
      if (isTypeLocked(hit.type, config.lockMode)) {
        notify(
          config.lockMode === "cities_only"
            ? "Cities Only lock is active — switch lock mode to edit traps, HQ, banners, or terrain."
            : "Fixed World is locked — choose Unlock All to erase mines or terrain.",
          "info"
        );
        return;
      }
      commitConfig((prev) => {
        if (hit.type === "city") return { ...prev, cities: prev.cities.filter((c) => c.id !== hit.id) };
        if (hit.type === "trap") return { ...prev, traps: prev.traps.filter((t) => t.id !== hit.id) };
        if (hit.type === "hq") return { ...prev, hqs: prev.hqs.filter((h) => h.id !== hit.id) };
        if (hit.type === "mine") return { ...prev, mines: prev.mines.filter((m) => m.id !== hit.id) };
        if (hit.type === "banner") return { ...prev, banners: prev.banners.filter((k) => k !== hit.id) };
        if (hit.type === "terrain") return { ...prev, terrain: prev.terrain.filter((k) => k !== hit.id) };
        if (hit.type === "border") return { ...prev, borders: prev.borders.filter((k) => k !== hit.id) };
        return prev;
      });
      if (selected?.id === hit.id) setSelected(null);
    },
    [occ, config.lockMode, commitConfig, selected, notify]
  );

  const placeAt = useCallback(
    (gx, gy) => {
      if (tool === "eraser") {
        eraseAt(gx, gy);
        return;
      }
      if (isTypeLocked(tool, config.lockMode)) {
        notify(
          config.lockMode === "cities_only"
            ? "Cities Only lock is active — switch lock mode to place traps, HQ, banners, or terrain."
            : "Fixed World is locked — choose Unlock All to place mines or terrain.",
          "info"
        );
        return;
      }
      const fp = FOOTPRINTS[tool];
      if (!fp) return;
      if (!canPlaceRect(config, gx, gy, fp.w, fp.h, { occ })) return;

      if (tool === "terrain") {
        commitConfig((prev) => ({ ...prev, terrain: [...prev.terrain, tileKey(gx, gy)] }));
      } else if (tool === "border") {
        commitConfig((prev) => ({ ...prev, borders: [...prev.borders, tileKey(gx, gy)] }));
      } else if (tool === "banner") {
        commitConfig((prev) => ({ ...prev, banners: [...prev.banners, tileKey(gx, gy)] }));
      } else if (tool === "mine") {
        const id = uid();
        commitConfig((prev) => ({ ...prev, mines: [...prev.mines, { id, x: gx, y: gy, kind: mineKind }] }));
      } else if (tool === "hq") {
        const id = uid();
        commitConfig((prev) => ({ ...prev, hqs: [...prev.hqs, { id, label: "HQ", x: gx, y: gy }] }));
        setSelected({ type: "hq", id });
        setPanelTab("inspector");
      } else if (tool === "trap") {
        const nextNum = config.traps.length + 1;
        const usedIds = new Set(config.traps.map((t) => t.id));
        let label = `BT${nextNum}`;
        for (let n = 1; n <= 8; n++) {
          if (!usedIds.has(`BT${n}`)) {
            label = `BT${n}`;
            break;
          }
        }
        const color = TRAP_COLORS[(nextNum - 1) % TRAP_COLORS.length];
        const newTrap = { id: label, label, alliance: "NFG", time: "", color, x: gx, y: gy };
        commitConfig((prev) => ({ ...prev, traps: [...prev.traps, newTrap] }));
        setSelected({ type: "trap", id: label });
        setPanelTab("inspector");
      } else if (tool === "city") {
        const id = uid();
        const mId = placingMemberId || "";
        const autoPin = Boolean(mId);
        commitConfig((prev) => ({
          ...prev,
          cities: [...prev.cities, { id, x: gx, y: gy, memberId: mId, locked: autoPin, zone: "" }],
        }));
        setSelected({ type: "city", id });
        if (mId) {
          notify(`Seated & pinned ${memberById[mId]?.name || "member"} (Auto-Fill will route around them).`, "ok");
          setPlacingMemberId("");
        } else {
          setPanelTab("inspector");
        }
      }
    },
    [tool, config, occ, mineKind, placingMemberId, memberById, commitConfig, eraseAt, notify]
  );

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const { sx, sy } = getPointerCoords(e);
    pointersRef.current.set(e.pointerId, { sx, sy });
    const v = viewportRef.current;

    // 2-finger pinch-to-zoom on touch screens
    if (pointersRef.current.size === 2) {
      dragRef.current = null;
      const [p1, p2] = [...pointersRef.current.values()];
      pinchRef.current = {
        startDist: Math.max(10, Math.hypot(p2.sx - p1.sx, p2.sy - p1.sy)),
        startTS: v.tileSize,
        startOX: v.offsetX,
        startOY: v.offsetY,
        midX: (p1.sx + p2.sx) / 2,
        midY: (p1.sy + p2.sy) / 2,
      };
      return;
    }

    const { gx, gy } = screenToGrid(sx, sy, v, viewAngleRef.current);

    // View Mode: pan freely + tap/click any city to inspect (zero accidental drags or edits)
    if (!isEditing) {
      const hit = occ.get(tileKey(gx, gy));
      dragRef.current = {
        mode: "pan",
        startX: sx,
        startY: sy,
        origOX: v.offsetX,
        origOY: v.offsetY,
        tapHit: hit && hit.type === "city" ? hit : null,
        moved: false,
      };
      return;
    }

    if (e.button === 1 || e.shiftKey) {
      dragRef.current = { mode: "pan", startX: sx, startY: sy, origOX: v.offsetX, origOY: v.offsetY };
      return;
    }

    if (tool === "select") {
      const hit = occ.get(tileKey(gx, gy));
      if (hit && (hit.type === "city" || hit.type === "trap" || hit.type === "hq")) {
        if (placingMemberId && hit.type === "city") {
          commitConfig((prev) => ({
            ...prev,
            cities: prev.cities.map((c) => {
              if (c.id === hit.id) return { ...c, memberId: placingMemberId, locked: true };
              if (c.memberId === placingMemberId) return { ...c, memberId: "", locked: false };
              return c;
            }),
          }));
          setSelected({ type: "city", id: hit.id });
          notify(`Seated & pinned ${memberById[placingMemberId]?.name || "member"}.`, "ok");
          setPlacingMemberId("");
          return;
        }
        setSelected({ type: hit.type, id: hit.id });
        setPanelTab("inspector");
        if (isTypeLocked(hit.type, config.lockMode)) {
          // Selectable for inspection/labels, but locked against dragging
          return;
        }
        dragRef.current = {
          mode: "move",
          hit,
          startGX: gx,
          startGY: gy,
          moved: false,
        };
      } else {
        setSelected(null);
        dragRef.current = { mode: "pan", startX: sx, startY: sy, origOX: v.offsetX, origOY: v.offsetY };
      }
      return;
    }

    if (["terrain", "border", "banner", "eraser"].includes(tool)) {
      placeAt(gx, gy);
      dragRef.current = { mode: "paint", lastKey: tileKey(gx, gy) };
      return;
    }

    placeAt(gx, gy);
  };

  const onPointerMove = (e) => {
    const { sx, sy } = getPointerCoords(e);
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { sx, sy });
    }

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [p1, p2] = [...pointersRef.current.values()];
      const curDist = Math.max(10, Math.hypot(p2.sx - p1.sx, p2.sy - p1.sy));
      const p = pinchRef.current;
      const nextTS = Math.max(10, Math.min(56, p.startTS * (curDist / p.startDist)));
      const ratio = nextTS / p.startTS;
      const curMidX = (p1.sx + p2.sx) / 2;
      const curMidY = (p1.sy + p2.sy) / 2;
      applyViewport({
        tileSize: nextTS,
        offsetX: curMidX - (p.midX - p.startOX) * ratio,
        offsetY: curMidY - (p.midY - p.startOY) * ratio,
      });
      return;
    }

    const { gx, gy } = screenToGrid(sx, sy, viewportRef.current, viewAngleRef.current);
    const cfg = configRef.current;
    const nextHover = gx >= 0 && gy >= 0 && gx < cfg.width && gy < cfg.height ? { gx, gy } : null;
    const prevHover = hoverCellRef.current;
    if (prevHover?.gx !== nextHover?.gx || prevHover?.gy !== nextHover?.gy) {
      hoverCellRef.current = nextHover;
      updateHoverReadout(nextHover);
      if (isEditingRef.current) scheduleRender();
    }

    const d = dragRef.current;
    if (!d) return;

    if (d.mode === "pan") {
      if (Math.hypot(sx - d.startX, sy - d.startY) > 6) d.moved = true;
      applyViewport({
        tileSize: viewportRef.current.tileSize,
        offsetX: d.origOX + (sx - d.startX),
        offsetY: d.origOY + (sy - d.startY),
      });
    } else if (d.mode === "paint") {
      const k = tileKey(gx, gy);
      if (k !== d.lastKey) {
        d.lastKey = k;
        placeAt(gx, gy);
      }
    } else if (d.mode === "move") {
      if (gx !== d.startGX || gy !== d.startGY) d.moved = true;
    }
  };

  const onPointerUp = (e) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;

    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;

    // View Mode tap: select city (or clear selection when tapping empty space)
    if (!isEditing && d.mode === "pan" && !d.moved) {
      setSelected(d.tapHit ? { type: "city", id: d.tapHit.id } : null);
      return;
    }

    if (d.mode !== "move" || !d.moved) return;

    const { sx, sy } = getPointerCoords(e);
    const { gx, gy } = screenToGrid(sx, sy, viewportRef.current, viewAngleRef.current);
    const hit = d.hit;

    if (hit.type === "city") {
      const targetHit = occ.get(tileKey(gx, gy));
      if (targetHit && targetHit.type === "city" && targetHit.id !== hit.id) {
        commitConfig((prev) => {
          const a = prev.cities.find((c) => c.id === hit.id);
          const b = prev.cities.find((c) => c.id === targetHit.id);
          if (!a || !b) return prev;
          return {
            ...prev,
            cities: prev.cities.map((c) => {
              if (c.id === a.id) return { ...c, memberId: b.memberId };
              if (c.id === b.id) return { ...c, memberId: a.memberId };
              return c;
            }),
          };
        });
        setSelected({ type: "city", id: targetHit.id });
        notify("Swapped players between cities.", "ok");
        return;
      }
      if (canPlaceRect(config, gx, gy, 2, 2, { ignoreType: "city", ignoreId: hit.id, occ })) {
        commitConfig((prev) => ({
          ...prev,
          cities: prev.cities.map((c) => (c.id === hit.id ? { ...c, x: gx, y: gy } : c)),
        }));
      }
    } else if (hit.type === "trap") {
      if (canPlaceRect(config, gx, gy, 3, 3, { ignoreType: "trap", ignoreId: hit.id, occ })) {
        commitConfig((prev) => ({
          ...prev,
          traps: prev.traps.map((t) => (t.id === hit.id ? { ...t, x: gx, y: gy } : t)),
        }));
      }
    } else if (hit.type === "hq") {
      if (canPlaceRect(config, gx, gy, 3, 3, { ignoreType: "hq", ignoreId: hit.id, occ })) {
        commitConfig((prev) => ({
          ...prev,
          hqs: prev.hqs.map((h) => (h.id === hit.id ? { ...h, x: gx, y: gy } : h)),
        }));
      }
    }
  };

  const zoomBy = (factor) => {
    const v = viewportRef.current;
    const nextTS = Math.max(10, Math.min(56, v.tileSize * factor));
    if (Math.abs(nextTS - v.tileSize) < 0.01) return;
    const ratio = nextTS / v.tileSize;
    const cx = canvasSizeRef.current.w / 2;
    const cy = canvasSizeRef.current.h / 2;
    applyViewport({
      tileSize: nextTS,
      offsetX: cx - (cx - v.offsetX) * ratio,
      offsetY: cy - (cy - v.offsetY) * ratio,
    });
  };

  const fitView = () => {
    const size = canvasSizeRef.current;
    if (size.w <= 0 || size.h <= 0) return;
    viewportRef.current = computeFitViewport(configRef.current, size.w, size.h, viewAngleRef.current);
    scheduleRender();
  };

  const centerOnCity = (city) => {
    if (!city) return;
    setSelected({ type: "city", id: city.id });
    if (isEditing) setPanelTab("inspector");
    const size = canvasSizeRef.current;
    const nextTS = Math.max(viewportRef.current.tileSize, 26);
    const originCenter = gridToScreen(city.x + 1, city.y + 1, { tileSize: nextTS, offsetX: 0, offsetY: 0 }, viewAngleRef.current);
    applyViewport({
      tileSize: nextTS,
      offsetX: Math.round(size.w / 2 - originCenter.sx),
      offsetY: Math.round(size.h / 2 - originCenter.sy),
    });
  };

  // Multi-sort priority reorder
  const moveSortKey = (idx, dir) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= config.sortOrder.length) return;
    commitConfig((prev) => {
      const next = [...prev.sortOrder];
      [next[idx], next[nextIdx]] = [next[nextIdx], next[idx]];
      return { ...prev, sortOrder: next };
    });
  };

  const runAutoFill = () => {
    if (config.traps.length === 0) {
      notify("Place at least one Bear Trap before auto-filling.", "error");
      return;
    }
    const { config: nextCfg, placedCount } = autoFillBearMap({
      config,
      members,
      growth,
      labyrinthRanks,
      bearProfiles,
      sortOrder: config.sortOrder,
      includeUnassigned,
      keepUnlockedSlots,
    });
    commitConfig(nextCfg);
    notify(`Auto-filled ${placedCount} cities using ${config.sortOrder.map((k) => BEAR_SORT_KEYS.find((s) => s.key === k)?.label).join(" → ")}.`, "ok");
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const ok = await onSave(mapRecord.id, config);
      if (ok) setDirty(false);
    } finally {
      setSaving(false);
    }
  };

  // Roster pool (active members not yet seated on this map)
  const seatedIds = useMemo(() => new Set(config.cities.map((c) => c.memberId).filter(Boolean)), [config.cities]);
  const activeMembers = useMemo(() => (members || []).filter((m) => m.status !== "left"), [members]);
  const unplacedMembers = useMemo(() => {
    return activeMembers
      .filter((m) => !seatedIds.has(m.id))
      .filter((m) => {
        if (poolSearch && !matchesSearch(m, poolSearch)) return false;
        const p = profileById[m.id] || {};
        if (poolFilter === "none") return !p.primaryTrap;
        if (poolFilter !== "all") return p.primaryTrap === poolFilter || p.secondaryTrap === poolFilter;
        return true;
      })
      .sort((a, b) => (Number(growthById[b.id]?.power) || 0) - (Number(growthById[a.id]?.power) || 0));
  }, [activeMembers, seatedIds, poolSearch, poolFilter, profileById, growthById]);

  const vacantCount = useMemo(
    () => config.cities.filter((c) => c.memberId && memberById[c.memberId]?.status === "left").length,
    [config.cities, memberById]
  );

  const seatedCitiesSorted = useMemo(() => {
    return config.cities
      .filter((c) => c.memberId && memberById[c.memberId])
      .sort((a, b) => memberById[a.memberId].name.localeCompare(memberById[b.memberId].name));
  }, [config.cities, memberById]);

  const selectedCity = selected?.type === "city" ? config.cities.find((c) => c.id === selected.id) : null;
  const selectedTrap = selected?.type === "trap" ? config.traps.find((t) => t.id === selected.id) : null;
  const selectedHq = selected?.type === "hq" ? config.hqs.find((h) => h.id === selected.id) : null;

  const handleBack = () => {
    if (dirty && !window.confirm("You have unsaved changes to this Bear Map. Leave without saving?")) return;
    onBack();
  };

  const handleExportPng = async () => {
    try {
      await exportBearMapPng({ mapRecord, config, members, layers, trapFilter, viewAngle, allianceName });
      notify(`Bear Map PNG downloaded (${viewAngle === "iso" ? "45° view" : "top-down"}).`, "ok");
    } catch (err) {
      notify(`Couldn't export Bear Map PNG: ${err?.message || "unknown error"}`, "error");
    }
  };

  const handleExportExcel = async () => {
    try {
      await exportBearMapExcel({ mapRecord, config, members, growth, bearProfiles, labyrinthRanks });
      notify("Bear Map Excel coordinate sheet downloaded.", "ok");
    } catch (err) {
      notify(`Couldn't export Excel: ${err?.message || "unknown error"}`, "error");
    }
  };

  const handlePushDiscord = () => {
    const trapSummary = config.traps
      .map((t) => `**${t.label || t.id}**${t.time ? ` (${t.time})` : ""}`)
      .join(" · ");
    onSendDiscord?.({
      title: mapRecord.name,
      category: "bear",
      hasImage: true,
      defaultMode: "image",
      defaultCaption: `🐻 **${mapRecord.name}**${trapSummary ? ` — ${trapSummary}` : ""}\n${seatedIds.size} members seated · ${viewAngle === "iso" ? "45° in-game angle" : "top-down grid"}`,
      defaultText: `🐻 **${mapRecord.name}**${trapSummary ? ` — ${trapSummary}` : ""}\n${seatedIds.size} members seated`,
      buildPngBlob: () => renderBearMapPngBlob({ mapRecord, config, members, layers, trapFilter, viewAngle, allianceName }),
    });
  };

  const handleSyncLiveHive = async () => {
    setSyncingHive(true);
    try {
      const statsList = await fetchAllCombatStats();
      const withCoords = statsList.filter((s) => s.mapX != null && s.mapY != null);
      if (withCoords.length === 0) {
        notify("No live hive coordinates synced yet. Run Game Sync in Player Data first.", "info");
        return;
      }
      const plan = planLiveHiveSync(config, statsList, members);
      const changed = plan.moved.length + plan.added.length;
      if (changed === 0) {
        notify(
          `Hive already matches live game coords (${plan.unchanged} unchanged${
            plan.outOfBounds.length ? `, ${plan.outOfBounds.length} outside grid` : ""
          }).`,
          "info"
        );
        return;
      }
      const summary =
        `Update Bear Map from live game coordinates?\n\n` +
        `• Moved: ${plan.moved.length}\n` +
        `• Newly placed: ${plan.added.length}\n` +
        `• Unchanged: ${plan.unchanged}\n` +
        `• Outside grid bounds: ${plan.outOfBounds.length}\n` +
        `• Skipped (blocked tile): ${plan.skippedCollision.length}\n\n` +
        `You can press Ctrl+Z to undo anytime before saving.`;
      if (!window.confirm(summary)) return;
      commitConfig(plan.config);
      notify(`Updated ${changed} cities from live game coordinates (Ctrl+Z to undo).`, "ok");
    } catch (err) {
      notify(`Live hive sync failed: ${err?.message || "unknown error"}`, "error");
    } finally {
      setSyncingHive(false);
    }
  };

  const handleDeleteCurrentMap = () => {
    if (window.confirm(`Delete Bear Map "${mapRecord.name}"? Your Roster and Trap Preferences stay safe.`)) {
      onDelete(mapRecord.id);
    }
  };

  return (
    <div
      ref={editorWrapRef}
      className={isFullscreen ? "wsc-bear-fullscreen" : undefined}
      style={{ display: "flex", flexDirection: "column", gap: 10 }}
    >
      {/* Compact single-row HUD in View Mode; full action header in Edit Mode */}
      {!isEditing ? (
        <div className="wsc-card wsc-bear-view-hud">
          <button className="wsc-btn wsc-btn-sm" onClick={handleBack}>
            ← Maps
          </button>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginRight: 6, minWidth: 0 }}>
            <span style={{ fontWeight: 700, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {mapRecord.name}
            </span>
            <span style={{ fontSize: 11, color: "var(--steel-dim)", whiteSpace: "nowrap", fontFamily: "var(--font-mono)" }}>
              {seatedIds.size} seated{vacantCount > 0 ? <span style={{ color: "var(--danger)" }}> · {vacantCount} left</span> : ""}
            </span>
            {dirty && <span style={{ fontSize: 11, color: "var(--amber)", fontWeight: 700, whiteSpace: "nowrap" }}>● Unsaved</span>}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
            <button className={`wsc-chip ${trapFilter === "ALL" ? "active" : ""}`} onClick={() => setTrapFilter("ALL")}>
              ALL
            </button>
            {config.traps.map((t) => (
              <button
                key={t.id}
                className={`wsc-chip ${trapFilter === t.id ? "active" : ""}`}
                style={trapFilter === t.id ? { borderColor: t.color, color: t.color } : undefined}
                onClick={() => setTrapFilter(t.id)}
              >
                {t.label}
                {t.time ? ` · ${t.time}` : ""}
              </button>
            ))}
            {config.traps.length >= 2 && (
              <button className={`wsc-chip ${trapFilter === "BRIDGE" ? "active" : ""}`} onClick={() => setTrapFilter("BRIDGE")}>
                Bridge
              </button>
            )}
          </div>

          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <select
              className="wsc-select"
              style={{ width: 175, padding: "5px 8px", fontSize: 12 }}
              value={selectedCity?.id || ""}
              onChange={(e) => {
                const c = config.cities.find((x) => x.id === e.target.value);
                if (c) centerOnCity(c);
              }}
            >
              <option value="">Jump to player… ({seatedCitiesSorted.length})</option>
              {seatedCitiesSorted.map((c) => (
                <option key={c.id} value={c.id}>
                  {memberById[c.memberId]?.name} ({formatGameXY(c.x, c.y, config)})
                </option>
              ))}
            </select>
            <button
              type="button"
              className={`wsc-chip ${viewAngle === "iso" ? "active" : ""}`}
              onClick={toggleViewAngle}
              title="Toggle between Top-Down Grid and 45° In-Game Diamond View"
            >
              <Compass size={12} /> 45° View
            </button>
            <button
              type="button"
              className={`wsc-chip ${layers.territory ? "active" : ""}`}
              onClick={() => setLayers((l) => ({ ...l, territory: !l.territory }))}
              title="Show 15×15 HQ and 7×7 Banner territory coverage"
            >
              <Shield size={12} /> Territory
            </button>
            <ActionMenu
              label="Share / Export"
              icon={<Download size={13} />}
              items={[
                {
                  label: "Send to Discord",
                  icon: <Send size={13} color="var(--frost)" />,
                  onClick: handlePushDiscord,
                },
                {
                  label: "Export PNG graphic",
                  icon: <ImageIcon size={13} />,
                  onClick: handleExportPng,
                },
                {
                  label: "Export Excel (.xlsx)",
                  icon: <Download size={13} />,
                  onClick: handleExportExcel,
                },
              ]}
            />
            {dirty && (
              <button className="wsc-btn wsc-btn-sm wsc-btn-primary" onClick={handleSave} disabled={saving}>
                <Save size={13} /> {saving ? "Saving…" : "Save"}
              </button>
            )}
            <button
              className="wsc-btn wsc-btn-sm wsc-btn-primary"
              onClick={() => {
                setTool("select");
                setIsEditing(true);
              }}
            >
              <Edit3 size={13} /> Edit Map
            </button>
            <button
              type="button"
              className="wsc-btn wsc-btn-sm wsc-btn-icon"
              onClick={toggleFullscreen}
              title={isFullscreen ? "Exit fullscreen (F)" : "Fullscreen map (F)"}
              aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen map"}
            >
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Edit Mode Top Header (Delete Map relocated here) */}
          <div
            className="wsc-card"
            style={{
              padding: "10px 14px",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <button className="wsc-btn wsc-btn-sm" onClick={handleBack}>
                ← Maps
              </button>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8 }}>
                  {mapRecord.name}
                  <span style={{ fontSize: 11, color: "var(--frost)", fontWeight: 600 }}>· Editing</span>
                  {dirty && <span style={{ fontSize: 11, color: "var(--amber)", fontWeight: 600 }}>● Unsaved</span>}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--steel-dim)" }}>
                  {config.width}×{config.height} grid · {config.traps.length} trap{config.traps.length !== 1 ? "s" : ""} · {seatedIds.size} seated
                  {unplacedMembers.length > 0 ? ` · ${unplacedMembers.length} unplaced` : ""}
                  {vacantCount > 0 && <span style={{ color: "var(--danger)", marginLeft: 8 }}>· {vacantCount} VACANT (left)</span>}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <button className="wsc-btn wsc-btn-sm" onClick={onOpenProfiles} title="Set trap preferences & Bear rally scores">
                <Sliders size={13} /> Trap Prefs
              </button>
              <button
                type="button"
                className="wsc-btn wsc-btn-sm"
                disabled={syncingHive}
                onClick={handleSyncLiveHive}
                title="Move cities to their latest synced live game (X, Y) coordinates (Ctrl+Z to undo)"
              >
                <RefreshCw size={13} className={syncingHive ? "wsc-spin" : ""} /> {syncingHive ? "Syncing…" : "Sync Live Hive"}
              </button>
              <button className="wsc-btn wsc-btn-sm" onClick={undo} disabled={!history.length} title="Undo (Ctrl+Z)">
                <Undo2 size={13} />
              </button>
              <button className="wsc-btn wsc-btn-sm" onClick={redo} disabled={!future.length} title="Redo (Ctrl+Y)">
                <Redo2 size={13} />
              </button>
              <button className="wsc-btn wsc-btn-sm wsc-btn-primary" onClick={handleSave} disabled={saving || !dirty}>
                <Save size={13} /> {saving ? "Saving…" : "Save Map"}
              </button>
              <button
                className="wsc-btn wsc-btn-sm"
                onClick={() => {
                  setPlacingMemberId("");
                  setTool("select");
                  setIsEditing(false);
                }}
              >
                <Eye size={13} /> View Mode
              </button>
              <button
                type="button"
                className="wsc-btn wsc-btn-sm wsc-btn-icon"
                onClick={toggleFullscreen}
                title={isFullscreen ? "Exit fullscreen (F)" : "Fullscreen map (F)"}
                aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen map"}
              >
                {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
              <button
                type="button"
                className="wsc-btn wsc-btn-sm wsc-btn-danger"
                onClick={handleDeleteCurrentMap}
                title="Delete this Bear Map"
              >
                <Trash2 size={13} /> Delete
              </button>
            </div>
          </div>

          {/* Combined Edit Toolbar + Trap Filter Bar (saves vertical canvas space) */}
          <div className="wsc-card" style={{ padding: "8px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <button className={`wsc-chip ${tool === "select" ? "active" : ""}`} onClick={() => setTool("select")}>
              <MousePointer size={12} /> Select
            </button>
            <button className={`wsc-chip ${tool === "city" ? "active" : ""}`} onClick={() => setTool("city")}>
              <Home size={12} /> City
            </button>
            {!isTypeLocked("trap", config.lockMode) && (
              <button className={`wsc-chip ${tool === "trap" ? "active" : ""}`} onClick={() => setTool("trap")}>
                <Target size={12} /> Trap
              </button>
            )}
            {!isTypeLocked("banner", config.lockMode) && (
              <button className={`wsc-chip ${tool === "banner" ? "active" : ""}`} onClick={() => setTool("banner")}>
                <Flag size={12} /> Banner
              </button>
            )}
            {!isTypeLocked("hq", config.lockMode) && (
              <button className={`wsc-chip ${tool === "hq" ? "active" : ""}`} onClick={() => setTool("hq")}>
                <Shield size={12} /> HQ
              </button>
            )}
            {!isTypeLocked("mine", config.lockMode) && (
              <>
                <button className={`wsc-chip ${tool === "mine" ? "active" : ""}`} onClick={() => setTool("mine")}>
                  <Pickaxe size={12} /> Mine
                </button>
                {tool === "mine" && (
                  <select
                    className="wsc-select"
                    style={{ width: 82, padding: "4px 6px", fontSize: 11.5 }}
                    value={mineKind}
                    onChange={(e) => setMineKind(e.target.value)}
                  >
                    {MINE_KINDS.map((k) => (
                      <option key={k.key} value={k.key}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                )}
                <button className={`wsc-chip ${tool === "terrain" ? "active" : ""}`} onClick={() => setTool("terrain")}>
                  <Mountain size={12} /> Lake
                </button>
                <button className={`wsc-chip ${tool === "border" ? "active" : ""}`} onClick={() => setTool("border")}>
                  <Layers size={12} /> Border
                </button>
              </>
            )}
            <button className={`wsc-chip ${tool === "eraser" ? "active" : ""}`} onClick={() => setTool("eraser")}>
              <Eraser size={12} /> Erase
            </button>

            <span style={{ width: 1, height: 20, background: "var(--border)", margin: "0 4px" }} />

            <div style={{ display: "inline-flex", alignItems: "center", gap: 3 }} title="Choose which map layers stay locked">
              {LOCK_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`wsc-chip ${config.lockMode === m.id ? "active" : ""}`}
                  style={{ padding: "4px 8px", fontSize: 11 }}
                  onClick={() => setLockMode(m.id)}
                  title={m.hint}
                >
                  {m.id === "none" ? <Unlock size={11} /> : <Lock size={11} />} {m.label}
                </button>
              ))}
            </div>

            <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`wsc-chip ${viewAngle === "iso" ? "active" : ""}`}
                style={{ padding: "4px 8px", fontSize: 11 }}
                onClick={toggleViewAngle}
                title="Toggle 45° in-game view"
              >
                <Compass size={11} /> 45° View
              </button>
              {[
                ["cities", "Cities"],
                ["banners", "Banners"],
                ["mines", "Mines"],
                ["rings", "Rings"],
                ["territory", "Territory"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={`wsc-chip ${layers[key] ? "active" : ""}`}
                  style={{ padding: "4px 8px", fontSize: 11 }}
                  onClick={() => setLayers((l) => ({ ...l, [key]: !l[key] }))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Trap Filter Pills + Jump-to-Player Row */}
          <div
            style={{
              paddingTop: 8,
              borderTop: "1px solid var(--border-soft)",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 6,
            }}
          >
            <button className={`wsc-chip ${trapFilter === "ALL" ? "active" : ""}`} onClick={() => setTrapFilter("ALL")}>
              ALL
            </button>
            {config.traps.map((t) => (
              <button
                key={t.id}
                className={`wsc-chip ${trapFilter === t.id ? "active" : ""}`}
                style={trapFilter === t.id ? { borderColor: t.color, color: t.color } : undefined}
                onClick={() => setTrapFilter(t.id)}
              >
                {t.label}
                {t.time ? ` · ${t.time}` : ""}
              </button>
            ))}
            {config.traps.length >= 2 && (
              <button className={`wsc-chip ${trapFilter === "BRIDGE" ? "active" : ""}`} onClick={() => setTrapFilter("BRIDGE")}>
                Bridge (Multi-Trap)
              </button>
            )}
            <select
              className="wsc-select"
              style={{ marginLeft: "auto", width: 205, padding: "5px 8px", fontSize: 12 }}
              value={selectedCity?.id || ""}
              onChange={(e) => {
                const c = config.cities.find((x) => x.id === e.target.value);
                if (c) centerOnCity(c);
              }}
            >
              <option value="">Jump to player… ({seatedCitiesSorted.length})</option>
              {seatedCitiesSorted.map((c) => (
                <option key={c.id} value={c.id}>
                  {memberById[c.memberId]?.name} ({formatGameXY(c.x, c.y, config)})
                </option>
              ))}
            </select>
          </div>
          </div>
        </>
      )}

      {/* Main Canvas: Full-Width in View Mode, Split with Right Panel in Edit Mode */}
      <div className={isEditing ? "wsc-bear-workspace" : ""}>
        <div
          ref={containerRef}
          className="wsc-card wsc-bear-canvas-wrap"
          style={{ padding: 0, overflow: "hidden", position: "relative", minHeight: 380 }}
        >
          {isEditing && placingMemberId && (
            <div
              style={{
                position: "absolute",
                top: 10,
                left: 10,
                zIndex: 5,
                background: "var(--surface-overlay)",
                border: "1px solid var(--frost)",
                borderRadius: 8,
                padding: "6px 10px",
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>
                Click a tile or existing city to seat <strong>{memberById[placingMemberId]?.name}</strong>
              </span>
              <button className="wsc-btn wsc-btn-sm" style={{ padding: "2px 7px", fontSize: 11 }} onClick={() => setPlacingMemberId("")}>
                Cancel
              </button>
            </div>
          )}

          {/* View Mode Floating Player Info Card */}
          {!isEditing && selectedCity && (() => {
            const m = cityMetrics(selectedCity, config);
            const member = selectedCity.memberId ? memberById[selectedCity.memberId] : null;
            const bp = selectedCity.memberId ? profileById[selectedCity.memberId] : null;
            const g = selectedCity.memberId ? growthById[selectedCity.memberId] : null;
            const lab = selectedCity.memberId ? labyrinthRanks[selectedCity.memberId]?.rank : null;
            return (
              <div className="wsc-bear-player-card">
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <span style={{ width: 9, height: 9, borderRadius: 99, background: m.trapColor, flexShrink: 0 }} />
                      <strong style={{ fontSize: 14.5 }}>{member ? member.name : "Empty City Slot"}</strong>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--frost)", fontWeight: 700, marginTop: 3 }}>
                      {m.trapId || "Hive"} · Ring R{m.ring} · ~{m.marchSec}s march
                    </div>
                    {selectedCity.memberId && formatMemberPref(selectedCity.memberId) && (
                      <div style={{ fontSize: 10.5, color: "var(--amber)", marginTop: 3 }}>
                        Prefers: {formatMemberPref(selectedCity.memberId)}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="wsc-btn wsc-btn-sm"
                    style={{ padding: "2px 5px" }}
                    onClick={() => setSelected(null)}
                    aria-label="Close player card"
                  >
                    <X size={13} />
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
                  <div style={{ background: "var(--surface-sub)", border: "1px solid var(--border-soft)", borderRadius: 8, padding: "6px 9px" }}>
                    <div style={{ fontSize: 10, color: "var(--steel-dim)", textTransform: "uppercase" }}>Hive Spot</div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--white)", marginTop: 2 }}>
                      {formatGameXY(selectedCity.x, selectedCity.y, config)}
                    </div>
                  </div>
                  <div style={{ background: "var(--surface-sub)", border: "1px solid var(--border-soft)", borderRadius: 8, padding: "6px 9px" }}>
                    <div style={{ fontSize: 10, color: "var(--steel-dim)", textTransform: "uppercase" }}>Rally / Lab / Pwr</div>
                    <div style={{ fontSize: 11.5, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--frost-bright)", marginTop: 2 }}>
                      {bp?.rallyScore ? fmtPower(bp.rallyScore) : "—"} · {lab ? `#${lab}` : "—"} · {g?.power ? fmtPower(g.power) : "—"}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="wsc-bear-zoom-fabs">
            <button type="button" className="wsc-bear-fab" onClick={() => zoomBy(1.18)} title="Zoom in">
              <ZoomIn size={15} />
            </button>
            <button type="button" className="wsc-bear-fab" onClick={() => zoomBy(0.84)} title="Zoom out">
              <ZoomOut size={15} />
            </button>
            <button type="button" className="wsc-bear-fab" onClick={fitView} title="Fit map">
              <Scan size={14} />
            </button>
          </div>
          <canvas
            ref={canvasRef}
            style={{
              width: canvasSize.w,
              height: canvasSize.h,
              display: "block",
              touchAction: "none",
              cursor: !isEditing || tool === "select" ? "grab" : "crosshair",
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={() => {
              hoverCellRef.current = null;
              updateHoverReadout(null);
              if (isEditingRef.current) scheduleRender();
            }}
          />
          <div
            style={{
              padding: "7px 12px",
              borderTop: "1px solid var(--border-soft)",
              background: "var(--surface-sub)",
              fontSize: 11.5,
              color: "var(--steel-dim)",
              display: "flex",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <span>
              {isEditing
                ? "Drag empty space to pan · Scroll / pinch to zoom · Drag city onto city to swap · Ctrl+Z/Y undo · F fullscreen"
                : "Drag to pan · Scroll / pinch to zoom · Click any city to inspect spot · F fullscreen"}
            </span>
            <span ref={hoverCoordsRef} style={{ fontFamily: "var(--font-mono)", color: "var(--frost)", minWidth: 84, textAlign: "right" }} />
          </div>
        </div>

        {/* De-cluttered 2-Tab Right Panel (only shown in Edit Mode) */}
        {isEditing && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
            <div className="wsc-tabs" style={{ width: "100%", display: "flex" }}>
              <button
                type="button"
                className={`wsc-tab ${panelTab === "autofill" ? "active" : ""}`}
                style={{ flex: 1, fontSize: 12, padding: "6px 8px" }}
                onClick={() => setPanelTab("autofill")}
              >
                Auto-Fill &amp; Pool
              </button>
              <button
                type="button"
                className={`wsc-tab ${panelTab === "inspector" ? "active" : ""}`}
                style={{ flex: 1, fontSize: 12, padding: "6px 8px" }}
                onClick={() => setPanelTab("inspector")}
              >
                Inspector &amp; Grid
              </button>
            </div>

            {panelTab === "inspector" ? (
              <>
                {selectedCity && (
                  <div className="wsc-card" style={{ padding: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
                      <div style={{ fontWeight: 700, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {selectedCity.memberId ? memberById[selectedCity.memberId]?.name || "Unknown" : "Empty City Slot"}
                      </div>
                      <button
                        className={`wsc-chip ${selectedCity.locked ? "active" : ""}`}
                        onClick={() =>
                          commitConfig((prev) => ({
                            ...prev,
                            cities: prev.cities.map((c) => (c.id === selectedCity.id ? { ...c, locked: !c.locked } : c)),
                          }))
                        }
                        title="Pinned cities stay locked in place during Auto-Fill"
                      >
                        {selectedCity.locked ? <Lock size={11} /> : <Unlock size={11} />} {selectedCity.locked ? "City Pinned" : "Pin City"}
                      </button>
                    </div>
                    {(() => {
                      const m = cityMetrics(selectedCity, config);
                      const bp = selectedCity.memberId ? profileById[selectedCity.memberId] : null;
                      const g = selectedCity.memberId ? growthById[selectedCity.memberId] : null;
                      const lab = selectedCity.memberId ? labyrinthRanks[selectedCity.memberId]?.rank : null;
                      const prefText = formatMemberPref(selectedCity.memberId);
                      return (
                        <div style={{ fontSize: 12, color: "var(--steel)", display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
                          <div>
                            Zone: <strong style={{ color: m.trapColor }}>{m.trapId || "—"}</strong> · Ring <strong>R{m.ring}</strong> · Est.{" "}
                            <strong>~{m.marchSec}s</strong> ·{" "}
                            <span style={{ fontFamily: "var(--font-mono)", color: "var(--frost)" }}>
                              {formatGameXY(selectedCity.x, selectedCity.y, config)}
                            </span>
                          </div>
                          {prefText && (
                            <div style={{ fontSize: 11.5, color: "var(--amber)" }}>
                              Trap Pref: <strong>{prefText}</strong>
                            </div>
                          )}
                          {selectedCity.memberId && (
                            <div style={{ fontFamily: "var(--font-mono)", fontSize: 11.5 }}>
                              Rally: {bp?.rallyScore ? fmtPower(bp.rallyScore) : "—"} · Lab: {lab ? `#${lab}` : "—"} · Pwr:{" "}
                              {g?.power ? fmtPower(g.power) : "—"}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {selectedCity.memberId && (
                        <button
                          className="wsc-btn wsc-btn-sm"
                          onClick={() =>
                            commitConfig((prev) => ({
                              ...prev,
                              cities: prev.cities.map((c) => (c.id === selectedCity.id ? { ...c, memberId: "", locked: false } : c)),
                            }))
                          }
                        >
                          Unseat Player
                        </button>
                      )}
                      <button
                        className="wsc-btn wsc-btn-sm"
                        style={{ color: "var(--danger)" }}
                        onClick={() => {
                          commitConfig((prev) => ({ ...prev, cities: prev.cities.filter((c) => c.id !== selectedCity.id) }));
                          setSelected(null);
                        }}
                      >
                        <Trash2 size={12} /> Remove Slot
                      </button>
                    </div>
                  </div>
                )}

                {selectedTrap && (
                  <div className="wsc-card" style={{ padding: 14 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>Bear Trap Settings ({selectedTrap.id})</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                      <div>
                        <label className="wsc-label">Label</label>
                        <input
                          className="wsc-input"
                          style={{ padding: "5px 8px", fontSize: 12 }}
                          value={selectedTrap.label}
                          onChange={(e) =>
                            commitConfig((prev) => ({
                              ...prev,
                              traps: prev.traps.map((t) => (t.id === selectedTrap.id ? { ...t, label: e.target.value } : t)),
                            }))
                          }
                        />
                      </div>
                      <div>
                        <label className="wsc-label">UTC Time</label>
                        <input
                          className="wsc-input"
                          style={{ padding: "5px 8px", fontSize: 12 }}
                          placeholder="e.g. 14:00 UTC"
                          value={selectedTrap.time || ""}
                          onChange={(e) =>
                            commitConfig((prev) => ({
                              ...prev,
                              traps: prev.traps.map((t) => (t.id === selectedTrap.id ? { ...t, time: e.target.value } : t)),
                            }))
                          }
                        />
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <div style={{ display: "flex", gap: 5 }}>
                        {TRAP_COLORS.map((col) => (
                          <button
                            key={col}
                            type="button"
                            onClick={() =>
                              commitConfig((prev) => ({
                                ...prev,
                                traps: prev.traps.map((t) => (t.id === selectedTrap.id ? { ...t, color: col } : t)),
                              }))
                            }
                            style={{
                              width: 18,
                              height: 18,
                              borderRadius: 99,
                              background: col,
                              border: selectedTrap.color === col ? "2px solid #fff" : "1px solid rgba(255,255,255,0.2)",
                              cursor: "pointer",
                            }}
                          />
                        ))}
                      </div>
                      {!isTypeLocked("trap", config.lockMode) && (
                        <button
                          className="wsc-btn wsc-btn-sm"
                          style={{ color: "var(--danger)" }}
                          onClick={() => {
                            commitConfig((prev) => ({ ...prev, traps: prev.traps.filter((t) => t.id !== selectedTrap.id) }));
                            setSelected(null);
                          }}
                        >
                          <Trash2 size={12} /> Delete Trap
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {selectedHq && (
                  <div className="wsc-card" style={{ padding: 14 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>Alliance HQ</div>
                    <label className="wsc-label">Label</label>
                    <input
                      className="wsc-input"
                      style={{ padding: "5px 8px", fontSize: 12, marginBottom: 8 }}
                      value={selectedHq.label || ""}
                      onChange={(e) =>
                        commitConfig((prev) => ({
                          ...prev,
                          hqs: prev.hqs.map((h) => (h.id === selectedHq.id ? { ...h, label: e.target.value } : h)),
                        }))
                      }
                    />
                    {!isTypeLocked("hq", config.lockMode) && (
                      <button
                        className="wsc-btn wsc-btn-sm"
                        style={{ color: "var(--danger)" }}
                        onClick={() => {
                          commitConfig((prev) => ({ ...prev, hqs: prev.hqs.filter((h) => h.id !== selectedHq.id) }));
                          setSelected(null);
                        }}
                      >
                        <Trash2 size={12} /> Delete HQ
                      </button>
                    )}
                  </div>
                )}

                {!selectedCity && !selectedTrap && !selectedHq && (
                  <div className="wsc-card" style={{ padding: 14, fontSize: 12.5, color: "var(--steel-dim)", lineHeight: 1.45 }}>
                    Click any city, trap, or HQ on the map to inspect coordinates, pin a city, or update trap labels &amp; UTC times.
                  </div>
                )}

                {/* Expand Grid Card */}
                <div className="wsc-card" style={{ padding: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>Expand Grid</div>
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--frost)" }}>
                      {config.width} × {config.height}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--steel-dim)", marginBottom: 10 }}>
                    Grow beyond 30×24 up to 80×80. In-game X:Y coordinates stay calibrated automatically.
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                    <button type="button" className="wsc-btn wsc-btn-sm" disabled={config.height >= 80} onClick={() => expandGrid("north")}>
                      +4 North
                    </button>
                    <button type="button" className="wsc-btn wsc-btn-sm" disabled={config.height >= 80} onClick={() => expandGrid("south")}>
                      +4 South
                    </button>
                    <button type="button" className="wsc-btn wsc-btn-sm" disabled={config.width >= 80} onClick={() => expandGrid("west")}>
                      +4 West
                    </button>
                    <button type="button" className="wsc-btn wsc-btn-sm" disabled={config.width >= 80} onClick={() => expandGrid("east")}>
                      +4 East
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Multi-Sort Auto-Fill Card */}
                <div className="wsc-card" style={{ padding: 14 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 4, display: "flex", alignItems: "center", gap: 6 }}>
                    <Sparkles size={14} color="var(--frost)" /> Multi-Sort Auto-Fill
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--steel-dim)", marginBottom: 8 }}>
                    1st: <strong style={{ color: "var(--frost)" }}>Preferred Trap Time</strong> → then tie-break order (pinned cities stay locked):
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 5, marginBottom: 10 }}>
                    {config.sortOrder.map((key, idx) => {
                      const label = BEAR_SORT_KEYS.find((k) => k.key === key)?.label || key;
                      return (
                        <div
                          key={key}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "6px 9px",
                            borderRadius: 8,
                            background: "var(--surface-sub)",
                            border: "1px solid var(--border-soft)",
                            fontSize: 12.5,
                          }}
                        >
                          <span>
                            <strong style={{ color: "var(--frost)", fontFamily: "var(--font-mono)", marginRight: 6 }}>{idx + 1}.</strong>
                            {label}
                          </span>
                          <div style={{ display: "flex", gap: 3 }}>
                            <button
                              className="wsc-btn wsc-btn-sm"
                              style={{ padding: "2px 5px" }}
                              disabled={idx === 0}
                              onClick={() => moveSortKey(idx, -1)}
                              title="Move priority up"
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              className="wsc-btn wsc-btn-sm"
                              style={{ padding: "2px 5px" }}
                              disabled={idx === config.sortOrder.length - 1}
                              onClick={() => moveSortKey(idx, 1)}
                              title="Move priority down"
                            >
                              <ArrowDown size={11} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "var(--steel)", marginBottom: 5, cursor: "pointer" }}>
                    <input type="checkbox" checked={includeUnassigned} onChange={(e) => setIncludeUnassigned(e.target.checked)} />
                    Include members with no trap preference
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "var(--steel)", marginBottom: 10, cursor: "pointer" }}>
                    <input type="checkbox" checked={keepUnlockedSlots} onChange={(e) => setKeepUnlockedSlots(e.target.checked)} />
                    Keep existing city slot positions
                  </label>
                  <button className="wsc-btn wsc-btn-primary" style={{ width: "100%" }} onClick={runAutoFill}>
                    <Sparkles size={14} /> Auto-Fill Hive From Roster
                  </button>
                </div>

                {/* Searchable Unplaced Roster Pool */}
                <div className="wsc-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5, display: "flex", alignItems: "center", gap: 6 }}>
                      <Users size={14} color="var(--frost)" /> Unplaced ({unplacedMembers.length})
                    </div>
                    <select
                      className="wsc-select"
                      style={{ width: 122, padding: "4px 6px", fontSize: 11.5 }}
                      value={poolFilter}
                      onChange={(e) => setPoolFilter(e.target.value)}
                    >
                      <option value="all">All traps</option>
                      {trapPrefOptions
                        .filter((o) => o.value)
                        .map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      <option value="none">No pref</option>
                    </select>
                  </div>
                  <div className="wsc-search" style={{ padding: "0 9px" }}>
                    <Search size={13} color="var(--steel-dim)" />
                    <input
                      style={{ padding: "6px 0", fontSize: 12.5 }}
                      placeholder="Search name, alias, Game ID…"
                      value={poolSearch}
                      onChange={(e) => setPoolSearch(e.target.value)}
                    />
                    {poolSearch && (
                      <button
                        type="button"
                        className="wsc-search-clear"
                        onClick={() => setPoolSearch("")}
                        aria-label="Clear search"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                  <div style={{ maxHeight: 260, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
                    {unplacedMembers.length === 0 ? (
                      <div style={{ fontSize: 12, color: "var(--steel-dim)", padding: "12px 4px", textAlign: "center" }}>
                        Everyone matching this filter is seated!
                      </div>
                    ) : (
                      unplacedMembers.map((m) => {
                        const bp = profileById[m.id];
                        const g = growthById[m.id];
                        const lab = labyrinthRanks[m.id]?.rank;
                        const onOther = otherMapByMember[m.id];
                        const isPicking = placingMemberId === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setPlacingMemberId(isPicking ? "" : m.id);
                              if (!isPicking) {
                                setPoolSearch("");
                                setTool("city");
                              }
                            }}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 6,
                              padding: "6px 8px",
                              borderRadius: 8,
                              border: `1px solid ${isPicking ? "var(--frost)" : "var(--border-soft)"}`,
                              background: isPicking ? "var(--accent-soft)" : "var(--surface-sub)",
                              color: "var(--white)",
                              cursor: "pointer",
                              textAlign: "left",
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {m.name}
                              </div>
                              <div style={{ fontSize: 10.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
                                {bp?.primaryTrap ? `${bp.primaryTrap}${bp.secondaryTrap ? `+${bp.secondaryTrap}` : ""}` : "No pref"}
                                {bp?.rallyScore ? ` · ${fmtPower(bp.rallyScore)}` : ""}
                                {lab ? ` · #${lab}` : ""}
                                {g?.power ? ` · ${fmtPower(g.power)}` : ""}
                              </div>
                              {onOther && (
                                <div style={{ fontSize: 10, color: "var(--amber)" }}>Also on: {onOther}</div>
                              )}
                            </div>
                            <span style={{ fontSize: 10.5, color: isPicking ? "var(--frost-bright)" : "var(--steel-dim)", flexShrink: 0 }}>
                              {isPicking ? "Placing…" : "Place"}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function BearMapTab({
  bearMaps,
  bearProfiles,
  loading,
  members,
  growth,
  liveHiveRows = [],
  lastSyncedAt = "",
  allianceName = "NFG",
  onCreateMap,
  onSaveMap,
  onDeleteMap,
  onSaveProfiles,
  onSendDiscord,
  notify,
  isGuest = false,
}) {
  const hasLiveHive = useMemo(
    () => (liveHiveRows || []).some((r) => r?.mapX != null && r?.mapY != null),
    [liveHiveRows]
  );
  const [viewMode, setViewMode] = useState(() => (isGuest || hasLiveHive ? "live" : "plans"));
  const [openMapId, setOpenMapId] = useState(null);
  const [openInEdit, setOpenInEdit] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showProfiles, setShowProfiles] = useState(false);

  useEffect(() => {
    if (hasLiveHive && viewMode === "plans" && !openMapId && (bearMaps || []).length === 0) {
      setViewMode("live");
    }
  }, [hasLiveHive]); // eslint-disable-line react-hooks/exhaustive-deps

  const openMap = useMemo(() => (bearMaps || []).find((m) => m.id === openMapId) || null, [bearMaps, openMapId]);

  if (loading) {
    return (
      <div className="wsc-card" style={{ textAlign: "center", padding: 36, color: "var(--steel)" }}>
        Loading Bear Maps…
      </div>
    );
  }

  if (isGuest) {
    return (
      <LiveHiveView
        baseMap={bearMaps?.[0] || null}
        liveHiveRows={liveHiveRows}
        lastSyncedAt={lastSyncedAt}
        members={members}
        growth={growth}
        bearProfiles={[]}
        allianceName={allianceName}
        isGuest
        notify={notify}
      />
    );
  }

  return (
    <>
      {openMap ? (
        <BearMapEditor
          key={openMap.id}
          mapRecord={openMap}
          allMaps={bearMaps}
          members={members}
          growth={growth}
          bearProfiles={bearProfiles}
          allianceName={allianceName}
          initialEdit={openInEdit}
          onBack={() => {
            setOpenMapId(null);
            setOpenInEdit(false);
          }}
          onSave={onSaveMap}
          onDelete={async (id) => {
            await onDeleteMap(id);
            setOpenMapId(null);
          }}
          onOpenProfiles={() => setShowProfiles(true)}
          onSendDiscord={onSendDiscord}
          notify={notify}
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {hasLiveHive && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
              <div className="wsc-tabs">
                <button
                  type="button"
                  className={`wsc-tab ${viewMode === "live" ? "active" : ""}`}
                  onClick={() => setViewMode("live")}
                >
                  Live Hive
                </button>
                <button
                  type="button"
                  className={`wsc-tab ${viewMode === "plans" ? "active" : ""}`}
                  onClick={() => setViewMode("plans")}
                >
                  Saved Plans ({(bearMaps || []).length})
                </button>
              </div>
              {viewMode === "live" && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="wsc-btn wsc-btn-sm" onClick={() => setShowProfiles(true)}>
                    <Sliders size={13} /> Trap Prefs ({(bearProfiles || []).length})
                  </button>
                  <button type="button" className="wsc-btn wsc-btn-sm wsc-btn-primary" onClick={() => setShowNew(true)}>
                    <Plus size={13} /> New Plan
                  </button>
                </div>
              )}
            </div>
          )}

          {hasLiveHive && viewMode === "live" ? (
            <LiveHiveView
              baseMap={bearMaps?.[0] || null}
              liveHiveRows={liveHiveRows}
              lastSyncedAt={lastSyncedAt}
              members={members}
              growth={growth}
              bearProfiles={bearProfiles}
              allianceName={allianceName}
              onOpenProfiles={() => setShowProfiles(true)}
              onCreateDraft={async (payload) => {
                const created = await onCreateMap(payload);
                if (created) {
                  setOpenInEdit(true);
                  setOpenMapId(created.id);
                }
              }}
              onSendDiscord={onSendDiscord}
              notify={notify}
            />
          ) : (
          <>
          <div
            className="wsc-card"
            style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: 16, display: "flex", alignItems: "center", gap: 8 }}>
                <MapIcon size={17} color="var(--frost)" /> Bear Trap Hive Maps
              </div>
              <div style={{ fontSize: 12.5, color: "var(--steel-dim)", marginTop: 3 }}>
                Multi-trap hive layouts powered by your live roster &amp; Trap Preferences.
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="wsc-btn" onClick={() => setShowProfiles(true)}>
                <Sliders size={14} /> Trap Prefs &amp; Rally Scores ({(bearProfiles || []).length})
              </button>
              <button className="wsc-btn wsc-btn-primary" onClick={() => setShowNew(true)}>
                <Plus size={14} /> New Bear Map
              </button>
            </div>
          </div>

          {!bearMaps || bearMaps.length === 0 ? (
            <div className="wsc-card" style={{ textAlign: "center", paddingBottom: 28 }}>
              <EmptyState
                title="No Bear Maps yet"
                body="Create NFG's State 713 starter map (BT1 + BT2 + BT3) or a standalone Trap 4 hive, then auto-fill directly from your live Roster."
              />
              <button className="wsc-btn wsc-btn-primary" onClick={() => setShowNew(true)}>
                <Plus size={14} /> Create First Bear Map
              </button>
            </div>
          ) : (
            <div className="wsc-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
              {bearMaps.map((m) => {
                const traps = m.config?.traps || [];
                const cities = m.config?.cities || [];
                const seated = cities.filter((c) => c.memberId).length;
                return (
                  <div
                    key={m.id}
                    className="wsc-card wsc-card-interactive"
                    onClick={() => {
                      setOpenInEdit(false);
                      setOpenMapId(m.id);
                    }}
                    style={{ display: "flex", flexDirection: "column", gap: 10 }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{m.name}</div>
                        <div style={{ fontSize: 12, color: "var(--steel-dim)", marginTop: 2 }}>
                          {m.date ? fmtDate(m.date) : "Saved hive layout"}
                        </div>
                      </div>
                      <button
                        className="wsc-btn wsc-btn-sm"
                        title="Clone map"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const created = await onCreateMap({
                            name: `${m.name} (Copy)`,
                            date: todayStr(),
                            config: JSON.parse(JSON.stringify(normalizeConfig(m.config))),
                          });
                          if (created) setOpenMapId(created.id);
                        }}
                      >
                        <Copy size={12} />
                      </button>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                      {traps.map((t) => (
                        <span
                          key={t.id}
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 99,
                            background: `${t.color || "#6FCBEA"}22`,
                            border: `1px solid ${t.color || "#6FCBEA"}66`,
                            color: t.color || "#6FCBEA",
                          }}
                        >
                          {t.label}
                          {t.time ? ` · ${t.time}` : ""}
                        </span>
                      ))}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--steel)", fontFamily: "var(--font-mono)" }}>
                      {seated} players seated · {(m.config?.banners || []).length} banners · {(m.config?.mines || []).length} mines
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </>
          )}
        </div>
      )}

      {showNew && (
        <NewBearMapModal
          bearMaps={bearMaps || []}
          onClose={() => setShowNew(false)}
          onCreate={async (payload) => {
            const created = await onCreateMap(payload);
            setShowNew(false);
            if (created) {
              setOpenInEdit(true);
              setOpenMapId(created.id);
            }
          }}
        />
      )}

      {showProfiles && (
        <BearProfilesModal
          members={members}
          growth={growth}
          bearProfiles={bearProfiles}
          activeTraps={openMap?.config?.traps || bearMaps?.[0]?.config?.traps || []}
          onSaveBatch={onSaveProfiles}
          onClose={() => setShowProfiles(false)}
        />
      )}
    </>
  );
}
