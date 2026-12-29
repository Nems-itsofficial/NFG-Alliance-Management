import { NEON_COLORS, ROLE_EVENT_TYPES, SKILL_SUFFIX } from "./constants.js";

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const todayStr = () => new Date().toISOString().slice(0, 10);

export const fmtDate = (d) => {
  if (!d) return "—";
  const dt = new Date(d + "T00:00:00");
  if (isNaN(dt)) return d;
  return dt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};

export const fmtShortDate = (d) => {
  if (!d) return "—";
  const dt = new Date(d + "T00:00:00");
  if (isNaN(dt)) return d;
  return dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

export const fmtDateTime = (iso) => {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (isNaN(dt)) return String(iso);
  return dt.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

export const effectiveJoinDate = (member) => member?.joinDate || member?.createdAt || "";

export const displayEventLabel = (val) => (val === "Tyrant Battle" ? "Frost Dragon Tyrant" : val);

export const daysAgo = (d) => {
  if (!d) return Infinity;
  const dt = new Date(d + "T00:00:00");
  if (isNaN(dt)) return Infinity;
  return Math.floor((Date.now() - dt.getTime()) / 86400000);
};

export const fmtNum = (n) =>
  n === null || n === undefined || n === "" || isNaN(n) ? "—" : Number(n).toLocaleString();

export const trimZeros = (str) => str.replace(/\.?0+$/, "");

// Display-only power shorthand: 1.38B, 1.1B, 801M, 45.3M. Stored values and Excel exports stay raw numbers.
export const fmtPower = (n) => {
  if (n === null || n === undefined || n === "" || isNaN(n)) return "—";
  n = Number(n);
  const wholeM = Math.round(n / 1e6);
  if (n >= 1e9 || wholeM >= 1000) return trimZeros((n / 1e9).toFixed(2)) + "B";
  if (n >= 1e8) return wholeM + "M";
  if (n >= 1e6) return trimZeros((n / 1e6).toFixed(1)) + "M";
  if (n >= 1e3) return Math.round(n / 1e3) + "K";
  return String(Math.round(n));
};

export const formatTenure = (joinDate, endDate) => {
  if (!joinDate) return "Unknown";
  const start = new Date(joinDate + "T00:00:00");
  const end = endDate ? new Date(endDate + "T00:00:00") : new Date();
  if (isNaN(start)) return "Unknown";
  const days = Math.floor((end - start) / 86400000);
  if (days < 0) return "Unknown";
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo`;
  const years = Math.floor(months / 12);
  const remM = months % 12;
  return remM > 0 ? `${years}y ${remM}mo` : `${years}y`;
};

// Reads "Legion 1" / "LG2" style session labels; null when the label doesn't say.
export const detectLegion = (session) => {
  const t = (session || "").toLowerCase();
  if (/(legion|lg)\s*[-:]?\s*2\b/.test(t)) return "LG2";
  if (/(legion|lg)\s*[-:]?\s*1\b/.test(t)) return "LG1";
  return null;
};

export const planTypeOf = (eventType) =>
  eventType === "Canyon Clash" ? "canyon" : eventType === "Foundry Battle" ? "foundry" : "";

export const sessionPlaceholder = (type) =>
  type === "Foundry Battle" || type === "Canyon Clash"
    ? 'e.g. "Legion 1" or "Legion 2"'
    : 'e.g. "Team 1" or "Team 2"';

export const usesRoles = (type) => ROLE_EVENT_TYPES.has(type);

export const matchesSearch = (member, query) => {
  if (!query) return true;
  const q = query.toLowerCase();
  return (
    (member.name || "").toLowerCase().includes(q) ||
    (member.gameId || "").toLowerCase().includes(q) ||
    (member.aliases || []).some((a) => (a || "").toLowerCase().includes(q))
  );
};

export const splitRoles = (customRole) =>
  (customRole || "").split(",").map((r) => r.trim()).filter(Boolean);

export const roleColor = (label) => {
  if (!label) return "#5C7086";
  let hash = 0;
  for (let i = 0; i < label.length; i++) hash = (hash * 31 + label.charCodeAt(i)) >>> 0;
  return NEON_COLORS[hash % NEON_COLORS.length];
};

export const tierLabel = (cls) => {
  if (!cls || !cls.troopTier) return "—";
  if (cls.troopTier === "T12") {
    const n = cls.t12Skills || 0;
    return n > 0 ? `T12 - ${SKILL_SUFFIX[n]}` : "T12";
  }
  return cls.troopTier;
};

export const fcLabel = (cls) => cls?.fcTroopLevel || "—";
