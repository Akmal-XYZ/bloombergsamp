const { getDatabase } = require("./_firebase");
const { rateLimit } = require("./_rateLimit");
const {
  CSV_HEADER,
  RANGE_CONFIG,
  SOURCE_BUCKET_SECONDS,
  asArrayRows,
  normalizeServerCatalog,
  ensureFreshData,
  toCsvRow,
  decodeRawRow,
  decodeAggregateRow,
  selectBucketKeys,
} = require("./_store");

const DELTA_MAX_SNAPSHOTS = 1500;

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

  const limit = rateLimit(req, { windowMs: 60_000, maxRequests: 240 });
  res.setHeader("X-RateLimit-Remaining", String(limit.remaining));
  if (!limit.ok) {
    res.setHeader("Retry-After", String(limit.retryAfterSeconds));
    res.status(429).send("Too Many Requests");
    return;
  }

  const range = String(req.query.range || "24h");
  const rangeConfig = RANGE_CONFIG[range];
  if (!rangeConfig) {
    res.status(400).send("Invalid range");
    return;
  }

  const sinceRaw = req.query.since;
  const since = sinceRaw == null || sinceRaw === "" ? null : Number(sinceRaw);

  try {
    const db = getDatabase();
    const { latest } = await ensureFreshData(db);

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex");

    if (!latest || !Array.isArray(latest.rows) || !Number.isFinite(Number(latest.timestamp))) {
      res.status(200).send(CSV_HEADER);
      return;
    }

    const latestTs = Number(latest.timestamp);
    const catalogSnap = await db.ref("servers").once("value");
    const catalog = normalizeServerCatalog(catalogSnap.val() || {});
    let body = CSV_HEADER;

    // Mode delta: cuma kirim data baru yang lebih baru dari `since`.
    // Range agregat memakai bucket yang sama dengan mode penuh supaya
    // auto-refresh tidak mencampur snapshot mentah ke grafik agregat.
    if (Number.isFinite(since) && since > 0) {
      if (since >= latestTs) {
        res.status(200).send(body);
        return;
      }

      if (rangeConfig.source === "raw") {
        const snap = await db
          .ref("snapshots")
          .orderByKey()
          .startAt(String(Math.floor(since) + 1))
          .endAt(String(latestTs))
          .limitToLast(DELTA_MAX_SNAPSHOTS)
          .once("value");
        const value = snap.val() || {};
        const keys = sortedNumericKeys(value);

        for (const key of keys) {
          const rows = asArrayRows(value[String(key)]);
          for (const row of rows) {
            const record = decodeRawRow(key, row, catalog.byIdx);
            if (record) body += toCsvRow(record);
          }
        }

        res.status(200).send(body);
        return;
      }

      const source = rangeConfig.source; // agg5 / agg60
      const bucketSeconds = SOURCE_BUCKET_SECONDS[source] || 60;
      const cutoff = latestTs - rangeConfig.seconds;
      const startBucket = Math.floor(since / bucketSeconds) * bucketSeconds;
      const cutoffBucket = Math.floor(cutoff / bucketSeconds) * bucketSeconds;
      const latestBucket = Math.floor(latestTs / bucketSeconds) * bucketSeconds;

      // Ambil dari cutoff supaya pemilihan step/phase sama dengan mode penuh.
      const snap = await db
        .ref(source)
        .orderByKey()
        .startAt(String(cutoffBucket))
        .endAt(String(latestBucket))
        .once("value");
      const value = snap.val() || {};
      const allKeys = sortedNumericKeys(value);
      const selectedKeys = new Set(selectBucketKeys(allKeys, rangeConfig));

      for (const key of allKeys) {
        if (!selectedKeys.has(key)) continue;
        if (Number(key) < startBucket) continue;
        const rowTimestamp = key === latestBucket ? latestTs : key;
        const rows = asArrayRows(value[String(key)]);
        for (const row of rows) {
          const record = decodeAggregateRow(rowTimestamp, row, catalog.byIdx);
          if (record) body += toCsvRow(record);
        }
      }

      res.status(200).send(body);
      return;
    }

    // Mode range penuh: sekarang selalu dibatasi jumlah titiknya supaya
    // browser tidak pernah menerima ratusan ribu baris.
    const cutoff = latestTs - rangeConfig.seconds;

    if (rangeConfig.source === "raw") {
      const snap = await db
        .ref("snapshots")
        .orderByKey()
        .startAt(String(Math.floor(cutoff)))
        .endAt(String(latestTs))
        .once("value");
      const value = snap.val() || {};
      const keys = sortedNumericKeys(value);

      for (const key of keys) {
        const rows = asArrayRows(value[String(key)]);
        for (const row of rows) {
          const record = decodeRawRow(key, row, catalog.byIdx);
          if (record) body += toCsvRow(record);
        }
      }
    } else {
      const source = rangeConfig.source; // agg5 / agg60
      const bucketSeconds = source === "agg5" ? 5 * 60 : 60 * 60;
      const startBucket = Math.floor(cutoff / bucketSeconds) * bucketSeconds;
      const latestBucket = Math.floor(latestTs / bucketSeconds) * bucketSeconds;

      const snap = await db
        .ref(source)
        .orderByKey()
        .startAt(String(startBucket))
        .endAt(String(latestBucket))
        .once("value");
      const value = snap.val() || {};
      const allKeys = sortedNumericKeys(value);
      const selectedKeys = new Set(selectBucketKeys(allKeys, rangeConfig));

      for (const key of allKeys) {
        if (!selectedKeys.has(key)) continue;
        // Bucket terakhir pakai timestamp terbaru supaya jam data di UI akurat.
        const rowTimestamp = key === latestBucket ? latestTs : key;
        const rows = asArrayRows(value[String(key)]);
        for (const row of rows) {
          const record = decodeAggregateRow(rowTimestamp, row, catalog.byIdx);
          if (record) body += toCsvRow(record);
        }
      }
    }

    res.status(200).send(body);
  } catch (error) {
    console.error("Data CSV failed", { message: error?.message, stack: error?.stack });
    res.status(500).send("Failed to read data");
  }
};
