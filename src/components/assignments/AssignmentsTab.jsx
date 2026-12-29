import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { CheckSquare, Copy, Download, Eye, EyeOff, Image as ImageIcon, MessageSquare, Plus, RotateCcw, Save, Send, Shield, Sparkles, Trash2, X } from "lucide-react";
import {
  CANYON_TEAMS,
  FOUNDRY_BUILDINGS,
  FOUNDRY_DEFAULT_META,
  FOUNDRY_HERO_SUGGESTIONS,
  FOUNDRY_PHASES,
  FOUNDRY_RATIO_PRESETS,
} from "../../lib/constants.js";
import { detectLegion, fmtDate, matchesSearch, planTypeOf, todayStr, uid } from "../../lib/formatters.js";
import {
  allSeatedMemberIds,
  autoFillCanyonByLabyrinth,
  carryOverFoundryMeta,
  countPairedSubs,
  countPrimarySeats,
  findFoundryMetaSource,
  foundryPhasesByMember,
  getBuildingComments,
  getFoundryMeta,
  getPairedSub,
  setPairedSub,
  updateFoundryMeta,
} from "../../lib/seats.js";
import { formatCanyonDiscord, formatCustomDiscord, formatFoundryDiscord } from "../../lib/discordFormat.js";
import { FOUNDRY_PNG_THEME_OPTIONS, renderCanyonPngBlob, renderFoundryPngBlob } from "../../lib/pngExports.js";
import { LabyrinthContext } from "../../context/AppContexts.jsx";
import { PoolPanel, SeatPicker } from "../common/SeatPicker.jsx";
import { ActionMenu, EmptyState, Modal } from "../common/UI.jsx";

function AssignmentModal({ onClose, onSave, events, canyonAssignments, foundryAssignments }) {
  const [type, setType] = useState("canyon");
  const [name, setName] = useState("");
  const [date, setDate] = useState(todayStr());
  const [legion, setLegion] = useState("LG1");
  const [eventId, setEventId] = useState("");
  const [cloneFromId, setCloneFromId] = useState("");

  const canSave = name.trim().length > 0;
  const typeName = type === "canyon" ? "Canyon Clash" : type === "foundry" ? "Foundry Battle" : "";
  const today = todayStr();
  const ofType = typeName ? events.filter((e) => e.type === typeName) : [];
  const fromEvents = [
    ...ofType.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date)),
    ...ofType.filter((e) => e.date < today).sort((a, b) => b.date.localeCompare(a.date)),
  ].slice(0, 15);

  const cloneOptions = type === "canyon" ? canyonAssignments : type === "foundry" ? foundryAssignments : [];

  const pickEvent = (id) => {
    setEventId(id);
    const ev = events.find((e) => e.id === id);
    if (!ev) return;
    setName(`${ev.type}${ev.session ? ` · ${ev.session}` : ""} — ${fmtDate(ev.date)}`);
    setDate(ev.date);
    const lg = detectLegion(ev.session);
    if (lg) setLegion(lg);
  };

  const placeholders = {
    canyon: 'e.g. "Canyon Clash — Dec 20"',
    foundry: 'e.g. "Foundry Battle · Legion 1 — Dec 22"',
    custom: 'e.g. "Alliance Championship — Dec 25"',
  };

  const carriedSource = type === "foundry" && !cloneFromId ? findFoundryMetaSource(foundryAssignments, legion) : null;

  const build = () => {
    const base = { id: uid(), name, date };
    let clonedSeats = {};
    if (cloneFromId && (type === "canyon" || type === "foundry")) {
      const src = cloneOptions.find((p) => p.id === cloneFromId);
      if (src?.seats) clonedSeats = JSON.parse(JSON.stringify(src.seats));
    }
    if (type === "foundry") {
      const seats = cloneFromId ? clonedSeats : carryOverFoundryMeta(foundryAssignments, legion);
      return { ...base, legion, seats };
    }
    if (type === "custom") return { ...base, teams: [] };
    return { ...base, seats: clonedSeats };
  };

  return (
    <Modal title="Create new battle plan" onClose={onClose}>
      <div className="wsc-field">
        <label className="wsc-label">Type</label>
        <select
          className="wsc-select"
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setEventId("");
            setCloneFromId("");
          }}
        >
          <option value="canyon">Canyon Clash</option>
          <option value="foundry">Foundry Battle</option>
          <option value="custom">Custom event</option>
        </select>
      </div>
      {fromEvents.length > 0 && (
        <div className="wsc-field">
          <label className="wsc-label">Link to an existing event (optional)</label>
          <select className="wsc-select" value={eventId} onChange={(e) => pickEvent(e.target.value)}>
            <option value="">None — blank plan</option>
            {fromEvents.map((e) => (
              <option key={e.id} value={e.id}>
                {fmtDate(e.date)}
                {e.session ? ` · ${e.session}` : ""}
              </option>
            ))}
          </select>
          <div style={{ fontSize: 11.5, color: "var(--steel-dim)", marginTop: 5 }}>
            Pulls that event&apos;s 30 Joiners &amp; 10 Subs into the seat picker.
          </div>
        </div>
      )}
      {cloneOptions.length > 0 && (
        <div className="wsc-field">
          <label className="wsc-label">Duplicate seats from previous plan (optional)</label>
          <select className="wsc-select" value={cloneFromId} onChange={(e) => setCloneFromId(e.target.value)}>
            <option value="">Start empty</option>
            {cloneOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.legion ? ` (${p.legion})` : ""}
              </option>
            ))}
          </select>
          <div style={{ fontSize: 11.5, color: "var(--steel-dim)", marginTop: 5 }}>
            Copies the previous lineup; anyone who didn&apos;t sign up for the linked event will automatically show a &quot;Not signed up&quot; badge.
          </div>
        </div>
      )}
      <div className="wsc-field">
        <label className="wsc-label">Name</label>
        <input
          className="wsc-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={placeholders[type]}
        />
      </div>
      {type === "foundry" && (
        <div className="wsc-field">
          <label className="wsc-label">Legion</label>
          <select className="wsc-select" value={legion} onChange={(e) => setLegion(e.target.value)}>
            <option value="LG1">Legion 1 (LG1)</option>
            <option value="LG2">Legion 2 (LG2)</option>
          </select>
          {carriedSource && (
            <div style={{ fontSize: 11.5, color: "var(--frost)", marginTop: 6 }}>
              Comments, heroes, formations &amp; hidden buildings will carry over from &quot;{carriedSource.name}&quot;.
            </div>
          )}
        </div>
      )}
      <div className="wsc-field">
        <label className="wsc-label">Date</label>
        <input className="wsc-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18 }}>
        <button className="wsc-btn" onClick={onClose}>
          Cancel
        </button>
        <button
          className="wsc-btn wsc-btn-primary"
          disabled={!canSave}
          onClick={() => canSave && onSave(type, build(), eventId || null)}
        >
          <Save size={13} /> Create
        </button>
      </div>
    </Modal>
  );
}

function CanyonEditor({
  assignment,
  members,
  growth,
  pool,
  allianceName,
  onChangeSeats,
  onExport,
  onExportPng,
  onCopyDiscord,
  onSendDiscord,
  onDelete,
  onBack,
}) {
  const lab = useContext(LabyrinthContext);
  const [showAll, setShowAll] = useState(false);
  const roster = members.filter((m) => m.status !== "left");
  const powerByMember = useMemo(() => {
    const map = {};
    growth.forEach((g) => {
      map[g.memberId] = g.power;
    });
    return map;
  }, [growth]);

  const seats = assignment.seats || {};
  const usedIds = useMemo(() => allSeatedMemberIds(seats), [seats]);
  const primaryCount = countPrimarySeats(seats, CANYON_TEAMS);
  const subCount = countPairedSubs(seats);
  const totalSeats = CANYON_TEAMS.reduce((s, t) => s + t.seats, 0);
  const poolFull = pool ? { ...pool, showAll, seatedIds: usedIds } : null;

  const setSeat = (teamKey, idx, memberId) => {
    const arr = [...(Array.isArray(seats[teamKey]) ? seats[teamKey] : [])];
    arr[idx] = memberId || null;
    onChangeSeats({ ...seats, [teamKey]: arr });
  };

  const setSub = (teamKey, idx, subId) => {
    onChangeSeats(setPairedSub(seats, teamKey, idx, subId));
  };

  const handleAutoFill = () => {
    if (
      primaryCount > 0 &&
      !window.confirm("Auto-Fill by Labyrinth Rank will replace the current Canyon seats. Continue?")
    ) {
      return;
    }
    const { seats: filled, count } = autoFillCanyonByLabyrinth({
      poolIds: pool?.ids,
      poolRoles: pool?.roles,
      members,
      growth,
      labyrinthRanks: lab,
    });
    if (count === 0) {
      window.alert("No active Joiners available to auto-fill.");
      return;
    }
    onChangeSeats(filled);
  };

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 14,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <button className="wsc-btn wsc-btn-sm" onClick={onBack}>
          &larr; Back to plans
        </button>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: 12.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
            {primaryCount} / {totalSeats} seats{subCount > 0 ? ` · ${subCount} sub${subCount !== 1 ? "s" : ""} paired` : ""}
          </span>
          <button
            className="wsc-btn wsc-btn-sm"
            onClick={handleAutoFill}
            title="Sorts Joiners by Labyrinth Rank (#1 first) into Anchor -> Balanced Harassment 1/2/3 -> Wall"
          >
            <Sparkles size={13} color="var(--frost)" /> Auto-fill by Labyrinth
          </button>
          <ActionMenu
            label="Share"
            icon={<Send size={13} />}
            items={[
              {
                label: "Send to Discord",
                icon: <Send size={13} color="var(--frost)" />,
                onClick: () =>
                  onSendDiscord?.({
                    title: assignment.name || "Canyon Clash",
                    category: "canyon",
                    hasImage: true,
                    defaultMode: "both",
                    defaultText: formatCanyonDiscord(assignment, members),
                    buildPngBlob: () => renderCanyonPngBlob(assignment, members, allianceName),
                  }),
              },
              {
                label: "Copy Discord text",
                icon: <Copy size={13} />,
                onClick: () => onCopyDiscord(formatCanyonDiscord(assignment, members)),
              },
            ]}
          />
          <ActionMenu
            label="Export"
            icon={<Download size={13} />}
            variant="primary"
            items={[
              {
                label: "Export Excel (.xlsx)",
                icon: <Download size={13} />,
                onClick: onExport,
              },
              {
                label: "Export PNG graphic",
                icon: <ImageIcon size={13} />,
                onClick: onExportPng,
              },
            ]}
          />
          <button
            type="button"
            className="wsc-btn wsc-btn-sm wsc-btn-icon wsc-btn-danger"
            onClick={onDelete}
            title="Delete plan"
            aria-label="Delete plan"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {poolFull && (
        <PoolPanel pool={poolFull} roster={roster} powerByMember={powerByMember} onToggleAll={() => setShowAll((v) => !v)} />
      )}

      {CANYON_TEAMS.map((team) => {
        const teamArr = Array.isArray(seats[team.key]) ? seats[team.key] : [];
        const teamFilled = teamArr.slice(0, team.seats).filter(Boolean).length;
        return (
          <div
            key={team.key}
            className="wsc-card"
            style={{ marginBottom: 12, borderTop: `2px solid ${team.accent}` }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
              <div className="wsc-stat-label" style={{ margin: 0, color: team.accent }}>
                {team.label}
              </div>
              <span style={{ fontSize: 11.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
                {teamFilled} / {team.seats} filled
              </span>
            </div>
            {team.hint && (
              <div style={{ fontSize: 12, color: "var(--steel-dim)", marginBottom: 10 }}>{team.hint}</div>
            )}
            {Array.from({ length: team.seats }).map((_, i) => (
              <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 7 }}>
                <span
                  style={{
                    width: 22,
                    paddingTop: 9,
                    textAlign: "right",
                    color: "var(--steel-dim)",
                    fontFamily: "var(--font-mono)",
                    fontSize: 12,
                  }}
                >
                  {i + 1}
                </span>
                <SeatPicker
                  value={teamArr[i] || ""}
                  subValue={getPairedSub(seats, team.key, i)}
                  roster={roster}
                  usedIds={usedIds}
                  powerByMember={powerByMember}
                  pool={poolFull}
                  onSelect={(id) => setSeat(team.key, i, id)}
                  onSelectSub={(subId) => setSub(team.key, i, subId)}
                />
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function FoundryEditor({
  assignment,
  members,
  growth,
  pool,
  allianceName,
  onChangeSeats,
  onExport,
  onExportPng,
  onCopyDiscord,
  onSendDiscord,
  onDelete,
  onBack,
}) {
  const [showAll, setShowAll] = useState(false);
  const [openComments, setOpenComments] = useState({});
  const [showBuildingsPanel, setShowBuildingsPanel] = useState(false);
  const [pngTheme, setPngTheme] = useState(() => {
    try {
      const saved = window.localStorage.getItem("wsc_foundry_png_theme");
      return FOUNDRY_PNG_THEME_OPTIONS.some((o) => o.id === saved) ? saved : "slate";
    } catch {
      return "slate";
    }
  });
  const updatePngTheme = (next) => {
    setPngTheme(next);
    try {
      window.localStorage.setItem("wsc_foundry_png_theme", next);
    } catch {
      // ignore storage errors
    }
  };
  const roster = members.filter((m) => m.status !== "left");
  const powerByMember = useMemo(() => {
    const map = {};
    growth.forEach((g) => {
      map[g.memberId] = g.power;
    });
    return map;
  }, [growth]);

  const seats = assignment.seats || {};
  const seatsRef = useRef(seats);
  seatsRef.current = seats;
  const [metaDraft, setMetaDraft] = useState(() => getFoundryMeta(seats));
  const [commentDrafts, setCommentDrafts] = useState({});

  useEffect(() => {
    setMetaDraft(getFoundryMeta(assignment.seats || {}));
    setCommentDrafts({});
    setOpenComments({});
    setShowBuildingsPanel(false);
  }, [assignment.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const hiddenSet = useMemo(() => new Set(metaDraft.hiddenBuildings || []), [metaDraft.hiddenBuildings]);
  const visibleBuildings = useMemo(
    () => FOUNDRY_BUILDINGS.filter((b) => !hiddenSet.has(b.key)),
    [hiddenSet]
  );
  const hiddenCount = FOUNDRY_BUILDINGS.length - visibleBuildings.length;
  const seatedIds = useMemo(() => allSeatedMemberIds(seats), [seats]);
  const phasesByMember = useMemo(() => foundryPhasesByMember(seats), [seats]);
  const totalSeats = visibleBuildings.reduce((s, b) => s + b.seats, 0);
  const filled = countPrimarySeats(seats, visibleBuildings);
  const subCount = countPairedSubs(seats);
  const poolFull = pool ? { ...pool, showAll, seatedIds } : null;

  const setSeat = (buildingKey, idx, memberId) => {
    const arr = [...(Array.isArray(seats[buildingKey]) ? seats[buildingKey] : [])];
    arr[idx] = memberId || null;
    onChangeSeats({ ...seats, [buildingKey]: arr });
  };

  const setSub = (buildingKey, idx, subId) => {
    onChangeSeats(setPairedSub(seats, buildingKey, idx, subId));
  };

  const saveMetaPatch = (patch) => {
    onChangeSeats(updateFoundryMeta(seatsRef.current, patch));
  };

  const updateMetaField = (key, val, commitNow = false) => {
    setMetaDraft((prev) => ({ ...prev, [key]: val }));
    if (commitNow) saveMetaPatch({ [key]: val });
  };

  const updateJoinerField = (kind, idx, val, commitNow = false) => {
    setMetaDraft((prev) => {
      const nextArr = [...prev[kind]];
      nextArr[idx] = val;
      if (commitNow) saveMetaPatch({ [kind]: nextArr });
      return { ...prev, [kind]: nextArr };
    });
  };

  const saveBuildingComment = (b, field, val) => {
    const cur = seatsRef.current?._meta?.comments || {};
    const prevEntry = cur[b.key] || {};
    const nextComments = { ...cur, [b.key]: { ...prevEntry, [field]: val } };
    saveMetaPatch({ comments: nextComments });
  };

  const resetBuildingComment = (b) => {
    const cur = { ...(seatsRef.current?._meta?.comments || {}) };
    delete cur[b.key];
    setCommentDrafts((prev) => {
      const next = { ...prev };
      delete next[b.key];
      return next;
    });
    saveMetaPatch({ comments: cur });
  };

  const setHiddenBuildings = (keys) => {
    const clean = Array.from(new Set(keys));
    setMetaDraft((prev) => ({ ...prev, hiddenBuildings: clean }));
    saveMetaPatch({ hiddenBuildings: clean });
  };

  const toggleBuildingHidden = (key) => {
    const cur = metaDraft.hiddenBuildings || [];
    const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
    setHiddenBuildings(next);
  };

  const resetAllMeta = () => {
    if (!window.confirm("Reset all Foundry comments, heroes, formations, hidden buildings, and general notice back to template defaults?")) return;
    setMetaDraft({
      ...FOUNDRY_DEFAULT_META,
      rallyJoiners: [...FOUNDRY_DEFAULT_META.rallyJoiners],
      garrisonJoiners: [...FOUNDRY_DEFAULT_META.garrisonJoiners],
      comments: {},
      hiddenBuildings: [],
    });
    setCommentDrafts({});
    const nextSeats = { ...seatsRef.current };
    delete nextSeats._meta;
    onChangeSeats(nextSeats);
  };

  const slotRoleLabel = (b, idx) => {
    if (idx === 0 && b.firstRole) return { text: b.firstRole, lead: true };
    if (b.numberedRole) return { text: `${b.numberedRole} ${idx + 1}`, lead: false };
    return { text: b.restRole || `Seat ${idx + 1}`, lead: false };
  };

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 14,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <button className="wsc-btn wsc-btn-sm" onClick={onBack}>
          &larr; Back to plans
        </button>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: 12.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
            {filled} / {totalSeats} slots{subCount > 0 ? ` · ${subCount} sub${subCount !== 1 ? "s" : ""} paired` : ""}
            {hiddenCount > 0 ? ` · ${hiddenCount} hidden` : ""} ·{" "}
            {assignment.legion === "LG2" ? "Legion 2" : "Legion 1"}
          </span>
          <button
            type="button"
            className="wsc-btn wsc-btn-sm"
            style={
              showBuildingsPanel || hiddenCount > 0
                ? { borderColor: "var(--frost-border)", color: "var(--frost)" }
                : undefined
            }
            onClick={() => setShowBuildingsPanel((v) => !v)}
            title="Show or hide Foundry buildings in the editor and exports"
          >
            {hiddenCount > 0 ? <EyeOff size={13} /> : <Eye size={13} />} Buildings ({visibleBuildings.length}/{FOUNDRY_BUILDINGS.length})
          </button>
          <ActionMenu
            label="Share"
            icon={<Send size={13} />}
            items={[
              {
                label: "Send to Discord",
                icon: <Send size={13} color="var(--frost)" />,
                onClick: () =>
                  onSendDiscord?.({
                    title: assignment.name || `Foundry ${assignment.legion || "LG1"}`,
                    category: "foundry",
                    hasImage: true,
                    defaultMode: "both",
                    defaultText: formatFoundryDiscord(assignment, members),
                    themeOptions: FOUNDRY_PNG_THEME_OPTIONS,
                    defaultTheme: pngTheme,
                    onThemeChange: updatePngTheme,
                    buildPngBlob: (tKey) => renderFoundryPngBlob(assignment, members, allianceName, tKey || pngTheme),
                  }),
              },
              {
                label: "Copy Discord text",
                icon: <Copy size={13} />,
                onClick: () => onCopyDiscord(formatFoundryDiscord(assignment, members)),
              },
            ]}
          />
          <ActionMenu
            label="Export"
            icon={<Download size={13} />}
            variant="primary"
          >
            {(close) => (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="wsc-menu-item"
                  onClick={() => {
                    close();
                    onExport();
                  }}
                >
                  <span className="wsc-menu-item-icon"><Download size={13} /></span>
                  <span>Export Excel (.xlsx)</span>
                </button>
                <div className="wsc-menu-sep" />
                <div className="wsc-menu-label">PNG Theme</div>
                <div style={{ display: "flex", gap: 4, padding: "2px 8px 6px" }}>
                  {FOUNDRY_PNG_THEME_OPTIONS.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      className={`wsc-chip ${pngTheme === o.id ? "active" : ""}`}
                      style={{ flex: 1, justifyContent: "center", fontSize: 11, padding: "4px 6px" }}
                      onClick={() => updatePngTheme(o.id)}
                    >
                      {o.label.split(" ")[0]}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  role="menuitem"
                  className="wsc-menu-item"
                  onClick={() => {
                    close();
                    onExportPng(pngTheme);
                  }}
                >
                  <span className="wsc-menu-item-icon"><ImageIcon size={13} /></span>
                  <span>Export PNG graphic</span>
                </button>
              </>
            )}
          </ActionMenu>
          <button
            type="button"
            className="wsc-btn wsc-btn-sm wsc-btn-icon wsc-btn-danger"
            onClick={onDelete}
            title="Delete plan"
            aria-label="Delete plan"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {showBuildingsPanel && (
        <div className="wsc-card" style={{ marginBottom: 14, borderTop: "2px solid var(--frost)" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
              marginBottom: 10,
            }}
          >
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--white)", display: "flex", alignItems: "center", gap: 7 }}>
              <Eye size={14} style={{ color: "var(--frost)" }} />
              Show / Hide Buildings
              <span style={{ fontSize: 11.5, color: "var(--steel-dim)", fontWeight: 500, fontFamily: "var(--font-mono)" }}>
                {visibleBuildings.length}/{FOUNDRY_BUILDINGS.length} visible
              </span>
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                className="wsc-btn wsc-btn-sm"
                onClick={() => setHiddenBuildings(FOUNDRY_BUILDINGS.filter((b) => b.optional).map((b) => b.key))}
              >
                Core only (hide optional)
              </button>
              <button
                type="button"
                className="wsc-btn wsc-btn-sm"
                disabled={hiddenCount === 0}
                onClick={() => setHiddenBuildings([])}
              >
                Show all {FOUNDRY_BUILDINGS.length}
              </button>
              <button
                type="button"
                className="wsc-btn wsc-btn-sm"
                style={{ padding: "5px 7px" }}
                onClick={() => setShowBuildingsPanel(false)}
                aria-label="Close buildings panel"
              >
                <X size={13} />
              </button>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            {FOUNDRY_PHASES.map((ph) => {
              const phaseBuildings = FOUNDRY_BUILDINGS.filter((b) => b.phase === ph.phase);
              return (
                <div key={ph.phase} style={{ display: "flex", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      fontFamily: "var(--font-mono)",
                      color: "var(--steel-dim)",
                      textTransform: "uppercase",
                      minWidth: 62,
                      paddingTop: 5,
                    }}
                  >
                    Phase {ph.phase}
                  </span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", flex: 1 }}>
                    {phaseBuildings.map((b) => {
                      const isHidden = hiddenSet.has(b.key);
                      const bArr = Array.isArray(seats[b.key]) ? seats[b.key] : [];
                      const bFilled = bArr.slice(0, b.seats).filter(Boolean).length;
                      return (
                        <button
                          key={b.key}
                          type="button"
                          className={`wsc-chip ${isHidden ? "" : "active"}`}
                          style={{
                            opacity: isHidden ? 0.65 : 1,
                            fontSize: 11.5,
                            padding: "4px 9px",
                          }}
                          onClick={() => toggleBuildingHidden(b.key)}
                          title={isHidden ? `Show ${b.label}` : `Hide ${b.label}`}
                        >
                          {isHidden ? (
                            <EyeOff size={11} />
                          ) : (
                            <span style={{ width: 7, height: 7, borderRadius: 2, background: b.accent, display: "inline-block" }} />
                          )}
                          <span>{b.label}</span>
                          {isHidden && bFilled > 0 && (
                            <span style={{ color: "var(--warn)", fontFamily: "var(--font-mono)", fontSize: 10.5 }}>
                              ({bFilled})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ fontSize: 11.5, color: "var(--steel-dim)", marginTop: 10 }}>
            Hidden buildings are omitted from PNG &amp; Discord and left blank in Excel. Seated players stay saved if you unhide them. Carries over to new Foundry plans.
          </div>
        </div>
      )}

      {poolFull && (
        <PoolPanel pool={poolFull} roster={roster} powerByMember={powerByMember} onToggleAll={() => setShowAll((v) => !v)} />
      )}

      {visibleBuildings.length === 0 && (
        <div className="wsc-card" style={{ marginBottom: 14, textAlign: "center", padding: "28px 18px" }}>
          <div style={{ fontSize: 13.5, color: "var(--steel-dim)", marginBottom: 10 }}>
            All Foundry buildings are currently hidden.
          </div>
          <button type="button" className="wsc-btn wsc-btn-sm" onClick={() => setHiddenBuildings([])}>
            <Eye size={13} /> Show all {FOUNDRY_BUILDINGS.length} buildings
          </button>
        </div>
      )}

      {FOUNDRY_PHASES.map((ph) => {
        const buildings = FOUNDRY_BUILDINGS.filter((b) => b.phase === ph.phase && !hiddenSet.has(b.key));
        if (buildings.length === 0) return null;
        return (
          <div key={ph.phase}>
            <div className="wsc-phase-banner">
              <span className="wsc-phase-title">
                Phase {ph.phase} · {ph.label}
              </span>
              <span className="wsc-phase-sub">{ph.subtitle}</span>
            </div>
            <div className="wsc-foundry-grid">
              {buildings.map((b) => {
                const bArr = Array.isArray(seats[b.key]) ? seats[b.key] : [];
                const bFilled = bArr.slice(0, b.seats).filter(Boolean).length;
                const savedCm = getBuildingComments(seats, b);
                const draftCm = commentDrafts[b.key] || {};
                const capText = draftCm.captain !== undefined ? draftCm.captain : savedCm.captain;
                const teamText = draftCm.team !== undefined ? draftCm.team : savedCm.team;
                const isCmOpen = !!openComments[b.key];
                const previewText = capText
                  ? `Captain: ${capText}`
                  : (teamText || "").split("\n")[0] || "";
                return (
                  <div
                    key={b.key}
                    className="wsc-card"
                    style={{
                      borderTop: `2px solid ${b.accent}`,
                      gridColumn: b.key === "offensive" ? "1 / -1" : undefined,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        marginBottom: 4,
                      }}
                    >
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--white)", display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ width: 8, height: 8, borderRadius: 2, background: b.accent, display: "inline-block" }} />
                        {b.label}
                        {b.optional && (
                          <span style={{ fontSize: 10.5, color: "var(--steel-dim)", fontWeight: 500 }}>(optional)</span>
                        )}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <button
                          type="button"
                          className={`wsc-chip ${isCmOpen || savedCm.customized ? "active" : ""}`}
                          style={{ padding: "3px 8px", fontSize: 10.5 }}
                          onClick={() => setOpenComments((prev) => ({ ...prev, [b.key]: !prev[b.key] }))}
                          title="View or edit Excel comments & instructions for this building"
                        >
                          <MessageSquare size={11} /> {savedCm.customized ? "Comment*" : "Comments"}
                        </button>
                        <button
                          type="button"
                          className="wsc-chip"
                          style={{ padding: "3px 6px", fontSize: 10.5 }}
                          onClick={() => toggleBuildingHidden(b.key)}
                          title={`Hide ${b.label}`}
                          aria-label={`Hide ${b.label}`}
                        >
                          <EyeOff size={11} />
                        </button>
                        <span style={{ fontSize: 11.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
                          {bFilled} / {b.seats}
                        </span>
                      </div>
                    </div>
                    {previewText && !isCmOpen && (
                      <div
                        style={{
                          fontSize: 11,
                          color: "var(--steel-dim)",
                          marginBottom: b.note ? 2 : 9,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={previewText}
                      >
                        {previewText}
                      </div>
                    )}
                    {b.note && (
                      <div style={{ fontSize: 11.5, color: "var(--steel-dim)", marginBottom: 10 }}>{b.note}</div>
                    )}
                    {isCmOpen && (
                      <div
                        style={{
                          background: "var(--surface-sub)",
                          border: "1px solid var(--border)",
                          borderRadius: 9,
                          padding: "10px 11px",
                          marginBottom: 11,
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        {b.captainCommentCell && (
                          <div>
                            <label className="wsc-label" style={{ marginBottom: 4 }}>
                              Captain comment ({b.captainCommentCell})
                            </label>
                            <input
                              className="wsc-input"
                              style={{ padding: "6px 9px", fontSize: 12 }}
                              value={capText}
                              onChange={(e) =>
                                setCommentDrafts((prev) => ({
                                  ...prev,
                                  [b.key]: { ...(prev[b.key] || {}), captain: e.target.value },
                                }))
                              }
                              onBlur={(e) => saveBuildingComment(b, "captain", e.target.value)}
                              placeholder="e.g. Tp here and first march."
                            />
                          </div>
                        )}
                        <div>
                          <label className="wsc-label" style={{ marginBottom: 4 }}>
                            Team / Filler instructions ({b.commentCell})
                          </label>
                          <textarea
                            className="wsc-textarea"
                            rows={4}
                            style={{ padding: "6px 9px", fontSize: 12, lineHeight: 1.4 }}
                            value={teamText}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({
                                ...prev,
                                [b.key]: { ...(prev[b.key] || {}), team: e.target.value },
                              }))
                            }
                            onBlur={(e) => saveBuildingComment(b, "team", e.target.value)}
                          />
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 11, color: "var(--steel-dim)" }}>
                            Saves on blur · exports into Excel sheet
                          </span>
                          {savedCm.customized && (
                            <button
                              type="button"
                              className="wsc-btn wsc-btn-sm"
                              style={{ padding: "3px 8px", fontSize: 11 }}
                              onClick={() => resetBuildingComment(b)}
                            >
                              <RotateCcw size={11} /> Reset default
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {Array.from({ length: b.seats }).map((_, i) => {
                      const role = slotRoleLabel(b, i);
                      let slotPlaceholder;
                      if (b.key === "castle" && i === 0) slotPlaceholder = "All rally leaders (default if blank)…";
                      else if (b.key === "offensive" && i === 1) slotPlaceholder = "Gathering team (default if fillers left blank)…";
                      return (
                        <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 7 }}>
                          <span
                            className={`wsc-seat-role ${role.lead ? "wsc-seat-role-lead" : ""}`}
                            style={{ marginTop: 6 }}
                          >
                            {role.text}
                          </span>
                          <SeatPicker
                            value={bArr[i] || ""}
                            subValue={getPairedSub(seats, b.key, i)}
                            roster={roster}
                            usedIds={new Set()}
                            powerByMember={powerByMember}
                            pool={poolFull}
                            phasesByMember={phasesByMember}
                            placeholder={slotPlaceholder}
                            onSelect={(id) => setSeat(b.key, i, id)}
                            onSelectSub={(subId) => setSub(b.key, i, subId)}
                          />
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Troop Composition — Heroes, Formations & General Notice (synced with Excel B48:C58 + D47, Discord & PNG) */}
      <datalist id="foundry-hero-list">
        {FOUNDRY_HERO_SUGGESTIONS.map((h) => (
          <option key={h} value={h} />
        ))}
      </datalist>

      <div className="wsc-phase-banner">
        <span className="wsc-phase-title" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Shield size={13} /> Troop Composition, Heroes &amp; Notice
        </span>
        <span className="wsc-phase-sub">Synced with Excel (B48:C58 &amp; D47), Discord &amp; PNG exports</span>
      </div>

      <div className="wsc-foundry-grid" style={{ marginBottom: 14 }}>
        {/* Rally Formation & Heroes */}
        <div className="wsc-card" style={{ borderTop: "2px solid var(--success)" }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--white)", marginBottom: 10 }}>
            Rally Formation &amp; Heroes
          </div>
          <div className="wsc-field">
            <label className="wsc-label">Formation / Ratio (B48)</label>
            <input
              className="wsc-input"
              style={{ fontFamily: "var(--font-mono)" }}
              value={metaDraft.rallyRatio}
              onChange={(e) => updateMetaField("rallyRatio", e.target.value)}
              onBlur={(e) => saveMetaPatch({ rallyRatio: e.target.value })}
              placeholder="e.g. 50/10/40"
            />
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 6 }}>
              {FOUNDRY_RATIO_PRESETS.rally.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`wsc-chip ${metaDraft.rallyRatio === r ? "active" : ""}`}
                  style={{ padding: "3px 8px", fontSize: 11, fontFamily: "var(--font-mono)" }}
                  onClick={() => updateMetaField("rallyRatio", r, true)}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div className="wsc-field">
            <label className="wsc-label">Rally Lead Hero Trio (B49)</label>
            <input
              className="wsc-input"
              value={metaDraft.rallyLead}
              onChange={(e) => updateMetaField("rallyLead", e.target.value)}
              onBlur={(e) => saveMetaPatch({ rallyLead: e.target.value })}
              placeholder="e.g. Hervor/Karol/Rufus"
            />
          </div>
          <div className="wsc-field" style={{ marginBottom: 0 }}>
            <label className="wsc-label">Joiner Heroes (B52 · B54 · B56 · B58)</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
              {[0, 1, 2, 3].map((i) => (
                <input
                  key={i}
                  list="foundry-hero-list"
                  className="wsc-input"
                  style={{ padding: "6px 9px", fontSize: 12.5 }}
                  value={metaDraft.rallyJoiners[i] || ""}
                  onChange={(e) => updateJoinerField("rallyJoiners", i, e.target.value)}
                  onBlur={(e) => {
                    const nextArr = [...metaDraft.rallyJoiners];
                    nextArr[i] = e.target.value;
                    saveMetaPatch({ rallyJoiners: nextArr });
                  }}
                  placeholder={`Joiner ${i + 1}`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Garrison Formation & Heroes */}
        <div className="wsc-card" style={{ borderTop: "2px solid var(--frost)" }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--white)", marginBottom: 10 }}>
            Garrison Formation &amp; Heroes
          </div>
          <div className="wsc-field">
            <label className="wsc-label">Formation / Ratio (C48)</label>
            <input
              className="wsc-input"
              style={{ fontFamily: "var(--font-mono)" }}
              value={metaDraft.garrisonRatio}
              onChange={(e) => updateMetaField("garrisonRatio", e.target.value)}
              onBlur={(e) => saveMetaPatch({ garrisonRatio: e.target.value })}
              placeholder="e.g. 50/15/35"
            />
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 6 }}>
              {FOUNDRY_RATIO_PRESETS.garrison.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`wsc-chip ${metaDraft.garrisonRatio === r ? "active" : ""}`}
                  style={{ padding: "3px 8px", fontSize: 11, fontFamily: "var(--font-mono)" }}
                  onClick={() => updateMetaField("garrisonRatio", r, true)}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div className="wsc-field">
            <label className="wsc-label">Garrison Lead Hero Trio (C49)</label>
            <input
              className="wsc-input"
              value={metaDraft.garrisonLead}
              onChange={(e) => updateMetaField("garrisonLead", e.target.value)}
              onBlur={(e) => saveMetaPatch({ garrisonLead: e.target.value })}
              placeholder="e.g. Karol/Lloydl/Ligeia"
            />
          </div>
          <div className="wsc-field" style={{ marginBottom: 0 }}>
            <label className="wsc-label">Joiner Heroes (C52 · C54 · C56 · C58)</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
              {[0, 1, 2, 3].map((i) => (
                <input
                  key={i}
                  list="foundry-hero-list"
                  className="wsc-input"
                  style={{ padding: "6px 9px", fontSize: 12.5 }}
                  value={metaDraft.garrisonJoiners[i] || ""}
                  onChange={(e) => updateJoinerField("garrisonJoiners", i, e.target.value)}
                  onBlur={(e) => {
                    const nextArr = [...metaDraft.garrisonJoiners];
                    nextArr[i] = e.target.value;
                    saveMetaPatch({ garrisonJoiners: nextArr });
                  }}
                  placeholder={`Joiner ${i + 1}`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* General Notice (D47) */}
      <div className="wsc-card" style={{ marginBottom: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
          <label className="wsc-label" style={{ margin: 0 }}>
            General Foundry Notice / Reminder (D47)
          </label>
          <button type="button" className="wsc-btn wsc-btn-sm" onClick={resetAllMeta}>
            <RotateCcw size={12} /> Reset all comments &amp; heroes to default
          </button>
        </div>
        <textarea
          className="wsc-textarea"
          rows={3}
          value={metaDraft.generalNotice}
          onChange={(e) => updateMetaField("generalNotice", e.target.value)}
          onBlur={(e) => saveMetaPatch({ generalNotice: e.target.value })}
          placeholder="General reminders shown in Excel D47, PNG & Discord…"
        />
      </div>
    </div>
  );
}

function CustomTeamCard({ team, roster, powerByMember, onChange, onRemove }) {
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const itemRefs = useRef([]);
  const memberIds = team.memberIds || [];

  const addMember = (id) => {
    if (!memberIds.includes(id)) onChange({ ...team, memberIds: [...memberIds, id] });
    setQuery("");
    setHighlighted(0);
  };
  const removeMember = (id) => onChange({ ...team, memberIds: memberIds.filter((m) => m !== id) });
  const candidates = query
    ? roster.filter((m) => !memberIds.includes(m.id) && matchesSearch(m, query)).slice(0, 15)
    : [];

  useEffect(() => {
    itemRefs.current[highlighted]?.scrollIntoView({ block: "nearest" });
  }, [highlighted]);

  const handleKeyDown = (e) => {
    if (!candidates.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, candidates.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      addMember((candidates[highlighted] || candidates[0]).id);
    } else if (e.key === "Escape") {
      setQuery("");
    }
  };

  return (
    <div className="wsc-card" style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <input
          className="wsc-input"
          style={{ maxWidth: 280, fontWeight: 600 }}
          value={team.name}
          onChange={(e) => onChange({ ...team, name: e.target.value })}
          placeholder="Team name"
        />
        <button className="wsc-btn wsc-btn-icon wsc-btn-danger" onClick={onRemove} aria-label="Remove team">
          <Trash2 size={13} />
        </button>
      </div>
      <div className="wsc-field">
        <label className="wsc-label">Members</label>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          {memberIds.map((id) => {
            const m = roster.find((r) => r.id === id);
            return m ? (
              <span
                key={id}
                className="wsc-pill"
                style={{
                  background: "var(--panel-2)",
                  border: "1px solid var(--border-soft)",
                  color: "var(--white)",
                  gap: 6,
                }}
              >
                {m.name}
                <X size={11} style={{ cursor: "pointer" }} onClick={() => removeMember(id)} />
              </span>
            ) : null;
          })}
        </div>
        <div style={{ position: "relative" }}>
          <input
            className="wsc-input"
            placeholder="Search a member or tag to add…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlighted(0);
            }}
            onKeyDown={handleKeyDown}
          />
          {query && (
            <div className="wsc-dropdown wsc-scroll">
              {candidates.length === 0 ? (
                <div style={{ padding: 10, fontSize: 12.5, color: "var(--steel-dim)" }}>No matches</div>
              ) : (
                candidates.map((m, i) => (
                  <div
                    key={m.id}
                    ref={(el) => (itemRefs.current[i] = el)}
                    className={`wsc-dropdown-item ${i === highlighted ? "active" : ""}`}
                    onMouseEnter={() => setHighlighted(i)}
                    onMouseDown={() => addMember(m.id)}
                  >
                    {m.name}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
      <div className="wsc-field">
        <label className="wsc-label">Rally lead</label>
        <SeatPicker
          value={team.rallyLeadId || ""}
          roster={roster}
          usedIds={new Set()}
          powerByMember={powerByMember}
          onSelect={(id) => onChange({ ...team, rallyLeadId: id })}
        />
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <div className="wsc-field" style={{ flex: 1 }}>
          <label className="wsc-label">Rally heroes / ratio</label>
          <textarea
            className="wsc-textarea"
            rows={2}
            value={team.rallyNotes || ""}
            onChange={(e) => onChange({ ...team, rallyNotes: e.target.value })}
            placeholder="e.g. 50/10/40 — Hervor/Karol/Rufus"
          />
        </div>
        <div className="wsc-field" style={{ flex: 1 }}>
          <label className="wsc-label">Joiner heroes / ratio</label>
          <textarea
            className="wsc-textarea"
            rows={2}
            value={team.joinerNotes || ""}
            onChange={(e) => onChange({ ...team, joinerNotes: e.target.value })}
            placeholder="e.g. 50/15/35 — Karol/Lloyd/Ligeia"
          />
        </div>
      </div>
    </div>
  );
}

function CustomEditor({ assignment, members, growth, onChangeTeams, onExport, onCopyDiscord, onSendDiscord, onDelete, onBack }) {
  const roster = members.filter((m) => m.status !== "left");
  const powerByMember = useMemo(() => {
    const map = {};
    growth.forEach((g) => {
      map[g.memberId] = g.power;
    });
    return map;
  }, [growth]);
  const teams = assignment.teams || [];
  const updateTeam = (idx, next) => {
    const arr = [...teams];
    arr[idx] = next;
    onChangeTeams(arr);
  };
  const removeTeam = (idx) => onChangeTeams(teams.filter((_, i) => i !== idx));
  const addTeam = () =>
    onChangeTeams([
      ...teams,
      { id: uid(), name: `Team ${teams.length + 1}`, memberIds: [], rallyLeadId: "", rallyNotes: "", joinerNotes: "" },
    ]);

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 14,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <button className="wsc-btn wsc-btn-sm" onClick={onBack}>
          &larr; Back to plans
        </button>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <ActionMenu
            label="Share"
            icon={<Send size={13} />}
            items={[
              {
                label: "Send to Discord",
                icon: <Send size={13} color="var(--frost)" />,
                onClick: () =>
                  onSendDiscord?.({
                    title: assignment.name || "Custom Battle Plan",
                    category: "custom",
                    hasImage: false,
                    defaultText: formatCustomDiscord(assignment, members),
                  }),
              },
              {
                label: "Copy Discord text",
                icon: <Copy size={13} />,
                onClick: () => onCopyDiscord(formatCustomDiscord(assignment, members)),
              },
            ]}
          />
          <button className="wsc-btn wsc-btn-sm wsc-btn-primary" onClick={onExport}>
            <Download size={13} /> Export Excel
          </button>
          <button
            type="button"
            className="wsc-btn wsc-btn-sm wsc-btn-icon wsc-btn-danger"
            onClick={onDelete}
            title="Delete plan"
            aria-label="Delete plan"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      {teams.length === 0 ? (
        <div className="wsc-card" style={{ marginBottom: 12 }}>
          <EmptyState title="No teams yet" body='Click "Add team" below to start building this plan.' />
        </div>
      ) : (
        teams.map((team, idx) => (
          <CustomTeamCard
            key={team.id}
            team={team}
            roster={roster}
            powerByMember={powerByMember}
            onChange={(next) => updateTeam(idx, next)}
            onRemove={() => removeTeam(idx)}
          />
        ))
      )}
      <button className="wsc-btn" onClick={addTeam}>
        <Plus size={13} /> Add team
      </button>
    </div>
  );
}

export function AssignmentsTab({
  canyonAssignments,
  foundryAssignments,
  customAssignments,
  members,
  growth,
  events,
  participation,
  allianceName = "NFG",
  onAddSignUp,
  onCopyDiscord,
  onSendDiscord,
  openRequest,
  onOpenRequestHandled,
  onCreateCanyon,
  onChangeCanyonSeats,
  onExportCanyon,
  onExportCanyonPng,
  onDeleteCanyon,
  onCreateFoundry,
  onChangeFoundrySeats,
  onExportFoundry,
  onExportFoundryPng,
  onDeleteFoundry,
  onCreateCustom,
  onChangeCustomTeams,
  onExportCustom,
  onDeleteCustom,
  onBulkDeletePlans,
}) {
  const [showNew, setShowNew] = useState(false);
  const [typeFilter, setTypeFilter] = useState("all");
  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState(new Set());
  const [openCanyonId, setOpenCanyonId] = useState(null);
  const [openFoundryId, setOpenFoundryId] = useState(null);
  const [openCustomId, setOpenCustomId] = useState(null);

  useEffect(() => {
    if (!openRequest) return;
    setOpenCanyonId(openRequest.type === "canyon" ? openRequest.id : null);
    setOpenFoundryId(openRequest.type === "foundry" ? openRequest.id : null);
    setOpenCustomId(null);
    onOpenRequestHandled();
  }, [openRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  const poolFor = (type, plan) => {
    const ev = events.find((e) => e.linkedType === type && e.linkedId === plan.id);
    if (!ev) return null;
    const ids = new Set();
    const roles = {};
    participation.forEach((p) => {
      if (p.eventId === ev.id && p.signedUp) {
        ids.add(p.memberId);
        roles[p.memberId] = p.role;
      }
    });
    return { event: ev, ids, roles, onAddSignUp: (memberId) => onAddSignUp(ev.id, memberId) };
  };

  const planIds = new Set([...canyonAssignments, ...foundryAssignments].map((a) => a.id));
  const availableEvents = events.filter((e) => planTypeOf(e.type) && !(e.linkedId && planIds.has(e.linkedId)));

  const openCanyon = canyonAssignments.find((a) => a.id === openCanyonId);
  const openFoundry = foundryAssignments.find((a) => a.id === openFoundryId);
  const openCustom = customAssignments.find((a) => a.id === openCustomId);

  const confirmDeleteOne = (type, plan) => {
    if (!window.confirm(`Delete "${plan.name}"? Any linked event stays intact (only unlinked). This can't be undone.`)) return;
    if (type === "canyon") {
      onDeleteCanyon(plan.id);
      if (openCanyonId === plan.id) setOpenCanyonId(null);
    } else if (type === "foundry") {
      onDeleteFoundry(plan.id);
      if (openFoundryId === plan.id) setOpenFoundryId(null);
    } else {
      onDeleteCustom(plan.id);
      if (openCustomId === plan.id) setOpenCustomId(null);
    }
  };

  if (openCanyon) {
    return (
      <CanyonEditor
        assignment={openCanyon}
        members={members}
        growth={growth}
        pool={poolFor("canyon", openCanyon)}
        allianceName={allianceName}
        onChangeSeats={(seats) => onChangeCanyonSeats(openCanyon.id, seats)}
        onExport={() => onExportCanyon(openCanyon)}
        onExportPng={() => onExportCanyonPng(openCanyon)}
        onCopyDiscord={onCopyDiscord}
        onSendDiscord={onSendDiscord}
        onDelete={() => confirmDeleteOne("canyon", openCanyon)}
        onBack={() => setOpenCanyonId(null)}
      />
    );
  }
  if (openFoundry) {
    return (
      <FoundryEditor
        assignment={openFoundry}
        members={members}
        growth={growth}
        pool={poolFor("foundry", openFoundry)}
        allianceName={allianceName}
        onChangeSeats={(seats) => onChangeFoundrySeats(openFoundry.id, seats)}
        onExport={() => onExportFoundry(openFoundry)}
        onExportPng={(themeKey) => onExportFoundryPng(openFoundry, themeKey)}
        onCopyDiscord={onCopyDiscord}
        onSendDiscord={onSendDiscord}
        onDelete={() => confirmDeleteOne("foundry", openFoundry)}
        onBack={() => setOpenFoundryId(null)}
      />
    );
  }
  if (openCustom) {
    return (
      <CustomEditor
        assignment={openCustom}
        members={members}
        growth={growth}
        onChangeTeams={(teams) => onChangeCustomTeams(openCustom.id, teams)}
        onExport={() => onExportCustom(openCustom)}
        onCopyDiscord={onCopyDiscord}
        onSendDiscord={onSendDiscord}
        onDelete={() => confirmDeleteOne("custom", openCustom)}
        onBack={() => setOpenCustomId(null)}
      />
    );
  }

  const combined = [
    ...canyonAssignments.map((a) => ({ ...a, _type: "canyon" })),
    ...foundryAssignments.map((a) => ({ ...a, _type: "foundry" })),
    ...customAssignments.map((a) => ({ ...a, _type: "custom" })),
  ]
    .filter((a) => typeFilter === "all" || a._type === typeFilter)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  const typeLabel = { canyon: "Canyon Clash", foundry: "Foundry Battle", custom: "Custom" };
  const typeColor = { canyon: "#6FCBEA", foundry: "#F0AD4E", custom: "#B14EFF" };

  const toggleSelectKey = (key) =>
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedKeys(new Set());
  };

  const handleBulkDelete = async () => {
    const items = combined
      .filter((a) => selectedKeys.has(`${a._type}:${a.id}`))
      .map((a) => ({ type: a._type, id: a.id }));
    if (items.length === 0) return;
    if (
      !window.confirm(
        `Delete ${items.length} selected battle plan${items.length !== 1 ? "s" : ""}? All linked events & attendance history stay intact. This can't be undone.`
      )
    ) {
      return;
    }
    await onBulkDeletePlans(items);
    exitSelectMode();
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
        <div className="wsc-tabs">
          {[
            ["all", `All (${canyonAssignments.length + foundryAssignments.length + customAssignments.length})`],
            ["foundry", `Foundry (${foundryAssignments.length})`],
            ["canyon", `Canyon (${canyonAssignments.length})`],
            ["custom", `Custom (${customAssignments.length})`],
          ].map(([k, lbl]) => (
            <button key={k} className={`wsc-tab ${typeFilter === k ? "active" : ""}`} onClick={() => setTypeFilter(k)}>
              {lbl}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {combined.length > 0 &&
            (!selectMode ? (
              <button className="wsc-btn wsc-btn-sm" onClick={() => setSelectMode(true)}>
                <CheckSquare size={13} /> Manage / Delete
              </button>
            ) : (
              <button className="wsc-btn wsc-btn-sm" onClick={exitSelectMode}>
                <X size={13} /> Cancel
              </button>
            ))}
          <button className="wsc-btn wsc-btn-primary" onClick={() => setShowNew(true)}>
            <Plus size={13} /> Create battle plan
          </button>
        </div>
      </div>

      {selectMode && (
        <div className="wsc-bulk-bar">
          <span>{selectedKeys.size} selected</span>
          <button
            className="wsc-btn wsc-btn-sm"
            onClick={() => setSelectedKeys(new Set(combined.map((a) => `${a._type}:${a.id}`)))}
          >
            Select all shown
          </button>
          {selectedKeys.size > 0 && (
            <>
              <button className="wsc-btn wsc-btn-sm wsc-btn-danger" onClick={handleBulkDelete}>
                <Trash2 size={12} /> Delete selected ({selectedKeys.size})
              </button>
              <button className="wsc-btn wsc-btn-sm" onClick={() => setSelectedKeys(new Set())}>
                Clear
              </button>
            </>
          )}
        </div>
      )}

      {combined.length === 0 ? (
        <div className="wsc-card">
          <EmptyState
            title="No battle plans yet"
            body='Click "Create battle plan" to assign members to teams for Canyon Clash, Foundry Battle, or a custom event.'
          />
        </div>
      ) : (
        <div className="wsc-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))" }}>
          {combined.map((a) => {
            const key = `${a._type}:${a.id}`;
            const isSelected = selectedKeys.has(key);
            let summary;
            let pct = null;
            if (a._type === "canyon") {
              const filled = countPrimarySeats(a.seats, CANYON_TEAMS);
              const subs = countPairedSubs(a.seats);
              const total = CANYON_TEAMS.reduce((s, t) => s + t.seats, 0);
              pct = Math.min(100, Math.round((filled / total) * 100));
              summary = `${filled} / ${total} seats${subs ? ` · ${subs} subs` : ""}`;
            } else if (a._type === "foundry") {
              const filled = countPrimarySeats(a.seats, FOUNDRY_BUILDINGS);
              const subs = countPairedSubs(a.seats);
              const total = FOUNDRY_BUILDINGS.reduce((s, b) => s + b.seats, 0);
              pct = Math.min(100, Math.round((filled / total) * 100));
              summary = `${filled} / ${total} slots · ${a.legion || "LG1"}${subs ? ` · ${subs} subs` : ""}`;
            } else {
              const teamCount = (a.teams || []).length;
              summary = `${teamCount} team${teamCount !== 1 ? "s" : ""}`;
            }
            if (a._type !== "custom") {
              const linkedEv = events.find((e) => e.linkedType === a._type && e.linkedId === a.id);
              if (linkedEv) {
                summary += ` · ${participation.filter((p) => p.eventId === linkedEv.id && p.signedUp).length} signed up`;
              }
            }
            const onClick = () => {
              if (selectMode) {
                toggleSelectKey(key);
                return;
              }
              if (a._type === "canyon") setOpenCanyonId(a.id);
              else if (a._type === "foundry") setOpenFoundryId(a.id);
              else setOpenCustomId(a.id);
            };
            return (
              <div
                key={key}
                className="wsc-card wsc-card-interactive"
                style={isSelected ? { borderColor: "var(--frost)", boxShadow: "0 0 0 2px var(--frost-glow)" } : undefined}
                onClick={onClick}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 6 }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 8, minWidth: 0 }}>
                    {selectMode && (
                      <input
                        type="checkbox"
                        className="wsc-checkbox"
                        style={{ marginTop: 2, flexShrink: 0 }}
                        checked={isSelected}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleSelectKey(key)}
                      />
                    )}
                    <div style={{ fontWeight: 700, fontSize: 14.5, lineHeight: 1.3 }}>{a.name}</div>
                  </div>
                  <span
                    className="wsc-role-badge"
                    style={{
                      color: typeColor[a._type],
                      borderColor: `${typeColor[a._type]}88`,
                      background: `${typeColor[a._type]}14`,
                      fontSize: 9.5,
                      flexShrink: 0,
                    }}
                  >
                    {typeLabel[a._type]}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--steel-dim)", marginBottom: 10 }}>
                  {a.date ? fmtDate(a.date) : "No date set"}
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--frost)", fontWeight: 600 }}>
                    {summary}
                  </div>
                  {!selectMode && (
                    <button
                      type="button"
                      className="wsc-btn wsc-btn-icon wsc-btn-danger"
                      style={{ padding: 5 }}
                      title={`Delete "${a.name}"`}
                      aria-label={`Delete ${a.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        confirmDeleteOne(a._type, a);
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
                {pct !== null && (
                  <div className="wsc-progress" title={`${pct}% slots filled`}>
                    <div className="wsc-progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showNew && (
        <AssignmentModal
          events={availableEvents}
          canyonAssignments={canyonAssignments}
          foundryAssignments={foundryAssignments}
          onClose={() => setShowNew(false)}
          onSave={(type, a, evId) => {
            if (type === "canyon") onCreateCanyon(a, evId);
            else if (type === "foundry") onCreateFoundry(a, evId);
            else onCreateCustom(a);
            setShowNew(false);
          }}
        />
      )}
    </div>
  );
}
