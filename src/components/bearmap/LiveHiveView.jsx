import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Compass,
  Download,
  Flame,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  RefreshCw,
  Send,
  Shield,
  Sliders,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  BEAR_SORT_KEYS,
  DEFAULT_SORT_ORDER,
  buildLiveHiveConfig,
  buildOccupancyMap,
  cityMetrics,
  formatBearMovesDiscord,
  formatGameXY,
  suggestBearMapMoves,
  tileKey,
} from "../../lib/bearMap.js";
import { clampViewport, computeFitViewport, gridToScreen, renderBearCanvas, screenToGrid } from "../../lib/bearCanvas.js";
import { exportBearMapPng, renderBearMapPngBlob } from "../../lib/pngExports.js";
import { exportBearMapExcel } from "../../lib/excelExports.js";
import { fmtDateTime, fmtPower, todayStr } from "../../lib/formatters.js";
import { LabyrinthContext } from "../../context/AppContexts.jsx";
import { ActionMenu } from "../common/UI.jsx";

export default function LiveHiveView({
  baseMap,
  liveHiveRows,
  lastSyncedAt,
  members,
  growth,
  bearProfiles,
  allianceName,
  onOpenProfiles,
  onCreateDraft,
  onSendDiscord,
  notify,
  isGuest = false,
}) {
  const labyrinthRanks = useContext(LabyrinthContext);
  const wrapRef = useRef(null);
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const hoverCoordsRef = useRef(null);
  const viewportRef = useRef({ tileSize: 16, offsetX: 0, offsetY: 0 });
  const canvasSizeRef = useRef({ w: 0, h: 0 });
  const rafRef = useRef(null);
  const dragRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);

  const [viewAngle, setViewAngle] = useState("iso");
  const [trapFilter, setTrapFilter] = useState("ALL");
  const [showTerritory, setShowTerritory] = useState(true);
  const [showAway, setShowAway] = useState(false);
  const [showOptimizer, setShowOptimizer] = useState(false);
  const [sortOrder, setSortOrder] = useState(DEFAULT_SORT_ORDER);
  const [maxMoves, setMaxMoves] = useState(10);
  const [activeMoveId, setActiveMoveId] = useState(null);
  const [selectedCityId, setSelectedCityId] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [creatingDraft, setCreatingDraft] = useState(false);

  const memberById = useMemo(
    () => Object.fromEntries((members || []).map((m) => [m.id, m])),
    [members]
  );
  const powerById = useMemo(() => {
    const map = {};
    (growth || []).forEach((g) => {
      map[g.memberId] = g.power;
    });
    return map;
  }, [growth]);
  const profileById = useMemo(
    () => Object.fromEntries((bearProfiles || []).map((p) => [p.memberId, p])),
    [bearProfiles]
  );

  const hive = useMemo(
    () => buildLiveHiveConfig(baseMap?.config, liveHiveRows, members, { maxRadius: 40, pad: 2 }),
    [baseMap?.config, liveHiveRows, members]
  );

  const occ = useMemo(() => buildOccupancyMap(hive.config), [hive.config]);

  const opt = useMemo(() => {
    if (!showOptimizer) return null;
    return suggestBearMapMoves({
      liveConfig: hive.config,
      baseConfig: baseMap?.config || hive.config,
      members,
      growth,
      labyrinthRanks,
      bearProfiles,
      sortOrder,
      maxSuggestions: maxMoves,
    });
  }, [showOptimizer, hive.config, baseMap?.config, members, growth, labyrinthRanks, bearProfiles, sortOrder, maxMoves]);

  const layers = useMemo(
    () => ({ cities: true, banners: true, mines: true, rings: true, territory: showTerritory }),
    [showTerritory]
  );

  const selectedCity = useMemo(
    () => hive.config.cities.find((c) => c.id === selectedCityId) || null,
    [hive.config.cities, selectedCityId]
  );

  const seatedCitiesSorted = useMemo(
    () =>
      hive.config.cities
        .filter((c) => c.memberId && memberById[c.memberId])
        .slice()
        .sort((a, b) => (memberById[a.memberId]?.name || "").localeCompare(memberById[b.memberId]?.name || "")),
    [hive.config.cities, memberById]
  );

  const configRef = useRef(hive.config);
  configRef.current = hive.config;
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const memberByIdRef = useRef(memberById);
  memberByIdRef.current = memberById;
  const trapFilterRef = useRef(trapFilter);
  trapFilterRef.current = trapFilter;
  const viewAngleRef = useRef(viewAngle);
  viewAngleRef.current = viewAngle;
  const selectedCityIdRef = useRef(selectedCityId);
  selectedCityIdRef.current = selectedCityId;
  const arrowsRef = useRef([]);
  arrowsRef.current = opt?.moveArrows || [];
  const activeMoveIdRef = useRef(activeMoveId);
  activeMoveIdRef.current = activeMoveId;

  const drawNow = useCallback(() => {
    rafRef.current = null;
    const canvas = canvasRef.current;
    const size = canvasSizeRef.current;
    if (!canvas || size.w <= 0 || size.h <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const tw = Math.round(size.w * dpr);
    const th = Math.round(size.h * dpr);
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderBearCanvas(ctx, {
      width: size.w,
      height: size.h,
      config: configRef.current,
      viewport: viewportRef.current,
      layers: layersRef.current,
      memberById: memberByIdRef.current,
      selected: selectedCityIdRef.current ? { type: "city", id: selectedCityIdRef.current } : null,
      trapFilter: trapFilterRef.current,
      viewAngle: viewAngleRef.current,
      moveArrows: arrowsRef.current,
      activeMoveId: activeMoveIdRef.current,
    });
  }, []);

  const scheduleRender = useCallback(() => {
    if (rafRef.current != null) return;
    rafRef.current = requestAnimationFrame(drawNow);
  }, [drawNow]);

  useEffect(() => () => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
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

  const fitCanvas = useCallback(() => {
    const size = canvasSizeRef.current;
    if (size.w > 0 && size.h > 0) {
      viewportRef.current = computeFitViewport(configRef.current, size.w, size.h, viewAngleRef.current);
      scheduleRender();
    }
  }, [scheduleRender]);

  const lastFitKeyRef = useRef("");
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(280, Math.floor(rect.width));
      const h = isFullscreen ? Math.max(400, window.innerHeight - 108) : Math.max(480, window.innerHeight - 210);
      canvasSizeRef.current = { w, h };
      const key = `${isFullscreen ? "fs" : "win"}:${showOptimizer ? "opt" : "full"}:${hive.config.width}x${hive.config.height}`;
      if (lastFitKeyRef.current !== key) {
        viewportRef.current = computeFitViewport(configRef.current, w, h, viewAngleRef.current);
        lastFitKeyRef.current = key;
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
  }, [isFullscreen, showOptimizer, hive.config.width, hive.config.height, scheduleRender]);

  useEffect(() => {
    scheduleRender();
  }, [hive.config, layers, viewAngle, trapFilter, selectedCityId, opt, activeMoveId, memberById, scheduleRender]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement === wrapRef.current) await document.exitFullscreen();
      else await wrapRef.current?.requestFullscreen();
    } catch {
      notify?.("Fullscreen isn't available in this browser view.", "info");
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = (canvasRef.current || container).getBoundingClientRect();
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
    container.addEventListener("wheel", onWheel, { passive: false });
    return () => container.removeEventListener("wheel", onWheel);
  }, [applyViewport]);

  const zoomBy = (factor) => {
    const size = canvasSizeRef.current;
    const mx = size.w / 2;
    const my = size.h / 2;
    const v = viewportRef.current;
    const nextTS = Math.max(10, Math.min(56, v.tileSize * factor));
    const ratio = nextTS / v.tileSize;
    applyViewport({
      tileSize: nextTS,
      offsetX: mx - (mx - v.offsetX) * ratio,
      offsetY: my - (my - v.offsetY) * ratio,
    });
  };

  const centerOnTile = (gx, gy, w = 2, h = 2) => {
    const size = canvasSizeRef.current;
    const ts = Math.max(22, viewportRef.current.tileSize);
    const vp = { tileSize: ts, offsetX: 0, offsetY: 0 };
    const pt = gridToScreen(gx + w / 2, gy + h / 2, vp, viewAngleRef.current);
    applyViewport({ tileSize: ts, offsetX: size.w / 2 - pt.sx, offsetY: size.h / 2 - pt.sy });
  };

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = canvasRef.current.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    pointersRef.current.set(e.pointerId, { sx, sy });
    const v = viewportRef.current;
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
    const hit = occ.get(tileKey(gx, gy));
    dragRef.current = {
      startX: sx,
      startY: sy,
      origOX: v.offsetX,
      origOY: v.offsetY,
      tapCityId: hit?.type === "city" ? hit.id : null,
      moved: false,
    };
  };

  const onPointerMove = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, { sx, sy });
    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [p1, p2] = [...pointersRef.current.values()];
      const curDist = Math.max(10, Math.hypot(p2.sx - p1.sx, p2.sy - p1.sy));
      const p = pinchRef.current;
      const nextTS = Math.max(10, Math.min(56, p.startTS * (curDist / p.startDist)));
      const ratio = nextTS / p.startTS;
      applyViewport({
        tileSize: nextTS,
        offsetX: (p1.sx + p2.sx) / 2 - (p.midX - p.startOX) * ratio,
        offsetY: (p1.sy + p2.sy) / 2 - (p.midY - p.startOY) * ratio,
      });
      return;
    }
    const { gx, gy } = screenToGrid(sx, sy, viewportRef.current, viewAngleRef.current);
    const el = hoverCoordsRef.current;
    if (el) {
      el.textContent =
        gx >= 0 && gy >= 0 && gx < hive.config.width && gy < hive.config.height
          ? formatGameXY(gx, gy, hive.config)
          : "";
    }
    const d = dragRef.current;
    if (!d) return;
    if (Math.hypot(sx - d.startX, sy - d.startY) > 6) d.moved = true;
    applyViewport({
      tileSize: viewportRef.current.tileSize,
      offsetX: d.origOX + (sx - d.startX),
      offsetY: d.origOY + (sy - d.startY),
    });
  };

  const onPointerUp = (e) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    const d = dragRef.current;
    dragRef.current = null;
    if (d && !d.moved) {
      setSelectedCityId(d.tapCityId || null);
    }
  };

  const moveSortKey = (idx, dir) => {
    setSortOrder((prev) => {
      const next = [...prev];
      const swapIdx = idx + dir;
      if (swapIdx < 0 || swapIdx >= next.length) return prev;
      [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
      return next;
    });
  };

  const mapMeta = { name: `${allianceName || "NFG"} Live Hive`, date: todayStr() };

  const handleExportPng = async () => {
    try {
      await exportBearMapPng({ mapRecord: mapMeta, config: hive.config, members, layers, trapFilter, viewAngle, allianceName });
      notify?.("Live Hive PNG downloaded.", "ok");
    } catch (err) {
      notify?.(`Couldn't export PNG: ${err?.message || "unknown error"}`, "error");
    }
  };

  const handleExportExcel = async () => {
    try {
      await exportBearMapExcel({ mapRecord: mapMeta, config: hive.config, members, growth, bearProfiles, labyrinthRanks });
      notify?.("Live Hive Excel coordinate sheet downloaded.", "ok");
    } catch (err) {
      notify?.(`Couldn't export Excel: ${err?.message || "unknown error"}`, "error");
    }
  };

  const handlePushHiveDiscord = () => {
    onSendDiscord?.({
      title: `${allianceName || "NFG"} Live Hive`,
      category: "bear",
      hasImage: true,
      defaultMode: "image",
      defaultCaption: `🐻 **${allianceName || "NFG"} Live Hive** — ${hive.inFrameCount} in hive${hive.awayMembers.length ? ` · ${hive.awayMembers.length} away` : ""}`,
      defaultText: `🐻 **${allianceName || "NFG"} Live Hive** — ${hive.inFrameCount} in hive`,
      buildPngBlob: () => renderBearMapPngBlob({ mapRecord: mapMeta, config: hive.config, members, layers, trapFilter, viewAngle, allianceName }),
    });
  };

  const handlePostMovesDiscord = () => {
    if (!opt) return;
    const text = formatBearMovesDiscord(opt.suggestions, `${allianceName || "NFG"} Live Hive`);
    onSendDiscord?.({
      title: "Suggested Hive Moves",
      category: "bear",
      hasImage: true,
      defaultMode: "both",
      defaultCaption: text.slice(0, 1900),
      defaultText: text,
      buildPngBlob: () => renderBearMapPngBlob({ mapRecord: mapMeta, config: hive.config, members, layers, trapFilter, viewAngle, allianceName }),
    });
  };

  const handleCreateDraftFromOpt = async () => {
    if (!opt?.targetConfig || creatingDraft) return;
    setCreatingDraft(true);
    try {
      await onCreateDraft({
        name: `Optimized Hive — ${todayStr()}`,
        date: todayStr(),
        config: opt.targetConfig,
      });
    } finally {
      setCreatingDraft(false);
    }
  };

  const toggleViewAngle = () => {
    const next = viewAngle === "iso" ? "top" : "iso";
    setViewAngle(next);
    viewAngleRef.current = next;
    const size = canvasSizeRef.current;
    if (size.w > 0 && size.h > 0) {
      viewportRef.current = computeFitViewport(configRef.current, size.w, size.h, next);
      scheduleRender();
    }
  };

  const selectedMember = selectedCity ? memberById[selectedCity.memberId] : null;
  const selectedMetrics = selectedCity ? cityMetrics(selectedCity, hive.config) : null;
  const selectedPref = selectedCity ? profileById[selectedCity.memberId] : null;

  return (
    <div ref={wrapRef} className={isFullscreen ? "wsc-bear-fullscreen" : undefined} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Live Hive HUD */}
      <div className="wsc-card wsc-bear-view-hud">
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flexWrap: "wrap" }}>
          <span style={{ fontWeight: 700, fontSize: 14 }}>Live Hive</span>
          <span style={{ fontSize: 11, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
            {hive.inFrameCount} in frame ({hive.config.width}×{hive.config.height})
            {lastSyncedAt ? ` · ${fmtDateTime(lastSyncedAt)}` : ""}
          </span>
          {hive.awayMembers.length > 0 && (
            <button
              type="button"
              className={`wsc-chip ${showAway ? "active" : ""}`}
              style={{ fontSize: 10.5, padding: "2px 8px", borderColor: "rgba(240,173,78,0.5)", color: "var(--amber)" }}
              onClick={() => setShowAway((v) => !v)}
            >
              {hive.awayMembers.length} away
            </button>
          )}
          {!isGuest && hive.shieldedCount > 0 && (
            <span style={{ fontSize: 11, color: "#38BDF8", display: "inline-flex", alignItems: "center", gap: 3, fontFamily: "var(--font-mono)" }}>
              <Shield size={11} /> {hive.shieldedCount}
            </span>
          )}
          {!isGuest && hive.burningCount > 0 && (
            <span style={{ fontSize: 11, color: "#F97316", display: "inline-flex", alignItems: "center", gap: 3, fontFamily: "var(--font-mono)" }}>
              <Flame size={11} /> {hive.burningCount}
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
          <button className={`wsc-chip ${trapFilter === "ALL" ? "active" : ""}`} onClick={() => setTrapFilter("ALL")}>
            ALL
          </button>
          {hive.config.traps.map((t) => (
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
        </div>

        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <select
            className="wsc-select"
            style={{ width: 165, padding: "5px 8px", fontSize: 12 }}
            value={selectedCityId || ""}
            onChange={(e) => {
              const c = hive.config.cities.find((x) => x.id === e.target.value);
              if (c) {
                setSelectedCityId(c.id);
                centerOnTile(c.x, c.y);
              }
            }}
          >
            <option value="">Jump to player… ({seatedCitiesSorted.length})</option>
            {seatedCitiesSorted.map((c) => (
              <option key={c.id} value={c.id}>
                {memberById[c.memberId]?.name} ({formatGameXY(c.x, c.y, hive.config)})
              </option>
            ))}
          </select>
          <button type="button" className={`wsc-chip ${viewAngle === "iso" ? "active" : ""}`} onClick={toggleViewAngle}>
            <Compass size={12} /> 45°
          </button>
          <button type="button" className={`wsc-chip ${showTerritory ? "active" : ""}`} onClick={() => setShowTerritory((v) => !v)}>
            <Shield size={12} /> Territory
          </button>
          {isGuest ? (
            <button type="button" className="wsc-btn wsc-btn-sm" onClick={handleExportPng} title="Export high-DPI PNG graphic">
              <ImageIcon size={13} /> Export PNG
            </button>
          ) : (
            <>
              <ActionMenu
                label="Share / Export"
                icon={<Download size={13} />}
                items={[
                  { label: "Send to Discord", icon: <Send size={13} color="var(--frost)" />, onClick: handlePushHiveDiscord },
                  { label: "Export PNG graphic", icon: <ImageIcon size={13} />, onClick: handleExportPng },
                  { label: "Export Excel (.xlsx)", icon: <Download size={13} />, onClick: handleExportExcel },
                ]}
              />
              <button
                type="button"
                className={`wsc-btn wsc-btn-sm ${showOptimizer ? "wsc-btn-primary" : ""}`}
                onClick={() => {
                  setShowOptimizer((v) => !v);
                  setActiveMoveId(null);
                }}
              >
                <Sparkles size={13} /> Suggest Moves
              </button>
            </>
          )}
          <button type="button" className="wsc-btn wsc-btn-sm wsc-btn-icon" onClick={toggleFullscreen} aria-label="Fullscreen">
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      {showAway && hive.awayMembers.length > 0 && (
        <div className="wsc-card" style={{ padding: "10px 14px", display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", fontSize: 12 }}>
          <span style={{ color: "var(--amber)", fontWeight: 700 }}>Outside watch frame (&gt;{hive.maxRadius} tiles):</span>
          {hive.awayMembers.map((a) => (
            <span key={a.memberId} style={{ color: "var(--steel)", fontFamily: "var(--font-mono)" }}>
              <strong style={{ color: "var(--white)", fontFamily: "var(--font-body)" }}>{a.name}</strong> X:{a.mapX} Y:{a.mapY}{" "}
              <span style={{ color: "var(--amber)" }}>({a.dist}t)</span>
            </span>
          ))}
        </div>
      )}

      <div className={showOptimizer ? "wsc-bear-workspace" : ""}>
        <div ref={containerRef} className="wsc-card wsc-bear-canvas-wrap" style={{ padding: 0, overflow: "hidden", position: "relative", minHeight: 420 }}>
          <canvas
            ref={canvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            style={{ width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" }}
          />
          <div className="wsc-bear-zoom-fabs">
            <button type="button" className="wsc-bear-fab" onClick={() => zoomBy(1.25)} title="Zoom in">
              <ZoomIn size={15} />
            </button>
            <button type="button" className="wsc-bear-fab" onClick={() => zoomBy(0.8)} title="Zoom out">
              <ZoomOut size={15} />
            </button>
            <button type="button" className="wsc-bear-fab" onClick={fitCanvas} title="Reset view">
              <RefreshCw size={14} />
            </button>
          </div>
          <div
            ref={hoverCoordsRef}
            style={{
              position: "absolute",
              right: 12,
              bottom: 12,
              fontFamily: "var(--font-mono)",
              fontSize: 11.5,
              color: "var(--frost)",
              background: "rgba(7, 16, 28, 0.85)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              padding: "3px 8px",
              pointerEvents: "none",
            }}
          />

          {selectedCity && selectedMember && (
            <div className="wsc-bear-player-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <strong style={{ fontSize: 13.5, color: "var(--white)" }}>{selectedMember.name}</strong>
                <button type="button" className="wsc-btn wsc-btn-icon" style={{ padding: 3 }} onClick={() => setSelectedCityId(null)}>
                  <X size={13} />
                </button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 11.5, fontFamily: "var(--font-mono)" }}>
                <div style={{ color: "var(--steel-dim)" }}>Coords: <span style={{ color: "var(--frost)" }}>{formatGameXY(selectedCity.x, selectedCity.y, hive.config)}</span></div>
                <div style={{ color: "var(--steel-dim)" }}>Power: <span style={{ color: "var(--white)" }}>{powerById[selectedMember.id] ? fmtPower(powerById[selectedMember.id]) : "—"}</span></div>
                <div style={{ color: "var(--steel-dim)" }}>Nearest: <span style={{ color: "var(--white)" }}>{selectedMetrics?.trapId || "—"} · R{selectedMetrics?.ring}</span></div>
                <div style={{ color: "var(--steel-dim)" }}>March: <span style={{ color: "var(--white)" }}>~{selectedMetrics?.marchSec}s</span></div>
                {selectedCity.vip != null && <div style={{ color: "var(--steel-dim)" }}>VIP: <span style={{ color: "var(--frost)" }}>{selectedCity.vip}</span></div>}
                {selectedCity.kills != null && <div style={{ color: "var(--steel-dim)" }}>Kills: <span style={{ color: "var(--white)" }}>{fmtPower(selectedCity.kills)}</span></div>}
                {selectedPref?.primaryTrap && <div style={{ color: "var(--steel-dim)", gridColumn: "1 / -1" }}>Pref: <span style={{ color: "var(--amber)" }}>{selectedPref.primaryTrap}{selectedPref.secondaryTrap ? ` + ${selectedPref.secondaryTrap}` : ""}</span></div>}
              </div>
            </div>
          )}
        </div>

        {/* Right-hand Move Optimizer Panel */}
        {!isGuest && showOptimizer && opt && (
          <div className="wsc-card" style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: "76vh" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
                <Sparkles size={14} color="var(--frost)" /> Move Optimizer
              </div>
              <button type="button" className="wsc-btn wsc-btn-sm" onClick={onOpenProfiles} title="Edit Trap Preferences & Bear Rally Scores">
                <Sliders size={12} /> Prefs
              </button>
            </div>

            <div style={{ fontSize: 11.5, color: "var(--steel-dim)", lineHeight: 1.4 }}>
              Always honors Trap Time Preferences first, then ranks by:
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {sortOrder.map((k, idx) => {
                const label = BEAR_SORT_KEYS.find((s) => s.key === k)?.label || k;
                return (
                  <div
                    key={k}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      background: "var(--surface-sub)",
                      border: "1px solid var(--border-soft)",
                      borderRadius: 7,
                      padding: "4px 8px",
                      fontSize: 12,
                    }}
                  >
                    <span>
                      <strong style={{ color: "var(--frost)", fontFamily: "var(--font-mono)", marginRight: 6 }}>{idx + 1}.</strong>
                      {label}
                    </span>
                    <span style={{ display: "flex", gap: 2 }}>
                      <button type="button" className="wsc-btn wsc-btn-icon" style={{ padding: 2 }} disabled={idx === 0} onClick={() => moveSortKey(idx, -1)}>
                        <ArrowUp size={11} />
                      </button>
                      <button type="button" className="wsc-btn wsc-btn-icon" style={{ padding: 2 }} disabled={idx === sortOrder.length - 1} onClick={() => moveSortKey(idx, 1)}>
                        <ArrowDown size={11} />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, borderTop: "1px solid var(--border-soft)", paddingTop: 8 }}>
              <span style={{ color: "var(--steel)", fontFamily: "var(--font-mono)" }}>
                Avg march: <strong>{opt.avgBeforeSec}s</strong> → <strong style={{ color: "var(--success)" }}>{opt.avgAfterSec}s</strong>
              </span>
              <select className="wsc-select" style={{ width: 76, padding: "3px 6px", fontSize: 11.5 }} value={maxMoves} onChange={(e) => setMaxMoves(Number(e.target.value))}>
                <option value={5}>Top 5</option>
                <option value={10}>Top 10</option>
                <option value={15}>Top 15</option>
              </select>
            </div>

            <div className="wsc-scroll" style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6, minHeight: 120 }}>
              {opt.suggestions.length === 0 ? (
                <div style={{ fontSize: 12.5, color: "var(--steel-dim)", textAlign: "center", padding: "18px 8px" }}>
                  Everyone is already well-positioned for their preferences &amp; power!
                </div>
              ) : (
                opt.suggestions.map((s) => {
                  const active = activeMoveId === s.id;
                  const badgeColor = s.kind === "swap" ? "#C084FC" : s.kind === "bring_in" ? "#55C98E" : "#F59E0B";
                  const badgeText = s.kind === "swap" ? "SWAP" : s.kind === "bring_in" ? "JOIN" : "MOVE";
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onMouseEnter={() => setActiveMoveId(s.id)}
                      onMouseLeave={() => setActiveMoveId(null)}
                      onClick={() => {
                        setActiveMoveId(active ? null : s.id);
                        if (s.toTile) centerOnTile(s.toTile.x, s.toTile.y);
                      }}
                      style={{
                        textAlign: "left",
                        background: active ? "var(--accent-soft)" : "var(--surface-sub)",
                        border: `1px solid ${active ? badgeColor : "var(--border-soft)"}`,
                        borderRadius: 9,
                        padding: "8px 10px",
                        cursor: "pointer",
                        color: "var(--white)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 3, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 9.5, fontWeight: 800, fontFamily: "var(--font-mono)", color: badgeColor, border: `1px solid ${badgeColor}66`, padding: "1px 5px", borderRadius: 4 }}>
                          {badgeText}
                        </span>
                        <span style={{ fontWeight: 600, fontSize: 12.5 }}>
                          {s.kind === "swap" ? `${s.memberName} ↔ ${s.partnerName}` : s.memberName}
                        </span>
                      </div>
                      <div style={{ fontSize: 11, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
                        {s.fromGame ? `X:${s.fromGame.x} Y:${s.fromGame.y}` : "Outside"} → {s.toGame ? `X:${s.toGame.x} Y:${s.toGame.y}` : "—"}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--frost)", marginTop: 2 }}>{s.reason}</div>
                    </button>
                  );
                })
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: "1px solid var(--border-soft)", paddingTop: 8 }}>
              <button type="button" className="wsc-btn wsc-btn-sm wsc-btn-primary" disabled={!opt.suggestions.length} onClick={handlePostMovesDiscord}>
                <Send size={13} /> Post Moves to Discord
              </button>
              <button type="button" className="wsc-btn wsc-btn-sm" disabled={creatingDraft} onClick={handleCreateDraftFromOpt}>
                <ArrowRight size={13} /> {creatingDraft ? "Creating…" : "Save as Editable Draft"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
