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
export const CLASS_COLORS = { infantry: "#6FCBEA", marksman: "#E8A33D", lancer: "#B14EFF" };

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

// Matches public/templates/NFG_Canyon_Template.xlsx exactly: column C = Players.
export const CANYON_TEAMS = [
  { key: "anchor", label: "Anchor Team", seats: 6, startRow: 4 },
  { key: "harass1", label: "Harassment 1 (Right Side)", seats: 5, startRow: 10 },
  { key: "harass2", label: "Harassment 2 (Left Side)", seats: 5, startRow: 15 },
  { key: "harass3", label: "Harassment 3 (Middle / Support)", seats: 5, startRow: 20 },
  { key: "wall", label: "Wall Team", seats: 14, startRow: 25 },
];

// Matches public/templates/Foundry_Template.xlsx exactly (both LG1 and LG2 sheets).
export const FOUNDRY_BUILDINGS = [
  { key: "proto1", label: "Prototype 1", col: "B", startRow: 2, seats: 7 },
  { key: "proto2", label: "Prototype 2", col: "F", startRow: 2, seats: 7 },
  { key: "boiler", label: "Boiler", col: "B", startRow: 10, seats: 5 },
  { key: "transit", label: "Transit Station", col: "F", startRow: 10, seats: 5 },
  { key: "repair1", label: "Repair 1", col: "B", startRow: 16, seats: 3 },
  { key: "repair2", label: "Repair 2", col: "F", startRow: 16, seats: 3 },
  { key: "repair3", label: "Repair 3", col: "B", startRow: 20, seats: 3 },
  { key: "repair4", label: "Repair 4", col: "F", startRow: 20, seats: 3 },
  { key: "castle", label: "Center / Castle", col: "B", startRow: 25, seats: 5 },
  { key: "munition", label: "Munition", col: "F", startRow: 25, seats: 5 },
  { key: "mercenary", label: "Mercenary", col: "B", startRow: 31, seats: 5 },
  { key: "arsenal", label: "Gathering Team (Arsenal Supplies)", col: "F", startRow: 31, seats: 4 },
  { key: "offensive", label: "Offensive Group / Gathering Team", col: "B", startRow: 40, seats: 2 },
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
