import { useContext, useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { RELIABILITY } from "../../lib/constants.js";
import { fmtNum, formatTenure, roleColor, splitRoles } from "../../lib/formatters.js";
import { LabyrinthContext, ReliabilityContext } from "../../context/AppContexts.jsx";

export function TenureLabel({ joinDate, endDate }) {
  const val = formatTenure(joinDate, endDate);
  return val === "Unknown" ? (
    <span style={{ color: "var(--steel-dim)", fontStyle: "italic" }}>Unknown</span>
  ) : (
    <span>{val}</span>
  );
}

export function TrendMark({ trend, withLabel, detail }) {
  const map = {
    worsening: ["▲", "var(--danger)", "Worsening"],
    improving: ["▼", "var(--success)", "Improving"],
    steady: ["–", "var(--steel-dim)", "Steady"],
  };
  const [sym, color, label] = map[trend] || map.steady;
  return (
    <span
      style={{ color, fontWeight: 700 }}
      title={`Unreliability trend: ${label.toLowerCase()}${detail ? " · " + detail : ""}`}
    >
      {sym}
      {withLabel ? ` ${label}` : ""}
    </span>
  );
}

export function MemberTrend({ id, hideZero = false }) {
  const r = useContext(ReliabilityContext)[id];
  if (!r || !r.trendVisible) return null;
  const pct = Math.round(r.recent.rate * 100);
  if (hideZero && pct === 0 && !r.flagged) return null;
  const title = `Recent unreliability ${pct}% (last ${RELIABILITY.window} sign-ups) vs ${Math.round(r.all.rate * 100)}% all-time${r.flagged ? " · flagged" : ""}`;
  return (
    <span
      title={title}
      style={{
        fontSize: 12,
        marginRight: 8,
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        fontFamily: "var(--font-mono)",
      }}
    >
      <span style={{ color: r.flagged ? "var(--danger)" : "var(--steel-dim)", fontWeight: r.flagged ? 700 : 400 }}>
        {pct}%
      </span>
      {r.trend !== "steady" && <TrendMark trend={r.trend} />}
    </span>
  );
}

export function LabyrinthTag({ id }) {
  const l = useContext(LabyrinthContext)[id];
  if (!l) return null;
  return (
    <span
      title={`Labyrinth rank #${l.rank} in the alliance (score ${fmtNum(l.score)})`}
      style={{
        fontSize: 12,
        marginRight: 8,
        color: "var(--frost)",
        fontFamily: "var(--font-mono)",
        fontWeight: 600,
      }}
    >
      #{l.rank}
    </span>
  );
}

const RANK_COLORS = {
  R5: "var(--rank-r5)",
  R4: "var(--rank-r4)",
  R3: "var(--rank-r3)",
  R2: "var(--rank-r2)",
  R1: "var(--rank-r1)",
};

export function RankBadge({ rank }) {
  const c = RANK_COLORS[rank] || "var(--rank-r2)";
  return (
    <span
      className="wsc-badge"
      style={{
        background: `color-mix(in srgb, ${c} 14%, transparent)`,
        color: c,
        border: `1px solid color-mix(in srgb, ${c} 34%, transparent)`,
      }}
    >
      {rank}
    </span>
  );
}

export function RankBubble({ rank }) {
  const c = RANK_COLORS[rank] || "var(--rank-r2)";
  const label = rank || "?";
  return (
    <span
      title={rank || "Unranked"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: 28,
        height: 20,
        padding: "0 5px",
        borderRadius: 5,
        background: `color-mix(in srgb, ${c} 14%, transparent)`,
        border: `1px solid color-mix(in srgb, ${c} 38%, transparent)`,
        color: c,
        fontSize: 10.5,
        fontWeight: 700,
        letterSpacing: "0.02em",
        fontFamily: "var(--font-mono)",
        flexShrink: 0,
      }}
    >
      {label}
    </span>
  );
}

export function RoleBadge({ label }) {
  const roles = splitRoles(label);
  if (roles.length === 0) return <span style={{ color: "var(--steel-dim)" }}>—</span>;
  return (
    <span style={{ display: "inline-flex", gap: 5, flexWrap: "wrap", justifyContent: "center" }}>
      {roles.map((r, i) => {
        const c = roleColor(r);
        return (
          <span
            key={i}
            className="wsc-role-badge"
            style={{ color: c, borderColor: `${c}66`, background: `${c}14` }}
          >
            {r}
          </span>
        );
      })}
    </span>
  );
}

export function RoleTagInput({ value, onChange }) {
  const [text, setText] = useState("");
  const roles = splitRoles(value);
  const addRole = () => {
    const t = text.trim();
    if (t && !roles.includes(t)) onChange([...roles, t].join(", "));
    setText("");
  };
  const removeRole = (r) => onChange(roles.filter((x) => x !== r).join(", "));
  return (
    <div>
      {roles.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          {roles.map((r) => {
            const c = roleColor(r);
            return (
              <span
                key={r}
                className="wsc-role-badge"
                style={{ color: c, borderColor: `${c}66`, background: `${c}14`, gap: 5 }}
              >
                {r}
                <X size={11} style={{ cursor: "pointer" }} onClick={() => removeRole(r)} />
              </span>
            );
          })}
        </div>
      )}
      <input
        className="wsc-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            addRole();
          }
        }}
        onBlur={addRole}
        placeholder={roles.length ? "Add another role…" : "e.g. Rally Lead"}
      />
    </div>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="wsc-modal-wrap"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`wsc-modal wsc-scroll ${wide ? "wide" : ""}`}>
        <div className="wsc-modal-head">
          <h3>{title}</h3>
          <button className="wsc-btn wsc-btn-icon" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ title, body }) {
  return (
    <div className="wsc-empty">
      <div className="wsc-empty-title">{title}</div>
      <div style={{ fontSize: 13.5, maxWidth: 460, margin: "0 auto", lineHeight: 1.5 }}>{body}</div>
    </div>
  );
}

export function ReadinessGauge({ score }) {
  const color = score >= 70 ? "var(--success)" : score >= 40 ? "var(--amber)" : "var(--danger)";
  const r = 60;
  const cx = 74;
  const cy = 74;
  const startAngle = 135;
  const endAngle = 405;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const arcPoint = (deg) => [cx + r * Math.cos(toRad(deg)), cy + r * Math.sin(toRad(deg))];
  const [sx, sy] = arcPoint(startAngle);
  const [ex, ey] = arcPoint(endAngle);
  const clamped = Math.min(100, Math.max(0, score));
  const valueAngle = startAngle + (clamped / 100) * (endAngle - startAngle);
  const [vx, vy] = arcPoint(valueAngle);
  return (
    <svg viewBox="0 0 148 148" width="152" height="152">
      <path
        d={`M ${sx} ${sy} A ${r} ${r} 0 1 1 ${ex} ${ey}`}
        fill="none"
        stroke="var(--border)"
        strokeWidth="10"
        strokeLinecap="round"
      />
      {clamped > 0 && (
        <path
          d={`M ${sx} ${sy} A ${r} ${r} 0 ${clamped / 100 > 0.5 ? 1 : 0} 1 ${vx} ${vy}`}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
        />
      )}
      <text
        x="74"
        y="72"
        textAnchor="middle"
        fontFamily="var(--font-mono)"
        fontSize="28"
        fontWeight="700"
        fill="var(--white)"
      >
        {score}%
      </text>
      <text
        x="74"
        y="93"
        textAnchor="middle"
        fontFamily="var(--font-body)"
        fontSize="9.5"
        fontWeight="700"
        letterSpacing="0.09em"
        fill="var(--steel-dim)"
      >
        READINESS
      </text>
    </svg>
  );
}

export function SeatTag({ children, tone, title }) {
  return (
    <span
      title={title}
      style={{
        marginLeft: 6,
        padding: "1px 7px",
        borderRadius: 99,
        fontSize: 9.5,
        fontWeight: 700,
        letterSpacing: "0.05em",
        textTransform: "uppercase",
        fontFamily: "var(--font-mono)",
        color: tone === "amber" ? "var(--amber)" : "var(--steel)",
        background: tone === "amber" ? "rgba(240,173,78,0.12)" : "rgba(148,179,208,0.08)",
        border: `1px solid ${tone === "amber" ? "rgba(240,173,78,0.45)" : "var(--border)"}`,
      }}
    >
      {children}
    </span>
  );
}

export function ModeBadge({ mode }) {
  const isStrategy = mode === "strategy";
  const c = isStrategy ? "#B14EFF" : "#6FCBEA";
  return (
    <span
      className="wsc-role-badge"
      style={{
        color: c,
        borderColor: `${c}88`,
        background: `${c}14`,
        boxShadow: `0 0 8px ${c}33`,
        marginLeft: 8,
      }}
    >
      {isStrategy ? "Battle Record" : "Score Record"}
    </span>
  );
}

export function RolePill({ role, onToggle }) {
  const sub = role === "sub";
  return (
    <button
      type="button"
      onClick={onToggle}
      title={sub ? "Sub — click to switch to Joiner" : "Joiner — click to switch to Sub"}
      style={{
        marginLeft: 8,
        padding: "2px 8px",
        borderRadius: 99,
        cursor: "pointer",
        fontSize: 10,
        fontWeight: 700,
        letterSpacing: "0.05em",
        textTransform: "uppercase",
        fontFamily: "var(--font-mono)",
        background: sub ? "rgba(240,173,78,0.15)" : "rgba(148,179,208,0.08)",
        color: sub ? "var(--amber)" : "var(--steel)",
        border: `1px solid ${sub ? "rgba(240,173,78,0.5)" : "var(--border)"}`,
      }}
    >
      {sub ? "Sub" : "Joiner"}
    </button>
  );
}

export function ToastStack({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;
  return (
    <div className="wsc-toast-wrap" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`wsc-toast ${t.tone === "error" ? "wsc-toast-err" : t.tone === "ok" ? "wsc-toast-ok" : ""}`}
          onClick={() => onDismiss(t.id)}
        >
          <span>{t.message}</span>
          <X size={13} color="var(--steel-dim)" />
        </div>
      ))}
    </div>
  );
}

export function ActionMenu({ label, icon, variant = "", size = "sm", align = "right", title, disabled = false, items = [], children }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const close = () => setOpen(false);
  const btnCls = ["wsc-btn", size === "sm" ? "wsc-btn-sm" : "", variant === "primary" ? "wsc-btn-primary" : ""]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="wsc-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className={btnCls}
        disabled={disabled}
        title={title}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        {icon}
        {label && <span>{label}</span>}
        <ChevronDown size={12} style={{ opacity: 0.78, marginLeft: -1 }} />
      </button>
      {open && (
        <div className={`wsc-menu ${align === "left" ? "left" : ""}`} role="menu">
          {items.map((it, idx) => {
            if (it.type === "sep") return <div key={`sep-${idx}`} className="wsc-menu-sep" />;
            if (it.type === "label") {
              return (
                <div key={`lbl-${idx}`} className="wsc-menu-label">
                  {it.label}
                </div>
              );
            }
            return (
              <button
                key={it.key || it.label || idx}
                type="button"
                role="menuitem"
                disabled={it.disabled}
                className={`wsc-menu-item ${it.danger ? "danger" : ""} ${it.active ? "active" : ""}`}
                onClick={() => {
                  if (!it.keepOpen) setOpen(false);
                  it.onClick?.();
                }}
              >
                {it.icon && <span className="wsc-menu-item-icon">{it.icon}</span>}
                <span style={{ flex: 1, textAlign: "left" }}>{it.label}</span>
                {it.hint && <span className="wsc-menu-item-hint">{it.hint}</span>}
              </button>
            );
          })}
          {typeof children === "function" ? children(close) : children}
        </div>
      )}
    </div>
  );
}
