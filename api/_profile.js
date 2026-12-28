/* ISSG profile builder — pure function supaya bisa diuji tanpa Firebase. */
const { parseWorldtimeHour } = require("./_collector");

const RAIN_IDS = [8, 16];

function round2(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function round1(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

function asNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeTags(value) {
  if (Array.isArray(value)) return value.map((item) => String(item == null ? "" : item)).filter(Boolean);
  if (typeof value === "string" && value.trim()) return value.split(",").map((s) => s.trim()).filter(Boolean);
  return [];
}

function normalizeNames(rawNames, hostname, fallbackTs) {
  let list = [];
  if (Array.isArray(rawNames)) list = rawNames;
  else if (rawNames && typeof rawNames === "object") {
    list = Object.keys(rawNames).sort().map((key) => rawNames[key]);
  }
  const names = list
    .filter((item) => item && typeof item === "object" && item.name)
    .map((item) => ({ name: String(item.name), ts: Number(item.ts) || 0 }));
  if (!names.length && hostname) names.push({ name: String(hostname), ts: Number(fallbackTs) || 0 });
  return names.slice(-5);
}

function isNightHour(hour) {
  return Number.isFinite(hour) && (hour >= 19 || hour <= 4);
}

function sumWeather(wx) {
  const out = {};
  if (!wx || typeof wx !== "object") return out;
  Object.keys(wx).forEach((id) => {
    const minutes = asNumber(wx[id]);
    if (minutes > 0) out[id] = (out[id] || 0) + minutes;
  });
  return out;
}

function topWeatherOf(wx) {
  const entries = Object.keys(wx || {})
    .map((id) => ({ id, minutes: asNumber(wx[id]) }))
    .filter((item) => item.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes);
  if (!entries.length) return null;
  const total = entries.reduce((sum, item) => sum + item.minutes, 0);
  return { id: entries[0].id, minutes: entries[0].minutes, pct: round2((entries[0].minutes / total) * 100) };
}

function rainMinutesOf(wx) {
  return RAIN_IDS.reduce((sum, id) => sum + asNumber(wx && wx[id]), 0);
}

function totalMinutesOf(wx) {
  return Object.values(wx || {}).reduce((sum, value) => sum + asNumber(value), 0);
}

function classifyClock(values, samples, sync) {
  const entries = Object.keys(values || {})
    .map((key) => ({ key, hour: parseWorldtimeHour(key), count: asNumber(values[key]) }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);
  const total = Math.max(0, asNumber(samples));
  if (!total || !entries.length) {
    return { kind: "unknown", topValue: null, topSharePct: 0, syncPct: 0, ready: false };
  }
  const top = entries[0];
  const topSharePct = (top.count / total) * 100;
  const syncPct = (asNumber(sync) / total) * 100;
  let kind = "own";
  if (topSharePct >= 95) {
    kind = isNightHour(top.hour) ? "night" : "day";
  } else if (syncPct >= 80) {
    kind = "sync";
  }
  return {
    kind,
    topValue: top.key,
    topHour: top.hour,
    topSharePct: round2(topSharePct),
    syncPct: round2(syncPct),
    ready: total >= 60,
  };
}

function mergeHourAvg(days) {
  const sum = new Array(24).fill(0);
  const weight = new Array(24).fill(0);
  (days || []).forEach((day) => {
    const avg = Array.isArray(day.hourAvg) ? day.hourAvg : [];
    const n = Array.isArray(day.hourN) ? day.hourN : [];
    for (let h = 0; h < 24; h += 1) {
      const value = asNumber(avg[h]);
      const w = Math.max(0, asNumber(n[h]));
      if (w > 0 && value > 0) {
        sum[h] += value * w;
        weight[h] += w;
      } else if (value > 0) {
        // Data lama/backfill mungkin hanya punya hourAvg tanpa hourN.
        sum[h] += value;
        weight[h] += 1;
      }
    }
  });
  const hourAvg = sum.map((value, h) => (weight[h] > 0 ? round2(value / weight[h]) : 0));
  let peakHour = -1;
  let peakValue = 0;
  hourAvg.forEach((value, h) => {
    if (value > peakValue) {
      peakValue = value;
      peakHour = h;
    }
  });
  let wakeHour = -1;
  if (peakHour >= 0 && peakValue > 0) {
    const threshold = peakValue * 0.5;
    for (let h = 0; h < 24; h += 1) {
      if (hourAvg[h] >= threshold) {
        wakeHour = h;
        break;
      }
    }
  }
  return {
    hourAvg,
    hourWeight: weight,
    peakHour,
    peakValue: round2(peakValue),
    wakeHour,
  };
}

function mergeClockDays(days) {
  let samples = 0;
  let sync = 0;
  const values = {};
  (days || []).forEach((day) => {
    const clock = day.clock && typeof day.clock === "object" ? day.clock : null;
    if (!clock) return;
    samples += asNumber(clock.samples);
    sync += asNumber(clock.sync);
    Object.keys(clock.values || {}).forEach((key) => {
      const count = asNumber(clock.values[key]);
      if (count > 0) values[key] = (values[key] || 0) + count;
    });
  });
  return { ...classifyClock(values, samples, sync), samples, sync, values };
}

function mergeCrowdDays(days) {
  const totals = { medianPing: 0, newShare: 0, medianScore: 0 };
  const weights = { medianPing: 0, newShare: 0, medianScore: 0 };
  let samples = 0;
  (days || []).forEach((day) => {
    const crowd = day.crowd && typeof day.crowd === "object" ? day.crowd : null;
    if (!crowd) return;
    const w = Math.max(0, asNumber(crowd.samples));
    samples += w;
    ["medianPing", "newShare", "medianScore"].forEach((key) => {
      if (crowd[key] != null && Number.isFinite(Number(crowd[key])) && w > 0) {
        totals[key] += Number(crowd[key]) * w;
        weights[key] += w;
      }
    });
  });
  return {
    medianPing: weights.medianPing > 0 ? round2(totals.medianPing / weights.medianPing) : null,
    newShare: weights.newShare > 0 ? round2(totals.newShare / weights.newShare) : null,
    medianScore: weights.medianScore > 0 ? round2(totals.medianScore / weights.medianScore) : null,
    samples,
  };
}

function summarizeServer(days) {
  let samples = 0;
  let sum = 0;
  let peak = 0;
  let wx = {};
  let wxChanges = 0;
  let wxEstimated = 0;
  const list = [];
  (days || []).forEach((day) => {
    const n = Math.max(0, asNumber(day.samples));
    const avg = asNumber(day.avg);
    samples += n;
    sum += n > 0 ? avg * n : avg;
    peak = Math.max(peak, asNumber(day.peak));
    const dayWx = sumWeather(day.wx);
    Object.keys(dayWx).forEach((id) => {
      wx[id] = (wx[id] || 0) + dayWx[id];
    });
    wxChanges += asNumber(day.wxChanges);
    wxEstimated += asNumber(day.wxEstimated);
    const rainMinutes = rainMinutesOf(dayWx);
    const totalMinutes = totalMinutesOf(dayWx);
    list.push({
      date: day.date,
      avg: round2(avg),
      peak: asNumber(day.peak),
      samples: n,
      rainMinutes,
      totalMinutes,
      rainPct: totalMinutes > 0 ? round2((rainMinutes / totalMinutes) * 100) : null,
      wxChanges: asNumber(day.wxChanges),
      wxEstimated: asNumber(day.wxEstimated),
    });
  });
  const rainMinutes = rainMinutesOf(wx);
  const recordedMinutes = totalMinutesOf(wx);
  const hours = mergeHourAvg(days);
  const clock = mergeClockDays(days);
  const crowd = mergeCrowdDays(days);
  const topWeather = topWeatherOf(wx);
  const last = list.length ? list[list.length - 1] : null;
  return {
    days: list.length,
    samples,
    avg: samples > 0 ? round2(sum / samples) : 0,
    peak,
    lastDate: last ? last.date : null,
    lastAvg: last ? last.avg : null,
    wx,
    rainMinutes,
    recordedMinutes,
    rainPct: recordedMinutes > 0 ? round2((rainMinutes / recordedMinutes) * 100) : null,
    wxChanges,
    wxEstimatedMinutes: wxEstimated,
    estimated: wxEstimated > 0,
    topWeather,
    hourAvg: hours.hourAvg,
    peakHour: hours.peakHour,
    peakHourAvg: hours.peakValue,
    wakeHour: hours.wakeHour,
    clock,
    crowd,
    timeline: list,
  };
}

function buildProfile(options) {
  const opts = options || {};
  const latest = opts.latest && typeof opts.latest === "object" ? opts.latest : null;
  const serversValue = opts.servers && typeof opts.servers === "object" ? opts.servers : {};
  const dailyValue = opts.daily && typeof opts.daily === "object" ? opts.daily : {};
  const meta = opts.meta && typeof opts.meta === "object" ? opts.meta : {};
  const nowSeconds = asNumber(opts.nowSeconds, Math.floor(Date.now() / 1000));
  const generatedAt = asNumber(opts.generatedAt, nowSeconds);

  const dates = Object.keys(dailyValue)
    .filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key))
    .sort();

  const idxToKey = new Map();
  const serverKeys = Object.keys(serversValue).filter((key) => {
    const value = serversValue[key];
    return value && typeof value === "object" && Number.isFinite(Number(value.idx));
  });
  serverKeys.forEach((key) => idxToKey.set(Number(serversValue[key].idx), key));

  // Kumpulkan daily per server.
  const daysByKey = new Map();
  const issgWx = {};
  dates.forEach((date) => {
    const day = dailyValue[date] && typeof dailyValue[date] === "object" ? dailyValue[date] : {};
    const servers = day.servers && typeof day.servers === "object" ? day.servers : {};
    Object.keys(servers).forEach((key) => {
      const stat = servers[key] && typeof servers[key] === "object" ? servers[key] : {};
      const entry = {
        date,
        avg: asNumber(stat.avg),
        peak: asNumber(stat.peak),
        samples: asNumber(stat.samples),
        wx: stat.wx && typeof stat.wx === "object" ? stat.wx : {},
        wxChanges: asNumber(stat.wxChanges),
        wxEstimated: asNumber(stat.wxEstimated),
        hourAvg: Array.isArray(stat.hourAvg) ? stat.hourAvg : [],
        hourN: Array.isArray(stat.hourN) ? stat.hourN : [],
        clock: stat.clock && typeof stat.clock === "object" ? stat.clock : null,
        crowd: stat.crowd && typeof stat.crowd === "object" ? stat.crowd : null,
      };
      const dayWx = sumWeather(entry.wx);
      Object.keys(dayWx).forEach((id) => {
        issgWx[id] = (issgWx[id] || 0) + dayWx[id];
      });
      if (!daysByKey.has(key)) daysByKey.set(key, []);
      daysByKey.get(key).push(entry);
    });
  });

  // Snapshot terbaru per idx.
  const latestByKey = new Map();
  const rows = latest && Array.isArray(latest.rows) ? latest.rows : [];
  rows.forEach((row) => {
    if (!Array.isArray(row)) return;
    const idx = Number(row[0]);
    const key = idxToKey.get(idx);
    if (!key) return;
    latestByKey.set(key, {
      onlinePlayers: asNumber(row[1]),
      maxplayers: asNumber(row[2]),
      weather: row[3] == null ? "" : String(row[3]),
      worldtime: row[4] == null ? "" : String(row[4]),
      online: row[5] == null ? 1 : Number(row[5]) ? 1 : 0,
    });
  });

  // Agregat cuaca & jam snapshot terbaru.
  const latestWeather = {};
  let latestTotal = 0;
  let latestActive = 0;
  let nightPlayers = 0;
  let dayKnownPlayers = 0;
  rows.forEach((row) => {
    if (!Array.isArray(row)) return;
    const players = asNumber(row[1]);
    const online = row[5] == null ? 1 : Number(row[5]) ? 1 : 0;
    latestTotal += players;
    if (online && players > 0) latestActive += 1;
    const wxId = row[3] == null ? "" : String(row[3]);
    if (wxId !== "") {
      if (!latestWeather[wxId]) latestWeather[wxId] = { servers: 0, players: 0 };
      latestWeather[wxId].servers += 1;
      latestWeather[wxId].players += players;
    }
    const wh = parseWorldtimeHour(row[4]);
    if (wh !== null) {
      dayKnownPlayers += players;
      if (isNightHour(wh)) nightPlayers += players;
    }
  });
  const rainPlayers = RAIN_IDS.reduce((sum, id) => sum + asNumber(latestWeather[String(id)] && latestWeather[String(id)].players), 0);
  const rainServers = RAIN_IDS.reduce((sum, id) => sum + asNumber(latestWeather[String(id)] && latestWeather[String(id)].servers), 0);

  const servers = serverKeys
    .map((key) => {
      const value = serversValue[key];
      const days = daysByKey.get(key) || [];
      const summary = summarizeServer(days);
      const firstSeenTs = asNumber(value.firstSeenTs, asNumber(value.firstSeen));
      const createdAtTs = asNumber(value.createdAtTs);
      const nowRow = latestByKey.get(key) || null;
      return {
        key,
        id: `${value.ip}:${Number(value.port) || 0}`,
        idx: Number(value.idx),
        ip: String(value.ip || ""),
        port: asNumber(value.port),
        hostname: String(value.hostname || ""),
        gamemode: String(value.gamemode || ""),
        mapname: String(value.mapname || ""),
        code: String(value.code || ""),
        createdAt: String(value.createdAt || ""),
        createdAtTs,
        language: String(value.language || ""),
        tags: normalizeTags(value.tags),
        version: String(value.version || ""),
        weburl: String(value.weburl || ""),
        passworded: Boolean(value.passworded),
        logoUrl: String(value.logoUrl || ""),
        firstSeenTs,
        lastSeenTs: asNumber(value.lastSeenTs),
        lastActiveTs: asNumber(value.lastActiveTs),
        recordPeak: asNumber(value.recordPeak),
        recordTs: asNumber(value.recordTs),
        names: normalizeNames(value.names, value.hostname, firstSeenTs),
        now: nowRow,
        summary,
        days,
      };
    })
    .sort((a, b) => b.recordPeak - a.recordPeak || a.hostname.localeCompare(b.hostname));

  // Ranking terbaru berdasarkan pemain online (untuk dipakai UI/passport).
  const ranked = servers
    .slice()
    .sort((a, b) => {
      const ap = a.now ? a.now.onlinePlayers : -1;
      const bp = b.now ? b.now.onlinePlayers : -1;
      return bp - ap || b.recordPeak - a.recordPeak;
    });
  ranked.forEach((server, index) => {
    server.rank = index + 1;
  });

  const issgRecordedMinutes = totalMinutesOf(issgWx);
  const issgRainMinutes = rainMinutesOf(issgWx);
  const issgTop = topWeatherOf(issgWx);

  return {
    success: true,
    generatedAt,
    now: nowSeconds,
    meta: {
      schemaVersion: asNumber(meta.schemaVersion),
      startedAt: asNumber(meta.startedAt),
      dailyLiveStartTs: asNumber(meta.dailyLiveStartTs),
      days: dates.length,
      firstDate: dates[0] || null,
      lastDate: dates[dates.length - 1] || null,
    },
    latest: {
      timestamp: latest ? asNumber(latest.timestamp) : 0,
      totalPlayers: latest ? asNumber(latest.totalPlayers, latestTotal) : 0,
      activeServers: latest ? asNumber(latest.activeServers, latestActive) : 0,
      serverCount: servers.length,
      weather: latestWeather,
      rainPlayers,
      rainServers,
      rainPlayerShare: latestTotal > 0 ? round2((rainPlayers / latestTotal) * 100) : 0,
      nightPlayers,
      nightKnownPlayers: dayKnownPlayers,
      nightPlayerShare: dayKnownPlayers > 0 ? round2((nightPlayers / dayKnownPlayers) * 100) : 0,
    },
    issg: {
      days: dates.length,
      firstDate: dates[0] || null,
      lastDate: dates[dates.length - 1] || null,
      wx: issgWx,
      recordedMinutes: issgRecordedMinutes,
      rainMinutes: issgRainMinutes,
      rainPct: issgRecordedMinutes > 0 ? round2((issgRainMinutes / issgRecordedMinutes) * 100) : null,
      topWeather: issgTop,
    },
    servers,
  };
}

module.exports = {
  RAIN_IDS,
  round2,
  round1,
  isNightHour,
  sumWeather,
  topWeatherOf,
  rainMinutesOf,
  totalMinutesOf,
  classifyClock,
  mergeHourAvg,
  mergeClockDays,
  mergeCrowdDays,
  summarizeServer,
  buildProfile,
};
