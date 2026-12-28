const crypto = require("node:crypto");
const https = require("node:https");

const API_URL = "https://sa-mp.co.id/api/server.php";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
  "AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/123.0.0.0 Safari/537.36";

const SCHEMA_VERSION = 2;
const BUCKET_5M = 5 * 60;
const BUCKET_60M = 60 * 60;
const RAW_RETENTION_SECONDS = 25 * 60 * 60; // 25 jam data per menit
const AGG5_RETENTION_SECONDS = 3 * 24 * 60 * 60; // 3 hari bucket 5 menit
const AGG60_RETENTION_SECONDS = 100 * 24 * 60 * 60; // 100 hari bucket 1 jam (untuk leaderboard bulanan)
const CLEANUP_INTERVAL_SECONDS = 5 * 60; // bersihkan data lama tiap 5 menit
const COLLECT_LOCK_TTL_MS = 50_000;

function toServerKey(ip, port) {
  return `${String(ip).replaceAll(".", "_")}:${Number(port)}`;
}

function encodeWeather(value) {
  const text = value == null ? "" : String(value).trim();
  if (!text) return "";
  return /^-?\d+$/.test(text) ? Number(text) : text;
}

function normalizeRecords(payload, timestamp) {
  if (!Array.isArray(payload)) return [];
  const records = [];
  for (const item of payload) {
    if (!item || typeof item !== "object") continue;
    const ip = item.ipAddress || item.ip;
    const port = item.port;
    const onlinePlayers = item.onlinePlayers;
    const maxplayers = item.maxplayers;
    if (!ip || port == null || onlinePlayers == null || maxplayers == null) continue;

    const onlineValue = item.online == null ? 1 : Number(item.online);
    const online = Number.isFinite(onlineValue) ? (onlineValue ? 1 : 0) : 1;
    const worldtimeValue = item.worldtime ?? item.time ?? "";

    records.push({
      timestamp,
      ip: String(ip),
      port: Number(port),
      hostname: String(item.hostname || ""),
      gamemode: String(item.gamemode || ""),
      mapname: String(item.mapname || item.map || ""),
      onlinePlayers: Number(onlinePlayers),
      maxplayers: Number(maxplayers),
      worldtime: String(worldtimeValue),
      weather: encodeWeather(item.weather),
      online,
    });
  }
  return records;
}

async function fetchPayload(timeoutMs = 30_000) {
  return await new Promise((resolve, reject) => {
    const request = https.request(
      API_URL,
      {
        method: "GET",
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
        },
        timeout: timeoutMs,
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          const status = response.statusCode || 0;
          const bodyText = Buffer.concat(chunks).toString("utf8");
          if (status < 200 || status >= 300) {
            const error = new Error(`Upstream HTTP ${status}`);
            error.upstreamStatus = status;
            error.upstreamBody = bodyText.slice(0, 300);
            reject(error);
            return;
          }
          try {
            resolve(JSON.parse(bodyText));
          } catch (parseError) {
            const error = new Error("Upstream JSON parse failed");
            error.cause = parseError;
            error.upstreamBody = bodyText.slice(0, 300);
            reject(error);
          }
        });
      }
    );
    request.on("timeout", () => request.destroy(new Error("Upstream timeout")));
    request.on("error", (error) => reject(error));
    request.end();
  });
}

function mergeAggregateRows(existingRows, rawRows) {
  const map = new Map();
  if (Array.isArray(existingRows)) {
    for (const row of existingRows) {
      if (!Array.isArray(row) || row.length < 8) continue;
      const idx = Number(row[0]);
      if (!Number.isFinite(idx)) continue;
      const samples = Number(row[2]) || 0;
      const onlineSamples = row.length >= 9 ? Number(row[8]) || 0 : samples;
      const copy = row.slice(0, 9);
      copy[0] = idx;
      copy[8] = onlineSamples;
      map.set(idx, copy);
    }
  }

  for (const raw of rawRows) {
    const idx = Number(raw[0]);
    const players = Number(raw[1]) || 0;
    const maxplayers = Number(raw[2]) || 0;
    const weather = raw[3] ?? "";
    const worldtime = String(raw[4] ?? "");
    const online = Number(raw[5]) ? 1 : 0;
    const timestamp = Number(raw[6]);
    const existing = map.get(idx);

    if (!existing) {
      map.set(idx, [idx, players, 1, players, maxplayers, weather, worldtime, timestamp, online]);
      continue;
    }

    existing[1] = Number(existing[1]) + players;
    existing[2] = (Number(existing[2]) || 0) + 1;
    existing[3] = Math.max(Number(existing[3]) || 0, players);
    existing[4] = maxplayers;
    existing[5] = weather;
    existing[6] = worldtime;
    existing[7] = timestamp;
    existing[8] = (Number(existing[8]) || 0) + online;
    map.set(idx, existing);
  }

  return Array.from(map.values()).sort((left, right) => Number(left[0]) - Number(right[0]));
}

function wibDayKey(unixSeconds) {
  const shifted = new Date((Number(unixSeconds) + 7 * 3600) * 1000);
  return shifted.toISOString().slice(0, 10);
}

function round2(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function aggregateRowsToArray(rows) {
  if (Array.isArray(rows)) return rows;
  if (rows && typeof rows === "object") {
    return Object.keys(rows)
      .map(Number)
      .filter(Number.isFinite)
      .sort((a, b) => a - b)
      .map((key) => rows[key]);
  }
  return [];
}

function mergeDailyLive(existingDay, dayKey, timestamp, totalPlayers, perServer) {
  const base = existingDay && typeof existingDay === "object" ? existingDay : {};
  const baseTotal = base.total && typeof base.total === "object" ? base.total : {};
  const baseSamples = Number(baseTotal.samples) || 0;
  const baseSum = Number.isFinite(Number(baseTotal.sum))
    ? Number(baseTotal.sum)
    : (Number(baseTotal.avg) || 0) * baseSamples;
  const samples = baseSamples + 1;
  const sum = baseSum + (Number(totalPlayers) || 0);
  const total = {
    sum: round2(sum),
    samples,
    avg: round2(sum / samples),
    peak: Math.max(Number(baseTotal.peak) || 0, Number(totalPlayers) || 0),
  };
  const servers = { ...(base.servers && typeof base.servers === "object" ? base.servers : {}) };
  (perServer || []).forEach((item) => {
    const before = servers[item.key] && typeof servers[item.key] === "object" ? servers[item.key] : {};
    const bSamples = Number(before.samples) || 0;
    const bSum = Number.isFinite(Number(before.sum)) ? Number(before.sum) : (Number(before.avg) || 0) * bSamples;
    const nSamples = bSamples + 1;
    const nSum = bSum + (Number(item.players) || 0);
    servers[item.key] = {
      sum: round2(nSum),
      samples: nSamples,
      avg: round2(nSum / nSamples),
      peak: Math.max(Number(before.peak) || 0, Number(item.players) || 0),
    };
  });
  return {
    date: base.date || dayKey,
    total,
    servers,
    updatedAt: timestamp,
  };
}

function aggregateAgg60ToDaily(aggValue, idxToKey, skipFromBucket = Infinity) {
  const byDay = new Map();
  const bucketKeys = Object.keys(aggValue || {})
    .map(Number)
    .filter(Number.isFinite)
    .sort((left, right) => left - right);
  for (const bucketTs of bucketKeys) {
    if (bucketTs >= skipFromBucket) continue;
    const rows = aggregateRowsToArray(aggValue[String(bucketTs)]);
    if (!rows.length) continue;
    const dayKey = wibDayKey(bucketTs);
    if (!byDay.has(dayKey)) {
      byDay.set(dayKey, { total: { sum: 0, samples: 0, peak: 0 }, servers: new Map() });
    }
    const day = byDay.get(dayKey);
    let bucketSamples = 0;
    let hourAvgSum = 0;
    let hourPeakSum = 0;
    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 8) continue;
      const idx = Number(row[0]);
      const key = idxToKey.get(idx);
      if (!key) continue;
      const sumPlayers = Number(row[1]) || 0;
      const samples = Number(row[2]) || 0;
      if (samples <= 0) continue;
      const peak = Number(row[3]) || 0;
      bucketSamples = Math.max(bucketSamples, samples);
      hourAvgSum += sumPlayers / samples;
      hourPeakSum += peak;
      const stats = day.servers.get(key) || { sum: 0, samples: 0, peak: 0 };
      stats.sum += sumPlayers;
      stats.samples += samples;
      stats.peak = Math.max(stats.peak, peak);
      day.servers.set(key, stats);
    }
    if (bucketSamples > 0) {
      day.total.sum += hourAvgSum * bucketSamples;
      day.total.samples += bucketSamples;
      day.total.peak = Math.max(day.total.peak, Math.round(hourPeakSum));
    }
  }
  return byDay;
}

function mergeDailyAddition(existingDay, addition, dayKey, timestamp) {
  const base = existingDay && typeof existingDay === "object" ? existingDay : {};
  const baseTotal = base.total && typeof base.total === "object" ? base.total : {};
  const baseSamples = Number(baseTotal.samples) || 0;
  const baseSum = Number.isFinite(Number(baseTotal.sum))
    ? Number(baseTotal.sum)
    : (Number(baseTotal.avg) || 0) * baseSamples;
  const addTotal = addition && addition.total ? addition.total : { sum: 0, samples: 0, peak: 0 };
  const samples = baseSamples + (Number(addTotal.samples) || 0);
  const sum = baseSum + (Number(addTotal.sum) || 0);
  const total = {
    sum: round2(sum),
    samples,
    avg: samples > 0 ? round2(sum / samples) : 0,
    peak: Math.max(Number(baseTotal.peak) || 0, Number(addTotal.peak) || 0),
  };
  const servers = { ...(base.servers && typeof base.servers === "object" ? base.servers : {}) };
  const additionServers = addition && addition.servers ? addition.servers : new Map();
  for (const [key, stats] of additionServers.entries()) {
    const before = servers[key] && typeof servers[key] === "object" ? servers[key] : {};
    const bSamples = Number(before.samples) || 0;
    const bSum = Number.isFinite(Number(before.sum)) ? Number(before.sum) : (Number(before.avg) || 0) * bSamples;
    const nSamples = bSamples + (Number(stats.samples) || 0);
    const nSum = bSum + (Number(stats.sum) || 0);
    servers[key] = {
      sum: round2(nSum),
      samples: nSamples,
      avg: nSamples > 0 ? round2(nSum / nSamples) : 0,
      peak: Math.max(Number(before.peak) || 0, Number(stats.peak) || 0),
    };
  }
  return {
    date: base.date || dayKey,
    total,
    servers,
    updatedAt: timestamp,
  };
}

const DAILY_BACKFILL_BATCH = 400;

async function backfillDailyFromAgg60(db, catalog, liveStartTs, timestamp, meta) {
  const safeMeta = meta && typeof meta === "object" ? meta : {};
  if (safeMeta.dailyBackfillDone) {
    return null;
  }
  const cursor = Number(safeMeta.dailyBackfillUntil) || 0;
  const startKey = String(cursor > 0 ? cursor + 1 : 0);
  const snap = await db
    .ref("agg60")
    .orderByKey()
    .startAt(startKey)
    .limitToFirst(DAILY_BACKFILL_BATCH)
    .once("value");
  const aggValue = snap.val() || {};
  const bucketKeys = Object.keys(aggValue)
    .map(Number)
    .filter(Number.isFinite)
    .sort((left, right) => left - right);
  if (!bucketKeys.length) {
    await db.ref("meta").update({ dailyBackfillDone: true });
    return { days: 0, buckets: 0, done: true };
  }
  const idxToKey = new Map();
  Object.keys(catalog || {}).forEach((key) => {
    const idx = Number(catalog[key] && catalog[key].idx);
    if (Number.isFinite(idx)) idxToKey.set(idx, key);
  });
  const liveStartBucket = Math.floor(Number(liveStartTs || 0) / BUCKET_60M) * BUCKET_60M;
  const byDay = aggregateAgg60ToDaily(aggValue, idxToKey, liveStartBucket);
  const dayKeys = Array.from(byDay.keys()).sort();
  const lastBucket = bucketKeys[bucketKeys.length - 1];
  const batchDone = bucketKeys.length < DAILY_BACKFILL_BATCH;
  let writtenDays = 0;
  if (dayKeys.length) {
    const existingSnaps = await Promise.all(dayKeys.map((dayKey) => db.ref(`daily/${dayKey}`).once("value")));
    const updates = {};
    dayKeys.forEach((dayKey, index) => {
      updates[`daily/${dayKey}`] = mergeDailyAddition(
        existingSnaps[index].val(),
        byDay.get(dayKey),
        dayKey,
        timestamp
      );
      writtenDays += 1;
    });
    updates["meta/dailyBackfillUntil"] = lastBucket;
    if (batchDone) updates["meta/dailyBackfillDone"] = true;
    await db.ref().update(updates);
  } else {
    const metaUpdate = { "meta/dailyBackfillUntil": lastBucket };
    if (batchDone) metaUpdate["meta/dailyBackfillDone"] = true;
    await db.ref().update(metaUpdate);
  }
  return { days: writtenDays, buckets: bucketKeys.length, done: batchDone };
}

async function deleteOldKeys(db, path, cutoffTimestamp) {
  let deleted = 0;
  for (let i = 0; i < 20; i += 1) {
    const snapshot = await db
      .ref(path)
      .orderByKey()
      .endAt(String(cutoffTimestamp))
      .limitToFirst(500)
      .once("value");
    const value = snapshot.val() || {};
    const keys = Object.keys(value);
    if (!keys.length) break;

    const updates = {};
    for (const key of keys) {
      updates[`${path}/${key}`] = null;
    }
    await db.ref().update(updates);
    deleted += keys.length;
    if (keys.length < 500) break;
  }
  return deleted;
}

async function cleanupOldData(db, nowSeconds) {
  const [raw, agg5, agg60] = await Promise.all([
    deleteOldKeys(db, "snapshots", nowSeconds - RAW_RETENTION_SECONDS),
    deleteOldKeys(db, "agg5", nowSeconds - AGG5_RETENTION_SECONDS),
    deleteOldKeys(db, "agg60", nowSeconds - AGG60_RETENTION_SECONDS),
  ]);
  return { raw, agg5, agg60 };
}

async function acquireCollectLock(db) {
  const token = crypto.randomBytes(8).toString("hex");
  const nowMs = Date.now();
  const lockRef = db.ref("locks/collect");
  const result = await lockRef.transaction((current) => {
    if (current && typeof current === "object" && Number(current.until) > nowMs) {
      return; // abort: proses lain sedang collect
    }
    return { token, until: nowMs + COLLECT_LOCK_TTL_MS };
  });
  if (!result.committed) return null;
  return { ref: lockRef, token };
}

async function releaseCollectLock(lock) {
  if (!lock) return;
  try {
    await lock.ref.transaction((current) => {
      if (current && current.token === lock.token) return null;
      return current;
    });
  } catch {
    // biarkan lock kedaluwarsa sendiri
  }
}

/**
 * Ambil snapshot dari SA-MP lalu simpan dalam format ringkas:
 * snapshots/<ts>  -> [[idx, onlinePlayers, maxplayers, weather, worldtime, online], ...]
 * agg5/<bucket>   -> [[idx, sumPlayers, samples, peak, maxplayers, weather, worldtime, lastTs, onlineSamples], ...]
 * agg60/<bucket>  -> format sama seperti agg5 (bucket per jam)
 * servers/<key>   -> metadata server + idx
 * latest          -> snapshot terakhir (timestamp, totalPlayers, activeServers, rows)
 *
 * `state.catalog` opsional untuk proses loop (cache katalog di memori).
 * Semua penulisan memakai lock global supaya dua collector (GitHub Actions,
 * self-heal Vercel, cron) tidak saling menimpa data atau memberi index ganda.
 */
async function collectOnce(db, { timeoutMs = 30_000, state = null, timestamp: fixedTimestamp = null } = {}) {
  const lock = await acquireCollectLock(db);
  if (!lock) {
    return { ok: true, skipped: true, reason: "collect-lock-busy" };
  }

  try {
    const timestamp = Number(fixedTimestamp) || Math.floor(Date.now() / 1000);
    const payload = await fetchPayload(timeoutMs);
    const records = normalizeRecords(payload, timestamp);
    if (!records.length) {
      throw new Error("Upstream returned no valid server records");
    }

    // Dedupe berdasarkan ip:port (server terakhir menang jika ada duplikat).
    const deduped = new Map();
    for (const record of records) {
      deduped.set(toServerKey(record.ip, record.port), record);
    }
    const uniqueRecords = Array.from(deduped.values());

    const bucket5 = Math.floor(timestamp / BUCKET_5M) * BUCKET_5M;
    const bucket60 = Math.floor(timestamp / BUCKET_60M) * BUCKET_60M;
    const dayKey = wibDayKey(timestamp);

    const useCache = Boolean(state && state.catalog && typeof state.catalog === "object");
    const reads = [
      db.ref("meta").once("value"),
      db.ref(`agg5/${bucket5}`).once("value"),
      db.ref(`agg60/${bucket60}`).once("value"),
      db.ref(`daily/${dayKey}`).once("value"),
    ];
    if (!useCache) {
      reads.push(db.ref("servers").once("value"));
    }

    const [metaSnap, agg5Snap, agg60Snap, dailySnap, serversSnap] = await Promise.all(reads);
    const meta = metaSnap.val() || {};
    let catalog = useCache ? state.catalog : serversSnap.val() || {};

    // Kalau cache dipakai tapi ada server baru, refresh katalog sekali dari DB
    // supaya tidak bentrok dengan proses lain.
    let newRecords = uniqueRecords.filter((record) => !catalog[toServerKey(record.ip, record.port)]);
    if (useCache && newRecords.length) {
      const fresh = (await db.ref("servers").once("value")).val() || {};
      for (const key of Object.keys(fresh)) catalog[key] = fresh[key];
      newRecords = uniqueRecords.filter((record) => !catalog[toServerKey(record.ip, record.port)]);
    }

    const updates = {};

    if (newRecords.length) {
      const seqRef = db.ref("meta/nextIndex");
      const tx = await seqRef.transaction((current) => {
        const base = Number(current || 0);
        return (Number.isFinite(base) ? base : 0) + newRecords.length;
      });
      const finalSeq = Number(tx.snapshot.val() || newRecords.length);
      const startIndex = finalSeq - newRecords.length + 1;

      newRecords.forEach((record, offset) => {
        const key = toServerKey(record.ip, record.port);
        const idx = startIndex + offset;
        const initialNames = record.hostname ? [{ name: record.hostname, ts: timestamp }] : [];
        const initialActiveTs = record.onlinePlayers >= 2 ? timestamp : 0;
        catalog[key] = {
          idx,
          ip: record.ip,
          port: record.port,
          hostname: record.hostname,
          gamemode: record.gamemode,
          mapname: record.mapname,
          firstSeenTs: timestamp,
          lastSeenTs: timestamp,
          lastActiveTs: initialActiveTs,
          recordPeak: record.onlinePlayers,
          recordTs: timestamp,
          names: initialNames,
        };
        updates[`servers/${key}`] = {
          idx,
          ip: record.ip,
          port: record.port,
          hostname: record.hostname,
          gamemode: record.gamemode,
          mapname: record.mapname,
          firstSeen: timestamp,
          firstSeenTs: timestamp,
          lastSeenTs: timestamp,
          lastActiveTs: initialActiveTs,
          recordPeak: record.onlinePlayers,
          recordTs: timestamp,
          names: initialNames,
        };
      });
    }

    // Rekam jejak server (firstSeenTs, lastSeenTs, lastActiveTs, recordPeak, names[] max 5)
    // + update metadata kalau hostname/gamemode/mapname berubah.
    for (const record of uniqueRecords) {
      const key = toServerKey(record.ip, record.port);
      const entry = catalog[key];
      if (!entry) continue;

      const firstSeenTs = Number(entry.firstSeenTs) || Number(entry.firstSeen) || timestamp;
      if (Number(entry.firstSeenTs) !== firstSeenTs) {
        entry.firstSeenTs = firstSeenTs;
        updates[`servers/${key}/firstSeenTs`] = firstSeenTs;
      }

      let names = Array.isArray(entry.names) ? entry.names.slice() : [];
      if (entry.hostname !== record.hostname) {
        if (!names.length && entry.hostname) {
          names.push({ name: entry.hostname, ts: firstSeenTs });
        }
        entry.hostname = record.hostname;
        updates[`servers/${key}/hostname`] = record.hostname;
        if (record.hostname) {
          const last = names[names.length - 1];
          if (!last || last.name !== record.hostname) {
            names.push({ name: record.hostname, ts: timestamp });
          }
          while (names.length > 5) names.shift();
          entry.names = names;
          updates[`servers/${key}/names`] = names;
        }
      } else if (!Array.isArray(entry.names) && record.hostname) {
        names = [{ name: record.hostname, ts: firstSeenTs }];
        entry.names = names;
        updates[`servers/${key}/names`] = names;
      }

      entry.lastSeenTs = timestamp;
      updates[`servers/${key}/lastSeenTs`] = timestamp;

      if (record.onlinePlayers >= 2) {
        entry.lastActiveTs = timestamp;
        updates[`servers/${key}/lastActiveTs`] = timestamp;
      } else if (entry.lastActiveTs === undefined) {
        entry.lastActiveTs = 0;
      }

      const prevRecordPeak = Number(entry.recordPeak) || 0;
      if (record.onlinePlayers > prevRecordPeak) {
        entry.recordPeak = record.onlinePlayers;
        entry.recordTs = timestamp;
        updates[`servers/${key}/recordPeak`] = record.onlinePlayers;
        updates[`servers/${key}/recordTs`] = timestamp;
      } else if (entry.recordPeak === undefined) {
        entry.recordPeak = prevRecordPeak;
        if (!Number(entry.recordTs)) {
          entry.recordTs = entry.firstSeenTs || timestamp;
          updates[`servers/${key}/recordTs`] = entry.recordTs;
        }
        updates[`servers/${key}/recordPeak`] = prevRecordPeak;
      }

      if (entry.gamemode !== record.gamemode) {
        entry.gamemode = record.gamemode;
        updates[`servers/${key}/gamemode`] = record.gamemode;
      }
      if (entry.mapname !== record.mapname) {
        entry.mapname = record.mapname;
        updates[`servers/${key}/mapname`] = record.mapname;
      }
    }

    const rawRows = [];
    const aggInputRows = [];
    const perServerDaily = [];
    let totalPlayers = 0;
    let activeServers = 0;

    for (const record of uniqueRecords) {
      const key = toServerKey(record.ip, record.port);
      const idx = Number(catalog[key] && catalog[key].idx);
      if (!Number.isFinite(idx)) continue;

      const row = [
        idx,
        record.onlinePlayers,
        record.maxplayers,
        record.weather,
        record.worldtime,
        record.online,
      ];
      rawRows.push(row);
      aggInputRows.push([idx, record.onlinePlayers, record.maxplayers, record.weather, record.worldtime, record.online, timestamp]);
      perServerDaily.push({ key, players: record.onlinePlayers });
      totalPlayers += record.onlinePlayers;
      if (record.online && record.onlinePlayers > 0) activeServers += 1;
    }

    rawRows.sort((left, right) => Number(left[0]) - Number(right[0]));
    aggInputRows.sort((left, right) => Number(left[0]) - Number(right[0]));

    const nextAgg5 = mergeAggregateRows(agg5Snap.val(), aggInputRows);
    const nextAgg60 = mergeAggregateRows(agg60Snap.val(), aggInputRows);

    updates[`snapshots/${timestamp}`] = rawRows;
    updates[`agg5/${bucket5}`] = nextAgg5;
    updates[`agg60/${bucket60}`] = nextAgg60;
    updates["latest"] = {
      timestamp,
      totalPlayers,
      activeServers,
      rows: rawRows,
    };

    updates["meta/schemaVersion"] = SCHEMA_VERSION;
    updates["meta/startedAt"] = meta.startedAt || timestamp;
    updates["meta/updatedAt"] = timestamp;
    updates["meta/lastCollectAt"] = timestamp;

    const dailyLiveStartTs = Number(meta.dailyLiveStartTs) || timestamp;
    updates["meta/dailyLiveStartTs"] = dailyLiveStartTs;
    updates[`daily/${dayKey}`] = mergeDailyLive(
      dailySnap.val(),
      dayKey,
      timestamp,
      totalPlayers,
      perServerDaily
    );

    const cleanupDue =
      !meta.lastCleanupAt || timestamp - Number(meta.lastCleanupAt) >= CLEANUP_INTERVAL_SECONDS;
    if (cleanupDue) {
      updates["meta/lastCleanupAt"] = timestamp;
    }

    await db.ref().update(updates);

    if (state && typeof state === "object") {
      state.catalog = catalog;
    }

    let dailyBackfill = null;
    if (!meta.dailyBackfillDone) {
      try {
        dailyBackfill = await backfillDailyFromAgg60(db, catalog, dailyLiveStartTs, timestamp, {
          dailyBackfillDone: Boolean(meta.dailyBackfillDone),
          dailyBackfillUntil: meta.dailyBackfillUntil,
        });
      } catch (error) {
        dailyBackfill = { error: error && error.message ? error.message : "daily backfill failed" };
      }
    }

    let cleanup = null;
    if (cleanupDue) {
      try {
        cleanup = await cleanupOldData(db, timestamp);
      } catch (error) {
        cleanup = { error: error && error.message ? error.message : "cleanup failed" };
      }
    }

    return {
      ok: true,
      timestamp,
      servers: rawRows.length,
      totalPlayers,
      activeServers,
      newServers: newRecords.length,
      ...(dailyBackfill ? { dailyBackfill } : {}),
      ...(cleanup ? { cleanup } : {}),
    };
  } finally {
    await releaseCollectLock(lock);
  }
}

module.exports = {
  SCHEMA_VERSION,
  BUCKET_5M,
  BUCKET_60M,
  RAW_RETENTION_SECONDS,
  AGG5_RETENTION_SECONDS,
  AGG60_RETENTION_SECONDS,
  toServerKey,
  encodeWeather,
  normalizeRecords,
  fetchPayload,
  mergeAggregateRows,
  wibDayKey,
  round2,
  mergeDailyLive,
  aggregateAgg60ToDaily,
  mergeDailyAddition,
  backfillDailyFromAgg60,
  DAILY_BACKFILL_BATCH,
  cleanupOldData,
  collectOnce,
};
