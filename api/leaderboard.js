const { getDatabase } = require("./_firebase");
const { rateLimit } = require("./_rateLimit");
const {
  asArrayRows,
  normalizeServerCatalog,
  ensureFreshData,
} = require("./_store");

const LEADERBOARD_WINDOW_DAYS = 100;

function monthKeyWib(unixSeconds) {
  const shifted = new Date((Number(unixSeconds) + 7 * 60 * 60) * 1000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function sortedNumericKeys(value) {
  if (!value || typeof value !== "object") return [];
  return Object.keys(value)
    .map(Number)
    .filter(Number.isFinite)
    .sort((left, right) => left - right);
}

module.exports = async (req, res) => {
  if (req.method !== "GET") {
    res.status(405).send("Method Not Allowed");
    return;
  }

  const limit = rateLimit(req, { windowMs: 60_000, maxRequests: 120 });
  res.setHeader("X-RateLimit-Remaining", String(limit.remaining));
  if (!limit.ok) {
    res.setHeader("Retry-After", String(limit.retryAfterSeconds));
    res.status(429).send("Too Many Requests");
    return;
  }

  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");

  try {
    const db = getDatabase();
    const { latest } = await ensureFreshData(db);
    const latestTs = latest && Number(latest.timestamp) ? Number(latest.timestamp) : Math.floor(Date.now() / 1000);

    const [catalogSnap, aggSnap] = await Promise.all([
      db.ref("servers").once("value"),
      db
        .ref("agg60")
        .orderByKey()
        .startAt(String(Math.floor(latestTs - LEADERBOARD_WINDOW_DAYS * 24 * 60 * 60)))
        .endAt(String(latestTs))
        .once("value"),
    ]);

    const catalog = normalizeServerCatalog(catalogSnap.val() || {});
    const aggValue = aggSnap.val() || {};
    const bucketKeys = sortedNumericKeys(aggValue);

    // monthKey -> Map(idx -> stats)
    const monthMaps = new Map();

    for (const bucketTs of bucketKeys) {
      const monthKey = monthKeyWib(bucketTs);
      if (!monthMaps.has(monthKey)) monthMaps.set(monthKey, new Map());
      const serverMap = monthMaps.get(monthKey);
      const rows = asArrayRows(aggValue[String(bucketTs)]);

      for (const row of rows) {
        if (!Array.isArray(row) || row.length < 8) continue;
        const idx = Number(row[0]);
        if (!Number.isFinite(idx)) continue;

        const sumPlayers = Number(row[1]) || 0;
        const samples = Number(row[2]) || 0;
        if (samples <= 0) continue;
        const peakPlayers = Number(row[3]) || 0;
        const capacity = Number(row[4]) || 0;
        const weather = row[5] == null ? "" : String(row[5]);
        const worldtime = row[6] == null ? "" : String(row[6]);
        const lastTs = Number(row[7]) || bucketTs;

        let stats = serverMap.get(idx);
        if (!stats) {
          stats = {
            idx,
            sumPlayers: 0,
            samples: 0,
            peakPlayers: 0,
            monthlyCapacity: 0,
            weather: "",
            worldtime: "",
            lastSeenTimestamp: 0,
          };
          serverMap.set(idx, stats);
        }

        stats.sumPlayers += sumPlayers;
        stats.samples += samples;
        stats.peakPlayers = Math.max(stats.peakPlayers, peakPlayers);
        stats.monthlyCapacity = capacity;
        stats.weather = weather;
        stats.worldtime = worldtime;
        stats.lastSeenTimestamp = Math.max(stats.lastSeenTimestamp, lastTs);
      }
    }

    const months = Array.from(monthMaps.keys()).sort((left, right) => right.localeCompare(left));
    const byMonth = {};

    for (const monthKey of months) {
      const serverMap = monthMaps.get(monthKey);
      const list = [];

      for (const stats of serverMap.values()) {
        const meta = catalog.byIdx.get(stats.idx);
        if (!meta) continue;
        list.push({
          id: `${meta.ip}:${meta.port}`,
          ip: meta.ip,
          port: meta.port,
          hostname: meta.hostname,
          gamemode: meta.gamemode,
          mapname: meta.mapname,
          worldtime: stats.worldtime,
          weather: stats.weather,
          peakPlayers: stats.peakPlayers,
          monthlyCapacity: stats.monthlyCapacity,
          avgPlayers: stats.samples ? stats.sumPlayers / stats.samples : 0,
          sampleCount: stats.samples,
          lastSeenTimestamp: stats.lastSeenTimestamp,
        });
      }

      list.sort((left, right) => {
        if (right.peakPlayers !== left.peakPlayers) return right.peakPlayers - left.peakPlayers;
        if (right.monthlyCapacity !== left.monthlyCapacity) {
          return right.monthlyCapacity - left.monthlyCapacity;
        }
        return left.id.localeCompare(right.id);
      });

      byMonth[monthKey] = list;
    }

    res.status(200).send(
      JSON.stringify({
        success: true,
        generatedAt: Math.floor(Date.now() / 1000),
        months,
        byMonth,
      })
    );
  } catch (error) {
    console.error("Leaderboard failed", { message: error?.message, stack: error?.stack });
    res.status(500).send(JSON.stringify({ success: false, error: "Failed to build leaderboard" }));
  }
};
