import { useContext, useMemo, useState } from "react";
import { Download, Pencil, Plus, RotateCcw, Save, Search, X } from "lucide-react";
import {
  CLASSES,
  CLASS_COLORS,
  EMPTY_CLASS,
  FC_TROOP_LEVELS,
  FURNACE_LEVELS,
  SKILL_SUFFIX,
  TRACKER_BIG_CHANGE,
  TROOP_TIERS,
} from "../../lib/constants.js";
import { fcLabel, fmtDate, fmtNum, fmtPower, fmtShortDate, matchesSearch, todayStr } from "../../lib/formatters.js";
import { matchTrackerRows, parseTrackerText, planTrackerImport } from "../../lib/trackerParser.js";
import { LabyrinthContext } from "../../context/AppContexts.jsx";
import { EmptyState, Modal, RankBubble, SeatTag, TrendMark } from "../common/UI.jsx";

function ClassFields({ label, value, onChange }) {
  const v = value || EMPTY_CLASS;
  const set = (k, val) => onChange({ ...v, [k]: val });
  return (
    <div className="wsc-class-block">
      <div className="wsc-class-title">{label}</div>
      <div style={{ display: "flex", gap: 10 }}>
        <div className="wsc-field" style={{ flex: 1, marginBottom: v.troopTier === "T12" ? 10 : 0 }}>
          <label className="wsc-label">Troop tier</label>
          <select className="wsc-select" value={v.troopTier} onChange={(e) => set("troopTier", e.target.value)}>
            {TROOP_TIERS.map((t) => (
              <option key={t} value={t}>
                {t || "Not set"}
              </option>
            ))}
          </select>
        </div>
        <div className="wsc-field" style={{ flex: 1, marginBottom: 0 }}>
          <label className="wsc-label">FC troop level</label>
          <select className="wsc-select" value={v.fcTroopLevel} onChange={(e) => set("fcTroopLevel", e.target.value)}>
            {FC_TROOP_LEVELS.map((t) => (
              <option key={t} value={t}>
                {t || "Not set"}
              </option>
            ))}
          </select>
        </div>
      </div>
      {v.troopTier === "T12" && (
        <div className="wsc-field" style={{ marginTop: 8, marginBottom: 0 }}>
          <label className="wsc-label">T12 skills unlocked</label>
          <select className="wsc-select" value={v.t12Skills} onChange={(e) => set("t12Skills", Number(e.target.value))}>
            {[0, 1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n} of 3
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

export function LogGrowthModal({ members, profiles, initialMemberId, onClose, onSave }) {
  const [memberId, setMemberId] = useState(initialMemberId || members[0]?.id || "");
  const existing = profiles.find((p) => p.memberId === memberId);
  const [power, setPower] = useState(existing?.power ?? "");
  const [furnaceLevel, setFurnaceLevel] = useState(existing?.furnaceLevel ?? "");
  const [classes, setClasses] = useState(
    existing?.classes ?? {
      infantry: { ...EMPTY_CLASS },
      marksman: { ...EMPTY_CLASS },
      lancer: { ...EMPTY_CLASS },
    }
  );

  const selectMember = (id) => {
    setMemberId(id);
    const p = profiles.find((x) => x.memberId === id);
    setPower(p?.power ?? "");
    setFurnaceLevel(p?.furnaceLevel ?? "");
    setClasses(
      p?.classes ?? {
        infantry: { ...EMPTY_CLASS },
        marksman: { ...EMPTY_CLASS },
        lancer: { ...EMPTY_CLASS },
      }
    );
  };

  return (
    <Modal title="Log player data" onClose={onClose} wide>
      <div className="wsc-field">
        <label className="wsc-label">Member</label>
        <select className="wsc-select" value={memberId} onChange={(e) => selectMember(e.target.value)}>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <div className="wsc-field" style={{ flex: 1 }}>
          <label className="wsc-label">Power (optional)</label>
          <input
            className="wsc-input"
            type="number"
            placeholder="42000000"
            value={power}
            onChange={(e) => setPower(e.target.value)}
          />
        </div>
        <div className="wsc-field" style={{ flex: 1 }}>
          <label className="wsc-label">Furnace level</label>
          <select className="wsc-select" value={furnaceLevel} onChange={(e) => setFurnaceLevel(e.target.value)}>
            {FURNACE_LEVELS.map((f) => (
              <option key={f} value={f}>
                {f || "Not set"}
              </option>
            ))}
          </select>
        </div>
      </div>
      {CLASSES.map((c) => (
        <ClassFields
          key={c.key}
          label={c.label}
          value={classes[c.key]}
          onChange={(v) => setClasses((cs) => ({ ...cs, [c.key]: v }))}
        />
      ))}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 10 }}>
        <button className="wsc-btn" onClick={onClose}>
          Cancel
        </button>
        <button
          className="wsc-btn wsc-btn-primary"
          disabled={!memberId}
          onClick={() =>
            memberId &&
            onSave({
              memberId,
              power: power === "" ? "" : Number(power),
              previousPower: existing?.power ?? "",
              furnaceLevel,
              classes,
              updatedDate: todayStr(),
            })
          }
        >
          <Save size={13} /> Save profile
        </button>
      </div>
    </Modal>
  );
}

function compactFc(val) {
  if (!val || val === "—") return "—";
  if (val === "Below FC") return "<FC";
  return val.replace(/^FC/i, "");
}

function MergedClassCell({ classes, mode }) {
  const order = [
    ["infantry", "Infantry"],
    ["lancer", "Lancer"],
    ["marksman", "Marksman"],
  ];
  const tooltip = order
    .map(([key, label]) => {
      const cls = classes?.[key];
      if (mode === "tier") {
        if (!cls || !cls.troopTier) return `${label}: —`;
        const n = cls.troopTier === "T12" ? cls.t12Skills || 0 : 0;
        return `${label}: ${cls.troopTier}${n > 0 ? ` ${SKILL_SUFFIX[n]}` : ""}`;
      }
      return `${label}: ${fcLabel(cls)}`;
    })
    .join(" · ");
  return (
    <span title={tooltip} style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, whiteSpace: "nowrap" }}>
      {order.map(([key], i) => {
        const cls = classes?.[key];
        let content;
        if (mode === "tier") {
          if (!cls || !cls.troopTier) content = "—";
          else if (cls.troopTier === "T12") {
            const n = cls.t12Skills || 0;
            content = (
              <>
                T12
                {n > 0 && <sup style={{ fontSize: 9, marginLeft: 1, color: "var(--steel-dim)" }}>{SKILL_SUFFIX[n]}</sup>}
              </>
            );
          } else content = cls.troopTier;
        } else {
          content = compactFc(fcLabel(cls));
        }
        return (
          <span key={key}>
            <span style={{ color: CLASS_COLORS[key] }}>{content}</span>
            {i < order.length - 1 && <span style={{ color: "var(--steel-dim)", margin: "0 2px" }}>/</span>}
          </span>
        );
      })}
    </span>
  );
}

export function TrackerImportModal({ members, growth, onApply, onUndo, onExportBackup, onClose }) {
  const roster = useMemo(() => members.filter((m) => m.status !== "left"), [members]);
  const sortedRoster = useMemo(() => [...roster].sort((a, b) => a.name.localeCompare(b.name)), [roster]);
  const memberById = useMemo(() => {
    const o = {};
    members.forEach((m) => {
      o[m.id] = m;
    });
    return o;
  }, [members]);
  const growthById = useMemo(() => {
    const o = {};
    growth.forEach((g) => {
      o[g.memberId] = g;
    });
    return o;
  }, [growth]);

  const [text, setText] = useState("");
  const [rows, setRows] = useState(null);
  const [dupes, setDupes] = useState(0);
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [renameNames, setRenameNames] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const parsed = useMemo(() => parseTrackerText(text), [text]);
  const review = () => {
    const m = matchTrackerRows(parsed.rows, roster);
    setRows(m.rows);
    setDupes(m.duplicates);
  };
  const update = (i, patch) => setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const choose = (i, choice) => update(i, { choice, include: choice !== "" && choice !== "__skip" });
  const plan = useMemo(
    () => (rows ? planTrackerImport(rows, members, growth, todayStr(), { renameNames }) : null),
    [rows, members, growth, renameNames]
  );
  const chosen = useMemo(() => new Set((rows || []).map((r) => r.choice).filter((c) => c && c[0] !== "_")), [rows]);

  const needsAttention = (r) =>
    r.choice === "" ||
    r.status === "check" ||
    (r.choice &&
      r.choice[0] !== "_" &&
      memberById[r.choice] &&
      growthById[r.choice]?.power !== "" &&
      growthById[r.choice]?.power != null &&
      Math.abs(r.power - Number(growthById[r.choice].power)) / Number(growthById[r.choice].power) >
        TRACKER_BIG_CHANGE);

  const apply = async () => {
    setBusy(true);
    const res = await onApply(plan);
    setBusy(false);
    setResult(res);
  };

  const undo = async () => {
    setBusy(true);
    const res = await onUndo(result.snapshot);
    setBusy(false);
    setResult(res.ok ? { ok: true, undone: true } : res);
  };

  if (result) {
    return (
      <Modal title="Import from tracker" onClose={onClose} wide>
        {result.ok ? (
          <div className="wsc-card" style={{ marginBottom: 14 }}>
            {result.undone ? (
              <div style={{ fontWeight: 600 }}>Import undone. Everything is back as it was.</div>
            ) : (
              <>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>Import applied</div>
                <div style={{ fontSize: 13, color: "var(--steel)" }}>
                  {result.summary.updated} player{result.summary.updated !== 1 ? "s" : ""} updated ·{" "}
                  {result.summary.added} new member{result.summary.added !== 1 ? "s" : ""} ·{" "}
                  {result.summary.rankChanges} rank change{result.summary.rankChanges !== 1 ? "s" : ""} ·{" "}
                  {result.summary.renames} renamed
                  {result.summary.aliasAdds > 0
                    ? ` · ${result.summary.aliasAdds} name${result.summary.aliasAdds !== 1 ? "s" : ""} remembered`
                    : ""}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="wsc-card" style={{ marginBottom: 14, borderColor: "var(--danger)" }}>
            <div style={{ fontWeight: 600, color: "var(--danger)", marginBottom: 6 }}>Something went wrong</div>
            <div style={{ fontSize: 13 }}>{result.error}</div>
            <div style={{ fontSize: 12, color: "var(--steel-dim)", marginTop: 6 }}>
              Some changes may already be saved. Refresh the page to see what is stored.
            </div>
          </div>
        )}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          {result.ok && !result.undone && (
            <button className="wsc-btn" onClick={undo} disabled={busy}>
              <RotateCcw size={13} /> Undo this import
            </button>
          )}
          <button className="wsc-btn wsc-btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </Modal>
    );
  }

  if (!rows) {
    return (
      <Modal title="Import from tracker" onClose={onClose} wide>
        <div style={{ fontSize: 13, color: "var(--steel)", marginBottom: 10, lineHeight: 1.5 }}>
          Open the tracker&apos;s Members page, select all, copy, and paste it below. Only name, power, alliance rank and labyrinth score are read. You review everything before anything is saved.
        </div>
        <textarea
          className="wsc-textarea"
          rows={11}
          style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="#01 lord64399716 · 1.38B · 1.56% · F80 · R3 · 💎 2,223 (#7)"
        />
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 12,
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <div style={{ fontSize: 12.5, color: parsed.rows.length ? "var(--success)" : "var(--steel-dim)" }}>
            {text.trim()
              ? `${parsed.rows.length} player${parsed.rows.length !== 1 ? "s" : ""} found${
                  parsed.unreadable ? ` · ${parsed.unreadable} line${parsed.unreadable !== 1 ? "s" : ""} couldn't be read` : ""
                }`
              : "Nothing pasted yet"}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="wsc-btn" onClick={onClose}>
              Cancel
            </button>
            <button className="wsc-btn wsc-btn-primary" disabled={parsed.rows.length === 0} onClick={review}>
              Review &rarr;
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  const exactN = rows.filter((r) => r.status === "exact").length;
  const checkN = rows.filter((r) => r.status === "check").length;
  const unresolvedN = rows.filter((r) => r.choice === "").length;
  const notSeen = roster.filter((m) => !chosen.has(m.id)).length;
  const applyCount = plan.growth.length + plan.newMembers.length;

  return (
    <Modal title="Import from tracker: review" onClose={onClose} wide>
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
        <div style={{ fontSize: 12.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
          {rows.length} rows · {exactN} matched ·{" "}
          <span style={{ color: checkN ? "var(--amber)" : undefined }}>{checkN} to check</span> ·{" "}
          <span style={{ color: unresolvedN ? "var(--danger)" : undefined }}>{unresolvedN} need a match</span> ·{" "}
          {notSeen} roster member{notSeen !== 1 ? "s" : ""} not in list
          {dupes ? ` · ${dupes} duplicate${dupes !== 1 ? "s" : ""} ignored` : ""}
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <label
            style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}
            title="Roster names are changed to the name shown on the tracker. The old name is remembered as an alias."
          >
            <input
              type="checkbox"
              className="wsc-checkbox"
              checked={renameNames}
              onChange={() => setRenameNames((v) => !v)}
            />
            Update names to match tracker
          </label>
          <label style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
            <input
              type="checkbox"
              className="wsc-checkbox"
              checked={onlyAttention}
              onChange={() => setOnlyAttention((v) => !v)}
            />
            Only rows needing attention
          </label>
          {unresolvedN > 0 && (
            <button
              className="wsc-btn wsc-btn-sm"
              onClick={() =>
                setRows((prev) => prev.map((r) => (r.choice === "" ? { ...r, choice: "__new", include: true } : r)))
              }
            >
              <Plus size={12} /> Add all unmatched as new
            </button>
          )}
        </div>
      </div>

      <div className="wsc-scroll wsc-modal-flex-scroll" style={{ overflow: "auto", maxHeight: "55vh" }}>
        <table className="wsc-table" style={{ minWidth: 820 }}>
          <thead>
            <tr>
              <th style={{ width: 32 }}></th>
              <th>Tracker name</th>
              <th>Matched to</th>
              <th>Power</th>
              <th>Rank</th>
              <th>Labyrinth</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              if (onlyAttention && !needsAttention(r)) return null;
              const isMember = r.choice && r.choice[0] !== "_";
              const m = isMember ? memberById[r.choice] : null;
              const g = m ? growthById[m.id] : null;
              const oldPower = g && g.power !== "" && g.power != null ? Number(g.power) : null;
              const pct = oldPower ? (r.power - oldPower) / oldPower : null;
              const big = pct != null && Math.abs(pct) > TRACKER_BIG_CHANGE;
              const rankChanged = m && r.rank && r.rank !== m.rank;
              const oldScore = g && g.labyrinthScore !== "" && g.labyrinthScore != null ? Number(g.labyrinthScore) : null;
              return (
                <tr key={r.pos + r.key} style={{ opacity: r.include ? 1 : 0.65 }}>
                  <td>
                    <input
                      type="checkbox"
                      className="wsc-checkbox"
                      checked={!!r.include}
                      disabled={r.choice === "" || r.choice === "__skip"}
                      onChange={() => update(i, { include: !r.include })}
                    />
                  </td>
                  <td style={{ fontWeight: 600 }}>
                    <span style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)", fontWeight: 400, marginRight: 6 }}>
                      #{r.pos}
                    </span>
                    {r.name}
                  </td>
                  <td>
                    <select
                      className="wsc-select"
                      style={{ minWidth: 185 }}
                      value={r.choice}
                      onChange={(e) => choose(i, e.target.value)}
                    >
                      <option value="">— pick a member —</option>
                      <option value="__new">+ Add as new member</option>
                      <option value="__skip">Skip this row</option>
                      {sortedRoster.map((mm) => (
                        <option key={mm.id} value={mm.id} disabled={chosen.has(mm.id) && r.choice !== mm.id}>
                          {mm.name}
                        </option>
                      ))}
                    </select>
                    {r.status === "check" && r.choice === r.auto && (
                      <SeatTag tone="amber" title="Close but not exact: tick the row only if this is the right person">
                        Check
                      </SeatTag>
                    )}
                    {r.choice === "" && <SeatTag tone="amber">Needs match</SeatTag>}
                    {renameNames && m && r.name !== m.name && (
                      <div style={{ fontSize: 11.5, marginTop: 4, color: r.keepName ? "var(--steel-dim)" : "var(--amber)" }}>
                        {r.keepName ? <s>rename to {r.name}</s> : <>rename &rarr; <b>{r.name}</b></>}
                        <button
                          type="button"
                          className="wsc-btn wsc-btn-sm"
                          style={{ marginLeft: 8, padding: "1px 7px", fontSize: 10.5 }}
                          onClick={() => update(i, { keepName: !r.keepName })}
                        >
                          {r.keepName ? "rename" : "keep name"}
                        </button>
                      </div>
                    )}
                    {r.choice === "__new" && <SeatTag>New member</SeatTag>}
                  </td>
                  <td style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
                    {oldPower != null && <span style={{ color: "var(--steel-dim)" }}>{fmtPower(oldPower)} &rarr; </span>}
                    <b>{fmtPower(r.power)}</b>
                    {pct != null && (
                      <span
                        style={{ color: big ? "var(--amber)" : "var(--steel-dim)", marginLeft: 6 }}
                        title={big ? "Large change: check this is the right person" : undefined}
                      >
                        {pct >= 0 ? "+" : ""}
                        {(pct * 100).toFixed(1)}%
                      </span>
                    )}
                  </td>
                  <td style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
                    {rankChanged ? (
                      <>
                        <span style={{ color: "var(--steel-dim)" }}>{m.rank} &rarr; </span>
                        <b style={{ color: "var(--amber)" }}>{r.rank}</b>
                      </>
                    ) : (
                      r.rank || m?.rank || "—"
                    )}
                  </td>
                  <td style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
                    {oldScore != null && oldScore !== r.score && (
                      <span style={{ color: "var(--steel-dim)" }}>{fmtNum(oldScore)} &rarr; </span>
                    )}
                    {r.score != null ? fmtNum(r.score) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
          marginTop: 12,
        }}
      >
        <div style={{ fontSize: 12.5, color: "var(--steel-dim)" }}>
          Will update {plan.growth.length} · add {plan.newMembers.length} new · change {plan.rankChanges} rank
          {plan.rankChanges !== 1 ? "s" : ""} · rename {plan.renames}
          {plan.conflicts ? ` · ${plan.conflicts} skipped (same member picked twice)` : ""}.
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="wsc-btn wsc-btn-sm" onClick={onExportBackup}>
            <Download size={12} /> Download backup first
          </button>
          <button className="wsc-btn" onClick={() => setRows(null)}>
            &larr; Back
          </button>
          <button className="wsc-btn wsc-btn-primary" disabled={busy || applyCount === 0} onClick={apply}>
            <Save size={13} /> {busy ? "Saving…" : `Apply ${applyCount} update${applyCount !== 1 ? "s" : ""}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function GrowthTab({ members, growth, reliability, onEditMember, onInspectMember, isGuest = false }) {
  const lab = useContext(LabyrinthContext);
  const [query, setQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState("all");
  const [sortKey, setSortKey] = useState("name");
  const [sortDir, setSortDir] = useState("asc");

  const byMember = useMemo(() => {
    const map = {};
    growth.forEach((g) => {
      map[g.memberId] = g;
    });
    return map;
  }, [growth]);

  const attendanceByMember = useMemo(() => {
    const map = {};
    Object.entries(reliability).forEach(([id, r]) => {
      map[id] = { attended: r.attended, signedUp: r.signUps };
    });
    return map;
  }, [reliability]);

  const isMissingTroops = (m) => {
    const g = byMember[m.id];
    return !g || !CLASSES.some((c) => g.classes?.[c.key]?.troopTier || g.classes?.[c.key]?.fcTroopLevel);
  };

  const flaggedCount = members.filter((m) => reliability[m.id]?.flagged).length;
  const missingTroopsCount = members.filter(isMissingTroops).length;
  const noLabCount = members.filter((m) => !lab[m.id]).length;

  const filtered = members.filter((m) => {
    if (!matchesSearch(m, query)) return false;
    if (quickFilter === "flagged") return !!reliability[m.id]?.flagged;
    if (quickFilter === "missing_troops") return isMissingTroops(m);
    if (quickFilter === "no_lab") return !lab[m.id];
    return true;
  });

  const sortValue = (m) => {
    const g = byMember[m.id];
    const a = attendanceByMember[m.id];
    switch (sortKey) {
      case "power":
        return g && g.power !== "" ? Number(g.power) : -1;
      case "labyrinth":
        return lab[m.id] ? -lab[m.id].rank : -Infinity;
      case "attendance":
        return a ? a.attended / a.signedUp : -1;
      case "updated":
        return g?.updatedDate || "";
      case "trend":
        return reliability[m.id]?.trendVisible ? reliability[m.id].recent.rate : -1;
      default:
        return m.name.toLowerCase();
    }
  };

  const sorted = [...filtered].sort((a, b) => {
    if (sortKey === "trend") {
      const ha = !!reliability[a.id]?.trendVisible;
      const hb = !!reliability[b.id]?.trendVisible;
      if (ha !== hb) return ha ? -1 : 1;
    }
    const va = sortValue(a);
    const vb = sortValue(b);
    if (va < vb) return sortDir === "asc" ? -1 : 1;
    if (va > vb) return sortDir === "asc" ? 1 : -1;
    return sortKey === "trend" ? a.name.localeCompare(b.name) : 0;
  });

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  };

  const SortHeader = ({ sortKeyName, title, children }) => (
    <th title={title} style={{ cursor: "pointer", userSelect: "none" }} onClick={() => toggleSort(sortKeyName)}>
      {children}
      {sortKey === sortKeyName && (
        <span style={{ marginLeft: 4, fontSize: 10, color: "var(--frost)" }}>{sortDir === "asc" ? "↑" : "↓"}</span>
      )}
    </th>
  );

  return (
    <div>
      {members.length === 0 ? (
        <div className="wsc-card">
          <EmptyState title="Add members first" body="Player data tracking needs a roster — head to the Roster tab." />
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", marginBottom: 14 }}>
            <div className="wsc-search" style={{ flex: 1, minWidth: 200, maxWidth: 340 }}>
              <Search size={14} color="var(--steel-dim)" />
              <input placeholder="Search a player or tag…" value={query} onChange={(e) => setQuery(e.target.value)} />
              {query && (
                <button
                  type="button"
                  className="wsc-search-clear"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[
                ["all", `All (${members.length})`, members.length],
                ...(!isGuest ? [["flagged", `Flagged (${flaggedCount})`, flaggedCount]] : []),
                ["missing_troops", `Missing FC/T12 (${missingTroopsCount})`, missingTroopsCount],
                ["no_lab", `No Labyrinth (${noLabCount})`, noLabCount],
              ]
                .filter(([k, , count]) => k === "all" || count > 0 || quickFilter === k)
                .map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    className={`wsc-chip ${quickFilter === k ? "active" : ""}`}
                    onClick={() => setQuickFilter(k)}
                  >
                    {lbl}
                  </button>
                ))}
            </div>
          </div>
          <div className="wsc-card" style={{ padding: 0, overflow: "hidden" }}>
            <div className="wsc-scroll" style={{ overflowX: "auto", maxHeight: "70vh" }}>
              <table className="wsc-table">
                <thead>
                  <tr>
                    <SortHeader sortKeyName="name">Member</SortHeader>
                    <SortHeader sortKeyName="power">Power</SortHeader>
                    <SortHeader
                      sortKeyName="labyrinth"
                      title="Labyrinth rank within the alliance (from Game Sync or tracker import). #1 = strongest."
                    >
                      Labyrinth
                    </SortHeader>
                    {!isGuest && <SortHeader sortKeyName="attendance">Attendance</SortHeader>}
                    {!isGuest && (
                      <SortHeader
                        sortKeyName="trend"
                        title="Unreliability trend: recent rate (last 5 sign-ups) vs all-time. Shown from 3 sign-ups."
                      >
                        Trend
                      </SortHeader>
                    )}
                    <th>Furnace</th>
                    <th style={{ textAlign: "center" }} title="Troop tier & T12 skills (Infantry / Lancer / Marksman)">
                      Troop tier
                    </th>
                    <th style={{ textAlign: "center" }} title="Fire Crystal troop level (Infantry / Lancer / Marksman)">
                      FC (I/L/M)
                    </th>
                    <SortHeader sortKeyName="updated">Updated</SortHeader>
                    {!isGuest && <th style={{ width: 32 }}></th>}
                  </tr>
                </thead>
                <tbody>
                  {sorted.length === 0 ? (
                    <tr>
                      <td colSpan={isGuest ? 7 : 10} style={{ padding: 20 }}>
                        <EmptyState title="No matches" body="Try a different search." />
                      </td>
                    </tr>
                  ) : (
                    sorted.map((m) => {
                      const g = byMember[m.id];
                      const a = attendanceByMember[m.id];
                      return (
                        <tr
                          key={m.id}
                          style={{ cursor: "pointer" }}
                          onClick={() => {
                            setQuery("");
                            if (isGuest) onInspectMember?.(m);
                            else onEditMember(m.id);
                          }}
                        >
                          <td style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                              <RankBubble rank={m.rank} />
                              {m.name}
                            </span>
                          </td>
                          <td style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
                            {g && g.power !== "" ? <span title={fmtNum(g.power)}>{fmtPower(g.power)}</span> : "—"}
                          </td>
                          <td style={{ fontFamily: "var(--font-mono)", color: "var(--frost)", whiteSpace: "nowrap" }}>
                            {lab[m.id] ? (
                              <span title={`Score ${fmtNum(lab[m.id].score)}`}>#{lab[m.id].rank}</span>
                            ) : (
                              <span style={{ color: "var(--steel-dim)" }}>—</span>
                            )}
                          </td>
                          {!isGuest && (
                            <td style={{ fontFamily: "var(--font-mono)", color: "var(--steel)", whiteSpace: "nowrap" }}>
                              {a ? `${a.attended}/${a.signedUp}` : "—"}
                            </td>
                          )}
                          {!isGuest && (
                            <td style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
                              {reliability[m.id]?.trendVisible ? (
                                <>
                                  {Math.round(reliability[m.id].recent.rate * 100)}%{" "}
                                  <TrendMark trend={reliability[m.id].trend} />
                                </>
                              ) : (
                                <span style={{ color: "var(--steel-dim)" }}>—</span>
                              )}
                            </td>
                          )}
                          <td style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>{g?.furnaceLevel || "—"}</td>
                          <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                            <MergedClassCell classes={g?.classes} mode="tier" />
                          </td>
                          <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                            <MergedClassCell classes={g?.classes} mode="fc" />
                          </td>
                          <td style={{ color: "var(--steel-dim)", whiteSpace: "nowrap" }}>
                            <span title={g ? fmtDate(g.updatedDate) : "Never"}>
                              {g ? fmtShortDate(g.updatedDate) : "Never"}
                            </span>
                          </td>
                          {!isGuest && (
                            <td
                              style={{ textAlign: "right", whiteSpace: "nowrap" }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setQuery("");
                                onEditMember(m.id);
                              }}
                            >
                              <Pencil size={13} color="var(--steel-dim)" />
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
