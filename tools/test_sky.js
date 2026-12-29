/* Node test: kamus langit web/sky.js + data bolong 6 jam bukan berita cuaca/jam. */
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
vm.createContext(sandbox);

function load(file) {
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), sandbox, { filename: file });
}
load("sky.js");
load("story.js");
load("newswire.js");

const Sky = sandbox.SampSky;
const newswire = sandbox.SampNewswire;

let checks = 0;
function ok(condition, message) {
  if (!condition) throw new Error("FAIL: " + message);
  checks += 1;
}
function eq(actual, expected, message) {
  if (actual !== expected) throw new Error(`FAIL: ${message} (dapat ${JSON.stringify(actual)}, harus ${JSON.stringify(expected)})`);
  checks += 1;
}

const KATEGORI = ["cerah", "berasap", "mendung", "badai", "kabut", "panas", "pasir", "interior", "luar", "kiamat"];

// 1. ID 0..255 selalu menghasilkan info lengkap, tanpa undefined/NaN.
for (let id = 0; id <= 255; id += 1) {
  const info = Sky.info(id);
  ok(info && typeof info === "object", `info(${id}) ada`);
  ok(typeof info.nama === "string" && info.nama.trim().length > 0, `nama(${id}) terisi`);
  ok(KATEGORI.includes(info.kategori), `kategori(${id}) valid: ${info.kategori}`);
  ok(typeof info.angin === "number" && Number.isFinite(info.angin), `angin(${id}) angka`);
  ok(typeof info.grad === "string" && info.grad.includes("gradient"), `grad(${id}) css`);
  ok(info.id === id, `id(${id}) numerik`);
  ok(!/undefined|NaN/.test(JSON.stringify(info)), `info(${id}) bersih`);
  eq(Sky.name(id), info.nama, `name(${id}) sinkron`);
  eq(Sky.category(id), info.kategori, `category(${id}) sinkron`);
  eq(Sky.info(String(id)).nama, info.nama, `info("${id}") sinkron dengan angka`);
  const wind = Sky.windLabel(info.angin);
  ok(typeof wind === "string" && wind.length > 0 && !/undefined|NaN/.test(wind), `windLabel(${id}) aman`);
}

// 2. Tabel ID resmi & ID di atas 22.
eq(Sky.name(8), "Badai Petir San Fierro", "ID 8");
eq(Sky.category(8), "badai", "ID 8 kategori badai");
eq(Sky.name(16), "Badai Petir Pedesaan", "ID 16");
eq(Sky.category(16), "badai", "ID 16 kategori badai");
eq(Sky.category(9), "kabut", "ID 9 kabut");
eq(Sky.category(19), "pasir", "ID 19 pasir");
eq(Sky.name(19), "Badai Pasir", "ID 19 nama");
eq(Sky.category(2), "berasap", "ID 2 berasap");
eq(Sky.category(3), "berasap", "ID 3 berasap");
eq(Sky.category(0), "cerah", "ID 0 cerah");
eq(Sky.category(22), "interior", "ID 22 interior");
eq(Sky.name(23), "Jingga Pucat", "ID 23 Jingga Pucat");
eq(Sky.name(24), "Jingga Pucat", "ID 24 Jingga Pucat");
eq(Sky.name(26), "Jingga Pucat", "ID 26 Jingga Pucat");
eq(Sky.category(23), "luar", "ID 23 luar");
eq(Sky.name(27), "Biru Dingin", "ID 27 Biru Dingin");
eq(Sky.name(29), "Biru Dingin", "ID 29 Biru Dingin");
eq(Sky.name(30), "Mendung Toska Gelap", "ID 30");
eq(Sky.name(32), "Mendung Toska Gelap", "ID 32");
eq(Sky.name(33), "Mendung Cokelat", "ID 33");
eq(Sky.name(34), "Biru Ungu", "ID 34");
eq(Sky.name(35), "Cokelat Kusam", "ID 35");
eq(Sky.name(36), "Kabut Jingga", "ID 36");
eq(Sky.name(38), "Kabut Jingga", "ID 38");
eq(Sky.name(39), "Malam Seterang Siang", "ID 39");
eq(Sky.name(40), "Awan Ungu", "ID 40");
eq(Sky.name(42), "Awan Ungu", "ID 42");
eq(Sky.name(43), "Awan Beracun", "ID 43");
eq(Sky.category(43), "kiamat", "ID 43 kiamat");
eq(Sky.name(44), "Langit Hitam Putih", "ID 44");
eq(Sky.name(45), "Glitch Senja", "ID 45");
eq(Sky.name(60), "Glitch Senja", "ID 60");
eq(Sky.category(45), "luar", "ID 45 luar");
eq(Sky.name(100), "Benda Menghilang", "ID 100");
eq(Sky.category(100), "kiamat", "ID 100 kiamat");
eq(Sky.name(118), "Badai Merah Muda", "ID 118");
eq(Sky.category(118), "kiamat", "ID 118 kiamat");
eq(Sky.name(126), "Merah Glitch", "ID 126");
eq(Sky.name(150), "Merah Glitch", "ID 150");
eq(Sky.category(150), "kiamat", "ID 150 kiamat");
eq(Sky.name(151), "Awan Neon", "ID 151");
eq(Sky.name(175), "Awan Neon", "ID 175");
eq(Sky.category(175), "luar", "ID 175 luar");
eq(Sky.info(61).nama, "Langit Tak Dikenal", "ID 61 tak dikenal");
eq(Sky.info(61).kategori, "luar", "ID 61 kategori luar");
eq(Sky.info(176).nama, "Langit Tak Dikenal", "ID 176 tak dikenal");
eq(Sky.info(-3).nama, "Langit Tak Dikenal", "ID negatif tak dikenal");
eq(Sky.info(-3).kategori, "luar", "ID negatif luar");
eq(Sky.info(-3).id, -3, "ID negatif tetap angkanya");

// 3. Kosong & bukan angka tidak pernah undefined / error.
for (const empty of ["", "   ", null, undefined]) {
  eq(Sky.info(empty), null, `info(${JSON.stringify(empty)}) null`);
  eq(Sky.name(empty), null, `name(${JSON.stringify(empty)}) null`);
  eq(Sky.category(empty), null, `category(${JSON.stringify(empty)}) null`);
}
for (const weird of ["abc", "8abc", "8.5", "NaN", "Infinity", NaN, Infinity, {}, [], true]) {
  const info = Sky.info(weird);
  ok(info && typeof info === "object", `info(${JSON.stringify(weird)}) objek`);
  ok(info.nama === "Langit Tak Dikenal", `info(${JSON.stringify(weird)}) nama: ${info.nama}`);
  ok(info.kategori === "luar", `info(${JSON.stringify(weird)}) kategori: ${info.kategori}`);
  ok(info.id === null, `info(${JSON.stringify(weird)}) id null: ${info.id}`);
  ok(typeof Sky.name(weird) === "string" && /Langit Tak Dikenal/.test(Sky.name(weird)), `name(${JSON.stringify(weird)}) aman`);
  ok(!/undefined|NaN/.test(JSON.stringify(info)), `info(${JSON.stringify(weird)}) bersih`);
}

// 4. windLabel aman untuk nilai apa pun.
eq(Sky.windLabel(0), "tenang", "angin 0");
eq(Sky.windLabel(-2), "tenang", "angin negatif");
eq(Sky.windLabel(0.4), "sepoi", "angin 0.4");
eq(Sky.windLabel(0.7), "kencang", "angin 0.7");
eq(Sky.windLabel(1.0), "sangat kencang", "angin 1.0");
eq(Sky.windLabel(1.5), "mengamuk", "angin 1.5");
eq(Sky.windLabel(99), "mengamuk", "angin 99");
eq(Sky.windLabel("abc"), "tidak diketahui", "angin bukan angka");
eq(Sky.windLabel(null), "tenang", "angin null = 0");
eq(Sky.windLabel(undefined), "tidak diketahui", "angin undefined");
eq(Sky.windLabel(NaN), "tidak diketahui", "angin NaN");

// 5. parseHour & slot.
eq(Sky.parseHour("1:00"), "01.00", "1:00 -> 01.00");
eq(Sky.parseHour("01:00"), "01.00", "01:00 -> 01.00");
eq(Sky.parseHour("23:59"), "23.59", "23:59");
eq(Sky.parseHour("7.30"), "07.30", "7.30");
eq(Sky.parseHour("12"), "12.00", "12 -> 12.00");
eq(Sky.parseHour(5), "05.00", "angka 5 -> 05.00");
eq(Sky.parseHour(""), null, "parseHour kosong -> null");
eq(Sky.parseHour("abc"), null, "parseHour abc -> null");
eq(Sky.parseHour("25:00"), null, "parseHour 25:00 -> null");
eq(Sky.parseHour("12:99"), null, "parseHour menit 99 -> null");
eq(Sky.parseHour(null), null, "parseHour null -> null");
for (let h = 0; h <= 23; h += 1) {
  const slot = Sky.slot(h);
  const expected =
    h <= 4 ? "dinihari" : h === 5 ? "subuh" : h === 6 ? "terbit" : h <= 10 ? "pagi" : h <= 14 ? "siang" : h <= 18 ? "sore" : h === 19 ? "senja" : "malam";
  eq(slot, expected, `slot(${h})`);
}
eq(Sky.slot("21:00"), "malam", "slot string 21:00");
eq(Sky.slot("05:00"), "subuh", "slot string 05:00");
eq(Sky.slot("abc"), null, "slot abc -> null");

// 6. ukuran(n).
eq(Sky.ukuran(0), null, "ukuran 0 null");
eq(Sky.ukuran(-5), null, "ukuran negatif null");
eq(Sky.ukuran(NaN), null, "ukuran NaN null");
eq(Sky.ukuran(1), "bisa dihitung jari", "ukuran 1");
eq(Sky.ukuran(7), "bisa dihitung jari", "ukuran 7");
eq(Sky.ukuran(8), "seisi angkot", "ukuran 8");
eq(Sky.ukuran(17), "seisi angkot", "ukuran 17");
eq(Sky.ukuran(18), "satu kelas sekolah", "ukuran 18");
eq(Sky.ukuran(39), "satu kelas sekolah", "ukuran 39");
eq(Sky.ukuran(40), "satu bus penuh", "ukuran 40");
eq(Sky.ukuran(74), "satu bus penuh", "ukuran 74");
eq(Sky.ukuran(75), "2 bus penuh", "ukuran 75");
eq(Sky.ukuran(100), "2 bus penuh", "ukuran 100");
eq(Sky.ukuran(149), "3 bus penuh", "ukuran 149");
eq(Sky.ukuran(150), "satu studio bioskop", "ukuran 150");
eq(Sky.ukuran(249), "satu studio bioskop", "ukuran 249");
eq(Sky.ukuran(250), "lebih dari satu studio bioskop", "ukuran 250");
eq(Sky.ukuran(299), "lebih dari satu studio bioskop", "ukuran 299");
eq(Sky.ukuran(400), "2 studio bioskop", "ukuran 400");
eq(Sky.ukuran(1000), "5 studio bioskop", "ukuran 1000");

// 7. Data bolong 6 jam tidak membuat berita jam lompat atau cuaca.
{
  const UTC_DAY = Date.UTC(2026, 11, 27) / 1000;
  const WIB = 7 * 3600;
  const base = UTC_DAY + 86400 - WIB + 9 * 3600 + 600; // 28 Des 2026 09.10 WIB
  const row = (offsetH, weather, worldtime) => ({
    timestamp: base + offsetH * 3600,
    ip: "9.9.9.9",
    port: 7777,
    hostname: "Data Bolong",
    gamemode: "RP",
    mapname: "San Andreas",
    onlinePlayers: 60,
    maxplayers: 200,
    worldtime,
    weather,
    availability: 1,
  });
  const rows = [
    row(0, "1", "12:00"),
    row(1, "1", "12:00"),
    row(2, "1", "12:00"),
    // bolong 6 jam
    row(8, "8", "20:00"),
    row(9, "8", "21:00"),
  ];
  const built = newswire.buildEventsFromData({ rows, profile: null, baseEvents: [], nowSeconds: base + 9 * 3600 + 60 });
  const clock = built.events.filter((e) => e.type === "clock_change");
  const weather = built.events.filter((e) => e.category === "cuaca");
  eq(clock.length, 0, "gap 6 jam tidak membuat clock_change");
  eq(weather.length, 0, "gap 6 jam tidak membuat berita cuaca");
  ok(built.events.every((e) => !/undefined|NaN/.test(String(e.text))), "teks berita bersih");

  // Kontrol: jarak 1 jam tetap menghasilkan berita cuaca (badai) dan jam lompat.
  const control = [
    row(0, "1", "12:00"),
    row(1, "8", "20:00"),
    row(2, "8", "21:00"),
  ];
  const ctrl = newswire.buildEventsFromData({ rows: control, profile: null, baseEvents: [], nowSeconds: base + 2 * 3600 + 60 });
  ok(ctrl.events.some((e) => e.type === "storm_start"), "kontrol 1 jam: storm_start muncul");
  ok(ctrl.events.some((e) => e.type === "clock_change"), "kontrol 1 jam: clock_change muncul");

  // Cuaca bukan angka tidak membuat crash / undefined.
  const odd = [row(0, "abc", "12:00"), row(1, "", "12:00"), row(2, "999", "12:00")];
  const oddBuilt = newswire.buildEventsFromData({ rows: odd, profile: null, baseEvents: [], nowSeconds: base + 2 * 3600 + 60 });
  ok(oddBuilt.events.every((e) => !/undefined|NaN|\{[a-zA-Z]+\}/.test(String(e.text) + " " + String(e.lede || "") + " " + String(e.note || ""))), "cuaca aneh tidak merusak teks");
}

console.log(`OK test_sky: ${checks} cek lulus`);
