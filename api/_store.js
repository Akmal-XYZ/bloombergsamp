const { SCHEMA_VERSION, collectOnce } = require("./_collector");

const CSV_HEADER =
  "timestamp,ip,port,hostname,gamemode,mapname,onlinePlayers,maxplayers,worldtime,weather,online\n";

const RANGE_CONFIG = {
  "10m": { seconds: 10 * 60, source: "raw", step: 1 },
  "1h": { seconds: 60 * 60, source: "raw", step: 1 },
  "2h": { seconds: 2 * 60 * 60, source: "raw", step: 1 },
  "6h": { seconds: 6 * 60 * 60, source: "agg5", step: 1 },
  "12h": { seconds: 12 * 60 * 60, source: "agg5", step: 2 },
  "24h": { seconds: 24 * 60 * 60, source: "agg5", step: 3 },
  "7d": { seconds: 7 * 24 * 60 * 60, source: "agg60", step: 2 },
  "14d": { seconds: 14 * 24 * 60 * 60, source: "agg60", step: 1 },
  "30d": { seconds: 30 * 24 * 60 * 60, source: "agg60", step: 6 },
};

const SOURCE_BUCKET_SECONDS = {
  agg5: 5 * 60,
  agg60: 60 * 60,
};

const STALE_SECONDS = 75;
const WAIT_FOR_LOCK_MS = 12_000;
const WAIT_POLL_MS = 400;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asArrayRows(rows) {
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

function normalizeServerCatalog(serversValue) {
  const byKey = {};
  const byIdx = new Map();
  const source = serversValue && typeof serversValue === "object" ? serversValue : {};

  for (const key of Object.keys(source)) {
    const value = source[key];
    if (!value || typeof value !== "object") continue;
    const idx = Number(value.idx);
    if (!Number.isFinite(idx)) continue;
    const entry = {
      key,
      idx,
      ip: String(value.ip || ""),
      port: Number(value.port || 0),
      hostname: String(value.hostname || ""),
      gamemode: String(value.gamemode || ""),
      mapname: String(value.mapname || ""),
    };
    byKey[key] = entry;
    byIdx.set(idx, entry);
  }

  return { byKey, byIdx };
}

async function fetchLatestAndMeta(db) {
  const [latestSnap, metaSnap] = await Promise.all([
    db.ref("latest").once("value"),
    db.ref("meta").once("value"),
  ]);
  const latestRaw = latestSnap.val() || null;
  const meta = metaSnap.val() || {};
  const latest = latestRaw && Number(latestRaw.timestamp) ? latestRaw : null;
  return { latest, meta };
}

function isUsableLatest(latest, meta, nowSeconds) {
  if (Number(meta.schemaVersion) !== SCHEMA_VERSION) return false;
  if (!latest || !Array.isArray(latest.rows)) return false;
  const latestTs = Number(latest.timestamp) || 0;
  return latestTs > 0 && nowSeconds - latestTs < STALE_SECONDS;
}

/**
 * Pastikan data masih segar (self-heal kalau scheduler eksternal telat/mati)
 * lalu kembalikan latest + meta terbaru.
 */
async function ensureFreshData(db) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  let { latest, meta } = await fetchLatestAndMeta(db);

  if (isUsableLatest(latest, meta, nowSeconds)) {
    return { latest, meta };
  }

  let result = null;
  try {
    result = await collectOnce(db, { timeoutMs: 35_000 });
  } catch (error) {
    console.error("Auto-collect failed", { message: error?.message });
  }

  // Kalau request lain sedang memegang lock collector, tunggu sebentar
  // supaya request ini tidak mengembalikan data kosong/stale.
  if (result && result.skipped) {
    const deadline = Date.now() + WAIT_FOR_LOCK_MS;
    while (Date.now() < deadline) {
      await sleep(WAIT_POLL_MS);
      const again = await fetchLatestAndMeta(db);
      latest = again.latest;
      meta = again.meta;
      if (isUsableLatest(latest, meta, Math.floor(Date.now() / 1000))) {
        return { latest, meta };
      }
    }
  } else if (result) {
    const again = await fetchLatestAndMeta(db);
    return again;
  }

  const again = await fetchLatestAndMeta(db);
  return again;
}

function escapeCsv(value) {
  const text = String(value ?? "");
  if (text.includes('"') || text.includes(",") || text.includes("\n") || text.includes("\r")) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function toCsvRow(record) {
  const row = [
    record.timestamp,
    record.ip,
    record.port,
    record.hostname || "",
    record.gamemode || "",
    record.mapname || "",
    record.onlinePlayers,
    record.maxplayers,
    record.worldtime || "",
    record.weather ?? "",
    record.online ?? 1,
  ];
  return `${row.map(escapeCsv).join(",")}\n`;
}

function decodeRawRow(timestamp, row, catalogByIdx) {
  if (!Array.isArray(row) || row.length < 3) return null;
  const idx = Number(row[0]);
  const server = catalogByIdx.get(idx);
  if (!server) return null;
  const weather = row[3] == null ? "" : String(row[3]);
  return {
    timestamp,
    ip: server.ip,
    port: server.port,
    hostname: server.hostname,
    gamemode: server.gamemode,
    mapname: server.mapname,
    onlinePlayers: Number(row[1]) || 0,
    maxplayers: Number(row[2]) || 0,
    worldtime: row[4] == null ? "" : String(row[4]),
    weather,
    online: row[5] == null ? 1 : Number(row[5]) ? 1 : 0,
  };
}

function decodeAggregateRow(timestamp, row, catalogByIdx) {
  if (!Array.isArray(row) || row.length < 8) return null;
  const idx = Number(row[0]);
  const server = catalogByIdx.get(idx);
  if (!server) return null;
  const sumPlayers = Number(row[1]) || 0;
  const samples = Number(row[2]) || 0;
  if (samples <= 0) return null;
  const weather = row[5] == null ? "" : String(row[5]);
  const onlineSamples = row.length >= 9 ? Number(row[8]) || 0 : samples;
  return {
    timestamp,
    ip: server.ip,
    port: server.port,
    hostname: server.hostname,
    gamemode: server.gamemode,
    mapname: server.mapname,
    onlinePlayers: Math.round(sumPlayers / samples),
    maxplayers: Number(row[4]) || 0,
    worldtime: row[6] == null ? "" : String(row[6]),
    weather,
    online: onlineSamples > 0 ? 1 : 0,
  };
}

function selectBucketKeys(keys, rangeConfig) {
  const count = keys.length;
  if (!count) return [];
  const step = Math.max(1, Number(rangeConfig.step) || 1);
  if (step === 1) return keys;

  const selected = [];
  let lastSelected = -Infinity;
  const bucketSeconds = SOURCE_BUCKET_SECONDS[rangeConfig.source] || 60;
  const minGap = step * bucketSeconds;

  for (let i = 0; i < count; i += 1) {
    const key = keys[i];
    const isLast = i === count - 1;
    if (selected.length === 0 || isLast || key - lastSelected >= minGap) {
      selected.push(key);
      lastSelected = key;
    }
  }
  return selected;
}

module.exports = {
  CSV_HEADER,
  RANGE_CONFIG,
  SOURCE_BUCKET_SECONDS,
  STALE_SECONDS,
  asArrayRows,
  normalizeServerCatalog,
  ensureFreshData,
  escapeCsv,
  toCsvRow,
  decodeRawRow,
  decodeAggregateRow,
  selectBucketKeys,
};
