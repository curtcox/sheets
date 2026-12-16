// Emacs Calc date forms and Org table duration modes (;T, ;t, ;U).
// Day numbers match Emacs Calc's proleptic Gregorian calendar (0001-01-01 = 1).
import { addFloat, divFloat, fail, int, makeFloat, rational } from "./calc-number.js";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TIMESTAMP = /^([<\[])(\d{4})-(\d{2})-(\d{2})(?:\s+[A-Za-z]{2,12})?(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?)?([>\]])$/;
const DURATION = /^([+-]?)(\d+):(\d+)(?::(\d+(?:\.\d+)?))?$/;
const PLAIN_SECONDS = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function isLeap(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysInMonth(y, m) {
  if (m === 2) return isLeap(y) ? 29 : 28;
  return [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m];
}

export function calcDayFromCivil(y, m, d) {
  const yp = y - (m <= 2 ? 1 : 0);
  const era = Math.floor(yp / 400);
  const yoe = yp - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 305;
}

export function civilFromCalcDay(day) {
  const z = day + 305;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  let y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  if (m <= 2) y += 1;
  return { y, m, d, weekday: DAYS[((day % 7) + 7) % 7] };
}

export function parseOrgTimestamp(text) {
  if (typeof text !== "string") return null;
  const m = TIMESTAMP.exec(text.trim());
  if (!m) return null;
  const [, open, ys, ms, ds, hs, mins, close] = m;
  if ((open === "<" && close !== ">") || (open === "[" && close !== "]")) return null;
  const y = Number(ys),
    month = Number(ms),
    d = Number(ds);
  if (y < 1 || y > 9999 || month < 1 || month > 12 || d < 1 || d > daysInMonth(y, month))
    return null;
  const hasTime = hs !== undefined;
  const hour = hasTime ? Number(hs) : 0;
  const minute = hasTime ? Number(mins) : 0;
  if (hasTime && (hour < 0 || hour > 23 || minute < 0 || minute > 59)) return null;
  return {
    active: open === "<",
    y,
    m: month,
    d,
    hasTime,
    hour,
    minute,
    day: calcDayFromCivil(y, month, d),
  };
}

export function isOrgTimestamp(text) {
  return parseOrgTimestamp(text) !== null;
}

export function timestampToCalc(text, prec = 12) {
  const ts = parseOrgTimestamp(text);
  if (!ts) return null;
  if (!ts.hasTime) return { t: "date", v: int(BigInt(ts.day)) };
  const dayFloat = makeFloat(BigInt(ts.day), 0, prec);
  const minutes = ts.hour * 60 + ts.minute;
  if (minutes === 0) return { t: "date", v: dayFloat };
  const fracDay = divFloat(
    makeFloat(BigInt(minutes), 0, prec),
    makeFloat(1440n, 0, prec),
    prec,
  );
  return { t: "date", v: addFloat(dayFloat, fracDay, prec) };
}

export function formatOrgTimestamp(y, m, d, { active = false, hour, minute } = {}) {
  const day = calcDayFromCivil(y, m, d);
  const weekday = DAYS[((day % 7) + 7) % 7];
  const datePart = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")} ${weekday}`;
  const body =
    hour !== undefined
      ? `${datePart} ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
      : datePart;
  return active ? `<${body}>` : `[${body}]`;
}

export function formatCalcDate(value) {
  const v = value.v;
  if (v.t === "int") {
    if (v.v < 1n || v.v > 3652059n)
      fail("Date result is outside the supported Org timestamp range (0001–9999).");
    const { y, m, d } = civilFromCalcDay(Number(v.v));
    return formatOrgTimestamp(y, m, d);
  }
  const [num, den] = rational(v);
  let q = num / den;
  let r = num % den;
  if (r < 0n) {
    q -= 1n;
    r += den;
  }
  let day = Number(q);
  // Round fractional day to nearest second (matching Calc math-date-to-dt).
  let totalSeconds = Number((r * 86400n * 2n + den) / (2n * den));
  if (totalSeconds >= 86400) {
    day += 1;
    totalSeconds = 0;
  }
  if (!Number.isFinite(day) || day < 1 || day > 3652059)
    fail("Date result is outside the supported Org timestamp range (0001–9999).");
  const { y, m, d } = civilFromCalcDay(day);
  const hour = Math.floor(totalSeconds / 3600);
  const minute = Math.floor((totalSeconds % 3600) / 60);
  return formatOrgTimestamp(y, m, d, { hour, minute });
}

/** Match Org's org-table-time-string-to-seconds for ;T, ;t, and ;U modes. */
export function durationToSecondsText(text) {
  const s = String(text ?? "").trim();
  if (!s) return "0";
  const m = DURATION.exec(s);
  if (m) {
    const [, sign, hs, ms, ss] = m;
    const prefix = sign === "-" ? "-" : "";
    const base = BigInt(hs) * 3600n + BigInt(ms) * 60n;
    if (!ss) return prefix + base.toString();
    if (!ss.includes(".")) return prefix + (base + BigInt(ss)).toString();
    const total = Number(base) + Number(ss);
    return prefix + String(total);
  }
  if (PLAIN_SECONDS.test(s)) return s;
  return "0";
}

/** Match Org's org-table-time-seconds-to-string for ;T, ;t, and ;U modes. */
export function formatDurationSeconds(seconds, mode, formatFixed2) {
  if (!Number.isFinite(seconds)) fail("Duration result is not finite.");
  const negative = seconds < 0;
  const sign = negative ? "-" : "";
  const absSecs = Math.abs(seconds);
  if (mode === "t") return sign + formatFixed2(absSecs / 3600);
  const total = Math.trunc(absSecs);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const hh = String(h).padStart(2, "0");
  const mm = String(m).padStart(2, "0");
  if (mode === "U") return `${sign}${hh}:${mm}`;
  const ss = String(s).padStart(2, "0");
  return `${sign}${hh}:${mm}:${ss}`;
}
