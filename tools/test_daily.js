/* Test Node untuk arsip harian (collector) dan /api/history internals. */
const assert = require("node:assert");

const collector = require("../api/_collector.js");
const history = require("../api/_history.js");

let checks = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  checks += 1;
}
function eq(actual, expected, message) {
  assert.deepStrictEqual(actual, expected, message);
  checks += 1;
}

// ---------- wibDayKey ----------
eq(collector.wibDayKey(1735300000), "2024-12-27", "wibDayKey UTC 16:66 -> WIB 23:66 tgl 27"); // 1735300000 = 2024-12-27 15:46 UTC
eq(collector.wibDayKey(Date.UTC(2026, 11, 27, 17, 5) / 1000), "2026-12-28", "17:05 UTC = 00:05 WIB tgl 28");
eq(collector.wibDayKey(Date.UTC(2026, 11, 27, 16, 59) / 1000), "2026-12-27", "16:59 UTC = 23:59 WIB tgl 27");

// ---------- mergeDailyLive ----------
const day1 = collector.mergeDailyLive(null, "2026-12-27", 1000, 500, [
  { key: "a:1", players: 10 },
  { key: "b:1", players: 0 },
]);
eq(day1.date, "2026-12-27", "day key");
eq(day1.total, { sum: 500, samples: 1, avg: 500, peak: 500 }, "total collect pertama");
eq(day1.servers["a:1"], { sum: 10, samples: 1, avg: 10, peak: 10 }, "server a");
eq(day1.servers["b:1"], { sum: 0, samples: 1, avg: 0, peak: 0 }, "server b");

const day2 = collector.mergeDailyLive(day1, "2026-12-27", 1060, 700, [
  { key: "a:1", players: 40 },
  { key: "b:1", players: 5 },
]);
eq(day2.total.sum, 1200, "total sum akumulatif");
eq(day2.total.samples, 2, "total samples");
eq(day2.total.avg, 600, "total avg");
eq(day2.total.peak, 700, "total peak naik");
eq(day2.servers["a:1"], { sum: 50, samples: 2, avg: 25, peak: 40 }, "server a akumulatif");

// server yang tidak muncul di collect berikutnya tetap dipertahankan
const day3 = collector.mergeDailyLive(day2, "2026-12-27", 1100, 300, [{ key: "c:1", players: 3 }]);
ok(day3.servers["a:1"] && day3.servers["a:1"].samples === 2, "server lama tetap ada");
eq(day3.servers["c:1"], { sum: 3, samples: 1, avg: 3, peak: 3 }, "server baru ketambahan");

// ---------- aggregateAgg60ToDaily ----------
const baseUtc = Date.UTC(2026, 11, 27, 0, 0) / 1000; // 27 Des 00:00 UTC = 27 Des 07:00 WIB
const b1 = baseUtc; // 27 Des 07:00 WIB
const b2 = baseUtc + 3600; // 27 Des 08:00 WIB
const b3 = baseUtc + 18 * 3600; // 27 Des 18:00 UTC = 28 Des 01:00 WIB
const aggValue = {
  [String(b1)]: [
    [1, 100, 2, 60, 100, "", "", b1, 2],
    [2, 20, 2, 12, 50, "", "", b1, 2],
  ],
  [String(b2)]: [
    [1, 60, 2, 40, 100, "", "", b2, 2],
    [2, 0, 2, 0, 50, "", "", b2, 1],
  ],
  [String(b3)]: [[1, 30, 1, 30, 100, "", "", b3, 1]],
};
const idxToKey = new Map([
  [1, "a:1"],
  [2, "b:1"],
]);
const byDay = collector.aggregateAgg60ToDaily(aggValue, idxToKey, Infinity);
ok(byDay.has("2026-12-27") && byDay.has("2026-12-28"), "bucket dipisah per tanggal WIB");
const d27 = byDay.get("2026-12-27");
eq(d27.servers.get("a:1"), { sum: 160, samples: 4, peak: 60 }, "server a 27 Des");
eq(d27.servers.get("b:1"), { sum: 20, samples: 4, peak: 12 }, "server b 27 Des");
// jam 07: avg total = 50+10 = 60, samples 2, peak sum = 72
// jam 08: avg total = 30+0 = 30, samples 2, peak sum = 40
eq(d27.total.sum, 180, "total sum estimasi 2 jam");
eq(d27.total.samples, 4, "total samples = 2+2");
eq(d27.total.peak, 72, "total peak = max(72, 40)");
eq(byDay.get("2026-12-28").samples, undefined, "hari kedua hanya punya server");
eq(byDay.get("2026-12-28").total.samples, 1, "hari kedua 1 sampel");

// skipFromBucket: bucket >= b2 dilewati
const skipped = collector.aggregateAgg60ToDaily(aggValue, idxToKey, b2);
const d27skip = skipped.get("2026-12-27");
eq(d27skip.servers.get("a:1"), { sum: 100, samples: 2, peak: 60 }, "skip bucket >= b2");
ok(!skipped.has("2026-12-28"), "bucket hari kedua dilewati");

// ---------- mergeDailyAddition ----------
const merged = collector.mergeDailyAddition(
  { date: "2026-12-27", total: { sum: 50, samples: 2, avg: 25, peak: 40 }, servers: { "a:1": { sum: 10, samples: 2, avg: 5, peak: 10 } } },
  d27,
  "2026-12-27",
  999
);
eq(merged.total.samples, 6, "merge samples");
eq(merged.total.sum, 230, "merge sum");
eq(merged.total.avg, 38.33, "merge avg");
eq(merged.total.peak, 72, "merge peak");
eq(merged.servers["a:1"].samples, 6, "merge server samples");
eq(merged.servers["b:1"].avg, 5, "merge server baru avg");

// ---------- backfillDailyFromAgg60 dengan fake db ----------
function createFakeDb(initial) {
  const store = JSON.parse(JSON.stringify(initial || {}));
  const clone = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));
  function readPath(path) {
    const parts = String(path).split("/").filter(Boolean);
    let cur = store;
    for (const part of parts) {
      if (cur === null || cur === undefined || typeof cur !== "object") return null;
      cur = cur[part];
    }
    return cur === undefined ? null : cur;
  }
  function writePath(path, value) {
    const parts = String(path).split("/").filter(Boolean);
    let cur = store;
    parts.forEach((part, i) => {
      if (i === parts.length - 1) {
        if (value === null || value === undefined) delete cur[part];
        else cur[part] = clone(value);
      } else {
        if (!cur[part] || typeof cur[part] !== "object") cur[part] = {};
        cur = cur[part];
      }
    });
  }
  function makeRef(path) {
    const state = { startAt: null, limit: null };
    const ref = {
      once: async () => {
        let value = readPath(path);
        if (value && typeof value === "object" && state.startAt !== null) {
          const keys = Object.keys(value)
            .filter((key) => key >= state.startAt)
            .sort();
          const limited = state.limit ? keys.slice(0, state.limit) : keys;
          const out = {};
          limited.forEach((key) => {
            out[key] = value[key];
          });
          value = out;
        }
        return { val: () => clone(value) };
      },
      orderByKey: () => ref,
      startAt: (key) => {
        state.startAt = String(key);
        return ref;
      },
      limitToFirst: (n) => {
        state.limit = n;
        return ref;
      },
      update: async (updates) => {
        Object.keys(updates).forEach((key) => writePath(key, updates[key]));
      },
    };
    return ref;
  }
  return { ref: makeRef, store };
}

(async () => {
  const fakeDb = createFakeDb({ agg60: aggValue });
  const catalog = { "a:1": { idx: 1 }, "b:1": { idx: 2 } };
  const res = await collector.backfillDailyFromAgg60(fakeDb, catalog, Infinity, 5000, {});
  eq(res.buckets, 3, "backfill membaca 3 bucket");
  eq(res.done, true, "batch kecil -> selesai");
  ok(fakeDb.store.daily["2026-12-27"], "daily 27 Des tertulis");
  eq(fakeDb.store.daily["2026-12-27"].total.samples, 4, "samples 27 Des");
  eq(fakeDb.store.daily["2026-12-28"].total.samples, 1, "samples 28 Des");
  eq(fakeDb.store.meta.dailyBackfillUntil, b3, "cursor backfill");
  eq(fakeDb.store.meta.dailyBackfillDone, true, "flag selesai");

  // jalankan lagi setelah selesai: tidak menulis apa-apa
  const res2 = await collector.backfillDailyFromAgg60(fakeDb, catalog, b3, 6000, {
    dailyBackfillDone: true,
  });
  eq(res2, null, "backfill selesai tidak diulang");

  // backfill kedua menambah ke daily yang sudah ada (idempoten manual via cursor)
  const fakeDb2 = createFakeDb({
    agg60: aggValue,
    daily: { "2026-12-27": { date: "2026-12-27", total: { sum: 100, samples: 2, avg: 50, peak: 50 }, servers: {} } },
  });
  await collector.backfillDailyFromAgg60(fakeDb2, catalog, Infinity, 5000, {});
  eq(fakeDb2.store.daily["2026-12-27"].total.samples, 6, "merge dengan daily yang sudah ada");
  eq(fakeDb2.store.daily["2026-12-27"].total.sum, 280, "sum merge");

  // ---------- history internals ----------
  eq(history.shiftDate("2026-12-31", 1), "2027-01-01", "shiftDate lintas tahun");
  eq(history.shiftDate("2026-03-01", -1), "2026-02-28", "shiftDate mundur");
  eq(history.parseDays("abc"), 0, "parseDays invalid");
  eq(history.parseDays("0"), 0, "parseDays nol");
  eq(history.parseDays("9999"), 366, "parseDays dibatasi");
  eq(history.parseDays("30"), 30, "parseDays valid");

  const names = history.normalizeNames(
    [{ name: "Lama", ts: 100 }, { name: "Baru", ts: 200 }, { name: "A", ts: 1 }, { name: "B", ts: 2 }, { name: "C", ts: 3 }, { name: "D", ts: 4 }],
    "Baru",
    100
  );
  eq(names.length, 5, "names maks 5");
  eq(names[4].name, "D", "names ambil 5 terakhir");
  eq(history.normalizeNames(null, "Server X", 77), [{ name: "Server X", ts: 77 }], "names fallback hostname");

  eq(
    history.weightedAvg([{ avg: 10, samples: 1 }, { avg: 20, samples: 3 }], "avg"),
    17.5,
    "weightedAvg"
  );
  eq(history.weightedAvg([], "avg"), null, "weightedAvg kosong");
  eq(
    history.weightedAvg([{ avg: 10, samples: 0 }, { avg: 20, samples: 0 }], "avg"),
    15,
    "weightedAvg tanpa samples"
  );

  // buildTrends: 14 hari, server a naik, server b turun
  const dates = [];
  const seriesMap = new Map();
  const cat = new Map([
    ["a:1", { ip: "1.1.1.1", port: 7777, hostname: "Naik Server", gamemode: "RP" }],
    ["b:1", { ip: "2.2.2.2", port: 7777, hostname: "Turun Server", gamemode: "RP" }],
  ]);
  for (let i = 13; i >= 0; i -= 1) {
    const d = history.shiftDate("2026-12-27", -i);
    dates.push(d);
    const recent = i < 7;
    if (!seriesMap.has("a:1")) seriesMap.set("a:1", []);
    if (!seriesMap.has("b:1")) seriesMap.set("b:1", []);
    seriesMap.get("a:1").push({ date: d, avg: recent ? 20 : 10, peak: recent ? 30 : 12, samples: 60 });
    seriesMap.get("b:1").push({ date: d, avg: recent ? 5 : 20, peak: 25, samples: 60 });
  }
  const trends = history.buildTrends(dates, seriesMap, cat);
  ok(trends.ready, "tren siap setelah 14 hari");
  eq(trends.rising.length, 1, "satu server naik daun");
  eq(trends.rising[0].key, "a:1", "server naik = a");
  eq(trends.rising[0].deltaPct, 100, "deltaPct naik 100%");
  eq(trends.shrinking.length, 1, "satu server menyusut");
  eq(trends.shrinking[0].key, "b:1", "server menyusut = b");
  eq(trends.shrinking[0].deltaPct, -75, "deltaPct turun -75%");

  const early = history.buildTrends(dates.slice(0, 5), seriesMap, cat);
  eq(early.ready, false, "arsip < 2 hari per jendela -> belum siap");
  eq(early.rising, [], "belum ada rising");

  console.log(`OK test_daily: ${checks} cek lulus`);
})().catch((error) => {
  console.error("FAIL test_daily:", error);
  process.exit(1);
});
