/* Test Node: model indikator CERITA ISSG (web/cerita-model.js). */
"use strict";

const assert = require("node:assert");
require("../web/story.js");
const cm = require("../web/cerita-model.js");

let checks = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  checks += 1;
}
function eq(actual, expected, message) {
  assert.deepStrictEqual(actual, expected, message);
  checks += 1;
}

function allCards(model) {
  return Object.keys(model.categories).flatMap((key) => model.categories[key]);
}

function assertCleanText(model) {
  allCards(model).forEach((card) => {
    const text = [card.title, card.big, card.story, card.help, card.note, JSON.stringify(card.list || [])].join(" ");
    ok(!/NaN|undefined|\{[a-zA-Z0-9_]+\}/.test(text), `teks kartu bersih (${card.id}): ${text.slice(0, 160)}`);
    ok(card.help && card.help.length > 10, `kartu ${card.id} punya penjelasan`);
    ok(card.story && card.story.length > 5, `kartu ${card.id} punya cerita`);
    ok(card.big && String(card.big).length > 0, `kartu ${card.id} punya angka`);
    ok(card.list.length <= 5, `kartu ${card.id} top 5`);
    if (card.kurang) {
      ok(/lagi dikumpulin/i.test(card.big), `kurang data = progres (${card.id}): ${card.big}`);
      ok(card.progress && card.progress.total > 0, `progress valid (${card.id})`);
    }
  });
}

const NOW = Date.UTC(2026, 11, 28, 12, 0, 0) / 1000;

// ---------- 1. Helper cuaca ----------
eq(cm.weatherName(8), "Badai Petir San Fierro", "8 = Badai Petir San Fierro");
eq(cm.weatherName(16), "Badai Petir Pedesaan", "16 = Badai Petir Pedesaan");
eq(cm.weatherName(23), "Jingga Pucat", "23 = Jingga Pucat");
eq(cm.weatherName(24), "Jingga Pucat", "24 = Jingga Pucat");
eq(cm.weatherGroup(8), "badai", "8 badai");
eq(cm.weatherGroup(16), "badai", "16 badai");
eq(cm.weatherGroup(2), "berasap", "2 berasap");
eq(cm.weatherGroup(3), "berasap", "3 berasap");
eq(cm.weatherGroup(9), "kabut", "9 kabut");
eq(cm.weatherGroup(19), "pasir", "19 pasir");
eq(cm.weatherGroup(11), "panas", "11 panas");
eq(cm.weatherGroup(17), "panas", "17 panas");
eq(cm.weatherGroup(18), "panas", "18 panas");
eq(cm.weatherGroup(4), "mendung", "4 mendung");
eq(cm.weatherGroup(12), "mendung", "12 mendung");
eq(cm.weatherGroup(1), "cerah", "1 cerah");
eq(cm.weatherGroup(99), "luar", "99 luar");
ok(cm.WEATHER_HELP.includes("Ini setelan langit global server. Gamemode bisa memberi langit lain per pemain."), "kalimat wajib ? cuaca");
eq(cm.hourLabel(19), "19.00", "label jam");
eq(cm.signPct(12.34), "+12,3%", "signPct plus");
eq(cm.signPct(-5), "−5%", "signPct minus");

// ---------- 2. Profil kosong: semua indikator progres, tanpa angka karangan ----------
{
  const model = cm.computeCategories({ servers: [], latest: {}, issg: {}, meta: { days: 0 } }, [], NOW);
  eq(Object.keys(model.categories).length, 7, "7 kategori");
  eq(model.categories.cuaca.length, 9, "9 indikator cuaca");
  eq(model.categories.jam.length, 2, "2 indikator jam");
  eq(model.categories.akta.length, 5, "5 indikator akta");
  eq(model.categories.mesin.length, 3, "3 indikator mesin");
  eq(model.categories.warga.length, 2, "2 indikator warga");
  eq(model.categories.kebiasaan.length, 5, "5 indikator kebiasaan");
  eq(model.categories.radar.length, 3, "3 indikator radar");
  Object.keys(model.categories)
    .filter((key) => key !== "radar")
    .forEach((key) => {
      model.categories[key].forEach((card) => ok(card.kurang === true, `profil kosong -> kurang (${card.id})`));
    });
  model.categories.radar.forEach((card) => ok(card.kurang === true || /^0 /.test(card.big), `radar kosong jujur (${card.id}): ${card.big}`));
  assertCleanText(model);
  ok(allCards(model).every((c) => !c.list.length), "profil kosong tidak menampilkan top 5 karangan");
}

// ---------- 3. Profil berisi (mirip patokan 75 server) ----------
const servers = [];
for (let i = 0; i < 75; i += 1) {
  const isRain = i < 7;
  const isNight = i < 60;
  const createdAt = i < 35 ? NOW - (3 + i * 0.75) * 86400 : i < 71 ? NOW - 200 * 86400 : NOW - 500 * 86400;
  servers.push({
    id: `10.0.0.${i}:7777`,
    hostname: i === 0 ? "Vice Side Roleplay | Go To School" : i === 9 ? "Santa Winter Event #KotaDamai" : i === 10 ? "Christmas #KotaDamai" : i === 11 ? "Slogan #KotaDamai" : `Server ${i} Roleplay`,
    gamemode: "RP",
    mapname: i < 4 ? "Custom Island" : "San Andreas",
    code: i === 0 ? "VSRP" : `S${i}`,
    createdAtTs: createdAt,
    createdAt: "x",
    version: i < 45 ? "omp 1.5.8" : "0.3.7-R2",
    language: i % 3 === 0 ? "Indonesia" : i % 3 === 1 ? "Bahasa Indonesia / English" : "English",
    tags: [],
    weburl: "",
    recordPeak: 1000 - i,
    recordTs: NOW - 3600,
    rank: i + 1,
    now: {
      onlinePlayers: isRain ? (i === 0 ? 2 : i === 1 ? 1 : 0) : i >= 19 && i <= 29 ? 0 : 100 - i,
      maxplayers: 1000,
      weather: isRain ? "8" : i === 20 ? "9" : i === 21 ? "19" : "1",
      worldtime: isNight ? "21:00" : "12:00",
      online: 1,
    },
    summary: {
      days: i < 35 ? 2 : 9,
      avg: 100,
      peak: 900,
      rainPct: i < 7 ? 40 : 0,
      rainMinutes: i < 7 ? 400 : 0,
      recordedMinutes: 1000,
      wx: i < 7 ? { 8: 400, 1: 600 } : i === 20 ? { 9: 100, 1: 900 } : i === 21 ? { 19: 100, 1: 900 } : i === 22 ? { 24: 100, 1: 900 } : { 1: 1000 },
      wxChanges: i < 7 ? 5 : 0,
      hourAvg: Array.from({ length: 24 }, (_, h) => (i === 0 ? 100 + h : 20)),
      peakHour: i === 0 ? 20 : i % 2 ? 9 : 21,
      wakeHour: i === 0 ? 6 : i % 2 ? 8 : 19,
      clock: i < 60 ? { kind: "sync", topValue: "21:00", topSharePct: 85, syncPct: 85, samples: 300 } : { kind: "day", topValue: "12:00", topSharePct: 99, syncPct: 0, samples: 300 },
      crowd: i < 10 ? { medianPing: i === 0 ? 220 : 40, newShare: 60, medianScore: 1, samples: 5 } : { medianPing: null, newShare: null, medianScore: null, samples: 0 },
      topWeather: i < 7 ? { id: "8", pct: 40 } : { id: "1", pct: 100 },
      timeline: [
        { date: "2026-12-20", avg: i === 5 ? 0 : 90, peak: 100 },
        { date: "2026-12-28", avg: i === 5 ? 120 : 95, peak: 110 },
      ],
    },
    names: i === 9 ? [{ name: "Server 9 Roleplay", ts: NOW - 20 * 86400 }, { name: "Santa Winter Event #KotaDamai", ts: NOW - 2 * 86400 }] : [],
  });
}

const latest = {
  timestamp: NOW - 60,
  totalPlayers: servers.reduce((sum, s) => sum + s.now.onlinePlayers, 0),
  activeServers: 75,
  serverCount: 75,
  weather: { 1: { servers: 68, players: 5000 }, 8: { servers: 7, players: 3 }, 9: { servers: 0, players: 0 } },
  rainPlayers: 3,
  rainServers: 7,
  rainPlayerShare: 0.1,
  nightPlayers: 6300,
  nightKnownPlayers: 7500,
  nightPlayerShare: 84,
};
// Hitung ulang total pemain berdasarkan weather supaya konsisten.
const totalWeatherPlayers = 5000 + 3;
latest.totalPlayers = totalWeatherPlayers;
const profile = {
  success: true,
  now: NOW,
  meta: { days: 9, firstDate: "2026-12-20", lastDate: "2026-12-28" },
  latest,
  issg: {
    days: 9,
    wx: { 1: 50000, 8: 3000, 9: 50, 19: 20, 24: 10 },
    recordedMinutes: 53080,
    rainMinutes: 3000,
    rainPct: 5.65,
  },
  servers,
};

// Rows 14 hari per jam untuk 6 server (cukup untuk rivalry/opposite/drama).
const rows = [];
for (let day = 0; day < 14; day += 1) {
  for (let h = 0; h < 24; h += 1) {
    const t = NOW - (13 - day) * 86400 - (23 - h) * 3600;
    for (let s = 0; s < 6; s += 1) {
      const swing = s % 2 === 0 ? Math.sin((day * 24 + h) / 3) : -Math.sin((day * 24 + h) / 3);
      const value = Math.max(0, Math.round(50 + s * 10 + swing * (h % 7 === 0 ? 40 : 10)));
      rows.push({
        timestamp: t,
        ip: `10.0.0.${s}`,
        port: 7777,
        hostname: `Server ${s} Roleplay`,
        gamemode: "RP",
        mapname: "San Andreas",
        onlinePlayers: value,
        maxplayers: 1000,
        worldtime: "21:00",
        weather: s === 0 && day === 13 && h === 5 ? "8" : "1",
        availability: 1,
      });
    }
  }
}

const model = cm.computeCategories(profile, rows, NOW);
assertCleanText(model);
ok(allCards(model).some((card) => !card.kurang), "ada indikator yang sudah berisi");

function card(cat, id) {
  const found = model.categories[cat].find((c) => c.id === id);
  assert.ok(found, `kartu ${cat}/${id} ada`);
  checks += 1;
  return found;
}

// A. Cuaca
{
  const siaran = card("cuaca", "siaranLangit");
  ok(!siaran.kurang, "siaran langit berisi");
  ok(/server badai petir/.test(siaran.big), `siaran langit: ${siaran.big}`);
  ok(siaran.help.includes("Ini setelan langit global server. Gamemode bisa memberi langit lain per pemain."), "? siaran langit memuat kalimat wajib");
  ok(Array.isArray(siaran.alerts) && siaran.alerts.length >= 3, "siaran langit daftar semua server langit khusus");
  ok(siaran.alerts.some((a) => a.players === 0), "siaran langit termasuk server 0 pemain");
  ok(siaran.alerts.every((a) => a.grad && a.skyName), "tiap server punya kotak rupa langit");
  const prakiraan = card("cuaca", "prakiraan");
  ok(!prakiraan.kurang, "prakiraan berisi");
  ok(/pemain di luar badai petir/.test(prakiraan.big), `prakiraan: ${prakiraan.big}`);
  ok(prakiraan.help.includes("Ini setelan langit global server. Gamemode bisa memberi langit lain per pemain."), "? prakiraan memuat kalimat wajib");
  ok(/99,9%/.test(prakiraan.big), `3 dari 5003 = 0,06% badai -> 99,9% di luar badai petir: ${prakiraan.big}`);
  ok(prakiraan.list.length > 0 && prakiraan.list.length <= 5, "prakiraan top 5");
  ok(prakiraan.list.some((item) => item.name === "Badai petir"), "prakiraan pakai nama kategori sky.js");
  const indeks = card("cuaca", "indeksHujan");
  ok(/40(,0)?%/.test(indeks.big), `indeks badai petir tertinggi 40%: ${indeks.big}`);
  ok(/BADAI PETIR/.test(indeks.title), "indeks memakai istilah badai petir");
  const kemarau = card("cuaca", "kemarau");
  ok(!kemarau.kurang && /40 server/.test(kemarau.big), `kemarau abadi 40 server: ${kemarau.big}`);
  ok(/badai petir/.test(kemarau.story + kemarau.help), "kemarau memakai istilah badai petir");
  const favorit = card("cuaca", "cuacaFavorit");
  ok(/Cerah/.test(favorit.big), `cuaca favorit Cerah: ${favorit.big}`);
  ok(/Cerah Los Santos/.test(favorit.big), `cuaca favorit pakai nama sky.js: ${favorit.big}`);
  const beku = card("cuaca", "langitBeku");
  ok(!beku.kurang && /langit beku/.test(beku.big), `langit beku: ${beku.big}`);
  const langka = card("cuaca", "langitLangka");
  ok(!langka.kurang && /300 menit/.test(langka.big), `langit langka 100+100+100 = 300 menit: ${langka.big}`);
  const efek = card("cuaca", "efekHujan");
  ok(efek.kurang === false || efek.kurang === true, "efek badai petir valid");
  ok(/BADAI PETIR/.test(efek.title), "efek memakai istilah badai petir");
  if (efek.kurang) ok(/lagi dikumpulin \(9\/14 hari\)/i.test(efek.big), `efek badai petir kurang punya progres: ${efek.big}`);
  else ok(/belum pasti/i.test(efek.story), "efek badai petir pakai label belum pasti");
  ok(efek.help.includes("korelasi"), "efek badai petir menjelaskan korelasi");
  const pabrik = card("cuaca", "setelanPabrik");
  ok(!pabrik.kurang && /0 dari 75 server/.test(pabrik.big), `setelan pabrik: ${pabrik.big}`);
  ok(pabrik.story.includes("Kita tidak tahu apakah setelan bawaan itu belum diubah atau memang sengaja."), "setelan pabrik jujur soal sebab");
  ok(pabrik.help.includes("Ini setelan langit global server. Gamemode bisa memberi langit lain per pemain."), "? setelan pabrik memuat kalimat wajib");
}

// A. Efek hujan minimal 14 hari & 10 jam hujan: buat data sintetis panjang.
{
  const longRows = [];
  for (let day = 0; day < 15; day += 1) {
    for (let h = 0; h < 24; h += 1) {
      const t = NOW - (14 - day) * 86400 - (23 - h) * 3600;
      const rainy = day % 2 === 0 && h >= 15 && h <= 17;
      longRows.push({
        timestamp: t, ip: "10.9.9.9", port: 7777, hostname: "Uji Hujan", gamemode: "RP",
        onlinePlayers: rainy ? 120 : 100, maxplayers: 200, worldtime: "12:00",
        weather: rainy ? "8" : "1", availability: 1,
      });
    }
  }
  const m2 = cm.computeCategories({ ...profile, meta: { days: 15 } }, longRows, NOW);
  const efek = m2.categories.cuaca.find((c) => c.id === "efekHujan");
  ok(!efek.kurang, `efek badai petir siap: ${efek.big}`);
  ok(/\+20(,0)?%/.test(efek.big), `badai petir 120 vs 100 = +20%: ${efek.big}`);
  ok(/belum pasti/i.test(efek.story), "cerita efek badai petir: belum pasti");
  assertCleanText(m2);
}

// A. Setelan pabrik: server weather 10 + jam 12 dihitung langsung dari data.
{
  const pabrikServers = [
    {
      id: "10.8.0.1:7777",
      hostname: "Pabrik Sepi",
      code: "PSPI",
      createdAtTs: NOW - 86400,
      recordPeak: 10,
      rank: 1,
      now: { onlinePlayers: 0, maxplayers: 100, weather: "10", worldtime: "12:00", online: 1 },
      summary: { days: 3, avg: 0.4, peak: 3, rainPct: 0, recordedMinutes: 1000, wxChanges: 0, hourAvg: [], peakHour: 12, wakeHour: 12, clock: { kind: "sync", samples: 10 }, crowd: {} },
    },
    {
      id: "10.8.0.2:7777",
      hostname: "Pabrik Ramai",
      code: "PRAM",
      createdAtTs: NOW - 86400,
      recordPeak: 20,
      rank: 2,
      now: { onlinePlayers: 14, maxplayers: 100, weather: "10", worldtime: "12:00", online: 1 },
      summary: { days: 3, avg: 8.5, peak: 20, rainPct: 0, recordedMinutes: 1000, wxChanges: 0, hourAvg: [], peakHour: 12, wakeHour: 12, clock: { kind: "sync", samples: 10 }, crowd: {} },
    },
    {
      id: "10.8.0.3:7777",
      hostname: "Bukan Pabrik",
      code: "BPAB",
      createdAtTs: NOW - 86400,
      recordPeak: 20,
      rank: 3,
      now: { onlinePlayers: 5, maxplayers: 100, weather: "10", worldtime: "08:00", online: 1 },
      summary: { days: 3, avg: 5, peak: 20, rainPct: 0, recordedMinutes: 1000, wxChanges: 0, hourAvg: [], peakHour: 12, wakeHour: 12, clock: { kind: "sync", samples: 10 }, crowd: {} },
    },
  ];
  const pabrikProfile = {
    success: true,
    now: NOW,
    meta: { days: 3 },
    latest: { timestamp: NOW - 60, serverCount: 3, totalPlayers: 19, activeServers: 3, weather: { 10: { servers: 3, players: 19 } } },
    issg: { days: 3, wx: { 10: 1000 }, recordedMinutes: 1000, rainMinutes: 0, rainPct: 0 },
    servers: pabrikServers,
  };
  const m4 = cm.computeCategories(pabrikProfile, [], NOW);
  const pabrik = m4.categories.cuaca.find((c) => c.id === "setelanPabrik");
  ok(/2 dari 3 server/.test(pabrik.big), `pabrik hitung 2 dari 3: ${pabrik.big}`);
  ok(/1 di antaranya rata-rata di bawah 1 pemain/.test(pabrik.note), `pabrik rata-rata <1: ${pabrik.note}`);
  ok(pabrik.story.includes("Kita tidak tahu"), "pabrik tidak mengarang sebab");
  ok(pabrik.list.length === 2, "pabrik daftar server cocok");
  assertCleanText(m4);
}

// B. Jam kota
{
  const malam = card("jam", "malamSekarang");
  ok(/84(,0)?%/.test(malam.big), `porsi malam 84%: ${malam.big}`);
  ok(/malam hari/.test(malam.big), "format angka utama malam");
  const jam = card("jam", "jamKota");
  ok(!jam.kurang, "karakter jam kota siap");
  ok(/sinkron/i.test(jam.story), `cerita jam kota: ${jam.story}`);
}

// C. Akta server
{
  const umur = card("akta", "umur");
  ok(/Median/.test(umur.big), `umur: ${umur.big}`);
  const generasi = card("akta", "generasi");
  ok(/generasi 2026/.test(generasi.big), `generasi: ${generasi.big}`);
  const veteran = card("akta", "veteran");
  ok(/4 server veteran/.test(veteran.big), `veteran 4 server: ${veteran.big}`);
  const ultah = card("akta", "ulangTahun");
  ok(/hari lagi|Hari ini/.test(ultah.big), `ulang tahun: ${ultah.big}`);
  ok(/genap \d+ tahun terdaftar/.test(ultah.story + ultah.note), `cerita ulang tahun: ${ultah.story}`);
  const baru = card("akta", "bertahanBaru");
  ok(/35/.test(baru.note), `35 server baru: ${baru.note}`);
  ok(/bertahan/.test(baru.story), "cerita server baru");
}

// D. Mesin & Identitas
{
  const omp = card("mesin", "openmp");
  ok(/60%/.test(omp.big), `openmp 45/75 = 60%: ${omp.big}`);
  const peta = card("mesin", "petaCustom");
  ok(/4 server/.test(peta.big), `peta custom 4: ${peta.big}`);
  const bahasa = card("mesin", "bahasa");
  ok(/Indonesia saja/.test(bahasa.big), `bahasa: ${bahasa.big}`);
}

// E. Warga
{
  const ping = card("warga", "ping");
  ok(!ping.kurang && /ms/.test(ping.big), `median ping: ${ping.big}`);
  ok(ping.list.some((item) => /Jauh di server/.test(item.value)), "label Jauh di server untuk >150 ms");
  const wajah = card("warga", "wajahBaru");
  ok(!wajah.kurang && /% skor awal/.test(wajah.big), `wajah baru: ${wajah.big}`);
  ok(wajah.help.includes("gamemode"), "? wajah baru menyebut gamemode");
}

// F. Kebiasaan
{
  const bangun = card("kebiasaan", "jamBangun");
  ok(/WIB/.test(bangun.big), `jam bangun: ${bangun.big}`);
  const burung = card("kebiasaan", "burung");
  ok(/Burung Pagi|Burung Siang|Kalong/.test(burung.big), `burung: ${burung.big}`);
  const rival = card("kebiasaan", "rivalitas");
  ok(rival.help.includes("Adu"), "? rivalitas menyebut Adu");
  ok(rival.list.every((item) => item.duel), "rivalitas punya tombol Adu");
  const lawan = card("kebiasaan", "berlawanan");
  ok(!/pemain pindah/i.test(lawan.big) || /bukan bukti pemain pindah/i.test(lawan.story), "gerak berlawanan tidak mengklaim pindah");
  ok(/korelasi/i.test(lawan.help), "? gerak berlawanan: korelasi");
  const drama = card("kebiasaan", "drama");
  ok(!drama.kurang && /per hari/.test(drama.big), `drama index: ${drama.big}`);
  // kurang data: 3 hari -> progres
  const m3 = cm.computeCategories(profile, rows.filter((r) => r.timestamp >= NOW - 3 * 86400), NOW);
  ok(m3.categories.kebiasaan.find((c) => c.id === "rivalitas").kurang, "rivalitas < 7 hari -> progres");
  ok(/lagi dikumpulin \([34]\/7 hari\)/i.test(m3.categories.kebiasaan.find((c) => c.id === "rivalitas").big), "progres x/7 hari");
}

// G. Radar Event & Promo
{
  const radar = card("radar", "radarEvent");
  ok(/2 server/.test(radar.big), `event/frasa hostname cocok 2 (Santa Winter Event, New Year): ${radar.big}`);
  const dampak = card("radar", "dampakEvent");
  ok(dampak.help.includes("bukan bukti sebab-akibat"), "? dampak event: bukan bukti sebab");
  const slogan = card("radar", "slogan");
  ok(!slogan.kurang && /#KotaDamai/.test(slogan.big), `tren slogan #KotaDamai 3 server: ${slogan.big}`);
}

// Bagikan: tiap kartu punya shareText
allCards(model).forEach((c) => ok(c.shareText && c.shareText.includes(c.big), `shareText ${c.id}`));

// parseCsvFallback
{
  const csv = "timestamp,ip,port,hostname,gamemode,mapname,onlinePlayers,maxplayers,worldtime,weather,online\n100,1.2.3.4,7777,Vice,RP,San Andreas,10,100,21:00,8,1\n";
  const parsed = cm.parseCsvFallback(csv);
  eq(parsed.length, 1, "parseCsvFallback 1 baris");
  eq(parsed[0].weather, "8", "weather terbaca");
  eq(parsed[0].onlinePlayers, 10, "onlinePlayers terbaca");
}

console.log(`OK test_cerita: ${checks} cek lulus`);
