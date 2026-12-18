import fs from "node:fs";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { CANYON_TEAMS, FOUNDRY_BUILDINGS } from "../constants.js";
import { detectLegion, fmtPower, matchesSearch, splitRoles } from "../formatters.js";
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
  countPairedSubs,
  countPrimarySeats,
  formatSeatDisplay,
  foundryPhasesByMember,
  getPairedSub,
  remapSeats,
  setPairedSub,
} from "../seats.js";
import { formatCanyonDiscord, formatFoundryDiscord } from "../discordFormat.js";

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
});
