import { useEffect, useMemo, useRef, useState } from "react";
import { CheckSquare, Download, Plus, Save, Trash2, X } from "lucide-react";
import { CANYON_TEAMS, FOUNDRY_BUILDINGS } from "../../lib/constants.js";
import { detectLegion, fmtDate, matchesSearch, planTypeOf, todayStr, uid } from "../../lib/formatters.js";
import { PoolPanel, SeatPicker } from "../common/SeatPicker.jsx";
import { EmptyState, Modal } from "../common/UI.jsx";

function AssignmentModal({ onClose, onSave, events }) {
  const [type, setType] = useState("canyon");
  const [name, setName] = useState("");
  const [date, setDate] = useState(todayStr());
  const [legion, setLegion] = useState("LG1");
  const [eventId, setEventId] = useState("");
  const canSave = name.trim().length > 0;
  const typeName = type === "canyon" ? "Canyon Clash" : type === "foundry" ? "Foundry Battle" : "";
  const today = todayStr();
  const ofType = typeName ? events.filter((e) => e.type === typeName) : [];
  const fromEvents = [
    ...ofType.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date)),
    ...ofType.filter((e) => e.date < today).sort((a, b) => b.date.localeCompare(a.date)),
  ].slice(0, 15);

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
    canyon: 'e.g. "Canyon Clash — Aug 28"',
    foundry: 'e.g. "Foundry Battle — Aug 30"',
    custom: 'e.g. "Alliance Championship — Sep 2"',
  };

  const build = () => {
    const base = { id: uid(), name, date };
    if (type === "foundry") return { ...base, legion, seats: {} };
    if (type === "custom") return { ...base, teams: [] };
    return { ...base, seats: {} };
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
          }}
        >
          <option value="canyon">Canyon Clash</option>
          <option value="foundry">Foundry Battle</option>
          <option value="custom">Custom event</option>
        </select>
      </div>
      {fromEvents.length > 0 && (
        <div className="wsc-field">
          <label className="wsc-label">Start from an existing event (optional)</label>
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
            The plan links to that event and seats people from its sign-ups.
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
            <option value="LG1">Legion 1</option>
            <option value="LG2">Legion 2</option>
          </select>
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

function CanyonEditor({ assignment, members, growth, pool, onChangeSeats, onExport, onDelete, onBack }) {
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
  const usedIds = new Set(Object.values(seats).flat().filter(Boolean));
  const setSeat = (teamKey, idx, memberId) => {
    const arr = [...(seats[teamKey] || [])];
    arr[idx] = memberId || null;
    onChangeSeats({ ...seats, [teamKey]: arr });
  };
  const filledCount = [...usedIds].length;
  const totalSeats = CANYON_TEAMS.reduce((s, t) => s + t.seats, 0);
  const poolFull = pool ? { ...pool, showAll, seatedIds: usedIds } : null;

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
          <span style={{ fontSize: 12.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
            {filledCount} / {totalSeats} seats filled
          </span>
          <button className="wsc-btn wsc-btn-sm wsc-btn-danger" onClick={onDelete}>
            <Trash2 size={12} /> Delete
          </button>
          <button className="wsc-btn wsc-btn-primary" onClick={onExport}>
            <Download size={13} /> Export to Excel
          </button>
        </div>
      </div>
      {poolFull && <PoolPanel pool={poolFull} roster={roster} onToggleAll={() => setShowAll((v) => !v)} />}
      {CANYON_TEAMS.map((team) => (
        <div key={team.key} className="wsc-card" style={{ marginBottom: 12 }}>
          <div className="wsc-stat-label" style={{ marginBottom: 10 }}>
            {team.label} <span style={{ color: "var(--steel-dim)", fontWeight: 500 }}>({team.seats} seats)</span>
          </div>
          {Array.from({ length: team.seats }).map((_, i) => {
            const currentId = seats[team.key]?.[i] || "";
            return (
              <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 7 }}>
                <span style={{ width: 22, textAlign: "right", color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 12 }}>
                  {i + 1}
                </span>
                <SeatPicker
                  value={currentId}
                  roster={roster}
                  usedIds={usedIds}
                  powerByMember={powerByMember}
                  pool={poolFull}
                  onSelect={(id) => setSeat(team.key, i, id)}
                />
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function FoundryEditor({ assignment, members, growth, pool, onChangeSeats, onExport, onDelete, onBack }) {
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
  const totalSeats = FOUNDRY_BUILDINGS.reduce((s, b) => s + b.seats, 0);
  const filled = Object.values(seats).flat().filter(Boolean).length;
  const poolFull = pool
    ? { ...pool, showAll, seatedIds: new Set(Object.values(seats).flat().filter(Boolean)) }
    : null;

  const setSeat = (buildingKey, idx, memberId) => {
    const arr = [...(seats[buildingKey] || [])];
    arr[idx] = memberId || null;
    onChangeSeats({ ...seats, [buildingKey]: arr });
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
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span style={{ fontSize: 12.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
            {filled} / {totalSeats} seats filled · {assignment.legion === "LG2" ? "Legion 2" : "Legion 1"}
          </span>
          <button className="wsc-btn wsc-btn-sm wsc-btn-danger" onClick={onDelete}>
            <Trash2 size={12} /> Delete
          </button>
          <button className="wsc-btn wsc-btn-primary" onClick={onExport}>
            <Download size={13} /> Export to Excel
          </button>
        </div>
      </div>
      {poolFull && <PoolPanel pool={poolFull} roster={roster} onToggleAll={() => setShowAll((v) => !v)} />}
      {FOUNDRY_BUILDINGS.map((b) => (
        <div key={b.key} className="wsc-card" style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 9, color: "var(--white)" }}>
            {b.label} <span style={{ color: "var(--steel-dim)", fontWeight: 400 }}>({b.seats} seats)</span>
          </div>
          {Array.from({ length: b.seats }).map((_, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 7 }}>
              <span style={{ width: 22, textAlign: "right", color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 12 }}>
                {i + 1}
              </span>
              <SeatPicker
                value={seats[b.key]?.[i] || ""}
                roster={roster}
                usedIds={new Set()}
                powerByMember={powerByMember}
                pool={poolFull}
                onSelect={(id) => setSeat(b.key, i, id)}
              />
            </div>
          ))}
        </div>
      ))}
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

function CustomEditor({ assignment, members, growth, onChangeTeams, onExport, onDelete, onBack }) {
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
        <div style={{ display: "flex", gap: 8 }}>
          <button className="wsc-btn wsc-btn-sm wsc-btn-danger" onClick={onDelete}>
            <Trash2 size={12} /> Delete
          </button>
          <button className="wsc-btn wsc-btn-primary" onClick={onExport}>
            <Download size={13} /> Export to Excel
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
  onAddSignUp,
  openRequest,
  onOpenRequestHandled,
  onCreateCanyon,
  onChangeCanyonSeats,
  onExportCanyon,
  onDeleteCanyon,
  onCreateFoundry,
  onChangeFoundrySeats,
  onExportFoundry,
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
    if (!window.confirm(`Delete "${plan.name}"? Any linked event will be unlinked, and this can't be undone.`)) return;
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
        onChangeSeats={(seats) => onChangeCanyonSeats(openCanyon.id, seats)}
        onExport={() => onExportCanyon(openCanyon)}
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
        onChangeSeats={(seats) => onChangeFoundrySeats(openFoundry.id, seats)}
        onExport={() => onExportFoundry(openFoundry)}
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
        `Delete ${items.length} selected battle plan${items.length !== 1 ? "s" : ""}? Any linked events will be unlinked, and this can't be undone.`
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
        <div className="wsc-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
          {combined.map((a) => {
            const key = `${a._type}:${a.id}`;
            const isSelected = selectedKeys.has(key);
            let summary;
            if (a._type === "canyon") {
              const filled = Object.values(a.seats || {}).flat().filter(Boolean).length;
              const total = CANYON_TEAMS.reduce((s, t) => s + t.seats, 0);
              summary = `${filled} / ${total} seats filled`;
            } else if (a._type === "foundry") {
              const filled = Object.values(a.seats || {}).flat().filter(Boolean).length;
              const total = FOUNDRY_BUILDINGS.reduce((s, b) => s + b.seats, 0);
              summary = `${filled} / ${total} seats · ${a.legion || "LG1"}`;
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
                <div style={{ fontSize: 12, color: "var(--steel-dim)", marginBottom: 12 }}>
                  {a.date ? fmtDate(a.date) : "No date set"}
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, color: "var(--frost)", fontWeight: 600 }}>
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
              </div>
            );
          })}
        </div>
      )}

      {showNew && (
        <AssignmentModal
          events={availableEvents}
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
