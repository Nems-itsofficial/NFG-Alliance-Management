import { Suspense, lazy, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CheckCircle2, Flame, LogOut, Shield, Swords, Trophy, Zap } from "lucide-react";
import { CLASSES, CLASS_COLORS, FC_TROOP_LEVELS } from "../../lib/constants.js";
import { displayEventLabel, fmtDate, fmtDateTime, fmtPower, todayStr } from "../../lib/formatters.js";
import { attendedEventIds, breakdownParts, isEventFinal } from "../../lib/reliability.js";
import { EmptyState, ReadinessGauge, TrendMark } from "../common/UI.jsx";

const LiveHiveCard = lazy(() => import("./LiveHiveCard.jsx"));
const RallyLeadCard = lazy(() => import("./RallyLeadCard.jsx"));
const AllianceGrowthCard = lazy(() => import("./AllianceGrowthCard.jsx"));

export function EndgameProgressChart({ members, growth }) {
  const byMember = useMemo(() => {
    const map = {};
    growth.forEach((g) => {
      map[g.memberId] = g;
    });
    return map;
  }, [growth]);

  const buckets = ["Below FC", ...FC_TROOP_LEVELS.filter(Boolean)];
  const chartData = useMemo(() => {
    const data = buckets.map((b) => ({ label: b, infantry: 0, marksman: 0, lancer: 0 }));
    members.forEach((m) => {
      const g = byMember[m.id];
      CLASSES.forEach((c) => {
        const cls = g?.classes?.[c.key];
        const bucketLabel = cls?.fcTroopLevel || "Below FC";
        const row = data.find((d) => d.label === bucketLabel);
        if (row) row[c.key] += 1;
      });
    });
    return data;
  }, [members, byMember]);

  return (
    <div className="wsc-card">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 12,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <div className="wsc-stat-label" style={{ margin: 0 }}>
          Endgame troop progress
        </div>
        <div style={{ display: "flex", gap: 14 }}>
          {CLASSES.map((c) => (
            <div key={c.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--steel)" }}>
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 3,
                  background: CLASS_COLORS[c.key],
                  display: "inline-block",
                }}
              />
              {c.label}
            </div>
          ))}
        </div>
      </div>
      {members.length === 0 ? (
        <EmptyState title="No members yet" body="Add members to see endgame progress here." />
      ) : (
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={chartData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-soft)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: "var(--steel)", fontSize: 10.5 }}
              axisLine={{ stroke: "var(--border)" }}
              tickLine={false}
              interval={0}
              angle={-35}
              textAnchor="end"
              height={50}
            />
            <YAxis
              tick={{ fill: "var(--steel)", fontSize: 11 }}
              axisLine={{ stroke: "var(--border)" }}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ fill: "var(--accent-subtle)" }}
              contentStyle={{
                background: "var(--panel-solid)",
                border: "1px solid var(--border-strong)",
                borderRadius: 10,
                fontSize: 12.5,
                boxShadow: "var(--shadow-card)",
              }}
              labelStyle={{ color: "var(--white)", fontWeight: 700, marginBottom: 4 }}
            />
            <Bar dataKey="infantry" name="Infantry" fill={CLASS_COLORS.infantry} radius={[4, 4, 0, 0]} />
            <Bar dataKey="marksman" name="Marksman" fill={CLASS_COLORS.marksman} radius={[4, 4, 0, 0]} />
            <Bar dataKey="lancer" name="Lancer" fill={CLASS_COLORS.lancer} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

export function T12SkillCard({ members, growth }) {
  const byMember = useMemo(() => {
    const map = {};
    growth.forEach((g) => {
      map[g.memberId] = g;
    });
    return map;
  }, [growth]);

  const rows = useMemo(
    () =>
      CLASSES.map((c) => {
        const counts = [0, 0, 0, 0];
        members.forEach((m) => {
          const cls = byMember[m.id]?.classes?.[c.key];
          if (cls?.troopTier === "T12") counts[cls.t12Skills || 0] += 1;
        });
        return { label: c.label, key: c.key, counts, total: counts.reduce((a, b) => a + b, 0) };
      }),
    [members, byMember]
  );

  const anyT12 = rows.some((r) => r.total > 0);
  return (
    <div className="wsc-card">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <Zap size={15} color="var(--frost)" />
        <div className="wsc-stat-label" style={{ margin: 0 }}>
          T12 skill progress
        </div>
      </div>
      {!anyT12 ? (
        <EmptyState
          title="No T12 troops logged yet"
          body="Once members hit T12, their unlocked skills (0–3) show here."
        />
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="wsc-table">
            <thead>
              <tr>
                <th>Class</th>
                <th>Total T12</th>
                <th>No skill</th>
                <th>1st skill</th>
                <th>2nd skill</th>
                <th>3rd skill</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td style={{ fontWeight: 600, color: CLASS_COLORS[r.key] }}>{r.label}</td>
                  <td style={{ fontFamily: "var(--font-mono)", color: "var(--frost)", fontWeight: 700 }}>
                    {r.total}
                  </td>
                  {r.counts.map((n, i) => (
                    <td
                      key={i}
                      style={{
                        fontFamily: "var(--font-mono)",
                        color: i === 3 && n > 0 ? "var(--success)" : "var(--steel)",
                        fontWeight: i === 3 && n > 0 ? 700 : 400,
                      }}
                    >
                      {n}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function Dashboard({
  members,
  growth,
  events,
  participation,
  reliability,
  lastSyncedAt,
  allianceInfo,
  liveHiveRows = [],
  baseBearMap = null,
  isGuest = false,
  onOpenBearMap,
  onOpenEvent,
  onInspectMember,
  combatStats = [],
  combatStatsLoading = false,
  growthSnapshots = [],
  onCaptureSnapshot,
  capturingSnapshot = false,
}) {
  const activeMembers = members.filter((m) => m.status !== "left");
  const [view, setView] = useState("flagged");
  const [dashTab, setDashTab] = useState("overview"); // "overview" | "intel"
  const today = todayStr();

  const unreliable = useMemo(
    () =>
      activeMembers
        .map((m) => ({ member: m, r: reliability[m.id] }))
        .filter((x) => x.r && x.r.flagged)
        .sort((a, b) => b.r.recent.rate - a.r.recent.rate),
    [activeMembers, reliability]
  );

  const everyone = useMemo(
    () =>
      activeMembers
        .map((m) => ({ member: m, r: reliability[m.id] }))
        .filter((x) => x.r)
        .sort(
          (a, b) =>
            b.r.recent.rate - a.r.recent.rate ||
            b.r.all.rate - a.r.all.rate ||
            a.member.name.localeCompare(b.member.name)
        ),
    [activeMembers, reliability]
  );

  const rows = view === "flagged" ? unreliable : everyone;
  const signedByEvent = useMemo(() => {
    const m = {};
    participation.forEach((p) => {
      if (p.signedUp) m[p.eventId] = (m[p.eventId] || 0) + 1;
    });
    return m;
  }, [participation]);

  const finalSet = useMemo(() => attendedEventIds(participation), [participation]);
  const latestEvent =
    [...events]
      .filter((e) => isEventFinal(e, today, finalSet) && signedByEvent[e.id] > 0)
      .sort((a, b) => b.date.localeCompare(a.date) || signedByEvent[b.id] - signedByEvent[a.id])[0] || null;

  const latestEventSignups = latestEvent ? signedByEvent[latestEvent.id] : 0;
  const latestEventAttendance =
    latestEvent && latestEventSignups > 0
      ? participation.filter((p) => p.eventId === latestEvent.id && p.attended).length / latestEventSignups
      : null;
  const readiness = latestEventAttendance !== null ? Math.round(latestEventAttendance * 100) : 0;

  const recentEvents = useMemo(
    () =>
      [...events]
        .filter((e) => isEventFinal(e, today, finalSet))
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 6)
        .map((ev) => {
          const evRows = participation.filter((p) => p.eventId === ev.id);
          const signed = evRows.filter((p) => p.signedUp).length;
          const attended = evRows.filter((p) => p.attended).length;
          const rate = signed > 0 ? Math.round((attended / signed) * 100) : 0;
          return { ev, signed, attended, rate };
        }),
    [events, participation, today, finalSet]
  );

  const avgTurnout = useMemo(() => {
    const withSignups = events.filter((e) => isEventFinal(e, today, finalSet) && signedByEvent[e.id] > 0);
    if (withSignups.length === 0) return 0;
    const total = withSignups.reduce((sum, e) => {
      const evRows = participation.filter((p) => p.eventId === e.id);
      const signed = evRows.filter((p) => p.signedUp).length;
      const attended = evRows.filter((p) => p.attended).length;
      return sum + (signed > 0 ? attended / signed : 0);
    }, 0);
    return Math.round((total / withSignups.length) * 100);
  }, [events, participation, today, finalSet, signedByEvent]);

  const { totalPower, fc10Count } = useMemo(() => {
    const byMember = {};
    growth.forEach((g) => {
      byMember[g.memberId] = g;
    });
    let sum = 0;
    let fc10 = 0;
    activeMembers.forEach((m) => {
      const g = byMember[m.id];
      const p = g?.power;
      if (p !== "" && p !== undefined && p !== null) sum += Number(p);
      if (g?.furnaceLevel === "FC10") fc10 += 1;
    });
    return { totalPower: sum, fc10Count: fc10 };
  }, [growth, activeMembers]);
  const avgPower = activeMembers.length > 0 && totalPower > 0 ? totalPower / activeMembers.length : 0;
  const fc10Pct = activeMembers.length > 0 ? Math.round((fc10Count / activeMembers.length) * 100) : 0;

  const hiveIntel = useMemo(() => {
    const activeIds = new Set(activeMembers.map((m) => m.id));
    const nowSec = Math.floor(Date.now() / 1000);
    let totalKills = 0;
    let vipSum = 0;
    let vipCnt = 0;
    let vip12 = 0;
    let shielded = 0;
    let burning = 0;
    (liveHiveRows || []).forEach((r) => {
      if (!activeIds.has(r.memberId)) return;
      if (r.kills != null && r.kills > 0) totalKills += Number(r.kills);
      if (r.vip != null && r.vip > 0) {
        vipSum += Number(r.vip);
        vipCnt += 1;
        if (Number(r.vip) >= 12) vip12 += 1;
      }
      if (r.shieldEndtime && r.shieldEndtime > nowSec) shielded += 1;
      if (r.burnEndtime && r.burnEndtime > nowSec) burning += 1;
    });
    return {
      totalKills,
      avgVip: vipCnt > 0 ? (vipSum / vipCnt).toFixed(1) : null,
      vip12,
      shielded,
      burning,
      hasData: totalKills > 0 || vipCnt > 0,
    };
  }, [liveHiveRows, activeMembers]);

  const officialPower = allianceInfo?.power && Number(allianceInfo.power) > 0 ? Number(allianceInfo.power) : totalPower;

  return (
    <div>
      <div className="wsc-power-hero" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div className="wsc-power-icon">
            <Swords size={25} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div className="wsc-power-label" style={{ margin: 0 }}>
                {allianceInfo?.name
                  ? `[${allianceInfo.abbr || "NFG"}] ${allianceInfo.name}`
                  : "Total Alliance Power"}
              </div>
              {allianceInfo?.kid && (
                <span className="wsc-badge" style={{ fontSize: 10.5, fontFamily: "var(--font-mono)" }}>
                  State {allianceInfo.kid}
                </span>
              )}
              {allianceInfo?.powerRank && (
                <span
                  className="wsc-badge"
                  style={{
                    fontSize: 10.5,
                    fontFamily: "var(--font-mono)",
                    background: "rgba(242, 212, 76, 0.16)",
                    color: "#F2D44C",
                    border: "1px solid rgba(242, 212, 76, 0.4)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <Trophy size={10} /> Rank #{allianceInfo.powerRank}
                </span>
              )}
            </div>
            <div className="wsc-power-value">{officialPower > 0 ? fmtPower(officialPower) : "0"}</div>
            <div className="wsc-power-sub">
              {allianceInfo?.count ? `${allianceInfo.count} in-game · ` : ""}
              {activeMembers.length} tracked
              {!isGuest && unreliable.length > 0 ? ` · ${unreliable.length} attendance flag${unreliable.length !== 1 ? "s" : ""}` : ""}
              {lastSyncedAt ? ` · Synced ${fmtDateTime(lastSyncedAt)}` : ""}
            </div>
          </div>
        </div>
        {hiveIntel.hasData && (
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center" }}>
            <div>
              <div className="wsc-stat-label" style={{ marginBottom: 2 }}>Total Kills</div>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: 18, fontWeight: 700, color: "var(--white)" }}>
                {fmtPower(hiveIntel.totalKills)}
              </div>
            </div>
            {hiveIntel.avgVip && (
              <div>
                <div className="wsc-stat-label" style={{ marginBottom: 2 }}>Avg VIP</div>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 18, fontWeight: 700, color: "var(--frost)" }}>
                  {hiveIntel.avgVip}
                </div>
                <div style={{ fontSize: 11, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
                  {hiveIntel.vip12} VIP 12+
                </div>
              </div>
            )}
            {!isGuest && (
              <div>
                <div className="wsc-stat-label" style={{ marginBottom: 2 }}>Live Status</div>
                {hiveIntel.shielded > 0 || hiveIntel.burning > 0 ? (
                  <div style={{ display: "flex", gap: 8, fontFamily: "var(--font-mono)", fontSize: 13.5, fontWeight: 700 }}>
                    {hiveIntel.shielded > 0 && (
                      <span style={{ color: "#38BDF8", display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Shield size={13} /> {hiveIntel.shielded}
                      </span>
                    )}
                    {hiveIntel.burning > 0 && (
                      <span style={{ color: "#F97316", display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Flame size={13} /> {hiveIntel.burning}
                      </span>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--success)" }}>Hive clear</div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <div className="wsc-tabs">
          {[
            ["overview", "Overview"],
            ["intel", isGuest ? "Troop Progress" : "Combat & Growth"],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              className={`wsc-tab ${dashTab === k ? "active" : ""}`}
              style={{ padding: "6px 14px", fontSize: 12.5 }}
              onClick={() => setDashTab(k)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {dashTab === "intel" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {!isGuest && (
            <Suspense fallback={null}>
              <RallyLeadCard
                members={members}
                growth={growth}
                combatStats={combatStats}
                loading={combatStatsLoading}
                onInspectMember={onInspectMember}
              />
            </Suspense>
          )}
          {!isGuest && (
            <Suspense fallback={null}>
              <AllianceGrowthCard
                snapshots={growthSnapshots}
                members={members}
                onInspectMember={onInspectMember}
                onCaptureSnapshot={onCaptureSnapshot}
                capturing={capturingSnapshot}
              />
            </Suspense>
          )}
          <EndgameProgressChart members={activeMembers} growth={growth} />
          <T12SkillCard members={activeMembers} growth={growth} />
        </div>
      ) : (
      <>
      <div
        className="wsc-grid"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))", marginBottom: 16 }}
      >
        <div className="wsc-card wsc-stat-card">
          <div className="wsc-stat-label">Avg member power</div>
          <div className="wsc-stat-val">{avgPower > 0 ? fmtPower(avgPower) : "—"}</div>
        </div>
        <div className="wsc-card wsc-stat-card">
          <div className="wsc-stat-label">FC10 ready</div>
          <div className="wsc-stat-val" style={{ color: fc10Pct >= 70 ? "var(--frost)" : undefined }}>
            {activeMembers.length > 0 ? `${fc10Pct}%` : "—"}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--steel-dim)", marginTop: 2, fontFamily: "var(--font-mono)" }}>
            {fc10Count} / {activeMembers.length} chiefs
          </div>
        </div>
        <div className="wsc-card wsc-stat-card">
          <div className="wsc-stat-label">Events logged</div>
          <div className="wsc-stat-val">{events.length}</div>
        </div>
        <div className="wsc-card wsc-stat-card">
          <div className="wsc-stat-label">Avg show-up rate</div>
          <div className="wsc-stat-val" style={{ color: avgTurnout >= 70 ? "var(--success)" : undefined }}>
            {events.length > 0 ? `${avgTurnout}%` : "—"}
          </div>
        </div>
      </div>

      <div className="wsc-grid-hero">
        <div
          className="wsc-card"
          style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8 }}
        >
          <ReadinessGauge score={isNaN(readiness) ? 0 : readiness} />
          <div style={{ fontSize: 12, color: "var(--steel-dim)", textAlign: "center", lineHeight: 1.4 }}>
            {latestEvent
              ? `Show-up rate at ${displayEventLabel(latestEvent.name)}${latestEvent.session ? ` · ${latestEvent.session}` : ""}.`
              : "Log an event to see the show-up rate here."}
          </div>
        </div>
        <Suspense fallback={null}>
          <LiveHiveCard
            baseBearMap={baseBearMap}
            liveHiveRows={liveHiveRows}
            members={members}
            growth={growth}
            isGuest={isGuest}
            onOpenBearMap={onOpenBearMap}
          />
        </Suspense>
      </div>

      {!isGuest && (
      <div
        className="wsc-card"
        style={{
          marginTop: 14,
          padding: view === "flagged" && unreliable.length === 0 ? "12px 18px" : undefined,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: view === "flagged" && unreliable.length === 0 ? 0 : 12,
            flexWrap: "wrap",
          }}
        >
          {view === "flagged" && unreliable.length === 0 ? (
            <CheckCircle2 size={15} color="var(--success)" />
          ) : (
            <LogOut size={15} color="var(--amber)" />
          )}
          <div className="wsc-stat-label" style={{ margin: 0 }}>
            Attendance Watchlist
          </div>
          <span style={{ fontSize: 12, color: view === "flagged" && unreliable.length === 0 ? "var(--success)" : "var(--steel-dim)" }}>
            {view === "flagged"
              ? unreliable.length > 0
                ? `${unreliable.length} flagged`
                : "All clear · 0 flagged"
              : `${everyone.length} of ${activeMembers.length} members have sign-ups`}
          </span>
          <div className="wsc-tabs" style={{ marginLeft: "auto" }}>
            {[
              ["flagged", "Flagged only"],
              ["all", "Everyone"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`wsc-tab ${view === key ? "active" : ""}`}
                onClick={() => setView(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {view === "flagged" && unreliable.length === 0 ? null : rows.length === 0 ? (
          <EmptyState
            title="No sign-ups yet"
            body="Once members sign up for events, their recent and all-time rates will show here."
          />
        ) : (
          <div className="wsc-scroll" style={{ maxHeight: 380, overflowY: "auto" }}>
            <table className="wsc-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Breakdown</th>
                  <th title="Last 5 sign-ups">Recent</th>
                  <th title="All sign-ups">All-time</th>
                  <th title="Recent rate vs all-time rate">Trend</th>
                  <th>Last note</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ member, r }) => {
                  const parts = breakdownParts(r.recent);
                  return (
                    <tr
                      key={member.id}
                      style={{ cursor: onInspectMember ? "pointer" : undefined }}
                      onClick={() => onInspectMember && onInspectMember(member)}
                    >
                      <td style={{ fontWeight: 600 }}>
                        {member.name}
                        {view === "all" && r.flagged && (
                          <span
                            className="wsc-pill"
                            style={{ background: "rgba(236,104,91,0.16)", color: "var(--danger)", marginLeft: 8 }}
                          >
                            Flagged
                          </span>
                        )}
                      </td>
                      <td style={{ color: r.flagged ? "var(--danger)" : parts.length ? "var(--amber)" : "var(--steel-dim)" }}>
                        {parts.length ? parts.join(" · ") : "—"}
                      </td>
                      <td style={{ color: "var(--white)", fontFamily: "var(--font-mono)" }}>
                        {Math.round(r.recent.rate * 100)}%
                      </td>
                      <td style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
                        {Math.round(r.all.rate * 100)}%
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {r.trendVisible ? (
                          <TrendMark trend={r.trend} withLabel />
                        ) : (
                          <span style={{ color: "var(--steel-dim)" }}>—</span>
                        )}
                      </td>
                      <td
                        style={{
                          color: "var(--steel-dim)",
                          maxWidth: 220,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={r.recent.lastNote}
                      >
                        {r.recent.lastNote || "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      <div className="wsc-card" style={{ marginTop: 14 }}>
        <div className="wsc-stat-label" style={{ marginBottom: 12 }}>
          Recent event show-up rate
        </div>
        {recentEvents.length === 0 ? (
          <EmptyState title="No events logged" body="Create one on the Events tab to start tracking who shows up." />
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="wsc-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Event</th>
                  <th>Signed up</th>
                  <th>Attended</th>
                  <th>Show-up rate</th>
                </tr>
              </thead>
              <tbody>
                {recentEvents.map(({ ev, signed, attended, rate }) => (
                  <tr key={ev.id} style={{ cursor: onOpenEvent ? "pointer" : undefined }} onClick={() => onOpenEvent && onOpenEvent(ev)}>
                    <td style={{ color: "var(--steel)" }}>{fmtDate(ev.date)}</td>
                    <td style={{ fontWeight: 600 }}>
                      {displayEventLabel(ev.name)}
                      {ev.session ? ` · ${ev.session}` : ""}
                    </td>
                    <td style={{ fontFamily: "var(--font-mono)" }}>{signed}</td>
                    <td style={{ fontFamily: "var(--font-mono)", color: "var(--success)" }}>{attended}</td>
                    <td style={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>{rate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>
      )}
    </div>
  );
}
