import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, LogIn, LogOut, Moon, Plus, Search, Settings, Snowflake, Sun, Trophy, Upload, Zap } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import Login from "./Login.jsx";
import "./styles/theme.css";

import { CombatPowerContext, LabyrinthContext, ReliabilityContext } from "./context/AppContexts.jsx";
import { daysAgo, detectLegion, fmtDate, planTypeOf, todayStr, uid } from "./lib/formatters.js";
import { computeReliability } from "./lib/reliability.js";
import { allSeatedMemberIds, carryOverFoundryMeta } from "./lib/seats.js";
import { computeLabyrinthRanks } from "./lib/trackerParser.js";
import { computeCombatPower, decodeFurnaceLevel, invokeWosSync } from "./lib/wosSync.js";
import { buildWeeklySnapshotRow, mergeExternalRoster } from "./lib/wosGear.js";
import {
  bearMapToRow,
  bearProfileToRow,
  canyonToRow,
  customToRow,
  eventToRow,
  fetchAllCombatStats,
  fetchAllData,
  fetchBearData,
  fetchGrowthSnapshots,
  fetchGuestSnapshot,
  fetchLiveHiveRows,
  foundryToRow,
  growthToRow,
  memberToRow,
  partToRow,
  rowToBearMap,
  rowToBearProfile,
  rowToCanyon,
  rowToCustom,
  rowToEvent,
  rowToFoundry,
  rowToGrowth,
  rowToMember,
  rowToPart,
  runTrackerImport,
  runTrackerUndo,
  runWosSyncApply,
  runWosSyncUndo,
  upsertGrowthSnapshot,
} from "./lib/supabaseApi.js";
import {
  exportCanyonTemplate,
  exportCustomExcel,
  exportFoundryTemplate,
  exportFullExcel,
  exportSummaryExcel,
} from "./lib/excelExports.js";
import { exportBackupJson, exportExtrasCsv, exportRosterCsv, importBackupJson } from "./lib/backup.js";
import { exportCanyonPng, exportFoundryPng } from "./lib/pngExports.js";

import { BottomNav, Sidebar } from "./components/common/Navigation.jsx";
import { MemberDrawer } from "./components/common/MemberDrawer.jsx";
import { DiscordPushModal } from "./components/common/DiscordPushModal.jsx";
import { QuickSearchModal } from "./components/common/QuickSearchModal.jsx";
import { ActionMenu, ToastStack } from "./components/common/UI.jsx";
import { Dashboard } from "./components/dashboard/Dashboard.jsx";
import { LeaversTab, MemberModal, RosterTab } from "./components/roster/RosterTab.jsx";
import { GrowthTab, LogGrowthModal, TrackerImportModal } from "./components/growth/GrowthTab.jsx";
import { WosSyncModal } from "./components/growth/WosSyncModal.jsx";
import { EventDetail, EventModal, EventsTab } from "./components/events/EventsTab.jsx";
import { AssignmentsTab } from "./components/assignments/AssignmentsTab.jsx";
import { ConfigModal } from "./components/settings/ConfigModal.jsx";

const BearMapTab = lazy(() => import("./components/bearmap/BearMapTab.jsx"));
const EventScoresModal = lazy(() => import("./components/events/EventScoresModal.jsx"));
const BotExtrasTab = lazy(() => import("./components/roster/BotExtrasTab.jsx"));

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = checking, null = signed out
  const [guestMode, setGuestMode] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("guest") === "1") {
        window.sessionStorage.setItem("wsc_guest", "1");
        return true;
      }
      return window.sessionStorage.getItem("wsc_guest") === "1";
    } catch {
      return false;
    }
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState("dashboard");
  const [config, setConfig] = useState({
    allianceName: "",
    leaderName: "",
    inactivityDays: 10,
    leaverRetentionDays: 90,
    rankLabels: {},
    discordWebhooks: [],
    wosApiConfig: {},
  });
  const [members, setMembers] = useState([]);
  const [growth, setGrowth] = useState([]);
  const [events, setEvents] = useState([]);
  const [participation, setParticipation] = useState([]);
  const [canyonAssignments, setCanyonAssignments] = useState([]);
  const [foundryAssignments, setFoundryAssignments] = useState([]);
  const [customAssignments, setCustomAssignments] = useState([]);
  const [bearMaps, setBearMaps] = useState(null); // null = not fetched yet (loaded lazily on tab open)
  const [bearProfiles, setBearProfiles] = useState(null);
  const [liveHiveRows, setLiveHiveRows] = useState([]);
  const [combatStats, setCombatStats] = useState([]);
  const [combatStatsLoading, setCombatStatsLoading] = useState(false);
  const [growthSnapshots, setGrowthSnapshots] = useState([]);
  const [capturingSnapshot, setCapturingSnapshot] = useState(false);
  const [bearLoading, setBearLoading] = useState(false);
  const bearLoadedRef = useRef(false);
  const bearFetchInFlightRef = useRef(false);
  const combatLoadedRef = useRef(false);
  const combatFetchInFlightRef = useRef(false);

  const [showConfig, setShowConfig] = useState(false);
  const [configSection, setConfigSection] = useState("general");
  const [discordPushPayload, setDiscordPushPayload] = useState(null);
  const [memberModal, setMemberModal] = useState(null);
  const [showAddMember, setShowAddMember] = useState(false);
  const [showLogGrowth, setShowLogGrowth] = useState(false);
  const [showAddEvent, setShowAddEvent] = useState(false);
  const [openEvent, setOpenEvent] = useState(null);
  const [openPlanRequest, setOpenPlanRequest] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [showWosSync, setShowWosSync] = useState(false);
  const [showEventScores, setShowEventScores] = useState(false);
  const [checkingLeavers, setCheckingLeavers] = useState(false);
  const [growthPreset, setGrowthPreset] = useState(null);
  const [inspectMember, setInspectMember] = useState(null);
  const [showQuickSearch, setShowQuickSearch] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem("wsc_sidebar_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [theme, setTheme] = useState(() => {
    try {
      return document.documentElement.dataset.theme === "day" || window.localStorage.getItem("wsc_theme") === "day"
        ? "day"
        : "dark";
    } catch {
      return "dark";
    }
  });
  const [toasts, setToasts] = useState([]);
  const lastFetchedRef = useRef(0);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "day" ? "dark" : "day"));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("wsc_theme", theme);
    } catch {
      // ignore storage failures
    }
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute("content", theme === "day" ? "light" : "dark");
  }, [theme]);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("wsc_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // ignore storage failures
      }
      return next;
    });
  }, []);

  const dismissToast = useCallback((id) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);
  const notify = useCallback((message, tone = "info") => {
    const id = uid();
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), tone === "error" ? 6000 : 3500);
  }, []);

  const openGrowthFor = useCallback((memberId) => {
    setGrowthPreset(memberId);
    setShowLogGrowth(true);
  }, []);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id || null;
  const isSignedOut = session === null;
  const isGuest = isSignedOut && guestMode;

  const enterGuestMode = useCallback(() => {
    try {
      window.sessionStorage.setItem("wsc_guest", "1");
    } catch {
      // ignore storage errors
    }
    setTab("dashboard");
    setGuestMode(true);
  }, []);

  const exitGuestMode = useCallback(() => {
    try {
      window.sessionStorage.removeItem("wsc_guest");
      const url = new URL(window.location.href);
      if (url.searchParams.has("guest")) {
        url.searchParams.delete("guest");
        window.history.replaceState({}, "", url.toString());
      }
    } catch {
      // ignore storage/history errors
    }
    setGuestMode(false);
    setInspectMember(null);
    setOpenEvent(null);
  }, []);

  const loadGuest = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setLoadError("");
    }
    try {
      const snap = await fetchGuestSnapshot();
      setConfig(snap.config);
      setMembers(snap.members);
      setGrowth(snap.growth);
      setEvents(snap.events);
      setParticipation(snap.participation);
      setCanyonAssignments([]);
      setFoundryAssignments([]);
      setCustomAssignments([]);
      setLiveHiveRows(snap.liveHiveRows);
      setCombatStats([]);
      setGrowthSnapshots([]);
      setBearMaps(snap.bearMaps);
      setBearProfiles([]);
      bearLoadedRef.current = true;
      lastFetchedRef.current = Date.now();
    } catch (err) {
      console.error("Failed to load guest snapshot:", err);
      if (!silent) setLoadError(err?.message || "Failed to load guest preview. Please try again.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setLoadError("");
    }
    try {
      const [data, hive, snaps] = await Promise.all([
        fetchAllData(),
        fetchLiveHiveRows().catch(() => []),
        fetchGrowthSnapshots().catch(() => []),
      ]);
      setLiveHiveRows(hive);
      setGrowthSnapshots(snaps);
      const retention = data.config.leaverRetentionDays ?? 90;
      const purgedIds = data.members
        .filter((m) => m.status === "left" && daysAgo(m.leftDate) > retention)
        .map((m) => m.id);
      let finalMembers = data.members;
      let finalGrowth = data.growth;
      let finalPart = data.participation;
      if (purgedIds.length > 0) {
        await supabase.from("members").delete().in("id", purgedIds);
        finalMembers = data.members.filter((m) => !purgedIds.includes(m.id));
        finalGrowth = data.growth.filter((g) => !purgedIds.includes(g.memberId));
        finalPart = data.participation.filter((p) => !purgedIds.includes(p.memberId));
      }
      setConfig(data.config);
      setMembers(finalMembers);
      setGrowth(finalGrowth);
      setEvents(data.events);
      setParticipation(finalPart);
      setCanyonAssignments(data.canyonAssignments);
      setFoundryAssignments(data.foundryAssignments);
      setCustomAssignments(data.customAssignments);
      if (bearLoadedRef.current) {
        try {
          const freshBear = await fetchBearData();
          setBearMaps(freshBear.bearMaps);
          setBearProfiles(freshBear.bearProfiles);
        } catch (bearErr) {
          console.error("Failed to refresh bear data:", bearErr);
        }
      }
      lastFetchedRef.current = Date.now();
      return true;
    } catch (err) {
      console.error("Failed to load alliance data:", err);
      if (!silent) setLoadError(err?.message || "Failed to load data. Check your connection and try refreshing.");
      else notify(`Couldn't refresh data: ${err?.message || "network error"}`, "error");
      return false;
    } finally {
      if (!silent) setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        window.dispatchEvent(new Event("resize"));
        if (lastFetchedRef.current && Date.now() - lastFetchedRef.current > 5 * 60 * 1000) {
          if (userId) loadAll({ silent: true });
          else if (isGuest) loadGuest({ silent: true });
        }
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [userId, isGuest, loadAll, loadGuest]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (!userId && !isGuest) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowQuickSearch((v) => !v);
        return;
      }
      if (e.key === "[" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const el = e.target;
        const tag = el?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) return;
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [userId, isGuest, toggleSidebar]);

  useEffect(() => {
    if (userId) return;
    setBearMaps(null);
    setBearProfiles(null);
    setLiveHiveRows([]);
    setCombatStats([]);
    setGrowthSnapshots([]);
    combatLoadedRef.current = false;
    combatFetchInFlightRef.current = false;
    bearLoadedRef.current = false;
    bearFetchInFlightRef.current = false;
  }, [userId]);

  useEffect(() => {
    if (userId) {
      try {
        window.sessionStorage.removeItem("wsc_guest");
      } catch {
        // ignore
      }
      setGuestMode(false);
      loadAll({ silent: false });
    } else if (isSignedOut && guestMode) {
      loadGuest();
    }
  }, [userId, isSignedOut, guestMode, loadAll, loadGuest]);

  // Keep Guest users out of officer-only tabs
  useEffect(() => {
    if (isGuest && (tab === "assignments" || tab === "leavers")) {
      setTab("dashboard");
    }
  }, [isGuest, tab]);

  // Lazy-load Bear Maps & Bear Profiles on Dashboard (for Live Hive mini-map) or Bear Map tab
  useEffect(() => {
    if (!userId || (tab !== "bearmap" && tab !== "dashboard") || bearLoadedRef.current || bearFetchInFlightRef.current) return;
    bearFetchInFlightRef.current = true;
    setBearLoading(true);
    fetchBearData()
      .then((res) => {
        bearLoadedRef.current = true;
        setBearMaps(res.bearMaps);
        setBearProfiles(res.bearProfiles);
      })
      .catch((err) => {
        console.error("Failed to load bear maps:", err);
        notify(`Couldn't load Bear Maps: ${err?.message || "network error"}`, "error");
        setBearMaps([]);
        setBearProfiles([]);
      })
      .finally(() => {
        bearFetchInFlightRef.current = false;
        setBearLoading(false);
      });
  }, [userId, tab, notify]);

  // Lazy-load full combat stats & hero gear for officer Rally-Lead card on Dashboard
  useEffect(() => {
    if (!userId || tab !== "dashboard" || combatLoadedRef.current || combatFetchInFlightRef.current) return;
    combatFetchInFlightRef.current = true;
    setCombatStatsLoading(true);
    fetchAllCombatStats()
      .then((rows) => {
        combatLoadedRef.current = true;
        setCombatStats(rows || []);
      })
      .catch(() => {
        setCombatStats([]);
      })
      .finally(() => {
        combatFetchInFlightRef.current = false;
        setCombatStatsLoading(false);
      });
  }, [userId, tab]);

  const reliability = useMemo(() => computeReliability(participation, events, todayStr()), [participation, events]);
  const labyrinthRanks = useMemo(() => computeLabyrinthRanks(growth, members), [growth, members]);
  const combatPowerMap = useMemo(() => {
    if (isGuest) return {};
    const map = {};
    (liveHiveRows || []).forEach((r) => {
      const cp = computeCombatPower(r.powerStats);
      if (cp > 0) map[r.memberId] = cp;
    });
    return map;
  }, [liveHiveRows, isGuest]);

  const lastActivityByMember = useMemo(() => {
    const map = {};
    members.forEach((m) => {
      map[m.id] = null;
    });
    const consider = (memberId, date) => {
      if (!date) return;
      if (!map[memberId] || date > map[memberId]) map[memberId] = date;
    };
    growth.forEach((g) => consider(g.memberId, g.updatedDate));
    participation.forEach((p) => {
      if (!p.attended) return;
      const ev = events.find((e) => e.id === p.eventId);
      if (ev) consider(p.memberId, ev.date);
    });
    return map;
  }, [members, growth, participation, events]);

  const saveConfig = useCallback(
    async (next) => {
      const prev = config;
      setConfig(next);
      setShowConfig(false);
      const { error } = await supabase
        .from("settings")
        .update({
          alliance_name: next.allianceName,
          leader_name: next.leaderName,
          inactivity_days: next.inactivityDays,
          leaver_retention_days: next.leaverRetentionDays,
          rank_labels: next.rankLabels || {},
          discord_webhooks: Array.isArray(next.discordWebhooks) ? next.discordWebhooks : [],
          wos_api_config: next.wosApiConfig && typeof next.wosApiConfig === "object" ? next.wosApiConfig : {},
        })
        .eq("id", 1);
      if (error) {
        console.error("Failed to save settings:", error);
        setConfig(prev);
        notify(`Couldn't save settings: ${error.message}`, "error");
      } else {
        notify("Alliance settings saved.", "ok");
      }
    },
    [config, notify]
  );

  const saveMember = useCallback(
    async (m) => {
      if (memberModal) {
        const { data, error } = await supabase
          .from("members")
          .update(memberToRow(m))
          .eq("id", m.id)
          .select()
          .single();
        if (error) {
          console.error("Failed to update member:", error);
          notify(`Couldn't save member: ${error.message}`, "error");
          return;
        }
        const saved = data ? rowToMember(data) : m;
        setMembers((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...saved } : x)));
        notify(`Saved ${saved.name}.`, "ok");
      } else {
        const { data, error } = await supabase.from("members").insert(memberToRow(m)).select().single();
        if (error || !data) {
          console.error("Failed to add member:", error);
          notify(`Couldn't add member: ${error?.message || "unknown error"}`, "error");
          return;
        }
        setMembers((prev) => [...prev, rowToMember(data)]);
        notify(`Added ${data.name}.`, "ok");
      }
      setMemberModal(null);
      setShowAddMember(false);
    },
    [memberModal, notify]
  );

  const deleteMember = useCallback(
    async (id) => {
      const { error } = await supabase.from("members").delete().eq("id", id);
      if (error) {
        console.error("Failed to delete member:", error);
        notify(`Couldn't delete member: ${error.message}`, "error");
        return;
      }
      setMembers((prev) => prev.filter((m) => m.id !== id));
      setGrowth((prev) => prev.filter((g) => g.memberId !== id));
      setParticipation((prev) => prev.filter((p) => p.memberId !== id));
      setMemberModal(null);
      notify("Member deleted.", "ok");
    },
    [notify]
  );

  const reactivateMember = useCallback(
    async (m) => {
      const { error } = await supabase.from("members").update({ status: "active", left_date: null }).eq("id", m.id);
      if (error) {
        console.error("Failed to reactivate member:", error);
        notify(`Couldn't reactivate ${m.name}: ${error.message}`, "error");
        return;
      }
      setMembers((prev) => prev.map((x) => (x.id === m.id ? { ...x, status: "active", leftDate: "" } : x)));
      notify(`Reactivated ${m.name}.`, "ok");
    },
    [notify]
  );

  const bulkMarkLeft = useCallback(
    async (ids, leftDate) => {
      const { error } = await supabase.from("members").update({ status: "left", left_date: leftDate }).in("id", ids);
      if (error) {
        console.error("Failed to mark members as left:", error);
        notify(`Couldn't mark members as left: ${error.message}`, "error");
        return;
      }
      setMembers((prev) => prev.map((m) => (ids.includes(m.id) ? { ...m, status: "left", leftDate } : m)));
      notify(`Marked ${ids.length} member${ids.length !== 1 ? "s" : ""} as left.`, "ok");
    },
    [notify]
  );

  const saveGrowth = useCallback(
    async (profile) => {
      const { data, error } = await supabase
        .from("growth")
        .upsert(growthToRow(profile), { onConflict: "member_id" })
        .select()
        .single();
      if (error) {
        console.error("Failed to save player data:", error);
        notify(`Couldn't save player data: ${error.message}`, "error");
        return;
      }
      const saved = data ? rowToGrowth(data) : profile;
      setGrowth((prev) =>
        prev.some((g) => g.memberId === saved.memberId)
          ? prev.map((g) => (g.memberId === saved.memberId ? saved : g))
          : [...prev, saved]
      );
      setShowLogGrowth(false);
      notify("Player data saved.", "ok");
    },
    [notify]
  );

  const applyTrackerImport = useCallback(
    async (plan) => {
      try {
        const { out, snapshot } = await runTrackerImport(supabase, plan, { members, growth, today: todayStr() });
        setMembers((prev) => [
          ...prev.map((m) => (out.memberPatches[m.id] ? { ...m, ...out.memberPatches[m.id] } : m)),
          ...out.newMembers,
        ]);
        setGrowth((prev) => {
          const map = new Map(prev.map((g) => [g.memberId, g]));
          out.growthRows.forEach((g) => map.set(g.memberId, g));
          return [...map.values()];
        });
        return {
          ok: true,
          snapshot,
          summary: {
            updated: plan.growth.length,
            added: plan.newMembers.length,
            rankChanges: plan.rankChanges,
            renames: plan.renames,
            aliasAdds: plan.aliasAdds,
          },
        };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
    [members, growth]
  );

  const undoTrackerImport = useCallback(async (snapshot) => {
    try {
      const res = await runTrackerUndo(supabase, snapshot);
      const removed = new Set(res.removedMemberIds);
      const cleared = new Set(res.clearedGrowthFor);
      setMembers((prev) =>
        prev
          .filter((m) => !removed.has(m.id))
          .map((m) => (res.memberPatches[m.id] ? { ...m, ...res.memberPatches[m.id] } : m))
      );
      setGrowth((prev) => {
        const map = new Map(
          prev.filter((g) => !removed.has(g.memberId) && !cleared.has(g.memberId)).map((g) => [g.memberId, g])
        );
        res.restoredGrowth.forEach((g) => map.set(g.memberId, g));
        return [...map.values()];
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }, []);

  const addEvent = useCallback(
    async (ev) => {
      const { data, error } = await supabase.from("events").insert(eventToRow(ev)).select().single();
      if (error || !data) {
        console.error("Failed to create event:", error);
        notify(`Couldn't create event: ${error?.message || "unknown error"}`, "error");
        return;
      }
      setEvents((prev) => [rowToEvent(data), ...prev]);
      setShowAddEvent(false);
      notify(`Created event "${data.name}".`, "ok");
    },
    [notify]
  );

  const deleteEvent = useCallback(
    async (id) => {
      const { error } = await supabase.from("events").delete().eq("id", id);
      if (error) {
        console.error("Failed to delete event:", error);
        notify(`Couldn't delete event: ${error.message}`, "error");
        return;
      }
      setEvents((prev) => prev.filter((e) => e.id !== id));
      setParticipation((prev) => prev.filter((p) => p.eventId !== id));
      setOpenEvent(null);
      notify("Event deleted.", "ok");
    },
    [notify]
  );

  const linkEventToPlan = useCallback(
    async (eventId, linkedType, planId) => {
      const { error } = await supabase
        .from("events")
        .update({ linked_type: linkedType, linked_id: planId })
        .eq("id", eventId);
      if (error) {
        notify(`Plan created, but linking it to the event failed: ${error.message}`, "error");
        return;
      }
      setEvents((prev) => prev.map((e) => (e.id === eventId ? { ...e, linkedType, linkedId: planId } : e)));
    },
    [notify]
  );

  const createCanyonAssignment = useCallback(
    async (a, eventId) => {
      const { data, error } = await supabase.from("canyon_assignments").insert(canyonToRow(a)).select().single();
      if (error || !data) {
        notify(`Couldn't create plan: ${error?.message || "unknown error"}`, "error");
        return null;
      }
      const saved = rowToCanyon(data);
      setCanyonAssignments((prev) => [saved, ...prev]);
      if (eventId) await linkEventToPlan(eventId, "canyon", saved.id);
      notify(`Created "${saved.name}".`, "ok");
      return saved;
    },
    [linkEventToPlan, notify]
  );

  const changeCanyonSeats = useCallback(
    async (id, seats) => {
      let prevSeats = null;
      setCanyonAssignments((prev) =>
        prev.map((a) => {
          if (a.id === id) {
            prevSeats = a.seats;
            return { ...a, seats };
          }
          return a;
        })
      );
      const { error } = await supabase.from("canyon_assignments").update({ seats }).eq("id", id);
      if (error) {
        console.error("Failed to save canyon seat change:", error);
        if (prevSeats !== null) {
          setCanyonAssignments((prev) => prev.map((a) => (a.id === id ? { ...a, seats: prevSeats } : a)));
        }
        notify(`Couldn't save seat change: ${error.message}`, "error");
      }
    },
    [notify]
  );

  const deleteCanyonAssignment = useCallback(
    async (id) => {
      const { error } = await supabase.from("canyon_assignments").delete().eq("id", id);
      if (error) {
        console.error("Failed to delete canyon plan:", error);
        notify(`Couldn't delete plan: ${error.message}`, "error");
        return;
      }
      await supabase.from("events").update({ linked_type: null, linked_id: null }).eq("linked_type", "canyon").eq("linked_id", id);
      setCanyonAssignments((prev) => prev.filter((a) => a.id !== id));
      setEvents((prev) => prev.map((e) => (e.linkedType === "canyon" && e.linkedId === id ? { ...e, linkedType: "", linkedId: "" } : e)));
      notify("Plan deleted.", "ok");
    },
    [notify]
  );

  const exportCanyonAssignment = useCallback(
    async (assignment) => {
      try {
        await exportCanyonTemplate(assignment, members);
        notify("Canyon Excel exported.", "ok");
      } catch (err) {
        console.error("Canyon export failed:", err);
        notify(`Couldn't export Canyon plan: ${err.message}`, "error");
      }
    },
    [members, notify]
  );

  const exportCanyonImage = useCallback(
    async (assignment) => {
      try {
        await exportCanyonPng(assignment, members, config.allianceName);
        notify("Canyon PNG graphic downloaded.", "ok");
      } catch (err) {
        console.error("Canyon PNG export failed:", err);
        notify(`Couldn't export PNG: ${err.message}`, "error");
      }
    },
    [members, config.allianceName, notify]
  );

  const createFoundryAssignment = useCallback(
    async (a, eventId) => {
      const { data, error } = await supabase.from("foundry_assignments").insert(foundryToRow(a)).select().single();
      if (error || !data) {
        notify(`Couldn't create plan: ${error?.message || "unknown error"}`, "error");
        return null;
      }
      const saved = rowToFoundry(data);
      setFoundryAssignments((prev) => [saved, ...prev]);
      if (eventId) await linkEventToPlan(eventId, "foundry", saved.id);
      notify(`Created "${saved.name}".`, "ok");
      return saved;
    },
    [linkEventToPlan, notify]
  );

  const createPlanFromEvent = useCallback(
    async (event, legion) => {
      const type = planTypeOf(event.type);
      if (!type) return;
      const base = {
        name: `${event.type}${event.session ? ` · ${event.session}` : ""} — ${fmtDate(event.date)}`,
        date: event.date,
        seats: {},
      };
      const targetLegion = type === "foundry" ? legion || detectLegion(event.session) || "LG1" : null;
      const saved =
        type === "canyon"
          ? await createCanyonAssignment(base, event.id)
          : await createFoundryAssignment(
              {
                ...base,
                legion: targetLegion,
                seats: carryOverFoundryMeta(foundryAssignments, targetLegion),
              },
              event.id
            );
      if (!saved) return;
      setOpenEvent(null);
      setTab("assignments");
      setOpenPlanRequest({ type, id: saved.id });
    },
    [createCanyonAssignment, createFoundryAssignment, foundryAssignments]
  );

  const openPlan = useCallback((type, id) => {
    setOpenEvent(null);
    setTab("assignments");
    setOpenPlanRequest({ type, id });
  }, []);

  const changeFoundrySeats = useCallback(
    async (id, seats) => {
      let prevSeats = null;
      setFoundryAssignments((prev) =>
        prev.map((a) => {
          if (a.id === id) {
            prevSeats = a.seats;
            return { ...a, seats };
          }
          return a;
        })
      );
      const { error } = await supabase.from("foundry_assignments").update({ seats }).eq("id", id);
      if (error) {
        console.error("Failed to save foundry seat change:", error);
        if (prevSeats !== null) {
          setFoundryAssignments((prev) => prev.map((a) => (a.id === id ? { ...a, seats: prevSeats } : a)));
        }
        notify(`Couldn't save seat change: ${error.message}`, "error");
      }
    },
    [notify]
  );

  const deleteFoundryAssignment = useCallback(
    async (id) => {
      const { error } = await supabase.from("foundry_assignments").delete().eq("id", id);
      if (error) {
        console.error("Failed to delete foundry plan:", error);
        notify(`Couldn't delete plan: ${error.message}`, "error");
        return;
      }
      await supabase.from("events").update({ linked_type: null, linked_id: null }).eq("linked_type", "foundry").eq("linked_id", id);
      setFoundryAssignments((prev) => prev.filter((a) => a.id !== id));
      setEvents((prev) => prev.map((e) => (e.linkedType === "foundry" && e.linkedId === id ? { ...e, linkedType: "", linkedId: "" } : e)));
      notify("Plan deleted.", "ok");
    },
    [notify]
  );

  const exportFoundryAssignment = useCallback(
    async (assignment) => {
      try {
        await exportFoundryTemplate(assignment, members);
        notify("Foundry Excel exported.", "ok");
      } catch (err) {
        console.error("Foundry export failed:", err);
        notify(`Couldn't export Foundry plan: ${err.message}`, "error");
      }
    },
    [members, notify]
  );

  const exportFoundryImage = useCallback(
    async (assignment, themeKey = "slate") => {
      try {
        await exportFoundryPng(assignment, members, config.allianceName, themeKey);
        notify("Foundry PNG graphic downloaded.", "ok");
      } catch (err) {
        console.error("Foundry PNG export failed:", err);
        notify(`Couldn't export PNG: ${err.message}`, "error");
      }
    },
    [members, config.allianceName, notify]
  );

  const createCustomAssignment = useCallback(
    async (a) => {
      const { data, error } = await supabase.from("custom_assignments").insert(customToRow(a)).select().single();
      if (error || !data) {
        notify(`Couldn't create plan: ${error?.message || "unknown error"}`, "error");
        return;
      }
      setCustomAssignments((prev) => [rowToCustom(data), ...prev]);
      notify(`Created "${data.name}".`, "ok");
    },
    [notify]
  );

  const changeCustomTeams = useCallback(
    async (id, teams) => {
      let prevTeams = null;
      setCustomAssignments((prev) =>
        prev.map((a) => {
          if (a.id === id) {
            prevTeams = a.teams;
            return { ...a, teams };
          }
          return a;
        })
      );
      const { error } = await supabase.from("custom_assignments").update({ teams }).eq("id", id);
      if (error) {
        console.error("Failed to save custom teams:", error);
        if (prevTeams !== null) {
          setCustomAssignments((prev) => prev.map((a) => (a.id === id ? { ...a, teams: prevTeams } : a)));
        }
        notify(`Couldn't save team change: ${error.message}`, "error");
      }
    },
    [notify]
  );

  const deleteCustomAssignment = useCallback(
    async (id) => {
      const { error } = await supabase.from("custom_assignments").delete().eq("id", id);
      if (error) {
        console.error("Failed to delete custom plan:", error);
        notify(`Couldn't delete plan: ${error.message}`, "error");
        return;
      }
      setCustomAssignments((prev) => prev.filter((a) => a.id !== id));
      notify("Plan deleted.", "ok");
    },
    [notify]
  );

  const bulkDeletePlans = useCallback(
    async (items) => {
      const canyonIds = items.filter((i) => i.type === "canyon").map((i) => i.id);
      const foundryIds = items.filter((i) => i.type === "foundry").map((i) => i.id);
      const customIds = items.filter((i) => i.type === "custom").map((i) => i.id);
      if (canyonIds.length) {
        const { error } = await supabase.from("canyon_assignments").delete().in("id", canyonIds);
        if (error) {
          notify(`Couldn't delete Canyon plans: ${error.message}`, "error");
          return;
        }
        await supabase.from("events").update({ linked_type: null, linked_id: null }).eq("linked_type", "canyon").in("linked_id", canyonIds);
      }
      if (foundryIds.length) {
        const { error } = await supabase.from("foundry_assignments").delete().in("id", foundryIds);
        if (error) {
          notify(`Couldn't delete Foundry plans: ${error.message}`, "error");
          return;
        }
        await supabase.from("events").update({ linked_type: null, linked_id: null }).eq("linked_type", "foundry").in("linked_id", foundryIds);
      }
      if (customIds.length) {
        const { error } = await supabase.from("custom_assignments").delete().in("id", customIds);
        if (error) {
          notify(`Couldn't delete Custom plans: ${error.message}`, "error");
          return;
        }
      }
      const cSet = new Set(canyonIds);
      const fSet = new Set(foundryIds);
      const uSet = new Set(customIds);
      setCanyonAssignments((prev) => prev.filter((a) => !cSet.has(a.id)));
      setFoundryAssignments((prev) => prev.filter((a) => !fSet.has(a.id)));
      setCustomAssignments((prev) => prev.filter((a) => !uSet.has(a.id)));
      setEvents((prev) =>
        prev.map((e) =>
          (e.linkedType === "canyon" && cSet.has(e.linkedId)) || (e.linkedType === "foundry" && fSet.has(e.linkedId))
            ? { ...e, linkedType: "", linkedId: "" }
            : e
        )
      );
      notify(`Deleted ${items.length} battle plan${items.length !== 1 ? "s" : ""}.`, "ok");
    },
    [notify]
  );

  const exportCustomAssignment = useCallback(
    async (assignment) => {
      try {
        await exportCustomExcel(assignment, members, growth, labyrinthRanks);
        notify("Custom plan Excel exported.", "ok");
      } catch (err) {
        console.error("Custom export failed:", err);
        notify(`Couldn't export custom plan: ${err.message}`, "error");
      }
    },
    [members, growth, labyrinthRanks, notify]
  );

  const upsertParticipation = useCallback(
    async (eventId, memberId, patch) => {
      const existing = participation.find((p) => p.eventId === eventId && p.memberId === memberId);
      const isReAdding = Boolean(existing && !existing.signedUp && patch.signedUp === true);
      const merged = existing
        ? { ...existing, ...patch, ...(isReAdding ? { createdAt: new Date().toISOString() } : {}) }
        : { eventId, memberId, signedUp: false, attended: false, durationStatus: "full", role: "joiner", score: "", note: "", ...patch };
      const { data, error } = await supabase
        .from("participation")
        .upsert(partToRow(merged, { includeCreatedAt: isReAdding }), { onConflict: "event_id,member_id" })
        .select()
        .single();
      if (error) {
        console.error("Failed to save participation:", error);
        notify(`Couldn't save attendance update: ${error.message}`, "error");
        return;
      }
      const saved = data ? rowToPart(data) : merged;
      setParticipation((prev) => (existing ? prev.map((p) => (p === existing ? saved : p)) : [...prev, saved]));
    },
    [participation, notify]
  );

  const toggleSignUp = useCallback((eventId, memberId, v) => upsertParticipation(eventId, memberId, { signedUp: v }), [upsertParticipation]);
  const toggleAttend = useCallback(
    (eventId, memberId, v) => upsertParticipation(eventId, memberId, { attended: v, durationStatus: v ? undefined : "full" }),
    [upsertParticipation]
  );
  const setDuration = useCallback((eventId, memberId, status) => upsertParticipation(eventId, memberId, { durationStatus: status }), [upsertParticipation]);
  const setScore = useCallback((eventId, memberId, score) => upsertParticipation(eventId, memberId, { score }), [upsertParticipation]);
  const setNote = useCallback((eventId, memberId, note) => upsertParticipation(eventId, memberId, { note }), [upsertParticipation]);
  const setRole = useCallback((eventId, memberId, role) => upsertParticipation(eventId, memberId, { role }), [upsertParticipation]);

  const markAllJoinersAttended = useCallback(
    async (eventId, memberIds) => {
      if (!memberIds || memberIds.length === 0) return;
      const rows = memberIds.map((memberId) => {
        const existing = participation.find((p) => p.eventId === eventId && p.memberId === memberId);
        const merged = existing
          ? { ...existing, attended: true, durationStatus: existing.durationStatus || "full" }
          : { eventId, memberId, signedUp: true, attended: true, durationStatus: "full", role: "joiner", score: "", note: "" };
        return partToRow(merged);
      });
      const { data, error } = await supabase
        .from("participation")
        .upsert(rows, { onConflict: "event_id,member_id" })
        .select();
      if (error) {
        console.error("Failed to mark all attended:", error);
        notify(`Couldn't update attendance: ${error.message}`, "error");
        return;
      }
      const savedRows = (data || []).map(rowToPart);
      const savedByKey = new Map(savedRows.map((r) => [`${r.eventId}:${r.memberId}`, r]));
      setParticipation((prev) => {
        const next = prev.map((p) => savedByKey.get(`${p.eventId}:${p.memberId}`) || p);
        const existingKeys = new Set(prev.map((p) => `${p.eventId}:${p.memberId}`));
        savedRows.forEach((r) => {
          if (!existingKeys.has(`${r.eventId}:${r.memberId}`)) next.push(r);
        });
        return next;
      });
      notify(`Marked ${memberIds.length} member${memberIds.length !== 1 ? "s" : ""} attended.`, "ok");
    },
    [participation, notify]
  );

  const importFromPlan = useCallback(
    async (event, plan) => {
      const rosterIds = new Set(members.map((m) => m.id));
      const memberIds = [...allSeatedMemberIds(plan.seats)].filter((id) => rosterIds.has(id));
      for (const memberId of memberIds) await toggleSignUp(event.id, memberId, true);
    },
    [toggleSignUp, members]
  );

  const copyDiscordText = useCallback(
    async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        notify("Copied lineup for Discord!", "ok");
      } catch {
        window.prompt("Copy this Discord lineup:", text);
      }
    },
    [notify]
  );

  const roster = members.filter((m) => m.status !== "left");
  const leaverCount = members.filter((m) => m.status === "left").length;
  const extrasList = useMemo(
    () => (Array.isArray(config.wosApiConfig?.externalRoster) ? config.wosApiConfig.externalRoster : []),
    [config.wosApiConfig?.externalRoster]
  );
  const extrasCount = extrasList.length;
  const externalGameIds = useMemo(
    () => new Set(extrasList.map((e) => String(e?.gameId || "").trim()).filter(Boolean)),
    [extrasList]
  );

  const patchWosApiConfig = useCallback(
    async (patch) => {
      const nextApiCfg = { ...(config.wosApiConfig || {}), ...patch };
      setConfig((prev) => ({ ...prev, wosApiConfig: { ...(prev.wosApiConfig || {}), ...patch } }));
      try {
        await supabase.from("settings").update({ wos_api_config: nextApiCfg }).eq("id", 1);
      } catch {
        // non-fatal settings metadata persistence failure
      }
    },
    [config.wosApiConfig]
  );

  const captureWeeklySnapshot = useCallback(
    async ({ silent = false, overrideMembers, overrideGrowth, overrideCombatStats } = {}) => {
      if (isGuest) return;
      if (!silent) setCapturingSnapshot(true);
      try {
        const useCombat = Array.isArray(overrideCombatStats)
          ? overrideCombatStats
          : combatStats.length > 0
            ? combatStats
            : await fetchAllCombatStats().catch(() => []);
        const draft = buildWeeklySnapshotRow({
          members: overrideMembers || members,
          growth: overrideGrowth || growth,
          combatStats: useCombat,
        });
        const saved = await upsertGrowthSnapshot(draft);
        setGrowthSnapshots((prev) => {
          const map = new Map(prev.map((s) => [s.weekKey, s]));
          map.set(saved.weekKey, saved);
          return [...map.values()].sort((a, b) => String(a.weekKey || "").localeCompare(String(b.weekKey || "")));
        });
        if (!silent) notify(`Saved weekly snapshot (${saved.weekKey}).`, "ok");
      } catch (err) {
        if (!silent) notify(`Couldn't save weekly snapshot: ${err?.message || "unknown error"}`, "error");
      } finally {
        if (!silent) setCapturingSnapshot(false);
      }
    },
    [isGuest, combatStats, members, growth, notify]
  );

  const recordWosSyncTimestamp = useCallback(
    (field) => patchWosApiConfig({ [field]: new Date().toISOString() }),
    [patchWosApiConfig]
  );

  const saveExternalRoster = useCallback(
    async ({ externalRoster, includeExternalInRosterFeed, externalRosterCheckedAt }) => {
      const prevCfg = config.wosApiConfig || {};
      const nextApiCfg = {
        ...prevCfg,
        externalRoster: Array.isArray(externalRoster) ? externalRoster : [],
        includeExternalInRosterFeed: includeExternalInRosterFeed !== false,
        ...(externalRosterCheckedAt !== undefined ? { externalRosterCheckedAt } : {}),
      };
      setConfig((prev) => ({ ...prev, wosApiConfig: nextApiCfg }));
      const { error } = await supabase.from("settings").update({ wos_api_config: nextApiCfg }).eq("id", 1);
      if (error) {
        setConfig((prev) => ({ ...prev, wosApiConfig: prevCfg }));
        throw new Error(error.message);
      }
    },
    [config.wosApiConfig]
  );

  const addLeaverToExtras = useCallback(
    async (member, dest) => {
      const gid = String(member?.gameId || "").trim();
      if (!/^\d{4,15}$/.test(gid)) {
        notify("This former member has no valid numeric Game ID.", "error");
        return;
      }
      const apiCfg = config.wosApiConfig || {};
      const defaultState = String(apiCfg.stateId || "713").trim() || "713";
      const merged = mergeExternalRoster(
        Array.isArray(apiCfg.externalRoster) ? apiCfg.externalRoster : [],
        [
          {
            gameId: gid,
            name: String(dest?.currentName || member?.name || "").trim(),
            state: dest?.state ? String(dest.state) : defaultState,
            ...(dest
              ? {
                  allianceAbbr: String(dest.allianceAbbr || "").trim(),
                  allianceName: String(dest.allianceName || "").trim(),
                  furnaceLevel: String(dest.furnaceLevel || "").trim(),
                  power: Number.isFinite(Number(dest.power)) ? Math.round(Number(dest.power)) : 0,
                }
              : {}),
          },
        ],
        { defaultState }
      );
      try {
        await saveExternalRoster({
          externalRoster: merged.list,
          includeExternalInRosterFeed: apiCfg.includeExternalInRosterFeed !== false,
        });
        notify(`Added ${dest?.currentName || member?.name || gid} to Bot Extras.`, "ok");
      } catch (err) {
        notify(`Couldn't add to Bot Extras: ${err?.message || "unknown error"}`, "error");
      }
    },
    [config.wosApiConfig, saveExternalRoster, notify]
  );

  const copyLeaverIds = useCallback(
    async (ids) => {
      const clean = (Array.isArray(ids) ? ids : []).filter((s) => /^\d{4,15}$/.test(String(s).trim()));
      if (clean.length === 0) return;
      const text = clean.join("\n");
      try {
        await navigator.clipboard.writeText(text);
        notify(`Copied ${clean.length} leaver Game ID${clean.length !== 1 ? "s" : ""} — paste into your bot's Remove Members menu.`, "ok");
      } catch {
        window.prompt("Copy leaver Game IDs:", text);
      }
    },
    [notify]
  );

  const checkLeaverDestinations = useCallback(async () => {
    const ids = [
      ...new Set(
        members
          .filter((m) => m.status === "left")
          .map((m) => String(m.gameId || "").trim())
          .filter((s) => /^\d{4,15}$/.test(s))
      ),
    ];
    if (ids.length === 0) {
      notify("No former members with numeric Game IDs to check.", "info");
      return;
    }
    setCheckingLeavers(true);
    try {
      const nextMap = { ...(config.wosApiConfig?.leaverDestinations || {}) };
      const nowIso = new Date().toISOString();
      let foundCount = 0;
      for (let i = 0; i < ids.length; i += 50) {
        const chunk = ids.slice(i, i + 50);
        const res = await invokeWosSync({ action: "players_batch", chiefIds: chunk });
        const list = Array.isArray(res?.players) ? res.players : [];
        for (const item of list) {
          const p = item?.player && typeof item.player === "object" ? item.player : item;
          const cid = String(p?.chief_id ?? p?.fid ?? item?.chief_id ?? "").trim();
          if (!cid) continue;
          const al = p?.alliance && typeof p.alliance === "object" ? p.alliance : {};
          nextMap[cid] = {
            currentName: String(p?.nick_name ?? p?.name ?? "").trim(),
            state: p?.kid ?? p?.state ?? null,
            allianceAbbr: String(al.abbr ?? p?.alliance_abbr ?? "").trim(),
            allianceName: String(al.name ?? p?.alliance_name ?? "").trim(),
            power: Number.isFinite(Number(p?.power)) ? Math.round(Number(p.power)) : null,
            furnaceLevel: decodeFurnaceLevel(p?.furnace_level),
            checkedAt: nowIso,
          };
          foundCount += 1;
        }
      }
      await patchWosApiConfig({ leaverDestinations: nextMap, leaverDestinationsCheckedAt: nowIso });
      notify(`Checked ${foundCount} former member${foundCount !== 1 ? "s" : ""}.`, "ok");
    } catch (err) {
      notify(`Destination check failed: ${err?.message || "unknown error"}`, "error");
    } finally {
      setCheckingLeavers(false);
    }
  }, [members, config.wosApiConfig, patchWosApiConfig, notify]);

  const handleStatsSynced = useCallback(async () => {
    recordWosSyncTimestamp("lastStatsSyncedAt");
    try {
      const [hive, full] = await Promise.all([
        fetchLiveHiveRows().catch(() => null),
        fetchAllCombatStats().catch(() => null),
      ]);
      if (hive) setLiveHiveRows(hive);
      if (full) {
        combatLoadedRef.current = true;
        setCombatStats(full);
        captureWeeklySnapshot({ silent: true, overrideCombatStats: full });
      }
    } catch {
      // non-fatal background refresh
    }
  }, [recordWosSyncTimestamp, captureWeeklySnapshot]);

  const applyWosSync = useCallback(
    async (plan) => {
      const { out, snapshot } = await runWosSyncApply(supabase, plan, { members, growth });
      let nextMembers = members;
      let nextGrowth = growth;
      if (out.newMembers.length > 0) nextMembers = [...nextMembers, ...out.newMembers];
      if (Object.keys(out.memberPatches).length > 0) {
        nextMembers = nextMembers.map((m) => (out.memberPatches[m.id] ? { ...m, ...out.memberPatches[m.id] } : m));
      }
      if (out.growthRows.length > 0) {
        const gMap = {};
        nextGrowth.forEach((g) => {
          gMap[g.memberId] = g;
        });
        out.growthRows.forEach((g) => {
          gMap[g.memberId] = g;
        });
        nextGrowth = Object.values(gMap);
      }
      setMembers(nextMembers);
      setGrowth(nextGrowth);
      const cfgPatch = { lastSyncedAt: new Date().toISOString() };
      if (plan.allianceInfo) cfgPatch.allianceInfo = plan.allianceInfo;
      if (Array.isArray(plan.newExtras) && plan.newExtras.length > 0) {
        const prevExternalRoster = Array.isArray(config.wosApiConfig?.externalRoster)
          ? config.wosApiConfig.externalRoster
          : [];
        const mergedExtras = mergeExternalRoster(prevExternalRoster, plan.newExtras, {
          defaultState: String(config.wosApiConfig?.stateId || "713"),
        });
        cfgPatch.externalRoster = mergedExtras.list;
        snapshot.prevExternalRoster = prevExternalRoster;
        snapshot.extrasChanged = true;
      }
      await patchWosApiConfig(cfgPatch);
      Promise.all([
        fetchLiveHiveRows().catch(() => null),
        fetchAllCombatStats().catch(() => null),
      ]).then(([hive, full]) => {
        if (hive) setLiveHiveRows(hive);
        if (full) {
          combatLoadedRef.current = true;
          setCombatStats(full);
        }
        captureWeeklySnapshot({
          silent: true,
          overrideMembers: nextMembers,
          overrideGrowth: nextGrowth,
          overrideCombatStats: full || combatStats,
        });
      });
      return { out, snapshot };
    },
    [members, growth, combatStats, config.wosApiConfig, patchWosApiConfig, captureWeeklySnapshot]
  );

  const undoWosSync = useCallback(async (snapshot) => {
    const res = await runWosSyncUndo(supabase, snapshot);
    if (res.removedMemberIds.length > 0) {
      const rem = new Set(res.removedMemberIds);
      setMembers((prev) => prev.filter((m) => !rem.has(m.id)));
      setGrowth((prev) => prev.filter((g) => !rem.has(g.memberId)));
    }
    if (Object.keys(res.memberPatches).length > 0) {
      setMembers((prev) => prev.map((m) => (res.memberPatches[m.id] ? { ...m, ...res.memberPatches[m.id] } : m)));
    }
    if (res.restoredGrowth.length > 0 || res.clearedGrowthFor.length > 0) {
      const cleared = new Set(res.clearedGrowthFor);
      setGrowth((prev) => {
        const map = {};
        prev.forEach((g) => {
          if (!cleared.has(g.memberId)) map[g.memberId] = g;
        });
        res.restoredGrowth.forEach((g) => {
          map[g.memberId] = g;
        });
        return Object.values(map);
      });
    }
    if (snapshot?.extrasChanged && Array.isArray(snapshot.prevExternalRoster)) {
      await patchWosApiConfig({ externalRoster: snapshot.prevExternalRoster });
    }
  }, [patchWosApiConfig]);

  const exportExcel = useCallback(async () => {
    try {
      await exportFullExcel({
        config,
        members,
        growth,
        events,
        participation,
        canyonAssignments,
        foundryAssignments,
        customAssignments,
        labyrinthRanks,
      });
      notify("Full 7-sheet Excel workbook exported.", "ok");
    } catch (err) {
      console.error("Full Excel export failed:", err);
      notify(`Excel export failed: ${err.message}`, "error");
    }
  }, [config, members, growth, events, participation, canyonAssignments, foundryAssignments, customAssignments, labyrinthRanks, notify]);

  const exportSummary = useCallback(async () => {
    try {
      await exportSummaryExcel({ config, members, growth, events, participation, labyrinthRanks });
      notify("Executive summary Excel exported.", "ok");
    } catch (err) {
      console.error("Summary export failed:", err);
      notify(`Summary export failed: ${err.message}`, "error");
    }
  }, [config, members, growth, events, participation, labyrinthRanks, notify]);

  const createBearMap = useCallback(
    async (payload) => {
      const { data, error } = await supabase.from("bear_maps").insert(bearMapToRow(payload)).select().single();
      if (error || !data) {
        notify(`Couldn't create Bear Map: ${error?.message || "unknown error"}`, "error");
        return null;
      }
      const saved = rowToBearMap(data);
      setBearMaps((prev) => [saved, ...(prev || [])]);
      notify(`Created "${saved.name}".`, "ok");
      return saved;
    },
    [notify]
  );

  const saveBearMap = useCallback(
    async (id, nextConfig) => {
      const { data, error } = await supabase
        .from("bear_maps")
        .update({ config: nextConfig, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select()
        .single();
      if (error) {
        notify(`Couldn't save Bear Map: ${error.message}`, "error");
        return false;
      }
      const saved = data ? rowToBearMap(data) : null;
      setBearMaps((prev) =>
        (prev || []).map((m) => (m.id === id ? saved || { ...m, config: nextConfig } : m))
      );
      notify("Bear Map saved.", "ok");
      return true;
    },
    [notify]
  );

  const deleteBearMap = useCallback(
    async (id) => {
      const { error } = await supabase.from("bear_maps").delete().eq("id", id);
      if (error) {
        notify(`Couldn't delete Bear Map: ${error.message}`, "error");
        return;
      }
      setBearMaps((prev) => (prev || []).filter((m) => m.id !== id));
      notify("Bear Map deleted.", "ok");
    },
    [notify]
  );

  const saveBearProfiles = useCallback(
    async (rows) => {
      if (!rows || rows.length === 0) {
        notify("No changes to save.", "info");
        return;
      }
      const payload = rows.map(bearProfileToRow);
      const { data, error } = await supabase
        .from("bear_profiles")
        .upsert(payload, { onConflict: "member_id" })
        .select();
      if (error) {
        notify(`Couldn't save Bear preferences: ${error.message}`, "error");
        throw error;
      }
      const savedRows = (data || []).map(rowToBearProfile);
      setBearProfiles((prev) => {
        const map = new Map((prev || []).map((p) => [p.memberId, p]));
        savedRows.forEach((r) => map.set(r.memberId, r));
        return [...map.values()];
      });
      notify(`Saved Bear preferences for ${savedRows.length} member${savedRows.length !== 1 ? "s" : ""}.`, "ok");
    },
    [notify]
  );

  const exportBackup = useCallback(async () => {
    try {
      await exportBackupJson({
        config,
        members,
        growth,
        events,
        participation,
        canyonAssignments,
        foundryAssignments,
        customAssignments,
        bearMaps,
        bearProfiles,
        growthSnapshots,
      });
      notify("Full JSON backup downloaded.", "ok");
    } catch (err) {
      notify(`Backup export failed: ${err.message}`, "error");
    }
  }, [config, members, growth, events, participation, canyonAssignments, foundryAssignments, customAssignments, bearMaps, bearProfiles, growthSnapshots, notify]);

  const exportRosterCsvAction = useCallback(() => {
    try {
      const { count } = exportRosterCsv({ config, members, growth, combatPowerMap });
      notify(`Exported ${count} active member${count !== 1 ? "s" : ""} to CSV.`, "ok");
    } catch (err) {
      notify(`CSV export failed: ${err.message}`, "error");
    }
  }, [config, members, growth, combatPowerMap, notify]);

  const exportExtrasCsvAction = useCallback(() => {
    try {
      const { count } = exportExtrasCsv({ config });
      notify(`Exported ${count} Bot Extra player${count !== 1 ? "s" : ""} to CSV.`, "ok");
    } catch (err) {
      notify(`Extras CSV export failed: ${err.message}`, "error");
    }
  }, [config, notify]);

  const importBackup = useCallback(
    async (file) => {
      const fresh = await importBackupJson(file, config);
      setConfig(fresh.config);
      setMembers(fresh.members);
      setGrowth(fresh.growth);
      setEvents(fresh.events);
      setParticipation(fresh.participation);
      setCanyonAssignments(fresh.canyonAssignments);
      setFoundryAssignments(fresh.foundryAssignments);
      setCustomAssignments(fresh.customAssignments);
      setBearMaps(fresh.bearMaps || []);
      setBearProfiles(fresh.bearProfiles || []);
      notify("Backup restored cleanly.", "ok");
    },
    [config, notify]
  );

  if (session === undefined) {
    return (
      <div className="wsc" style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ color: "var(--steel)", fontSize: 14 }}>Loading…</div>
      </div>
    );
  }
  if (!session && !guestMode) {
    return <Login theme={theme} onToggleTheme={toggleTheme} onContinueGuest={enterGuestMode} />;
  }
  if (loading) {
    return (
      <div className="wsc" style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ color: "var(--steel)", fontSize: 14 }}>Loading alliance data…</div>
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="wsc" style={{ alignItems: "center", justifyContent: "center" }}>
        <div className="wsc-card" style={{ textAlign: "center", maxWidth: 360 }}>
          <div style={{ color: "var(--danger)", fontSize: 14, marginBottom: 14 }}>{loadError}</div>
          <button className="wsc-btn wsc-btn-primary" onClick={() => window.location.reload()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  const tabTitles = {
    dashboard: "Dashboard",
    roster: "Roster",
    leavers: "Leavers",
    extras: "Bot Extras",
    growth: "Player Data",
    events: "Events",
    assignments: "Battle Plans",
    bearmap: "Bear Map",
  };

  return (
    <ReliabilityContext.Provider value={reliability}>
      <LabyrinthContext.Provider value={labyrinthRanks}>
        <CombatPowerContext.Provider value={combatPowerMap}>
        <div className="wsc">
          <Sidebar
            tab={tab}
            setTab={setTab}
            allianceName={config.allianceName}
            leaderName={config.leaderName}
            leaverCount={leaverCount}
            extrasCount={extrasCount}
            collapsed={sidebarCollapsed}
            onToggleCollapse={toggleSidebar}
            theme={theme}
            onToggleTheme={toggleTheme}
            isGuest={isGuest}
            onOfficerSignIn={exitGuestMode}
            onOpenSettings={() => {
              setConfigSection("general");
              setShowConfig(true);
            }}
            onSignOut={() => supabase.auth.signOut()}
          />
          <div className="wsc-main">
            <div className="wsc-topbar">
              <div>
                <div className="wsc-brand-mobile">
                  <Snowflake size={12} />
                  {config.allianceName || "Alliance"}
                </div>
                <div className="wsc-title">{tabTitles[tab]}</div>
                <div className="wsc-title-sub">
                  {isGuest
                    ? `${roster.length} active members · Read-Only Guest View`
                    : `${roster.length} active members${leaverCount > 0 ? ` · ${leaverCount} former` : ""}`}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  className="wsc-btn wsc-btn-icon"
                  onClick={() => setShowQuickSearch(true)}
                  aria-label="Quick search (Ctrl+K)"
                  title="Quick search member (Ctrl+K)"
                >
                  <Search size={15} />
                </button>
                {!isGuest && tab === "dashboard" && (
                  <>
                    <button
                      className="wsc-btn"
                      onClick={() => setShowEventScores(true)}
                      title="State 713 Event Leaderboards (Officer Project, Armament, BiA, KoI)"
                    >
                      <Trophy size={13} /> Event Scores
                    </button>
                    <button
                      className="wsc-btn wsc-btn-primary"
                      onClick={() => setShowWosSync(true)}
                      title="Pull live Roster, Troops, Gear & Hive from Whiteout Stats API"
                    >
                      <Zap size={13} /> Game Sync
                    </button>
                  </>
                )}
                {!isGuest && tab === "roster" && (
                  <>
                    <button
                      className="wsc-btn"
                      disabled={roster.length === 0}
                      onClick={exportRosterCsvAction}
                      title="Export active roster CSV (ID, Name, FC Level, State, Power, Combat Power)"
                    >
                      <Download size={13} /> Export CSV
                    </button>
                    <button className="wsc-btn wsc-btn-primary" onClick={() => setShowAddMember(true)}>
                      <Plus size={14} /> Add member
                    </button>
                  </>
                )}
                {!isGuest && tab === "growth" && (
                  <>
                    <button
                      className="wsc-btn wsc-btn-primary"
                      onClick={() => setShowWosSync(true)}
                      title="Pull live Roster, Troops, Gear & Hive from Whiteout Stats API"
                    >
                      <Zap size={13} /> Game Sync
                    </button>
                    <ActionMenu
                      label="More"
                      size=""
                      disabled={roster.length === 0}
                      items={[
                        {
                          label: "Import tracker",
                          icon: <Upload size={13} />,
                          disabled: roster.length === 0,
                          onClick: () => setShowImport(true),
                        },
                        {
                          label: "Log data manually",
                          icon: <Plus size={13} />,
                          disabled: roster.length === 0,
                          onClick: () => openGrowthFor(null),
                        },
                      ]}
                    />
                  </>
                )}
                {!isGuest && tab === "events" && (
                  <button className="wsc-btn wsc-btn-primary" onClick={() => setShowAddEvent(true)}>
                    <Plus size={14} /> Add event
                  </button>
                )}
                <div className="wsc-mobile-only">
                  <button
                    className="wsc-btn wsc-btn-icon"
                    onClick={toggleTheme}
                    aria-label={theme === "day" ? "Switch to Dark mode" : "Switch to Day mode"}
                    title={theme === "day" ? "Switch to Dark mode" : "Switch to Day mode"}
                  >
                    {theme === "day" ? <Moon size={15} /> : <Sun size={15} />}
                  </button>
                  {isGuest ? (
                    <button
                      className="wsc-btn wsc-btn-icon"
                      onClick={exitGuestMode}
                      aria-label="Officer Sign-In"
                      title="Officer Sign-In"
                    >
                      <LogIn size={15} />
                    </button>
                  ) : (
                    <>
                      <button
                        className="wsc-btn wsc-btn-icon"
                        onClick={() => {
                          setConfigSection("general");
                          setShowConfig(true);
                        }}
                        aria-label="Settings & Exports"
                        title="Settings & Exports"
                      >
                        <Settings size={15} />
                      </button>
                      <button
                        className="wsc-btn wsc-btn-icon"
                        onClick={() => supabase.auth.signOut()}
                        aria-label="Sign out"
                        title="Sign out"
                      >
                        <LogOut size={15} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="wsc-body wsc-scroll" key={tab}>
              <div className="wsc-view-enter">
              {tab === "dashboard" && (
                <Dashboard
                  members={members}
                  growth={growth}
                  events={events}
                  participation={participation}
                  reliability={reliability}
                  lastSyncedAt={config.wosApiConfig?.lastSyncedAt || ""}
                  allianceInfo={config.wosApiConfig?.allianceInfo || null}
                  liveHiveRows={liveHiveRows}
                  baseBearMap={bearMaps?.[0] || null}
                  isGuest={isGuest}
                  onOpenBearMap={() => setTab("bearmap")}
                  onOpenEvent={(ev) => setOpenEvent(ev)}
                  onInspectMember={(m) => setInspectMember(m)}
                  combatStats={combatStats}
                  combatStatsLoading={combatStatsLoading}
                  growthSnapshots={growthSnapshots}
                  onCaptureSnapshot={() => captureWeeklySnapshot({ silent: false })}
                  capturingSnapshot={capturingSnapshot}
                />
              )}
              {tab === "roster" && (
                <RosterTab
                  members={members}
                  growth={growth}
                  lastActivityByMember={lastActivityByMember}
                  rankLabels={config.rankLabels}
                  isGuest={isGuest}
                  onEdit={(m) => !isGuest && setMemberModal(m)}
                  onInspectMember={(m) => setInspectMember(m)}
                  onBulkLeave={bulkMarkLeft}
                />
              )}
              {!isGuest && tab === "leavers" && (
                <LeaversTab
                  members={members}
                  retentionDays={config.leaverRetentionDays ?? 90}
                  onReactivate={reactivateMember}
                  onPurgeNow={deleteMember}
                  onEdit={(m) => setMemberModal(m)}
                  leaverDestinations={config.wosApiConfig?.leaverDestinations || {}}
                  leaverDestinationsCheckedAt={config.wosApiConfig?.leaverDestinationsCheckedAt || ""}
                  homeState={String(config.wosApiConfig?.stateId || "713")}
                  homeTag={String(config.wosApiConfig?.allianceTag || "NFG")}
                  onCheckDestinations={checkLeaverDestinations}
                  checkingDestinations={checkingLeavers}
                  externalGameIds={externalGameIds}
                  onAddToExtras={addLeaverToExtras}
                  onCopyLeaverIds={copyLeaverIds}
                />
              )}
              {!isGuest && tab === "extras" && (
                <Suspense
                  fallback={
                    <div className="wsc-card" style={{ textAlign: "center", padding: 36, color: "var(--steel)" }}>
                      Loading Bot Extras…
                    </div>
                  }
                >
                  <BotExtrasTab
                    config={config}
                    members={members}
                    onSaveExternal={saveExternalRoster}
                    onExportExtrasCsv={exportExtrasCsvAction}
                    notify={notify}
                  />
                </Suspense>
              )}
              {tab === "growth" && (
                <GrowthTab
                  members={roster}
                  growth={growth}
                  reliability={reliability}
                  isGuest={isGuest}
                  onEditMember={openGrowthFor}
                  onInspectMember={(m) => setInspectMember(m)}
                />
              )}
              {tab === "events" && (
                <EventsTab events={events} participation={participation} onOpenEvent={(ev) => setOpenEvent(ev)} />
              )}
              {!isGuest && tab === "assignments" && (
                <AssignmentsTab
                  canyonAssignments={canyonAssignments}
                  foundryAssignments={foundryAssignments}
                  customAssignments={customAssignments}
                  events={events}
                  participation={participation}
                  allianceName={config.allianceName}
                  onAddSignUp={(evId, mId) => toggleSignUp(evId, mId, true)}
                  onCopyDiscord={copyDiscordText}
                  onSendDiscord={setDiscordPushPayload}
                  openRequest={openPlanRequest}
                  onOpenRequestHandled={() => setOpenPlanRequest(null)}
                  members={members}
                  growth={growth}
                  onCreateCanyon={createCanyonAssignment}
                  onChangeCanyonSeats={changeCanyonSeats}
                  onExportCanyon={exportCanyonAssignment}
                  onExportCanyonPng={exportCanyonImage}
                  onDeleteCanyon={deleteCanyonAssignment}
                  onCreateFoundry={createFoundryAssignment}
                  onChangeFoundrySeats={changeFoundrySeats}
                  onExportFoundry={exportFoundryAssignment}
                  onExportFoundryPng={exportFoundryImage}
                  onDeleteFoundry={deleteFoundryAssignment}
                  onCreateCustom={createCustomAssignment}
                  onChangeCustomTeams={changeCustomTeams}
                  onExportCustom={exportCustomAssignment}
                  onDeleteCustom={deleteCustomAssignment}
                  onBulkDeletePlans={bulkDeletePlans}
                />
              )}
              {tab === "bearmap" && (
                <Suspense
                  fallback={
                    <div className="wsc-card" style={{ textAlign: "center", padding: 36, color: "var(--steel)" }}>
                      Loading Bear Map engine…
                    </div>
                  }
                >
                  <BearMapTab
                    bearMaps={bearMaps || []}
                    bearProfiles={bearProfiles || []}
                    loading={bearLoading || bearMaps === null}
                    members={members}
                    growth={growth}
                    liveHiveRows={liveHiveRows}
                    lastSyncedAt={config.wosApiConfig?.lastSyncedAt || ""}
                    allianceName={config.allianceName}
                    isGuest={isGuest}
                    onCreateMap={createBearMap}
                    onSaveMap={saveBearMap}
                    onDeleteMap={deleteBearMap}
                    onSaveProfiles={saveBearProfiles}
                    onSendDiscord={setDiscordPushPayload}
                    notify={notify}
                  />
                </Suspense>
              )}
              </div>
            </div>
          </div>

          <BottomNav tab={tab} setTab={setTab} leaverCount={leaverCount} extrasCount={extrasCount} isGuest={isGuest} />

          {!isGuest && showConfig && (
            <ConfigModal
              config={config}
              initialSection={configSection}
              onClose={() => {
                setShowConfig(false);
                setConfigSection("general");
              }}
              onSave={saveConfig}
              onExportExcel={exportExcel}
              onExportSummary={exportSummary}
              onExportRosterCsv={exportRosterCsvAction}
              onExportBackup={exportBackup}
              onImportBackup={importBackup}
              onSendDiscord={setDiscordPushPayload}
              onOpenBotExtras={() => setTab("extras")}
            />
          )}
          {!isGuest && (
            <DiscordPushModal
              payload={discordPushPayload}
              webhooks={config.discordWebhooks || []}
              allianceName={config.allianceName}
              onOpenSettings={() => {
                setConfigSection("discord");
                setShowConfig(true);
              }}
              onClose={() => setDiscordPushPayload(null)}
              notify={notify}
            />
          )}
          {!isGuest && (showAddMember || memberModal) && (
            <MemberModal
              member={memberModal}
              onClose={() => {
                setShowAddMember(false);
                setMemberModal(null);
              }}
              onSave={saveMember}
              onDelete={deleteMember}
            />
          )}
          {!isGuest && showWosSync && (
            <WosSyncModal
              config={config}
              members={members}
              growth={growth}
              onApply={applyWosSync}
              onUndo={undoWosSync}
              onStatsSynced={handleStatsSynced}
              onExportBackup={exportBackup}
              onOpenSettings={() => {
                setConfigSection("api");
                setShowConfig(true);
              }}
              onClose={() => setShowWosSync(false)}
              notify={notify}
            />
          )}
          {!isGuest && showEventScores && (
            <Suspense fallback={null}>
              <EventScoresModal
                config={config}
                members={members}
                onSendDiscord={setDiscordPushPayload}
                onClose={() => setShowEventScores(false)}
                notify={notify}
              />
            </Suspense>
          )}
          {!isGuest && showImport && (
            <TrackerImportModal
              members={members}
              growth={growth}
              onApply={applyTrackerImport}
              onUndo={undoTrackerImport}
              onExportBackup={exportBackup}
              onClose={() => setShowImport(false)}
            />
          )}
          {!isGuest && showLogGrowth && (
            <LogGrowthModal
              members={roster}
              profiles={growth}
              initialMemberId={growthPreset}
              onClose={() => {
                setShowLogGrowth(false);
                setGrowthPreset(null);
              }}
              onSave={saveGrowth}
            />
          )}
          {!isGuest && showAddEvent && (
            <EventModal
              onClose={() => setShowAddEvent(false)}
              onSave={addEvent}
              canyonAssignments={canyonAssignments}
              foundryAssignments={foundryAssignments}
            />
          )}
          {openEvent && (
            <EventDetail
              event={events.find((e) => e.id === openEvent.id) || openEvent}
              members={members}
              growth={growth}
              participation={participation}
              canyonAssignments={canyonAssignments}
              foundryAssignments={foundryAssignments}
              onClose={() => setOpenEvent(null)}
              onDelete={deleteEvent}
              onToggleSignUp={toggleSignUp}
              onToggleAttend={toggleAttend}
              onMarkAllJoinersAttended={markAllJoinersAttended}
              onSetDuration={setDuration}
              onScore={setScore}
              onNote={setNote}
              onSetRole={setRole}
              onImportFromPlan={importFromPlan}
              onCreatePlan={createPlanFromEvent}
              onOpenPlan={openPlan}
              isGuest={isGuest}
            />
          )}

          {inspectMember && (
            <MemberDrawer
              member={members.find((m) => m.id === inspectMember.id) || inspectMember}
              growth={growth}
              events={events}
              participation={participation}
              growthSnapshots={growthSnapshots}
              isGuest={isGuest}
              onClose={() => setInspectMember(null)}
              onEditRoster={(m) => setMemberModal(m)}
              onEditGrowth={(id) => openGrowthFor(id)}
              notify={notify}
            />
          )}

          {showQuickSearch && (
            <QuickSearchModal
              members={members}
              growth={growth}
              isGuest={isGuest}
              onSelectMember={(m) => setInspectMember(m)}
              onClose={() => setShowQuickSearch(false)}
            />
          )}

          <ToastStack toasts={toasts} onDismiss={dismissToast} />
        </div>
        </CombatPowerContext.Provider>
      </LabyrinthContext.Provider>
    </ReliabilityContext.Provider>
  );
}
