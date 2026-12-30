import { useContext, useMemo, useState } from "react";
import { Shield, Swords } from "lucide-react";
import { fmtNum, fmtPower } from "../../lib/formatters.js";
import { HERO_GEAR_TIERS, summarizeHeroGear } from "../../lib/wosGear.js";
import { computeCombatPower } from "../../lib/wosSync.js";
import { LabyrinthContext } from "../../context/AppContexts.jsx";
import { EmptyState, RankBadge, RoleBadge } from "../common/UI.jsx";

function statVal(ps, key) {
  const raw = ps?.[key];
  const n = Number(raw?.value ?? raw ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function combatTooltip(ps, total) {
  if (!total) return "Run Combat Power sync in Game Sync to populate.";
  const parts = [
    ["Heroes", statVal(ps, "hero_power")],
    ["Hero Gear", statVal(ps, "hero_gear_power")],
    ["Chief Gear", statVal(ps, "chief_gear_power")],
    ["Charms", statVal(ps, "chief_charm_power")],
    ["Research", statVal(ps, "research_power")],
    ["Pet", statVal(ps, "pet_power")],
    ["Expert", statVal(ps, "expert_power")],
    ["Buildings", statVal(ps, "building_power")],
  ].filter(([, v]) => v > 0);
  return [
    `Power without troops: ${fmtNum(total)}`,
    ...parts.map(([lbl, v]) => `${lbl}: ${fmtPower(v)}`),
  ].join("\n");
}

const DISPLAY_TIERS = [...HERO_GEAR_TIERS].reverse().filter((t) => t.key !== "mythic");

export default function RallyLeadCard({
  members = [],
  growth = [],
  combatStats = [],
  loading = false,
  onInspectMember,
}) {
  const lab = useContext(LabyrinthContext);
  const [sortBy, setSortBy] = useState("combat"); // "combat" | "gear" | "labyrinth" | "kills"
  const [limitMode, setLimitMode] = useState("10"); // "10" | "20" | "all"

  const rows = useMemo(() => {
    const active = members.filter((m) => m && m.status !== "left");
    const growthById = Object.fromEntries(growth.map((g) => [g.memberId, g]));
    const combatById = Object.fromEntries(combatStats.map((c) => [c.memberId, c]));

    const built = active.map((m) => {
      const g = growthById[m.id] || null;
      const c = combatById[m.id] || null;
      const ps = c?.powerStats || {};
      const combatPower = computeCombatPower(ps);
      const gear = summarizeHeroGear(c?.heroes);
      const cls = g?.classes || {};
      const t12Classes = ["infantry", "lancer", "marksman"].filter((k) => cls[k]?.troopTier === "T12").length;
      const kills = Number(c?.kills || 0) || 0;
      const labRank = lab?.[m.id]?.rank ?? Infinity;
      return {
        member: m,
        growth: g,
        combat: c,
        ps,
        combatPower,
        gear,
        furnace: g?.furnaceLevel || "",
        t12Classes,
        kills,
        labRank,
      };
    });

    built.sort((a, b) => {
      if (sortBy === "combat") {
        if (a.combatPower !== b.combatPower) return b.combatPower - a.combatPower;
        if (a.gear.gearScore !== b.gear.gearScore) return b.gear.gearScore - a.gear.gearScore;
      } else if (sortBy === "gear") {
        if (a.gear.gearScore !== b.gear.gearScore) return b.gear.gearScore - a.gear.gearScore;
        if (a.combatPower !== b.combatPower) return b.combatPower - a.combatPower;
      } else if (sortBy === "labyrinth") {
        if (a.labRank !== b.labRank) return a.labRank - b.labRank;
        if (a.combatPower !== b.combatPower) return b.combatPower - a.combatPower;
      } else if (sortBy === "kills") {
        if (a.kills !== b.kills) return b.kills - a.kills;
        if (a.combatPower !== b.combatPower) return b.combatPower - a.combatPower;
      }
      return a.member.name.localeCompare(b.member.name);
    });

    return built;
  }, [members, growth, combatStats, lab, sortBy]);

  const visibleRows = limitMode === "all" ? rows : rows.slice(0, Number(limitMode));
  const hasCombatData = rows.some((r) => r.combatPower > 0 || r.gear.totalPieces > 0);

  return (
    <div className="wsc-card">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
          marginBottom: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Swords size={15} color="var(--frost)" />
          <div className="wsc-stat-label" style={{ margin: 0 }}>
            Rally-Lead &amp; Combat Readiness
          </div>
          <span
            className="wsc-pill"
            style={{
              fontSize: 10,
              background: "var(--accent-soft)",
              color: "var(--frost)",
              border: "1px solid var(--border-strong)",
            }}
          >
            <Shield size={10} /> Officers only
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div className="wsc-tabs">
            {[
              ["combat", "Combat"],
              ["gear", "Hero Gear"],
              ["labyrinth", "Labyrinth"],
              ["kills", "Kills"],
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
          <div className="wsc-tabs">
            {[
              ["10", "Top 10"],
              ["20", "Top 20"],
              ["all", "All"],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`wsc-tab ${limitMode === k ? "active" : ""}`}
                style={{ padding: "3px 8px", fontSize: 11 }}
                onClick={() => setLimitMode(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div style={{ fontSize: 12.5, color: "var(--steel-dim)", padding: "14px 4px" }}>
          Loading synced combat stats &amp; hero gear…
        </div>
      ) : !hasCombatData ? (
        <EmptyState
          title="No combat stats synced yet"
          body="Open Game Sync in Player Data and run both sync steps to rank NFG's Rally & Garrison leads."
        />
      ) : (
        <>
          <div
            className={limitMode === "10" ? undefined : "wsc-scroll"}
            style={limitMode === "10" ? { overflowX: "auto" } : { maxHeight: 540, overflow: "auto" }}
          >
            <table className="wsc-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }}>#</th>
                  <th>Chief</th>
                  <th title="Power without troops (Heroes + Gear + Charms + Research + Pet + Expert + Buildings)">
                    True Combat
                  </th>
                  <th>Lab</th>
                  <th>Troops</th>
                  <th>Hero Gear (100→200)</th>
                  <th>Kills</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row, idx) => {
                  const { member, combatPower, gear, furnace, t12Classes, kills, labRank, ps } = row;
                  const roleLower = String(member.customRole || "").toLowerCase();
                  const showRole =
                    roleLower.includes("rally") ||
                    roleLower.includes("garrison") ||
                    roleLower.includes("fort") ||
                    roleLower.includes("lead");
                  const tierBadges = DISPLAY_TIERS.filter((t) => gear.counts[t.key] > 0);
                  return (
                    <tr
                      key={member.id}
                      style={{ cursor: onInspectMember ? "pointer" : undefined }}
                      onClick={() => onInspectMember?.(member)}
                    >
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: 11.5, color: "var(--steel-dim)" }}>
                        {idx + 1}
                      </td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                          <RankBadge rank={member.rank} />
                          <span style={{ fontWeight: 600, color: "var(--white)" }}>{member.name}</span>
                          {showRole && <RoleBadge label={member.customRole} />}
                        </div>
                      </td>
                      <td
                        style={{ fontFamily: "var(--font-mono)", fontWeight: 700, color: combatPower ? "var(--frost)" : "var(--steel-dim)", whiteSpace: "nowrap" }}
                        title={combatTooltip(ps, combatPower)}
                      >
                        {combatPower > 0 ? fmtPower(combatPower) : "—"}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--steel)", whiteSpace: "nowrap" }}>
                        {Number.isFinite(labRank) ? `#${labRank}` : "—"}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: 11.5, whiteSpace: "nowrap" }}>
                        <span style={{ color: furnace === "FC10" ? "var(--frost)" : "var(--steel)" }}>
                          {furnace || "—"}
                        </span>
                        {t12Classes > 0 && (
                          <span style={{ color: "var(--amber)", marginLeft: 5 }}>
                            {t12Classes === 3 ? "3×T12" : `${t12Classes}×T12`}
                          </span>
                        )}
                      </td>
                      <td>
                        {gear.totalPieces === 0 ? (
                          <span style={{ color: "var(--steel-dim)", fontSize: 11.5 }}>—</span>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                              {tierBadges.length > 0 ? (
                                tierBadges.map((t) => (
                                  <span
                                    key={t.key}
                                    title={`${t.label}: ${gear.counts[t.key]} gear piece${gear.counts[t.key] !== 1 ? "s" : ""}`}
                                    style={{
                                      fontSize: 10,
                                      fontFamily: "var(--font-mono)",
                                      fontWeight: t.key === "max200" ? 700 : 600,
                                      padding: "1px 5px",
                                      borderRadius: 4,
                                      color: t.color,
                                      background: t.bg,
                                      border: `1px solid ${t.border}`,
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    {t.short}×{gear.counts[t.key]}
                                  </span>
                                ))
                              ) : (
                                <span
                                  style={{
                                    fontSize: 10,
                                    fontFamily: "var(--font-mono)",
                                    padding: "1px 5px",
                                    borderRadius: 4,
                                    color: "var(--gear-mythic)",
                                    background: "var(--gear-mythic-bg)",
                                    border: "1px solid var(--gear-mythic-border)",
                                  }}
                                >
                                  ≤100
                                </span>
                              )}
                              {gear.maxMastery > 0 && (
                                <span style={{ fontSize: 10, fontFamily: "var(--font-mono)", color: "var(--steel-dim)" }}>
                                  M{gear.maxMastery}
                                </span>
                              )}
                              {gear.maxWidget > 0 && (
                                <span style={{ fontSize: 10, fontFamily: "var(--font-mono)", color: "var(--frost)" }}>
                                  W+{gear.maxWidget}
                                </span>
                              )}
                            </div>
                            {gear.topHeroes.length > 0 && (
                              <div style={{ fontSize: 10.5, color: "var(--steel-dim)", whiteSpace: "nowrap" }}>
                                {gear.topHeroes.join(" · ")}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--steel)", whiteSpace: "nowrap" }}>
                        {kills > 0 ? fmtPower(kills) : "—"}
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
              alignItems: "center",
              gap: 6,
              flexWrap: "wrap",
              marginTop: 10,
              paddingTop: 10,
              borderTop: "1px solid var(--border-soft)",
              fontSize: 10.5,
              color: "var(--steel-dim)",
            }}
          >
            <span style={{ fontWeight: 600, marginRight: 2 }}>Hero Gear tiers:</span>
            {HERO_GEAR_TIERS.map((t) => (
              <span
                key={t.key}
                style={{
                  fontFamily: "var(--font-mono)",
                  padding: "1px 6px",
                  borderRadius: 4,
                  color: t.color,
                  background: t.bg,
                  border: `1px solid ${t.border}`,
                  whiteSpace: "nowrap",
                }}
              >
                {t.label}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
