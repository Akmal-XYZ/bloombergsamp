const { getDatabase } = require("./_firebase");
const { rateLimit } = require("./_rateLimit");
const { ensureFreshData } = require("./_store");
const { buildProfile } = require("./_profile");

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
    const { latest, meta } = await ensureFreshData(db);
    const [serversSnap, dailySnap, metaSnap] = await Promise.all([
      db.ref("servers").once("value"),
      db.ref("daily").once("value"),
      db.ref("meta").once("value"),
    ]);
    const nowSeconds = Math.floor(Date.now() / 1000);
    const payload = buildProfile({
      latest,
      servers: serversSnap.val() || {},
      daily: dailySnap.val() || {},
      meta: metaSnap.val() || meta || {},
      nowSeconds,
      generatedAt: nowSeconds,
    });
    res.status(200).send(JSON.stringify(payload));
  } catch (error) {
    console.error("Profile failed", { message: error?.message, stack: error?.stack });
    res.status(500).send(JSON.stringify({ success: false, error: "Failed to load profile" }));
  }
};
