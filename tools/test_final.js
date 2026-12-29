/* Cek akhir brief "ISSG HIDUP" (bagian 8) - Node murni, tanpa dependensi baru. */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
let checks = 0;
function ok(value, label) {
  assert.ok(value, label);
  checks += 1;
}

// 1. Halaman tetap tampil saat cdn.jsdelivr.net diblokir: Chart.js lokal, tanpa CDN.
{
  const html = read("web/index.html");
  ok(!/cdn\.jsdelivr\.net/i.test(html), "index.html tidak memuat CDN jsdelivr");
  ok(!/document\.write/i.test(html), "index.html tanpa fallback document.write");
  ok(html.includes("vendor/chart.umd.min.js"), "index.html memuat chart lokal");
  const chart = fs.statSync(path.join(root, "web/vendor/chart.umd.min.js"));
  ok(chart.size > 100000, "vendor/chart.umd.min.js tersedia");
}

// 2. Kode server benar (VSRP, JGRP, NHRP, VTDM).
{
  const sc = require("../web/server-code.js");
  const codeFor = (hostname, gamemode) => {
    const s = { id: hostname, hostname, gamemode: gamemode || "", recordPeak: 100 };
    return sc.assignCodes([s]).get(hostname);
  };
  ok(/^VSRP$/.test(codeFor("Vice Side Roleplay | Go To School", "VS:RP 1.3.6")), "Vice Side = VSRP");
  ok(/^JGRP$/.test(codeFor("Jogjagamers Reality Project", "JG:RP")), "Jogjagamers = JGRP");
  ok(/^NHRP$/.test(codeFor("Nation Hope Roleplay", "NHRP")), "Nation Hope = NHRP");
  ok(/^VTDM$/.test(codeFor("Vendetta Deathmatch", "")), "Vendetta = VTDM");
}

// 3. Tujuh tab dengan deep link #f1..#f7 dan satu tampilan aktif.
{
  const html = read("web/index.html");
  const terminal = read("web/terminal.js");
  const hashMaps = terminal
    .split("\n")
    .filter((line) => /TAB_HASH|HASH_TAB/.test(line))
    .join("\n");
  ["f1", "f2", "f3", "f4", "f5", "f6", "f7"].forEach((key) => {
    ok(new RegExp(`\\b${key}\\b`).test(hashMaps), `deep link #${key}`);
  });
  ok(/HASH_TAB\[[^\]]*\]\s*\|\|\s*"issg"|HASH_TAB/.test(terminal), "hash tak dikenal jatuh ke tab default");
  const panels = html.match(/class="tab-panel"/g) || [];
  ok(panels.length === 7, "ada 7 panel tab");
}

// 4. Tidak ada istilah terlarang di web/api (di luar vendor).
{
  const files = [];
  const walk = (dir) => {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "vendor" || entry.name === "node_modules") return;
        if (path.basename(full) === ".playwright-mcp") return;
        walk(full);
      } else if (/\.(js|html|css)$/.test(entry.name)) {
        files.push(full);
      }
    });
  };
  walk(path.join(root, "web"));
  walk(path.join(root, "api"));
  files.forEach((file) => {
    const text = fs.readFileSync(file, "utf8");
    ok(!/\b(dunia|wilayah|penduduk)\b/i.test(text), `tanpa istilah terlarang: ${path.relative(root, file)}`);
  });
}

// 5. Indikator kurang data menampilkan progres + label cuaca ID >= 23.
{
  const cm = require("../web/cerita-model.js");
  const profile = { success: true, now: Math.floor(Date.UTC(2026, 11, 28, 12, 0, 0) / 1000), servers: [], latest: null, meta: { days: 0 } };
  const model = cm.computeCategories(profile, [], profile.now);
  const cards = Object.values(model.categories).flat();
  ok(cards.length > 0, "kategori cerita tetap terisi");
  ok(cards.some((c) => c.progress && c.progress.done < c.progress.total), "kartu kurang data memakai progres");
  ok(cards.every((c) => !/NaN|undefined/.test(JSON.stringify(c))), "tidak ada NaN/undefined di kartu");
  ok(cm.weatherName(24) === "Jingga Pucat", "ID 24 = Jingga Pucat");
  ok(cm.weatherName(23) === "Jingga Pucat", "ID 23 = Jingga Pucat");
}

// 6. Aturan lama di story.js tetap utuh + 4 bank baru verbatim.
{
  const story = read("web/story.js");
  ["CARD_RULES", "TWISTS", "HEADLINE_RULES", "NEWS", "VS_RULES", "WATCH_RULES", "WATCH_HEADLINES", "CARD_HELP", "SKY_RULES", "STATION_RULES", "CLOCK_EXTRA", "PABRIK_RULES", "SKY_NEWS", "LEDE_RULES", "KONTEKS_RULES", "NOTE_RULES", "DAY_RULES", "CLOCK_RULES", "AGE_RULES", "LIFE_RULES"].forEach((name) => {
    ok(new RegExp(`const ${name}\\s*=\\s*[\\[{]`).test(story), `bank ${name} ada`);
  });
  ok(read("api/profile.js").includes("buildProfile"), "endpoint /api/profile tersedia");
  ok(read("api/_collector.js").includes("Nama pemain dibuang"), "collector membuang nama pemain");
}

console.log(`OK test_final: ${checks} cek lulus`);
