import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { fmtPower, matchesSearch } from "../../lib/formatters.js";
import { LabyrinthTag, MemberTrend, RankBubble } from "./UI.jsx";

export function QuickSearchModal({ members, growth, onSelectMember, onClose, isGuest = false }) {
  const [query, setQuery] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const powerById = useMemo(() => {
    const map = {};
    growth.forEach((g) => {
      map[g.memberId] = g.power;
    });
    return map;
  }, [growth]);

  const results = useMemo(() => {
    const active = members.filter((m) => m.status !== "left");
    const list = query ? active.filter((m) => matchesSearch(m, query)) : active;
    return list.slice(0, 18);
  }, [members, query]);

  const handleKeyDown = (e) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setIdx((i) => Math.min(i + 1, Math.max(0, results.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && results[idx]) {
      e.preventDefault();
      onSelectMember(results[idx]);
      onClose();
    }
  };

  return (
    <div
      className="wsc-modal-wrap"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="wsc-modal" style={{ maxWidth: 520, padding: 16 }}>
        <div className="wsc-search" style={{ marginBottom: 10 }}>
          <Search size={15} color="var(--frost)" />
          <input
            ref={inputRef}
            placeholder={isGuest ? "Jump to any member by name or tag…" : "Jump to any member by name, Game ID, or tag…"}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIdx(0);
            }}
            onKeyDown={handleKeyDown}
          />
          <button className="wsc-btn wsc-btn-icon" style={{ padding: 5 }} onClick={onClose} aria-label="Close">
            <X size={13} />
          </button>
        </div>
        <div className="wsc-scroll" style={{ maxHeight: 340, overflowY: "auto" }}>
          {results.length === 0 ? (
            <div style={{ padding: 16, textAlign: "center", fontSize: 13, color: "var(--steel-dim)" }}>
              No matching members
            </div>
          ) : (
            results.map((m, i) => (
              <div
                key={m.id}
                className={`wsc-dropdown-item ${i === idx ? "active" : ""}`}
                onMouseEnter={() => setIdx(i)}
                onClick={() => {
                  onSelectMember(m);
                  onClose();
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <RankBubble rank={m.rank} />
                  <span style={{ fontWeight: 600 }}>{m.name}</span>
                </span>
                <span style={{ display: "inline-flex", alignItems: "center" }}>
                  <LabyrinthTag id={m.id} />
                  {!isGuest && <MemberTrend id={m.id} />}
                  {powerById[m.id] ? (
                    <span style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontSize: 12 }}>
                      {fmtPower(powerById[m.id])}
                    </span>
                  ) : null}
                </span>
              </div>
            ))
          )}
        </div>
        <div style={{ fontSize: 11, color: "var(--steel-dim)", marginTop: 10, display: "flex", justifyContent: "space-between" }}>
          <span>↑↓ Navigate · Enter to open profile</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
