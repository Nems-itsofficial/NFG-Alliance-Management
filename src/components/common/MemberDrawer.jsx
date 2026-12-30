import { useContext, useEffect, useMemo, useState } from "react";
import { CalendarDays, Flame, MapPin, Pencil, RefreshCw, Shield, Sparkles, Swords, TrendingUp, X } from "lucide-react";
import { CLASSES, CLASS_COLORS, DURATION_LABELS } from "../../lib/constants.js";
import { displayEventLabel, effectiveJoinDate, fcLabel, fmtDate, fmtNum, fmtPower, tierLabel } from "../../lib/formatters.js";
import { breakdownParts } from "../../lib/reliability.js";
import { fetchMemberCombatStats, upsertCombatStatsBatch } from "../../lib/supabaseApi.js";
import { computeCombatPower, formatAgeLabel, invokeWosSync, normalizeWosMember } from "../../lib/wosSync.js";
import {
  computeMemberGrowthDelta,
  formatChiefGearTier,
  getHeroGearStyle,
  wosChiefGearSlot,
  wosHeroGearSlot,
} from "../../lib/wosGear.js";
import { LabyrinthContext, ReliabilityContext } from "../../context/AppContexts.jsx";
import { RankBadge, RoleBadge, TenureLabel, TrendMark } from "./UI.jsx";

export function MemberDrawer({
  member,
  growth,
  events,
  participation,
  onClose,
  onEditRoster,
  onEditGrowth,
  notify,
  isGuest = false,
  growthSnapshots = [],
}) {
  const lab = useContext(LabyrinthContext)[member?.id];
  const rel = useContext(ReliabilityContext)[member?.id];
  const profile = useMemo(() => growth.find((g) => g.memberId === member?.id) || null, [growth, member]);

  const [combat, setCombat] = useState(null);
  const [combatLoading, setCombatLoading] = useState(false);
  const [refreshingSingle, setRefreshingSingle] = useState(false);
  const [combatErr, setCombatErr] = useState("");

  useEffect(() => {
    if (!member?.id || isGuest) {
      setCombat(null);
      setCombatLoading(false);
      return;
    }
    let active = true;
    setCombat(null);
    setCombatErr("");
    setCombatLoading(true);
    fetchMemberCombatStats(member.id)
      .then((res) => {
        if (active) setCombat(res);
      })
      .catch(() => {
        if (active) setCombat(null);
      })
      .finally(() => {
        if (active) setCombatLoading(false);
      });
    return () => {
      active = false;
    };
  }, [member?.id, isGuest]);

  const refreshPlayerGear = async () => {
    if (!member?.gameId) return;
    setRefreshingSingle(true);
    setCombatErr("");
    try {
      const res = await invokeWosSync({ action: "player_single", chiefId: member.gameId });
      const norm = normalizeWosMember(res.profile);
      const nextRow = {
        memberId: member.id,
        chiefId: norm?.chiefId || member.gameId,
        mapX: norm?.mapX ?? combat?.mapX ?? null,
        mapY: norm?.mapY ?? combat?.mapY ?? null,
        kills: norm?.kills ?? combat?.kills ?? null,
        vip: norm?.vip ?? combat?.vip ?? null,
        shieldEndtime: norm?.shieldEndtime ?? combat?.shieldEndtime ?? null,
        burnEndtime: norm?.burnEndtime ?? combat?.burnEndtime ?? null,
        powerStats: res.stats?.stats || combat?.powerStats || {},
        heroes: norm?.heroes?.length ? norm.heroes : combat?.heroes || [],
        chiefGear:
          norm?.chiefGear && Object.keys(norm.chiefGear).length > 0 && !norm.chiefGear.hidden
            ? norm.chiefGear
            : combat?.chiefGear && Object.keys(combat.chiefGear).length > 0
              ? combat.chiefGear
              : norm?.chiefGear || {},
      };
      const [saved] = await upsertCombatStatsBatch([nextRow]);
      setCombat(saved || { ...nextRow, syncedAt: new Date().toISOString() });
      notify?.(`Refreshed live gear & stats for ${member.name}.`, "ok");
    } catch (err) {
      setCombatErr(err?.message || "Could not refresh player stats.");
    } finally {
      setRefreshingSingle(false);
    }
  };

  const history = useMemo(() => {
    if (!member) return [];
    const evById = {};
    events.forEach((e) => {
      evById[e.id] = e;
    });
    return participation
      .filter((p) => p.memberId === member.id && p.signedUp && evById[p.eventId])
      .map((p) => ({ p, ev: evById[p.eventId] }))
      .sort((a, b) => (b.ev.date || "").localeCompare(a.ev.date || ""))
      .slice(0, 12);
  }, [member, events, participation]);

  useEffect(() => {
    if (!member) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [member, onClose]);

  const growthDelta = useMemo(
    () => (isGuest ? null : computeMemberGrowthDelta(member?.id, growthSnapshots)),
    [isGuest, member?.id, growthSnapshots]
  );

  if (!member) return null;

  const effJoin = effectiveJoinDate(member);
  const ps = combat?.powerStats || {};
  const combatPowerTotal = computeCombatPower(ps);
  const nowSec = Math.floor(Date.now() / 1000);
  const isShielded = Boolean(combat?.shieldEndtime && combat.shieldEndtime > nowSec);
  const isBurning = Boolean(combat?.burnEndtime && combat.burnEndtime > nowSec);
  const statTiles = [
    { key: "hero_power", label: "Heroes" },
    { key: "hero_gear_power", label: "Hero Gear" },
    { key: "chief_gear_power", label: "Chief Gear" },
    { key: "chief_charm_power", label: "Charms" },
    { key: "research_power", label: "Research" },
    { key: "pet_power", label: "Pet" },
    { key: "expert_power", label: "Expert" },
    { key: "building_power", label: "Buildings" },
  ];
  const hasAnyStat = statTiles.some((st) => (ps[st.key]?.value ?? ps[st.key]) > 0);
  const heroes = Array.isArray(combat?.heroes) ? combat.heroes : [];
  const chiefGearItems = Array.isArray(combat?.chiefGear?.items) ? combat.chiefGear.items : [];

  return (
    <div
      className="wsc-drawer-wrap"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="wsc-drawer wsc-scroll">
        <div className="wsc-modal-head" style={{ marginBottom: 16 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <RankBadge rank={member.rank} />
              <h3 style={{ margin: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{member.name}</h3>
            </div>
            <div style={{ fontSize: 12, color: "var(--steel-dim)", marginTop: 4, fontFamily: "var(--font-mono)" }}>
              {isGuest ? (
                effJoin ? (
                  <>
                    Tenure <TenureLabel joinDate={effJoin} endDate={member.leftDate || null} />
                  </>
                ) : (
                  "Active member"
                )
              ) : (
                <>
                  {member.gameId ? `ID ${member.gameId}` : "No Game ID"}
                  {effJoin ? (
                    <>
                      {" · Tenure "}
                      <TenureLabel joinDate={effJoin} endDate={member.leftDate || null} />
                    </>
                  ) : null}
                </>
              )}
            </div>
          </div>
          <button className="wsc-btn wsc-btn-icon" onClick={onClose} aria-label="Close drawer">
            <X size={14} />
          </button>
        </div>

        {!isGuest && (
          <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
          <button
            className="wsc-btn wsc-btn-sm wsc-btn-primary"
            onClick={() => {
              onClose();
              onEditRoster(member);
            }}
          >
            <Pencil size={12} /> Edit Roster
          </button>
          <button
            className="wsc-btn wsc-btn-sm"
            onClick={() => {
              onClose();
              onEditGrowth(member.id);
            }}
          >
            <TrendingUp size={12} /> Edit Player Data
          </button>
          {member.gameId && /^\d+$/.test(member.gameId) && (
            <button
              className="wsc-btn wsc-btn-sm"
              disabled={refreshingSingle}
              onClick={refreshPlayerGear}
              title="Refresh live Hero Gear, Chief Gear, Charms & coords (2 API req)"
            >
              <RefreshCw size={12} className={refreshingSingle ? "wsc-spin" : ""} />{" "}
              {refreshingSingle ? "Syncing…" : "Live Gear"}
            </button>
          )}
          </div>
        )}

        <div className="wsc-grid" style={{ gridTemplateColumns: "1fr 1fr", marginBottom: 14 }}>
          <div className="wsc-class-block" style={{ margin: 0 }}>
            <div className="wsc-stat-label" style={{ marginBottom: 4 }}>Power</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 19, fontWeight: 700, color: "var(--white)" }}>
              {profile?.power ? fmtPower(profile.power) : "—"}
            </div>
            <div style={{ fontSize: 11, color: "var(--steel-dim)", marginTop: 2 }}>
              Furnace: <b style={{ color: "var(--frost)" }}>{profile?.furnaceLevel || "—"}</b>
            </div>
          </div>
          <div className="wsc-class-block" style={{ margin: 0 }}>
            <div className="wsc-stat-label" style={{ marginBottom: 4 }}>Labyrinth</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 19, fontWeight: 700, color: "var(--frost)" }}>
              {lab ? `#${lab.rank}` : "—"}
            </div>
            <div style={{ fontSize: 11, color: "var(--steel-dim)", marginTop: 2 }}>
              {lab ? `Score ${fmtNum(lab.score)}` : "Not synced"}
            </div>
          </div>
        </div>

        {!isGuest && ((combat?.mapX != null && combat?.mapY != null) || isShielded || isBurning) ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
              padding: "8px 11px",
              borderRadius: 9,
              background: "var(--surface-sub)",
              border: "1px solid var(--border-soft)",
              marginBottom: 12,
              fontSize: 12,
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-mono)" }}>
              <MapPin size={12} color="var(--frost)" />
              {combat?.mapX != null && combat?.mapY != null ? `X:${combat.mapX} Y:${combat.mapY}` : "No live coords"}
            </span>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {isShielded && (
                <span className="wsc-pill" style={{ background: "rgba(111, 203, 234, 0.16)", color: "var(--frost)", fontSize: 10.5 }}>
                  <Shield size={10} /> Shielded
                </span>
              )}
              {isBurning && (
                <span className="wsc-pill" style={{ background: "rgba(236, 104, 91, 0.18)", color: "var(--danger)", fontSize: 10.5 }}>
                  <Flame size={10} /> Burning
                </span>
              )}
              {combat?.syncedAt && (
                <span style={{ fontSize: 10.5, color: "var(--steel-dim)" }}>
                  {formatAgeLabel(Date.parse(combat.syncedAt))}
                </span>
              )}
            </div>
          </div>
        ) : null}

        <div className="wsc-class-block">
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
            <Shield size={13} color="var(--frost)" />
            <div className="wsc-class-title" style={{ margin: 0 }}>
              {isGuest ? "Roles & Search Tags" : "Roles, Tags & Notes"}
            </div>
          </div>
          <div style={{ marginBottom: (member.aliases || []).length > 0 || !isGuest ? 8 : 0 }}>
            <RoleBadge label={member.customRole} />
          </div>
          {(member.aliases || []).length > 0 && (
            <div style={{ fontSize: 12, color: "var(--steel)", marginBottom: isGuest ? 0 : 6 }}>
              <span style={{ color: "var(--steel-dim)" }}>Search tags: </span>
              {member.aliases.join(", ")}
            </div>
          )}
          {!isGuest && (
            <div style={{ fontSize: 12.5, color: "var(--steel-dim)", lineHeight: 1.45 }}>
              {member.notes || "No officer notes."}
            </div>
          )}
        </div>

        <div className="wsc-class-block">
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
            <Swords size={13} color="var(--frost)" />
            <div className="wsc-class-title" style={{ margin: 0 }}>Troop Progression</div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {CLASSES.map((c) => {
              const cls = profile?.classes?.[c.key];
              return (
                <div
                  key={c.key}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "var(--surface-sub)",
                    border: "1px solid var(--border-soft)",
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: CLASS_COLORS[c.key], marginBottom: 4 }}>
                    {c.label}
                  </div>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, color: "var(--white)" }}>
                    {tierLabel(cls)}
                  </div>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 11.5, color: "var(--steel-dim)" }}>
                    {fcLabel(cls)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Combat Power Breakdown, Hero Gear & Chief Gear (lazy-loaded, officers only) */}
        {!isGuest && (
        <div className="wsc-class-block">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Sparkles size={13} color="var(--frost)" />
              <div className="wsc-class-title" style={{ margin: 0 }}>Combat Power, Heroes &amp; Gear</div>
            </div>
            {combatPowerTotal > 0 && (
              <span
                style={{ fontSize: 11.5, fontFamily: "var(--font-mono)", color: "var(--frost)", fontWeight: 700 }}
                title="Power without troops (matches Whiteout Stats 1:1)"
              >
                {fmtPower(combatPowerTotal)} no troops
              </span>
            )}
          </div>

          {combatErr && (
            <div style={{ fontSize: 11.5, color: "var(--danger)", marginBottom: 8 }}>{combatErr}</div>
          )}

          {combatLoading ? (
            <div style={{ fontSize: 12, color: "var(--steel-dim)" }}>Loading synced gear…</div>
          ) : !combat || (!hasAnyStat && heroes.length === 0 && chiefGearItems.length === 0 && !combat.chiefGear?.hidden) ? (
            <div style={{ fontSize: 12, color: "var(--steel-dim)" }}>
              No live gear data yet. Use <b>Game Sync</b> in Player Data or click <b>Live Gear</b> above.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {hasAnyStat && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(92px, 1fr))", gap: 6 }}>
                  {statTiles.map((st) => {
                    const raw = ps[st.key];
                    const val = raw?.value ?? (typeof raw === "number" ? raw : null);
                    const rk = raw?.rank ?? null;
                    return (
                      <div
                        key={st.key}
                        style={{
                          padding: "7px 8px",
                          borderRadius: 8,
                          background: "var(--surface-sub)",
                          border: "1px solid var(--border-soft)",
                        }}
                      >
                        <div style={{ fontSize: 10, color: "var(--steel-dim)", textTransform: "uppercase" }}>
                          {st.label}
                        </div>
                        <div style={{ fontSize: 12.5, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--white)" }}>
                          {val ? fmtPower(val) : "—"}
                        </div>
                        {rk ? (
                          <div style={{ fontSize: 10, fontFamily: "var(--font-mono)", color: "var(--frost)" }}>
                            #{rk} state
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}

              {growthDelta && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 8,
                    padding: "7px 10px",
                    borderRadius: 8,
                    background: "var(--surface-sub)",
                    border: "1px solid var(--border-soft)",
                    fontSize: 11.5,
                  }}
                >
                  <span style={{ color: "var(--steel-dim)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <TrendingUp size={12} color="var(--success)" />
                    Since {fmtDate(growthDelta.fromDate)}
                  </span>
                  <div style={{ display: "flex", gap: 10, fontFamily: "var(--font-mono)", flexWrap: "wrap" }}>
                    <span style={{ color: growthDelta.cpDelta > 0 ? "var(--success)" : growthDelta.cpDelta < 0 ? "var(--danger)" : "var(--steel-dim)" }}>
                      {growthDelta.cpDelta >= 0 ? "+" : ""}{fmtPower(growthDelta.cpDelta)} combat
                    </span>
                    <span style={{ color: growthDelta.killsDelta > 0 ? "var(--amber)" : "var(--steel-dim)" }}>
                      {growthDelta.killsDelta >= 0 ? "+" : ""}{fmtPower(growthDelta.killsDelta)} kills
                    </span>
                  </div>
                </div>
              )}

              {heroes.length > 0 && (
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--steel-dim)", textTransform: "uppercase", marginBottom: 6 }}>
                    Arena Heroes &amp; Gear
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {heroes.slice(0, 5).map((h, idx) => (
                      <div
                        key={h.id || `${h.name}-${idx}`}
                        style={{
                          padding: "7px 9px",
                          borderRadius: 8,
                          background: "var(--surface-sub)",
                          border: "1px solid var(--border-soft)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 4 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--white)" }}>
                            {h.name}{" "}
                            <span style={{ color: "var(--amber)", fontSize: 11, fontFamily: "var(--font-mono)" }}>
                              {h.stars ? `${h.stars}★` : ""}
                            </span>
                          </span>
                          {h.exclusive_gear_level ? (
                            <span
                              style={{
                                fontSize: 10,
                                fontFamily: "var(--font-mono)",
                                color: "var(--frost)",
                                background: "var(--accent-soft)",
                                padding: "1px 6px",
                                borderRadius: 5,
                              }}
                            >
                              Widget +{h.exclusive_gear_level}
                            </span>
                          ) : null}
                        </div>
                        {Array.isArray(h.gear) && h.gear.length > 0 && (
                          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                            {h.gear.map((g, gi) => {
                              const slotMeta = wosHeroGearSlot(g.slot, g.name);
                              const gs = getHeroGearStyle(g);
                              return (
                                <span
                                  key={g.eid || `${g.slot}-${gi}`}
                                  title={`${slotMeta.label} · ${gs.bracket} · Enhancement +${gs.level}${g.refine_level ? ` · Mastery Lv.${g.refine_level}` : ""}${h.exclusive_gear_level ? ` · Widget +${h.exclusive_gear_level}` : ""}`}
                                  style={{
                                    fontSize: 10,
                                    fontFamily: "var(--font-mono)",
                                    fontWeight: gs.isMax ? 700 : 600,
                                    padding: "1px 6px",
                                    borderRadius: 4,
                                    border: `1px solid ${gs.border}`,
                                    color: gs.color,
                                    background: gs.bg,
                                  }}
                                >
                                  {slotMeta.short} +{gs.level}
                                  {g.refine_level ? ` M${g.refine_level}` : ""}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(chiefGearItems.length > 0 || combat?.chiefGear?.hidden) && (
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--steel-dim)", textTransform: "uppercase", marginBottom: 5 }}>
                    Chief Gear &amp; Charms
                  </div>
                  {combat.chiefGear?.hidden ? (
                    <div style={{ fontSize: 11.5, color: "var(--steel-dim)", fontStyle: "italic" }}>
                      Chief gear hidden in-game — exact totals are shown in Combat Power above.
                    </div>
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                      {chiefGearItems.map((it, idx) => (
                        <div
                          key={it.equipid || `${it.slot}-${idx}`}
                          style={{
                            padding: "5px 8px",
                            borderRadius: 7,
                            background: "var(--surface-sub)",
                            border: "1px solid var(--border-soft)",
                            fontSize: 11,
                          }}
                        >
                          <div style={{ color: "var(--white)", fontWeight: 600 }}>
                            {wosChiefGearSlot(it.slot)}{" "}
                            <span style={{ color: "var(--steel-dim)", fontFamily: "var(--font-mono)" }}>
                              {formatChiefGearTier(it.tier, it.star)}
                            </span>
                          </div>
                          {Array.isArray(it.gems) && it.gems.length > 0 && (
                            <div style={{ fontSize: 10, color: "var(--frost)", fontFamily: "var(--font-mono)" }}>
                              {it.gems.length} charm{it.gems.length !== 1 ? "s" : ""}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        )}

        <div className="wsc-class-block">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <CalendarDays size={13} color="var(--frost)" />
              <div className="wsc-class-title" style={{ margin: 0 }}>
                {isGuest ? "Event History" : "Attendance & Reliability"}
              </div>
            </div>
            {!isGuest && rel?.trendVisible && (
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
                <span style={{ color: rel.flagged ? "var(--danger)" : "var(--steel)" }}>
                  {Math.round(rel.recent.rate * 100)}%
                </span>{" "}
                <TrendMark trend={rel.trend} />
              </span>
            )}
          </div>
          {!isGuest && rel && breakdownParts(rel.recent).length > 0 && (
            <div style={{ fontSize: 12, color: rel.flagged ? "var(--danger)" : "var(--amber)", marginBottom: 8 }}>
              Recent: {breakdownParts(rel.recent).join(" · ")}
            </div>
          )}
          {history.length === 0 ? (
            <div style={{ fontSize: 12.5, color: "var(--steel-dim)" }}>No event history logged yet.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {history.map(({ p, ev }) => (
                <div
                  key={p.id || `${ev.id}-${member.id}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    padding: "7px 9px",
                    borderRadius: 8,
                    background: "var(--surface-sub)",
                    border: "1px solid var(--border-soft)",
                    fontSize: 12,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: "var(--white)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {displayEventLabel(ev.name)}
                      {ev.session ? ` · ${ev.session}` : ""}
                    </div>
                    <div style={{ color: "var(--steel-dim)", fontSize: 11 }}>
                      {fmtDate(ev.date)}
                      {!isGuest && p.note ? ` · ${p.note}` : ""}
                    </div>
                  </div>
                  <span
                    className="wsc-pill"
                    style={{
                      background: p.attended ? "rgba(85, 201, 142, 0.16)" : "rgba(236, 104, 91, 0.16)",
                      color: p.attended ? "var(--success)" : "var(--danger)",
                      fontSize: 10.5,
                    }}
                  >
                    {p.attended ? DURATION_LABELS[p.durationStatus || "full"] : p.role === "sub" ? "Sub · Off" : "No-show"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
