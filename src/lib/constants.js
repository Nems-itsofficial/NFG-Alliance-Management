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

const PHASE1_FILLER_COMMENT = [
  "- Teleport to this building, not too close to prevent massive burns",
  "- CHECK IF YOU HAVE OTHER ROLES",
  "- Use remaining marches to reinf or join rallies",
  "- Keep your first march with you to defend yourself or burn down enemy",
  "- READ CAREFULLY!!!",
].join("\n");

const PHASE2_FILLER_COMMENT = [
  "- Teleport to this building when open, not too close to prevent massive burns",
  "- CHECK IF YOU ARE IN OFFENSIVE GROUP BELOW",
  "- Use remaining marches to reinf or join rallies",
  "- Keep your first march with you to defend yourself or burn down enemy",
  "- READ CAREFULLY!!!",
].join("\n");

const repairComment = (target) =>
  [
    "- Teleport to this building",
    "- Get first occupancy points",
    `- Reinf ${target} with another march`,
    "- Don't leave repair until you get kicked",
    "- Use remaining marches to reinf or join rallies",
  ].join("\n");

export const FOUNDRY_DEFAULT_META = {
  rallyRatio: "50/10/40",
  garrisonRatio: "50/15/35",
  rallyLead: "Hervor/Karol/Rufus",
  rallyJoiners: ["Bradley", "Hendrick", "Blachett", "Jessi"],
  garrisonLead: "Karol/Lloydl/Ligeia",
  garrisonJoiners: ["Bradley", "Patrick", "Blachett", "Gatot"],
  generalNotice:
    "If you are not on any of the tables and you are still registered, write to Death. Please join the Discord call and follow the R4's instructions at all times. Failure to heed the instructions may result in penalties in subsequent foundries.",
};

export const FOUNDRY_RATIO_PRESETS = {
  rally: ["50/10/40", "50/20/30", "60/20/20", "40/20/40"],
  garrison: ["50/15/35", "50/20/30", "60/40/0", "60/20/20"],
};

export const FOUNDRY_HERO_SUGGESTIONS = [
  "Bradley",
  "Hendrick",
  "Blachett",
  "Jessi",
  "Patrick",
  "Gatot",
  "Hervor",
  "Karol",
  "Rufus",
  "Lloyd",
  "Ligeia",
  "Jasser",
  "Seo-yoon",
  "Sergey",
  "Walis Bokan",
  "Ling Xue",
  "Norah",
  "Reina",
  "Gwen",
  "Hector",
  "Wu Ming",
  "Sonya",
  "Gordon",
  "Edith",
  "Fred",
  "Xura",
  "Magnus",
];

// Matches public/templates/Foundry_Template.xlsx (single general Foundry Legion sheet) 1-to-1.
// Multi-facility placement across phases is intentional (players rotate as new facilities open).
export const FOUNDRY_BUILDINGS = [
  {
    key: "proto1",
    label: "Prototype 1",
    phase: 1,
    col: "B",
    startRow: 2,
    seats: 7,
    accent: "#7ED97E",
    firstRole: "Captain",
    restRole: "Filler",
    captainCommentCell: "D2",
    commentCell: "D3",
    defaultCaptainComment: "Tp here and first march.",
    defaultComment: PHASE1_FILLER_COMMENT,
  },
  {
    key: "proto2",
    label: "Prototype 2",
    phase: 1,
    col: "F",
    startRow: 2,
    seats: 7,
    accent: "#7ED97E",
    firstRole: "Captain",
    restRole: "Filler",
    captainCommentCell: "H2",
    commentCell: "H3",
    defaultCaptainComment: "Tp here main march",
    defaultComment: PHASE1_FILLER_COMMENT,
  },
  {
    key: "boiler",
    label: "Boiler",
    phase: 1,
    col: "B",
    startRow: 10,
    seats: 5,
    accent: "#F2D44C",
    firstRole: "Captain",
    restRole: "Filler",
    captainCommentCell: "D10",
    commentCell: "D11",
    defaultCaptainComment: "2nd march",
    defaultComment: PHASE1_FILLER_COMMENT,
  },
  {
    key: "transit",
    label: "Transit Station",
    phase: 1,
    col: "F",
    startRow: 10,
    seats: 5,
    accent: "#EE8A4A",
    firstRole: "Captain",
    restRole: "Filler",
    optional: true,
    captainCommentCell: "H10",
    commentCell: "H11",
    defaultCaptainComment: "Captain: Tp here, first march, other marches to other buildings",
    defaultComment: PHASE1_FILLER_COMMENT,
  },
  {
    key: "repair1",
    label: "Repair 1",
    phase: 1,
    col: "B",
    startRow: 16,
    seats: 3,
    accent: "#E49EDD",
    restRole: "Proto 1",
    optional: true,
    commentCell: "D16",
    defaultComment: repairComment("Proto 1"),
  },
  {
    key: "repair2",
    label: "Repair 2",
    phase: 1,
    col: "F",
    startRow: 16,
    seats: 3,
    accent: "#E49EDD",
    restRole: "Transit",
    optional: true,
    commentCell: "H16",
    defaultComment: repairComment("Transit"),
  },
  {
    key: "repair3",
    label: "Repair 3",
    phase: 1,
    col: "B",
    startRow: 20,
    seats: 3,
    accent: "#E49EDD",
    restRole: "Proto 2",
    optional: true,
    commentCell: "D20",
    defaultComment: repairComment("Proto 2"),
  },
  {
    key: "repair4",
    label: "Repair 4",
    phase: 1,
    col: "F",
    startRow: 20,
    seats: 3,
    accent: "#E49EDD",
    restRole: "Boiler",
    optional: true,
    commentCell: "H20",
    defaultComment: repairComment("Boiler"),
  },
  {
    key: "castle",
    label: "Center / Castle",
    phase: 2,
    col: "B",
    startRow: 25,
    seats: 1,
    accent: "#A3B4C6",
    firstRole: "Captain",
    blankDefault: "All rally leaders",
    note: "Rows B26:B29 stay \"All fillers send a march\" in the sheet.",
    captainCommentCell: "D25",
    commentCell: "D26",
    defaultCaptainComment: "send a march here",
    defaultComment: PHASE2_FILLER_COMMENT,
  },
  {
    key: "munition",
    label: "Munition",
    phase: 2,
    col: "F",
    startRow: 25,
    seats: 5,
    accent: "#5BA0E8",
    firstRole: "Captain",
    restRole: "Filler",
    captainCommentCell: "H25",
    commentCell: "H26",
    defaultCaptainComment: "Captain: when open tp here first march",
    defaultComment: PHASE2_FILLER_COMMENT,
  },
  {
    key: "mercenary",
    label: "Mercenary",
    phase: 2,
    col: "B",
    startRow: 31,
    seats: 5,
    accent: "#7DD3F7",
    restRole: "Castle",
    commentCell: "D31",
    defaultComment: [
      "- Teleport to this building",
      "- Get first occupancy points",
      "- Reinf Center/Castle with another march",
      "- Don't leave mercenary until you get kicked",
      "- Use remaining marches to reinf or join rallies",
    ].join("\n"),
  },
  {
    key: "arsenal",
    label: "Gathering Team (Arsenal Supplies)",
    phase: 2,
    col: "F",
    startRow: 31,
    seats: 4,
    accent: "#F5BE4F",
    numberedRole: "Arsenal",
    commentCell: "H31",
    defaultComment: [
      "- In charge of gathering Arsenal supplies",
      "- You have been assigned a number; you can see that number on the map below, under the Arsenal supplies",
      "- Go to the assigned number and use your marches to collect",
      "- When the Arsenal supplies run out, you will join the offensive group.",
    ].join("\n"),
  },
  {
    key: "offensive",
    label: "Offensive Group",
    phase: 3,
    col: "B",
    startRow: 40,
    seats: 6,
    accent: "#52D669",
    firstRole: "Rally Lead",
    restRole: "Filler",
    defaultFillersText: "Gathering team",
    note: "Leave fillers blank to keep \"Gathering team\" in B41, or assign specific fillers.",
    commentCell: "D40",
    defaultComment:
      "This group's task is to attack the enemy's repairs throughout the match, with the goal of collecting the accumulated points. You must follow the assigned rally leader using teleportation, join rallies with the correct formations, and be quick to collect all the points!!",
  },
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
