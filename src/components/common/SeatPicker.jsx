import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { fmtDate, fmtNum, fmtPower, matchesSearch } from "../../lib/formatters.js";
import { LabyrinthTag, MemberTrend, SeatTag } from "./UI.jsx";

export function SeatPicker({ value, roster, usedIds, powerByMember, onSelect, pool }) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const itemRefs = useRef([]);
  const current = roster.find((m) => m.id === value) || null;
  const isFreeText = !!value && !current;

  const q = query.toLowerCase();
  let candidates = [];
  if (pool) {
    const avail = roster.filter((m) => (!usedIds.has(m.id) || m.id === value) && matchesSearch(m, q));
    const rank = (m) => (pool.seatedIds.has(m.id) ? 2 : 0) + (pool.roles[m.id] === "sub" ? 1 : 0);
    const inPool = avail
      .filter((m) => pool.ids.has(m.id))
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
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
    return (
      <div style={{ display: "flex", gap: 6, flex: 1 }}>
        <div
          className="wsc-input"
          style={{ flex: 1, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between" }}
          onClick={() => {
            setEditing(true);
            setQuery(isFreeText ? value : "");
          }}
        >
          <span>
            {current ? current.name : value}
            {outsider && <SeatTag tone="amber" title="Not in this event's sign-ups">Not signed up</SeatTag>}
            {isSub && <SeatTag title="Signed up as a sub">Sub</SeatTag>}
          </span>
          {current ? (
            <span style={{ display: "inline-flex", alignItems: "center" }}>
              <LabyrinthTag id={current.id} />
              <MemberTrend id={current.id} />
              {powerByMember[current.id] ? (
                <span
                  style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 12 }}
                  title={fmtNum(powerByMember[current.id])}
                >
                  {fmtPower(powerByMember[current.id])}
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
        <button className="wsc-btn wsc-btn-icon" onClick={() => onSelect("")} aria-label="Clear seat">
          <X size={12} color="var(--steel-dim)" />
        </button>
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
    }
  };

  return (
    <div style={{ position: "relative", flex: 1 }}>
      <input
        className="wsc-input"
        placeholder={pool ? "Pick from sign-ups, or type any name…" : "Search a member, or type any name…"}
        value={query}
        autoFocus={editing}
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
              return (
                <div
                  key={m.id}
                  ref={(el) => (itemRefs.current[i] = el)}
                  className={`wsc-dropdown-item ${i === highlighted ? "active" : ""}`}
                  style={{ opacity: pool && pool.seatedIds.has(m.id) && m.id !== value ? 0.6 : 1 }}
                  onMouseEnter={() => setHighlighted(i)}
                  onMouseDown={() => selectCandidate(m)}
                >
                  <span>
                    {m.name}
                    {pool && inPool && pool.roles[m.id] === "sub" && <SeatTag tone="amber">Sub</SeatTag>}
                    {pool && inPool && pool.seatedIds.has(m.id) && <SeatTag>Seated</SeatTag>}
                    {pool && !inPool && (
                      <SeatTag title="Seating them adds them to the event as a Joiner">Not signed up</SeatTag>
                    )}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center" }}>
                    <LabyrinthTag id={m.id} />
                    <MemberTrend id={m.id} />
                    {powerByMember[m.id] ? (
                      <span
                        style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 12 }}
                        title={fmtNum(powerByMember[m.id])}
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

export function PoolPanel({ pool, roster, onToggleAll }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (pool.showAll) setOpen(true);
  }, [pool.showAll]);
  const pooled = roster.filter((m) => pool.ids.has(m.id));
  const isSub = (m) => pool.roles[m.id] === "sub";
  const unseated = pooled.filter((m) => !pool.seatedIds.has(m.id));
  const unJ = unseated.filter((m) => !isSub(m));
  const unS = unseated.filter(isSub);
  const ev = pool.event;
  const outsiders = pool.showAll ? roster.filter((m) => !pool.ids.has(m.id) && !pool.seatedIds.has(m.id)) : [];
  const nothingToShow = unseated.length === 0 && outsiders.length === 0;

  return (
    <div className="wsc-card" style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div style={{ fontSize: 13 }}>
          <span style={{ color: "var(--steel-dim)" }}>Seating from </span>
          <b>
            {ev.name}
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
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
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
        <div className="wsc-scroll" style={{ marginTop: 12, maxHeight: 260, overflowY: "auto" }}>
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
                  <span style={{ marginLeft: 4, display: "inline-flex", alignItems: "center" }}>
                    <LabyrinthTag id={m.id} />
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
      )}
    </div>
  );
}
