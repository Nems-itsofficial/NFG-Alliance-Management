import { describe, expect, it } from "vitest";
import { detectLegion, fmtPower, matchesSearch, splitRoles } from "../formatters.js";
import { computeReliability, isEventFinal } from "../reliability.js";
import {
  computeLabyrinthRanks,
  matchTrackerRows,
  parseTrackerText,
  planTrackerImport,
} from "../trackerParser.js";
import { escapeXml } from "../excelExports.js";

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

describe("reliability engine", () => {
  it("weights joiner/sub/state events and flags >=2 incidents at >=50% recent rate", () => {
    const events = [
      { id: "e1", date: "2026-10-01", type: "Foundry Battle" },
      { id: "e2", date: "2026-10-08", type: "Canyon Clash" },
      { id: "e3", date: "2026-10-15", type: "SvS Battle" },
      { id: "e4", date: "2026-12-30", type: "Foundry Battle" }, // future: ignored
    ];
    const participation = [
      { eventId: "e1", memberId: "m1", signedUp: true, attended: false, role: "joiner", note: "overslept" },
      { eventId: "e2", memberId: "m1", signedUp: true, attended: true, durationStatus: "left_early", role: "joiner", note: "left 20m" },
      { eventId: "e3", memberId: "m1", signedUp: true, attended: false, role: "joiner", note: "missed SvS" },
      { eventId: "e4", memberId: "m1", signedUp: true, attended: false, role: "joiner", note: "future" },
      // Sub with partial attendance: partial weight is 0 for subs
      { eventId: "e1", memberId: "m2", signedUp: true, attended: true, durationStatus: "left_early", role: "sub", note: "" },
    ];
    const rel = computeReliability(participation, events, "2026-11-01");
    expect(rel.m1.signUps).toBe(3);
    expect(rel.m1.attended).toBe(1);
    expect(rel.m1.flagged).toBe(true);
    expect(rel.m1.recent.lastNote).toBe("missed SvS");
    // m1 lost: 0.5 + 0.25 + 1.0 = 1.75 / (0.5 + 0.5 + 1.0 = 2.0) = 0.875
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

describe("excel XML sanitization", () => {
  it("escapes XML entities and strips illegal control characters", () => {
    expect(escapeXml("A & B <C> \"D\" 'E'\u0000\u0007")).toBe("A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;");
  });
});
