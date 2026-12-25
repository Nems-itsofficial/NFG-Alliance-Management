export const RANKS = ["R1", "R2", "R3", "R4", "R5"];
export const RANKS_DESC = [...RANKS].reverse();

export const FURNACE_LEVELS = [
  "",
  ...Array.from({ length: 30 }, (_, i) => `F${i + 1}`),
  ...Array.from({ length: 10 }, (_, i) => `FC${i + 1}`),
];
export const TROOP_TIERS = ["", ...Array.from({ length: 12 }, (_, i) => `T${i + 1}`)];
export const FC_TROOP_LEVELS = ["", ...Array.from({ length: 10 }, (_, i) => `FC${i + 1}`)];

export const CLASSES = [
  { key: "infantry", label: "Infantry" },
  { key: "marksman", label: "Marksman" },
  { key: "lancer", label: "Lancer" },
];
export const EMPTY_CLASS = { troopTier: "", t12Skills: 0, fcTroopLevel: "" };
export const CLASS_COLORS = {
  infantry: "var(--class-infantry)",
  marksman: "var(--class-marksman)",
  lancer: "var(--class-lancer)",
};

export const SKILL_LABELS = ["No skill", "1st skill", "2nd skill", "3rd skill"];
export const SKILL_SUFFIX = ["", "I", "II", "III"];

export const EVENT_TYPES = ["Foundry Battle", "Canyon Clash", "Tyrant Battle", "SvS Battle", "Custom"];
export const ROLE_EVENT_TYPES = new Set(["Foundry Battle", "Canyon Clash"]); // Joiner / Sub roles (30 / 10)
export const STATE_EVENT_TYPES = new Set(["Tyrant Battle", "SvS Battle"]);   // State-wide events: heavier weights

export const DURATION_LABELS = {
  full: "Full",
  left_early: "Left early",
  late: "Arrived late",
  vanished: "Offline in between",
};
export const STRATEGY_LABELS = {
  followed: "Followed strategy",
  partial: "Partially followed",
  none: "Did not follow",
};

// Matches public/templates/NFG_Canyon_Template.xlsx exactly: column C = Players (column D is hidden).
export const CANYON_TEAMS = [
  { key: "anchor", label: "Anchor Team", accent: "#6FCBEA", seats: 6, startRow: 4, hint: "Top Labyrinth anchors — hold critical Fortresses & Ports without roaming" },
  { key: "harass1", label: "Harassment 1 (Right Side)", accent: "#F0AD4E", seats: 5, startRow: 10, hint: "Right flank Ruins & Fortresses — hit & retreat, drain enemy fuel" },
  { key: "harass2", label: "Harassment 2 (Left Side)", accent: "#F0AD4E", seats: 5, startRow: 15, hint: "Left flank Ruins & Fortresses — hit & retreat, drain enemy fuel" },
  { key: "harass3", label: "Harassment 3 (Middle / Support)", accent: "#B14EFF", seats: 5, startRow: 20, hint: "Support Anchor Team at Fortresses & Ports; raid enemy Ruins" },
  { key: "wall", label: "Wall Team", accent: "#55C98E", seats: 14, startRow: 25, hint: "Block choke points, fill queues, close off enemy routes" },
];

export const FOUNDRY_PHASES = [
  { phase: 1, label: "First 15 Minutes", subtitle: "Prototypes, Boiler (-50% capture), Transit (-50% TP), optional Repairs" },
  { phase: 2, label: "45 Minutes", subtitle: "Center / Castle unlock, Munition (±15% combat buff), Mercenary & Arsenal Supplies" },
  { phase: 3, label: "Last 10 Minutes", subtitle: "Offensive group raiding enemy Repairs for accumulated points" },
];

// Matches public/templates/Foundry_Template.xlsx (single general Foundry Legion sheet) 1-to-1.
// Multi-facility placement across phases is intentional (players rotate as new facilities open).
export const FOUNDRY_BUILDINGS = [
  { key: "proto1", label: "Prototype 1", phase: 1, col: "B", startRow: 2, seats: 7, accent: "#7ED97E", firstRole: "Captain", restRole: "Filler" },
  { key: "proto2", label: "Prototype 2", phase: 1, col: "F", startRow: 2, seats: 7, accent: "#7ED97E", firstRole: "Captain", restRole: "Filler" },
  { key: "boiler", label: "Boiler", phase: 1, col: "B", startRow: 10, seats: 5, accent: "#F2D44C", firstRole: "Captain", restRole: "Filler" },
  { key: "transit", label: "Transit Station", phase: 1, col: "F", startRow: 10, seats: 5, accent: "#EE8A4A", firstRole: "Captain", restRole: "Filler", optional: true },
  { key: "repair1", label: "Repair 1", phase: 1, col: "B", startRow: 16, seats: 3, accent: "#E49EDD", restRole: "Proto 1", optional: true },
  { key: "repair2", label: "Repair 2", phase: 1, col: "F", startRow: 16, seats: 3, accent: "#E49EDD", restRole: "Transit", optional: true },
  { key: "repair3", label: "Repair 3", phase: 1, col: "B", startRow: 20, seats: 3, accent: "#E49EDD", restRole: "Proto 2", optional: true },
  { key: "repair4", label: "Repair 4", phase: 1, col: "F", startRow: 20, seats: 3, accent: "#E49EDD", restRole: "Boiler", optional: true },
  { key: "castle", label: "Center / Castle", phase: 2, col: "B", startRow: 25, seats: 1, accent: "#A3B4C6", firstRole: "Captain", blankDefault: "All rally leaders", note: "Rows B26:B29 stay \"All fillers send a march\" in the sheet." },
  { key: "munition", label: "Munition", phase: 2, col: "F", startRow: 25, seats: 5, accent: "#5BA0E8", firstRole: "Captain", restRole: "Filler" },
  { key: "mercenary", label: "Mercenary", phase: 2, col: "B", startRow: 31, seats: 5, accent: "#7DD3F7", restRole: "Castle" },
  { key: "arsenal", label: "Gathering Team (Arsenal Supplies)", phase: 2, col: "F", startRow: 31, seats: 4, accent: "#F5BE4F", numberedRole: "Arsenal" },
  { key: "offensive", label: "Offensive Group", phase: 3, col: "B", startRow: 40, seats: 6, accent: "#52D669", firstRole: "Rally Lead", restRole: "Filler", defaultFillersText: "Gathering team", note: "Leave fillers blank to keep \"Gathering team\" in B41, or assign specific fillers." },
];

export const RELIABILITY = {
  window: 5,
  minIncidents: 2,
  minRate: 0.5,
  trendThreshold: 0.1,
  trendMinSignUps: 3,
  weights: {
    joiner: { noShow: 0.5, partial: 0.25, worth: 0.5 },
    sub: { noShow: 0.25, partial: 0, worth: 0.25 },
    state: { noShow: 1, partial: 0.5, worth: 1 },
  },
};
export const RELIABILITY_EPS = 1e-9;

export const TRACKER_BIG_CHANGE = 0.35;

export const NEON_COLORS = ["#39FF88", "#00E5FF", "#FF3EC8", "#FFD23F", "#B14EFF", "#FF5F5F", "#4EFFE0"];

export const ROSTER_COLS = [
  { key: "role", label: "Role", width: 140, align: "center" },
  { key: "power", label: "Power", width: 120, align: "right" },
  { key: "joined", label: "Joined", width: 120, align: "center" },
  { key: "tenure", label: "Tenure", width: 96, align: "center" },
  { key: "last", label: "Last activity", width: 126, align: "center" },
];
