/* Node test: memastikan SEMUA aturan di web/story.js bisa dipicu. */
"use strict";

const path = require("path");
const story = require(path.join(__dirname, "..", "web", "story.js"));

const DATA = {
  s: "VSRP",
  a: "Veteran Roleplay",
  b: "Jaya Roleplay",
  p: "412",
  d: "77",
  from: "335",
  pct: "23,0",
  share: "12,4",
  share0: "11,1",
  sharePer100: "12",
  rank: "3",
  rankUp: "2",
  above: "JGRP",
  below: "PRSP",
  gapUp: "12",
  gapDown: "45",
  other: "JGRP",
  gapUpText: "12",
  peak: "520",
  peakTime: "20.15",
  min: "88",
  minTime: "04.10",
  rec: "540",
  cap: "500",
  free: "88",
  freeText: "88",
  occ_pct: "82,4",
  streak: "5",
  absStreak: "5",
  n: "48",
  score: "72",
  weak: "kestabilan",
  weakScore: "55",
  hours: "10,5",
  up: "31",
  down: "12",
  up2: "43",
  yPct: "14,2",
  sign: "+",
  dur: "1 jam 20 mnt",
  time: "20.15",
  mark: "500",
  top3: "48,5",
  total: "10",
  winsA: "6",
  winsB: "4",
  big: "Veteran Roleplay",
  small: "Jaya Roleplay",
  ratio: "4,2",
  bigPct: "12,0",
  smallPct: "40,0",
  diff: "6",
  less: "Veteran Roleplay",
  range: "24 Jam",
  value: "412",
  window: "20.00-21.00",
  winAvg: "120",
  gapUpN: "12",
  bigN: "412",
  smallN: "98",
  now: "25",
  hari: "9",
  last: "27 Des 14.05 WIB",
  avg: "3,2",
  jam: "170",
  slot: "500",
  cls: "KOSONG",
  daypart: "subuh",
};

function dataFor(templates) {
  const keys = new Set();
  (templates || []).forEach((tpl) => {
    String(tpl).replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => {
      keys.add(key);
      return "";
    });
  });
  const data = { ...DATA };
  keys.forEach((key) => {
    if (data[key] === undefined) {
      throw new Error(`placeholder {${key}} tidak ada di DATA test`);
    }
  });
  return data;
}

function valueFor(cond) {
  if (Array.isArray(cond)) {
    return cond[0];
  }
  if (cond && typeof cond === "object") {
    if (cond.min !== undefined) {
      return cond.min;
    }
    return cond.max;
  }
  return cond;
}

function factsFor(ruleIf) {
  const facts = {};
  Object.keys(ruleIf || {}).forEach((key) => {
    facts[key] = valueFor(ruleIf[key]);
  });
  return facts;
}

function assertClean(text, label, options) {
  const allowNoDigit = options && options.allowNoDigit;
  if (typeof text !== "string" || !text.trim()) {
    throw new Error(`${label}: teks kosong`);
  }
  if (/[{}]/.test(text)) {
    throw new Error(`${label}: masih ada placeholder: ${text}`);
  }
  if (/(^|[^A-Za-z])(NaN|undefined|Infinity)([^A-Za-z]|$)/.test(text)) {
    throw new Error(`${label}: ada NaN/undefined: ${text}`);
  }
  if (!allowNoDigit && !/\d/.test(text)) {
    throw new Error(`${label}: tanpa angka: ${text}`);
  }
  return true;
}

let checks = 0;

// 1. CARD_RULES: tiap aturan bisa menang (masuk kandidat skor tertinggi) dan teksnya terisi.
story.CARD_RULES.forEach((rule, index) => {
  const facts = factsFor(rule.if);
  const candidates = story.selectRules(
    story.CARD_RULES.filter((item) => item.card === rule.card),
    facts
  );
  const hit = candidates.some((item) => item.rule === rule);
  if (!hit) {
    throw new Error(`CARD_RULES[${index}] (${rule.card}) tidak bisa menang untuk fakta ${JSON.stringify(facts)}`);
  }
  const data = dataFor(rule.t);
  const text = rule.t.map((tpl) => story.fillTemplate(tpl, data)).find(Boolean);
  assertClean(text, `CARD_RULES[${index}] ${rule.card}`);
  const rendered = story.renderCard({
    cardKey: rule.card,
    facts,
    data,
    seed: `test|${index}`,
    valueText: "412",
    rangeLabel: "24 Jam",
    oldVariants: ["fallback 99"],
    oldData: data,
    usedTwists: new Set(),
  });
  assertClean(rendered, `renderCard CARD_RULES[${index}]`);
  checks += 1;
});

// 2. TWISTS: tiap twist bisa dipilih, id unik, dan tidak dipakai dua kali dalam satu render.
const twistIds = new Set();
story.TWISTS.forEach((twist, index) => {
  if (!twist.id) {
    throw new Error(`TWISTS[${index}] tanpa id`);
  }
  if (twistIds.has(twist.id)) {
    throw new Error(`TWISTS id ganda: ${twist.id}`);
  }
  twistIds.add(twist.id);
  const facts = factsFor(twist.if);
  const data = dataFor(twist.t);
  const picked = story.pickTwistRule(facts, data, `twist|${index}`);
  if (!picked || picked.id !== twist.id) {
    throw new Error(`TWISTS[${index}] ${twist.id} tidak bisa dipicu (dapat ${picked && picked.id})`);
  }
  assertClean(picked.text, `TWISTS ${twist.id}`, { allowNoDigit: true });
  checks += 1;
});

// Satu render: twist yang sama tidak boleh muncul dua kali.
{
  const facts = { yday: "up" };
  const data = dataFor(["Dibanding jam yang sama kemarin: +{yPct}%.", "Kemarin jam segini lebih sepi {yPct}%"]);
  const used = new Set();
  const first = story.pickTwist(facts, data, "same|a", used);
  const second = story.pickTwist(facts, data, "same|b", used);
  if (!first || second !== null) {
    throw new Error("TWISTS yang sama terpakai dua kali dalam satu render");
  }
  checks += 1;
}

// 3. HEADLINE_RULES
story.HEADLINE_RULES.forEach((rule, index) => {
  const facts = factsFor(rule.if);
  const data = dataFor(rule.t);
  const candidates = story.selectRules(story.HEADLINE_RULES, facts);
  if (!candidates.some((item) => item.rule === rule)) {
    throw new Error(`HEADLINE_RULES[${index}] tidak bisa menang untuk ${JSON.stringify(facts)}`);
  }
  const text = story.renderRules(story.HEADLINE_RULES, facts, data, `headline|${index}`, "h");
  assertClean(text, `HEADLINE_RULES[${index}]`);
  checks += 1;
});

// 4. NEWS: semua jenis bisa dirender.
Object.keys(story.NEWS).forEach((type, index) => {
  const entry = story.NEWS[type];
  if (!["FLASH", "UPDATE", "RECAP"].includes(entry.level)) {
    throw new Error(`NEWS.${type}: level tidak valid (${entry.level})`);
  }
  const data = dataFor(entry.t);
  const text = story.renderNews(type, data, `news|${index}`);
  assertClean(text, `NEWS.${type}`, { allowNoDigit: true });
  checks += 1;
});
const requiredNews = [
  "record_server", "record_issg", "rank_top3", "overtake", "surge", "surge_big",
  "plunge", "plunge_big", "recovery", "comeback", "offline", "new_listing", "full",
  "milestone_up", "milestone_down", "streak_up", "streak_down", "breadth_up",
  "breadth_down", "concentration", "vs_yesterday", "prime_open", "daily_wrap", "data_gap",
  "went_empty", "revived", "fallen", "abandoned",
];
requiredNews.forEach((type) => {
  if (!story.NEWS[type]) {
    throw new Error(`NEWS kurang jenis: ${type}`);
  }
});

// 5. VS_RULES: tiap aturan bisa menang dan terisi.
story.VS_RULES.forEach((rule, index) => {
  const facts = factsFor(rule.if);
  const data = dataFor(rule.t);
  const candidates = story.selectRules(story.VS_RULES, facts);
  if (!candidates.some((item) => item.rule === rule)) {
    throw new Error(`VS_RULES[${index}] tidak bisa menang untuk ${JSON.stringify(facts)}`);
  }
  const text = story.renderVs(facts, data, `vs|${index}`);
  assertClean(text, `VS_RULES[${index}]`, { allowNoDigit: true });
  checks += 1;
});

// 5b. WATCH_RULES: tiap aturan bisa menang dan terisi.
story.WATCH_RULES.forEach((rule, index) => {
  const facts = factsFor(rule.if);
  const data = dataFor(rule.t);
  const candidates = story.selectRules(story.WATCH_RULES, facts);
  if (!candidates.some((item) => item.rule === rule)) {
    throw new Error(`WATCH_RULES[${index}] tidak bisa menang untuk ${JSON.stringify(facts)}`);
  }
  const text = story.renderWatch(facts, data, `watch|${index}`);
  assertClean(text, `WATCH_RULES[${index}]`);
  checks += 1;
});

// 5c. WATCH_HEADLINES: headline ketiga hanya jika n/total 40%-60%.
{
  const data = { n: "37", total: "79", slot: "5.159", share: "0,2" };
  const seen = new Set();
  for (let i = 0; i < 40; i += 1) {
    seen.add(story.renderWatchHeadline(data, `h|${i}`, 37 / 79));
  }
  if (!Array.from(seen).some((text) => /Separuh daftar/.test(text))) {
    throw new Error("WATCH_HEADLINES ketiga tidak muncul saat n/total 46,8%");
  }
  const low = new Set();
  const high = new Set();
  for (let i = 0; i < 40; i += 1) {
    low.add(story.renderWatchHeadline(data, `h|${i}`, 0.39));
    high.add(story.renderWatchHeadline(data, `h|${i}`, 0.61));
  }
  if (Array.from(low).some((text) => /Separuh daftar/.test(text))) {
    throw new Error("WATCH_HEADLINES ketiga muncul di bawah 40%");
  }
  if (Array.from(high).some((text) => /Separuh daftar/.test(text))) {
    throw new Error("WATCH_HEADLINES ketiga muncul di atas 60%");
  }
  checks += 3;
}

// 6. Fallback: INSIGHT_COPY lama yang mengandung angka, lalu "{value} dalam {range}."
{
  const facts = { mom: "flat", size: "menengah", share: "flat", occ: "sedang", daypart: "siang", rank: 9 };
  const data = dataFor(["{window} teramai: rata-rata {winAvg}"]);
  const oldData = { window: "20.00-21.00", winAvg: "120" };
  const text1 = story.renderCard({
    cardKey: "momentum",
    facts,
    data: {},
    seed: "fb|1",
    valueText: "412",
    rangeLabel: "24 Jam",
    oldVariants: ["Tidak ada angka di sini.", "Angka {winAvg} di jam {window}."],
    oldData,
    usedTwists: new Set(),
  });
  assertClean(text1, "fallback angka");
  const text2 = story.renderCard({
    cardKey: "momentum",
    facts,
    data: {},
    seed: "fb|2",
    valueText: "412",
    rangeLabel: "24 Jam",
    oldVariants: ["Tanpa angka juga."],
    oldData: {},
    usedTwists: new Set(),
  });
  assertClean(text2, "fallback kartu");
  if (!/412/.test(text2) || !/24 Jam/.test(text2)) {
    throw new Error("fallback kartu tidak memuat value/range: " + text2);
  }
  checks += 1;
}

// 7. Placeholder kosong membuat teks dilewati (bukan tampil "{x}").
{
  const filled = story.fillTemplate("Nilai {s} dan {missing}", { s: "A" });
  if (filled !== null) {
    throw new Error("fillTemplate harus mengembalikan null untuk placeholder kosong");
  }
  const emptyStr = story.fillTemplate("Nilai {s} dan {missing}", { s: "A", missing: "" });
  if (emptyStr !== null) {
    throw new Error("fillTemplate harus melewati placeholder string kosong");
  }
  checks += 1;
}

// 8. Deterministik: data sama -> teks sama.
{
  const facts = { scope: "server", mom: "up", share: "gain", rank: 3, rec: "biasa", chase: "longgar", event: "none" };
  const data = dataFor(story.HEADLINE_RULES.flatMap((r) => r.t));
  const a = story.renderHeadline(facts, data, "stable|seed");
  const b = story.renderHeadline(facts, data, "stable|seed");
  if (a !== b) {
    throw new Error("renderHeadline tidak deterministik");
  }
  const cardA = story.renderCard({
    cardKey: "position",
    facts,
    data,
    seed: "stable|seed",
    valueText: "412",
    rangeLabel: "24 Jam",
    oldVariants: [],
    oldData: {},
    usedTwists: new Set(),
  });
  const cardB = story.renderCard({
    cardKey: "position",
    facts,
    data,
    seed: "stable|seed",
    valueText: "412",
    rangeLabel: "24 Jam",
    oldVariants: [],
    oldData: {},
    usedTwists: new Set(),
  });
  if (cardA !== cardB) {
    throw new Error("renderCard tidak deterministik");
  }
  checks += 1;
}

// 9. CARD_HELP lengkap untuk 16 kartu.
const cardKeys = [
  "quality", "availability", "position", "momentum", "alert", "average", "high", "low",
  "peak", "volatility", "direction", "capacity", "share", "drivers", "concentration", "health",
];
cardKeys.forEach((key) => {
  if (!story.CARD_HELP[key] || !/^Artinya apa:/.test(story.CARD_HELP[key])) {
    throw new Error(`CARD_HELP kurang untuk ${key}`);
  }
  checks += 1;
});

// 10. Empat bank cerita baru (Bagian 7): jumlah aturan & render API.
{
  const countEq = (actual, expected, label) => {
    if (actual !== expected) throw new Error(`${label} harus ${expected}, dapat ${actual}`);
    checks += 1;
  };
  countEq(story.WEATHER_RULES.length, 10, "WEATHER_RULES");
  countEq(story.CLOCK_RULES.length, 4, "CLOCK_RULES");
  countEq(story.AGE_RULES.length, 5, "AGE_RULES");
  countEq(story.LIFE_RULES.length, 7, "LIFE_RULES");

  const weather = story.renderWeather({ rainPct: 0, days: 10 }, { s: "Vice Side", days: 10 });
  if (!weather || !/kering total selama 10 hari|Belum ada hujan di Vice Side/.test(weather)) {
    throw new Error("renderWeather kering gagal: " + weather);
  }
  checks += 1;
  const issg = story.renderWeather({ scope: "issg", rainPct: 0.1, firstRain: false }, { s: "ISSG", pct: "99,9", rain: "0,1", n: "3" });
  if (!issg || /[{}]/.test(issg) || !/99,9% pemain tidak kehujanan|hujan cuma dirasakan 3 pemain/.test(issg)) {
    throw new Error("renderWeather issg gagal: " + issg);
  }
  checks += 1;

  const clockSync = story.renderClock({ clock: "sync" }, { s: "Vice Side" });
  if (!clockSync || /[{}]/.test(clockSync) || !/Vice Side/.test(clockSync)) {
    throw new Error("renderClock gagal: " + clockSync);
  }
  checks += 1;
  const clockNight = story.renderClock({ clock: "night" }, { s: "Kalong", jam: 23, days: 5 });
  if (!clockNight || /[{}]/.test(clockNight) || !/Kalong/.test(clockNight)) {
    throw new Error("renderClock night gagal: " + clockNight);
  }
  checks += 1;

  const age0 = story.renderAge({ birthdayIn: 0, age: 3 }, { s: "Jogjagamers", age: 3 });
  if (!age0 || /[{}]/.test(age0) || !/genap 3 tahun terdaftar|3 tahun untuk Jogjagamers/.test(age0)) {
    throw new Error("renderAge hari ini gagal: " + age0);
  }
  checks += 1;
  const ageSoon = story.renderAge({ birthdayIn: 12, age: 3 }, { s: "Jogjagamers", n: 12, age: 3 });
  if (!ageSoon || /[{}]/.test(ageSoon) || !/Jogjagamers/.test(ageSoon)) {
    throw new Error("renderAge hitung mundur gagal: " + ageSoon);
  }
  checks += 1;

  const life = story.renderLife({ ping: 200 }, { s: "Vice Side", ping: 200 });
  if (!life || /[{}]/.test(life) || !/200/.test(life)) {
    throw new Error("renderLife ping gagal: " + life);
  }
  checks += 1;
  const slogan = story.renderLife({ slogan: true }, { tag: "#KotaDamai", n: 3 });
  if (!slogan || /[{}]/.test(slogan) || !/#KotaDamai dipakai 3 server sekaligus/.test(slogan)) {
    throw new Error("renderLife slogan gagal: " + slogan);
  }
  checks += 1;

  // Aturan yang syaratnya tidak terpenuhi tidak dipilih.
  const noMatch = story.renderWeather({ rainPct: 12, days: 2 }, { s: "X", rain: 12, days: 2 });
  if (noMatch !== null) {
    throw new Error("renderWeather seharusnya null saat tidak ada aturan cocok: " + noMatch);
  }
  checks += 1;
}

console.log(`OK test_story: ${checks} cek lulus`);
console.log(`  CARD_RULES=${story.CARD_RULES.length} TWISTS=${story.TWISTS.length} HEADLINE=${story.HEADLINE_RULES.length} NEWS=${Object.keys(story.NEWS).length} VS=${story.VS_RULES.length}`);
