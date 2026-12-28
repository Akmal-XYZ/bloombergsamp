const MAX_DAYS = 366;
const TREND_DAYS = 7;
const TREND_LIMIT = 5;

function round2(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function shiftDate(dateKey, offsetDays) {
  const base = new Date(`${dateKey}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().slice(0, 10);
}

function parseDays(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(1, Math.min(MAX_DAYS, Math.floor(n)));
}

function normalizeNames(rawNames, hostname, fallbackTs) {
  let list = [];
  if (Array.isArray(rawNames)) {
    list = rawNames;
  } else if (rawNames && typeof rawNames === "object") {
    list = Object.keys(rawNames)
      .sort()
      .map((key) => rawNames[key]);
  }
  const names = list
    .filter((item) => item && typeof item === "object" && item.name)
    .map((item) => ({ name: String(item.name), ts: Number(item.ts) || 0 }));
  if (!names.length && hostname) {
    names.push({ name: String(hostname), ts: Number(fallbackTs) || 0 });
  }
  return names.slice(-5);
}

function weightedAvg(days, valueKey) {
  let sum = 0;
  let samples = 0;
  let plainSum = 0;
  let count = 0;
  (days || []).forEach((day) => {
    const value = Number(day[valueKey]);
    if (!Number.isFinite(value)) return;
    const weight = Math.max(0, Number(day.samples) || 0);
    plainSum += value;
    count += 1;
    if (weight > 0) {
      sum += value * weight;
      samples += weight;
    }
  });
  if (samples > 0) return sum / samples;
  return count > 0 ? plainSum / count : null;
}

function buildTrends(dates, serverDailyByKey, catalogByKey) {
  const result = {
    ready: false,
    windowDays: TREND_DAYS,
    currentDates: 0,
    previousDates: 0,
    rising: [],
    shrinking: [],
  };
  if (!dates.length) return result;
  const lastDate = dates[dates.length - 1];
  const currentStart = shiftDate(lastDate, -(TREND_DAYS - 1));
  const previousEnd = shiftDate(lastDate, -TREND_DAYS);
  const previousStart = shiftDate(lastDate, -(TREND_DAYS * 2 - 1));
  const currentSet = new Set(dates.filter((date) => date >= currentStart && date <= lastDate));
  const previousSet = new Set(dates.filter((date) => date >= previousStart && date <= previousEnd));
  result.currentDates = currentSet.size;
  result.previousDates = previousSet.size;
  if (currentSet.size < 2 || previousSet.size < 2) {
    return result;
  }
  result.ready = true;

  const rising = [];
  const shrinking = [];
  serverDailyByKey.forEach((series, key) => {
    const current = series.filter((item) => currentSet.has(item.date));
    const previous = series.filter((item) => previousSet.has(item.date));
    if (current.length < 2 || previous.length < 2) return;
    const curAvg = weightedAvg(current, "avg");
    const prevAvg = weightedAvg(previous, "avg");
    if (curAvg === null || prevAvg === null || prevAvg <= 0) return;
    const deltaAbs = curAvg - prevAvg;
    const deltaPct = (deltaAbs / prevAvg) * 100;
    const meta = catalogByKey.get(key) || {};
    const item = {
      key,
      id: `${meta.ip || ""}:${meta.port || 0}`,
      hostname: String(meta.hostname || key),
      gamemode: String(meta.gamemode || ""),
      prevAvg: round2(prevAvg),
      curAvg: round2(curAvg),
      deltaAbs: round2(deltaAbs),
      deltaPct: round2(deltaPct),
      curDays: current.length,
      prevDays: previous.length,
    };
    if (deltaPct >= 10 && curAvg - prevAvg >= 0.5) {
      rising.push(item);
    }
    if (deltaPct <= -10 && prevAvg >= 5) {
      shrinking.push(item);
    }
  });

  rising.sort((a, b) => b.deltaPct - a.deltaPct);
  shrinking.sort((a, b) => a.deltaPct - b.deltaPct);
  result.rising = rising.slice(0, TREND_LIMIT);
  result.shrinking = shrinking.slice(0, TREND_LIMIT);
  return result;
}

module.exports = {
  MAX_DAYS,
  TREND_DAYS,
  TREND_LIMIT,
  round2,
  shiftDate,
  parseDays,
  normalizeNames,
  weightedAvg,
  buildTrends,
};
