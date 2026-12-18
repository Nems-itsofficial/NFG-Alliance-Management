import { RELIABILITY, RELIABILITY_EPS, STATE_EVENT_TYPES } from "./constants.js";
import { usesRoles } from "./formatters.js";

// An event is "final" (counts in rates and reliability) once its game day (UTC) has passed,
// or on its own day once at least one attendee has been ticked. Future events are never final.
export const attendedEventIds = (participation) => {
  const set = new Set();
  participation.forEach((p) => {
    if (p.attended) set.add(p.eventId);
  });
  return set;
};

export const isEventFinal = (ev, today, attendedSet) =>
  ev.date < today || (ev.date === today && attendedSet.has(ev.id));

export const weightGroup = (type, role) =>
  STATE_EVENT_TYPES.has(type) ? "state" : usesRoles(type) && role === "sub" ? "sub" : "joiner";

export function computeReliability(participation, events, today) {
  const eventById = {};
  events.forEach((e) => {
    eventById[e.id] = e;
  });
  const hasAttendance = attendedEventIds(participation);
  const perMember = {};
  participation.forEach((p) => {
    if (!p.signedUp) return;
    const ev = eventById[p.eventId];
    if (!ev || ev.date > today) return;
    if (ev.date === today && !hasAttendance.has(ev.id)) return;
    const w = RELIABILITY.weights[weightGroup(ev.type, p.role)];
    const isNoShow = !p.attended;
    const partial =
      p.attended && p.durationStatus && p.durationStatus !== "full" && w.partial > 0
        ? p.durationStatus
        : null;
    if (!perMember[p.memberId]) perMember[p.memberId] = [];
    perMember[p.memberId].push({
      date: ev.date,
      eventId: ev.id,
      attended: !!p.attended,
      note: p.note || "",
      worth: w.worth,
      kind: isNoShow ? "noShow" : partial || "clean",
      lost: isNoShow ? w.noShow : partial ? w.partial : 0,
    });
  });

  const aggregate = (rows) => {
    const a = {
      signUps: rows.length,
      incidents: 0,
      lost: 0,
      atStake: 0,
      noShow: 0,
      left_early: 0,
      late: 0,
      vanished: 0,
      lastNote: "",
      lastDate: "",
    };
    rows.forEach((r) => {
      a.atStake += r.worth;
      a.lost += r.lost;
      if (r.kind !== "clean") {
        a.incidents += 1;
        a[r.kind] += 1;
        if (r.date >= a.lastDate) {
          a.lastDate = r.date;
          a.lastNote = r.note;
        }
      }
    });
    a.rate = a.atStake > 0 ? a.lost / a.atStake : 0;
    return a;
  };

  const out = {};
  Object.entries(perMember).forEach(([memberId, rows]) => {
    rows.sort((x, y) => x.date.localeCompare(y.date) || x.eventId.localeCompare(y.eventId));
    const all = aggregate(rows);
    const recent = aggregate(rows.slice(-RELIABILITY.window));
    const diff = recent.rate - all.rate;
    const T = RELIABILITY.trendThreshold;
    out[memberId] = {
      signUps: all.signUps,
      attended: rows.filter((r) => r.attended).length,
      all,
      recent,
      trend:
        diff >= T - RELIABILITY_EPS
          ? "worsening"
          : diff <= -T + RELIABILITY_EPS
            ? "improving"
            : "steady",
      trendVisible: all.signUps >= RELIABILITY.trendMinSignUps,
      flagged:
        recent.incidents >= RELIABILITY.minIncidents &&
        recent.rate >= RELIABILITY.minRate - RELIABILITY_EPS,
    };
  });
  return out;
}

export const breakdownParts = (a) => {
  const parts = [];
  if (a.noShow) parts.push(`No-show ×${a.noShow}`);
  if (a.left_early) parts.push(`Left early ×${a.left_early}`);
  if (a.late) parts.push(`Late ×${a.late}`);
  if (a.vanished) parts.push(`Offline ×${a.vanished}`);
  return parts;
};
