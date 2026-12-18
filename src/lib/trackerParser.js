export const normName = (s) =>
  (s || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = cur;
  }
  return prev[n];
}

export function nameSimilarity(a, b) {
  if (!a || !b) return 0;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  const sim = 1 - editDistance(a, b) / long.length;
  if (short.length >= 4 && (long.startsWith(short) || long.endsWith(short))) {
    return Math.max(0.9, sim);
  }
  return sim;
}

// Row shape: "#01 name · 1.38B · 1.56% · F80 · R3 · 💎 2,223 (#7)".
// Only name, power, alliance rank and labyrinth score are used.
export function parseTrackerText(text) {
  const src = (text || "").replace(/\u00a0/g, " ");
  const starts = [];
  const boundary = /(?:^|\s)#(\d{1,3})(?!\d)/g;
  let b;
  while ((b = boundary.exec(src))) {
    starts.push({ pos: parseInt(b[1], 10), from: b.index + b[0].length, at: b.index });
  }
  const rows = [];
  let unreadable = 0;
  starts.forEach((st, i) => {
    const chunk = src.slice(st.from, i + 1 < starts.length ? starts[i + 1].at : src.length);
    const power = /(\d[\d,]*(?:\.\d+)?)\s*([KMB])\b\s*[·•|\-–—]?\s*(\d+(?:\.\d+)?)\s*%/gi;
    let last = null;
    let m;
    while ((m = power.exec(chunk))) last = m;
    if (!last) {
      if (chunk.trim()) unreadable++;
      return;
    }
    const name = chunk
      .slice(0, last.index)
      .replace(/[\s·•|\-–—]+$/, "")
      .replace(/^[\s·•|\-–—]+/, "")
      .replace(/\s*\n\s*/g, " ")
      .trim();
    if (!name) {
      unreadable++;
      return;
    }
    const tail = chunk
      .slice(last.index + last[0].length)
      .replace(/<a?:\w+:\d+>/g, " ")
      .replace(/:[A-Za-z0-9_]{2,}:/g, " ")
      .replace(/\(#\d+\)/g, " ");
    const rk = tail.match(/\bR([1-5])\b/);
    const after = rk ? tail.slice(rk.index + rk[0].length) : tail;
    const sc = after.match(/(\d{1,3}(?:,\d{3})+|\d{3,6})/);
    const unit = { K: 1e3, M: 1e6, B: 1e9 }[last[2].toUpperCase()];
    rows.push({
      pos: st.pos,
      name,
      power: Math.round(parseFloat(last[1].replace(/,/g, "")) * unit),
      share: parseFloat(last[3]),
      rank: rk ? `R${rk[1]}` : null,
      score: sc ? parseInt(sc[1].replace(/,/g, ""), 10) : null,
    });
  });
  return { rows, unreadable };
}

// Matches parsed rows to roster members: exact -> automatic; close -> "check" (unticked); otherwise unmatched.
export function matchTrackerRows(rows, roster) {
  const byKey = new Map();
  const add = (key, m) => {
    if (!key) return;
    const arr = byKey.get(key) || [];
    if (!arr.includes(m)) arr.push(m);
    byKey.set(key, arr);
  };
  roster.forEach((m) => {
    add(normName(m.name), m);
    (m.aliases || []).forEach((a) => add(normName(a), m));
  });
  const claimed = new Set();
  const seen = new Set();
  let duplicates = 0;
  const out = [];
  rows.forEach((r) => {
    const key = normName(r.name);
    if (key && seen.has(key)) {
      duplicates++;
      return;
    }
    if (key) seen.add(key);
    const base = { ...r, key, status: "unmatched", choice: "", include: false };
    const list = key ? byKey.get(key) : null;
    if (list && list.length === 1 && !claimed.has(list[0].id)) {
      claimed.add(list[0].id);
      out.push({ ...base, status: "exact", choice: list[0].id, auto: list[0].id, include: true });
    } else {
      out.push(base);
    }
  });
  out.forEach((r, i) => {
    if (r.status !== "unmatched" || !r.key) return;
    let best = null;
    let second = 0;
    roster.forEach((m) => {
      if (claimed.has(m.id)) return;
      const keys = [normName(m.name), ...(m.aliases || []).map(normName)].filter(Boolean);
      if (!keys.length) return;
      const sc = Math.max(...keys.map((k) => nameSimilarity(r.key, k)));
      if (!best || sc > best.sc) {
        if (best) second = Math.max(second, best.sc);
        best = { m, sc };
      } else {
        second = Math.max(second, sc);
      }
    });
    if (best && best.sc >= 0.82 && best.sc - second >= 0.05) {
      claimed.add(best.m.id);
      out[i] = { ...r, status: "check", choice: best.m.id, auto: best.m.id, include: false };
    }
  });
  return { rows: out, duplicates };
}

export function planTrackerImport(rows, members, growth, today, { renameNames = true } = {}) {
  const memberById = {};
  members.forEach((m) => {
    memberById[m.id] = m;
  });
  const growthById = {};
  growth.forEach((g) => {
    growthById[g.memberId] = g;
  });
  const plan = {
    growth: [],
    memberUpdates: [],
    newMembers: [],
    conflicts: 0,
    rankChanges: 0,
    aliasAdds: 0,
    renames: 0,
  };
  const used = new Set();
  rows.forEach((r) => {
    if (!r.include || !r.choice || r.choice === "__skip") return;
    if (r.choice === "__new") {
      plan.newMembers.push({
        name: r.name,
        rank: r.rank || "R1",
        power: r.power,
        score: r.score,
        pos: r.pos,
      });
      return;
    }
    const m = memberById[r.choice];
    if (!m) return;
    if (used.has(m.id)) {
      plan.conflicts++;
      return;
    }
    used.add(m.id);
    const g = growthById[m.id];
    const old = g && g.power !== "" && g.power != null ? Number(g.power) : null;
    plan.growth.push({
      memberId: m.id,
      power: r.power,
      previousPower: old != null && old !== r.power ? old : g ? g.previousPower : "",
      labyrinthScore: r.score != null ? r.score : g ? g.labyrinthScore : "",
      labyrinthPos: r.score != null ? r.pos : g ? g.labyrinthPos ?? "" : "",
      updatedDate: today,
    });
    const patch = {};
    if (r.rank && r.rank !== m.rank) {
      patch.rank = r.rank;
      plan.rankChanges++;
    }
    const nn = normName(r.name);
    if (renameNames && !r.keepName && r.name !== m.name) {
      patch.name = r.name;
      plan.renames++;
      const on = normName(m.name);
      if (on && on !== nn && !(m.aliases || []).some((a) => normName(a) === on)) {
        patch.aliases = [...(m.aliases || []), m.name];
        plan.aliasAdds++;
      }
    } else if (
      nn &&
      nn !== normName(m.name) &&
      !(m.aliases || []).some((a) => normName(a) === nn)
    ) {
      patch.aliases = [...(m.aliases || []), r.name];
      plan.aliasAdds++;
    }
    if (Object.keys(patch).length) plan.memberUpdates.push({ id: m.id, ...patch });
  });
  return plan;
}

export function computeLabyrinthRanks(growth, members) {
  const byId = {};
  members.forEach((m) => {
    byId[m.id] = m;
  });
  const rows = growth
    .filter(
      (g) =>
        byId[g.memberId] &&
        byId[g.memberId].status !== "left" &&
        g.labyrinthScore !== "" &&
        g.labyrinthScore != null
    )
    .map((g) => ({
      id: g.memberId,
      score: Number(g.labyrinthScore),
      pos: g.labyrinthPos === "" || g.labyrinthPos == null ? Infinity : Number(g.labyrinthPos),
      name: byId[g.memberId].name,
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.pos === b.pos ? 0 : a.pos < b.pos ? -1 : 1) ||
        a.name.localeCompare(b.name)
    );
  const out = {};
  rows.forEach((r, i) => {
    out[r.id] = { score: r.score, rank: i + 1 };
  });
  return out;
}
