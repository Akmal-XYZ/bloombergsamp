/* Node test: SERVER WATCH (web/watch.js), SIGNALS (web/signals.js), aturan & headline. */
"use strict";

const path = require("path");

const web = path.join(__dirname, "..", "web");
const watch = require(path.join(web, "watch.js"));
const signals = require(path.join(web, "signals.js"));
const story = require(path.join(web, "story.js"));

// Story engine di browser = window.SampStory; di Node dipasang manual.
globalThis.SampStory = story;
globalThis.window = globalThis.window || globalThis;

let checks = 0;
function ok(condition, message) {
  if (!condition) throw new Error("FAIL: " + message);
  checks += 1;
}
function assertClean(text, label) {
  if (typeof text !== "string" || !text.trim()) throw new Error(`FAIL: ${label} kosong`);
  if (/[{}]|NaN|undefined|Infinity/.test(text)) throw new Error(`FAIL: ${label} kotor -> ${text}`);
  if (!/\d/.test(text)) throw new Error(`FAIL: ${label} tanpa angka -> ${text}`);
  checks += 1;
}

// 28 Des 2026 00:00 WIB = 27 Des 2026 17:00 UTC
const NOW = Math.floor(Date.UTC(2026, 11, 27, 17, 0, 0) / 1000);

function row(overrides) {
  return {
    id: "1.1.1.1:7777",
    ip: "1.1.1.1",
    port: 7777,
    hostname: "Server Uji",
    gamemode: "Roleplay",
    mapname: "San Andreas",
    peakPlayers: 0,
    monthlyCapacity: 500,
    avgPlayers: 0,
    sampleCount: 0,
    lastSeenTimestamp: NOW - 60,
    ...overrides,
  };
}

function oneServer(rowOverrides, options) {
  const opts = options || {};
  const payload = { success: true, generatedAt: NOW, months: ["2026-12"], byMonth: { "2026-12": [row(rowOverrides)] } };
  return watch.buildWatchModel(payload, { now: NOW, ...(opts.build || {}) });
}

// ---------- 1. Semua kelas (cek berurutan) ----------
{
  const hilang = oneServer({ peakPlayers: 500, avgPlayers: 120, sampleCount: 6000, lastSeenTimestamp: NOW - 80 * 3600 });
  ok(hilang.servers[0].cls === "HILANG", "HILANG: diam >= 72 jam");

  const offline = oneServer({ peakPlayers: 500, avgPlayers: 120, sampleCount: 6000, lastSeenTimestamp: NOW - 2 * 3600 });
  ok(offline.servers[0].cls === "OFFLINE", "OFFLINE: diam >= 1 jam");

  const dev = oneServer({ hostname: "Beta Test Server", avgPlayers: 0, peakPlayers: 0, sampleCount: 200 * 60, lastSeenTimestamp: NOW - 60 });
  ok(dev.servers[0].cls === "DEV", "DEV: avg < 5 dan nama cocok (menang atas TERBENGKALAI)");
  ok(dev.counts.TERBENGKALAI === 0, "DEV tidak dihitung TERBENGKALAI");
  const devGm = oneServer({ hostname: "Server Biasa", gamemode: "Development RP", avgPlayers: 4.9, peakPlayers: 10, sampleCount: 200 * 60 });
  ok(devGm.servers[0].cls === "DEV", "DEV: cocok lewat gamemode");
  const devNot = oneServer({ hostname: "Server Contest", gamemode: "Roleplay", avgPlayers: 2, peakPlayers: 0, sampleCount: 200 * 60 });
  ok(devNot.servers[0].cls !== "DEV", "kata 'test' di dalam kata lain tidak dianggap DEV");

  const terbengkalai = oneServer({ avgPlayers: 0.2, peakPlayers: 1, sampleCount: 170 * 60, lastSeenTimestamp: NOW - 60 });
  ok(terbengkalai.servers[0].cls === "TERBENGKALAI", "TERBENGKALAI: peak <= 1 dan jam >= 168");
  ok(terbengkalai.servers[0].peak === 1, "TERBENGKALAI: peak dari leaderboard jika arsip belum ada");

  // Data < 7 hari tidak pernah TERBENGKALAI.
  const under7 = oneServer({ avgPlayers: 0, peakPlayers: 0, sampleCount: 167 * 60, lastSeenTimestamp: NOW - 60 });
  ok(under7.servers[0].cls === "KOSONG", "di bawah 168 jam tetap KOSONG, bukan TERBENGKALAI");
  ok(under7.counts.TERBENGKALAI === 0, "tidak ada TERBENGKALAI untuk data < 7 hari");

  // Arsip 7 hari: peak 7 hari terakhir dipakai untuk TERBENGKALAI.
  const withArchive = oneServer(
    { avgPlayers: 0.1, peakPlayers: 1, sampleCount: 200 * 60, lastSeenTimestamp: NOW - 60 },
    { build: { archiveDaily: new Map([["1.1.1.1:7777", [{ date: "2026-12-27", avg: 0.1, peak: 0, samples: 60 }, { date: "2026-12-26", avg: 0.1, peak: 0, samples: 60 }]]]) } }
  );
  ok(withArchive.servers[0].cls === "TERBENGKALAI", "arsip 7 hari peak 0 -> TERBENGKALAI");
  ok(withArchive.servers[0].peak === 0, "peak TERBENGKALAI = peak arsip 7 hari");
  const archivePeakHigh = oneServer(
    { avgPlayers: 1.2, peakPlayers: 2, sampleCount: 200 * 60, lastSeenTimestamp: NOW - 60 },
    { build: { archiveDaily: new Map([["1.1.1.1:7777", [{ date: "2026-12-27", avg: 1.2, peak: 6, samples: 60 }]]]) } }
  );
  ok(archivePeakHigh.servers[0].cls === "KRITIS", "arsip 7 hari peak 6 -> bukan TERBENGKALAI (avg 1.2 -> KRITIS)");

  const kosong = oneServer({ avgPlayers: 0.4, peakPlayers: 20, sampleCount: 170 * 60, lastSeenTimestamp: NOW - 60 });
  ok(kosong.servers[0].cls === "KOSONG", "KOSONG: avg < 1");

  const kritis = oneServer({ avgPlayers: 3, peakPlayers: 10, sampleCount: 170 * 60, lastSeenTimestamp: NOW - 60 });
  ok(kritis.servers[0].cls === "KRITIS", "KRITIS: avg < 5");

  const bekas = oneServer(
    { avgPlayers: 8, peakPlayers: 100, sampleCount: 170 * 60, lastSeenTimestamp: NOW - 60 },
    { build: { currentPlayers: new Map([["1.1.1.1:7777", 5]]) } }
  );
  ok(bekas.servers[0].cls === "BEKAS RAMAI", "BEKAS RAMAI: rec >= 30 dan now <= 10% rec");
  const bekasHigh = oneServer(
    { avgPlayers: 8, peakPlayers: 100, sampleCount: 170 * 60, lastSeenTimestamp: NOW - 60 },
    { build: { currentPlayers: new Map([["1.1.1.1:7777", 25]]) } }
  );
  ok(bekasHigh.servers[0].cls === "AKTIF", "rec >= 30 tapi now > 10% rec bukan BEKAS RAMAI");

  const aktif = oneServer(
    { avgPlayers: 100, peakPlayers: 200, sampleCount: 6000, lastSeenTimestamp: NOW - 60 },
    { build: { currentPlayers: new Map([["1.1.1.1:7777", 120]]) } }
  );
  ok(aktif.servers[0].cls === "AKTIF", "AKTIF: sisanya");

  [hilang, offline, dev, terbengkalai, under7, withArchive, archivePeakHigh, kosong, kritis, bekas, aktif].forEach((model, index) => {
    const server = model.servers[0];
    const text = watch.renderServerStory(server, `test|${index}`);
    // OFFLINE dan AKTIF tidak punya aturan cerita di WATCH_RULES (boleh kosong).
    if (server.cls === "OFFLINE" || server.cls === "AKTIF") {
      ok(text === null || text === "", `kelas ${server.cls} tanpa aturan cerita`);
      checks += 1;
    } else {
      assertClean(text, `cerita kelas ${server.cls}`);
    }
  });
  // Klausa aturan khusus: peak 0, peak 1-5, peak >= 6, hari >= 30, rec >= 30.
  const zeroPeak = oneServer({ avgPlayers: 0, peakPlayers: 0, sampleCount: 200 * 60 });
  assertClean(watch.renderServerStory(zeroPeak.servers[0], "fixed"), "KOSONG peak 0");
  const smallPeak = oneServer({ avgPlayers: 0.5, peakPlayers: 3, sampleCount: 200 * 60 });
  const smallText = watch.renderServerStory(smallPeak.servers[0], "fixed");
  assertClean(smallText, "KOSONG peak 1-5");
  const bigPeak = oneServer({ avgPlayers: 0.5, peakPlayers: 9, sampleCount: 200 * 60 });
  assertClean(watch.renderServerStory(bigPeak.servers[0], "fixed"), "KOSONG peak >= 6");
  const oldAbandoned = oneServer({ avgPlayers: 0, peakPlayers: 0, sampleCount: 31 * 24 * 60 });
  ok(/Sebulan lebih kosong|hari sunyi/.test(watch.renderServerStory(oldAbandoned.servers[0], "fixed")), "TERBENGKALAI >= 30 hari pakai aturan khusus");
  const devText = watch.renderServerStory(dev.servers[0], "fixed");
  assertClean(devText, "DEV");
  const bekasText = watch.renderServerStory(bekas.servers[0], "fixed");
  assertClean(bekasText, "BEKAS RAMAI");
  const hilangOld = oneServer({ avgPlayers: 100, peakPlayers: 50, sampleCount: 6000, lastSeenTimestamp: NOW - 80 * 3600 });
  const hilangText = watch.renderServerStory(hilangOld.servers[0], "fixed");
  ok(/record 50|pernah 50|record/.test(hilangText), "HILANG rec >= 30 pakai aturan khusus: " + hilangText);
  const subuh = oneServer({ avgPlayers: 3, peakPlayers: 10, sampleCount: 170 * 60, lastSeenTimestamp: NOW - 60 });
  ok(Boolean(subuh), "model KRITIS siap");
}

// ---------- 2. Rollover bulan: gabung semua bulan per ip:port ----------
{
  const payload = {
    success: true,
    generatedAt: NOW,
    months: ["2026-01", "2025-12"],
    byMonth: {
      "2025-12": [
        row({ peakPlayers: 50, monthlyCapacity: 400, avgPlayers: 10, sampleCount: 6000, lastSeenTimestamp: NOW - 3600, hostname: "Nama Lama" }),
      ],
      "2026-01": [
        row({ peakPlayers: 80, monthlyCapacity: 500, avgPlayers: 20, sampleCount: 6000, lastSeenTimestamp: NOW - 60, hostname: "Nama Baru" }),
      ],
    },
  };
  const merged = watch.mergeLeaderboard(payload);
  ok(merged.length === 1, "satu ip:port lintas bulan digabung jadi satu");
  ok(merged[0].samples === 12000, "sampleCount dijumlah lintas bulan");
  ok(Math.abs(merged[0].jam - 200) < 1e-9, "jam = total sampleCount / 60");
  ok(Math.abs(merged[0].avg - 15) < 1e-9, "avg = rata-rata tertimbang sampel");
  ok(merged[0].rec === 80, "rec = peak tertinggi lintas bulan");
  ok(merged[0].lastSeenTs === NOW - 60 && merged[0].hostname === "Nama Baru", "metadata dari baris terbaru");
  ok(merged[0].slot === 500, "slot dari baris terbaru");

  const model = watch.buildWatchModel(payload, { now: NOW, currentPlayers: new Map([["1.1.1.1:7777", 15]]) });
  ok(model.total === 1 && model.servers[0].months.length === 2, "ganti bulan tidak mengosongkan hitungan");
  ok(model.servers[0].cls === "AKTIF", "kelas dihitung dari gabungan semua bulan");
  ok(model.servers[0].peak === 80, "peak tampil = record tertinggi");

  // Bulan tanpa data untuk server lain: hanya satu server tetap terhitung.
  const model2 = watch.buildWatchModel(
    {
      success: true,
      generatedAt: NOW,
      months: ["2026-01", "2025-12"],
      byMonth: {
        "2025-12": [row({ id: "1.1.1.1:7777", ip: "1.1.1.1", peakPlayers: 0, avgPlayers: 0, sampleCount: 200 * 60, lastSeenTimestamp: NOW - 60 })],
        "2026-01": [],
      },
    },
    { now: NOW }
  );
  ok(model2.servers[0].cls === "TERBENGKALAI", "Januari kosong tidak mereset Desember");
}

// ---------- 3. Angka besar SERVER WATCH ----------
{
  const payload = {
    success: true,
    generatedAt: NOW,
    months: ["2026-12"],
    byMonth: {
      "2026-12": [
        row({ id: "31.58.143.1:7777", ip: "31.58.143.1", port: 7777, hostname: "Besar", peakPlayers: 500, monthlyCapacity: 1000, avgPlayers: 300, sampleCount: 6000, lastSeenTimestamp: NOW - 60 }),
        row({ id: "31.58.143.2:7777", ip: "31.58.143.2", port: 7777, hostname: "Kosong A", peakPlayers: 0, monthlyCapacity: 300, avgPlayers: 0, sampleCount: 200 * 60, lastSeenTimestamp: NOW - 60 }),
        row({ id: "31.58.143.3:7777", ip: "31.58.143.3", port: 7777, hostname: "Kosong B", peakPlayers: 0, monthlyCapacity: 200, avgPlayers: 0, sampleCount: 200 * 60, lastSeenTimestamp: NOW - 60 }),
        row({ id: "8.8.8.8:7777", ip: "8.8.8.8", port: 7777, hostname: "Hilang", peakPlayers: 60, monthlyCapacity: 100, avgPlayers: 20, sampleCount: 6000, lastSeenTimestamp: NOW - 100 * 3600 }),
      ],
    },
  };
  const model = watch.buildWatchModel(payload, {
    now: NOW,
    currentPlayers: new Map([
      ["31.58.143.1:7777", 300],
      ["31.58.143.2:7777", 0],
      ["31.58.143.3:7777", 0],
      ["8.8.8.8:7777", 0],
    ]),
  });
  ok(model.total === 4, "total server 4");
  ok(model.nearEmpty.count === 2, "nyaris kosong = avg < 1 (2)");
  ok(model.nearEmpty.filled === 0 && model.nearEmpty.neverFilled === 2, "tidak pernah terisi dihitung");
  ok(model.idleSlots === 500, "slot menganggur = jumlah slot server nyaris kosong");
  ok(Math.abs(model.nearEmpty.sharePct - 0) < 1e-9, "porsi pemain nyaris kosong 0%");
  ok(model.counts.HILANG === 1 && model.counts.TERBENGKALAI === 2 && model.counts.KOSONG === 0 && model.counts.AKTIF === 1, "hitungan kelas");

  const headlineOk = new Set();
  const headlineLow = new Set();
  for (let i = 0; i < 60; i += 1) {
    headlineOk.add(watch.buildWatchHeadline(model, `h|${i}`));
    const lowModel = { ...model, nearEmpty: { ...model.nearEmpty, count: 1 } };
    headlineLow.add(watch.buildWatchHeadline(lowModel, `h|${i}`));
  }
  ok(Array.from(headlineOk).some((t) => /Separuh daftar/.test(t)), "headline ketiga muncul saat n/total 50%");
  ok(!Array.from(headlineLow).some((t) => /Separuh daftar/.test(t)), "headline ketiga tidak muncul saat n/total 25%");
  ok(watch.buildWatchHeadline(model, "h|1") === watch.buildWatchHeadline(model, "h|1"), "headline deterministik");
  Array.from(headlineOk).forEach((t) => assertClean(t, "headline watch"));

  // a) RISIKO HOSTING: 3 server di satu blok /24 memegang 100% pemain.
  const hosting = signals.computeHosting(model);
  ok(hosting.status === "ok" && hosting.top.prefix === "31.58.143" && hosting.top.servers === 3, "hosting: blok /24 dikelompokkan");
  ok(Math.abs(hosting.top.share - 100) < 1e-9, "hosting: porsi blok 100%");
  ok(hosting.story === "100,0% pemain ada di satu blok IP. Jika blok itu bermasalah, ISSG ikut terguncang.", "hosting: teks cerita sesuai");
  ok(/belum tentu satu penyedia atau satu mesin/.test(hosting.help), "hosting: '?' menjelaskan blok IP sama belum tentu satu mesin");
}

// ---------- 4. SIGNALS: pure functions ----------
{
  // Data 24 jam penuh: jam 0-5 = 50, jam 19-23 = 100, siang 11-14 = 80.
  const dayRows = [];
  for (let h = 0; h < 24; h += 1) {
    for (let m = 0; m < 60; m += 15) {
      const ts = NOW - 86400 + h * 3600 + m * 60;
      const value = h <= 5 ? 50 : h >= 19 ? 100 : h >= 11 && h <= 14 ? 80 : 60;
      dayRows.push({ timestamp: ts, ip: "1.1.1.1", port: 7777, hostname: "Uji", onlinePlayers: value, maxplayers: 500, online: 1 });
    }
  }
  const dayHourly = signals.buildHourly(dayRows);
  const endurance = signals.computeNightEndurance(dayHourly);
  ok(endurance.status === "ok", "daya tahan: 24 jam penuh terpenuhi");
  ok(Math.abs(endurance.ratio - 50) < 1e-9, "daya tahan: 50/100 = 50%");
  ok(endurance.story === "Masih 50,0% penghuni bertahan lewat tengah malam.", "daya tahan: teks");
  ok(signals.computeNightEndurance(signals.buildHourly(dayRows.slice(0, 20))).status === "kurang", "daya tahan: data kurang jika belum 24 jam");

  const prime = signals.computePrimeMagnet(dayHourly);
  ok(prime.status === "ok" && prime.diff === 20, "prime time: selisih 100 - 80 = 20");
  assertClean(prime.story, "prime time story");

  // Rising small: 7 hari, server naik 20 (dari 20 ke 40), masih < 50.
  const weekRows = [];
  for (let h = 0; h < 7 * 24; h += 2) {
    const ts = NOW - 7 * 86400 + h * 3600;
    const progress = h / (7 * 24);
    const growth = Math.round(20 + progress * 20);
    const poly = 120 + (h % 24 >= 19 ? 40 : h % 24 <= 5 ? -30 : 0);
    weekRows.push({ timestamp: ts, ip: "1.1.1.1", port: 7777, hostname: "Naik Kecil", onlinePlayers: growth, maxplayers: 100, online: 1 });
    weekRows.push({ timestamp: ts, ip: "2.2.2.2", port: 7777, hostname: "Stabil", onlinePlayers: 20 + (h % 4 === 0 ? 0 : 1), maxplayers: 100, online: 1 });
    weekRows.push({ timestamp: ts, ip: "3.3.3.3", port: 7777, hostname: "Primer", onlinePlayers: poly, maxplayers: 500, online: 1 });
  }
  const weekHourly = signals.buildHourly(weekRows);
  const rising = signals.computeRisingSmall(weekHourly);
  ok(rising.status === "ok" && rising.top && rising.top.growth >= 10 && rising.top.now < 50, "rising small: kandidat < 50 dan min +10");
  assertClean(rising.story, "rising small story");

  const underdog = signals.computeUnderdog(weekHourly);
  ok(underdog.status === "ok" && underdog.top && underdog.top.avg >= 5 && underdog.top.avg < 50, "underdog: kelas kecil-menengah");
  ok(underdog.top.name === "Stabil", "underdog: volatilitas terendah dipilih");

  const weekend = signals.computeWeekendEffect(weekHourly);
  ok(weekend.status === "ok", "weekend effect: 7 hari terpenuhi");
  assertClean(weekend.story, "weekend effect story");
  const shortWeek = signals.computeWeekendEffect(signals.buildHourly(weekRows.slice(0, 48)));
  ok(shortWeek.status === "kurang", "weekend effect: data kurang di bawah 7 hari");

  // Survival server baru: butuh arsip; server lama (sudah punya daily7 sebelum firstSeenTs) tidak dihitung baru.
  const archive = {
    success: true,
    archive: { days: 5 },
    servers: [
      { id: "1.1.1.1:7777", hostname: "Baru Hidup", firstSeenTs: NOW - 2 * 86400, daily7: [{ date: "2026-12-26", avg: 4, peak: 9, samples: 60 }] },
      { id: "2.2.2.2:7777", hostname: "Baru Mati", firstSeenTs: NOW - 3 * 86400, daily7: [{ date: "2026-12-25", avg: 0, peak: 0, samples: 60 }] },
      { id: "3.3.3.3:7777", hostname: "Lama", firstSeenTs: NOW - 2 * 86400, daily7: [{ date: "2026-12-20", avg: 50, peak: 99, samples: 60 }, { date: "2026-12-26", avg: 50, peak: 99, samples: 60 }] },
    ],
  };
  const survivalModel = { servers: [{ id: "1.1.1.1:7777", now: 8 }, { id: "2.2.2.2:7777", now: 0 }, { id: "3.3.3.3:7777", now: 50 }] };
  const survival = signals.computeSurvival(archive, survivalModel, NOW);
  ok(survival.status === "ok" && survival.total === 2 && survival.survivors === 1, "survival: 1 dari 2 server baru bertahan");
  ok(/^1 dari 2 server/.test(survival.story), "survival: teks");
  ok(signals.computeSurvival(null, survivalModel, NOW).status === "kurang", "survival: data kurang tanpa arsip");

  // ANGKA BEKU: nilai sama >10 selama >= 2 jam pada data menit.
  const minuteRows = [];
  for (let m = 0; m <= 130; m += 1) {
    const ts = NOW - 130 * 60 + m * 60;
    minuteRows.push({ timestamp: ts, ip: "1.1.1.1", port: 7777, hostname: "Beku", onlinePlayers: 42, maxplayers: 500, online: 1 });
    minuteRows.push({ timestamp: ts, ip: "2.2.2.2", port: 7777, hostname: "Gerak", onlinePlayers: 42 + (m % 2), maxplayers: 500, online: 1 });
    minuteRows.push({ timestamp: ts, ip: "4.4.4.4", port: 7777, hostname: "Kecil", onlinePlayers: 5, maxplayers: 500, online: 1 });
  }
  const frozen = signals.computeFrozen(minuteRows);
  ok(frozen.status === "ok" && frozen.count === 1 && frozen.top.name === "Beku", "angka beku: hanya server >10 yang membeku terdeteksi");
  ok(/Angka tidak bergerak\. Bisa jadi AFK, error data, atau hal lain\./.test(frozen.story), "angka beku: teks sesuai");
  ok(!/bot|fake/i.test(JSON.stringify(frozen)), "angka beku: dilarang menyebut bot/fake");
  ok(signals.computeFrozen(minuteRows.slice(0, 120)).status === "kurang", "angka beku: data kurang di bawah 2 jam");

  // Record watch.
  const recordModel = { servers: [{ id: "1.1.1.1:7777", hostname: "Hampir", rec: 100, now: 95 }, { id: "2.2.2.2:7777", hostname: "Jauh", rec: 100, now: 20 }] };
  const record = signals.computeRecordWatch(recordModel);
  ok(record.status === "ok" && record.top.name === "Hampir" && Math.abs(record.top.ratio - 95) < 1e-9, "record watch: paling dekat record");
  assertClean(record.story, "record watch story");
}

// ---------- 5. Brief counts (tanpa daftar nama server kosong) ----------
{
  const payload = {
    success: true,
    generatedAt: NOW,
    months: ["2026-12"],
    byMonth: { "2026-12": [row({ avgPlayers: 0.4, peakPlayers: 20, sampleCount: 170 * 60 }), row({ id: "2.2.2.2:7777", ip: "2.2.2.2", hostname: "Aktif", avgPlayers: 80, peakPlayers: 100, sampleCount: 6000 })] },
  };
  watch.update(payload, new Map());
  const brief = watch.getBriefCounts([{ type: "revived" }, { type: "fallen" }, { type: "fallen" }, { type: "surge" }]);
  ok(brief && brief.total === 2 && brief.nearEmpty === 1 && brief.revived === 1 && brief.fallen === 2, "brief counts: revived/fallen dihitung");
  const serialized = JSON.stringify(brief);
  ok(!/Server Uji|Aktif/.test(serialized), "brief counts tidak memuat nama server");
}

console.log(`OK test_watch: ${checks} cek lulus`);
