import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Camera, Flame, TrendingUp, Zap } from "lucide-react";
import { fmtDate, fmtPower } from "../../lib/formatters.js";
import { EmptyState } from "../common/UI.jsx";

function formatSignedPower(n) {
  if (!n) return "0";
  return `${n > 0 ? "+" : ""}${fmtPower(n)}`;
}

export default function AllianceGrowthCard({
  snapshots = [],
  members = [],
  onInspectMember,
  onCaptureSnapshot,
  capturing = false,
}) {
  const [metric, setMetric] = useState("combat"); // "combat" | "kills" | "power"

  const sorted = useMemo(
    () => [...(snapshots || [])].sort((a, b) => String(a.weekKey || "").localeCompare(String(b.weekKey || ""))),
    [snapshots]
  );

  const chartData = useMemo(
    () =>
      sorted.map((s) => ({
        label: fmtDate(s.weekKey),
        weekKey: s.weekKey,
        combat: s.totalCombatPower || 0,
        kills: s.totalKills || 0,
        power: s.totalPower || 0,
      })),
    [sorted]
  );

  const latest = sorted[sorted.length - 1] || null;
  const first = sorted[0] || null;

  const deltas = useMemo(() => {
    if (sorted.length < 2 || !first || !latest) return null;
    return {
      combat: (latest.totalCombatPower || 0) - (first.totalCombatPower || 0),
      kills: (latest.totalKills || 0) - (first.totalKills || 0),
      power: (latest.totalPower || 0) - (first.totalPower || 0),
      fc10: (latest.fc10Count || 0) - (first.fc10Count || 0),
      t12: (latest.t12Count || 0) - (first.t12Count || 0),
    };
  }, [sorted, first, latest]);

  const topGrowers = useMemo(() => {
    if (sorted.length < 2 || !first || !latest) return { combat: [], kills: [] };
    const byId = Object.fromEntries(members.filter((m) => m.status !== "left").map((m) => [m.id, m]));
    const rows = [];
    for (const [id, curr] of Object.entries(latest.memberMetrics || {})) {
      const m = byId[id];
      const prev = first.memberMetrics?.[id];
      if (!m || !prev) continue;
      rows.push({
        member: m,
        cpDelta: Number(curr.cp || 0) - Number(prev.cp || 0),
        killsDelta: Number(curr.k || 0) - Number(prev.k || 0),
      });
    }
    return {
      combat: [...rows].filter((r) => r.cpDelta > 0).sort((a, b) => b.cpDelta - a.cpDelta).slice(0, 5),
      kills: [...rows].filter((r) => r.killsDelta > 0).sort((a, b) => b.killsDelta - a.killsDelta).slice(0, 5),
    };
  }, [sorted, first, latest, members]);

  const metricMeta = {
    combat: { label: "Combat Power", color: "var(--frost)", fill: "rgba(79, 140, 255, 0.2)" },
    kills: { label: "Total Kills", color: "var(--amber)", fill: "rgba(229, 169, 59, 0.2)" },
    power: { label: "Total Power", color: "var(--success)", fill: "rgba(52, 195, 143, 0.2)" },
  }[metric];

  return (
    <div className="wsc-card">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
          marginBottom: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <TrendingUp size={15} color="var(--success)" />
          <div className="wsc-stat-label" style={{ margin: 0 }}>
            Alliance Growth Snapshots
          </div>
          {sorted.length > 0 && (
            <span style={{ fontSize: 11.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
              {sorted.length} wk{sorted.length !== 1 ? "s" : ""} tracked
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {sorted.length >= 2 && (
            <div className="wsc-tabs">
              {[
                ["combat", "Combat Power"],
                ["kills", "Kills"],
                ["power", "Total Power"],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`wsc-tab ${metric === k ? "active" : ""}`}
                  style={{ padding: "3px 9px", fontSize: 11.5 }}
                  onClick={() => setMetric(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
          {onCaptureSnapshot && (
            <button
              type="button"
              className="wsc-btn wsc-btn-sm"
              disabled={capturing}
              onClick={onCaptureSnapshot}
              title="Saves or refreshes this week's snapshot using current Roster & Combat Stats"
            >
              <Camera size={12} /> {capturing ? "Saving…" : "Capture week"}
            </button>
          )}
        </div>
      </div>

      {sorted.length === 0 ? (
        <EmptyState
          title="No weekly snapshots yet"
          body="Capture Week 1 now — future Game Syncs automatically save one lightweight weekly snapshot."
        />
      ) : sorted.length === 1 && latest ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(125px, 1fr))",
              gap: 8,
            }}
          >
            {[
              ["Combat Power", fmtPower(latest.totalCombatPower || 0), "var(--frost)"],
              ["Total Power", fmtPower(latest.totalPower || 0), "var(--white)"],
              ["Total Kills", fmtPower(latest.totalKills || 0), "var(--amber)"],
              ["FC10 Chiefs", `${latest.fc10Count || 0}`, "var(--frost)"],
              ["T12 Chiefs", `${latest.t12Count || 0}`, "var(--success)"],
              ["Members", `${latest.memberCount || 0}`, "var(--steel)"],
            ].map(([lbl, val, color]) => (
              <div
                key={lbl}
                style={{
                  padding: "9px 11px",
                  borderRadius: 9,
                  background: "var(--surface-sub)",
                  border: "1px solid var(--border-soft)",
                }}
              >
                <div style={{ fontSize: 10.5, color: "var(--steel-dim)", textTransform: "uppercase", marginBottom: 3 }}>
                  {lbl}
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, fontFamily: "var(--font-mono)", color }}>
                  {val}
                </div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 12, color: "var(--steel-dim)", lineHeight: 1.45 }}>
            Week 1 baseline captured ({fmtDate(latest.weekKey)}). Starting next week, Game Sync automatically adds a new
            snapshot to plot Combat Power, Kills, FC10 &amp; T12 growth — and highlights NFG&apos;s top growers.
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {deltas && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 11.5, fontFamily: "var(--font-mono)" }}>
              <span
                className="wsc-pill"
                style={{ background: "var(--accent-soft)", color: "var(--frost)", border: "1px solid var(--border-strong)" }}
              >
                {formatSignedPower(deltas.combat)} Combat Power
              </span>
              <span
                className="wsc-pill"
                style={{ background: "rgba(229, 169, 59, 0.14)", color: "var(--amber)", border: "1px solid rgba(229, 169, 59, 0.35)" }}
              >
                {formatSignedPower(deltas.kills)} Kills
              </span>
              <span
                className="wsc-pill"
                style={{ background: "rgba(52, 195, 143, 0.13)", color: "var(--success)", border: "1px solid rgba(52, 195, 143, 0.35)" }}
              >
                {deltas.fc10 >= 0 ? "+" : ""}{deltas.fc10} FC10 · {deltas.t12 >= 0 ? "+" : ""}{deltas.t12} T12
              </span>
              <span style={{ color: "var(--steel-dim)", alignSelf: "center" }}>
                {fmtDate(first.weekKey)} → {fmtDate(latest.weekKey)}
              </span>
            </div>
          )}

          <ResponsiveContainer width="100%" height={190}>
            <AreaChart data={chartData} margin={{ top: 6, right: 12, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-soft)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: "var(--steel)", fontSize: 11 }}
                axisLine={{ stroke: "var(--border)" }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => fmtPower(v)}
                tick={{ fill: "var(--steel)", fontSize: 10.5 }}
                axisLine={{ stroke: "var(--border)" }}
                tickLine={false}
                width={58}
              />
              <Tooltip
                formatter={(value) => [fmtPower(Number(value || 0)), metricMeta.label]}
                contentStyle={{
                  background: "var(--panel-solid)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: 10,
                  fontSize: 12.5,
                  boxShadow: "var(--shadow-card)",
                }}
                labelStyle={{ color: "var(--white)", fontWeight: 700, marginBottom: 4 }}
              />
              <Area
                type="monotone"
                dataKey={metric}
                stroke={metricMeta.color}
                strokeWidth={2.2}
                fill={metricMeta.fill}
                activeDot={{ r: 5 }}
              />
            </AreaChart>
          </ResponsiveContainer>

          {(topGrowers.combat.length > 0 || topGrowers.kills.length > 0) && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
              <div
                style={{
                  padding: "9px 11px",
                  borderRadius: 9,
                  background: "var(--surface-sub)",
                  border: "1px solid var(--border-soft)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 700, color: "var(--frost)", marginBottom: 6, textTransform: "uppercase" }}>
                  <Zap size={12} /> Top Combat Growers
                </div>
                {topGrowers.combat.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: "var(--steel-dim)" }}>No combat power changes yet.</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {topGrowers.combat.map(({ member, cpDelta }) => (
                      <div
                        key={member.id}
                        style={{ display: "flex", justifyContent: "space-between", fontSize: 12, cursor: onInspectMember ? "pointer" : undefined }}
                        onClick={() => onInspectMember?.(member)}
                      >
                        <span style={{ color: "var(--white)", fontWeight: 500 }}>{member.name}</span>
                        <span style={{ fontFamily: "var(--font-mono)", color: "var(--success)" }}>
                          +{fmtPower(cpDelta)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div
                style={{
                  padding: "9px 11px",
                  borderRadius: 9,
                  background: "var(--surface-sub)",
                  border: "1px solid var(--border-soft)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 700, color: "var(--amber)", marginBottom: 6, textTransform: "uppercase" }}>
                  <Flame size={12} /> Top Kill Gainers
                </div>
                {topGrowers.kills.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: "var(--steel-dim)" }}>No kill changes yet.</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {topGrowers.kills.map(({ member, killsDelta }) => (
                      <div
                        key={member.id}
                        style={{ display: "flex", justifyContent: "space-between", fontSize: 12, cursor: onInspectMember ? "pointer" : undefined }}
                        onClick={() => onInspectMember?.(member)}
                      >
                        <span style={{ color: "var(--white)", fontWeight: 500 }}>{member.name}</span>
                        <span style={{ fontFamily: "var(--font-mono)", color: "var(--amber)" }}>
                          +{fmtPower(killsDelta)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
