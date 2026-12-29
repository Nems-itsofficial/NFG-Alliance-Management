import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Compass, Flame, MapPin, Shield } from "lucide-react";
import { buildLiveHiveConfig, buildOccupancyMap, cityMetrics, formatGameXY, tileKey } from "../../lib/bearMap.js";
import { computeFitViewport, renderBearCanvas, screenToGrid } from "../../lib/bearCanvas.js";
import { fmtPower } from "../../lib/formatters.js";

export default function LiveHiveCard({ baseBearMap, liveHiveRows, members, growth, onOpenBearMap }) {
  const [viewAngle, setViewAngle] = useState("iso");
  const [showAway, setShowAway] = useState(false);
  const [hovered, setHovered] = useState(null);
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const viewportRef = useRef({ tileSize: 14, offsetX: 0, offsetY: 0 });
  const sizeRef = useRef({ w: 0, h: 0 });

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

  useEffect(() => {
    const el = wrapRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas || !hasCoords) return;

    const draw = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      sizeRef.current = { w, h };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const vp = computeFitViewport(hive.config, w, h, viewAngle);
      viewportRef.current = vp;
      const ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderBearCanvas(ctx, {
        width: w,
        height: h,
        config: hive.config,
        viewport: vp,
        layers: { cities: true, banners: true, mines: true, rings: true, territory: true },
        memberById,
        selected: hovered ? { type: "city", id: hovered.city.id } : null,
        viewAngle,
      });
    };

    const raf = requestAnimationFrame(draw);
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [hive.config, memberById, viewAngle, hasCoords, hovered]);

  const handleMove = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const { gx, gy } = screenToGrid(e.clientX - rect.left, e.clientY - rect.top, viewportRef.current, viewAngle);
    const hit = occ.get(tileKey(gx, gy));
    if (hit?.type === "city" && hit.item?.memberId) {
      const m = memberById[hit.item.memberId];
      if (m) {
        const metrics = cityMetrics(hit.item, hive.config);
        setHovered({ city: hit.item, member: m, metrics });
        return;
      }
    }
    if (hovered) setHovered(null);
  };

  if (!hasCoords) {
    return (
      <div className="wsc-card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div className="wsc-stat-label" style={{ marginBottom: 4 }}>Live Alliance Hive</div>
          <div style={{ fontSize: 13, color: "var(--steel-dim)" }}>
            Run <strong style={{ color: "var(--white)" }}>Game Sync</strong> in Player Data to populate live hive positions, shields, and move suggestions.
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
          {hive.shieldedCount > 0 && (
            <span style={{ fontSize: 11, color: "#38BDF8", display: "inline-flex", alignItems: "center", gap: 3, fontFamily: "var(--font-mono)" }}>
              <Shield size={11} /> {hive.shieldedCount}
            </span>
          )}
          {hive.burningCount > 0 && (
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
        style={{ position: "relative", width: "100%", height: 290, background: "#07101C", cursor: "pointer" }}
        onMouseMove={handleMove}
        onMouseLeave={() => setHovered(null)}
        onClick={onOpenBearMap}
        title="Click to open full Live Hive & Move Optimizer in Bear Map"
      >
        <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
        <div
          style={{
            position: "absolute",
            left: 12,
            bottom: 10,
            right: 12,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            pointerEvents: "none",
            fontSize: 11.5,
          }}
        >
          {hovered ? (
            <div
              style={{
                background: "rgba(11, 23, 38, 0.9)",
                border: "1px solid var(--border-strong)",
                borderRadius: 7,
                padding: "4px 9px",
                color: "var(--white)",
                fontFamily: "var(--font-mono)",
              }}
            >
              <strong style={{ fontFamily: "var(--font-body)" }}>{hovered.member.name}</strong>{" "}
              <span style={{ color: "var(--frost)" }}>{formatGameXY(hovered.city.x, hovered.city.y, hive.config)}</span>
              {powerById[hovered.member.id] ? ` · ${fmtPower(powerById[hovered.member.id])}` : ""}
              {` · R${hovered.metrics.ring} (${hovered.metrics.marchSec}s)`}
            </div>
          ) : (
            <span style={{ color: "rgba(203, 224, 240, 0.65)" }}>
              Hover a city for coords · Click to open full map &amp; move suggestions
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
