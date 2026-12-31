import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  LogIn,
  LogOut,
  Map as MapIcon,
  Moon,
  Settings,
  Snowflake,
  Sun,
  TrendingUp,
  UserPlus,
  UserX,
  Users,
} from "lucide-react";

export function BottomNav({ tab, setTab, leaverCount, extrasCount = 0, isGuest = false }) {
  const items = [
    { id: "dashboard", label: "Home", icon: LayoutDashboard },
    { id: "roster", label: "Roster", icon: Users },
    { id: "growth", label: "Data", icon: TrendingUp },
    { id: "events", label: "Events", icon: CalendarDays },
    ...(!isGuest ? [{ id: "assignments", label: "Plans", icon: ClipboardList }] : []),
    { id: "bearmap", label: "Bear", icon: MapIcon },
    ...(!isGuest ? [{ id: "leavers", label: "Leavers", icon: UserX, count: leaverCount }] : []),
    ...(!isGuest ? [{ id: "extras", label: "Extras", icon: UserPlus, count: extrasCount }] : []),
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

export function Sidebar({
  tab,
  setTab,
  allianceName,
  leaderName,
  leaverCount,
  extrasCount = 0,
  collapsed,
  onToggleCollapse,
  theme = "dark",
  onToggleTheme,
  onOpenSettings,
  onSignOut,
  isGuest = false,
  onOfficerSignIn,
}) {
  const commandItems = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "roster", label: "Roster", icon: Users },
    { id: "growth", label: "Player Data", icon: TrendingUp },
  ];
  const opsItems = [
    { id: "events", label: "Events", icon: CalendarDays },
    ...(!isGuest ? [{ id: "assignments", label: "Battle Plans", icon: ClipboardList }] : []),
    { id: "bearmap", label: "Bear Map", icon: MapIcon },
    ...(!isGuest ? [{ id: "leavers", label: "Leavers", icon: UserX, count: leaverCount }] : []),
    ...(!isGuest ? [{ id: "extras", label: "Bot Extras", icon: UserPlus, count: extrasCount }] : []),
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
          <Snowflake size={16} color="#FFFFFF" strokeWidth={2.4} />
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
      <div className="wsc-side-footer">
        {!isGuest && onOpenSettings && (
          <button
            type="button"
            className="wsc-nav-btn"
            onClick={onOpenSettings}
            title={collapsed ? "Settings & Exports" : undefined}
            aria-label="Settings & Exports"
          >
            <Settings size={16} />
            <span className="wsc-nav-label">Settings &amp; Exports</span>
          </button>
        )}
        {onToggleTheme && (
          <button
            type="button"
            className="wsc-nav-btn"
            onClick={onToggleTheme}
            title={collapsed ? (theme === "day" ? "Switch to Dark mode" : "Switch to Day mode") : undefined}
            aria-label={theme === "day" ? "Switch to Dark mode" : "Switch to Day mode"}
          >
            {theme === "day" ? <Moon size={16} /> : <Sun size={16} />}
            <span className="wsc-nav-label">{theme === "day" ? "Dark mode" : "Day mode"}</span>
          </button>
        )}
        {isGuest && onOfficerSignIn ? (
          <button
            type="button"
            className="wsc-nav-btn"
            onClick={onOfficerSignIn}
            title={collapsed ? "Officer Sign-In" : undefined}
            aria-label="Officer Sign-In"
          >
            <LogIn size={16} />
            <span className="wsc-nav-label">Officer Sign-In</span>
          </button>
        ) : (
          onSignOut && (
            <button
              type="button"
              className="wsc-nav-btn"
              onClick={onSignOut}
              title={collapsed ? "Sign out" : undefined}
              aria-label="Sign out"
            >
              <LogOut size={16} />
              <span className="wsc-nav-label">Sign out</span>
            </button>
          )
        )}
      </div>
      {onToggleCollapse && (
        <button
          type="button"
          className="wsc-side-handle"
          onClick={onToggleCollapse}
          title={collapsed ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>
      )}
    </div>
  );
}
