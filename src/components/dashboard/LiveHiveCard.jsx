import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Compass, Flame, MapPin, RefreshCw, Shield, X, ZoomIn, ZoomOut } from "lucide-react";
import { buildLiveHiveConfig, buildOccupancyMap, cityMetrics, formatGameXY, tileKey } from "../../lib/bearMap.js";
import { clampViewport, computeFitViewport, renderBearCanvas, screenToGrid } from "../../lib/bearCanvas.js";
import { fmtPower } from "../../lib/formatters.js";

export default function LiveHiveCard({ baseBearMap, liveHiveRows, members, growth, onOpenBearMap, isGuest = false }) {
  const [viewAngle, setViewAngle] = useState("iso");
  const [showAway, setShowAway] = useState(false);
  const [selectedCityId, setSelectedCityId] = useState(null);
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const hoverCoordsRef = useRef(null);
  const viewportRef = useRef({ tileSize: 14, offsetX: 0, offsetY: 0 });
  const sizeRef = useRef({ w: 0, h: 0 });
  const rafRef = useRef(null);
  const dragRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);

  const hasCoords = useMemo(
    () => (liveHiveRows || []).some((r) => r?.mapX != null && r?.mapY != null),
    [liveHiveRows]
  );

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

  const hive = useMemo(
    () => buildLiveHiveConfig(baseBearMap?.config, liveHiveRows, members, { maxRadius: 40, pad: 2 }),
    [baseBearMap?.config, liveHiveRows, members]
  );

  const occ = useMemo(() => buildOccupancyMap(hive.config), [hive.config]);

  const configRef = useRef(hive.config);
  configRef.current = hive.config;
  const memberByIdRef = useRef(memberById);
  memberByIdRef.current = memberById;
  const viewAngleRef = useRef(viewAngle);
  viewAngleRef.current = viewAngle;
  const selectedIdRef = useRef(selectedCityId);
  selectedIdRef.current = selectedCityId;

  const drawNow = useCallback(() => {
    rafRef.current = null;
    const canvas = canvasRef.current;
    const size = sizeRef.current;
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
      layers: { cities: true, banners: true, mines: true, rings: true, territory: true },
      memberById: memberByIdRef.current,
      selected: selectedIdRef.current ? { type: "city", id: selectedIdRef.current } : null,
      viewAngle: viewAngleRef.current,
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
      const size = sizeRef.current;
      viewportRef.current =
        size.w > 0 && size.h > 0
          ? clampViewport(next, configRef.current, size.w, size.h, viewAngleRef.current)
          : next;
      scheduleRender();
    },
    [scheduleRender]
  );

  const fitCanvas = useCallback(() => {
    const size = sizeRef.current;
    if (size.w > 0 && size.h > 0) {
      viewportRef.current = computeFitViewport(configRef.current, size.w, size.h, viewAngleRef.current);
      scheduleRender();
    }
  }, [scheduleRender]);

  const lastFitKeyRef = useRef("");
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !hasCoords) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(360, Math.floor(rect.height));
      sizeRef.current = { w, h };
      const key = `${viewAngleRef.current}:${hive.config.width}x${hive.config.height}`;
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
  }, [hive.config.width, hive.config.height, hasCoords, viewAngle, scheduleRender]);

  useEffect(() => {
    if (hasCoords) scheduleRender();
  }, [hive.config, memberById, selectedCityId, viewAngle, hasCoords, scheduleRender]);

  useEffect(() => {
    const container = wrapRef.current;
    if (!container || !hasCoords) return;
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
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
  }, [hasCoords, applyViewport]);

  const zoomBy = (factor) => {
    const size = sizeRef.current;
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
      tapCityId: hit?.type === "city" && hit.item?.memberId ? hit.id : null,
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
      setSelectedCityId((prev) => (prev === d.tapCityId ? null : d.tapCityId));
    }
  };

  const selectedCity = useMemo(
    () => hive.config.cities.find((c) => c.id === selectedCityId) || null,
    [hive.config.cities, selectedCityId]
  );
  const selectedMember = selectedCity ? memberById[selectedCity.memberId] : null;
  const selectedMetrics = selectedCity ? cityMetrics(selectedCity, hive.config) : null;

  if (!hasCoords) {
    return (
      <div className="wsc-card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div className="wsc-stat-label" style={{ marginBottom: 4 }}>Live Alliance Hive</div>
          <div style={{ fontSize: 13, color: "var(--steel-dim)" }}>
            {isGuest
              ? "Live hive coordinates haven't been synced yet."
              : <>Run <strong style={{ color: "var(--white)" }}>Game Sync</strong> in Player Data to populate live hive positions, shields, and move suggestions.</>}
          </div>
        </div>
        {onOpenBearMap && (
          <button type="button" className="wsc-btn wsc-btn-sm" onClick={onOpenBearMap}>
            Open Bear Map <ArrowRight size={13} />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="wsc-card" style={{ padding: 0, overflow: "hidden" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
          padding: "12px 16px",
          borderBottom: "1px solid var(--border-soft)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <MapPin size={14} color="var(--frost)" />
          <div className="wsc-stat-label" style={{ margin: 0 }}>Live Alliance Hive</div>
          <span style={{ fontSize: 11.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
            {hive.inFrameCount} in frame
          </span>
          {hive.awayMembers.length > 0 && (
            <button
              type="button"
              className="wsc-chip"
              style={{ fontSize: 10.5, padding: "2px 8px", borderColor: "rgba(240,173,78,0.5)", color: "var(--amber)" }}
              onClick={() => setShowAway((v) => !v)}
              title="Members positioned more than 40 tiles from hive traps"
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
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            className={`wsc-chip ${viewAngle === "iso" ? "active" : ""}`}
            style={{ fontSize: 11, padding: "3px 8px" }}
            onClick={() => setViewAngle((v) => (v === "iso" ? "top" : "iso"))}
          >
            <Compass size={11} /> {viewAngle === "iso" ? "45°" : "Top"}
          </button>
          {onOpenBearMap && (
            <button type="button" className="wsc-btn wsc-btn-sm" onClick={onOpenBearMap}>
              Open Bear Map <ArrowRight size={13} />
            </button>
          )}
        </div>
      </div>

      {showAway && hive.awayMembers.length > 0 && (
        <div
          style={{
            padding: "8px 16px",
            borderBottom: "1px solid var(--border-soft)",
            background: "var(--surface-sub)",
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            fontSize: 12,
          }}
        >
          {hive.awayMembers.map((a) => (
            <span key={a.memberId} style={{ color: "var(--steel)", fontFamily: "var(--font-mono)" }}>
              <strong style={{ color: "var(--white)", fontFamily: "var(--font-body)" }}>{a.name}</strong>{" "}
              X:{a.mapX} Y:{a.mapY}{" "}
              <span style={{ color: "var(--amber)" }}>({a.dist}t)</span>
            </span>
          ))}
        </div>
      )}

      <div
        ref={wrapRef}
        className="wsc-bear-canvas-wrap"
        style={{ position: "relative", width: "100%", height: 420, minHeight: 360, background: "#07101C" }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          style={{ width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" }}
        />

        <div className="wsc-bear-zoom-fabs">
          <button type="button" className="wsc-bear-fab" onClick={() => zoomBy(1.25)} title="Zoom in" aria-label="Zoom in">
            <ZoomIn size={15} />
          </button>
          <button type="button" className="wsc-bear-fab" onClick={() => zoomBy(0.8)} title="Zoom out" aria-label="Zoom out">
            <ZoomOut size={15} />
          </button>
          <button type="button" className="wsc-bear-fab" onClick={fitCanvas} title="Reset view" aria-label="Reset view">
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

        {selectedCity && selectedMember ? (
          <div className="wsc-bear-player-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 4 }}>
              <strong style={{ fontSize: 13.5, color: "var(--white)" }}>{selectedMember.name}</strong>
              <button type="button" className="wsc-btn wsc-btn-icon" style={{ padding: 3 }} onClick={() => setSelectedCityId(null)} aria-label="Close">
                <X size={13} />
              </button>
            </div>
            <div style={{ fontSize: 11.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
              <span style={{ color: "var(--frost)" }}>{formatGameXY(selectedCity.x, selectedCity.y, hive.config)}</span>
              {powerById[selectedMember.id] ? ` · ${fmtPower(powerById[selectedMember.id])}` : ""}
              {selectedMetrics ? ` · ${selectedMetrics.trapId || "Trap"} R${selectedMetrics.ring} (~${selectedMetrics.marchSec}s)` : ""}
            </div>
          </div>
        ) : (
          <div
            style={{
              position: "absolute",
              left: 12,
              bottom: 12,
              pointerEvents: "none",
              fontSize: 11.5,
              color: "rgba(203, 224, 240, 0.65)",
            }}
          >
            Drag to pan · Ctrl+Scroll or +/- to zoom · Click a city for coords
          </div>
        )}
      </div>
    </div>
  );
}
