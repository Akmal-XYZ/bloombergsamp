const { getDatabase } = require("../_firebase");
const { collectOnce } = require("../_collector");

function requireCronSecret(req) {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    return { ok: false, status: 500, message: "Missing CRON_SECRET" };
  }
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (typeof authHeader === "string" && authHeader === `Bearer ${expected}`) {
    return { ok: true };
  }
  const provided =
    req.headers["x-cron-secret"] ||
    req.headers["x-cron-token"] ||
    req.query.secret ||
    "";
  if (String(provided) !== String(expected)) {
    return { ok: false, status: 401, message: "Unauthorized" };
  }
  return { ok: true };
}

module.exports = async (req, res) => {
  const auth = requireCronSecret(req);
  if (!auth.ok) {
    res.status(auth.status).send(auth.message);
    return;
  }
  if (req.method !== "POST" && req.method !== "GET") {
    res.status(405).send("Method Not Allowed");
    return;
  }

  try {
    const db = getDatabase();
    const result = await collectOnce(db, { timeoutMs: 35_000 });
    res.status(200).json(result);
  } catch (error) {
    console.error("Collect failed", {
      message: error?.message,
      upstreamStatus: error?.upstreamStatus,
      upstreamBody: error?.upstreamBody,
      stack: error?.stack,
    });
    res.status(500).json({ ok: false, error: "Collect failed" });
  }
};
