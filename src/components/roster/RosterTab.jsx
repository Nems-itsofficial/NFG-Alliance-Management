import { useEffect, useMemo, useState } from "react";
import { CheckSquare, Compass, Copy, Pencil, RotateCcw, Save, Search, StickyNote, Trash2, UserPlus, UserX, X } from "lucide-react";
import { RANKS, RANKS_DESC, ROSTER_COLS } from "../../lib/constants.js";
import {
  daysAgo,
  effectiveJoinDate,
  fmtDate,
  fmtNum,
  fmtPower,
  matchesSearch,
  splitRoles,
  todayStr,
  uid,
} from "../../lib/formatters.js";
import { EmptyState, Modal, RankBadge, RoleBadge, RoleTagInput, TenureLabel } from "../common/UI.jsx";

export function MemberModal({ member, onClose, onSave, onDelete }) {
  const [form, setForm] = useState(
    member || {
      name: "",
      gameId: "",
      rank: "R1",
      status: "active",
      customRole: "",
      joinDate: todayStr(),
      leftDate: "",
      notes: "",
      aliases: [],
    }
  );
  const [aliasText, setAliasText] = useState((member?.aliases || []).join(", "));
  const isEdit = !!member;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const canSave = form.name.trim().length > 0;
  const isLeft = form.status === "left";

  const toggleLeft = (checked) => {
    if (checked && !form.leftDate) set("leftDate", todayStr());
    setForm((f) => ({ ...f, status: checked ? "left" : "active" }));
  };

  const parseAliases = (raw) => {
    const seen = new Set();
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => {
        if (!s) return false;
        const key = s.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  };

  return (
    <Modal title={isEdit ? "Edit member" : "Add member"} onClose={onClose}>
      <div className="wsc-field">
        <label className="wsc-label">In-game name</label>
        <input
          className="wsc-input"
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
          placeholder="Chief name"
        />
      </div>
      <div className="wsc-field">
        <label className="wsc-label">Game ID (optional)</label>
        <input
          className="wsc-input"
          value={form.gameId}
          onChange={(e) => set("gameId", e.target.value)}
          placeholder="123456789"
        />
      </div>
      <div className="wsc-field">
        <label className="wsc-label">Search Tags / Plain-Text Name (Optional)</label>
        <input
          className="wsc-input"
          value={aliasText}
          onChange={(e) => setAliasText(e.target.value)}
          placeholder="e.g. Nemesis, Nem"
        />
        <div style={{ fontSize: 12, color: "var(--steel-dim)", marginTop: 4 }}>
          Separate multiple tags with commas. Add normal letters here if their name uses special characters, so you can still search them easily.
        </div>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <div className="wsc-field" style={{ flex: 1 }}>
          <label className="wsc-label">Rank</label>
          <select className="wsc-select" value={form.rank} onChange={(e) => set("rank", e.target.value)}>
            {RANKS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <div className="wsc-field" style={{ flex: 1 }}>
          <label className="wsc-label">Custom role(s) (optional)</label>
          <RoleTagInput value={form.customRole} onChange={(v) => set("customRole", v)} />
        </div>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <div className="wsc-field" style={{ flex: 1 }}>
          <label className="wsc-label">Join date</label>
          <input
            className="wsc-input"
            type="date"
            value={form.joinDate}
            onChange={(e) => set("joinDate", e.target.value)}
          />
          <div style={{ fontSize: 12, color: "var(--steel-dim)", marginTop: 4 }}>
            Defaults to when the player was added; edit anytime if you know their earlier join date.
          </div>
        </div>
        {isLeft && (
          <div className="wsc-field" style={{ flex: 1 }}>
            <label className="wsc-label">Left date</label>
            <input
              className="wsc-input"
              type="date"
              value={form.leftDate}
              onChange={(e) => set("leftDate", e.target.value)}
            />
          </div>
        )}
      </div>
      <div className="wsc-field" style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input
          type="checkbox"
          className="wsc-checkbox"
          id="left-toggle"
          checked={isLeft}
          onChange={(e) => toggleLeft(e.target.checked)}
        />
        <label htmlFor="left-toggle" style={{ fontSize: 13.5, color: "var(--steel)", cursor: "pointer" }}>
          This member has left the alliance
        </label>
      </div>
      <div className="wsc-field">
        <label className="wsc-label">Notes</label>
        <textarea
          className="wsc-textarea"
          rows={2}
          value={form.notes}
          onChange={(e) => set("notes", e.target.value)}
          placeholder="Timezone, anything worth remembering"
        />
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 18, justifyContent: "space-between" }}>
        {isEdit ? (
          <button className="wsc-btn wsc-btn-danger" onClick={() => onDelete(form.id)}>
            <Trash2 size={13} /> Delete permanently
          </button>
        ) : (
          <span />
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <button className="wsc-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="wsc-btn wsc-btn-primary"
            disabled={!canSave}
            onClick={() => canSave && onSave({ ...form, aliases: parseAliases(aliasText), id: form.id || uid() })}
          >
            <Save size={13} /> Save
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function BulkLeaveModal({ count, onClose, onConfirm }) {
  const [date, setDate] = useState(todayStr());
  return (
    <Modal title={`Mark ${count} member${count > 1 ? "s" : ""} as left`} onClose={onClose}>
      <div className="wsc-field">
        <label className="wsc-label">Left date (applied to all selected)</label>
        <input className="wsc-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div style={{ fontSize: 12.5, color: "var(--steel-dim)", marginBottom: 14 }}>
        They&apos;ll move to the Leavers tab and drop off active tracking.
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button className="wsc-btn" onClick={onClose}>
          Cancel
        </button>
        <button className="wsc-btn wsc-btn-primary" onClick={() => onConfirm(date)}>
          <Save size={13} /> Confirm
        </button>
      </div>
    </Modal>
  );
}

function RankGroup({
  rank,
  rankLabel,
  list,
  selectMode,
  selected,
  onToggleOne,
  onToggleAllInGroup,
  onEdit,
  onInspectMember,
  lastActivityByMember,
  powerByMember,
  isGuest = false,
}) {
  const allSelected = list.length > 0 && list.every((m) => selected.has(m.id));
  return (
    <div className="wsc-card" style={{ padding: 0, overflow: "hidden", marginBottom: 14 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "12px 16px",
          borderBottom: "1px solid var(--border-soft)",
          background: "var(--surface-sub)",
        }}
      >
        <RankBadge rank={rank} />
        {rankLabel && <span style={{ fontSize: 13.5, color: "var(--frost-bright)", fontWeight: 600 }}>{rankLabel}</span>}
        <span style={{ fontSize: 13, color: "var(--steel-dim)" }}>·</span>
        <span style={{ fontSize: 12.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
          {list.length} member{list.length !== 1 ? "s" : ""}
        </span>
      </div>
      <div className="wsc-scroll" style={{ overflowX: "auto" }}>
        <table className="wsc-table" style={{ tableLayout: "fixed", width: "100%", minWidth: 620 }}>
          <thead>
            <tr>
              {selectMode && (
                <th style={{ width: 34 }}>
                  <input
                    type="checkbox"
                    className="wsc-checkbox"
                    checked={allSelected}
                    onChange={() => onToggleAllInGroup(list)}
                  />
                </th>
              )}
              <th style={{ width: 220 }}>Name</th>
              {ROSTER_COLS.map((c) => (
                <th key={c.key} style={{ width: c.width, textAlign: c.align }}>
                  {c.label}
                </th>
              ))}
              {!isGuest && <th style={{ width: 34, textAlign: "center" }} title="Notes"></th>}
              {!isGuest && <th style={{ width: 38 }}></th>}
            </tr>
          </thead>
          <tbody>
            {list.map((m) => {
              const last = lastActivityByMember[m.id];
              const power = powerByMember[m.id];
              const effJoin = effectiveJoinDate(m);
              const hasNotes = Boolean(m.notes && m.notes.trim());
              return (
                <tr key={m.id}>
                  {selectMode && (
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className="wsc-checkbox"
                        checked={selected.has(m.id)}
                        onChange={() => onToggleOne(m.id)}
                      />
                    </td>
                  )}
                  <td
                    style={{ fontWeight: 600, cursor: "pointer" }}
                    onClick={() => (onInspectMember ? onInspectMember(m) : !isGuest && onEdit?.(m))}
                  >
                    {m.name}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <RoleBadge label={m.customRole} />
                  </td>
                  <td style={{ fontFamily: "var(--font-mono)", color: "var(--white)", textAlign: "right" }}>
                    {power !== undefined && power !== "" ? <span title={fmtNum(power)}>{fmtPower(power)}</span> : "—"}
                  </td>
                  <td
                    style={{ color: "var(--steel)", fontFamily: "var(--font-mono)", textAlign: "center" }}
                    title={effJoin ? `Joined ${fmtDate(effJoin)}${!m.joinDate ? " (entry date)" : ""}` : ""}
                  >
                    <TenureLabel joinDate={effJoin} />
                  </td>
                  <td style={{ color: "var(--steel)", textAlign: "center" }}>
                    {last ? fmtDate(last) : "No data"}
                  </td>
                  {!isGuest && (
                    <td
                      style={{ textAlign: "center", cursor: hasNotes ? "pointer" : undefined }}
                      title={hasNotes ? m.notes : undefined}
                      onClick={hasNotes ? () => (onInspectMember ? onInspectMember(m) : onEdit?.(m)) : undefined}
                    >
                      {hasNotes ? <StickyNote size={13} color="var(--frost)" /> : null}
                    </td>
                  )}
                  {!isGuest && (
                    <td style={{ textAlign: "right", cursor: "pointer" }} onClick={() => onEdit?.(m)}>
                      <Pencil size={13} color="var(--steel-dim)" />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RosterTab({ members, growth, lastActivityByMember, rankLabels, onEdit, onInspectMember, onBulkLeave, isGuest = false }) {
  const [query, setQuery] = useState("");
  const [rankFilter, setRankFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [quickFilter, setQuickFilter] = useState("all");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [showBulk, setShowBulk] = useState(false);
  const roster = members.filter((m) => m.status !== "left");

  const powerByMember = useMemo(() => {
    const map = {};
    growth.forEach((g) => {
      map[g.memberId] = g.power;
    });
    return map;
  }, [growth]);

  const roleOptions = useMemo(() => {
    const scoped = rankFilter === "all" ? roster : roster.filter((m) => m.rank === rankFilter);
    const set = new Set();
    scoped.forEach((m) => splitRoles(m.customRole).forEach((r) => set.add(r)));
    return [...set].sort();
  }, [roster, rankFilter]);

  useEffect(() => {
    if (roleFilter !== "all" && !roleOptions.includes(roleFilter)) setRoleFilter("all");
  }, [roleOptions, roleFilter]);

  const filtered = roster.filter((m) => {
    const matchesQuery = matchesSearch(m, query);
    const matchesRank = rankFilter === "all" || m.rank === rankFilter;
    const matchesRole = roleFilter === "all" || splitRoles(m.customRole).includes(roleFilter);
    const matchesQuick =
      quickFilter === "all" ||
      (quickFilter === "no_id" && !m.gameId) ||
      (quickFilter === "no_role" && !m.customRole);
    return matchesQuery && matchesRank && matchesRole && matchesQuick;
  });

  const missingIdCount = roster.filter((m) => !m.gameId).length;
  const missingRoleCount = roster.filter((m) => !m.customRole).length;

  const groups = useMemo(
    () =>
      RANKS_DESC.map((rank) => {
        const list = filtered
          .filter((m) => m.rank === rank)
          .slice()
          .sort((a, b) => {
            const pa = powerByMember[a.id];
            const pb = powerByMember[b.id];
            const na = pa !== undefined && pa !== "" ? Number(pa) : -1;
            const nb = pb !== undefined && pb !== "" ? Number(pb) : -1;
            return nb - na;
          });
        return { rank, list };
      }).filter((g) => g.list.length > 0),
    [filtered, powerByMember]
  );

  const toggleOne = (id) =>
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const toggleAllInGroup = (list) =>
    setSelected((s) => {
      const n = new Set(s);
      const allIn = list.every((m) => n.has(m.id));
      list.forEach((m) => (allIn ? n.delete(m.id) : n.add(m.id)));
      return n;
    });

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  return (
    <div>
      <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
        <div className="wsc-search" style={{ flex: 1, minWidth: 200 }}>
          <Search size={14} color="var(--steel-dim)" />
          <input
            placeholder="Search name, Game ID, or search tag…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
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
        <select
          className="wsc-select"
          style={{ width: 135 }}
          value={rankFilter}
          onChange={(e) => setRankFilter(e.target.value)}
        >
          <option value="all">All ranks</option>
          {RANKS_DESC.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          className="wsc-select"
          style={{ width: 170 }}
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
        >
          <option value="all">All roles</option>
          {roleOptions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        {!isGuest &&
          (!selectMode ? (
            <button className="wsc-btn wsc-btn-sm" onClick={() => setSelectMode(true)}>
              <CheckSquare size={13} /> Select
            </button>
          ) : (
            <button className="wsc-btn wsc-btn-sm" onClick={exitSelectMode}>
              <X size={13} /> Cancel
            </button>
          ))}
      </div>

      {!isGuest && (missingIdCount > 0 || missingRoleCount > 0 || quickFilter !== "all") && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
          {[
            ["all", `All (${roster.length})`, roster.length],
            ["no_id", `Missing Game ID (${missingIdCount})`, missingIdCount],
            ["no_role", `Missing Role (${missingRoleCount})`, missingRoleCount],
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
      )}

      {selectMode && selected.size > 0 && (
        <div className="wsc-bulk-bar">
          <span>{selected.size} selected</span>
          <button className="wsc-btn wsc-btn-sm" onClick={() => setShowBulk(true)}>
            <UserX size={12} /> Mark as left
          </button>
          <button className="wsc-btn wsc-btn-sm" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
      )}

      {roster.length === 0 ? (
        <div className="wsc-card">
          <EmptyState title="No members yet" body='Add your first chief with "Add member" above to start the roster.' />
        </div>
      ) : groups.length === 0 ? (
        <div className="wsc-card">
          <EmptyState title="No matches" body="Try a different search or filter." />
        </div>
      ) : (
        groups.map((g) => (
          <RankGroup
            key={g.rank}
            rank={g.rank}
            rankLabel={rankLabels?.[g.rank]}
            list={g.list}
            selectMode={selectMode}
            selected={selected}
            onToggleOne={toggleOne}
            onToggleAllInGroup={toggleAllInGroup}
            onEdit={(m) => {
              setQuery("");
              onEdit(m);
            }}
            onInspectMember={
              onInspectMember
                ? (m) => {
                    setQuery("");
                    onInspectMember(m);
                  }
                : undefined
            }
            lastActivityByMember={lastActivityByMember}
            powerByMember={powerByMember}
            isGuest={isGuest}
          />
        ))
      )}

      {showBulk && (
        <BulkLeaveModal
          count={selected.size}
          onClose={() => setShowBulk(false)}
          onConfirm={(date) => {
            onBulkLeave([...selected], date);
            setSelected(new Set());
            setShowBulk(false);
            exitSelectMode();
          }}
        />
      )}
    </div>
  );
}

export function LeaversTab({
  members,
  retentionDays,
  onReactivate,
  onPurgeNow,
  onEdit,
  leaverDestinations = {},
  leaverDestinationsCheckedAt = "",
  homeState = "713",
  homeTag = "NFG",
  onCheckDestinations,
  checkingDestinations = false,
  externalGameIds = null,
  onAddToExtras,
  onCopyLeaverIds,
}) {
  const leavers = members
    .filter((m) => m.status === "left")
    .sort((a, b) => (b.leftDate || "").localeCompare(a.leftDate || ""));
  const leaverIds = leavers
    .map((m) => String(m.gameId || "").trim())
    .filter((s) => /^\d{4,15}$/.test(s));
  const checkableCount = leaverIds.length;

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
          marginBottom: 10,
        }}
      >
        <div style={{ fontSize: 12.5, color: "var(--steel-dim)" }}>
          Auto-purges {retentionDays} days after leaving · configurable in Settings.
        </div>
        {(onCheckDestinations || onCopyLeaverIds) && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {leaverDestinationsCheckedAt && (
              <span style={{ fontSize: 11.5, color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
                Checked {fmtDate(leaverDestinationsCheckedAt.slice(0, 10))}
              </span>
            )}
            {onCopyLeaverIds && (
              <button
                type="button"
                className="wsc-btn wsc-btn-sm"
                disabled={checkableCount === 0}
                onClick={() => onCopyLeaverIds(leaverIds)}
                title="Copy all former members' Game IDs to paste into the Discord bot's Remove Members menu"
              >
                <Copy size={13} /> Copy IDs ({checkableCount})
              </button>
            )}
            {onCheckDestinations && (
              <button
                type="button"
                className="wsc-btn wsc-btn-sm"
                disabled={checkingDestinations || checkableCount === 0}
                onClick={onCheckDestinations}
                title={`Look up where ${checkableCount} former member${checkableCount !== 1 ? "s" : ""} went via Whiteout Stats`}
              >
                <Compass size={13} />{" "}
                {checkingDestinations ? "Checking…" : "Check Destinations"}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="wsc-card" style={{ padding: 0, overflow: "hidden" }}>
        {leavers.length === 0 ? (
          <EmptyState
            title="No former members on file"
            body='Mark a member as "Left alliance" from the Roster tab to move them here.'
          />
        ) : (
          <div className="wsc-scroll" style={{ overflowX: "auto" }}>
            <table className="wsc-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Game ID</th>
                  <th>Rank</th>
                  <th>Role</th>
                  <th>Where they went</th>
                  <th>Time in alliance</th>
                  <th>Left on</th>
                  <th>Purges in</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {leavers.map((m) => {
                  const elapsed = daysAgo(m.leftDate);
                  const remaining = Math.max(0, retentionDays - elapsed);
                  const gid = String(m.gameId || "").trim();
                  const dest = gid ? leaverDestinations?.[gid] || null : null;
                  const destState = dest?.state ? String(dest.state) : "";
                  const destTag = dest?.allianceAbbr ? String(dest.allianceAbbr) : "";
                  const isHomeState = !destState || destState === String(homeState);
                  const isBackHome = Boolean(dest && isHomeState && destTag && destTag.toLowerCase() === String(homeTag).toLowerCase());
                  const tip = dest
                    ? [
                        dest.allianceName ? `${dest.allianceName} [${destTag}]` : destTag ? `[${destTag}]` : "Unaligned",
                        destState ? `State ${destState}` : null,
                        dest.power ? `Power: ${fmtPower(dest.power)}` : null,
                        dest.furnaceLevel ? `Furnace: ${dest.furnaceLevel}` : null,
                        dest.checkedAt ? `Checked: ${fmtDate(dest.checkedAt.slice(0, 10))}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : "";
                  return (
                    <tr key={m.id}>
                      <td style={{ fontWeight: 600, cursor: "pointer" }} onClick={() => onEdit(m)}>
                        {m.name}
                      </td>
                      <td style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>{m.gameId || "—"}</td>
                      <td>
                        <RankBadge rank={m.rank} />
                      </td>
                      <td>
                        <RoleBadge label={m.customRole} />
                      </td>
                      <td title={tip || undefined}>
                        {!dest ? (
                          <span style={{ color: "var(--steel-dim)" }}>—</span>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                            {isBackHome ? (
                              <span
                                className="wsc-pill"
                                style={{ fontSize: 10.5, background: "rgba(52, 195, 143, 0.14)", color: "var(--success)", width: "fit-content" }}
                              >
                                Back in [{destTag}]
                              </span>
                            ) : !isHomeState ? (
                              <span
                                className="wsc-pill"
                                style={{ fontSize: 10.5, background: "rgba(229, 169, 59, 0.15)", color: "var(--amber)", width: "fit-content" }}
                              >
                                State {destState} · {destTag ? `[${destTag}]` : "Unaligned"}
                              </span>
                            ) : destTag ? (
                              <span
                                className="wsc-pill"
                                style={{ fontSize: 10.5, background: "var(--accent-soft)", color: "var(--frost)", width: "fit-content" }}
                              >
                                [{destTag}] · State {destState || homeState}
                              </span>
                            ) : (
                              <span
                                className="wsc-pill"
                                style={{ fontSize: 10.5, background: "var(--panel-2)", color: "var(--steel-dim)", width: "fit-content" }}
                              >
                                Unaligned · State {destState || homeState}
                              </span>
                            )}
                            {dest.currentName && dest.currentName !== m.name && (
                              <span style={{ fontSize: 10.5, color: "var(--steel-dim)" }}>
                                Now: {dest.currentName}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)" }}>
                        <TenureLabel joinDate={effectiveJoinDate(m)} endDate={m.leftDate} />
                      </td>
                      <td style={{ color: "var(--steel)" }}>{fmtDate(m.leftDate)}</td>
                      <td
                        style={{
                          color: remaining <= 7 ? "var(--amber)" : "var(--steel)",
                          fontFamily: "var(--font-mono)",
                        }}
                      >
                        {remaining} days
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap" }}>
                          {/^\d{4,15}$/.test(gid) &&
                            (externalGameIds?.has(gid) ? (
                              <span
                                className="wsc-pill"
                                style={{
                                  fontSize: 11,
                                  background: "var(--accent-soft)",
                                  color: "var(--frost)",
                                }}
                              >
                                In Extras
                              </span>
                            ) : (
                              onAddToExtras && (
                                <button
                                  type="button"
                                  className="wsc-btn wsc-btn-sm"
                                  onClick={() => onAddToExtras(m, dest)}
                                  title="Opt-in: keep this player in Bot Extras for Discord bot gift codes"
                                >
                                  <UserPlus size={12} /> Extras
                                </button>
                              )
                            ))}
                          <button className="wsc-btn wsc-btn-sm" onClick={() => onReactivate(m)}>
                            <RotateCcw size={12} /> Reactivate
                          </button>
                          <button className="wsc-btn wsc-btn-sm wsc-btn-danger" onClick={() => onPurgeNow(m.id)}>
                            <Trash2 size={12} /> Wipe now
                          </button>
                        </div>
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
