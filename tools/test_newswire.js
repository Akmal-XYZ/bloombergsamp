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
load("story.js");
load("world.js");

const world = sandbox.SampWorld;
const { buildWorldEvents, wibParts, getWibDayKey } = world._internals;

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

console.log(`OK test_newswire: ${checks} cek lulus`);
