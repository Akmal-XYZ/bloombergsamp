/* Node test: mesin ISSG NEWSWIRE (buildWorldEvents) di web/world.js. */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..", "web");
const sandbox = {
  console,
  Date,
  Math,
  JSON,
  Number,
  String,
  Array,
  Object,
  Map,
  Set,
  RegExp,
  Intl,
  Promise,
  Error,
  setTimeout,
  clearTimeout,
  setInterval: () => 0,
  clearInterval: () => {},
  localStorage: { getItem: () => null, setItem: () => {} },
  navigator: {},
  document: undefined,
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
// Shim helper app.js (di browser sudah global dari app.js).
const intFmt = new Intl.NumberFormat("id-ID");
const dec1Fmt = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
sandbox.fmtInt = (value) => (Number.isFinite(Number(value)) ? intFmt.format(Math.round(Number(value))) : "—");
sandbox.fmtSignedInt = (value) => {
  const n = Math.round(Number(value) || 0);
  return `${n > 0 ? "+" : ""}${intFmt.format(n)}`;
};
sandbox.fmtDec1 = (value) => (Number.isFinite(Number(value)) ? dec1Fmt.format(Number(value)) : "—");
sandbox.clamp = (value, min, max) => Math.min(max, Math.max(min, value));
sandbox.escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
sandbox.truncateText = (value, maxLength) => {
  const text = String(value ?? "");
  const max = Number(maxLength) || 0;
  return max > 0 && text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text;
};
sandbox.formatDuration = (seconds) => {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (!total) return "0 mnt";
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days > 0) return hours > 0 ? `${days} hari ${hours} jam` : `${days} hari`;
  if (hours > 0) return minutes > 0 ? `${hours} jam ${minutes} mnt` : `${hours} jam`;
  return `${Math.max(1, minutes)} mnt`;
};
vm.createContext(sandbox);

function load(file) {
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), sandbox, { filename: file });
}
load("sky.js");
load("story.js");
load("server-code.js");
load("newswire.js");
load("world.js");

const world = sandbox.SampWorld;
const { buildWorldEvents, wibParts, getWibDayKey } = world._internals;
const newswire = sandbox.SampNewswire;
const Sky = sandbox.SampSky;

function namesObj(map) {
  return new Map(Object.entries(map));
}

function buildData(frames, names) {
  return frames.map((frame) => {
    const entries = new Map();
    Object.keys(frame.servers).forEach((id) => {
      const raw = frame.servers[id];
      const base = names.get(id) || id;
      const offline = raw === null || raw === undefined;
      const value = offline ? 0 : Number(raw.value) || 0;
      const cap = offline ? 0 : Number(raw.cap) || 0;
      entries.set(id, {
        id,
        ip: id.split(":")[0],
        port: Number(id.split(":")[1]) || 0,
        name: base,
        value,
        cap,
        online: !offline,
      });
    });
    const onlineList = Array.from(entries.values())
      .filter((entry) => entry.online)
      .sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
    onlineList.forEach((entry, index) => {
      entry.rank = index + 1;
    });
    const players = onlineList.filter((entry) => entry.value > 0);
    const total = players.reduce((sum, entry) => sum + entry.value, 0);
    players.forEach((entry) => {
      entry.share = total > 0 ? (entry.value / total) * 100 : 0;
    });
    const top3 = players.slice(0, 3).reduce((sum, entry) => sum + entry.value, 0);
    return {
      timestamp: frame.ts,
      total,
      activeServers: onlineList.length,
      entries,
      onlineList,
      players,
      top3Share: total > 0 ? (top3 / total) * 100 : 0,
      gini: null,
    };
  });
}

function runEvents(frames, options) {
  const opts = options || {};
  const names = namesObj(opts.names || {});
  const data = buildData(frames, names);
  return buildWorldEvents(data, opts.gapThreshold || 1800, names, {
    yesterdaySnapshots: opts.yesterdaySnapshots || [],
  });
}

function has(events, type, predicate) {
  return events.some((event) => event.type === type && (!predicate || predicate(event)));
}

function assert(condition, message) {
  if (!condition) {
    throw new Error("FAIL: " + message);
  }
}

let checks = 0;
function ok(condition, message) {
  assert(condition, message);
  checks += 1;
}

const UTC_DAY = Date.UTC(2026, 11, 27) / 1000; // 27 Des 2026 00:00 UTC = 07:00 WIB
const WIB = 7 * 3600;
function wib(hour, minute, secondBase) {
  return (secondBase || UTC_DAY) - WIB + hour * 3600 + (minute || 0) * 60;
}

// 1. surge_big / plunge_big / milestone_up / milestone_down / recovery / full / record_server
{
  const names = { "1.1.1.1:7777": "Alpha", "2.2.2.2:7777": "Beta", "3.3.3.3:7777": "Gamma" };
  const frames = [
    { ts: wib(10, 0), servers: { "1.1.1.1:7777": { value: 90, cap: 200 }, "2.2.2.2:7777": { value: 600, cap: 1000 }, "3.3.3.3:7777": { value: 90, cap: 100 } } },
    { ts: wib(10, 10), servers: { "1.1.1.1:7777": { value: 200, cap: 200 }, "2.2.2.2:7777": { value: 480, cap: 1000 }, "3.3.3.3:7777": { value: 96, cap: 100 } } },
    { ts: wib(10, 20), servers: { "1.1.1.1:7777": { value: 210, cap: 200 }, "2.2.2.2:7777": { value: 610, cap: 1000 }, "3.3.3.3:7777": { value: 96, cap: 100 } } },
  ];
  const events = runEvents(frames, { names });
  ok(has(events, "surge_big", (e) => e.serverId === "1.1.1.1:7777" && /110/.test(e.text)), "surge_big terpicu");
  ok(has(events, "milestone_up", (e) => e.serverId === "1.1.1.1:7777" && /100|200/.test(e.text)), "milestone_up terpicu");
  ok(has(events, "plunge_big", (e) => e.serverId === "2.2.2.2:7777"), "plunge_big terpicu");
  ok(has(events, "milestone_down", (e) => e.serverId === "2.2.2.2:7777"), "milestone_down terpicu");
  ok(has(events, "recovery", (e) => e.serverId === "2.2.2.2:7777"), "recovery terpicu");
  ok(has(events, "full", (e) => e.serverId === "3.3.3.3:7777"), "full terpicu");
  ok(has(events, "record_server", (e) => e.serverId === "1.1.1.1:7777"), "record_server terpicu");
  ok(has(events, "surge") === false, "surge biasa tidak dobel dengan surge_big");
  events.forEach((event) => {
    ok(event.level === "FLASH" || event.level === "UPDATE" || event.level === "RECAP", "level valid: " + event.type);
    ok(!/[{}]/.test(event.text) && !/NaN|undefined/.test(event.text), "teks bersih: " + event.type + " -> " + event.text);
  });
}

// 2. streak: 5 langkah searah; selisih 0 memutus.
{
  const names = { "1.1.1.1:7777": "Streaker" };
  const frames = [];
  const values = [2000, 2004, 2008, 2012, 2016, 2020, 2024, 2028, 2028, 2032];
  values.forEach((value, index) => {
    frames.push({ ts: wib(11, index * 2), servers: { "1.1.1.1:7777": { value, cap: 4000 } } });
  });
  const events = runEvents(frames, { names });
  const streakEvents = events.filter((e) => e.type === "streak_up");
  ok(streakEvents.length >= 1, "streak_up terpicu");
  ok(streakEvents.every((e) => /[5-9]/.test(e.text)), "streak_up menyebut jumlah langkah");
  const streakDownFrames = [];
  [5000, 4990, 4980, 4970, 4960, 4950].forEach((value, index) => {
    streakDownFrames.push({ ts: wib(12, index * 2), servers: { "1.1.1.1:7777": { value, cap: 9000 } } });
  });
  const downEvents = runEvents(streakDownFrames, { names });
  ok(downEvents.some((e) => e.type === "streak_down"), "streak_down terpicu");
}

// 3. rank_top3 & overtake (top 15, gap >= 10).
{
  const names = {
    "1.1.1.1:7777": "TopOne",
    "2.2.2.2:7777": "TopTwo",
    "3.3.3.3:7777": "TopThree",
    "4.4.4.4:7777": "Fourth",
    "5.5.5.5:7777": "Fifth",
  };
  const names2 = { ...names };
  const frames = [
    {
      ts: wib(13, 0),
      servers: {
        "1.1.1.1:7777": { value: 1000, cap: 2000 },
        "2.2.2.2:7777": { value: 900, cap: 2000 },
        "3.3.3.3:7777": { value: 800, cap: 2000 },
        "4.4.4.4:7777": { value: 500, cap: 2000 },
        "5.5.5.5:7777": { value: 480, cap: 2000 },
      },
    },
    {
      ts: wib(13, 10),
      servers: {
        "1.1.1.1:7777": { value: 1000, cap: 2000 },
        "3.3.3.3:7777": { value: 910, cap: 2000 },
        "2.2.2.2:7777": { value: 890, cap: 2000 },
        "4.4.4.4:7777": { value: 505, cap: 2000 },
        "5.5.5.5:7777": { value: 530, cap: 2000 },
      },
    },
  ];
  void names2;
  const events = runEvents(frames, { names });
  ok(has(events, "rank_top3"), "rank_top3 terpicu");
  ok(has(events, "overtake"), "overtake terpicu");
}

// 4. new_listing, offline, comeback.
{
  const names = { "1.1.1.1:7777": "Lama", "9.9.9.9:7777": "Baru" };
  const frames = [];
  for (let i = 0; i < 8; i += 1) {
    const servers = { "1.1.1.1:7777": { value: 300 + i, cap: 500 } };
    if (i >= 4 && i <= 6) {
      servers["1.1.1.1:7777"] = null;
    }
    if (i >= 2) {
      servers["9.9.9.9:7777"] = { value: 150, cap: 400 };
    }
    frames.push({ ts: wib(14, i * 5), servers });
  }
  const events = runEvents(frames, { names });
  ok(has(events, "new_listing", (e) => e.serverId === "9.9.9.9:7777"), "new_listing terpicu");
  ok(has(events, "offline", (e) => e.serverId === "1.1.1.1:7777"), "offline terpicu");
  ok(has(events, "comeback", (e) => e.serverId === "1.1.1.1:7777"), "comeback terpicu");
}

// 5. breadth_up / breadth_down (>=70% searah).
{
  const names = {};
  const makeServers = (values) => {
    const out = {};
    values.forEach((value, index) => {
      const id = `10.0.0.${index + 1}:7777`;
      names[id] = `S${index + 1}`;
      out[id] = { value, cap: 5000 };
    });
    return out;
  };
  const frames = [
    { ts: wib(15, 0), servers: makeServers([100, 200, 300, 400, 500]) },
    { ts: wib(15, 10), servers: makeServers([110, 210, 310, 410, 505]) },
    { ts: wib(15, 20), servers: makeServers([105, 205, 305, 405, 500]) },
  ];
  const events = runEvents(frames, { names });
  ok(has(events, "breadth_up"), "breadth_up terpicu");
  ok(has(events, "breadth_down"), "breadth_down terpicu");
}

// 6. concentration (top3 share melewati 40/50/60).
{
  const names = {};
  const make = (top, rest) => {
    const out = {};
    for (let i = 0; i < 10; i += 1) {
      const id = `16.0.0.${i + 1}:7777`;
      names[id] = `C${i + 1}`;
      out[id] = { value: i < 3 ? top : rest, cap: 9999 };
    }
    return out;
  };
  const frames = [
    { ts: wib(16, 0), servers: make(100, 100) },
    { ts: wib(16, 10), servers: make(1000, 50) },
  ];
  const events = runEvents(frames, { names });
  ok(has(events, "concentration"), "concentration terpicu");
}

// 7. prime_open (19.00 WIB) & daily_wrap (23.59 WIB) & record_issg.
{
  const names = {};
  const makeServers = (count, value) => {
    const out = {};
    for (let i = 0; i < count; i += 1) {
      const id = `11.0.0.${i + 1}:7777`;
      names[id] = `P${i + 1}`;
      out[id] = { value, cap: 5000 };
    }
    return out;
  };
  const frames = [
    { ts: wib(18, 40), servers: makeServers(3, 100) },
    { ts: wib(18, 55), servers: makeServers(3, 110) },
    { ts: wib(19, 5), servers: makeServers(3, 120) },
    { ts: wib(19, 20), servers: makeServers(3, 130) },
    { ts: wib(19, 35), servers: makeServers(3, 140) },
    { ts: wib(19, 50), servers: makeServers(3, 150) },
    { ts: wib(23, 20), servers: makeServers(3, 160) },
    { ts: wib(23, 40), servers: makeServers(3, 170) },
  ];
  const events = runEvents(frames, { names });
  ok(has(events, "prime_open"), "prime_open terpicu");
  ok(has(events, "daily_wrap"), "daily_wrap terpicu");
  ok(has(events, "record_issg"), "record_issg terpicu");
}

// 8. vs_yesterday (toleransi +-1 jam).
{
  const names = { "1.1.1.1:7777": "Y" };
  const frames = [
    { ts: wib(20, 0), servers: { "1.1.1.1:7777": { value: 200, cap: 1000 } } },
    { ts: wib(20, 10), servers: { "1.1.1.1:7777": { value: 220, cap: 1000 } } },
  ];
  const yesterdaySnapshots = [
    { timestamp: wib(19, 35, UTC_DAY - 86400), totalPlayers: 150 },
    { timestamp: wib(20, 0, UTC_DAY - 86400), totalPlayers: 120 },
  ];
  const events = runEvents(frames, { names, yesterdaySnapshots });
  ok(has(events, "vs_yesterday"), "vs_yesterday terpicu");
}

// 9. data_gap: tidak ada event lintas gap, kecuali data_gap; anti-spam 1 jenis per jam.
{
  const names = { "1.1.1.1:7777": "Gap" };
  const frames = [
    { ts: wib(21, 0), servers: { "1.1.1.1:7777": { value: 100, cap: 1000 } } },
    { ts: wib(21, 10), servers: { "1.1.1.1:7777": { value: 105, cap: 1000 } } },
    { ts: wib(21, 20), servers: { "1.1.1.1:7777": { value: 110, cap: 1000 } } },
    // gap 3 jam
    { ts: wib(24, 20), servers: { "1.1.1.1:7777": { value: 900, cap: 1000 } } },
  ];
  const events = runEvents(frames, { names, gapThreshold: 1800 });
  ok(has(events, "data_gap", (e) => /3 jam/.test(e.text)), "data_gap terpicu dengan durasi");
  const afterGap = events.filter((e) => e.t >= wib(24, 20));
  ok(
    afterGap.length === 1 && afterGap[0].type === "data_gap",
    "tidak ada event lintas gap (dapat: " + afterGap.map((e) => e.type).join(",") + ")"
  );
}

// 10. Anti-spam 1 jenis per server per jam + memori cerita "Ke-2 hari ini".
{
  const names = { "1.1.1.1:7777": "Spam" };
  const frames = [
    { ts: wib(9, 30), servers: { "1.1.1.1:7777": { value: 500, cap: 5000 } } },
    // dalam jam yang sama (09:xx): dua lonjakan berturut-turut
    { ts: wib(9, 38), servers: { "1.1.1.1:7777": { value: 600, cap: 5000 } } },
    { ts: wib(9, 46), servers: { "1.1.1.1:7777": { value: 700, cap: 5000 } } },
    // jam berikutnya: lonjakan lagi -> jenis yang sama, hari yang sama => Ke-2
    { ts: wib(10, 10), servers: { "1.1.1.1:7777": { value: 800, cap: 5000 } } },
  ];
  const events = runEvents(frames, { names });
  const surges = events.filter((e) => e.type === "surge_big" && e.serverId === "1.1.1.1:7777");
  ok(surges.length === 2, "anti-spam: 1 jenis per server per jam (dapat " + surges.length + ")");
  const repeats = surges.map((e) => e.repeat).sort();
  ok(repeats.includes(2), "memori cerita: Ke-2 hari ini");
  ok(getWibDayKey(wib(9, 10)) === getWibDayKey(wib(10, 10)), "hari WIB sama");
}

// 11. Maksimal 100 item + deterministik + semua tipe NEWS bisa muncul digabung.
{
  const names = {};
  const frames = [];
  const serverCount = 6;
  for (let i = 0; i < serverCount; i += 1) {
    names[`12.0.0.${i + 1}:7777`] = `Many${i + 1}`;
  }
  for (let step = 0; step < 30; step += 1) {
    const servers = {};
    for (let i = 0; i < serverCount; i += 1) {
      const base = 100 + i * 60;
      const wave = step % 2 === 0 ? 1 : -1;
      const value = Math.max(5, base + wave * (40 + step * 3) + i * 7);
      servers[`12.0.0.${i + 1}:7777`] = { value, cap: 600 };
    }
    frames.push({ ts: wib(6, step * 25), servers });
  }
  const first = runEvents(frames, { names });
  const second = runEvents(frames, { names });
  ok(first.length <= 100, "maksimal 100 item (" + first.length + ")");
  ok(JSON.stringify(first) === JSON.stringify(second), "deterministik untuk data sama");
  ok(first.length > 0, "ada berita");
}

// 12. Radar terbengkalai: went_empty, revived, fallen (level & teks).
{
  const names = { "1.1.1.1:7777": "Alpha" };
  // went_empty: dari 50 ke 0, bertahan >= 1 jam.
  const emptyFrames = [{ ts: wib(8, 0), servers: { "1.1.1.1:7777": { value: 50, cap: 200 } } }];
  for (let i = 1; i <= 7; i += 1) {
    emptyFrames.push({ ts: wib(8, i * 10), servers: { "1.1.1.1:7777": { value: 0, cap: 200 } } });
  }
  const emptyEvents = runEvents(emptyFrames, { names, gapThreshold: 1800 });
  const wentEmpty = emptyEvents.find((e) => e.type === "went_empty");
  ok(Boolean(wentEmpty), "went_empty terpicu");
  ok(wentEmpty.level === "UPDATE", "went_empty level UPDATE");
  ok(wentEmpty.text === "Alpha kosong setelah sempat 50", "went_empty teks: " + wentEmpty.text);

  // revived: kosong >= 24 jam lalu >= 5 pemain.
  const revivedFrames = [
    { ts: wib(9, 0), servers: { "1.1.1.1:7777": { value: 0, cap: 200 } } },
    { ts: wib(9, 0) + 86400 + 600, servers: { "1.1.1.1:7777": { value: 8, cap: 200 } } },
  ];
  const revivedEvents = runEvents(revivedFrames, { names, gapThreshold: 100000 });
  const revived = revivedEvents.find((e) => e.type === "revived");
  ok(Boolean(revived), "revived terpicu");
  ok(revived.level === "UPDATE", "revived level UPDATE");
  ok(/^Alpha hidup lagi: 8 pemain setelah 1 hari$/.test(revived.text), "revived teks: " + revived.text);

  // fallen: masuk BEKAS RAMAI (rec >= 30, now <= 10% rec) -> FLASH.
  const fallenFrames = [
    { ts: wib(10, 0), servers: { "1.1.1.1:7777": { value: 50, cap: 200 } } },
    { ts: wib(10, 10), servers: { "1.1.1.1:7777": { value: 4, cap: 200 } } },
  ];
  const fallenEvents = runEvents(fallenFrames, { names });
  const fallen = fallenEvents.find((e) => e.type === "fallen");
  ok(Boolean(fallen), "fallen terpicu");
  ok(fallen.level === "FLASH", "fallen level FLASH");
  ok(/^Alpha tinggal 4 dari record \d+$/.test(fallen.text), "fallen teks: " + fallen.text);

  // abandoned: level RECAP + teks.
  const story = sandbox.SampStory;
  ok(story.NEWS.abandoned.level === "RECAP", "abandoned level RECAP");
  ok(story.renderNews("abandoned", { n: "3" }, "abandoned|3") === "3 server resmi terbengkalai minggu ini", "abandoned teks");
}

// 13. Berita langit hidup: jenis baru, anti-spam, judul singkat, lede/konteks/catatan.
function wxRow(id, ts, value, weather, worldtime, hostname) {
  const [ip, port] = id.split(":");
  return {
    timestamp: ts,
    ip,
    port: Number(port),
    hostname: hostname || "Server Uji",
    gamemode: "RP",
    mapname: "San Andreas",
    onlinePlayers: value,
    maxplayers: 200,
    worldtime: worldtime === undefined ? "12:00" : worldtime,
    weather,
    availability: 1,
  };
}

function weatherEvents(rows, extra) {
  return newswire.buildEventsFromData({ rows, profile: (extra && extra.profile) || null, baseEvents: [], nowSeconds: (extra && extra.now) || 0 });
}

{
  // a) badai mulai setelah kering 13 jam, transisi lain di hari sama -> hanya 1 berita (prioritas).
  const LONG = "Vice Side Roleplay | Go To School #1";
  const rows = [];
  const base = wib(0, 10, UTC_DAY + 86400); // 28 Des 2026 00.10 WIB
  for (let h = 0; h <= 22; h += 1) {
    const weather = h <= 12 ? "1" : h <= 15 ? "8" : h <= 18 ? "4" : "1";
    rows.push(wxRow("1.1.1.1:7777", base + h * 3600, 40, weather, "12:00", LONG));
  }
  const built = weatherEvents(rows, { now: base + 22 * 3600 + 60 });
  const weather = built.events.filter((e) => e.category === "cuaca");
  ok(weather.length === 1, "satu berita cuaca per server per hari (dapat " + weather.map((e) => e.type) + ")");
  const storm = weather[0];
  ok(storm.type === "storm_start", "prioritas memilih storm_start: " + storm.type);
  ok(storm.meta.keringLama === true && /13 jam/.test(storm.meta.durasi), "kering 13 jam -> keringLama + durasi: " + storm.meta.durasi);
  ok(storm.text.includes("VSRP") || storm.text.includes(storm.serverCode), "judul pakai singkatan server: " + storm.text);
  ok(!storm.text.includes(LONG), "judul tidak memuat hostname panjang");
  ok(storm.hostname === LONG, "hostname lengkap tetap dibawa untuk detail");
  ok(typeof storm.lede === "string" && storm.lede.length > 5, "lede ada: " + storm.lede);
  ok(/langit server/i.test(storm.note || ""), "catatan memakai NOTE_RULES: " + storm.note);
  ok(typeof storm.konteks === "string" && /rata-rata 24 jam/.test(storm.konteks), "konteks membandingkan rata-rata 24 jam: " + storm.konteks);
  const detail = newswire.buildDetailText(storm);
  ok(detail.includes(storm.lede) && detail.includes(storm.konteks) && detail.includes(storm.note), "detail = judul + lede + konteks + catatan");
  ok(detail.includes(`Server: ${LONG}.`), "detail memuat hostname lengkap");
  ok(!/bukan vonis sebab-akibat/.test(detail), "buildDetailText lama sudah diganti");

  // b) pemain < 5 tidak memicu berita cuaca.
  const lowRows = rows.map((r) => ({ ...r, onlinePlayers: 4 }));
  const low = weatherEvents(lowRows, { now: base + 22 * 3600 + 60 });
  ok(low.events.filter((e) => e.category === "cuaca").length === 0, "cuaca butuh minimal 5 pemain");

  // c) prioritas kiamat > pasir > badai > kabut; semua di hari yang sama.
  const multi = [];
  const mbase = wib(1, 0, UTC_DAY + 86400);
  ["1", "8", "9", "19", "43", "43", "1", "1"].forEach((w, i) => {
    multi.push(wxRow("2.2.2.2:7777", mbase + i * 3600, 60, w, "20:00", "Multi Langit"));
  });
  const multiEvents = weatherEvents(multi, { now: mbase + 7 * 3600 + 60 }).events.filter((e) => e.category === "cuaca");
  ok(multiEvents.length === 1 && multiEvents[0].type === "doom_start", "prioritas doom_start menang: " + multiEvents.map((e) => e.type));
  ok(multiEvents[0].level === "FLASH", "doom_start level FLASH");

  // d) badai pasir -> sky_back (beda hari), badai -> reda, interior (odd_start), kabut.
  const sandBack = [];
  const sbase = wib(0, 0, UTC_DAY + 86400);
  for (let h = 0; h < 26; h += 1) {
    const weather = h === 22 || h === 23 ? "19" : "1";
    sandBack.push(wxRow("3.3.3.3:7777", sbase + h * 3600, 55, weather, "08:00", "Sand Back"));
  }
  const sbEvents = weatherEvents(sandBack, { now: sbase + 25 * 3600 + 60 }).events.filter((e) => e.category === "cuaca");
  ok(sbEvents.length === 2, "sand_start hari 1 + sky_back hari 2 (dapat " + sbEvents.map((e) => e.type) + ")");
  ok(sbEvents.some((e) => e.type === "sand_start" && e.level === "FLASH"), "sand_start FLASH");
  const back = sbEvents.find((e) => e.type === "sky_back");
  ok(Boolean(back) && back.level === "RECAP", "sky_back RECAP");
  ok(back && /kembali ke/i.test(back.lede || "") && /2 jam/.test(back.lede || ""), "sky_back lede menyebut langit baru + durasi: " + (back && back.lede));
  ok(back && /langit server/i.test(back.note || ""), "sky_back catatan dari NOTE_RULES: " + (back && back.note));
  ok(back && back.meta.langit === "Cerah Los Santos", "sky_back memakai nama langit sky.js: " + (back && back.meta && back.meta.langit));

  const oddRows = [];
  const obase = wib(2, 0, UTC_DAY + 86400);
  ["1", "1", "20", "20", "1", "1"].forEach((w, i) => oddRows.push(wxRow("4.4.4.4:7777", obase + i * 3600, 80, w, "22:00", "Odd Interior")));
  const oddEvents = weatherEvents(oddRows, { now: obase + 5 * 3600 + 60 }).events.filter((e) => e.category === "cuaca");
  ok(oddEvents.length === 1 && oddEvents[0].type === "odd_start", "interior memicu odd_start: " + oddEvents.map((e) => e.type));
  ok(oddEvents[0] && /Warna Interior A|Langit Bawah Air/i.test(oddEvents[0].lede || ""), "odd_start memakai nama langit sky.js: " + (oddEvents[0] && oddEvents[0].lede));

  const fogRows = [];
  const fbase = wib(3, 0, UTC_DAY + 86400);
  ["1", "9", "9", "1", "1"].forEach((w, i) => fogRows.push(wxRow("5.5.5.5:7777", fbase + i * 3600, 90, w, "05:00", "Fog Uji")));
  const fogEvents = weatherEvents(fogRows, { now: fbase + 4 * 3600 + 60 }).events.filter((e) => e.category === "cuaca");
  ok(fogEvents.length === 1 && fogEvents[0].type === "fog_start", "kabut memicu fog_start: " + fogEvents.map((e) => e.type));
  ok(fogEvents[0] && fogEvents[0].meta.langit === "Kabut Tebal", "fog_start memakai nama langit sky.js: " + (fogEvents[0] && fogEvents[0].meta && fogEvents[0].meta.langit));

  const endRows = [];
  const ebase = wib(4, 0, UTC_DAY + 86400);
  for (let h = 0; h <= 8; h += 1) endRows.push(wxRow("6.6.6.6:7777", ebase + h * 3600, 70, h < 6 ? "8" : "1", "15:00", "Badai Reda"));
  const endEvents = weatherEvents(endRows, { now: ebase + 8 * 3600 + 60 }).events.filter((e) => e.category === "cuaca");
  ok(endEvents.length === 1 && endEvents[0].type === "storm_end", "badai reda memicu storm_end: " + endEvents.map((e) => e.type));
  ok(endEvents[0] && /Setelah/.test(endEvents[0].lede || "") && /6 jam/.test(endEvents[0].lede || ""), "storm_end lede menyebut durasi: " + (endEvents[0] && endEvents[0].lede));
}

// 14. Jam kota: lompat <= 60 menit & < 3 lompatan per 24 jam; data bolong 6 jam bukan berita.
{
  const cbase = wib(6, 0, UTC_DAY + 86400);
  const rows = [];
  const times = ["12:00", "12:00", "12:00", "20:00", "20:00", "20:00", "20:00"];
  times.forEach((wt, i) => rows.push(wxRow("7.7.7.7:7777", cbase + i * 3600, 50, "1", wt, "Jam Uji")));
  const events = weatherEvents(rows, { now: cbase + 6 * 3600 + 60 }).events.filter((e) => e.type === "clock_change");
  ok(events.length === 1, "1 lompatan jam dalam 24 jam -> clock_change");
  ok(events[0].meta.dari === "12.00" && events[0].meta.ke === "20.00", "clock_change dari/ke: " + JSON.stringify(events[0].meta));
  ok(/12\.00/.test(events[0].lede || "") && /20\.00/.test(events[0].lede || ""), "lede clock_change menyebut jam lama/baru: " + events[0].lede);
  ok(/jam server/i.test(events[0].note || ""), "catatan clock_change dari NOTE_RULES: " + events[0].note);
  ok(!/lompat ke/i.test(events[0].text) || /lompat dari/.test(events[0].text), "judul clock_change bersih: " + events[0].text);

  // >= 3 lompatan dalam 24 jam: jam memang cepat, bukan berita.
  const fast = [];
  const fbase = wib(7, 0, UTC_DAY + 86400);
  const seq = ["12:00", "20:00", "04:00", "12:00", "20:00", "04:00", "12:00"];
  seq.forEach((wt, i) => fast.push(wxRow("8.8.8.8:7777", fbase + i * 3600, 80, "1", wt, "Jam Cepat")));
  const fastEvents = weatherEvents(fast, { now: fbase + 6 * 3600 + 60 }).events.filter((e) => e.type === "clock_change");
  ok(fastEvents.length === 0, "3+ lompatan per 24 jam bukan berita jam (dapat " + fastEvents.length + ")");

  // Data bolong 6 jam: worldtime & cuaca beda jauh bukan lompatan / perubahan langit.
  const gbase = wib(9, 0, UTC_DAY + 86400);
  const gapRows = [
    wxRow("9.9.9.9:7777", gbase, 60, "1", "12:00", "Data Bolong"),
    wxRow("9.9.9.9:7777", gbase + 3600, 60, "1", "12:00", "Data Bolong"),
    wxRow("9.9.9.9:7777", gbase + 2 * 3600, 60, "1", "12:00", "Data Bolong"),
    wxRow("9.9.9.9:7777", gbase + 8 * 3600, 60, "8", "20:00", "Data Bolong"),
    wxRow("9.9.9.9:7777", gbase + 9 * 3600, 60, "8", "21:00", "Data Bolong"),
  ];
  const gapEvents = weatherEvents(gapRows, { now: gbase + 9 * 3600 + 60 }).events;
  ok(gapEvents.filter((e) => e.type === "clock_change").length === 0, "gap 6 jam tidak membuat clock_change");
  ok(gapEvents.filter((e) => e.category === "cuaca").length === 0, "gap 6 jam tidak membuat berita cuaca");
}

// 15. Bobot skor × (clock_change 0.35, sky_back 0.6, cuaca lain 0.9, sisanya 1).
{
  const mk = (type) => ({ type, level: "UPDATE", before: 10, after: 50, size: 50 });
  const base = newswire.computeImportance(mk("surge"));
  const ratio = (type) => {
    const score = newswire.computeImportance(mk(type));
    const expected = type === "clock_change" ? 0.35 : type === "sky_back" ? 0.6 : 0.9;
    return { got: score / base, expected };
  };
  [
    ["clock_change", 0.35],
    ["sky_back", 0.6],
    ["storm_start", 0.9],
    ["storm_end", 0.9],
    ["sand_start", 0.9],
    ["fog_start", 0.9],
    ["odd_start", 0.9],
    ["doom_start", 0.9],
  ].forEach(([type]) => {
    const r = ratio(type);
    ok(Math.abs(r.got - r.expected) < 0.02, `bobot ${type} = ${r.expected} (dapat ${r.got.toFixed(3)})`);
  });
  ok(Math.abs(ratio("surge").got - 1) < 0.001, "bobot jenis lain = 1");
}

// 16. Cerita hari ini, ringkasan langit, dan Koran.
{
  // a) rekaman 15 jam -> lagi dikumpulin.
  const nowShort = UTC_DAY + 23 * 3600 + 600;
  const shortRows = [];
  for (let i = 0; i < 15; i += 1) {
    shortRows.push(wxRow("1.1.1.1:7777", nowShort - i * 3600, 100 + i, "1", "12:00", "Day"));
  }
  const shortDay = newswire.buildDayStory(shortRows, nowShort);
  ok(shortDay.ready === false && /Lagi dikumpulin \(15\/20 jam\)/.test(shortDay.text), "cerita hari ini kurang: " + shortDay.text);

  // b) 24 jam lengkap: buka, naik, puncak, kini.
  const nowFull = UTC_DAY + 23 * 3600 + 600;
  const byWib = [150, 130, 120, 110, 100, 180, 181, 140, 150, 160, 170, 180, 190, 200, 210, 220, 230, 240, 250, 260, 250, 400, 200, 170];
  const dayRows = [];
  for (let hUTC = 0; hUTC < 24; hUTC += 1) {
    const w = (hUTC + 7) % 24;
    dayRows.push(wxRow("1.1.1.1:7777", UTC_DAY + hUTC * 3600, byWib[w], "1", "12:00", "Day"));
  }
  const day = newswire.buildDayStory(dayRows, nowFull);
  ok(day.ready === true && day.hours === 24, "cerita hari ini siap 24 jam");
  ok(day.sentences.length === 4, "4 kalimat DAY_RULES (dapat " + day.sentences.length + ")");
  ok(/100/.test(day.parts.buka) && /04\.00/.test(day.parts.buka), "buka = titik sunyi 04.00: " + day.parts.buka);
  ok(/150/.test(day.parts.naik) && /21\.00/.test(day.parts.naik), "naik = kenaikan terbesar 1 jam (20.00->21.00 +150): " + day.parts.naik);
  ok(/400/.test(day.parts.puncak) && /21\.00/.test(day.parts.puncak), "puncak 400 pada 21.00: " + day.parts.puncak);
  ok(/181/.test(day.parts.kini) && /adem|datar|naik|surut/i.test(day.parts.kini), "kini 181: " + day.parts.kini);
  ok(day.totals.arah === "datar", "kini vs 1 jam lalu beda < 3% = datar: " + day.totals.arah);
  ok(day.brief.includes(day.parts.puncak) && day.brief.includes(day.parts.kini), "ringkas Koran = puncak + kini");
  ok(!/NaN|undefined|\{[a-zA-Z]+\}/.test(day.text + " " + day.brief), "cerita hari ini bersih");

  // c) ringkasan langit & Koran.
  const profile = {
    success: true,
    latest: { serverCount: 75, totalPlayers: 5003, weather: { 1: { servers: 68, players: 5000 }, 8: { servers: 7, players: 3 } } },
    servers: [
      { id: "1.1.1.1:7777", hostname: "Vice Side Roleplay", code: "VSRP", now: { weather: "8", onlinePlayers: 2 } },
      { id: "1.1.1.2:7777", hostname: "Server Cerah", code: "CRH", now: { weather: "1", onlinePlayers: 50 } },
    ],
  };
  const station = newswire.stationSummary(profile);
  ok(station.sentences.length >= 1 && station.sentences.length <= 3, "STATION_RULES maks 3 kalimat");
  ok(station.totalServers === 75 && station.totalPlayers === 5003, "total server/pemain snapshot");
  ok(station.present.includes("badai"), "kategori badai terdeteksi");
  ok(station.dryPct > 99 && station.dryPct < 100, "dryPct 99,94%: " + station.dryPct);
  ok(/badai/i.test(station.sentences.join(" ")), "kalimat langit menyebut badai: " + station.sentences.join(" "));

  const evs = [
    { id: "a", type: "storm_start", category: "cuaca", score: 9, t: nowFull, text: "Badai A" },
    { id: "b", type: "storm_start", category: "cuaca", score: 8, t: nowFull - 60, text: "Badai B" },
    { id: "c", type: "surge", category: "ramai", score: 7, t: nowFull - 120, text: "Naik C" },
    { id: "d", type: "surge", category: "ramai", score: 6, t: nowFull - 180, text: "Naik D" },
    { id: "e", type: "record_server", category: "rekor", score: 5, t: nowFull - 240, text: "Rekor E" },
    { id: "f", type: "fog_start", category: "cuaca", score: 4, t: nowFull - 300, text: "Kabut F" },
  ];
  const koran = newswire.buildKoran(evs, profile, nowFull, dayRows);
  ok(koran.items.length <= 3, "Koran maks 3 berita lain");
  const allTypes = [koran.headline.type, ...koran.items.map((i) => i.type)];
  ok(new Set(allTypes).size === allTypes.length, "Koran maks 1 berita per jenis: " + allTypes.join(","));
  ok(koran.forecast === station.sentences.join(" "), "Koran pakai kalimat STATION_RULES");
  ok(/pemain di luar badai petir/.test(koran.forecastPct), "angka persen kecil tetap ada: " + koran.forecastPct);
  ok(!/tidak kehujanan/.test(koran.forecast + " " + koran.waText), "Koran tidak lagi menulis tidak kehujanan");
  ok(koran.dayStory && koran.dayStory.ready === true && koran.waText.includes("Cerita hari ini: "), "Koran memuat cerita hari ini");
  ok(!/undefined|NaN/.test(koran.waText), "teks WA Koran bersih");
}

console.log(`OK test_newswire: ${checks} cek lulus`);
