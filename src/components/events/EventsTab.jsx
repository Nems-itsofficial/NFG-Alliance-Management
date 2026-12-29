import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Check, CheckCheck, Pencil, Plus, Save, Search, Trash2, Users, X } from "lucide-react";
import { DURATION_LABELS, EVENT_TYPES } from "../../lib/constants.js";
import {
  detectLegion,
  displayEventLabel,
  fmtDate,
  fmtNum,
  matchesSearch,
  planTypeOf,
  sessionPlaceholder,
  todayStr,
  uid,
  usesRoles,
} from "../../lib/formatters.js";
import { attendedEventIds, isEventFinal } from "../../lib/reliability.js";
import { allSeatedMemberIds } from "../../lib/seats.js";
import { LabyrinthContext } from "../../context/AppContexts.jsx";
import { EmptyState, LabyrinthTag, MemberTrend, Modal, ModeBadge, RolePill } from "../common/UI.jsx";

export function EventModal({ onClose, onSave, canyonAssignments, foundryAssignments }) {
  const [type, setType] = useState(EVENT_TYPES[0]);
  const [name, setName] = useState("");
  const [session, setSession] = useState("");
  const [date, setDate] = useState(todayStr());
  const [mode, setMode] = useState("score");
  const [linkedId, setLinkedId] = useState("");

  const canSave = type !== "Custom" || name.trim().length > 0;
  const linkOptions =
    type === "Canyon Clash" ? canyonAssignments : type === "Foundry Battle" ? foundryAssignments : [];
  const linkedType = type === "Canyon Clash" ? "canyon" : type === "Foundry Battle" ? "foundry" : "";

  return (
    <Modal title="Add event" onClose={onClose}>
      <div className="wsc-field">
        <label className="wsc-label">Event type</label>
        <select
          className="wsc-select"
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setLinkedId("");
          }}
        >
          {EVENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
      {type === "Custom" && (
        <div className="wsc-field">
          <label className="wsc-label">Event name</label>
          <input
            className="wsc-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Alliance Mobilization or Crazy Joe"
          />
        </div>
      )}
      <div className="wsc-field">
        <label className="wsc-label">Session label (optional)</label>
        <input
          className="wsc-input"
          value={session}
          onChange={(e) => setSession(e.target.value)}
          placeholder={sessionPlaceholder(type)}
        />
      </div>
      <div className="wsc-field">
        <label className="wsc-label">Date</label>
        <input className="wsc-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      {linkOptions.length > 0 && (
        <div className="wsc-field">
          <label className="wsc-label">Link to a plan (optional)</label>
          <select className="wsc-select" value={linkedId} onChange={(e) => setLinkedId(e.target.value)}>
            <option value="">None</option>
            {linkOptions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <div style={{ fontSize: 11.5, color: "var(--steel-dim)", marginTop: 5 }}>
            Lets you one-click import everyone with a seat in that plan as participants once the event is created.
          </div>
        </div>
      )}
      <div className="wsc-field">
        <label className="wsc-label">Track by</label>
        <div className="wsc-tabs" style={{ width: "100%" }}>
          <button
            type="button"
            className={`wsc-tab ${mode === "score" ? "active" : ""}`}
            style={{ flex: 1, justifyContent: "center" }}
            onClick={() => setMode("score")}
          >
            Score Record
          </button>
          <button
            type="button"
            className={`wsc-tab ${mode === "strategy" ? "active" : ""}`}
            style={{ flex: 1, justifyContent: "center" }}
            onClick={() => setMode("strategy")}
          >
            Battle Record
          </button>
        </div>
        <div style={{ fontSize: 12, color: "var(--steel-dim)", marginTop: 6 }}>
          {mode === "score"
            ? "Log a numeric score per member — good for SvS Battle or Frost Dragon Tyrant."
            : "Track who attended and whether they stayed the full time — good for Foundry Battle or Canyon Clash."}
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18 }}>
        <button className="wsc-btn" onClick={onClose}>
          Cancel
        </button>
        <button
          className="wsc-btn wsc-btn-primary"
          disabled={!canSave}
          onClick={() =>
            canSave &&
            onSave({
              id: uid(),
              name: type === "Custom" ? name : type,
              type,
              session,
              date,
              mode,
              linkedType: linkedId ? linkedType : "",
              linkedId,
            })
          }
        >
          <Save size={13} /> Create event
        </button>
      </div>
    </Modal>
  );
}

function AddParticipantPicker({ members, excludeIds, onAdd }) {
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const itemRefs = useRef([]);
  const inputRef = useRef(null);

  const candidates = query
    ? members.filter((m) => m.status !== "left" && !excludeIds.has(m.id) && matchesSearch(m, query)).slice(0, 20)
    : [];

  useEffect(() => {
    itemRefs.current[highlighted]?.scrollIntoView({ block: "nearest" });
  }, [highlighted]);

  const select = (m) => {
    onAdd(m.id);
    setQuery("");
    setHighlighted(0);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape" && query) {
      e.preventDefault();
      e.stopPropagation();
      setQuery("");
      return;
    }
    if (!candidates.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, candidates.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      select(candidates[highlighted] || candidates[0]);
    }
  };

  return (
    <div style={{ position: "relative", marginBottom: 12 }}>
      <div className="wsc-search">
        <Search size={14} color="var(--steel-dim)" />
        <input
          ref={inputRef}
          placeholder="Search a member or tag to add to this event…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlighted(0);
          }}
          onKeyDown={handleKeyDown}
        />
        {query && (
          <button
            type="button"
            className="wsc-search-clear"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
          >
            <X size={13} />
          </button>
        )}
      </div>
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
                onClick={() => select(m)}
              >
                <span>{m.name}</span>
                <MemberTrend id={m.id} />
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function EventDetail({
  event,
  members,
  growth,
  participation,
  canyonAssignments,
  foundryAssignments,
  onClose,
  onDelete,
  onToggleSignUp,
  onToggleAttend,
  onMarkAllJoinersAttended,
  onSetDuration,
  onSetRole,
  onScore,
  onNote,
  onImportFromPlan,
  onCreatePlan,
  onOpenPlan,
  isGuest = false,
}) {
  const lab = useContext(LabyrinthContext);
  const [creating, setCreating] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [sortBy, setSortBy] = useState("added");
  const isBattle = event.mode === "strategy";
  const hasRoles = usesRoles(event.type);

  const powerById = useMemo(() => {
    const map = {};
    (growth || []).forEach((g) => {
      map[g.memberId] = g.power !== "" && g.power != null ? Number(g.power) : -1;
    });
    return map;
  }, [growth]);

  const partMap = {};
  const partIndexMap = {};
  participation
    .filter((p) => p.eventId === event.id)
    .forEach((p, idx) => {
      partMap[p.memberId] = p;
      partIndexMap[p.memberId] = idx;
    });
  const participantIds = new Set(
    Object.entries(partMap)
      .filter(([, p]) => p.signedUp)
      .map(([id]) => id)
  );
  const addedMembers = useMemo(() => {
    const list = members.filter((m) => participantIds.has(m.id));
    const roleRank = (m) => (hasRoles && partMap[m.id]?.role === "sub" ? 1 : 0);
    return list.sort((a, b) => {
      if (sortBy === "added") {
        const ta = partMap[a.id]?.createdAt || "";
        const tb = partMap[b.id]?.createdAt || "";
        if (ta !== tb) return ta.localeCompare(tb);
        const ia = partIndexMap[a.id] ?? Infinity;
        const ib = partIndexMap[b.id] ?? Infinity;
        if (ia !== ib) return ia - ib;
        return a.name.localeCompare(b.name);
      }
      if (sortBy === "role_lab") {
        const rr = roleRank(a) - roleRank(b);
        if (rr !== 0) return rr;
        const la = lab[a.id]?.rank ?? Infinity;
        const lb = lab[b.id]?.rank ?? Infinity;
        if (la !== lb) return la - lb;
        return (powerById[b.id] ?? -1) - (powerById[a.id] ?? -1) || a.name.localeCompare(b.name);
      }
      if (sortBy === "power") {
        const rr = roleRank(a) - roleRank(b);
        if (rr !== 0) return rr;
        return (powerById[b.id] ?? -1) - (powerById[a.id] ?? -1) || a.name.localeCompare(b.name);
      }
      if (sortBy === "attendance") {
        const aa = partMap[a.id]?.attended ? 1 : 0;
        const ab = partMap[b.id]?.attended ? 1 : 0;
        if (aa !== ab) return aa - ab; // un-attended / no-shows first for fast post-battle review
        return roleRank(a) - roleRank(b) || a.name.localeCompare(b.name);
      }
      return roleRank(a) - roleRank(b) || a.name.localeCompare(b.name);
    });
  }, [members, participation, event.id, sortBy, hasRoles, lab, powerById]);

  const attendedCount = addedMembers.filter((m) => partMap[m.id]?.attended).length;
  const subCount = hasRoles ? addedMembers.filter((m) => partMap[m.id]?.role === "sub").length : 0;
  const joinerCount = addedMembers.length - subCount;
  const unattendedJoinerIds = addedMembers
    .filter((m) => !(hasRoles && partMap[m.id]?.role === "sub") && !partMap[m.id]?.attended)
    .map((m) => m.id);

  const handleMarkAllJoiners = async () => {
    if (markingAll || unattendedJoinerIds.length === 0) return;
    setMarkingAll(true);
    try {
      await onMarkAllJoinersAttended(event.id, unattendedJoinerIds);
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDelete = () => {
    if (
      window.confirm(
        `Delete "${displayEventLabel(event.name)}${event.session ? ` · ${event.session}` : ""}" and all its participation data? This can't be undone.`
      )
    ) {
      onDelete(event.id);
    }
  };

  const linkedPlan =
    event.linkedType === "canyon"
      ? canyonAssignments.find((a) => a.id === event.linkedId)
      : event.linkedType === "foundry"
        ? foundryAssignments.find((a) => a.id === event.linkedId)
        : null;
  const isPlanType = !!planTypeOf(event.type);
  const detectedLegion = detectLegion(event.session);
  const planSeatIds = linkedPlan
    ? [...allSeatedMemberIds(linkedPlan.seats)].filter((id) => members.some((m) => m.id === id))
    : [];
  const missingFromEvent = planSeatIds.filter((id) => !participantIds.has(id)).length;

  const createPlan = async (legion) => {
    if (creating) return;
    setCreating(true);
    try {
      await onCreatePlan(event, legion);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal title={`${displayEventLabel(event.name)}${event.session ? ` · ${event.session}` : ""} — ${fmtDate(event.date)}`} onClose={onClose} wide>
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
        <div style={{ fontSize: 13, color: "var(--steel-dim)" }}>
          {addedMembers.length} added · {attendedCount} attended
          <ModeBadge mode={event.mode} />
          {hasRoles && (
            <span style={{ marginLeft: 10, fontFamily: "var(--font-mono)", fontSize: 12 }}>
              <span
                style={{ color: joinerCount > 30 ? "var(--amber)" : "var(--steel)" }}
                title={joinerCount > 30 ? "Over the 30-joiner limit" : undefined}
              >
                Joiners {joinerCount}/30
              </span>
              <span style={{ color: "var(--steel-dim)" }}> · </span>
              <span
                style={{ color: subCount > 10 ? "var(--amber)" : "var(--steel)" }}
                title={subCount > 10 ? "Over the 10-sub limit" : undefined}
              >
                Subs {subCount}/10
              </span>
            </span>
          )}
        </div>
        {!isGuest && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {isPlanType &&
            !linkedPlan &&
            (event.type === "Canyon Clash" ? (
              <button className="wsc-btn wsc-btn-sm" disabled={creating} onClick={() => createPlan(null)}>
                <Plus size={12} /> Create plan from sign-ups
              </button>
            ) : detectedLegion ? (
              <button className="wsc-btn wsc-btn-sm" disabled={creating} onClick={() => createPlan(detectedLegion)}>
                <Plus size={12} /> Create plan ({detectedLegion === "LG2" ? "Legion 2" : "Legion 1"})
              </button>
            ) : (
              <>
                <button className="wsc-btn wsc-btn-sm" disabled={creating} onClick={() => createPlan("LG1")}>
                  <Plus size={12} /> Create plan · LG1
                </button>
                <button className="wsc-btn wsc-btn-sm" disabled={creating} onClick={() => createPlan("LG2")}>
                  <Plus size={12} /> Create plan · LG2
                </button>
              </>
            ))}
          {linkedPlan && (
            <button
              className="wsc-btn wsc-btn-sm"
              onClick={() => onOpenPlan(event.linkedType, linkedPlan.id)}
              title={`Open "${linkedPlan.name}"`}
            >
              <Pencil size={12} /> Open plan
            </button>
          )}
          {linkedPlan && (
            <button
              className="wsc-btn wsc-btn-sm"
              disabled={missingFromEvent === 0}
              onClick={() => onImportFromPlan(event, linkedPlan)}
              title="Signs up anyone who has a seat in the linked plan but isn't in this event yet"
            >
              <Users size={12} /> Sync seated ({missingFromEvent})
            </button>
          )}
          {unattendedJoinerIds.length > 0 && (
            <button
              className="wsc-btn wsc-btn-sm"
              disabled={markingAll}
              onClick={handleMarkAllJoiners}
              title="Ticks all signed-up Joiners as attended so you only need to untick no-shows"
            >
              <CheckCheck size={13} color="var(--success)" />{" "}
              {markingAll ? "Marking…" : `Mark ${hasRoles ? "Joiners" : "all"} attended (${unattendedJoinerIds.length})`}
            </button>
          )}
          <button className="wsc-btn wsc-btn-sm wsc-btn-danger" onClick={handleDelete}>
            <Trash2 size={12} /> Delete
          </button>
        </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        {!isGuest && (
          <div style={{ flex: 1, minWidth: 220 }}>
            <AddParticipantPicker
              members={members}
              excludeIds={participantIds}
              onAdd={(id) => onToggleSignUp(event.id, id, true)}
            />
          </div>
        )}
        {addedMembers.length > 1 && (
          <div className="wsc-tabs" style={{ marginBottom: 12 }}>
            {[
              ["added", "Order added"],
              ["role_lab", "Role · Lab"],
              ["power", "Power"],
              ["attendance", "Unattended"],
              ["name", "Name"],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`wsc-tab ${sortBy === k ? "active" : ""}`}
                style={{ padding: "5px 10px", fontSize: 11.5 }}
                onClick={() => setSortBy(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="wsc-scroll wsc-modal-flex-scroll" style={{ overflowX: "auto" }}>
        <table className="wsc-table" style={{ minWidth: 620 }}>
          <thead>
            <tr>
              <th style={{ width: 32 }}>#</th>
              <th>Member</th>
              <th>{isBattle ? "Attended" : "Participated"}</th>
              <th>Duration</th>
              {!isBattle && <th>Score</th>}
              {!isGuest && <th>Notes</th>}
              {!isGuest && <th></th>}
            </tr>
          </thead>
          <tbody>
            {addedMembers.length === 0 ? (
              <tr>
                <td colSpan={isGuest ? 5 : 7} style={{ padding: 20 }}>
                  <EmptyState
                    title="No one added yet"
                    body={isGuest ? "No sign-ups recorded for this event." : "Search above to add members who are taking part in this event."}
                  />
                </td>
              </tr>
            ) : (
              addedMembers.map((m, idx) => {
                const p = partMap[m.id];
                const isSub = hasRoles && p?.role === "sub";
                const noShow = !p?.attended;
                const pending = !isEventFinal(event, todayStr(), attendedEventIds(participation));
                const accent = isBattle ? "var(--success)" : "var(--frost)";
                return (
                  <tr key={m.id}>
                    <td style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 12 }}>
                      {idx + 1}
                    </td>
                    <td>
                      <span style={{ fontWeight: 600 }}>{m.name}</span>
                      <span style={{ marginLeft: 6 }}>
                        <LabyrinthTag id={m.id} />
                        {!isGuest && <MemberTrend id={m.id} />}
                      </span>
                      {hasRoles &&
                        (isGuest ? (
                          <span
                            style={{
                              marginLeft: 8,
                              padding: "2px 8px",
                              borderRadius: 99,
                              fontSize: 10,
                              fontWeight: 700,
                              letterSpacing: "0.05em",
                              textTransform: "uppercase",
                              fontFamily: "var(--font-mono)",
                              background: isSub ? "rgba(240,173,78,0.15)" : "rgba(148,179,208,0.08)",
                              color: isSub ? "var(--amber)" : "var(--steel)",
                              border: `1px solid ${isSub ? "rgba(240,173,78,0.5)" : "var(--border)"}`,
                            }}
                          >
                            {isSub ? "Sub" : "Joiner"}
                          </span>
                        ) : (
                          <RolePill
                            role={isSub ? "sub" : "joiner"}
                            onToggle={() => onSetRole(event.id, m.id, isSub ? "joiner" : "sub")}
                          />
                        ))}
                      {isBattle &&
                        noShow &&
                        (pending ? (
                          <span
                            className="wsc-pill"
                            style={{ background: "rgba(143,163,184,0.16)", color: "var(--steel-dim)", marginLeft: 8 }}
                            title="Not counted yet: tick who attended, or wait until the game day (UTC) ends"
                          >
                            Pending
                          </span>
                        ) : (
                          <span
                            className="wsc-pill"
                            style={{ background: "rgba(236,104,91,0.16)", color: "var(--danger)", marginLeft: 8 }}
                          >
                            {isSub ? "Not online" : "No-show"}
                          </span>
                        ))}
                    </td>
                    <td>
                      {isGuest ? (
                        <span style={{ color: p?.attended ? accent : "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 12 }}>
                          {p?.attended ? <Check size={14} color={accent} /> : "—"}
                        </span>
                      ) : (
                        <button
                          className="wsc-btn wsc-btn-icon"
                          style={{
                            background: p?.attended ? `${isBattle ? "#55C98E" : "#6FCBEA"}22` : "transparent",
                            borderColor: p?.attended ? accent : "var(--border)",
                          }}
                          onClick={() => onToggleAttend(event.id, m.id, !p?.attended)}
                          aria-label={isBattle ? "Toggle attended" : "Toggle participated"}
                        >
                          <Check size={13} color={p?.attended ? accent : "var(--steel-dim)"} />
                        </button>
                      )}
                    </td>
                    <td>
                      {p?.attended && !isSub ? (
                        isGuest ? (
                          <span style={{ color: p?.durationStatus && p.durationStatus !== "full" ? "var(--amber)" : "var(--success)", fontSize: 12.5 }}>
                            {DURATION_LABELS[p?.durationStatus || "full"] || "Full"}
                          </span>
                        ) : (
                          <select
                            className="wsc-select"
                            style={{
                              width: 175,
                              color: p?.durationStatus && p.durationStatus !== "full" ? "var(--amber)" : "var(--success)",
                            }}
                            value={p?.durationStatus || "full"}
                            onChange={(e) => onSetDuration(event.id, m.id, e.target.value)}
                          >
                            {Object.entries(DURATION_LABELS).map(([val, label]) => (
                              <option key={val} value={val}>
                                {label}
                              </option>
                            ))}
                          </select>
                        )
                      ) : (
                        <span style={{ color: "var(--steel-dim)" }}>—</span>
                      )}
                    </td>
                    {!isBattle && (
                      <td>
                        {isGuest ? (
                          <span style={{ fontFamily: "var(--font-mono)", color: "var(--steel)" }}>
                            {p?.score !== "" && p?.score != null ? fmtNum(p.score) : "—"}
                          </span>
                        ) : (
                          <input
                            className="wsc-input"
                            style={{ width: 96 }}
                            type="number"
                            placeholder="—"
                            defaultValue={p?.score ?? ""}
                            onBlur={(e) => onScore(event.id, m.id, e.target.value)}
                          />
                        )}
                      </td>
                    )}
                    {!isGuest && (
                      <td>
                        <input
                          className="wsc-input"
                          style={{ width: 160 }}
                          placeholder="e.g. left after 20 min"
                          defaultValue={p?.note ?? ""}
                          onBlur={(e) => onNote(event.id, m.id, e.target.value)}
                        />
                      </td>
                    )}
                    {!isGuest && (
                      <td>
                        <button
                          className="wsc-btn wsc-btn-icon"
                          onClick={() => onToggleSignUp(event.id, m.id, false)}
                          aria-label="Remove from event"
                          title="Remove from event"
                        >
                          <X size={12} color="var(--steel-dim)" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

export function EventsTab({ events, participation, onOpenEvent }) {
  const [filter, setFilter] = useState("all");
  const sorted = [...events]
    .filter((e) => filter === "all" || displayEventLabel(e.type) === filter)
    .sort((a, b) => b.date.localeCompare(a.date));
  const finalSet = attendedEventIds(participation);
  const today = todayStr();

  const shortTabLabel = (t) =>
    t === "Frost Dragon Tyrant" ? "Frost Dragon" : t.replace(" Battle", "").replace(" Clash", "");

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
        <div className="wsc-tabs" style={{ overflowX: "auto", maxWidth: "100%" }}>
          <button className={`wsc-tab ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>
            All ({events.length})
          </button>
          {EVENT_TYPES.map((t) => {
            const count = events.filter((e) => displayEventLabel(e.type) === t).length;
            if (count === 0 && filter !== t) return null;
            return (
              <button key={t} className={`wsc-tab ${filter === t ? "active" : ""}`} onClick={() => setFilter(t)}>
                {shortTabLabel(t)} ({count})
              </button>
            );
          })}
        </div>
      </div>

      <div className="wsc-card" style={{ padding: 0, overflow: "hidden" }}>
        {sorted.length === 0 ? (
          <EmptyState title="No events logged" body='Use "Add event" up top to create an occurrence for any event type.' />
        ) : (
          <div className="wsc-scroll" style={{ overflowX: "auto" }}>
            <table className="wsc-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Event</th>
                  <th>Session</th>
                  <th>Signed up</th>
                  <th>Attended</th>
                  <th>Partial</th>
                  <th>No-shows</th>
                  <th>Show-up rate</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((ev) => {
                  const rows = participation.filter((p) => p.eventId === ev.id);
                  const signed = rows.filter((p) => p.signedUp).length;
                  const attended = rows.filter((p) => p.attended).length;
                  const partial = rows.filter(
                    (p) =>
                      p.attended &&
                      p.durationStatus &&
                      p.durationStatus !== "full" &&
                      !(usesRoles(ev.type) && p.role === "sub")
                  ).length;
                  const noShows = rows.filter((p) => p.signedUp && !p.attended).length;
                  const rate = signed > 0 ? Math.round((attended / signed) * 100) : 0;
                  const pending = !isEventFinal(ev, today, finalSet);
                  return (
                    <tr key={ev.id} style={{ cursor: "pointer" }} onClick={() => onOpenEvent(ev)}>
                      <td style={{ color: "var(--steel)" }}>{fmtDate(ev.date)}</td>
                      <td style={{ fontWeight: 600 }}>
                        {displayEventLabel(ev.name)}
                        <ModeBadge mode={ev.mode} />
                      </td>
                      <td style={{ color: "var(--steel-dim)" }}>{ev.session || "—"}</td>
                      <td style={{ fontFamily: "var(--font-mono)" }}>{signed}</td>
                      <td style={{ fontFamily: "var(--font-mono)", color: "var(--success)" }}>{attended}</td>
                      <td style={{ fontFamily: "var(--font-mono)", color: partial > 0 ? "var(--amber)" : "var(--steel-dim)" }}>
                        {partial}
                      </td>
                      <td
                        style={{
                          fontFamily: "var(--font-mono)",
                          color: noShows > 0 && !pending ? "var(--danger)" : "var(--steel-dim)",
                        }}
                      >
                        {pending ? "—" : noShows}
                      </td>
                      <td
                        style={{ fontFamily: "var(--font-mono)", fontWeight: 600, color: pending ? "var(--steel-dim)" : undefined }}
                        title={pending ? "Pending: counts once attendance is ticked or the game day (UTC) ends" : undefined}
                      >
                        {pending ? "Pending" : `${rate}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
