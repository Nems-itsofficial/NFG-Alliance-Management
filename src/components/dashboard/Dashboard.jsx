import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { LogOut, Swords, Zap } from "lucide-react";
import { CLASSES, CLASS_COLORS, FC_TROOP_LEVELS } from "../../lib/constants.js";
import { fmtDate, fmtPower, todayStr } from "../../lib/formatters.js";
import { attendedEventIds, breakdownParts, isEventFinal } from "../../lib/reliability.js";
import { EmptyState, ReadinessGauge, TrendMark } from "../common/UI.jsx";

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
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,179,208,0.12)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: "#9BB0C4", fontSize: 10.5 }}
              axisLine={{ stroke: "rgba(148,179,208,0.18)" }}
              tickLine={false}
              interval={0}
              angle={-35}
              textAnchor="end"
              height={50}
            />
            <YAxis
              tick={{ fill: "#9BB0C4", fontSize: 11 }}
              axisLine={{ stroke: "rgba(148,179,208,0.18)" }}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ fill: "rgba(111,203,234,0.06)" }}
              contentStyle={{
                background: "#0F1D2F",
                border: "1px solid rgba(111,203,234,0.34)",
                borderRadius: 10,
                fontSize: 12.5,
                boxShadow: "0 10px 28px rgba(0,0,0,0.45)",
              }}
              labelStyle={{ color: "#ECF5FA", fontWeight: 700, marginBottom: 4 }}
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

export function Dashboard({ members, growth, events, participation, reliability, onOpenEvent, onInspectMember }) {
  const activeMembers = members.filter((m) => m.status !== "left");
  const leaverCount = members.length - activeMembers.length;
  const [view, setView] = useState("flagged");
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

  const totalPower = useMemo(() => {
    const byMember = {};
    growth.forEach((g) => {
      byMember[g.memberId] = g;
    });
    return activeMembers.reduce((sum, m) => {
      const p = byMember[m.id]?.power;
      return sum + (p !== "" && p !== undefined && p !== null ? Number(p) : 0);
    }, 0);
  }, [growth, activeMembers]);

  return (
    <div>
      <div className="wsc-power-hero">
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div className="wsc-power-icon">
            <Swords size={25} />
          </div>
          <div>
            <div className="wsc-power-label">Total Alliance Power</div>
            <div className="wsc-power-value">{totalPower > 0 ? fmtPower(totalPower) : "0"}</div>
            <div className="wsc-power-sub">
              Across {activeMembers.length} active member{activeMembers.length !== 1 ? "s" : ""}
              {unreliable.length > 0 ? ` · ${unreliable.length} attendance flag${unreliable.length !== 1 ? "s" : ""}` : ""}
            </div>
          </div>
        </div>
      </div>

      <div
        className="wsc-grid"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))", marginBottom: 16 }}
      >
        <div className="wsc-card wsc-stat-card">
          <div className="wsc-stat-label">Active members</div>
          <div className="wsc-stat-val">{activeMembers.length}</div>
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
        <div className="wsc-card wsc-stat-card">
          <div className="wsc-stat-label">Leavers on file</div>
          <div className="wsc-stat-val" style={{ color: "var(--steel)" }}>
            {leaverCount}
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
              ? `Show-up rate at ${latestEvent.name}${latestEvent.session ? ` · ${latestEvent.session}` : ""}.`
              : "Log an event to see the show-up rate here."}
          </div>
        </div>
        <EndgameProgressChart members={activeMembers} growth={growth} />
      </div>

      <div style={{ marginTop: 14 }}>
        <T12SkillCard members={activeMembers} growth={growth} />
      </div>

      <div className="wsc-card" style={{ marginTop: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
          <LogOut size={15} color="var(--amber)" />
          <div className="wsc-stat-label" style={{ margin: 0 }}>
            Unreliable Attendance
          </div>
          <span style={{ fontSize: 12, color: "var(--steel-dim)" }}>
            {view === "flagged"
              ? unreliable.length > 0
                ? `${unreliable.length} flagged`
                : ""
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
        {rows.length === 0 ? (
          view === "flagged" ? (
            <EmptyState
              title="No reliability concerns"
              body="Members with 2+ incidents (no-show, late, offline in between or left early) making up half or more of their last 5 sign-ups will show here, with their most recent note. Older incidents roll off on their own as new sign-ups come in."
            />
          ) : (
            <EmptyState
              title="No sign-ups yet"
              body="Once members sign up for events, their recent and all-time rates will show here."
            />
          )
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
                      {ev.name}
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
    </div>
  );
}
