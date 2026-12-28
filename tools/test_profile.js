/* Test Node: kode server, cuaca, jam kota, umur, crowd, backfill, /api/profile. */
"use strict";

const assert = require("node:assert");

const collector = require("../api/_collector.js");
const profileLib = require("../api/_profile.js");
const serverCode = require("../web/server-code.js");

let checks = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  checks += 1;
}
function eq(actual, expected, message) {
  assert.deepStrictEqual(actual, expected, message);
  checks += 1;
}

// ---------- 1. Kode server ----------
{
  const servers = [
    { id: "vice", hostname: "Vice Side Roleplay | Go To School", gamemode: "VS:RP 1.3.6p1 A", recordPeak: 996 },
    { id: "jogja", hostname: "Jogjagamers Reality Project | est. 2009", gamemode: "JG:RP 4.2.1u1 Blaze it", recordPeak: 523 },
    { id: "hope", hostname: "Nation Hope Roleplay", gamemode: "NHRP", recordPeak: 300 },
    { id: "vendetta", hostname: "Vendetta Deathmatch", gamemode: "VTDM", recordPeak: 200 },
    { id: "hs", hostname: "Horizon Streets Roleplay", gamemode: "HS:RP", recordPeak: 150 },
    { id: "ss", hostname: "Sultan Server Roleplay", gamemode: "SSRP", recordPeak: 100 },
    { id: "cp", hostname: "Cahaya Pagi Roleplay", gamemode: "CP:RP", recordPeak: 80 },
  ];
  const codes = serverCode.assignCodes(servers);
  eq(codes.get("vice"), "VSRP", "Vice Side = VSRP");
  eq(codes.get("jogja"), "JGRP", "Jogjagamers = JGRP");
  eq(codes.get("hope"), "NHRP", "Nation Hope = NHRP");
  eq(codes.get("vendetta"), "VTDM", "Vendetta = VTDM");
  eq(codes.get("hs"), "HSRP", "HSRP");
  eq(codes.get("ss"), "SSRP", "SSRP");
  eq(codes.get("cp"), "CPRP", "CPRP");
  ok(serverCode.MODE_PATTERNS.some(([m]) => m === "RP"), "MODE_PATTERNS RP ada");
  eq(serverCode.modeOf({ hostname: "Zeta Free Roam", gamemode: "" }), "FR", "free roam = FR");
  ok(serverCode.brandCode({ hostname: "Vendetta Deathmatch", gamemode: "" }) === "VT", "override Vendetta = VT");
}

// ---------- 2. parseCreatedAtTs & umur ----------
{
  const ts = collector.parseCreatedAtTs("2026-11-14 22:12:06");
  eq(ts, Date.UTC(2026, 10, 14, 15, 12, 6) / 1000, "createdAt WIB dikonversi ke UTC");
  eq(collector.parseCreatedAtTs(""), 0, "createdAt kosong = 0");
  const now = Date.UTC(2026, 11, 28, 12, 0, 0) / 1000;
  const days = Math.floor((now - ts) / 86400);
  ok(days >= 43 && days <= 45, `umur terdaftar wajar (${days} hari)`);
}

// ---------- 3. computeCrowd: tanpa nama, ping 0 diabaikan, >100 pemain ditolak ----------
{
  const players = [
    { name: "PemainRahasiaSatu", ping: 0, score: 0 },
    { name: "PemainRahasiaDua", ping: 40, score: 1 },
    { name: "PemainRahasiaTiga", ping: 120, score: 5 },
    { name: "PemainRahasiaEmpat", ping: 200, score: 9 },
  ];
  const crowd = collector.computeCrowd(players, 4);
  eq(crowd.medianPing, 120, "ping 0 diabaikan; median 40,120,200 = 120");
  eq(crowd.newShare, 50, "skor <= 1 = 2 dari 4 = 50%");
  eq(crowd.medianScore, 3, "median skor = (1+5)/2 = 3");
  ok(!/PemainRahasia/.test(JSON.stringify(crowd)), "nama pemain tidak ikut");
  eq(collector.computeCrowd(players, 101), null, "server >100 pemain tidak dihitung");
  eq(collector.computeCrowd([], 10), null, "players kosong = null");

  const merged = collector.mergeCrowdStat({ medianPing: 100, newShare: 20, medianScore: 4, samples: 1 }, crowd);
  eq(merged.samples, 2, "mergeCrowdStat menambah samples");
  eq(merged.medianPing, 110, "mergeCrowdStat rata-rata ping");
  const after = collector.mergeCrowdStat(merged, crowd);
  eq(after.samples, 3, "samples jadi 3");
  ok(!/PemainRahasia/.test(JSON.stringify(after)), "nama tetap tidak tersimpan");
}

// ---------- 4. normalizeRecords: metadata baru, nama pemain dibuang ----------
{
  const payload = [
    {
      ipAddress: "31.58.143.109",
      port: 7777,
      online: 1,
      hostname: "Vice Side Roleplay | Go To School",
      gamemode: "VS:RP 1.3.6p1 A",
      language: "Indonesia",
      passworded: 0,
      maxplayers: 1000,
      onlinePlayers: 3,
      mapname: "San Andreas",
      version: "omp 1.5.8.3079",
      weather: 8,
      weburl: "https://discord.gg/vice",
      worldtime: "21:00",
      createdAt: "2026-11-14 22:12:06",
      tags: "roleplay, indonesia",
      logoUrl: "https://example.com/logo.png",
      players: [{ name: "PemainRahasia", ping: 55, score: 0 }, { name: "PemainRahasia2", ping: 0, score: 3 }],
    },
  ];
  const records = collector.normalizeRecords(payload, 1000);
  eq(records.length, 1, "1 record");
  const rec = records[0];
  eq(rec.language, "Indonesia", "language tersimpan");
  eq(rec.tags, ["roleplay", "indonesia"], "tags tersimpan");
  eq(rec.version, "omp 1.5.8.3079", "version tersimpan");
  eq(rec.weburl, "https://discord.gg/vice", "weburl tersimpan");
  eq(rec.passworded, false, "passworded tersimpan");
  eq(rec.logoUrl, "https://example.com/logo.png", "logoUrl tersimpan");
  eq(rec.createdAt, "2026-11-14 22:12:06", "createdAt tersimpan");
  ok(rec.createdAtTs > 0, "createdAtTs tersimpan");
  eq(rec.weather, 8, "weather numerik");
  eq(rec.crowd.samples, undefined, "crowd awal tanpa samples");
  eq(rec.crowd.medianPing, 55, "ping 0 diabaikan");
  ok(!/PemainRahasia/.test(JSON.stringify(records)), "nama pemain tidak pernah masuk record");
}

// ---------- 5. mergeDailyLive: wx, wxChanges, hourAvg, clock, crowd ----------
{
  const ts = Date.UTC(2026, 11, 27, 14, 0, 0) / 1000; // 21:00 WIB
  const d1 = collector.mergeDailyLive(null, "2026-12-27", ts, 15, [
    { key: "a:1", players: 10, weather: 1, worldtime: "21:00", hour: 21, crowd: { medianPing: 50, newShare: 10, medianScore: 4 } },
    { key: "b:1", players: 5, weather: 8, worldtime: "03:00", hour: 21, crowd: null },
  ]);
  const a1 = d1.servers["a:1"];
  eq(a1.wx, { 1: 1 }, "wx menit pertama");
  eq(a1.wxChanges, 0, "wxChanges awal 0");
  eq(a1.lastWx, "1", "lastWx diset");
  eq(a1.hourAvg[21], 10, "hourAvg jam 21");
  eq(a1.hourN[21], 1, "hourN jam 21");
  eq(a1.clock.samples, 1, "clock samples 1");
  eq(a1.clock.sync, 1, "21:00 WIB = sinkron");
  eq(a1.clock.values["21:00"], 1, "clock nilai 21:00");
  eq(a1.crowd.samples, 1, "crowd samples 1");
  const b1 = d1.servers["b:1"];
  eq(b1.clock.sync, 0, "03:00 WIB malam bukan sinkron jam 21");
  eq(b1.crowd, undefined, "crowd null tidak disimpan");

  const d2 = collector.mergeDailyLive(d1, "2026-12-27", ts + 60, 25, [
    { key: "a:1", players: 20, weather: 8, worldtime: "21:00", hour: 21, crowd: { medianPing: 100, newShare: 30, medianScore: 8 } },
    { key: "b:1", players: 0, weather: 8, worldtime: "03:00", hour: 21, crowd: null },
  ]);
  const a2 = d2.servers["a:1"];
  eq(a2.wx, { 1: 1, 8: 1 }, "wx menit bertambah");
  eq(a2.wxChanges, 1, "perubahan cuaca 1 -> 8 tercatat");
  eq(a2.hourAvg[21], 15, "rata-rata jam 21 = (10+20)/2");
  eq(a2.hourN[21], 2, "hourN = 2");
  eq(a2.clock.samples, 2, "clock samples 2");
  eq(a2.crowd.samples, 2, "crowd samples 2");
  eq(a2.crowd.medianPing, 75, "crowd ping rata-rata (50+100)/2");
  eq(d2.servers["b:1"].wx, { 8: 2 }, "cuaca sama tidak menambah wxChanges");
  eq(d2.servers["b:1"].wxChanges, 0, "wxChanges b tetap 0");
  eq(d2.date, "2026-12-27", "date tetap");
}

// ---------- 6. Backfill cuaca dari agg5 + agg60 (perkiraan) ----------
{
  const dayTs = Date.UTC(2026, 11, 27, 5, 0, 0) / 1000; // 12:00 WIB
  const agg5 = {
    [String(dayTs)]: [[1, 40, 5, 10, 100, 8, "12:00", dayTs, 5]],
  };
  const agg60a = dayTs + 3600; // 13:00 WIB
  const agg60b = dayTs + 7200; // 14:00 WIB
  const agg60 = {
    [String(agg60a)]: [[1, 50, 2, 20, 100, 1, "13:00", agg60a, 2]],
    [String(agg60b)]: [[1, 60, 2, 20, 100, 19, "14:00", agg60b, 2]],
  };
  const daily = {
    "2026-12-27": {
      servers: {
        "a:1": { avg: 10, samples: 5 },
        "b:1": { avg: 0, samples: 5, wx: { 4: 5 } },
      },
    },
  };
  const idxToKey = new Map([[1, "a:1"], [2, "b:1"]]);
  const res = collector.buildWeatherBackfillUpdates(daily, agg5, agg60, idxToKey);
  const base = "daily/2026-12-27/servers/a:1";
  eq(res.updates[`${base}/wx`], { 8: 5, 1: 60, 19: 60 }, "agg5 5 menit nyata + agg60 60 menit perkiraan");
  eq(res.updates[`${base}/wxEstimated`], 120, "menit perkiraan dari agg60 ditandai");
  eq(res.updates[`${base}/wxChanges`], 2, "perubahan 8 -> 1 -> 19");
  ok(!res.updates["daily/2026-12-27/servers/b:1/wx"], "server yang sudah punya wx dilewati");
  eq(res.updatedServers, 1, "1 server diperbarui");
}

// ---------- 7. allocateCodesForCatalog: kode disimpan sekali & stabil ----------
{
  const catalog = {
    "a:1": { idx: 1, hostname: "Vice Side Roleplay | Go To School", gamemode: "VS:RP", tags: [], recordPeak: 996, code: "VSRP" },
    "b:1": { idx: 2, hostname: "Jogjagamers Reality Project | est. 2009", gamemode: "JG:RP", tags: [], recordPeak: 523 },
  };
  const assigned = collector.allocateCodesForCatalog(catalog, []);
  ok(!assigned.has("a:1"), "server yang sudah punya kode tidak dialokasikan ulang");
  eq(assigned.get("b:1"), "JGRP", "server tanpa kode dapat JGRP");
  eq(serverCode.assignCodes([{ id: "x", hostname: "Vice Side Roleplay", gamemode: "VS:RP", recordPeak: 1 }]).get("x"), "VSRP", "assignCodes VSRP");
  const again = collector.allocateCodesForCatalog(
    { ...catalog, "b:1": { ...catalog["b:1"], code: "JGRP" } },
    []
  );
  eq(again.size, 0, "semua sudah punya kode -> tidak ada alokasi ulang");
}

// ---------- 8. classifyClock: sync / day / night / own ----------
{
  const sync = profileLib.classifyClock({ "21:00": 50, "22:00": 50 }, 100, 90);
  eq(sync.kind, "sync", ">=80% selisih <=1 jam = sinkron WIB");
  eq(sync.syncPct, 90, "syncPct 90");
  const day = profileLib.classifyClock({ "12:00": 99, "13:00": 1 }, 100, 0);
  eq(day.kind, "day", "satu nilai >=95% jam siang = siang abadi");
  const night = profileLib.classifyClock({ "23:00": 96 }, 96, 0);
  eq(night.kind, "night", "satu nilai >=95% jam malam = malam abadi");
  const own = profileLib.classifyClock({ "05:00": 30, "10:00": 30, "15:00": 30, "20:00": 10 }, 100, 20);
  eq(own.kind, "own", "berubah tapi tidak ikut WIB = zona sendiri");
  const empty = profileLib.classifyClock({}, 0, 0);
  eq(empty.kind, "unknown", "tanpa sampel = unknown");
  eq(profileLib.classifyClock({ "12:00": 30 }, 30, 0).ready, false, "sampel < 60 belum siap");
}

// ---------- 9. summarizeServer, buildProfile, umur & musim ----------
{
  const now = Date.UTC(2026, 11, 28, 12, 0, 0) / 1000;
  const createdVice = collector.parseCreatedAtTs("2026-11-14 22:12:06");
  const servers = {
    "v:7777": {
      idx: 1,
      ip: "31.58.143.109",
      port: 7777,
      hostname: "Vice Side Roleplay | Go To School",
      gamemode: "VS:RP 1.3.6p1 A",
      mapname: "San Andreas",
      code: "VSRP",
      language: "Indonesia",
      tags: ["roleplay"],
      version: "omp 1.5.8.3079",
      weburl: "https://discord.gg/vice",
      passworded: false,
      logoUrl: "",
      createdAt: "2026-11-14 22:12:06",
      createdAtTs: createdVice,
      firstSeenTs: createdVice,
      recordPeak: 996,
      recordTs: now - 86400,
    },
    "j:7777": {
      idx: 2,
      ip: "104.234.180.158",
      port: 7777,
      hostname: "Jogjagamers Reality Project | est. 2009",
      gamemode: "JG:RP",
      code: "JGRP",
      language: "Bahasa Indonesia / English",
      version: "0.3.7-R2",
      createdAtTs: collector.parseCreatedAtTs("2024-01-09 10:00:00"),
      firstSeenTs: now - 100 * 86400,
      recordPeak: 800,
      recordTs: now - 2 * 86400,
    },
  };
  const daily = {
    "2026-12-26": {
      servers: {
        "v:7777": {
          avg: 800, peak: 900, samples: 10,
          wx: { 1: 200, 8: 100 }, wxChanges: 2,
          hourAvg: [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 50, 80, 100, 120, 140, 160, 300, 500, 520, 480, 300, 100],
          clock: { samples: 120, sync: 118, values: { "21:00": 110, "22:00": 10 } },
          crowd: { medianPing: 60, newShare: 20, medianScore: 5, samples: 2 },
        },
        "j:7777": {
          avg: 400, peak: 500, samples: 10,
          wx: { 12: 300 }, wxChanges: 0,
          hourAvg: [300, 350, 380, 400, 400, 400, 400, 400, 400, 400, 400, 400, 450, 450, 450, 450, 450, 450, 450, 450, 450, 450, 450, 450],
          clock: { samples: 120, sync: 0, values: { "12:00": 120 } },
        },
      },
    },
  };
  const latest = {
    timestamp: now - 60,
    totalPlayers: 1300,
    activeServers: 2,
    rows: [
      [1, 900, 1000, 8, "21:00", 1],
      [2, 400, 999, 12, "12:00", 1],
    ],
  };
  const profile = profileLib.buildProfile({
    latest,
    servers,
    daily,
    meta: { schemaVersion: 2 },
    nowSeconds: now,
    generatedAt: now,
  });
  eq(profile.success, true, "profile.success");
  eq(profile.servers.length, 2, "2 server");
  eq(profile.meta.days, 1, "1 hari rekaman");
  eq(profile.latest.rainPlayers, 900, "hujan ID 8 = 900 pemain");
  eq(profile.latest.rainServers, 1, "hujan ID 8 = 1 server");
  // j:7777 worldtime 12:00 bukan malam, jadi nightKnownPlayers = 1300, night = 900
  eq(profile.latest.nightKnownPlayers, 1300, "pemain berjam terbaca 1300");
  eq(profile.latest.nightPlayers, 900, "pemain malam = 900");
  eq(profile.latest.nightPlayerShare, 69.23, "porsi malam 69,23%");

  const vice = profile.servers.find((s) => s.code === "VSRP");
  ok(vice, "server VSRP ada");
  eq(vice.summary.rainMinutes, 100, "rainMinutes VSRP");
  eq(vice.summary.recordedMinutes, 300, "recordedMinutes VSRP");
  eq(vice.summary.rainPct, 33.33, "rainPct VSRP");
  eq(vice.summary.wakeHour, 18, "jam bangun: jam pertama >= 50% peak (520*0.5=260) = 18");
  eq(vice.summary.peakHour, 20, "jam peak 20");
  eq(vice.summary.clock.kind, "sync", "VSRP sinkron WIB");
  eq(vice.summary.clock.topValue, "21:00", "nilai jam teratas");
  eq(vice.summary.clock.samples, 120, "samples clock");
  eq(vice.summary.crowd.samples, 2, "crowd samples");
  eq(vice.summary.crowd.medianPing, 60, "crowd medianPing");
  eq(vice.summary.topWeather.id, "1", "cuaca favorit VSRP = ID 1");
  ok(vice.rank === 1, "VSRP rank 1");
  const jogja = profile.servers.find((s) => s.code === "JGRP");
  eq(jogja.summary.clock.kind, "day", "JGRP siang abadi");
  ok(jogja.rank === 2, "JGRP rank 2");
  ok(profile.servers.every((s) => s.createdAtTs > 0), "createdAtTs dibawa ke profile");

  // Efek samping: tidak ada nama pemain di JSON profile
  ok(!/PemainRahasia/.test(JSON.stringify(profile)), "profile bebas nama pemain");

  // Umur & ulang tahun
  const cm = require("../web/cerita-model.js");
  eq(cm.ageDays(createdVice, now), 43, "umur terdaftar VSRP 43 hari");
  eq(cm.ageText(43), "43 hari", "ageText hari");
  eq(cm.ageText(400), "1 th 35 hr", "ageText tahun");
  const ann = cm.anniversary(collector.parseCreatedAtTs("2024-01-09 10:00:00"), now);
  ok(ann && ann.days === 12 && ann.age === 3, "Jogjagamers genap 3 tahun terdaftar 9 Jan 2027 (12 hari lagi)");
  eq(cm.weatherName(24), "Langit aneh (ID 24)", "ID >= 23 = Langit aneh");
  eq(cm.weatherGroup(8), "hujan", "8 = hujan");
  eq(cm.weatherGroup(16), "hujan", "16 = hujan");
  eq(cm.weatherGroup(19), "badai", "19 = badai pasir");
}

// ---------- 10. Jam malam: 19.00-04.00 ----------
{
  ok(profileLib.isNightHour(19), "19 malam");
  ok(profileLib.isNightHour(0), "00 malam");
  ok(profileLib.isNightHour(4), "04 malam");
  ok(!profileLib.isNightHour(5), "05 bukan malam");
  ok(!profileLib.isNightHour(18), "18 bukan malam");
}

console.log(`OK test_profile: ${checks} cek lulus`);
