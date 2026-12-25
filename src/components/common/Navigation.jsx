import {
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  Map as MapIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Snowflake,
  TrendingUp,
  UserX,
  Users,
} from "lucide-react";

export function BottomNav({ tab, setTab, leaverCount }) {
  const items = [
    { id: "dashboard", label: "Home", icon: LayoutDashboard },
    { id: "roster", label: "Roster", icon: Users },
    { id: "growth", label: "Data", icon: TrendingUp },
    { id: "events", label: "Events", icon: CalendarDays },
    { id: "assignments", label: "Plans", icon: ClipboardList },
    { id: "bearmap", label: "Bear", icon: MapIcon },
    { id: "leavers", label: "Leavers", icon: UserX, count: leaverCount },
  ];
  return (
    <div className="wsc-bottomnav">
      {items.map((it) => (
        <button
          key={it.id}
          className={`wsc-bottomnav-btn ${tab === it.id ? "active" : ""}`}
          onClick={() => setTab(it.id)}
        >
          <it.icon size={18} />
          <span>{it.label}</span>
          {!!it.count && <span className="wsc-bottomnav-count">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Sidebar({ tab, setTab, allianceName, leaderName, leaverCount, collapsed, onToggleCollapse }) {
  const commandItems = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "roster", label: "Roster", icon: Users },
    { id: "growth", label: "Player Data", icon: TrendingUp },
  ];
  const opsItems = [
    { id: "events", label: "Events", icon: CalendarDays },
    { id: "assignments", label: "Battle Plans", icon: ClipboardList },
    { id: "bearmap", label: "Bear Map", icon: MapIcon },
    { id: "leavers", label: "Leavers", icon: UserX, count: leaverCount },
  ];

  const renderBtn = (it) => (
    <button
      key={it.id}
      className={`wsc-nav-btn ${tab === it.id ? "active" : ""}`}
      onClick={() => setTab(it.id)}
      title={collapsed ? (it.count ? `${it.label} (${it.count})` : it.label) : undefined}
      aria-label={it.label}
    >
      <it.icon size={16} />
      <span className="wsc-nav-label">{it.label}</span>
      {!!it.count && <span className="wsc-nav-count">{it.count}</span>}
    </button>
  );

  return (
    <div className={`wsc-side ${collapsed ? "collapsed" : ""}`}>
      <div className="wsc-brand">
        <div className="wsc-brand-mark" title={collapsed ? allianceName || "Alliance" : undefined}>
          <Snowflake size={16} color="#061A26" strokeWidth={2.5} />
        </div>
        <div className="wsc-brand-info" style={{ minWidth: 0 }}>
          <div className="wsc-brand-text" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {allianceName || "Alliance"}
          </div>
          <div className="wsc-brand-sub" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {leaderName ? `Led by ${leaderName}` : "Command Center"}
          </div>
        </div>
      </div>
      <div className="wsc-nav-section">Command</div>
      {commandItems.map(renderBtn)}
      <div className="wsc-nav-section">Operations</div>
      {opsItems.map(renderBtn)}
      {onToggleCollapse && (
        <button
          type="button"
          className="wsc-nav-btn wsc-side-toggle"
          onClick={onToggleCollapse}
          title={collapsed ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          <span className="wsc-nav-label">Collapse</span>
        </button>
      )}
    </div>
  );
}
