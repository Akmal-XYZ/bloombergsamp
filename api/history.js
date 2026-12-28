const { getDatabase } = require("./_firebase");
const { rateLimit } = require("./_rateLimit");
const historyLib = require("./_history");
const { round2, shiftDate, parseDays, normalizeNames, buildTrends } = historyLib;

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
    const [dailySnap, serversSnap, metaSnap] = await Promise.all([
      db.ref("daily").once("value"),
      db.ref("servers").once("value"),
      db.ref("meta").once("value"),
    ]);

    const dailyValue = dailySnap.val() && typeof dailySnap.val() === "object" ? dailySnap.val() : {};
    const serversValue = serversSnap.val() && typeof serversSnap.val() === "object" ? serversSnap.val() : {};
    const meta = metaSnap.val() && typeof metaSnap.val() === "object" ? metaSnap.val() : {};
    const dates = Object.keys(dailyValue)
      .filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key))
      .sort();

    const serverDailyByKey = new Map();
    const totalByDate = new Map();
    dates.forEach((date) => {
      const day = dailyValue[date] && typeof dailyValue[date] === "object" ? dailyValue[date] : {};
      const total = day.total && typeof day.total === "object" ? day.total : {};
      totalByDate.set(date, {
        date,
        avg: round2(total.avg),
        peak: Math.max(0, Number(total.peak) || 0),
        samples: Math.max(0, Number(total.samples) || 0),
      });
      const servers = day.servers && typeof day.servers === "object" ? day.servers : {};
      Object.keys(servers).forEach((key) => {
        const stat = servers[key] && typeof servers[key] === "object" ? servers[key] : {};
        const samples = Math.max(0, Number(stat.samples) || 0);
        const peak = Math.max(0, Number(stat.peak) || 0);
        if (samples <= 0 && peak <= 0) return;
        if (!serverDailyByKey.has(key)) serverDailyByKey.set(key, []);
        serverDailyByKey.get(key).push({
          date,
          avg: round2(stat.avg),
          peak: Math.round(peak),
          samples,
        });
      });
    });

    const recentDates = dates.slice(-7);
    const recentDateSet = new Set(recentDates);
    const catalogByKey = new Map();
    const serverList = [];
    Object.keys(serversValue).forEach((key) => {
      const value = serversValue[key];
      if (!value || typeof value !== "object") return;
      const idx = Number(value.idx);
      if (!Number.isFinite(idx)) return;
      const hostname = String(value.hostname || "");
      const firstSeenTs = Number(value.firstSeenTs) || Number(value.firstSeen) || 0;
      const entry = {
        key,
        id: `${value.ip}:${Number(value.port) || 0}`,
        idx,
        ip: String(value.ip || ""),
        port: Number(value.port) || 0,
        hostname,
        gamemode: String(value.gamemode || ""),
        mapname: String(value.mapname || ""),
        code: String(value.code || ""),
        createdAt: String(value.createdAt || ""),
        createdAtTs: Number(value.createdAtTs) || 0,
        language: String(value.language || ""),
        tags: Array.isArray(value.tags) ? value.tags : (value.tags ? String(value.tags).split(",") : []),
        version: String(value.version || ""),
        weburl: String(value.weburl || ""),
        passworded: Boolean(value.passworded),
        logoUrl: String(value.logoUrl || ""),
        firstSeenTs,
        lastSeenTs: Number(value.lastSeenTs) || 0,
        lastActiveTs: Number(value.lastActiveTs) || 0,
        recordPeak: Number(value.recordPeak) || 0,
        recordTs: Number(value.recordTs) || 0,
        names: normalizeNames(value.names, hostname, firstSeenTs),
        dailyCount: (serverDailyByKey.get(key) || []).length,
        daily7: (serverDailyByKey.get(key) || []).filter((item) => recentDateSet.has(item.date)),
      };
      catalogByKey.set(key, entry);
      serverList.push(entry);
    });
    serverList.sort(
      (left, right) =>
        left.hostname.localeCompare(right.hostname) || left.id.localeCompare(right.id)
    );

    const url = new URL(req.url || "/api/history", "http://localhost");
    const daysParam = parseDays(url.searchParams.get("days"));
    const lastDate = dates[dates.length - 1] || null;
    let returnedDates = dates;
    if (daysParam && lastDate) {
      const cutoff = shiftDate(lastDate, -(daysParam - 1));
      returnedDates = dates.filter((date) => date >= cutoff);
    }
    const returnedSet = new Set(returnedDates);

    const total = returnedDates.map((date) => totalByDate.get(date));

    const serverQuery = String(url.searchParams.get("server") || "").trim();
    let matchedServer = null;
    if (serverQuery) {
      const q = serverQuery.toLowerCase();
      matchedServer =
        serverList.find((item) => item.key.toLowerCase() === q) ||
        serverList.find((item) => item.id.toLowerCase() === q) ||
        (/^\d+$/.test(q) ? serverList.find((item) => String(item.idx) === q) : null) ||
        serverList.find((item) => item.hostname.toLowerCase() === q) ||
        serverList.find((item) => item.hostname.toLowerCase().includes(q)) ||
        serverList.find((item) =>
          (item.names || []).some((name) => String(name.name).toLowerCase().includes(q))
        ) ||
        null;
    }

    let serverDetail = null;
    if (matchedServer) {
      const daily = (serverDailyByKey.get(matchedServer.key) || []).filter((item) =>
        returnedSet.has(item.date)
      );
      serverDetail = { ...matchedServer, daily };
    }

    const payload = {
      success: true,
      generatedAt: Math.floor(Date.now() / 1000),
      archive: {
        days: dates.length,
        firstDate: dates[0] || null,
        lastDate,
        liveStartTs: Number(meta.dailyLiveStartTs) || 0,
      },
      days: returnedDates.length,
      total,
      servers: serverList,
      trends: buildTrends(dates, serverDailyByKey, catalogByKey),
      server: serverDetail,
      serverQuery: serverQuery || null,
    };

    res.status(200).send(JSON.stringify(payload));
  } catch (error) {
    console.error("History failed", { message: error?.message, stack: error?.stack });
    res.status(500).send(JSON.stringify({ success: false, error: "Failed to load history" }));
  }
};

module.exports._internals = historyLib;
