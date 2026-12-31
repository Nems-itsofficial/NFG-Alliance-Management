import fs from "node:fs";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { describe, expect, it, vi } from "vitest";
vi.mock("../../supabaseClient.js", () => ({ supabase: {} }));
import { CANYON_TEAMS, FOUNDRY_BUILDINGS } from "../constants.js";
import { partToRow, rowToPart } from "../supabaseApi.js";
import { detectLegion, fmtPower, fmtShortDate, matchesSearch, splitRoles } from "../formatters.js";
import { computeReliability, isEventFinal } from "../reliability.js";
import {
  computeLabyrinthRanks,
  matchTrackerRows,
  parseTrackerText,
  planTrackerImport,
} from "../trackerParser.js";
import { clearTemplateCell, escapeXml, injectTemplateCell } from "../excelExports.js";
import {
  allSeatedMemberIds,
  autoFillCanyonByLabyrinth,
  carryOverFoundryMeta,
  countPairedSubs,
  countPrimarySeats,
  findFoundryMetaSource,
  formatSeatDisplay,
  foundryPhasesByMember,
  getBuildingComments,
  getFoundryMeta,
  getPairedSub,
  remapSeats,
  setPairedSub,
  updateFoundryMeta,
} from "../seats.js";
import { formatCanyonDiscord, formatFoundryDiscord } from "../discordFormat.js";
import { FOUNDRY_PNG_THEMES, chunkFoundryCardsZeroOrphan } from "../pngExports.js";
import {
  buildRosterCsv,
  buildWeeklySnapshotRow,
  computeMemberGrowthDelta,
  formatChiefGearTier,
  getHeroGearStyle,
  getWeekKey,
  mergeExternalRoster,
  parseExternalPlayerInput,
  summarizeHeroGear,
  wosChiefGearSlot,
  wosHeroGearSlot,
} from "../wosGear.js";
import {
  BEAR_PRESETS,
  BEAR_SORT_KEYS,
  LOCK_MODES,
  autoFillBearMap,
  buildLiveHiveConfig,
  buildOccupancyMap,
  buildPresetConfig,
  buildTrapPrefOptions,
  canPlaceRect,
  cityMatchesTrapFilter,
  compareMembersForBear,
  expandBearMapGrid,
  formatBearMovesDiscord,
  formatGameXY,
  gameXYToTile,
  getNfg713Slots,
  isTypeLocked,
  normalizeConfig,
  packCitySlotsAroundTraps,
  parseBearProfilePaste,
  parseBearScore,
  planLiveHiveSync,
  suggestBearMapMoves,
  tileKey,
} from "../bearMap.js";
import { clampViewport, computeFitViewport, computeTerritoryTiles, gridToScreen, screenToGrid } from "../bearCanvas.js";
import {
  computeCombatPower,
  decodeFurnaceLevel,
  decodeWosTroops,
  maskWosApiKey,
  matchWosAllianceMembers,
  normalizeWosMember,
} from "../wosSync.js";
import {
  isValidDiscordWebhookUrl,
  maskDiscordWebhookUrl,
  pickDefaultWebhookId,
  splitDiscordMessage,
} from "../discordPush.js";

describe("formatters", () => {
  it("formats powers cleanly across K/M/B ranges", () => {
    expect(fmtPower(1_380_000_000)).toBe("1.38B");
    expect(fmtPower(1_100_000_000)).toBe("1.1B");
    expect(fmtPower(801_200_000)).toBe("801M");
    expect(fmtPower(45_300_000)).toBe("45.3M");
    expect(fmtPower(520_000)).toBe("520K");
    expect(fmtPower("")).toBe("—");
  });

  it("detects LG1 / LG2 from session labels", () => {
    expect(detectLegion("Legion 1")).toBe("LG1");
    expect(detectLegion("LG-2")).toBe("LG2");
    expect(detectLegion("lg 2 evening")).toBe("LG2");
    expect(detectLegion("Team Alpha")).toBeNull();
  });

  it("matches members by name, gameId, or plain-text aliases", () => {
    const member = { name: "꧁༺₦Ɇ₥₴༻꧂", gameId: "99887766", aliases: ["Nemesis", "Nems"] };
    expect(matchesSearch(member, "nemesis")).toBe(true);
    expect(matchesSearch(member, "9988")).toBe(true);
    expect(matchesSearch(member, "nems")).toBe(true);
    expect(matchesSearch(member, "frost")).toBe(false);
  });

  it("formats short dates without a 4-digit year for single-line tables", () => {
    expect(fmtShortDate("2026-11-29")).toMatch(/Nov\s+29|29\s+Nov/);
    expect(fmtShortDate("2026-11-29")).not.toContain("2026");
    expect(fmtShortDate("")).toBe("—");
    expect(fmtShortDate("invalid")).toBe("invalid");
  });

  it("maps participation createdAt cleanly and omits created_at on normal upserts", () => {
    const mapped = rowToPart({
      id: "p1",
      event_id: "e1",
      member_id: "m1",
      signed_up: true,
      attended: false,
      created_at: "2026-12-25T10:00:00.000Z",
    });
    expect(mapped.createdAt).toBe("2026-12-25T10:00:00.000Z");
    const normalRow = partToRow(mapped);
    expect(normalRow).not.toHaveProperty("created_at");
    const restoreRow = partToRow(mapped, { includeCreatedAt: true });
    expect(restoreRow.created_at).toBe("2026-12-25T10:00:00.000Z");
  });

  it("splits comma-separated roles cleanly", () => {
    expect(splitRoles("Rally Lead, Garrison, ")).toEqual(["Rally Lead", "Garrison"]);
    expect(splitRoles("")).toEqual([]);
  });
});

describe("reliability engine (untouched)", () => {
  it("weights joiner/sub/state events and flags >=2 incidents at >=50% recent rate", () => {
    const events = [
      { id: "e1", date: "2026-10-01", type: "Foundry Battle" },
      { id: "e2", date: "2026-10-08", type: "Canyon Clash" },
      { id: "e3", date: "2026-10-15", type: "SvS Battle" },
      { id: "e4", date: "2026-12-30", type: "Foundry Battle" },
    ];
    const participation = [
      { eventId: "e1", memberId: "m1", signedUp: true, attended: false, role: "joiner", note: "overslept" },
      { eventId: "e2", memberId: "m1", signedUp: true, attended: true, durationStatus: "left_early", role: "joiner", note: "left 20m" },
      { eventId: "e3", memberId: "m1", signedUp: true, attended: false, role: "joiner", note: "missed SvS" },
      { eventId: "e4", memberId: "m1", signedUp: true, attended: false, role: "joiner", note: "future" },
      { eventId: "e1", memberId: "m2", signedUp: true, attended: true, durationStatus: "left_early", role: "sub", note: "" },
    ];
    const rel = computeReliability(participation, events, "2026-11-01");
    expect(rel.m1.signUps).toBe(3);
    expect(rel.m1.attended).toBe(1);
    expect(rel.m1.flagged).toBe(true);
    expect(rel.m1.recent.lastNote).toBe("missed SvS");
    expect(rel.m1.recent.rate).toBeCloseTo(0.875, 5);

    expect(rel.m2.recent.incidents).toBe(0);
    expect(rel.m2.recent.rate).toBe(0);
    expect(rel.m2.flagged).toBe(false);
  });

  it("treats today's events as pending until someone attends", () => {
    const ev = { id: "todayEv", date: "2026-12-18", type: "Foundry Battle" };
    expect(isEventFinal(ev, "2026-12-18", new Set())).toBe(false);
    expect(isEventFinal(ev, "2026-12-18", new Set(["todayEv"]))).toBe(true);
    expect(isEventFinal(ev, "2026-12-19", new Set())).toBe(true);
  });
});

describe("tracker parser & matching", () => {
  it("parses tracker text while ignoring Discord emoji IDs and state ranks", () => {
    const raw = `
      #01 lord64399716 · 1.38B · 1.56% · F80 · R3 · <:wos_gem:999999> 2,223 (#7)
      #02 FrostKing · 805M · 0.91% · FC10 · R4 · :wos_mystic_1234: 1,980 (#12)
    `;
    const { rows, unreadable } = parseTrackerText(raw);
    expect(unreadable).toBe(0);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ pos: 1, name: "lord64399716", power: 1_380_000_000, rank: "R3", score: 2223 });
    expect(rows[1]).toMatchObject({ pos: 2, name: "FrostKing", power: 805_000_000, rank: "R4", score: 1980 });
  });

  it("matches exact, alias, and fuzzy rows and preserves old names as aliases on rename", () => {
    const roster = [
      { id: "m1", name: "OldLord", rank: "R2", status: "active", aliases: ["lord64399716"] },
      { id: "m2", name: "Wingedbeast", rank: "R3", status: "active", aliases: [] },
    ];
    const parsed = [
      { pos: 1, name: "lord64399716", power: 1_380_000_000, rank: "R3", score: 2223 },
      { pos: 2, name: "Wingedbeast^NL", power: 900_000_000, rank: "R3", score: 1500 },
    ];
    const { rows } = matchTrackerRows(parsed, roster);
    expect(rows[0].status).toBe("exact");
    expect(rows[0].choice).toBe("m1");
    expect(rows[1].status).toBe("check");
    expect(rows[1].choice).toBe("m2");
    expect(rows[1].include).toBe(false);

    const plan = planTrackerImport(rows, roster, [], "2026-12-18", { renameNames: true });
    expect(plan.growth).toHaveLength(1);
    expect(plan.rankChanges).toBe(1);
    expect(plan.renames).toBe(1);
    expect(plan.memberUpdates[0].aliases).toContain("OldLord");
  });

  it("computes labyrinth ranks excluding leavers and breaking ties by pos", () => {
    const members = [
      { id: "a", name: "Alpha", status: "active" },
      { id: "b", name: "Beta", status: "active" },
      { id: "c", name: "Gone", status: "left" },
    ];
    const growth = [
      { memberId: "a", labyrinthScore: 2000, labyrinthPos: 2 },
      { memberId: "b", labyrinthScore: 2000, labyrinthPos: 1 },
      { memberId: "c", labyrinthScore: 5000, labyrinthPos: 1 },
    ];
    const ranks = computeLabyrinthRanks(growth, members);
    expect(ranks.b.rank).toBe(1);
    expect(ranks.a.rank).toBe(2);
    expect(ranks.c).toBeUndefined();
  });
});

describe("seats, sub pairing, Labyrinth auto-fill & Discord formatting", () => {
  it("handles legacy seats and paired _subs cleanly with UUID remapping", () => {
    const legacy = { proto1: ["u1", "u2"], munition: ["u1"] };
    expect([...allSeatedMemberIds(legacy)].sort()).toEqual(["u1", "u2"]);
    expect(countPrimarySeats(legacy, FOUNDRY_BUILDINGS)).toBe(3);

    const withSub = setPairedSub(legacy, "proto1", 1, "uSub");
    expect(getPairedSub(withSub, "proto1", 1)).toBe("uSub");
    expect(countPairedSubs(withSub)).toBe(1);
    expect([...allSeatedMemberIds(withSub)].sort()).toEqual(["u1", "u2", "uSub"]);

    const phases = foundryPhasesByMember(withSub);
    expect(phases.u1).toEqual([1, 2]);
    expect(phases.uSub).toEqual([1]);

    const byId = { u1: { name: "SeSe" }, u2: { name: "SleepyWhale" }, uSub: { name: "Pop" } };
    expect(formatSeatDisplay("u2", "uSub", byId)).toBe("SleepyWhale / Pop");
    expect(formatSeatDisplay("u1", "", byId)).toBe("SeSe");

    const remapped = remapSeats(withSub, { u1: "n1", u2: "n2", uSub: "nSub" });
    expect(remapped.proto1).toEqual(["n1", "n2"]);
    expect(remapped._subs.proto1[1]).toBe("nSub");
  });

  it("auto-fills Canyon by Labyrinth rank (Anchor -> balanced Harassment -> Wall), ignoring subs", () => {
    const members = Array.from({ length: 26 }, (_, i) => ({
      id: `m${i + 1}`,
      name: `Player${i + 1}`,
      status: "active",
    }));
    const poolIds = new Set(members.map((m) => m.id));
    const poolRoles = { m26: "sub" }; // m26 is a sub, excluded from primary auto-fill
    const labyrinthRanks = {};
    // Assign reverse order so m25 is #1 in Labyrinth even if m1 has higher account power
    for (let i = 0; i < 25; i++) labyrinthRanks[`m${25 - i}`] = { rank: i + 1, score: 3000 - i * 50 };
    const growth = members.map((m, idx) => ({ memberId: m.id, power: (30 - idx) * 100_000_000 }));

    const { seats, count } = autoFillCanyonByLabyrinth({ poolIds, poolRoles, members, growth, labyrinthRanks });
    expect(count).toBe(25);
    // Anchor gets top 6 Labyrinth (#1..#6 = m25..m20)
    expect(seats.anchor).toEqual(["m25", "m24", "m23", "m22", "m21", "m20"]);
    // Harassment snake-draft: #7(m19)->H1, #8(m18)->H2, #9(m17)->H3, #10(m16)->H3, #11(m15)->H2, #12(m14)->H1
    expect(seats.harass1[0]).toBe("m19");
    expect(seats.harass2[0]).toBe("m18");
    expect(seats.harass3[0]).toBe("m17");
    expect(seats.harass3[1]).toBe("m16");
    expect(seats.harass1).toHaveLength(5);
    expect(seats.harass2).toHaveLength(5);
    expect(seats.harass3).toHaveLength(5);
    // Wall gets remaining 4 (#22..#25 = m4..m1)
    expect(seats.wall).toEqual(["m4", "m3", "m2", "m1"]);
  });

  it("formats Foundry and Canyon Discord lineups cleanly", () => {
    const members = [
      { id: "m1", name: "SeSe" },
      { id: "m2", name: "SleepyWhale" },
      { id: "m3", name: "Pop" },
    ];
    const foundryText = formatFoundryDiscord(
      { name: "Foundry LG2", date: "2026-12-20", legion: "LG2", seats: { proto1: ["m1", "m2"], _subs: { proto1: [null, "m3"] } } },
      members
    );
    expect(foundryText).toContain("FOUNDRY LG2".toLowerCase().replace("foundry ", "") ? "LG2" : "");
    expect(foundryText).toContain("[Captain] SeSe");
    expect(foundryText).toContain("SleepyWhale / Pop");
    expect(foundryText).toContain("All rally leaders");

    const canyonText = formatCanyonDiscord(
      { name: "Canyon Clash", date: "2026-12-21", seats: { anchor: ["m1"], _subs: { anchor: ["m3"] } } },
      members
    );
    expect(canyonText).toContain("1. SeSe / Pop");
  });
});

describe("excel XML sanitization & OOXML template visual integrity", () => {
  it("escapes XML entities and strips illegal control characters", () => {
    expect(escapeXml("A & B <C> \"D\" 'E'\u0000\u0007")).toBe("A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;");
  });

  it("Foundry_Template.xlsx is 1 clean sheet and preserves merges, defaults, and map image after injection", async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync("public/templates/Foundry_Template.xlsx"));
    let xml = await zip.file("xl/worksheets/sheet1.xml").async("string");
    xml = injectTemplateCell(xml, "J1", "FOUNDRY LG2");
    xml = injectTemplateCell(xml, "B2", "SeSe");
    xml = injectTemplateCell(xml, "B3", "SleepyWhale / Pop");
    xml = clearTemplateCell(xml, "F2");
    zip.file("xl/worksheets/sheet1.xml", xml);
    const outBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });

    const wb = XLSX.read(outBuf, { type: "buffer" });
    expect(wb.SheetNames).toHaveLength(1);
    const ws = wb.Sheets[wb.SheetNames[0]];
    expect(ws["J1"].v).toBe("FOUNDRY LG2");
    expect(ws["B2"].v).toBe("SeSe");
    expect(ws["B3"].v).toBe("SleepyWhale / Pop");
    expect(ws["F2"]?.v).toBeUndefined();
    expect(ws["B25"].v).toBe("All rally leaders");
    expect(ws["B26"].v).toBe("All fillers send a march");
    expect(ws["B41"].v).toBe("Gathering team");
    expect((ws["!merges"] || []).length).toBe(60);
    expect(zip.file("xl/media/image1.jpg")).toBeTruthy();
  });

  it("NFG_Canyon_Template.xlsx preserves hidden column D, merges, and all 3 map images after injection", async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync("public/templates/NFG_Canyon_Template.xlsx"));
    let xml = await zip.file("xl/worksheets/sheet1.xml").async("string");
    xml = injectTemplateCell(xml, "C4", "AnchorOne / SubOne");
    xml = clearTemplateCell(xml, "C5");
    zip.file("xl/worksheets/sheet1.xml", xml);
    const outBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });

    const outXml = await (await JSZip.loadAsync(outBuf)).file("xl/worksheets/sheet1.xml").async("string");
    expect(outXml).toMatch(/<col[^>]*hidden="1"[^>]*min="4"[^>]*max="4"/);
    const wb = XLSX.read(outBuf, { type: "buffer" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    expect(ws["C4"].v).toBe("AnchorOne / SubOne");
    expect(ws["C5"]?.v).toBeUndefined();
    expect((ws["!merges"] || []).length).toBe(16);
    const mediaFiles = Object.keys(zip.files).filter((k) => k.startsWith("xl/media/"));
    expect(mediaFiles.length).toBe(3);
  });

  it("Foundry partial-fill export never swallows adjacent role cells, headers, or row boundaries", async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync("public/templates/Foundry_Template.xlsx"));
    const origXml = await zip.file("xl/worksheets/sheet1.xml").async("string");
    const origRowOpens = (origXml.match(/<row\b/g) || []).length;
    const origRowCloses = (origXml.match(/<\/row>/g) || []).length;

    let xml = injectTemplateCell(origXml, "J1", "FOUNDRY LG2");
    const sampleSeats = {
      proto1: ["Borek", "MorningWood/MommyRed"],
      proto2: ["DrFoxyLaLu", "Nangningnong~/Nemesis"],
      boiler: ["Moo~", "BadWolfRose/Moon"],
      castle: ["Borek"],
      munition: ["iamjw", "MorningWood"],
      mercenary: ["DrFoxyLaLu", "5zell"],
      arsenal: ["SleepyWhale", "Neevilwtired"],
    };

    for (const b of FOUNDRY_BUILDINGS) {
      const arr = Array.isArray(sampleSeats[b.key]) ? sampleSeats[b.key] : [];
      const offensiveHasAnyFiller = b.key === "offensive" && arr.slice(1, b.seats).some(Boolean);
      for (let i = 0; i < b.seats; i++) {
        const cellRef = `${b.col}${b.startRow + i}`;
        const display = arr[i] || "";
        if (display) xml = injectTemplateCell(xml, cellRef, display);
        else if (b.key === "castle" && i === 0 && b.blankDefault) xml = injectTemplateCell(xml, cellRef, b.blankDefault);
        else if (b.key === "offensive" && i === 1 && !offensiveHasAnyFiller && b.defaultFillersText)
          xml = injectTemplateCell(xml, cellRef, b.defaultFillersText);
        else xml = clearTemplateCell(xml, cellRef);
      }
    }

    expect((xml.match(/<row\b/g) || []).length).toBe(origRowOpens);
    expect((xml.match(/<\/row>/g) || []).length).toBe(origRowCloses);

    zip.file("xl/worksheets/sheet1.xml", xml);
    const outBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    const wb = XLSX.read(outBuf, { type: "buffer" });
    const ws = wb.Sheets[wb.SheetNames[0]];

    expect(ws["G10"]?.v).toBe("captain");
    expect(ws["G11"]?.v).toBe("filler/joiner");
    expect(ws["B19"]?.v).toBe("Repair 3:");
    expect(ws["C16"]?.v).toContain("Prototype 1");
    expect(ws["G16"]?.v).toContain("Transit");
    expect(ws["C20"]?.v).toContain("Prototype 2");
    expect(ws["G20"]?.v).toContain("Boiler");
    expect(ws["C40"]?.v).toBe("Rally leader");
    expect(ws["B41"]?.v).toBe("Gathering team");
    expect(ws["B46"]?.v).toBe("Troop Composition");
    expect(ws["F10"]?.v).toBeUndefined();
    expect(ws["B40"]?.v).toBeUndefined();
    expect(ws["B42"]?.v).toBeUndefined();
  });

  it("Canyon partial-fill export preserves all rows and adjacent cells when seats are empty", async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync("public/templates/NFG_Canyon_Template.xlsx"));
    const origXml = await zip.file("xl/worksheets/sheet1.xml").async("string");
    const origRowOpens = (origXml.match(/<row\b/g) || []).length;
    const origRowCloses = (origXml.match(/<\/row>/g) || []).length;
    const origWb = XLSX.read(fs.readFileSync("public/templates/NFG_Canyon_Template.xlsx"), { type: "buffer" });
    const origWs = origWb.Sheets[origWb.SheetNames[0]];

    let xml = origXml;
    const sampleSeats = { anchor: ["AnchorOne"], wall: ["WallOne"] };
    for (const team of CANYON_TEAMS) {
      const arr = sampleSeats[team.key] || [];
      for (let i = 0; i < team.seats; i++) {
        const cellRef = `C${team.startRow + i}`;
        xml = arr[i] ? injectTemplateCell(xml, cellRef, arr[i]) : clearTemplateCell(xml, cellRef);
      }
    }

    expect((xml.match(/<row\b/g) || []).length).toBe(origRowOpens);
    expect((xml.match(/<\/row>/g) || []).length).toBe(origRowCloses);

    zip.file("xl/worksheets/sheet1.xml", xml);
    const outBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    const wb = XLSX.read(outBuf, { type: "buffer" });
    const ws = wb.Sheets[wb.SheetNames[0]];

    expect(ws["C4"]?.v).toBe("AnchorOne");
    expect(ws["C25"]?.v).toBe("WallOne");
    expect(ws["C5"]?.v).toBeUndefined();
    for (let r = 1; r <= 40; r++) {
      for (const col of ["A", "B", "E", "F"]) {
        expect(ws[`${col}${r}`]?.v).toBe(origWs[`${col}${r}`]?.v);
      }
    }
  });

  it("supports Foundry _meta comments, heroes & formations cleanly across helpers, Discord & Excel", async () => {
    const base = { proto1: ["m1"] };
    const defaults = getFoundryMeta(base);
    expect(defaults.rallyRatio).toBe("50/10/40");
    expect(defaults.garrisonRatio).toBe("50/15/35");
    expect(defaults.rallyLead).toBe("Hervor/Karol/Rufus");
    expect(defaults.rallyJoiners).toEqual(["Bradley", "Hendrick", "Blachett", "Jessi"]);

    const proto1 = FOUNDRY_BUILDINGS.find((b) => b.key === "proto1");
    expect(getBuildingComments(base, proto1).captain).toBe("Tp here and first march.");
    expect(getBuildingComments(base, proto1).customized).toBe(false);

    const updated = updateFoundryMeta(base, {
      rallyRatio: "60/20/20",
      garrisonRatio: "50/20/30",
      rallyLead: "Hector/Reina/Gwen",
      rallyJoiners: ["Jasser", "Seo-yoon", "Jessi", "Patrick"],
      garrisonLead: "Wu Ming/Sonya/Gordon",
      garrisonJoiners: ["Sergey", "Patrick", "Gatot", "Blachett"],
      generalNotice: "Be in Discord 15 min early.",
      comments: {
        proto1: { captain: "Hold East gate!", team: "- Bring 2nd march" },
      },
    });

    // _meta must never pollute seated member IDs and must survive remapSeats
    expect([...allSeatedMemberIds(updated)]).toEqual(["m1"]);
    const remapped = remapSeats(updated, { m1: "newM1" });
    expect(remapped.proto1).toEqual(["newM1"]);
    expect(remapped._meta.rallyRatio).toBe("60/20/20");

    expect(getBuildingComments(updated, proto1)).toMatchObject({
      captain: "Hold East gate!",
      team: "- Bring 2nd march",
      customized: true,
    });

    // Discord format omits per-building comments while keeping ratios, heroes, and general notice
    const discord = formatFoundryDiscord(
      { name: "Foundry LG2", date: "2026-12-27", legion: "LG2", seats: updated },
      [{ id: "m1", name: "Borek" }]
    );
    expect(discord).not.toContain("Hold East gate!");
    expect(discord).not.toContain("- Bring 2nd march");
    expect(discord).toContain("60/20/20");
    expect(discord).toContain("Hector/Reina/Gwen");
    expect(discord).toContain("Jasser, Seo-yoon, Jessi, Patrick");
    expect(discord).toContain("Be in Discord 15 min early.");

    // Verify Excel cells D2, D3, D47, B48:C49, B52..C58 inject cleanly with exact row parity
    const zip = await JSZip.loadAsync(fs.readFileSync("public/templates/Foundry_Template.xlsx"));
    const origXml = await zip.file("xl/worksheets/sheet1.xml").async("string");
    const origRows = (origXml.match(/<row\b/g) || []).length;
    let xml = injectTemplateCell(origXml, "D2", "Hold East gate!");
    xml = injectTemplateCell(xml, "D3", "- Bring 2nd march");
    xml = injectTemplateCell(xml, "D47", "Be in Discord 15 min early.");
    xml = injectTemplateCell(xml, "B48", "RALLY = 60/20/20");
    xml = injectTemplateCell(xml, "C48", "GARRISON = 50/20/30");
    xml = injectTemplateCell(xml, "B49", "Hector/Reina/Gwen");
    xml = injectTemplateCell(xml, "B52", "Jasser");
    xml = injectTemplateCell(xml, "C58", "Blachett");
    expect((xml.match(/<row\b/g) || []).length).toBe(origRows);
    zip.file("xl/worksheets/sheet1.xml", xml);
    const outBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    const ws = XLSX.read(outBuf, { type: "buffer" }).Sheets.Foundry;
    expect(ws["D2"].v).toBe("Hold East gate!");
    expect(ws["D3"].v).toBe("- Bring 2nd march");
    expect(ws["D47"].v).toBe("Be in Discord 15 min early.");
    expect(ws["B48"].v).toBe("RALLY = 60/20/20");
    expect(ws["C48"].v).toBe("GARRISON = 50/20/30");
    expect(ws["B49"].v).toBe("Hector/Reina/Gwen");
    expect(ws["B52"].v).toBe("Jasser");
    expect(ws["C58"].v).toBe("Blachett");
  });

  it("handles hiddenBuildings normalization, omission from Discord, and meta carry-over across plans", () => {
    // Default normalized hiddenBuildings is []
    expect(getFoundryMeta({}).hiddenBuildings).toEqual([]);
    expect(getFoundryMeta({ _meta: { hiddenBuildings: ["transit", 42, "repair1"] } }).hiddenBuildings).toEqual([
      "transit",
      "repair1",
    ]);

    const seatsWithHidden = updateFoundryMeta(
      { proto1: ["m1"], transit: ["m2"], repair1: ["m3"] },
      {
        rallyRatio: "50/20/30",
        hiddenBuildings: ["transit", "repair1", "repair2", "repair3", "repair4", "boiler"],
        comments: { proto1: { captain: "Push north" } },
      }
    );

    // hiddenBuildings does not pollute seated IDs and survives remapSeats
    expect([...allSeatedMemberIds(seatsWithHidden)].sort()).toEqual(["m1", "m2", "m3"]);
    const remapped = remapSeats(seatsWithHidden, { m1: "n1" });
    expect(remapped._meta.hiddenBuildings).toEqual(["transit", "repair1", "repair2", "repair3", "repair4", "boiler"]);

    // Discord omits hidden buildings and per-building comments while keeping visible seats
    const discord = formatFoundryDiscord(
      { name: "Foundry Hidden Test", date: "2026-12-27", legion: "LG2", seats: seatsWithHidden },
      [
        { id: "m1", name: "Alpha" },
        { id: "m2", name: "Beta" },
        { id: "m3", name: "Gamma" },
      ]
    );
    expect(discord).toContain("Prototype 1");
    expect(discord).not.toContain("Push north");
    expect(discord).not.toContain("Tp here and first march.");
    expect(discord).toContain("Alpha");
    expect(discord).not.toContain("Transit");
    expect(discord).not.toContain("Beta");
    expect(discord).not.toContain("Repair 1");
    expect(discord).not.toContain("Gamma");
    expect(discord).not.toContain("Boiler");

    // Discord omits an entire phase when all buildings in that phase are hidden
    const hideAllPhase2 = updateFoundryMeta(
      { proto1: ["m1"], castle: ["m2"], workshops: ["m3"] },
      { hiddenBuildings: ["castle", "workshops", "mercenary", "offensive"] }
    );
    const discordNoP2 = formatFoundryDiscord(
      { name: "No Phase 2", date: "2026-12-27", legion: "LG1", seats: hideAllPhase2 },
      [
        { id: "m1", name: "Alpha" },
        { id: "m2", name: "Beta" },
        { id: "m3", name: "Gamma" },
      ]
    );
    expect(discordNoP2).toContain("First 15 Minutes");
    expect(discordNoP2).not.toContain("45 Minutes");
    expect(discordNoP2).not.toContain("Last 10 Minutes");

    // findFoundryMetaSource & carryOverFoundryMeta prefer matching legion, fall back cross-legion, and deep-clone
    const plans = [
      { id: "p1", name: "LG1 Latest", date: "2026-12-28", legion: "LG1", seats: { _meta: { rallyRatio: "60/10/30" } } },
      { id: "p2", name: "LG2 Empty", date: "2026-12-29", legion: "LG2", seats: { proto1: ["m1"] } },
      {
        id: "p3",
        name: "LG2 With Meta",
        date: "2026-12-20",
        legion: "LG2",
        seats: {
          _meta: {
            rallyRatio: "50/20/30",
            hiddenBuildings: ["transit"],
            comments: { proto1: { captain: "Hold!" } },
          },
        },
      },
    ];
    expect(findFoundryMetaSource(plans, "LG2")?.id).toBe("p3");
    expect(findFoundryMetaSource(plans, "LG1")?.id).toBe("p1");
    expect(findFoundryMetaSource(plans, "LG3")?.id).toBe("p1");
    expect(findFoundryMetaSource([{ id: "e", seats: {} }], "LG1")).toBeNull();
    expect(carryOverFoundryMeta([{ id: "e", seats: {} }], "LG1")).toEqual({});

    const carried = carryOverFoundryMeta(plans, "LG2");
    expect(carried._meta.rallyRatio).toBe("50/20/30");
    carried._meta.hiddenBuildings.push("repair1");
    carried._meta.comments.proto1.captain = "Mutated";
    expect(plans[2].seats._meta.hiddenBuildings).toEqual(["transit"]);
    expect(plans[2].seats._meta.comments.proto1.captain).toBe("Hold!");
  });

  it("exposes 3 approved Foundry PNG themes and packs 1..8 building cards with zero orphan slots", () => {
    expect(Object.keys(FOUNDRY_PNG_THEMES)).toEqual(["slate", "ember", "day"]);
    for (let n = 1; n <= 8; n++) {
      const cards = Array.from({ length: n }, (_, i) => i + 1);
      const rows = chunkFoundryCardsZeroOrphan(cards);
      expect(rows.flat()).toEqual(cards);
      if (n >= 2) {
        rows.forEach((r) => expect(r.length).toBeGreaterThanOrEqual(2));
      }
    }
    expect(chunkFoundryCardsZeroOrphan([1, 2, 3]).map((r) => r.length)).toEqual([3]);
    expect(chunkFoundryCardsZeroOrphan([1, 2, 3, 4, 5, 6, 7]).map((r) => r.length)).toEqual([3, 2, 2]);
  });
});

describe("bear map engine, NFG 4-trap presets & 3-key cascading multi-sort", () => {
  it("exposes strictly the 3 approved sort keys (Bear Rally Score, Labyrinth Rank, Power)", () => {
    expect(BEAR_SORT_KEYS.map((k) => k.key)).toEqual(["rally_score", "labyrinth", "power"]);
  });

  it("offers only 2 clean map choices (NFG State 713 Template & New Blank Map) and packs 125 zero-gap NFG slots cleanly", () => {
    expect(BEAR_PRESETS.map((p) => p.id)).toEqual(["nfg_713", "blank"]);
    const cfg = buildPresetConfig("nfg_713");
    expect(cfg.width).toBe(30);
    expect(cfg.height).toBe(24);
    expect(cfg.traps.map((t) => t.id)).toEqual(["BT2", "BT1", "BT3"]);
    expect(cfg.hqs).toHaveLength(1);
    expect(cfg.mines).toHaveLength(1);
    expect(cfg.banners).toHaveLength(22);
    expect(cfg.fixedLocked).toBe(true);
    // Calibrated coordinates: Red Panda (9,5) = X:542 Y:431, SeSe (21,5) = X:554 Y:431
    expect(formatGameXY(9, 5, cfg)).toBe("X:542 Y:431");
    expect(formatGameXY(21, 5, cfg)).toBe("X:554 Y:431");

    // All 125 NFG blueprint slots pack with zero collisions and zero random gaps
    expect(getNfg713Slots()).toHaveLength(125);
    const packed = packCitySlotsAroundTraps(cfg, { maxSlots: 125 });
    expect(packed).toHaveLength(125);

    // Blank map also packs cleanly on a consistent parity grid with zero 1-tile slivers
    const blank = buildPresetConfig("blank");
    const blankPacked = packCitySlotsAroundTraps(blank, { maxSlots: 60 });
    expect(blankPacked).toHaveLength(60);
    const parities = new Set(blankPacked.map((c) => `${c.x % 2},${c.y % 2}`));
    expect(parities.size).toBe(1);

    const occ = buildOccupancyMap(cfg);
    expect(canPlaceRect(cfg, 19, 8, 2, 2, { occ })).toBe(false);
    expect(canPlaceRect(cfg, 9, 16, 2, 2, { occ })).toBe(false);
    expect(canPlaceRect(cfg, 26, 0, 2, 2, { occ })).toBe(false);
    expect(canPlaceRect(cfg, 19, 6, 2, 2, { occ })).toBe(true);
  });

  it("cascades multi-sort cleanly across rally_score -> labyrinth -> power", () => {
    const ctx = {
      memberById: {
        a: { id: "a", name: "Alpha" },
        b: { id: "b", name: "Beta" },
        c: { id: "c", name: "Gamma" },
        d: { id: "d", name: "Delta" },
      },
      profileById: {
        a: { rallyScore: 2_400_000_000 },
        b: { rallyScore: 1_900_000_000 },
      },
      labyrinthRanks: {
        c: { rank: 3 },
        d: { rank: 9 },
      },
      growthById: {
        a: { power: 500_000_000 },
        b: { power: 900_000_000 },
        c: { power: 600_000_000 },
        d: { power: 1_200_000_000 },
      },
    };
    const ids = ["d", "c", "b", "a"];
    ids.sort((x, y) => compareMembersForBear(x, y, ["rally_score", "labyrinth", "power"], ctx));
    // a (2.4B rally) > b (1.9B rally) > c (no rally, Lab #3) > d (no rally, Lab #9)
    expect(ids).toEqual(["a", "b", "c", "d"]);

    // Flipping to power first puts d (1.2B) first
    const byPower = ["a", "b", "c", "d"].sort((x, y) =>
      compareMembersForBear(x, y, ["power", "rally_score", "labyrinth"], ctx)
    );
    expect(byPower[0]).toBe("d");
  });

  it("auto-fills BT1/BT2/BT3 + Bridge + Outer while preserving locked pins, skipping BT4-only members, and avoiding collisions", () => {
    const base = buildPresetConfig("nfg_713");
    // Lock a Ring-1 pin right north of BT1 (19,8 -> 19,6)
    base.cities = [{ id: "pin1", x: 19, y: 6, memberId: "mPin", locked: true, zone: "BT1" }];

    const members = [
      { id: "mPin", name: "PinnedLead", status: "active" },
      { id: "mBridge", name: "BridgeStar", status: "active" },
      { id: "mBT1", name: "Trap1Star", status: "active" },
      { id: "mBT2", name: "Trap2Star", status: "active" },
      { id: "mBT3", name: "Trap3Star", status: "active" },
      { id: "mBT4", name: "Trap4Only", status: "active" },
      { id: "mOuter", name: "FarmAlt", status: "active" },
      { id: "mLeft", name: "FormerGuy", status: "left" },
    ];
    const bearProfiles = [
      { memberId: "mBridge", primaryTrap: "BT1", secondaryTrap: "BT3", rallyScore: 2_500_000_000 },
      { memberId: "mBT1", primaryTrap: "BT1", secondaryTrap: "", rallyScore: 2_200_000_000 },
      { memberId: "mBT2", primaryTrap: "BT2", secondaryTrap: "", rallyScore: 2_100_000_000 },
      { memberId: "mBT3", primaryTrap: "BT3", secondaryTrap: "", rallyScore: 2_000_000_000 },
      { memberId: "mBT4", primaryTrap: "BT4", secondaryTrap: "", rallyScore: 3_000_000_000 },
      { memberId: "mOuter", primaryTrap: "OUTER", secondaryTrap: "", rallyScore: null },
    ];

    const { config: filled, placedCount } = autoFillBearMap({
      config: base,
      members,
      growth: [],
      labyrinthRanks: {},
      bearProfiles,
      sortOrder: ["rally_score", "labyrinth", "power"],
      includeUnassigned: true,
    });

    // 5 non-locked eligible members placed (mBridge, mBT1, mBT2, mBT3, mOuter); mBT4 & mLeft excluded
    expect(placedCount).toBe(5);
    const pinned = filled.cities.find((c) => c.memberId === "mPin");
    expect(pinned).toMatchObject({ x: 19, y: 6, locked: true });
    expect(filled.cities.find((c) => c.memberId === "mBridge")?.zone).toBe("BT1+BT3");
    expect(cityMatchesTrapFilter(filled.cities.find((c) => c.memberId === "mBridge"), "BRIDGE", filled)).toBe(true);
    expect(cityMatchesTrapFilter(filled.cities.find((c) => c.memberId === "mBridge"), "BT1", filled)).toBe(true);
    expect(cityMatchesTrapFilter(filled.cities.find((c) => c.memberId === "mBridge"), "BT2", filled)).toBe(false);
    expect(filled.cities.find((c) => c.memberId === "mOuter")?.zone).toBe("OUTER");
    expect(filled.cities.find((c) => c.memberId === "mBT4")).toBeUndefined();
    expect(filled.cities.find((c) => c.memberId === "mLeft")).toBeUndefined();

    // Verify zero tile overlaps across all placed cities and blockers
    const seen = new Set();
    for (const c of filled.cities) {
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const k = tileKey(c.x + dx, c.y + dy);
          expect(seen.has(k)).toBe(false);
          seen.add(k);
        }
      }
    }
  });

  it("parses shorthand Bear scores (including ranges & commas) and NFG form time slots", () => {
    expect(parseBearScore("2.4B")).toBe(2_400_000_000);
    expect(parseBearScore("8b-10b")).toBe(8_000_000_000);
    expect(parseBearScore("1,8b")).toBe(1_800_000_000);
    expect(parseBearScore("850M")).toBe(850_000_000);
    expect(parseBearScore("120K")).toBe(120_000);

    const roster = [
      { id: "m1", name: "vikenti", aliases: [], status: "active" },
      { id: "m2", name: "Neevilwtired", aliases: [], status: "active" },
      { id: "m3", name: "Cossack UKR", aliases: [], status: "active" },
      { id: "m4", name: "NEMESIS", aliases: [], status: "active" },
    ];
    const { matched, unmatched } = parseBearProfilePaste(
      "vikenti, 20:30, 8b-10b\nNeevilwtired | 15:30+SIN | 3.1b\nCossack UKR, BOTH, 2.5b\nNEMESIS - BT1",
      roster
    );
    expect(unmatched).toHaveLength(0);
    expect(matched).toHaveLength(4);
    expect(matched[0]).toMatchObject({ memberId: "m1", primaryTrap: "BT2", secondaryTrap: "", rallyScore: 8_000_000_000 });
    expect(matched[1]).toMatchObject({ memberId: "m2", primaryTrap: "BT1", secondaryTrap: "BT3", rallyScore: 3_100_000_000 });
    expect(matched[2]).toMatchObject({ memberId: "m3", primaryTrap: "BT1", secondaryTrap: "BT2", rallyScore: 2_500_000_000 });
    expect(matched[3]).toMatchObject({ memberId: "m4", primaryTrap: "BT1", secondaryTrap: "", rallyScore: null });
  });

  it("fixes keepUnlockedSlots bug: preserves pinned & unlocked slots while still packing and filling the full roster", () => {
    const base = buildPresetConfig("nfg_713");
    base.cities = [
      { id: "cPin", x: 19, y: 6, memberId: "mPin", locked: true, zone: "BT1" },
      { id: "cFree", x: 12, y: 7, memberId: "mOld", locked: false, zone: "" },
    ];
    const members = [
      { id: "mPin", name: "PinnedLead", status: "active" },
      { id: "m1", name: "Alpha", status: "active" },
      { id: "m2", name: "Beta", status: "active" },
      { id: "m3", name: "Gamma", status: "active" },
      { id: "m4", name: "Delta", status: "active" },
      { id: "m5", name: "Epsilon", status: "active" },
    ];
    const { config: filled, placedCount } = autoFillBearMap({
      config: base,
      members,
      growth: [],
      labyrinthRanks: {},
      bearProfiles: [],
      sortOrder: ["rally_score", "labyrinth", "power"],
      includeUnassigned: true,
      keepUnlockedSlots: true,
    });
    expect(placedCount).toBe(5);
    expect(filled.cities.find((c) => c.id === "cPin")?.memberId).toBe("mPin");
    expect(filled.cities.find((c) => c.id === "cPin")?.locked).toBe(true);
    expect(filled.cities.find((c) => c.id === "cFree")).toMatchObject({ x: 12, y: 7 });
    const seated = new Set(filled.cities.map((c) => c.memberId).filter(Boolean));
    expect(seated.size).toBe(6);
  });

  it("expands grid N/S/E/W while keeping calibrated X:Y coordinates exact and enforcing 80x80 max", () => {
    const base = buildPresetConfig("nfg_713");
    const origXY = formatGameXY(9, 5, base); // X:542 Y:431

    const west = expandBearMapGrid(base, "west", 4);
    expect(west.width).toBe(34);
    expect(west.templateOffsetX).toBe(4);
    expect(formatGameXY(9 + 4, 5, west)).toBe(origXY);
    expect(west.traps[0].x).toBe(base.traps[0].x + 4);

    const north = expandBearMapGrid(west, "north", 4);
    expect(north.height).toBe(28);
    expect(north.templateOffsetY).toBe(4);
    expect(formatGameXY(9 + 4, 5 + 4, north)).toBe(origXY);
    expect(north.hqs[0].y).toBe(base.hqs[0].y + 4);

    const east = expandBearMapGrid(north, "east", 4);
    expect(east.width).toBe(38);
    const south = expandBearMapGrid(east, "south", 4);
    expect(south.height).toBe(32);

    const capped = expandBearMapGrid({ ...base, width: 78 }, "east", 4);
    expect(capped.width).toBe(80);
  });

  it("enforces 3-state lock modes, backward-compatible normalization, dynamic trap labels, and viewport clamping", () => {
    expect(LOCK_MODES.map((m) => m.id)).toEqual(["cities_only", "fixed", "none"]);
    expect(isTypeLocked("city", "cities_only")).toBe(false);
    expect(isTypeLocked("trap", "cities_only")).toBe(true);
    expect(isTypeLocked("hq", "cities_only")).toBe(true);
    expect(isTypeLocked("banner", "cities_only")).toBe(true);
    expect(isTypeLocked("mine", "cities_only")).toBe(true);
    expect(isTypeLocked("trap", "fixed")).toBe(false);
    expect(isTypeLocked("mine", "fixed")).toBe(true);
    expect(isTypeLocked("mine", "none")).toBe(false);

    expect(normalizeConfig({ fixedLocked: false }).lockMode).toBe("none");
    expect(normalizeConfig({ fixedLocked: true }).lockMode).toBe("fixed");
    expect(normalizeConfig({ lockMode: "cities_only" }).fixedLocked).toBe(true);

    const customTraps = [
      { id: "BT4", label: "NightTrap", time: "14:00 UTC" },
      { id: "BT1", label: "BT 1", time: "15:30 UTC" },
    ];
    const opts = buildTrapPrefOptions(customTraps);
    expect(opts.find((o) => o.value === "BT4")?.label).toBe("NightTrap (14:00 UTC)");

    const { matched } = parseBearProfilePaste("Alpha, 14:00, 3.2b", [{ id: "m1", name: "Alpha", aliases: [], status: "active" }], customTraps);
    expect(matched[0]).toMatchObject({ memberId: "m1", primaryTrap: "BT4", rallyScore: 3_200_000_000 });

    const cfg = buildPresetConfig("nfg_713");
    const clamped = clampViewport({ tileSize: 20, offsetX: -5000, offsetY: 5000 }, cfg, 800, 600);
    expect(clamped.offsetX).toBeGreaterThan(-5000);
    expect(clamped.offsetY).toBeLessThan(5000);
  });

  it("projects 45° isometric view symmetrically and computes HQ (15x15) & Banner (7x7) territory footprints", () => {
    const cfg = buildPresetConfig("nfg_713");
    const vp = computeFitViewport(cfg, 1000, 700, "iso");
    expect(vp.tileSize).toBeGreaterThanOrEqual(10);
    expect(vp.tileSize).toBeLessThanOrEqual(48);

    // Round-trip projection check for multiple interior tiles
    for (const [gx, gy] of [
      [0, 0],
      [10, 5],
      [21, 14],
      [29, 23],
    ]) {
      const center = gridToScreen(gx + 0.5, gy + 0.5, vp, "iso");
      const back = screenToGrid(center.sx, center.sy, vp, "iso");
      expect(back).toEqual({ gx, gy });
    }

    const isoClamped = clampViewport({ tileSize: 20, offsetX: -9999, offsetY: 9999 }, cfg, 800, 600, "iso");
    expect(isoClamped.offsetX).toBeGreaterThan(-9999);
    expect(isoClamped.offsetY).toBeLessThan(9999);

    // HQ (3x3) at (10,10) inside 30x30 grid -> exact 15x15 = 225 tiles
    const hqOnly = { width: 30, height: 30, hqs: [{ id: "h1", x: 10, y: 10 }], banners: [] };
    expect(computeTerritoryTiles(hqOnly).size).toBe(225);

    // Banner (1x1) at (10,10) inside 30x30 grid -> exact 7x7 = 49 tiles
    const bannerOnly = { width: 30, height: 30, hqs: [], banners: ["10,10"] };
    expect(computeTerritoryTiles(bannerOnly).size).toBe(49);

    // Banner at corner (0,0) clips cleanly to 4x4 = 16 tiles
    const cornerBanner = { width: 30, height: 30, hqs: [], banners: ["0,0"] };
    expect(computeTerritoryTiles(cornerBanner).size).toBe(16);
  });
});

describe("discord push validation, chunking & channel routing", () => {
  it("validates strictly official Discord Webhook URLs and masks tokens", () => {
    const valid = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz0123456789-_ABCDEF";
    const canary = "https://canary.discord.com/api/webhooks/1234567890123456789/abcdefghijklmnopqrstuvwxyz0123456789";
    const legacy = "https://discordapp.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz0123456789";

    expect(isValidDiscordWebhookUrl(valid)).toBe(true);
    expect(isValidDiscordWebhookUrl(canary)).toBe(true);
    expect(isValidDiscordWebhookUrl(legacy)).toBe(true);
    expect(isValidDiscordWebhookUrl("http://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz0123456789")).toBe(false);
    expect(isValidDiscordWebhookUrl("https://evil.example/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz0123456789")).toBe(false);
    expect(isValidDiscordWebhookUrl("https://discord.com/api/webhooks/123/short")).toBe(false);
    expect(maskDiscordWebhookUrl(valid)).toBe("…/webhooks/…5678/…CDEF");
  });

  it("splits long messages cleanly on line boundaries without losing content", () => {
    const lines = Array.from({ length: 120 }, (_, i) => `Line ${i + 1}: Player${i + 1} assigned to building`);
    const full = lines.join("\n");
    const chunks = splitDiscordMessage(full, 1950);
    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((c) => expect(c.length).toBeLessThanOrEqual(1950));
    expect(chunks.join("\n")).toBe(full);
    expect(splitDiscordMessage("   ")).toEqual([]);
  });

  it("picks category-specific webhook first, then general fallback, then first entry", () => {
    const hooks = [
      { id: "h1", name: "announcements", defaultFor: "general" },
      { id: "h2", name: "foundry-lineups", defaultFor: "foundry" },
      { id: "h3", name: "bear-map", defaultFor: "bear" },
    ];
    expect(pickDefaultWebhookId(hooks, "foundry")).toBe("h2");
    expect(pickDefaultWebhookId(hooks, "bear")).toBe("h3");
    expect(pickDefaultWebhookId(hooks, "canyon")).toBe("h1");
    expect(pickDefaultWebhookId([{ id: "only", defaultFor: "foundry" }], "canyon")).toBe("only");
    expect(pickDefaultWebhookId([], "foundry")).toBe("");
  });
});

describe("whiteout stats api helpers, failsafes & live hive sync", () => {
  it("decodes furnace levels, masks API keys, and computes true combat power", () => {
    expect(decodeFurnaceLevel(1)).toBe("F1");
    expect(decodeFurnaceLevel(30)).toBe("F30");
    expect(decodeFurnaceLevel(33)).toBe("F30");
    expect(decodeFurnaceLevel(35)).toBe("FC1");
    expect(decodeFurnaceLevel(75)).toBe("FC9");
    expect(decodeFurnaceLevel(80)).toBe("FC10");
    expect(decodeFurnaceLevel("fc10")).toBe("FC10");
    expect(decodeFurnaceLevel(null)).toBe("");

    expect(maskWosApiKey("wos_1234567890abcdef")).toBe("wos_1234…cdef");
    expect(maskWosApiKey("")).toBe("");

    expect(
      computeCombatPower({
        hero_power: { value: 1000 },
        hero_gear_power: { value: 100 },
        hero_total_power: { value: 1100 },
        chief_gear_power: { value: 200 },
        chief_charm_power: { value: 300 },
        research_power: { value: 400 },
        pet_power: { value: 500 },
        expert_power: { value: 600 },
        building_power: { value: 700 },
        troop_power: { value: 99999 },
      })
    ).toBe(3800);
    // Falls back to hero_total_power when hero_power & hero_gear_power are absent
    expect(
      computeCombatPower({
        hero_total_power: { value: 900 },
        building_power: { value: 100 },
        troop_power: { value: 50000 },
      })
    ).toBe(1000);
  });

  it("preserves manual T12 skills and existing troops when API troops list is empty", () => {
    const existing = {
      infantry: { troopTier: "T11", fcTroopLevel: "FC8", t12Skills: 2 },
      lancer: { troopTier: "T10", fcTroopLevel: "FC7", t12Skills: 1 },
      marksman: { troopTier: "T12", fcTroopLevel: "FC10", t12Skills: 3 },
    };

    const updated = decodeWosTroops(
      [
        { type: "infantry", tier: 12, fire_crystal_level: 10 },
        { type: "lancer", tier: 11, fire_crystal_level: 9 },
      ],
      existing
    );
    expect(updated.infantry).toEqual({ troopTier: "T12", fcTroopLevel: "FC10", t12Skills: 2 });
    expect(updated.lancer).toEqual({ troopTier: "T11", fcTroopLevel: "FC9", t12Skills: 1 });
    expect(updated.marksman).toEqual({ troopTier: "T12", fcTroopLevel: "FC10", t12Skills: 3 });

    const unchanged = decodeWosTroops([], existing);
    expect(unchanged).toEqual(existing);
  });

  it("matches by exact chief_id after rename and triggers partialGuard when API returns too few members", () => {
    const existingMembers = Array.from({ length: 10 }, (_, i) => ({
      id: `m${i + 1}`,
      name: i === 0 ? "OldName" : `Player${i + 1}`,
      gameId: i === 0 ? "98889477" : `${1000 + i}`,
      rank: "R3",
      status: "active",
      aliases: [],
    }));
    const normalized = normalizeWosMember({
      chief_id: 98889477,
      nick_name: "FoxyNew",
      alliance_rank_label: "R4",
      power: 2181637346,
      furnace_level: 80,
      ranks: { labyrinth: 2252, labyrinth_rank: 16 },
      x: 535,
      y: 422,
    });
    expect(normalized.furnaceLevel).toBe("FC10");
    expect(normalized.labyrinthScore).toBe(2252);

    const res = matchWosAllianceMembers([normalized], existingMembers, []);
    expect(res.rows[0].matchKind).toBe("id");
    expect(res.rows[0].choice).toBe("m1");
    expect(res.partialGuardTriggered).toBe(true);
    expect(res.missingActive).toHaveLength(9);
  });

  it("inverts calibrated State 713 X:Y coordinates and plans non-destructive live hive sync", () => {
    const cfg = buildPresetConfig("nfg_713");
    expect(gameXYToTile(542, 431, cfg)).toEqual({ x: 9, y: 5 });
    expect(gameXYToTile(554, 431, cfg)).toEqual({ x: 21, y: 5 });
    expect(gameXYToTile(535, 422, cfg)).toEqual({ x: 2, y: 14 });

    const plan = planLiveHiveSync(
      { ...cfg, cities: [{ id: "c1", x: 1, y: 1, memberId: "m1", locked: false, zone: "" }] },
      [
        { memberId: "m1", mapX: 542, mapY: 431 }, // moves to (9,5)
        { memberId: "m2", mapX: 554, mapY: 431 }, // newly placed at (21,5)
        { memberId: "m3", mapX: 900, mapY: 900 }, // out of bounds
      ],
      [
        { id: "m1", name: "Alpha", status: "active" },
        { id: "m2", name: "Beta", status: "active" },
        { id: "m3", name: "Gamma", status: "active" },
      ]
    );
    expect(plan.moved).toHaveLength(1);
    expect(plan.added).toHaveLength(1);
    expect(plan.outOfBounds).toHaveLength(1);
    expect(plan.config.cities.find((c) => c.memberId === "m1")).toMatchObject({ x: 9, y: 5 });
    expect(plan.config.cities.find((c) => c.memberId === "m2")).toMatchObject({ x: 21, y: 5 });
  });

  it("auto-frames Live Hive with <=40-tile outlier cutoff and isolates faraway roamers", () => {
    const base = buildPresetConfig("nfg_713");
    const members = [
      { id: "m1", name: "Core", status: "active", rank: "R4" },
      { id: "m2", name: "Tail", status: "active", rank: "R2" },
      { id: "m3", name: "Roamer", status: "active", rank: "R4" },
    ];
    const hive = buildLiveHiveConfig(
      base,
      [
        { memberId: "m1", mapX: 542, mapY: 431 },
        { memberId: "m2", mapX: 522, mapY: 399 }, // tail member inside 40-tile radius
        { memberId: "m3", mapX: 600, mapY: 580 }, // far away outlier
      ],
      members,
      { maxRadius: 40, pad: 2 }
    );
    expect(hive.inFrameCount).toBe(2);
    expect(hive.awayMembers).toHaveLength(1);
    expect(hive.awayMembers[0].name).toBe("Roamer");
    expect(hive.config.width).toBeGreaterThan(base.width);
    expect(hive.config.width).toBeLessThanOrEqual(52);
    expect(hive.config.height).toBeGreaterThan(base.height);
    expect(hive.config.height).toBeLessThanOrEqual(52);
    // Verify calibrated game coords of core member stay exact after expansion
    const c1 = hive.config.cities.find((c) => c.memberId === "m1");
    expect(formatGameXY(c1.x, c1.y, hive.config)).toBe("X:542 Y:431");
  });

  it("suggests trap-aligned moves and formats Discord move summary cleanly", () => {
    const base = buildPresetConfig("nfg_713");
    const members = [
      { id: "m1", name: "TopRally", status: "active", rank: "R4" },
      { id: "m2", name: "Filler", status: "active", rank: "R2" },
    ];
    const growth = [
      { memberId: "m1", power: 2_000_000_000 },
      { memberId: "m2", power: 800_000_000 },
    ];
    const bearProfiles = [
      { memberId: "m1", primaryTrap: "BT1", rallyScore: 10_000_000_000 },
      { memberId: "m2", primaryTrap: "BT2", rallyScore: 1_000_000_000 },
    ];
    // Place TopRally far from BT1 (over by BT2 corner)
    const live = buildLiveHiveConfig(
      base,
      [
        { memberId: "m1", mapX: 534, mapY: 422 },
        { memberId: "m2", mapX: 554, mapY: 431 },
      ],
      members,
      { maxRadius: 40, pad: 2 }
    );
    const res = suggestBearMapMoves({
      liveConfig: live.config,
      baseConfig: base,
      members,
      growth,
      labyrinthRanks: {},
      bearProfiles,
      maxSuggestions: 10,
    });
    expect(res.suggestions.length).toBeGreaterThanOrEqual(1);
    const msg = formatBearMovesDiscord(res.suggestions, "NFG Live Hive");
    expect(msg).toContain("TopRally");
  });
});

describe("wosGear mappers, 100→200 hero gear tiers & weekly growth snapshots", () => {
  it("maps generic / Kingshot slot labels to authentic Whiteout Survival names and avoids double-T Chief Gear", () => {
    expect(wosHeroGearSlot("Helmet").label).toBe("Goggles");
    expect(wosHeroGearSlot("Gloves").label).toBe("Gauntlets");
    expect(wosHeroGearSlot("Armor").label).toBe("Belt");
    expect(wosHeroGearSlot("Boots").label).toBe("Boots");
    expect(wosHeroGearSlot("", "Guardian Gauntlets").short).toBe("Gau");

    expect(wosChiefGearSlot("Helmet")).toBe("Cap");
    expect(wosChiefGearSlot("Charm")).toBe("Watch");
    expect(wosChiefGearSlot("Chest")).toBe("Coat");
    expect(wosChiefGearSlot("Legs")).toBe("Pants");
    expect(wosChiefGearSlot("Accessory")).toBe("Ring");
    expect(wosChiefGearSlot("Weapon")).toBe("Cudgel");

    expect(formatChiefGearTier("Red T6", 3)).toBe("Red T6 · 3★");
    expect(formatChiefGearTier(5, 2)).toBe("T5 · 2★");
    expect(formatChiefGearTier(4, 0)).toBe("T4");
  });

  it("assigns distinct 100→200 empowerment color brackets and summarizes heroes accurately", () => {
    expect(getHeroGearStyle({ quality_label: "Blue Gear", enhancement_level: 0 }).key).toBe("rare");
    expect(getHeroGearStyle({ quality_label: "Epic Gear", enhancement_level: 40 }).key).toBe("epic");
    expect(getHeroGearStyle({ quality_label: "Mythic Gear", enhancement_level: 100 }).key).toBe("mythic");
    expect(getHeroGearStyle({ red: true, enhancement_level: 119 }).key).toBe("red1");
    expect(getHeroGearStyle({ red: true, enhancement_level: 139 }).key).toBe("red2");
    expect(getHeroGearStyle({ red: true, enhancement_level: 159 }).key).toBe("red3");
    expect(getHeroGearStyle({ red: true, enhancement_level: 179 }).key).toBe("red4");
    expect(getHeroGearStyle({ red: true, enhancement_level: 199 }).key).toBe("red5");
    const maxStyle = getHeroGearStyle({ red: true, enhancement_level: 200 });
    expect(maxStyle.key).toBe("max200");
    expect(maxStyle.isMax).toBe(true);

    const summary = summarizeHeroGear([
      {
        name: "Elif",
        exclusive_gear_level: 9,
        gear: [
          { red: true, enhancement_level: 200, refine_level: 20 },
          { red: true, enhancement_level: 179, refine_level: 15 },
          { red: true, enhancement_level: 139, refine_level: 12 },
          { red: false, enhancement_level: 100, refine_level: 10 },
        ],
      },
      { name: "Gisela", exclusive_gear_level: 7, gear: [] },
    ]);
    expect(summary.totalPieces).toBe(4);
    expect(summary.redCount).toBe(3);
    expect(summary.max200Count).toBe(1);
    expect(summary.high160Count).toBe(2);
    expect(summary.maxMastery).toBe(20);
    expect(summary.maxWidget).toBe(9);
    expect(summary.topBracket).toBe("max200");
    expect(summary.topHeroes).toEqual(["Elif", "Gisela"]);
  });

  it("computes ISO Monday week keys, builds compact snapshots, and calculates combat/kill deltas", () => {
    expect(getWeekKey("2026-12-30T14:00:00Z")).toBe("2026-12-28");
    expect(getWeekKey("2027-01-03T12:00:00Z")).toBe("2026-12-28");
    expect(getWeekKey("2027-01-04T00:00:00Z")).toBe("2027-01-04");

    const members = [
      { id: "m1", name: "Alpha", status: "active" },
      { id: "m2", name: "LeftOne", status: "left" },
    ];
    const growth = [
      {
        memberId: "m1",
        power: 1_500_000_000,
        furnaceLevel: "FC10",
        classes: { infantry: { troopTier: "T12" } },
      },
    ];
    const combatStats = [
      {
        memberId: "m1",
        kills: 500_000_000,
        powerStats: {
          hero_power: { value: 200_000_000 },
          hero_gear_power: { value: 40_000_000 },
          chief_gear_power: { value: 20_000_000 },
          chief_charm_power: { value: 25_000_000 },
          research_power: { value: 110_000_000 },
          pet_power: { value: 30_000_000 },
          expert_power: { value: 45_000_000 },
          building_power: { value: 12_000_000 },
          troop_power: { value: 1_000_000_000 },
        },
        heroes: [{ name: "Elif", gear: [{ red: true, enhancement_level: 200 }] }],
      },
    ];

    const wk1 = buildWeeklySnapshotRow({ members, growth, combatStats, date: "2026-12-28T10:00:00Z" });
    expect(wk1.weekKey).toBe("2026-12-28");
    expect(wk1.memberCount).toBe(1);
    expect(wk1.totalCombatPower).toBe(482_000_000);
    expect(wk1.fc10Count).toBe(1);
    expect(wk1.t12Count).toBe(1);
    expect(wk1.memberMetrics.m1.g200).toBe(1);

    const wk2 = {
      weekKey: "2027-01-04",
      memberMetrics: {
        m1: { p: 1_450_000_000, cp: 507_000_000, k: 550_000_000, f: 1, t12: 1, g200: 2 },
      },
    };
    const delta = computeMemberGrowthDelta("m1", [wk1, wk2]);
    expect(delta.cpDelta).toBe(25_000_000);
    expect(delta.killsDelta).toBe(50_000_000);
    expect(delta.powerDelta).toBe(-50_000_000);
    expect(delta.newG200).toBe(1);
    expect(computeMemberGrowthDelta("m1", [wk1])).toBeNull();
  });

  it("builds an RFC-4180 roster CSV with FC spacing, State, Power, and Combat Power sorted descending", () => {
    const { csv, count } = buildRosterCsv({
      stateId: "713",
      members: [
        { id: "m1", gameId: " 111 ", name: 'Bob, "Tank"', status: "active" },
        { id: "m2", gameId: "222", name: "Alice", status: "active" },
        { id: "m3", gameId: "", name: "NoId", status: "active" },
        { id: "m4", gameId: "444", name: "LeftGuy", status: "left" },
      ],
      growth: [
        { memberId: "m1", furnaceLevel: "FC9", power: 900_000_000.4 },
        { memberId: "m2", furnaceLevel: "FC10", power: 1_500_000_000.6 },
      ],
      combatPowerMap: { m1: 210_000_000, m2: 340_000_000 },
    });
    expect(count).toBe(2);
    const lines = csv.trim().split("\r\n");
    expect(lines).toEqual([
      "ID,Name,FC Level,State,Power,Combat Power",
      "222,Alice,FC 10,713,1500000001,340000000",
      '111,"Bob, ""Tank""",FC 9,713,900000000,210000000',
    ]);
  });

  it("parses external bot IDs cleanly and appends deduplicated external players to CSV", () => {
    const parsed = parseExternalPlayerInput(
      "12345678\n87654321, My Farm\n12345678\n55556666 - FriendAlt\n99990000, 77778888\nbad_token 12",
      "713"
    );
    expect(parsed).toEqual([
      { gameId: "12345678", name: "", state: "713" },
      { gameId: "87654321", name: "My Farm", state: "713" },
      { gameId: "55556666", name: "FriendAlt", state: "713" },
      { gameId: "99990000", name: "", state: "713" },
      { gameId: "77778888", name: "", state: "713" },
    ]);

    const { csv, count } = buildRosterCsv({
      stateId: "713",
      members: [{ id: "m1", gameId: "11111", name: "Alice", status: "active" }],
      growth: [{ memberId: "m1", furnaceLevel: "FC10", power: 1_000_000_000 }],
      combatPowerMap: { m1: 300_000_000 },
      externalPlayers: [
        { gameId: "11111", name: "DupAlice", state: "713", furnaceLevel: "FC5", power: 100 },
        { gameId: "87654321", name: "My Farm", state: "719", furnaceLevel: "FC8", power: 400_000_000 },
      ],
    });
    expect(count).toBe(2);
    expect(csv.trim().split("\r\n")).toEqual([
      "ID,Name,FC Level,State,Power,Combat Power",
      "11111,Alice,FC 10,713,1000000000,300000000",
      "87654321,My Farm,FC 8,719,400000000,0",
    ]);
  });

  it("merges Bot Extras preserving existing metadata, skipping active roster IDs, and supports standalone Extras CSV", () => {
    const existing = [
      {
        gameId: "87654321",
        name: "OldFarm",
        state: "713",
        allianceAbbr: "ABC",
        allianceName: "Allies",
        furnaceLevel: "FC8",
        power: 350_000_000,
        note: "keep note",
        addedAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
      },
    ];
    const incoming = [
      {
        gameId: "11111",
        name: "ActiveGuy",
        state: "713",
        allianceAbbr: "NFG",
      },
      {
        gameId: "87654321",
        name: "NewFarm",
        state: "720",
        allianceAbbr: "XYZ",
        allianceName: "Other",
      },
      {
        gameId: "99991111",
        name: "Friend713",
        state: "713",
        allianceAbbr: "HEL",
        allianceName: "Helpers",
        furnaceLevel: "FC9",
        power: 500_000_000,
      },
    ];
    const merged = mergeExternalRoster(existing, incoming, {
      activeGameIds: new Set(["11111"]),
      defaultState: "713",
      nowIso: "2026-12-31T14:00:00Z",
    });
    expect(merged.added).toBe(1);
    expect(merged.updated).toBe(1);
    expect(merged.skippedActive).toEqual(["11111"]);
    expect(merged.list).toHaveLength(2);
    expect(merged.list[0]).toMatchObject({
      gameId: "87654321",
      name: "NewFarm",
      state: "720",
      allianceAbbr: "XYZ",
      allianceName: "Other",
      furnaceLevel: "FC8",
      power: 350_000_000,
      note: "keep note",
      addedAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-31T14:00:00Z",
    });
    expect(merged.list[1]).toMatchObject({
      gameId: "99991111",
      name: "Friend713",
      state: "713",
      allianceAbbr: "HEL",
      allianceName: "Helpers",
      addedAt: "2026-12-31T14:00:00Z",
    });

    const { csv, count } = buildRosterCsv({
      members: [],
      growth: [],
      combatPowerMap: {},
      stateId: "713",
      externalPlayers: merged.list,
    });
    expect(count).toBe(2);
    expect(csv.trim().split("\r\n")).toEqual([
      "ID,Name,FC Level,State,Power,Combat Power",
      "99991111,Friend713,FC 9,713,500000000,0",
      "87654321,NewFarm,FC 8,720,350000000,0",
    ]);
  });
});
