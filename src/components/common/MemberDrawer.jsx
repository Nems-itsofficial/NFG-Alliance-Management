import { useContext, useEffect, useMemo } from "react";
import { CalendarDays, Pencil, Shield, Swords, TrendingUp, X } from "lucide-react";
import { CLASSES, CLASS_COLORS, DURATION_LABELS } from "../../lib/constants.js";
import { fcLabel, fmtDate, fmtNum, fmtPower, tierLabel } from "../../lib/formatters.js";
import { breakdownParts } from "../../lib/reliability.js";
import { LabyrinthContext, ReliabilityContext } from "../../context/AppContexts.jsx";
import { RankBadge, RoleBadge, TenureLabel, TrendMark } from "./UI.jsx";

export function MemberDrawer({
  member,
  growth,
  events,
  participation,
  onClose,
  onEditRoster,
  onEditGrowth,
}) {
  const lab = useContext(LabyrinthContext)[member?.id];
  const rel = useContext(ReliabilityContext)[member?.id];
  const profile = useMemo(() => growth.find((g) => g.memberId === member?.id) || null, [growth, member]);

  const history = useMemo(() => {
    if (!member) return [];
    const evById = {};
    events.forEach((e) => {
      evById[e.id] = e;
    });
    return participation
      .filter((p) => p.memberId === member.id && p.signedUp && evById[p.eventId])
      .map((p) => ({ p, ev: evById[p.eventId] }))
      .sort((a, b) => (b.ev.date || "").localeCompare(a.ev.date || ""))
      .slice(0, 12);
  }, [member, events, participation]);

  useEffect(() => {
    if (!member) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [member, onClose]);

  if (!member) return null;

  return (
    <div
      className="wsc-drawer-wrap"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="wsc-drawer wsc-scroll">
        <div className="wsc-modal-head" style={{ marginBottom: 16 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <RankBadge rank={member.rank} />
              <h3 style={{ margin: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{member.name}</h3>
            </div>
            <div style={{ fontSize: 12, color: "var(--steel-dim)", marginTop: 4, fontFamily: "var(--font-mono)" }}>
              {member.gameId ? `ID ${member.gameId}` : "No Game ID"} · Tenure{" "}
              <TenureLabel joinDate={member.joinDate} endDate={member.leftDate || null} />
            </div>
          </div>
          <button className="wsc-btn wsc-btn-icon" onClick={onClose} aria-label="Close drawer">
            <X size={14} />
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
          <button
            className="wsc-btn wsc-btn-sm wsc-btn-primary"
            onClick={() => {
              onClose();
              onEditRoster(member);
            }}
          >
            <Pencil size={12} /> Edit Roster
          </button>
          <button
            className="wsc-btn wsc-btn-sm"
            onClick={() => {
              onClose();
              onEditGrowth(member.id);
            }}
          >
            <TrendingUp size={12} /> Edit Player Data
          </button>
        </div>

        <div className="wsc-grid" style={{ gridTemplateColumns: "1fr 1fr", marginBottom: 14 }}>
          <div className="wsc-class-block" style={{ margin: 0 }}>
            <div className="wsc-stat-label" style={{ marginBottom: 4 }}>Power</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 19, fontWeight: 700, color: "var(--white)" }}>
              {profile?.power ? fmtPower(profile.power) : "—"}
            </div>
            <div style={{ fontSize: 11, color: "var(--steel-dim)", marginTop: 2 }}>
              Furnace: <b style={{ color: "var(--frost)" }}>{profile?.furnaceLevel || "—"}</b>
            </div>
          </div>
          <div className="wsc-class-block" style={{ margin: 0 }}>
            <div className="wsc-stat-label" style={{ marginBottom: 4 }}>Labyrinth</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 19, fontWeight: 700, color: "var(--frost)" }}>
              {lab ? `#${lab.rank}` : "—"}
            </div>
            <div style={{ fontSize: 11, color: "var(--steel-dim)", marginTop: 2 }}>
              {lab ? `Score ${fmtNum(lab.score)}` : "Not imported"}
            </div>
          </div>
        </div>

        <div className="wsc-class-block">
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
            <Shield size={13} color="var(--frost)" />
            <div className="wsc-class-title" style={{ margin: 0 }}>Roles, Tags &amp; Notes</div>
          </div>
          <div style={{ marginBottom: 8 }}>
            <RoleBadge label={member.customRole} />
          </div>
          {(member.aliases || []).length > 0 && (
            <div style={{ fontSize: 12, color: "var(--steel)", marginBottom: 6 }}>
              <span style={{ color: "var(--steel-dim)" }}>Search tags: </span>
              {member.aliases.join(", ")}
            </div>
          )}
          <div style={{ fontSize: 12.5, color: "var(--steel-dim)", lineHeight: 1.45 }}>
            {member.notes || "No officer notes."}
          </div>
        </div>

        <div className="wsc-class-block">
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
            <Swords size={13} color="var(--frost)" />
            <div className="wsc-class-title" style={{ margin: 0 }}>Troop Progression</div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {CLASSES.map((c) => {
              const cls = profile?.classes?.[c.key];
              return (
                <div
                  key={c.key}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "rgba(11, 22, 36, 0.7)",
                    border: "1px solid var(--border-soft)",
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: CLASS_COLORS[c.key], marginBottom: 4 }}>
                    {c.label}
                  </div>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, color: "var(--white)" }}>
                    {tierLabel(cls)}
                  </div>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 11.5, color: "var(--steel-dim)" }}>
                    {fcLabel(cls)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="wsc-class-block">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <CalendarDays size={13} color="var(--frost)" />
              <div className="wsc-class-title" style={{ margin: 0 }}>Attendance &amp; Reliability</div>
            </div>
            {rel?.trendVisible && (
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
                <span style={{ color: rel.flagged ? "var(--danger)" : "var(--steel)" }}>
                  {Math.round(rel.recent.rate * 100)}%
                </span>{" "}
                <TrendMark trend={rel.trend} />
              </span>
            )}
          </div>
          {rel && breakdownParts(rel.recent).length > 0 && (
            <div style={{ fontSize: 12, color: rel.flagged ? "var(--danger)" : "var(--amber)", marginBottom: 8 }}>
              Recent: {breakdownParts(rel.recent).join(" · ")}
            </div>
          )}
          {history.length === 0 ? (
            <div style={{ fontSize: 12.5, color: "var(--steel-dim)" }}>No event history logged yet.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {history.map(({ p, ev }) => (
                <div
                  key={p.id || `${ev.id}-${member.id}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    padding: "7px 9px",
                    borderRadius: 8,
                    background: "rgba(11, 22, 36, 0.65)",
                    border: "1px solid var(--border-soft)",
                    fontSize: 12,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: "var(--white)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {ev.name}
                      {ev.session ? ` · ${ev.session}` : ""}
                    </div>
                    <div style={{ color: "var(--steel-dim)", fontSize: 11 }}>
                      {fmtDate(ev.date)}
                      {p.note ? ` · ${p.note}` : ""}
                    </div>
                  </div>
                  <span
                    className="wsc-pill"
                    style={{
                      background: p.attended ? "rgba(85, 201, 142, 0.16)" : "rgba(236, 104, 91, 0.16)",
                      color: p.attended ? "var(--success)" : "var(--danger)",
                      fontSize: 10.5,
                    }}
                  >
                    {p.attended ? DURATION_LABELS[p.durationStatus || "full"] : p.role === "sub" ? "Sub · Off" : "No-show"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
