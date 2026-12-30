import { useContext, useEffect, useRef, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { displayEventLabel, fmtDate, fmtNum, fmtPower, matchesSearch, splitRoles } from "../../lib/formatters.js";
import { LabyrinthContext, CombatPowerContext } from "../../context/AppContexts.jsx";
import { LabyrinthTag, MemberTrend, SeatTag } from "./UI.jsx";

export function SeatPicker({
  value,
  roster,
  usedIds,
  powerByMember,
  onSelect,
  pool,
  subValue,
  onSelectSub,
  phasesByMember,
  preferSubs = false,
  placeholder,
}) {
  const lab = useContext(LabyrinthContext);
  const combatMap = useContext(CombatPowerContext);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const [pickingSub, setPickingSub] = useState(false);
  const [sortMode, setSortMode] = useState("labyrinth");
  const itemRefs = useRef([]);

  const hasAnyCombat = Object.values(combatMap || {}).some((v) => v > 0);

  const current = roster.find((m) => m.id === value) || null;
  const isFreeText = !!value && !current;
  const subMember = subValue ? roster.find((m) => m.id === subValue) || null : null;

  const q = query.toLowerCase();
  let candidates = [];
  if (pool) {
    const avail = roster.filter((m) => (!usedIds.has(m.id) || m.id === value) && matchesSearch(m, q));
    const rank = (m) => {
      const seatedPenalty = pool.seatedIds.has(m.id) ? 2 : 0;
      const isSub = pool.roles[m.id] === "sub";
      const rolePenalty = preferSubs ? (isSub ? 0 : 1) : isSub ? 1 : 0;
      return seatedPenalty + rolePenalty;
    };
    const inPool = avail
      .filter((m) => pool.ids.has(m.id))
      .sort((a, b) => {
        const diff = rank(a) - rank(b);
        if (diff !== 0) return diff;
        if (sortMode === "combat" && hasAnyCombat) {
          const ca = combatMap?.[a.id] || 0;
          const cb = combatMap?.[b.id] || 0;
          if (ca !== cb) return cb - ca;
        }
        const la = lab[a.id]?.rank ?? Infinity;
        const lb = lab[b.id]?.rank ?? Infinity;
        if (la !== lb) return la - lb;
        return a.name.localeCompare(b.name);
      });
    const outside = pool.showAll ? avail.filter((m) => !pool.ids.has(m.id)) : [];
    candidates = [...inPool, ...outside].slice(0, q ? 30 : 80);
  } else if (query) {
    candidates = roster.filter((m) => (!usedIds.has(m.id) || m.id === value) && matchesSearch(m, q)).slice(0, 15);
  }
  const showList = pool ? focused : !!query;

  useEffect(() => {
    itemRefs.current[highlighted]?.scrollIntoView({ block: "nearest" });
  }, [highlighted]);

  if (value && !editing) {
    const outsider = current && pool && !pool.ids.has(current.id);
    const isSub = current && pool && pool.ids.has(current.id) && pool.roles[current.id] === "sub";
    const phases = current && phasesByMember ? phasesByMember[current.id] || [] : [];

    return (
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", gap: 6 }}>
          <div
            className="wsc-input"
            style={{
              flex: 1,
              minWidth: 0,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
            }}
            onClick={() => {
              setEditing(true);
              setQuery(isFreeText ? value : "");
            }}
          >
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {current ? current.name : value}
              {outsider && <SeatTag tone="amber" title="Not in this event's sign-ups">Not signed up</SeatTag>}
              {isSub && <SeatTag title="Signed up as a sub">Sub</SeatTag>}
              {phases.length > 1 && (
                <SeatTag title={`Assigned in phases: ${phases.map((p) => `P${p}`).join(", ")}`}>
                  {phases.map((p) => `P${p}`).join("·")}
                </SeatTag>
              )}
            </span>
            {current ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                <LabyrinthTag id={current.id} />
                {combatMap?.[current.id] > 0 && (
                  <span
                    style={{ color: "var(--frost)", fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 600 }}
                    title={`True Combat Power (Hero Gear + Chief Gear + Charms + Research + Pet + Expert): ${fmtNum(combatMap[current.id])}`}
                  >
                    ⚔ {fmtPower(combatMap[current.id])}
                  </span>
                )}
                <MemberTrend id={current.id} />
                {powerByMember[current.id] ? (
                  <span
                    style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 11.5 }}
                    title={`Total Power: ${fmtNum(powerByMember[current.id])}`}
                  >
                    {fmtPower(powerByMember[current.id])}
                  </span>
                ) : null}
              </span>
            ) : null}
          </div>
          {onSelectSub && !subValue && !pickingSub && (
            <button
              type="button"
              className="wsc-btn wsc-btn-sm"
              style={{ padding: "5px 8px", fontSize: 11.5, color: "var(--amber)" }}
              title="Pair a backup Substitute on this seat (exports as Primary / Sub)"
              onClick={() => setPickingSub(true)}
            >
              <UserPlus size={12} /> Sub
            </button>
          )}
          <button
            type="button"
            className="wsc-btn wsc-btn-icon"
            onClick={() => {
              onSelect("");
              if (onSelectSub && subValue) onSelectSub("");
              setPickingSub(false);
            }}
            aria-label="Clear seat"
          >
            <X size={12} color="var(--steel-dim)" />
          </button>
        </div>

        {onSelectSub && (subValue || pickingSub) && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 5, paddingLeft: 14 }}>
            <span style={{ fontSize: 11, fontFamily: "var(--font-mono)", color: "var(--amber)", fontWeight: 700, flexShrink: 0 }}>
              / SUB
            </span>
            {subValue && !pickingSub ? (
              <div style={{ display: "flex", gap: 6, flex: 1, minWidth: 0 }}>
                <div
                  className="wsc-input"
                  style={{
                    flex: 1,
                    padding: "5px 10px",
                    fontSize: 12.5,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    borderColor: "rgba(240, 173, 78, 0.35)",
                  }}
                  onClick={() => setPickingSub(true)}
                >
                  <span>{subMember ? subMember.name : subValue}</span>
                  {subMember && (
                    <span style={{ display: "inline-flex", alignItems: "center" }}>
                      <LabyrinthTag id={subMember.id} />
                      <MemberTrend id={subMember.id} />
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="wsc-btn wsc-btn-icon"
                  style={{ padding: 5 }}
                  aria-label="Remove paired sub"
                  onClick={() => {
                    onSelectSub("");
                    setPickingSub(false);
                  }}
                >
                  <X size={11} color="var(--steel-dim)" />
                </button>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 6, flex: 1 }}>
                <SeatPicker
                  value=""
                  roster={roster}
                  usedIds={new Set([value])}
                  powerByMember={powerByMember}
                  pool={pool}
                  preferSubs
                  placeholder="Pick backup Sub (or type name)…"
                  onSelect={(id) => {
                    onSelectSub(id);
                    setPickingSub(false);
                  }}
                />
                <button
                  type="button"
                  className="wsc-btn wsc-btn-icon"
                  style={{ padding: 5 }}
                  aria-label="Cancel sub picker"
                  onClick={() => setPickingSub(false)}
                >
                  <X size={11} color="var(--steel-dim)" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  const commitFreeText = () => {
    if (query.trim()) {
      onSelect(query.trim());
      setQuery("");
      setEditing(false);
    }
  };
  const selectCandidate = (m) => {
    if (pool && !pool.ids.has(m.id)) pool.onAddSignUp(m.id);
    onSelect(m.id);
    setQuery("");
    setEditing(false);
    setHighlighted(0);
  };
  const handleKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, Math.max(candidates.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (candidates.length > 0) selectCandidate(candidates[highlighted] || candidates[0]);
      else commitFreeText();
    } else if (e.key === "Escape") {
      setQuery("");
      setEditing(false);
    }
  };

  return (
    <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
      <input
        className="wsc-input"
        placeholder={
          placeholder || (pool ? "Pick from sign-ups, or type any name…" : "Search a member, or type any name…")
        }
        value={query}
        autoFocus={editing || preferSubs}
        onChange={(e) => {
          setQuery(e.target.value);
          setHighlighted(0);
        }}
        onKeyDown={handleKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setTimeout(commitFreeText, 150);
        }}
      />
      {showList && (
        <div className="wsc-dropdown wsc-scroll">
          {pool && hasAnyCombat && candidates.length > 0 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
                padding: "5px 10px",
                borderBottom: "1px solid var(--border-soft)",
                fontSize: 11,
                color: "var(--steel-dim)",
                position: "sticky",
                top: 0,
                background: "var(--panel-solid)",
                zIndex: 2,
              }}
            >
              <span>Sort pickers</span>
              <div style={{ display: "inline-flex", gap: 4 }}>
                {[
                  ["labyrinth", "Lab"],
                  ["combat", "Combat"],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSortMode(k);
                      setHighlighted(0);
                    }}
                    style={{
                      padding: "2px 7px",
                      borderRadius: 5,
                      border: `1px solid ${sortMode === k ? "var(--border-strong)" : "var(--border-soft)"}`,
                      background: sortMode === k ? "var(--accent-soft)" : "transparent",
                      color: sortMode === k ? "var(--frost)" : "var(--steel-dim)",
                      fontSize: 10.5,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          )}
          {candidates.length === 0 ? (
            <div style={{ padding: 10, fontSize: 12.5, color: "var(--steel-dim)" }}>
              {pool
                ? query
                  ? `No sign-ups match — press Enter to use "${query}" as typed, or turn on "Show whole roster"`
                  : 'No sign-ups left to seat. Add sign-ups in the event, or turn on "Show whole roster".'
                : `No roster matches — press Enter to use "${query}" as typed`}
            </div>
          ) : (
            candidates.map((m, i) => {
              const inPool = !pool || pool.ids.has(m.id);
              const firstRole = splitRoles(m.customRole)[0];
              const phases = phasesByMember ? phasesByMember[m.id] || [] : [];
              return (
                <div
                  key={m.id}
                  ref={(el) => (itemRefs.current[i] = el)}
                  className={`wsc-dropdown-item ${i === highlighted ? "active" : ""}`}
                  style={{ opacity: pool && pool.seatedIds.has(m.id) && m.id !== value ? 0.65 : 1 }}
                  onMouseEnter={() => setHighlighted(i)}
                  onMouseDown={() => selectCandidate(m)}
                >
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {m.name}
                    {firstRole && <SeatTag>{firstRole}</SeatTag>}
                    {pool && inPool && pool.roles[m.id] === "sub" && <SeatTag tone="amber">Sub</SeatTag>}
                    {phases.length > 0 && (
                      <SeatTag title={`Already seated in ${phases.map((p) => `P${p}`).join(", ")}`}>
                        {phases.map((p) => `P${p}`).join("·")}
                      </SeatTag>
                    )}
                    {!phases.length && pool && inPool && pool.seatedIds.has(m.id) && <SeatTag>Seated</SeatTag>}
                    {pool && !inPool && (
                      <SeatTag title="Seating them adds them to the event as a Joiner">Not signed up</SeatTag>
                    )}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                    <LabyrinthTag id={m.id} />
                    {combatMap?.[m.id] > 0 && (
                      <span
                        style={{ color: "var(--frost)", fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 600 }}
                        title={`True Combat Power: ${fmtNum(combatMap[m.id])}`}
                      >
                        ⚔ {fmtPower(combatMap[m.id])}
                      </span>
                    )}
                    <MemberTrend id={m.id} />
                    {powerByMember[m.id] ? (
                      <span
                        style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 11.5 }}
                        title={`Total Power: ${fmtNum(powerByMember[m.id])}`}
                      >
                        {fmtPower(powerByMember[m.id])}
                      </span>
                    ) : null}
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export function PoolPanel({ pool, roster, powerByMember, onToggleAll }) {
  const lab = useContext(LabyrinthContext);
  const combatMap = useContext(CombatPowerContext);
  const [open, setOpen] = useState(false);
  const [sortBy, setSortBy] = useState("labyrinth");
  useEffect(() => {
    if (pool.showAll) setOpen(true);
  }, [pool.showAll]);

  const sortMembers = (list) =>
    [...list].sort((a, b) => {
      if (sortBy === "combat") {
        const ca = combatMap?.[a.id] ? Number(combatMap[a.id]) : -1;
        const cb = combatMap?.[b.id] ? Number(combatMap[b.id]) : -1;
        if (ca !== cb) return cb - ca;
      } else if (sortBy === "labyrinth") {
        const la = lab[a.id]?.rank ?? Infinity;
        const lb = lab[b.id]?.rank ?? Infinity;
        if (la !== lb) return la - lb;
      } else if (sortBy === "power") {
        const pa = powerByMember?.[a.id] ? Number(powerByMember[a.id]) : -1;
        const pb = powerByMember?.[b.id] ? Number(powerByMember[b.id]) : -1;
        if (pa !== pb) return pb - pa;
      }
      return a.name.localeCompare(b.name);
    });

  const pooled = roster.filter((m) => pool.ids.has(m.id));
  const isSub = (m) => pool.roles[m.id] === "sub";
  const unseated = pooled.filter((m) => !pool.seatedIds.has(m.id));
  const unJ = sortMembers(unseated.filter((m) => !isSub(m)));
  const unS = sortMembers(unseated.filter(isSub));
  const ev = pool.event;
  const outsiders = pool.showAll
    ? sortMembers(roster.filter((m) => !pool.ids.has(m.id) && !pool.seatedIds.has(m.id)))
    : [];
  const nothingToShow = unseated.length === 0 && outsiders.length === 0;

  return (
    <div className="wsc-card" style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div style={{ fontSize: 13 }}>
          <span style={{ color: "var(--steel-dim)" }}>Seating from </span>
          <b>
            {displayEventLabel(ev.name)}
            {ev.session ? ` · ${ev.session}` : ""} — {fmtDate(ev.date)}
          </b>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--steel-dim)", marginTop: 4 }}>
            {pooled.length} signed up · {pooled.length - unseated.length} seated ·{" "}
            <span style={{ color: unJ.length ? "var(--amber)" : "var(--success)" }}>
              Not seated: {unJ.length} joiner{unJ.length !== 1 ? "s" : ""}
            </span>
            {unS.length > 0 && ` · ${unS.length} sub${unS.length !== 1 ? "s" : ""}`}
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <label
            style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}
            title="Seating someone who isn't signed up adds them to the event as a Joiner"
          >
            <input type="checkbox" className="wsc-checkbox" checked={pool.showAll} onChange={onToggleAll} />
            Show whole roster
          </label>
          <button className="wsc-btn wsc-btn-sm" onClick={() => setOpen((o) => !o)} disabled={nothingToShow}>
            {open ? "Hide" : "Show who's left"}
          </button>
        </div>
      </div>

      {open && !nothingToShow && (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
            <span style={{ fontSize: 11.5, color: "var(--steel-dim)" }}>
              Unseated sign-ups ({unJ.length} joiners, {unS.length} subs)
            </span>
            <div className="wsc-tabs">
              {[
                ["labyrinth", "Labyrinth"],
                ["combat", "Combat"],
                ["power", "Power"],
                ["name", "Name"],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`wsc-tab ${sortBy === k ? "active" : ""}`}
                  style={{ padding: "3px 9px", fontSize: 11.5 }}
                  onClick={() => setSortBy(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="wsc-scroll" style={{ maxHeight: 260, overflowY: "auto" }}>
            {unseated.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {[...unJ, ...unS].map((m) => (
                  <span
                    key={m.id}
                    className="wsc-pill"
                    style={{
                      background: "var(--panel-2)",
                      border: "1px solid var(--border-soft)",
                      color: "var(--white)",
                      gap: 4,
                    }}
                  >
                    {m.name}
                    {isSub(m) && <SeatTag tone="amber">Sub</SeatTag>}
                    <span style={{ marginLeft: 4, display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <LabyrinthTag id={m.id} />
                      {combatMap?.[m.id] > 0 && (
                        <span style={{ fontSize: 10.5, fontFamily: "var(--font-mono)", color: "var(--frost)" }}>
                          ⚔ {fmtPower(combatMap[m.id])}
                        </span>
                      )}
                      <MemberTrend id={m.id} />
                    </span>
                  </span>
                ))}
              </div>
            )}
            {outsiders.length > 0 && (
              <>
                <div
                  style={{ fontSize: 11.5, color: "var(--steel-dim)", margin: "12px 0 6px" }}
                  title="Seating one of these adds them to the event as a Joiner"
                >
                  Not signed up ({outsiders.length}) — seating one adds them to the event as a Joiner
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {outsiders.map((m) => (
                    <span
                      key={m.id}
                      className="wsc-pill"
                      style={{
                        background: "transparent",
                        color: "var(--steel)",
                        border: "1px solid var(--border)",
                        gap: 4,
                      }}
                    >
                      {m.name}
                      <span style={{ marginLeft: 4, display: "inline-flex", alignItems: "center" }}>
                        <LabyrinthTag id={m.id} />
                        <MemberTrend id={m.id} />
                      </span>
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
