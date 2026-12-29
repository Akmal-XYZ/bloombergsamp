/* Model indikator CERITA ISSG — fungsi murni supaya bisa diuji di Node. */
(function (root) {
  "use strict";

  const Sky = root.SampSky || (typeof require === "function" ? require("./sky.js") : null);
  const Story = root.SampStory || (typeof require === "function" ? require("./story.js") : null);
  const EVENT_RE = /\b(event|christmas|xmas|winter|musim dingin|exp|open beta|new era|season)\b/i;
  const WEATHER_HELP = "Ini setelan langit global server. Gamemode bisa memberi langit lain per pemain.";
  const RARE_CATEGORIES = ["kabut", "pasir", "interior", "luar", "kiamat"];
  const CATEGORY_LABEL = {
    cerah: "Cerah",
    berasap: "Berasap",
    mendung: "Mendung",
    badai: "Badai petir",
    kabut: "Kabut",
    panas: "Panas",
    pasir: "Badai pasir",
    interior: "Interior",
    luar: "Langit luar",
    kiamat: "Langit kiamat",
  };
  const ALERT_CATEGORIES = ["kiamat", "pasir", "badai", "kabut", "luar", "interior"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

  function num(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback === undefined ? 0 : fallback;
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function fmtInt(value) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n).toLocaleString("id-ID") : "—";
  }

  function fmt1(value, digits) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "—";
    const d = digits === undefined ? 1 : digits;
    const f = 10 ** d;
    return (Math.round(n * f) / f).toLocaleString("id-ID");
  }

  function signPct(value, digits) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "—";
    const text = fmt1(Math.abs(n), digits === undefined ? 1 : digits);
    return `${n > 0 ? "+" : n < 0 ? "−" : ""}${text}%`;
  }

  function wibParts(ts) {
    const d = new Date((num(ts) + 7 * 3600) * 1000);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      dayKey: `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`,
    };
  }

  function dateLabel(ts) {
    const p = wibParts(ts);
    return `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
  }

  function hourLabel(hour) {
    return Number.isFinite(Number(hour)) && Number(hour) >= 0 ? `${pad2(Number(hour))}.00` : "—";
  }

  function weatherId(value) {
    const text = String(value == null ? "" : value).trim();
    if (!/^-?\d+$/.test(text)) return null;
    const id = Number(text);
    return Number.isFinite(id) ? id : null;
  }

  function weatherName(value) {
    const text = String(value == null ? "" : value).trim();
    if (!text) return "Belum tercatat";
    const item = Sky && Sky.info(text);
    return item ? item.nama : "Langit Tak Dikenal";
  }

  function weatherGroup(value) {
    const item = Sky && Sky.info(value);
    return item ? item.kategori : "luar";
  }

  function isRainWeather(value) {
    return weatherGroup(value) === "badai";
  }

  function isRareWeather(value) {
    return RARE_CATEGORIES.includes(weatherGroup(value));
  }

  function skyInfo(value) {
    return Sky && typeof Sky.info === "function" ? Sky.info(value) : null;
  }

  function categoryLabel(key) {
    return CATEGORY_LABEL[key] || "Langit";
  }

  function ukuranOf(n) {
    return Sky && typeof Sky.ukuran === "function" ? Sky.ukuran(n) || "" : "";
  }

  function gameHourOf(worldtime) {
    if (!Sky || typeof Sky.parseHour !== "function") return null;
    const parsed = Sky.parseHour(worldtime);
    if (!parsed) return null;
    const hour = Number(String(parsed).slice(0, 2));
    return Number.isFinite(hour) ? hour : null;
  }

  function shortCode(server) {
    if (server && server.code) return String(server.code);
    const host = String((server && server.hostname) || (server && server.id) || "Server");
    const first = host.replace(/\[[^\]]*\]/g, " ").trim().split(/[\s|:#/\-]+/).filter(Boolean)[0] || "Server";
    return first.slice(0, 6).toUpperCase();
  }

  function normalizeTags(value) {
    if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean);
    if (typeof value === "string" && value.trim()) {
      return value.split(",").map((item) => item.trim()).filter(Boolean);
    }
    return [];
  }

  function ageDays(createdAtTs, nowSeconds) {
    const ts = num(createdAtTs);
    if (!ts) return null;
    return Math.floor((num(nowSeconds) - ts) / 86400);
  }

  function ageText(days) {
    if (days === null || !Number.isFinite(days) || days < 0) return "belum tercatat";
    if (days >= 365) {
      const years = Math.floor(days / 365);
      const rest = days % 365;
      return `${years} th ${rest} hr`;
    }
    return `${days} hari`;
  }

  function anniversary(createdAtTs, nowSeconds) {
    const c = wibParts(createdAtTs);
    const n = wibParts(nowSeconds);
    if (!num(createdAtTs)) return null;
    const todayStart = Date.UTC(n.year, n.month - 1, n.day) / 1000;
    let target = Date.UTC(n.year, c.month - 1, c.day) / 1000;
    let days = Math.round((target - todayStart) / 86400);
    if (days < 0) {
      target = Date.UTC(n.year + 1, c.month - 1, c.day) / 1000;
      days = Math.round((target - todayStart) / 86400);
    }
    const targetYear = wibParts(target).year;
    return { days, age: Math.max(1, targetYear - c.year), targetTs: target };
  }

  function serverLabel(server) {
    return String((server && (server.hostname || server.id)) || "Tanpa nama");
  }

  function fail(done, total, unit) {
    const d = Math.max(0, Math.min(num(total), Math.floor(num(done))));
    const t = Math.max(1, Math.floor(num(total)));
    return {
      kurang: true,
      big: `Lagi dikumpulin (${fmtInt(d)}/${fmtInt(t)} ${unit})`,
      progress: { done: d, total: t, pct: Math.max(0, Math.min(100, (d / t) * 100)) },
    };
  }

  function progressBlock(done, total, unit) {
    const p = fail(done, total, unit);
    return p;
  }

  function makeCard(id, title, data) {
    const d = data || {};
    const card = {
      id,
      title,
      big: String(d.big == null ? "—" : d.big),
      kurang: Boolean(d.kurang),
      progress: d.progress && d.progress.total ? d.progress : null,
      story: String(d.story || ""),
      help: String(d.help || ""),
      list: Array.isArray(d.list) ? d.list.slice(0, 5) : [],
      alerts: Array.isArray(d.alerts) ? d.alerts : [],
      note: d.note ? String(d.note) : "",
      wide: Boolean(d.wide),
    };
    return card;
  }

  function progressCard(id, title, p, story, help, extra) {
    return makeCard(id, title, {
      ...(extra || {}),
      big: p.big,
      kurang: true,
      progress: p.progress,
      story: story || "Data belum cukup, indikator ini muncul setelah rekamannya lengkap.",
      help,
    });
  }

  function parseCsvFallback(text) {
    const lines = String(text || "").split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2) return [];
    const splitLine = (line) => {
      const out = [];
      let cur = "";
      let quoted = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (quoted) {
          if (ch === '"' && line[i + 1] === '"') {
            cur += '"';
            i += 1;
          } else if (ch === '"') quoted = false;
          else cur += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === ",") {
          out.push(cur);
          cur = "";
        } else cur += ch;
      }
      out.push(cur);
      return out;
    };
    const header = splitLine(lines[0]).map((item) => item.trim());
    const col = {};
    header.forEach((name, i) => { col[name] = i; });
    const rows = [];
    for (let i = 1; i < lines.length; i += 1) {
      const c = splitLine(lines[i]);
      const row = {
        timestamp: Number(c[col.timestamp]),
        ip: c[col.ip] || "",
        port: Number(c[col.port]),
        hostname: c[col.hostname] || "",
        gamemode: c[col.gamemode] || "",
        mapname: c[col.mapname] || "",
        onlinePlayers: Number(c[col.onlinePlayers]),
        maxplayers: Number(c[col.maxplayers]),
        worldtime: col.worldtime != null ? c[col.worldtime] || "" : "",
        weather: col.weather != null ? c[col.weather] || "" : "",
        availability: col.online != null ? Number(c[col.online]) : null,
      };
      if (row.ip && Number.isFinite(row.timestamp) && Number.isFinite(row.onlinePlayers)) rows.push(row);
    }
    return rows;
  }

  function serverIdOf(row) {
    return `${row.ip}:${Number(row.port) || 0}`;
  }

  function buildHourly(rows) {
    const map = new Map();
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      if (!row) return;
      const ts = num(row.timestamp);
      if (!(ts > 0)) return;
      const id = serverIdOf(row);
      if (!map.has(id)) map.set(id, new Map());
      const bucket = map.get(id);
      bucket.set(ts, {
        ts,
        value: Math.max(0, num(row.onlinePlayers)),
        weather: String(row.weather == null ? "" : row.weather).trim(),
        worldtime: String(row.worldtime == null ? "" : row.worldtime),
        hostname: String(row.hostname || ""),
        online: row.availability === 0 || row.online === 0 ? 0 : 1,
      });
    });
    const out = new Map();
    map.forEach((bucket, id) => {
      out.set(id, Array.from(bucket.values()).sort((a, b) => a.ts - b.ts));
    });
    return out;
  }

  function seriesSpan(series) {
    if (!series || !series.length) return { days: 0, hours: 0, dates: new Set(), latest: 0, earliest: 0 };
    const first = series[0].ts;
    const last = series[series.length - 1].ts;
    const dates = new Set(series.map((point) => wibParts(point.ts).dayKey));
    return { days: dates.size, hours: (last - first) / 3600, dates, latest: last, earliest: first };
  }

  function median(values) {
    const list = (values || []).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    if (!list.length) return null;
    const mid = Math.floor(list.length / 2);
    return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
  }

  function weightedMean(items, valueKey, weightKey) {
    let sum = 0;
    let weight = 0;
    (items || []).forEach((item) => {
      const v = Number(item[valueKey]);
      const w = Math.max(0, Number(item[weightKey]) || 0);
      if (Number.isFinite(v) && w > 0) {
        sum += v * w;
        weight += w;
      }
    });
    return weight > 0 ? sum / weight : null;
  }

  function serverStory(server, key, facts, data) {
    const story = root.SampStory;
    if (!story || typeof story[key] !== "function") return null;
    try {
      return story[key](facts || {}, data || {}, `${server && server.id ? server.id : "issg"}|${Object.keys(facts || {}).join(",")}`);
    } catch (error) {
      return null;
    }
  }

  function listFrom(servers, valueFn, extraFn) {
    return servers.slice(0, 5).map((server) => {
      const extra = extraFn ? extraFn(server) : {};
      return {
        id: server.id,
        name: serverLabel(server),
        value: String(valueFn(server)),
        ...extra,
      };
    });
  }

  // ================= A. CUACA ISSG =================
  function stationSnapshot(profile) {
    const latest = profile.latest || {};
    const counts = new Map();
    const add = (cat, servers, players) => {
      if (!cat) return;
      if (!counts.has(cat)) counts.set(cat, { key: cat, label: categoryLabel(cat), servers: 0, players: 0 });
      const g = counts.get(cat);
      g.servers += num(servers);
      g.players += num(players);
    };
    const weatherMap = latest.weather && typeof latest.weather === "object" ? latest.weather : {};
    const weatherKeys = Object.keys(weatherMap).filter((key) => weatherMap[key] && typeof weatherMap[key] === "object");
    if (weatherKeys.length) {
      weatherKeys.forEach((rawId) => {
        const item = weatherMap[rawId] || {};
        const info = skyInfo(rawId);
        if (info) add(info.kategori, item.servers, item.players);
      });
    } else {
      (profile.servers || []).forEach((server) => {
        const now = server && server.now;
        if (!now) return;
        const info = skyInfo(now.weather);
        if (!info) return;
        add(info.kategori, 1, now.onlinePlayers);
      });
    }
    let totalServers = 0;
    let totalPlayers = 0;
    counts.forEach((g) => {
      totalServers += g.servers;
      totalPlayers += g.players;
    });
    const merged = new Map();
    counts.forEach((g, key) => {
      const group = key === "interior" ? "luar" : key;
      if (!merged.has(group)) merged.set(group, { key: group, label: categoryLabel(group), servers: 0, players: 0 });
      const m = merged.get(group);
      m.servers += g.servers;
      m.players += g.players;
    });
    const priority = ["kiamat", "pasir", "badai", "kabut", "luar"];
    const present = priority.filter((key) => merged.has(key) && merged.get(key).servers > 0);
    const alerts = [];
    (profile.servers || []).forEach((server) => {
      const now = server && server.now;
      if (!now) return;
      const info = skyInfo(now.weather);
      if (!info || !ALERT_CATEGORIES.includes(info.kategori)) return;
      alerts.push({
        id: server.id || "",
        name: serverLabel(server),
        code: shortCode(server),
        skyName: info.nama,
        skyId: info.id,
        category: info.kategori === "interior" ? "luar" : info.kategori,
        realCategory: info.kategori,
        grad: info.grad || "",
        players: num(now.onlinePlayers),
        playersText: `${fmtInt(num(now.onlinePlayers))} pemain`,
      });
    });
    alerts.sort((a, b) => b.players - a.players || a.name.localeCompare(b.name));
    const cerahPlayers = (counts.get("cerah") || { players: 0 }).players;
    const sentences = [];
    if (!present.length) {
      const text = serverStory(null, "renderStation", { ada: "tenang", p: 0 }, { cerahP: fmtInt(cerahPlayers), srv: "0", p: "0", s: "" });
      sentences.push(text || "Siaran langit: aman. Tidak ada server yang disetel badai, pasir, atau kabut saat ini.");
    } else {
      present.slice(0, 3).forEach((key) => {
        const group = merged.get(key);
        const busiest = alerts.find((item) => item.category === key) || null;
        const text = serverStory(
          null,
          "renderStation",
          { ada: key, p: group.players },
          { srv: fmtInt(group.servers), p: fmtInt(group.players), s: busiest ? busiest.code : "", cerahP: fmtInt(cerahPlayers) }
        );
        if (text) sentences.push(text);
      });
      if (!sentences.length) sentences.push("Siaran langit: ada server dengan langit khusus saat ini.");
    }
    const primary = present.length ? merged.get(present[0]) : null;
    return { counts, merged, present, sentences, alerts, totalServers, totalPlayers, primary };
  }

  function siaranLangitCard(profile) {
    const title = "SIARAN LANGIT";
    const help = `${WEATHER_HELP} Dari snapshot terbaru: jumlah server dan pemain per kategori langit, lalu daftar server yang sedang badai petir, badai pasir, kabut, langit luar, atau kiamat (termasuk yang 0 pemain).`;
    const latest = profile.latest || {};
    const snap = stationSnapshot(profile);
    const weatherMap = latest.weather && typeof latest.weather === "object" ? latest.weather : {};
    if (!snap.totalServers && !Object.keys(weatherMap).length) {
      return progressCard("siaranLangit", title, fail(0, 1, "snapshot"), "Belum ada snapshot langit terbaru.", help);
    }
    const primary = snap.primary;
    const big = primary
      ? `${fmtInt(primary.servers)} server ${categoryLabel(primary.key).toLowerCase()}`
      : `${fmtInt(snap.totalServers)} server berlangit normal`;
    const list = Array.from(snap.counts.values())
      .sort((a, b) => b.players - a.players || b.servers - a.servers)
      .slice(0, 5)
      .map((g) => ({
        name: categoryLabel(g.key),
        value: `${fmtInt(g.players)} pemain · ${fmtInt(g.servers)} server`,
      }));
    const totalKnown = num(latest.serverCount);
    const srvText = totalKnown > snap.totalServers ? `${fmtInt(snap.totalServers)} dari ${fmtInt(totalKnown)}` : `${fmtInt(snap.totalServers)}`;
    return makeCard("siaranLangit", title, {
      big,
      note: `${srvText} server · ${fmtInt(snap.totalPlayers)} pemain di snapshot terbaru`,
      story: snap.sentences.join(" "),
      help,
      list,
      alerts: snap.alerts,
      wide: true,
    });
  }

  function pabrikCard(profile) {
    const title = "SETELAN PABRIK";
    const help = `${WEATHER_HELP} Server yang di snapshot terbaru memakai cuaca 10 (Cerah Las Venturas) dan jam game 12.00. Itu setelan bawaan open.mp. Kita tidak tahu apakah setelan itu belum diubah atau memang sengaja.`;
    const latest = profile.latest || {};
    const servers = (profile.servers || []).filter((s) => s && typeof s === "object");
    const totalServers = num(latest.serverCount) || servers.length;
    if (!totalServers) {
      return progressCard("setelanPabrik", title, fail(0, 1, "server"), "Belum ada daftar server di snapshot terbaru.", help);
    }
    const pabrik = servers
      .filter((s) => {
        const now = s.now || {};
        const idText = String(now.weather == null ? "" : now.weather).trim();
        const info = skyInfo(idText);
        return info && info.id === 10 && gameHourOf(now.worldtime) === 12;
      })
      .map((s) => ({
        server: s,
        players: num(s.now && s.now.onlinePlayers),
        avg: num(s.summary && s.summary.avg),
      }))
      .sort((a, b) => b.players - a.players || b.avg - a.avg);
    const lowAvg = pabrik.filter((item) => item.avg < 1).length;
    const uncertain = "Kita tidak tahu apakah setelan bawaan itu belum diubah atau memang sengaja.";
    let story;
    if (pabrik.length) {
      const top = pabrik[0];
      const text = serverStory(top.server, "renderPabrik", { p: top.players }, { s: shortCode(top.server), p: fmtInt(top.players) });
      story = `${text || `${shortCode(top.server)} masih memakai setelan bawaan (cuaca 10, jam 12), ditemani ${fmtInt(top.players)} pemain.`} ${uncertain}`;
    } else {
      story = `Dari ${fmtInt(totalServers)} server di snapshot terbaru, tidak ada yang memakai setelan bawaan cuaca 10 dan jam 12. ${uncertain}`;
    }
    const list = pabrik.slice(0, 5).map((item) => ({
      id: item.server.id,
      name: serverLabel(item.server),
      value: `${fmtInt(item.players)} pemain · rata-rata ${fmt1(item.avg, 1)}`,
    }));
    return makeCard("setelanPabrik", title, {
      big: `${fmtInt(pabrik.length)} dari ${fmtInt(totalServers)} server`,
      note: pabrik.length
        ? `${fmtInt(lowAvg)} di antaranya rata-rata di bawah 1 pemain`
        : "cuaca 10 + jam 12 = setelan bawaan open.mp",
      story,
      help,
      list,
    });
  }

  function forecastCard(profile, nowSeconds) {
    const title = "PRAKIRAAN ISSG";
    const latest = profile.latest || {};
    const totalPlayers = num(latest.totalPlayers);
    const weather = latest.weather && typeof latest.weather === "object" ? latest.weather : {};
    const totalServers = num(latest.serverCount) || Object.values(weather).reduce((s, w) => s + num(w && w.servers), 0);
    if (!totalPlayers || !Object.keys(weather).length) {
      return progressCard("prakiraan", title, fail(0, 1, "snapshot"), "Belum ada snapshot langit terbaru.", WEATHER_HELP);
    }
    const groups = new Map();
    let knownPlayers = 0;
    Object.keys(weather).forEach((rawId) => {
      const item = weather[rawId] || {};
      const key = weatherGroup(rawId);
      const players = num(item.players);
      const servers = num(item.servers);
      knownPlayers += players;
      if (!groups.has(key)) groups.set(key, { key, label: categoryLabel(key), players: 0, servers: 0 });
      const g = groups.get(key);
      g.players += players;
      g.servers += servers;
    });
    const stormItem = groups.get("badai") || { players: 0, servers: 0 };
    const stormShare = knownPlayers > 0 ? (stormItem.players / knownPlayers) * 100 : 0;
    const dryShare = Math.max(0, 100 - stormShare);
    const dryText = fmt1(dryShare, 1);
    const snap = stationSnapshot(profile);
    const story = snap.sentences.join(" ") ||
      (stormShare <= 1
        ? `${dryText}% pemain ada di server di luar langit badai petir. Badai petir cuma di ${fmtInt(stormItem.servers)} server (${fmtInt(stormItem.players)} pemain).`
        : `${fmt1(stormShare, 1)}% pemain ISSG ada di server berlangit badai petir (${fmtInt(stormItem.players)} pemain).`);
    const list = Array.from(groups.values())
      .sort((a, b) => b.players - a.players)
      .slice(0, 5)
      .map((g) => ({
        name: g.label,
        value: `${fmtInt(g.players)} pemain · ${fmtInt(g.servers)} server · ${fmt1(knownPlayers ? (g.players / knownPlayers) * 100 : 0)}%`,
      }));
    return makeCard("prakiraan", title, {
      big: `${dryText}% pemain di luar badai petir`,
      story,
      help: `${WEATHER_HELP} Dihitung dari snapshot terbaru: porsi pemain di server dengan langit badai petir (ID 8/16) dibanding total pemain.`,
      list,
    });
  }

  function rainIndexCard(profile) {
    const title = "INDEKS BADAI PETIR PER SERVER";
    const help = `${WEATHER_HELP} Indeks = menit langit badai petir (ID 8/16) dibagi total menit langit yang terekam. Backfill dari agg60 ditandai perkiraan dan tetap dihitung.`;
    const issg = profile.issg || {};
    if (!(num(issg.recordedMinutes) > 0)) {
      return progressCard("indeksHujan", title, fail(0, 1, "menit langit"), "Belum ada menit langit yang terekam.", help);
    }
    const servers = (profile.servers || []).filter(
      (s) => s.summary && num(s.summary.recordedMinutes) > 0 && s.summary.rainPct !== null && s.summary.rainPct !== undefined
    );
    if (!servers.length) {
      return progressCard("indeksHujan", title, fail(0, 1, "menit langit"), "Belum ada menit langit per server.", help);
    }
    servers.sort((a, b) => num(b.summary.rainPct) - num(a.summary.rainPct) || num(b.summary.recordedMinutes) - num(a.summary.recordedMinutes));
    const top = servers[0];
    const topPct = num(top.summary.rainPct);
    const days = num(issg.days);
    const story =
      topPct > 0
        ? `Indeks badai petir tertinggi: ${serverLabel(top)}, ${fmt1(topPct, 1)}% waktu terekam berlangit badai petir.`
        : `Belum ada langit badai petir terekam di server mana pun dari ${fmtInt(issg.recordedMinutes)} menit langit (${fmtInt(days)} hari rekaman).`;
    return makeCard("indeksHujan", title, {
      big: `${fmt1(topPct, 1)}%`,
      note: `${serverLabel(top)} · ${fmtInt(top.summary.recordedMinutes)} menit rekaman`,
      story,
      help,
      list: listFrom(servers, (s) => `${fmt1(s.summary.rainPct, 1)}% · ${fmtInt(s.summary.recordedMinutes)} mnt`),
    });
  }

  function dryStreakCard(profile) {
    const title = "KEMARAU ABADI";
    const help = "Server dengan 0% langit badai petir selama minimal 7 hari rekaman langit. Kurang dari 7 hari belum dihitung kering, baru dikumpulin.";
    const servers = (profile.servers || []).filter((s) => s.summary && num(s.summary.recordedMinutes) > 0);
    const maxDays = servers.reduce((max, s) => Math.max(max, num(s.summary.days)), 0);
    if (maxDays < 7) {
      return progressCard("kemarau", title, fail(maxDays, 7, "hari"), "Kemarau abadi butuh minimal 7 hari rekaman langit per server.", help);
    }
    const dry = servers
      .filter((s) => num(s.summary.days) >= 7 && s.summary.rainPct === 0)
      .sort((a, b) => num(b.summary.recordedMinutes) - num(a.summary.recordedMinutes));
    const eligible = servers.filter((s) => num(s.summary.days) >= 7);
    const story = dry.length
      ? `${dry.length} dari ${eligible.length} server dengan >=7 hari rekaman belum pernah terekam berlangit badai petir. ${serverLabel(dry[0])} paling lama: ${fmtInt(dry[0].summary.recordedMinutes)} menit langit tanpa badai petir.`
      : `Belum ada server yang kering total dari ${eligible.length} server dengan >=7 hari rekaman.`;
    return makeCard("kemarau", title, {
      big: `${fmtInt(dry.length)} server`,
      story,
      help,
      list: listFrom(dry, (s) => `0% · ${fmtInt(s.summary.recordedMinutes)} mnt`),
    });
  }

  function favoriteWeatherCard(profile) {
    const title = "CUACA FAVORIT ISSG";
    const help = `${WEATHER_HELP} Dihitung dari total menit langit semua server, bukan dari jumlah server.`;
    const issg = profile.issg || {};
    const wx = issg.wx && typeof issg.wx === "object" ? issg.wx : {};
    const total = Object.values(wx).reduce((s, v) => s + num(v), 0);
    if (!(total > 0)) {
      return progressCard("cuacaFavorit", title, fail(0, 1, "menit langit"), "Belum ada menit langit yang terekam.", help);
    }
    const entries = Object.keys(wx)
      .map((id) => ({ id, minutes: num(wx[id]) }))
      .filter((item) => item.minutes > 0)
      .sort((a, b) => b.minutes - a.minutes);
    const top = entries[0];
    const pct = (top.minutes / total) * 100;
    const topName = weatherName(top.id);
    const story = `Langit favorit ISSG: ${topName} (ID ${top.id}, ${categoryLabel(weatherGroup(top.id))}), ${fmt1(pct, 1)}% dari ${fmtInt(total)} menit langit yang terekam selama ${fmtInt(num(issg.days))} hari.`;
    const list = entries.slice(0, 5).map((item) => ({
      name: weatherName(item.id),
      value: `${fmt1((item.minutes / total) * 100, 1)}% · ${fmtInt(item.minutes)} mnt`,
    }));
    return makeCard("cuacaFavorit", title, {
      big: topName,
      note: `ID ${top.id} · ${categoryLabel(weatherGroup(top.id))} · ${fmt1(pct, 1)}% menit langit`,
      story,
      help,
      list,
    });
  }

  function frozenSkyCard(profile) {
    const title = "LANGIT BEKU vs DINAMIS";
    const help = `${WEATHER_HELP} Langit beku = satu ID langit terus selama >=3 hari rekaman (0 perubahan). Langit dinamis = jumlah perubahan langit dibagi hari rekaman.`;
    const servers = (profile.servers || []).filter((s) => s.summary && num(s.summary.recordedMinutes) > 0);
    const maxDays = servers.reduce((max, s) => Math.max(max, num(s.summary.days)), 0);
    if (maxDays < 3) {
      return progressCard("langitBeku", title, fail(maxDays, 3, "hari"), "Label langit beku butuh minimal 3 hari rekaman langit.", help);
    }
    const withDays = servers.filter((s) => num(s.summary.days) >= 3);
    const frozen = withDays.filter((s) => {
      const wx = s.summary.wx && typeof s.summary.wx === "object" ? s.summary.wx : {};
      const ids = Object.keys(wx).filter((id) => num(wx[id]) > 0);
      return ids.length === 1 && num(s.summary.wxChanges) === 0;
    });
    const dynamic = servers
      .map((s) => ({ server: s, rate: num(s.summary.wxChanges) / Math.max(1, num(s.summary.days)) }))
      .sort((a, b) => b.rate - a.rate);
    const topDyn = dynamic[0];
    const story = topDyn && topDyn.rate > 0
      ? `${frozen.length} dari ${withDays.length} server berlangit beku (satu ID langit, >=3 hari). Paling dinamis: ${serverLabel(topDyn.server)}, ${fmt1(topDyn.rate, 2)} perubahan langit per hari rekaman.`
      : `Belum ada perubahan langit yang terekam; ${frozen.length} dari ${withDays.length} server berlangit beku selama >=3 hari.`;
    return makeCard("langitBeku", title, {
      big: `${fmtInt(frozen.length)} server langit beku`,
      note: topDyn ? `Paling dinamis: ${serverLabel(topDyn.server)} (${fmt1(topDyn.rate, 2)}/hari)` : "",
      story,
      help,
      list: dynamic.slice(0, 5).map((item) => ({
        id: item.server.id,
        name: serverLabel(item.server),
        value: `${fmt1(item.rate, 2)} ubahan/hari · ${fmtInt(item.server.summary.wxChanges)}×`,
      })),
    });
  }

  function rareSkyCard(profile) {
    const title = "LANGIT LANGKA";
    const help = `${WEATHER_HELP} Langit langka = kategori kabut, pasir, interior, luar, atau kiamat di sky.js (mis. kabut ID 9, badai pasir ID 19, atau ID di luar standar). Dihitung dari menit langit yang terekam.`;
    const issg = profile.issg || {};
    if (!(num(issg.recordedMinutes) > 0)) {
      return progressCard("langitLangka", title, fail(0, 1, "menit langit"), "Belum ada menit langit yang terekam.", help);
    }
    const servers = (profile.servers || []).filter((s) => s.summary && num(s.summary.recordedMinutes) > 0);
    const rows = servers
      .map((s) => {
        const wx = s.summary.wx && typeof s.summary.wx === "object" ? s.summary.wx : {};
        let minutes = 0;
        Object.keys(wx).forEach((id) => {
          if (isRareWeather(id)) minutes += num(wx[id]);
        });
        return { server: s, minutes };
      })
      .sort((a, b) => b.minutes - a.minutes);
    const totalRare = rows.reduce((sum, item) => sum + item.minutes, 0);
    const top = rows.find((item) => item.minutes > 0);
    const totalRec = num(issg.recordedMinutes);
    const story = top
      ? `${fmtInt(totalRare)} menit langit langka terekam dari ${fmtInt(totalRec)} menit langit. Terbanyak: ${serverLabel(top.server)}, ${fmtInt(top.minutes)} menit.`
      : `Belum ada langit kategori kabut, pasir, interior, luar, atau kiamat dari ${fmtInt(totalRec)} menit langit yang terekam.`;
    return makeCard("langitLangka", title, {
      big: `${fmtInt(totalRare)} menit`,
      note: `dari ${fmtInt(totalRec)} menit langit · ${fmt1(totalRec ? (totalRare / totalRec) * 100 : 0, 2)}%`,
      story,
      help,
      list: rows
        .filter((item) => item.minutes > 0)
        .slice(0, 5)
        .map((item) => ({
          id: item.server.id,
          name: serverLabel(item.server),
          value: `${fmtInt(item.minutes)} mnt · ${fmt1((item.minutes / Math.max(1, num(item.server.summary.recordedMinutes))) * 100, 1)}%`,
        })),
    });
  }

  function rainEffectCard(profile) {
    const title = "EFEK BADAI PETIR";
    const help = `${WEATHER_HELP} Membandingkan rata-rata pemain saat langit badai petir vs tidak badai petir HANYA pada jam WIB yang sama. Syarat: minimal 14 hari rekaman dan 10 jam badai petir. Ini korelasi, bukan sebab-akibat.`;
    const metaDays = num(profile.meta && profile.meta.days);
    const hourly = profile._hourly instanceof Map ? profile._hourly : buildHourly(profile._rows || []);
    let maxRainHours = 0;
    const eligible = [];
    hourly.forEach((series, id) => {
      const rows = series.filter((point) => point.online && point.weather !== "");
      const rainRows = rows.filter((point) => isRainWeather(point.weather));
      maxRainHours = Math.max(maxRainHours, rainRows.length);
      if (rainRows.length < 10) return;
      const dates = new Set(series.map((point) => wibParts(point.ts).dayKey));
      if (dates.size < 14) return;
      const byHour = new Map();
      rows.forEach((point) => {
        const h = wibParts(point.ts).hour;
        if (!byHour.has(h)) byHour.set(h, { rain: [], dry: [] });
        const slot = byHour.get(h);
        if (isRainWeather(point.weather)) slot.rain.push(point.value);
        else slot.dry.push(point.value);
      });
      const diffs = [];
      const bases = [];
      let matchedHours = 0;
      byHour.forEach((slot) => {
        if (!slot.rain.length || !slot.dry.length) return;
        const rainAvg = slot.rain.reduce((s, v) => s + v, 0) / slot.rain.length;
        const dryAvg = slot.dry.reduce((s, v) => s + v, 0) / slot.dry.length;
        if (dryAvg > 0) {
          diffs.push(((rainAvg - dryAvg) / dryAvg) * 100);
          bases.push(dryAvg);
          matchedHours += 1;
        }
      });
      if (!matchedHours || !diffs.length) return;
      const pct = diffs.reduce((s, v) => s + v, 0) / diffs.length;
      eligible.push({ id, rainHours: rainRows.length, matchedHours, pct });
    });
    if (metaDays < 14) {
      return progressCard("efekHujan", title, fail(metaDays, 14, "hari"), "Efek badai petir butuh minimal 14 hari rekaman untuk dibandingkan adil.", help);
    }
    if (maxRainHours < 10) {
      return progressCard("efekHujan", title, fail(maxRainHours, 10, "jam badai petir"), "Efek badai petir butuh minimal 10 jam langit badai petir terekam.", help);
    }
    if (!eligible.length) {
      return progressCard("efekHujan", title, fail(0, 1, "server dengan jam pembanding"), "Data badai petir sudah ada, tapi belum ada jam WIB yang punya pembanding badai petir vs tidak di server yang sama.", help);
    }
    eligible.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
    const byId = new Map((profile.servers || []).map((s) => [s.id, s]));
    const top = eligible[0];
    const topServer = byId.get(top.id) || { id: top.id, hostname: top.id };
    const direction = top.pct > 0 ? "lebih tinggi" : top.pct < 0 ? "lebih rendah" : "sama";
    const story =
      top.pct === 0
        ? `Rata-rata pemain ${serverLabel(topServer)} saat langit badai petir sama dengan saat tidak badai petir di jam WIB yang sama (${top.matchedHours} jam pembanding). Kebetulan atau bukan, belum pasti.`
        : `Rata-rata pemain ${serverLabel(topServer)} saat langit badai petir ${fmt1(Math.abs(top.pct), 1)}% ${direction} dibanding tidak badai petir di jam WIB yang sama (${top.matchedHours} jam pembanding). Kebetulan atau bukan, belum pasti.`;
    return makeCard("efekHujan", title, {
      big: signPct(top.pct, 1),
      note: `${serverLabel(topServer)} · ${top.matchedHours} jam WIB pembanding`,
      story,
      help,
      list: eligible.slice(0, 5).map((item) => {
        const s = byId.get(item.id) || { id: item.id, hostname: item.id };
        return {
          id: item.id,
          name: serverLabel(s),
          value: `${signPct(item.pct, 1)} · ${item.matchedHours} jam · ${fmtInt(item.rainHours)} jam badai petir`,
        };
      }),
    });
  }

  // ================= B. JAM KOTA =================
  function nightNowCard(profile) {
    const title = "MALAM SEKARANG";
    const help = "Porsi pemain yang sekarang berada di server dengan worldtime 19.00–04.00. Hanya server yang jam dalam gamenya terbaca di snapshot terbaru yang dihitung.";
    const latest = profile.latest || {};
    const known = num(latest.nightKnownPlayers);
    if (!(known > 0)) {
      return progressCard("malamSekarang", title, fail(0, 1, "snapshot berjam"), "Belum ada server yang jam dalam gamenya terbaca.", help);
    }
    const pct = num(latest.nightPlayerShare);
    const story = `Dari ${fmtInt(known)} pemain di server yang jamnya terbaca, ${fmtInt(latest.nightPlayers)} (${fmt1(pct, 1)}%) ada di server yang sedang malam (19.00–04.00).`;
    const nightServers = (profile.servers || [])
      .filter((s) => s.now && s.now.onlinePlayers > 0 && (() => {
        const m = String(s.now.worldtime || "").match(/^(\d{1,2})/);
        if (!m) return false;
        const h = Number(m[1]);
        return h >= 19 || h <= 4;
      })())
      .sort((a, b) => b.now.onlinePlayers - a.now.onlinePlayers);
    return makeCard("malamSekarang", title, {
      big: `${fmt1(pct, 1)}% pemain main di malam hari`,
      story,
      help,
      list: nightServers.slice(0, 5).map((s) => ({
        id: s.id,
        name: serverLabel(s),
        value: `${fmtInt(s.now.onlinePlayers)} pemain · ${escText(s.now.worldtime)}`,
      })),
    });
  }

  function escText(value) {
    return String(value == null ? "" : value);
  }

  function clockKindLabel(clock) {
    if (!clock || !clock.samples) return "Belum cukup";
    if (clock.kind === "sync") return "SINKRON WIB";
    if (clock.kind === "day") return "SIANG ABADI";
    if (clock.kind === "night") return "MALAM ABADI";
    if (clock.kind === "own") return "ZONA SENDIRI";
    return "Belum cukup";
  }

  function clockClassCard(profile) {
    const title = "KARAKTER JAM KOTA";
    const help = "Butuh minimal 24 jam sampel per server. Urutan aturan: SINKRON WIB jika selisih dengan jam WIB <=1 jam pada >=80% sampel; SIANG/MALAM ABADI jika satu nilai worldtime dipakai >=95% sampel; sisanya ZONA SENDIRI.";
    const servers = profile.servers || [];
    const candidates = servers.map((s) => {
      const clock = (s.summary && s.summary.clock) || null;
      const days = num(s.summary && s.summary.days);
      const samples = num(clock && clock.samples);
      return { server: s, clock, days, samples, ready: Boolean(clock) && samples >= 60 && days >= 2 };
    });
    const ready = candidates.filter((item) => item.ready);
    if (!ready.length) {
      const maxDays = candidates.reduce((m, item) => Math.max(m, Math.min(2, item.days)), 0);
      return progressCard("jamKota", title, fail(maxDays, 2, "hari"), "Karakter jam kota butuh minimal 24 jam sampel worldtime per server.", help);
    }
    const counts = { sync: 0, day: 0, night: 0, own: 0 };
    ready.forEach((item) => {
      if (counts[item.clock.kind] !== undefined) counts[item.clock.kind] += 1;
    });
    const topKind = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const story = `Dari ${ready.length} server dengan >=24 jam sampel: ${counts.sync} sinkron WIB, ${counts.day} siang abadi, ${counts.night} malam abadi, ${counts.own} zona sendiri.`;
    const sorted = ready.slice().sort((a, b) => b.samples - a.samples);
    return makeCard("jamKota", title, {
      big: `${fmtInt(counts[topKind])} server ${clockKindLabel({ kind: topKind, samples: 1 }).toLowerCase()}`,
      story,
      help,
      list: sorted.slice(0, 5).map((item) => ({
        id: item.server.id,
        name: serverLabel(item.server),
        value: `${clockKindLabel(item.clock)} · ${escText(item.clock.topValue || "—")} · ${fmt1(item.clock.topSharePct, 0)}%`,
      })),
    });
  }

  // ================= C. AKTA SERVER =================
  function datedServers(profile) {
    const now = num(profile.now) || Math.floor(Date.now() / 1000);
    return (profile.servers || [])
      .filter((s) => num(s.createdAtTs) > 0)
      .map((s) => ({ server: s, createdTs: num(s.createdAtTs), days: ageDays(s.createdAtTs, now) }));
  }

  function ageCard(profile) {
    const title = "UMUR TERDAFTAR";
    const help = "createdAt = tanggal daftar di sa-mp.co.id, BUKAN tanggal server berdiri. Umur dihitung dari selisih tanggal daftar ke sekarang.";
    const dated = datedServers(profile);
    if (!dated.length) {
      return progressCard("umur", title, fail(0, 1, "tanggal daftar"), "Belum ada server dengan tanggal daftar terbaca.", help);
    }
    const sorted = dated.slice().sort((a, b) => b.days - a.days);
    const med = median(sorted.map((item) => item.days));
    const oldest = sorted[0];
    const story = `Median umur terdaftar ${fmt1(med, 0)} hari. Tertua: ${serverLabel(oldest.server)}, terdaftar ${dateLabel(oldest.createdTs)} (${ageText(oldest.days)}).`;
    return makeCard("umur", title, {
      big: `Median ${ageText(Math.round(med))}`,
      note: `${dated.length} server punya tanggal daftar`,
      story,
      help,
      list: sorted.slice(0, 5).map((item) => ({
        id: item.server.id,
        name: serverLabel(item.server),
        value: `${dateLabel(item.createdTs)} · ${ageText(item.days)}`,
      })),
    });
  }

  function generationCard(profile) {
    const title = "GENERASI SERVER";
    const help = "Generasi = tahun tanggal daftar di sa-mp.co.id. Ini bukan tahun server mulai berdiri.";
    const dated = datedServers(profile);
    if (!dated.length) {
      return progressCard("generasi", title, fail(0, 1, "tanggal daftar"), "Belum ada server dengan tanggal daftar terbaca.", help);
    }
    const counts = new Map();
    dated.forEach((item) => {
      const year = wibParts(item.createdTs).year;
      counts.set(year, (counts.get(year) || 0) + 1);
    });
    const years = Array.from(counts.keys()).sort((a, b) => b - a);
    const latestYear = years[0];
    const story = `Dari ${dated.length} server: ${years.map((y) => `${counts.get(y)} daftar ${y}`).join(", ")}. Terbanyak generasi ${latestYear}.`;
    const newest = dated.slice().sort((a, b) => a.days - b.days);
    return makeCard("generasi", title, {
      big: `${fmtInt(counts.get(latestYear))} server generasi ${latestYear}`,
      story,
      help,
      list: newest.slice(0, 5).map((item) => ({
        id: item.server.id,
        name: serverLabel(item.server),
        value: `${dateLabel(item.createdTs)} · ${ageText(item.days)}`,
      })),
    });
  }

  function veteranCard(profile) {
    const title = "VETERAN >= 1 TAHUN";
    const help = "Dihitung dari tanggal daftar di sa-mp.co.id, bukan tanggal server berdiri. Veteran = terdaftar minimal 365 hari.";
    const dated = datedServers(profile);
    if (!dated.length) {
      return progressCard("veteran", title, fail(0, 1, "tanggal daftar"), "Belum ada server dengan tanggal daftar terbaca.", help);
    }
    const vets = dated.filter((item) => item.days >= 365).sort((a, b) => b.days - a.days);
    const story = `Dari ${dated.length} server yang tanggal daftarnya terbaca, ${vets.length} sudah terdaftar >=1 tahun.${vets.length ? ` Paling lama: ${serverLabel(vets[0].server)} (${ageText(vets[0].days)}).` : ""}`;
    return makeCard("veteran", title, {
      big: `${fmtInt(vets.length)} server veteran`,
      story,
      help,
      list: vets.slice(0, 5).map((item) => ({
        id: item.server.id,
        name: serverLabel(item.server),
        value: `${dateLabel(item.createdTs)} · ${ageText(item.days)}`,
      })),
    });
  }

  function birthdayCard(profile) {
    const title = "ULANG TAHUN TERDAFTAR";
    const help = "Hari ulang tahun dihitung dari tanggal daftar di sa-mp.co.id (bukan tanggal server berdiri). Angka umur = tahun ke berapa sejak tanggal daftar.";
    const now = num(profile.now) || Math.floor(Date.now() / 1000);
    const items = [];
    (profile.servers || []).forEach((s) => {
      if (!num(s.createdAtTs)) return;
      const ann = anniversary(s.createdAtTs, now);
      if (!ann) return;
      items.push({ server: s, ...ann, createdLabel: dateLabel(s.createdAtTs), ageDays: ageDays(s.createdAtTs, now) });
    });
    if (!items.length) {
      return progressCard("ulangTahun", title, fail(0, 1, "tanggal daftar"), "Belum ada server dengan tanggal daftar terbaca.", help);
    }
    items.sort((a, b) => a.days - b.days || String(a.server.hostname).localeCompare(String(b.server.hostname)));
    const top = items[0];
    const data = {
      s: serverLabel(top.server),
      n: top.days,
      age: top.age,
      days: top.ageDays,
      tgl: top.createdLabel,
      players: num(top.server.now && top.server.now.onlinePlayers),
    };
    const story =
      serverStory(top.server, "renderAge", { birthdayIn: top.days, ageDays: top.ageDays }, data) ||
      (top.days === 0
        ? `Hari ini ${serverLabel(top.server)} genap ${top.age} tahun terdaftar.`
        : `${top.days} hari lagi ${serverLabel(top.server)} genap ${top.age} tahun terdaftar.`);
    return makeCard("ulangTahun", title, {
      big: top.days === 0 ? "Hari ini!" : `${top.days} hari lagi`,
      note: `${serverLabel(top.server)} · genap ${top.age} tahun terdaftar`,
      story,
      help,
      list: items.slice(0, 5).map((item) => ({
        id: item.server.id,
        name: serverLabel(item.server),
        value: item.days === 0 ? `Hari ini · ${item.age} th` : `${item.days} hari · ${item.age} th (${item.createdLabel})`,
      })),
    });
  }

  function newServerSurvivalCard(profile) {
    const title = "ANGKA BERTAHAN SERVER BARU";
    const help = "Server baru = tanggal daftar dalam 30 hari terakhir. Berisi = punya pemain online > 0 di snapshot terbaru.";
    const dated = datedServers(profile);
    if (!dated.length) {
      return progressCard("bertahanBaru", title, fail(0, 1, "tanggal daftar"), "Belum ada server dengan tanggal daftar terbaca.", help);
    }
    const fresh = dated.filter((item) => item.days >= 0 && item.days <= 30);
    if (!fresh.length) {
      return makeCard("bertahanBaru", title, {
        big: "0 server baru",
        story: "Belum ada server yang tanggal daftarnya masuk 30 hari terakhir.",
        help,
      });
    }
    const filled = fresh.filter((item) => num(item.server.now && item.server.now.onlinePlayers) > 0);
    const empty = fresh.length - filled.length;
    const pct = (filled.length / fresh.length) * 100;
    const story = `Dari ${fresh.length} server yang daftar 30 hari terakhir, ${filled.length} masih berisi pemain sekarang dan ${empty} kosong (${fmt1(pct, 1)}% bertahan berisi).`;
    const sorted = fresh.slice().sort((a, b) => num(b.server.now && b.server.now.onlinePlayers) - num(a.server.now && a.server.now.onlinePlayers));
    return makeCard("bertahanBaru", title, {
      big: `${fmt1(pct, 1)}%`,
      note: `${filled.length} dari ${fresh.length} server baru masih berisi`,
      story,
      help,
      list: sorted.slice(0, 5).map((item) => ({
        id: item.server.id,
        name: serverLabel(item.server),
        value: `${fmtInt(item.server.now ? item.server.now.onlinePlayers : 0)} pemain · daftar ${item.days} hr lalu`,
      })),
    });
  }

  // ================= D. MESIN & IDENTITAS =================
  function ompCard(profile) {
    const title = "METER ADOPSI OPEN.MP";
    const help = "Dibaca dari field version (mis. 'omp 1.6.7' atau '0.3.7-R2'). Server tanpa laporan versi tidak dihitung. Persentase pemain = pemain online di server open.mp dibagi total pemain di server yang versinya terbaca.";
    const servers = (profile.servers || []).filter((s) => String(s.version || "").trim() !== "");
    if (!servers.length) {
      return progressCard("openmp", title, fail(0, 1, "laporan versi"), "Belum ada server yang melaporkan versi mesin.", help);
    }
    const omp = servers.filter((s) => /omp|open\.mp/i.test(String(s.version)));
    const totalPlayers = servers.reduce((sum, s) => sum + num(s.now && s.now.onlinePlayers), 0);
    const ompPlayers = omp.reduce((sum, s) => sum + num(s.now && s.now.onlinePlayers), 0);
    const shareServers = (omp.length / servers.length) * 100;
    const sharePlayers = totalPlayers > 0 ? (ompPlayers / totalPlayers) * 100 : 0;
    const story = `${omp.length} dari ${servers.length} server yang melaporkan versi memakai open.mp (${fmt1(shareServers, 0)}%). Server open.mp menampung ${fmtInt(ompPlayers)} dari ${fmtInt(totalPlayers)} pemain (${fmt1(sharePlayers, 0)}%).`;
    return makeCard("openmp", title, {
      big: `${fmt1(shareServers, 0)}% server pakai open.mp`,
      note: `${fmt1(sharePlayers, 0)}% pemain ada di server open.mp`,
      story,
      help,
      list: omp
        .slice()
        .sort((a, b) => num(b.now && b.now.onlinePlayers) - num(a.now && a.now.onlinePlayers))
        .slice(0, 5)
        .map((s) => ({
          id: s.id,
          name: serverLabel(s),
          value: `${fmtInt(s.now ? s.now.onlinePlayers : 0)} pemain · ${String(s.version || "").trim()}`,
        })),
    });
  }

  function customMapCard(profile) {
    const title = "PETA CUSTOM";
    const help = "Map dianggap custom jika mapname dilaporkan dan bukan 'San Andreas'. Yang tidak melaporkan map tidak dihitung.";
    const servers = (profile.servers || []).filter((s) => String(s.mapname || "").trim() !== "");
    if (!servers.length) {
      return progressCard("petaCustom", title, fail(0, 1, "laporan map"), "Belum ada server yang melaporkan mapname.", help);
    }
    const custom = servers.filter((s) => String(s.mapname).trim().toLowerCase() !== "san andreas");
    const groups = new Map();
    custom.forEach((s) => {
      const key = String(s.mapname).trim();
      groups.set(key, (groups.get(key) || 0) + 1);
    });
    const topMap = Array.from(groups.entries()).sort((a, b) => b[1] - a[1])[0];
    const story = `Dari ${servers.length} server yang melaporkan map, ${custom.length} memakai peta custom.${topMap ? ` Terbanyak: ${topMap[0]} (${topMap[1]} server).` : ""}`;
    const sortedCustom = custom.slice().sort((a, b) => num(b.now && b.now.onlinePlayers) - num(a.now && a.now.onlinePlayers));
    return makeCard("petaCustom", title, {
      big: `${fmtInt(custom.length)} server peta custom`,
      story,
      help,
      list: sortedCustom.slice(0, 5).map((s) => ({
        id: s.id,
        name: serverLabel(s),
        value: `${String(s.mapname).trim()} · ${fmtInt(s.now ? s.now.onlinePlayers : 0)} pemain`,
      })),
    });
  }

  function languageCard(profile) {
    const title = "BAHASA SERVER";
    const help = "Bilingual = laporan bahasa menyebut Indonesia dan English. Indonesia saja = hanya Indonesia/Indonesian/Bahasa. Lainnya = English atau bahasa lain tanpa Indonesia.";
    const servers = (profile.servers || []).filter((s) => String(s.language || "").trim() !== "");
    if (!servers.length) {
      return progressCard("bahasa", title, fail(0, 1, "laporan bahasa"), "Belum ada server yang melaporkan bahasa.", help);
    }
    const indoOnly = [];
    const bilingual = [];
    const other = [];
    servers.forEach((s) => {
      const text = String(s.language || "");
      const hasIndo = /indonesia|indonesian|bahasa/i.test(text);
      const hasEng = /english|\beng\b/i.test(text);
      if (hasIndo && hasEng) bilingual.push(s);
      else if (hasIndo) indoOnly.push(s);
      else other.push(s);
    });
    const story = `Dari ${servers.length} server yang melaporkan bahasa: ${indoOnly.length} Indonesia saja, ${bilingual.length} bilingual, ${other.length} lainnya.`;
    const sorted = bilingual.slice().sort((a, b) => num(b.now && b.now.onlinePlayers) - num(a.now && a.now.onlinePlayers));
    return makeCard("bahasa", title, {
      big: `${fmtInt(indoOnly.length)} server Indonesia saja`,
      story,
      help,
      list: sorted.slice(0, 5).map((s) => ({
        id: s.id,
        name: serverLabel(s),
        value: `Bilingual · ${String(s.language || "").trim()}`,
      })),
    });
  }

  // ================= E. WARGA =================
  function pingCard(profile) {
    const title = "KONEKSI: MEDIAN PING";
    const help = "Hanya dari server dengan <=100 pemain saat sampel diambil, supaya data pemain tidak membebani. Ping 0 diabaikan. Yang disimpan hanya angka agregat; nama pemain tidak pernah disimpan.";
    const rows = (profile.servers || [])
      .map((s) => ({ server: s, crowd: (s.summary && s.summary.crowd) || null }))
      .filter((item) => item.crowd && num(item.crowd.samples) > 0 && item.crowd.medianPing !== null && item.crowd.medianPing !== undefined);
    if (!rows.length) {
      return progressCard("ping", title, fail(0, 1, "sampel pemain"), "Belum ada sampel ping dari server <=100 pemain.", help);
    }
    const ping = weightedMean(
      rows.map((item) => ({ v: num(item.crowd.medianPing), w: num(item.crowd.samples) })),
      "v",
      "w"
    );
    const far = rows.filter((item) => num(item.crowd.medianPing) > 150);
    const story = `Median ping ${fmtInt(ping)} ms dari ${rows.length} server <=100 pemain. ${far.length} server berlabel "jauh di server" (median ping >150 ms).`;
    return makeCard("ping", title, {
      big: `${fmtInt(ping)} ms`,
      note: `${far.length} server >150 ms · ${rows.length} server disampel`,
      story,
      help,
      list: rows
        .slice()
        .sort((a, b) => num(b.crowd.medianPing) - num(a.crowd.medianPing))
        .slice(0, 5)
        .map((item) => ({
          id: item.server.id,
          name: serverLabel(item.server),
          value: `${fmtInt(item.crowd.medianPing)} ms${num(item.crowd.medianPing) > 150 ? " · Jauh di server" : ""} · ${fmtInt(item.crowd.samples)} sampel`,
        })),
    });
  }

  function newFaceCard(profile) {
    const title = "BANYAK WAJAH BARU";
    const help = "Porsi pemain dengan skor <=1 di server <=100 pemain. Arti skor tergantung gamemode; angka ini penanda skor awal, bukan nilai absolut pemain. Hanya agregat, nama pemain dibuang.";
    const rows = (profile.servers || [])
      .map((s) => ({ server: s, crowd: (s.summary && s.summary.crowd) || null }))
      .filter((item) => item.crowd && num(item.crowd.samples) > 0 && item.crowd.newShare !== null && item.crowd.newShare !== undefined);
    if (!rows.length) {
      return progressCard("wajahBaru", title, fail(0, 1, "sampel pemain"), "Belum ada sampel skor pemain dari server <=100 pemain.", help);
    }
    const share = weightedMean(
      rows.map((item) => ({ v: num(item.crowd.newShare), w: num(item.crowd.samples) })),
      "v",
      "w"
    );
    const samples = rows.reduce((sum, item) => sum + num(item.crowd.samples), 0);
    const story = `Rata-rata ${fmt1(share, 1)}% penghuni server <=100 pemain masih berskor <=1, dari ${fmtInt(samples)} sampel di ${rows.length} server. Arti skor tergantung gamemode.`;
    const top = rows.slice().sort((a, b) => num(b.crowd.newShare) - num(a.crowd.newShare))[0];
    const ruleStory = top
      ? serverStory(top.server, "renderLife", { newShare: num(top.crowd.newShare) }, {
          s: serverLabel(top.server),
          pct: fmt1(top.crowd.newShare, 1),
        })
      : null;
    return makeCard("wajahBaru", title, {
      big: `${fmt1(share, 1)}% skor awal`,
      note: ruleStory || `${rows.length} server · ${fmtInt(samples)} sampel`,
      story,
      help,
      list: rows
        .slice()
        .sort((a, b) => num(b.crowd.newShare) - num(a.crowd.newShare))
        .slice(0, 5)
        .map((item) => ({
          id: item.server.id,
          name: serverLabel(item.server),
          value: `${fmt1(item.crowd.newShare, 1)}% · ${fmtInt(item.server.now ? item.server.now.onlinePlayers : 0)} pemain`,
        })),
    });
  }

  // ================= F. KEBIASAAN =================
  function wakeCard(profile) {
    const title = "JAM BANGUN";
    const help = "Jam bangun = jam WIB pertama ketika rata-rata pemain mencapai 50% peak harian server itu. Dihitung dari rata-rata per jam yang terekam.";
    const rows = (profile.servers || [])
      .map((s) => ({ server: s, wake: s.summary ? Number(s.summary.wakeHour) : -1, peakHour: s.summary ? Number(s.summary.peakHour) : -1 }))
      .filter((item) => Number.isInteger(item.wake) && item.wake >= 0 && item.wake <= 23);
    if (!rows.length) {
      return progressCard("jamBangun", title, fail(0, 1, "hari rekaman"), "Jam bangun butuh sampel per jam yang cukup.", help);
    }
    const med = Math.round(median(rows.map((item) => item.wake)));
    const sorted = rows.slice().sort((a, b) => a.wake - b.wake || serverLabel(a.server).localeCompare(serverLabel(b.server)));
    const top = sorted[0];
    const story = `Median jam bangun ${rows.length} server: ${hourLabel(med)} WIB. Paling pagi: ${serverLabel(top.server)}, sudah separuh ramai jam ${hourLabel(top.wake)}.`;
    return makeCard("jamBangun", title, {
      big: `${hourLabel(med)} WIB`,
      note: `median dari ${rows.length} server`,
      story,
      help,
      list: sorted.slice(0, 5).map((item) => ({
        id: item.server.id,
        name: serverLabel(item.server),
        value: `bangun ${hourLabel(item.wake)} · peak ${hourLabel(item.peakHour)}`,
      })),
    });
  }

  function birdTypeOf(hour) {
    if (hour >= 4 && hour <= 10) return "pagi";
    if (hour >= 11 && hour <= 15) return "siang";
    return "kalong";
  }

  function birdLabel(type) {
    if (type === "pagi") return "Burung Pagi";
    if (type === "siang") return "Burung Siang";
    return "Kalong";
  }

  function birdCard(profile) {
    const title = "BURUNG PAGI / SIANG / KALONG";
    const help = "Dilihat dari jam WIB peak (jam paling ramai) tiap server. Pagi = 04.00–10.00, Siang = 11.00–15.00, Kalong = 16.00–03.00.";
    const rows = (profile.servers || [])
      .map((s) => ({ server: s, peakHour: s.summary ? Number(s.summary.peakHour) : -1 }))
      .filter((item) => Number.isInteger(item.peakHour) && item.peakHour >= 0 && item.peakHour <= 23)
      .map((item) => ({ ...item, type: birdTypeOf(item.peakHour) }));
    if (!rows.length) {
      return progressCard("burung", title, fail(0, 1, "hari rekaman"), "Tipe burung butuh jam peak yang terbaca.", help);
    }
    const counts = { pagi: 0, siang: 0, kalong: 0 };
    rows.forEach((item) => { counts[item.type] += 1; });
    const dominant = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const story = `Dari ${rows.length} server: ${counts.pagi} Burung Pagi, ${counts.siang} Burung Siang, ${counts.kalong} Kalong. Terbanyak: ${birdLabel(dominant)}.`;
    const sorted = rows.slice().sort((a, b) => a.peakHour - b.peakHour);
    return makeCard("burung", title, {
      big: `${birdLabel(dominant)} (${counts[dominant]} server)`,
      story,
      help,
      list: sorted.slice(0, 5).map((item) => ({
        id: item.server.id,
        name: serverLabel(item.server),
        value: `${birdLabel(item.type)} · peak ${hourLabel(item.peakHour)} WIB`,
      })),
    });
  }

  function pairKey(a, b) {
    return a < b ? `${a}\u0001${b}` : `${b}\u0001${a}`;
  }

  function rowSpanInfo(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const dates = new Set();
    let min = Infinity;
    let max = 0;
    list.forEach((row) => {
      const ts = num(row.timestamp);
      if (!(ts > 0)) return;
      dates.add(wibParts(ts).dayKey);
      if (ts < min) min = ts;
      if (ts > max) max = ts;
    });
    const hours = Number.isFinite(min) ? (max - min) / 3600 : 0;
    return { days: dates.size, hours, dates, min: Number.isFinite(min) ? min : 0, max };
  }

  function topPairsFromRows(rows, limit) {
    const hourly = buildHourly(rows);
    const times = new Set();
    hourly.forEach((series) => series.forEach((point) => times.add(point.ts)));
    const sortedTimes = Array.from(times).sort((a, b) => a - b);
    const snapshots = sortedTimes.map((ts) => {
      const entries = [];
      hourly.forEach((series, id) => {
        const point = series.find((p) => p.ts === ts);
        if (point && point.online) entries.push({ id, value: point.value });
      });
      entries.sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
      const rank = new Map();
      entries.forEach((entry, index) => rank.set(entry.id, index + 1));
      return { ts, rank, entries };
    });
    const counts = new Map();
    for (let i = 1; i < snapshots.length; i += 1) {
      const prev = snapshots[i - 1];
      const cur = snapshots[i];
      const ids = [];
      prev.rank.forEach((_, id) => { if (cur.rank.has(id)) ids.push(id); });
      for (let a = 0; a < ids.length; a += 1) {
        for (let b = a + 1; b < ids.length; b += 1) {
          const idA = ids[a];
          const idB = ids[b];
          const dPrev = prev.rank.get(idA) - prev.rank.get(idB);
          const dCur = cur.rank.get(idA) - cur.rank.get(idB);
          if (dPrev * dCur < 0) {
            const key = pairKey(idA, idB);
            counts.set(key, (counts.get(key) || 0) + 1);
          }
        }
      }
    }
    const ids = new Map(hourly);
    const out = [];
    counts.forEach((swaps, key) => {
      if (swaps < 3) return;
      const [a, b] = key.split("\u0001");
      out.push({ a, b, swaps });
    });
    out.sort((x, y) => y.swaps - x.swaps || x.a.localeCompare(y.a) || x.b.localeCompare(y.b));
    return { list: out.slice(0, limit || 5), hourly };
  }

  function rivalryCard(profile, rows) {
    const title = "RIVALITAS";
    const help = "Dua server yang bertukar posisi rank (berdasarkan pemain online per jam) minimal 3 kali dalam 7 hari terakhir. Ini tentang urutan pemain, bukan permusuhan. Tombol Adu membuka duel di F4.";
    const span = rowSpanInfo(rows);
    if (span.days < 7) {
      return progressCard("rivalitas", title, fail(span.days, 7, "hari"), "Rivalitas butuh 7 hari data per jam.", help);
    }
    const latest = span.max;
    const windowStart = latest - 7 * 86400;
    const weekRows = (rows || []).filter((row) => num(row.timestamp) >= windowStart && num(row.timestamp) <= latest);
    const { list } = topPairsFromRows(weekRows, 5);
    const names = new Map((profile.servers || []).map((s) => [s.id, serverLabel(s)]));
    const label = (id) => names.get(id) || id;
    const story = list.length
      ? `${list.length} pasangan server bertukar rank minimal 3 kali dalam 7 hari terakhir. Teratas: ${label(list[0].a)} vs ${label(list[0].b)} (${list[0].swaps} kali).`
      : "Belum ada pasangan server yang bertukar rank minimal 3 kali dalam 7 hari data.";
    return makeCard("rivalitas", title, {
      big: `${fmtInt(list.length)} pasangan rival`,
      story,
      help,
      list: list.map((item) => ({
        name: `${label(item.a)} vs ${label(item.b)}`,
        value: `${item.swaps}× tukar rank`,
        duel: { a: item.a, b: item.b },
      })),
    });
  }

  function correlation(a, b) {
    const n = a.length;
    if (n < 2) return null;
    const ma = a.reduce((s, v) => s + v, 0) / n;
    const mb = b.reduce((s, v) => s + v, 0) / n;
    let cov = 0;
    let va = 0;
    let vb = 0;
    for (let i = 0; i < n; i += 1) {
      const da = a[i] - ma;
      const db = b[i] - mb;
      cov += da * db;
      va += da * da;
      vb += db * db;
    }
    if (va <= 0 || vb <= 0) return null;
    return cov / Math.sqrt(va * vb);
  }

  function oppositePairs(hourly) {
    const maps = [];
    hourly.forEach((series, id) => {
      const points = series.filter((point) => point.online);
      if (points.length < 12) return;
      maps.push({ id, points, map: new Map(points.map((p) => [p.ts, p.value])) });
    });
    const out = [];
    for (let i = 0; i < maps.length; i += 1) {
      for (let j = i + 1; j < maps.length; j += 1) {
        const A = maps[i];
        const B = maps[j];
        const common = A.points.filter((p) => B.map.has(p.ts)).map((p) => p.ts);
        if (common.length < 12) continue;
        const da = [];
        const db = [];
        for (let k = 1; k < common.length; k += 1) {
          if (common[k] - common[k - 1] > 2 * 3600) continue;
          da.push(A.map.get(common[k]) - A.map.get(common[k - 1]));
          db.push(B.map.get(common[k]) - B.map.get(common[k - 1]));
        }
        if (da.length < 12) continue;
        const r = correlation(da, db);
        if (r !== null && r <= -0.6) out.push({ a: A.id, b: B.id, r, points: da.length });
      }
    }
    out.sort((x, y) => x.r - y.r || x.a.localeCompare(y.a));
    return out;
  }

  function oppositeCard(profile, rows) {
    const title = "GERAK BERLAWANAN";
    const help = "Korelasi perubahan pemain per jam antara dua server. Nilai -1 berarti selalu bergerak berlawanan arah, 0 berarti tidak berhubungan. Syarat minimal 7 hari data dan korelasi <= -0,6. Ini korelasi angka, bukan bukti pemain pindah.";
    const span = rowSpanInfo(rows);
    if (span.days < 7) {
      return progressCard("berlawanan", title, fail(span.days, 7, "hari"), "Gerak berlawanan butuh minimal 7 hari data per jam.", help);
    }
    const hourly = buildHourly(rows);
    const list = oppositePairs(hourly).slice(0, 5);
    const names = new Map((profile.servers || []).map((s) => [s.id, serverLabel(s)]));
    const label = (id) => names.get(id) || id;
    const story = list.length
      ? `${list.length} pasangan bergerak berlawanan (korelasi <= -0,6) selama minimal 7 hari data. Terkuat: ${label(list[0].a)} dan ${label(list[0].b)} (r = ${fmt1(list[0].r, 2)}). Itu korelasi angka, bukan bukti pemain pindah.`
      : "Belum ada pasangan server dengan korelasi perubahan <= -0,6 selama minimal 7 hari data. Ini korelasi angka, bukan bukti pemain pindah.";
    return makeCard("berlawanan", title, {
      big: `${fmtInt(list.length)} pasangan berlawanan`,
      story,
      help,
      list: list.map((item) => ({
        name: `${label(item.a)} ↔ ${label(item.b)}`,
        value: `r = ${fmt1(item.r, 2)} · ${fmtInt(item.points)} jam`,
      })),
    });
  }

  function dramaCard(profile, rows) {
    const title = "DRAMA INDEX";
    const help = "Jumlah lonjakan/anjlok pemain per hari. Satu kejadian = perubahan >=5 pemain atau >=25% dari nilai sebelumnya dalam jarak <=2 jam pada server yang sama. Semakin tinggi, semakin sering naik-turun ekstrem.";
    const span = rowSpanInfo(rows);
    if (!(span.hours >= 24) || span.days < 2) {
      return progressCard("drama", title, fail(Math.min(24, Math.floor(span.hours)), 24, "jam"), "Drama index butuh minimal 24 jam data per jam.", help);
    }
    const hourly = buildHourly(rows);
    const allDates = span.dates;
    const rowsOut = [];
    let totalEvents = 0;
    hourly.forEach((series, id) => {
      const serverDates = new Set(series.map((p) => wibParts(p.ts).dayKey));
      let events = 0;
      for (let i = 1; i < series.length; i += 1) {
        const prev = series[i - 1];
        const cur = series[i];
        if (!cur.online || !prev.online) continue;
        if (cur.ts - prev.ts > 2 * 3600) continue;
        const delta = cur.value - prev.value;
        const threshold = Math.max(5, prev.value * 0.25);
        if (Math.abs(delta) >= threshold) events += 1;
      }
      if (serverDates.size > 0) {
        rowsOut.push({ id, events, perDay: events / serverDates.size, days: serverDates.size });
        totalEvents += events;
      }
    });
    const daysObserved = Math.max(1, allDates.size);
    const overallRate = totalEvents / daysObserved;
    rowsOut.sort((a, b) => b.perDay - a.perDay || b.events - a.events);
    const names = new Map((profile.servers || []).map((s) => [s.id, serverLabel(s)]));
    const top = rowsOut[0];
    const story = `Rata-rata ${fmt1(overallRate, 1)} lonjakan/anjlok per hari di seluruh server, dari ${fmtInt(daysObserved)} hari data.${top && top.events > 0 ? ` Paling dramatis: ${names.get(top.id) || top.id} (${fmt1(top.perDay, 1)}/hari).` : ""}`;
    return makeCard("drama", title, {
      big: `${fmt1(overallRate, 1)} per hari`,
      note: `${fmtInt(totalEvents)} kejadian · ${fmtInt(daysObserved)} hari`,
      story,
      help,
      list: rowsOut.slice(0, 5).map((item) => ({
        id: item.id,
        name: names.get(item.id) || item.id,
        value: `${fmt1(item.perDay, 1)}/hari · ${fmtInt(item.events)}×`,
      })),
    });
  }

  // ================= G. RADAR EVENT & PROMO =================
  function radarEventCard(profile) {
    const title = "RADAR EVENT DI HOSTNAME";
    const help = "Deteksi hanya dari kata kunci di hostname saat ini: event, christmas, xmas, winter, musim dingin, exp, open beta, new era, season. Ini bukan jadwal resmi event.";
    const servers = profile.servers || [];
    const matched = [];
    servers.forEach((s) => {
      const match = String(s.hostname || "").match(EVENT_RE);
      if (match) matched.push({ server: s, keyword: match[0] });
    });
    matched.sort((a, b) => num(b.server.now && b.server.now.onlinePlayers) - num(a.server.now && a.server.now.onlinePlayers));
    const story = matched.length
      ? `${matched.length} dari ${servers.length} server memakai kata kunci event/promo di hostname saat ini, mis. ${matched.slice(0, 3).map((m) => serverLabel(m.server)).join("; ")}.`
      : `Belum ada dari ${servers.length} server yang memakai kata kunci event/promo di hostname saat ini.`;
    return makeCard("radarEvent", title, {
      big: `${fmtInt(matched.length)} server bertema event`,
      story,
      help,
      list: matched.slice(0, 5).map((item) => ({
        id: item.server.id,
        name: serverLabel(item.server),
        value: `tema "${item.keyword}" · ${fmtInt(item.server.now ? item.server.now.onlinePlayers : 0)} pemain`,
      })),
    });
  }

  function eventCandidates(profile) {
    const out = [];
    (profile.servers || []).forEach((s) => {
      (Array.isArray(s.names) ? s.names : []).forEach((entry) => {
        if (!entry || !entry.name || !num(entry.ts)) return;
        const match = String(entry.name).match(EVENT_RE);
        if (match) out.push({ server: s, name: String(entry.name), ts: num(entry.ts), keyword: match[0] });
      });
    });
    return out;
  }

  function eventImpactCard(profile, rows) {
    const title = "DAMPAK EVENT";
    const help = "Dari riwayat names[]: rata-rata pemain di jam WIB yang sama dibandingkan 3 hari sebelum dan 3 hari sesudah nama server berubah. Minimal 3 tanggal data di tiap sisi. Hasilnya korelasi, bukan bukti sebab-akibat.";
    const hourly = buildHourly(rows);
    const candidates = eventCandidates(profile);
    if (!candidates.length) {
      return makeCard("dampakEvent", title, {
        big: "0 event tercatat",
        story: "Belum ada perubahan nama bertema event yang tercatat di riwayat nama server. Radar event di hostname tetap memantau yang aktif sekarang.",
        help,
      });
    }
    let bestProgress = 0;
    const results = [];
    candidates.forEach((cand) => {
      const series = hourly.get(cand.server.id) || [];
      if (!series.length) return;
      const before = series.filter((p) => p.online && p.ts >= cand.ts - 3 * 86400 && p.ts < cand.ts);
      const after = series.filter((p) => p.online && p.ts >= cand.ts && p.ts <= cand.ts + 3 * 86400);
      const beforeDates = new Set(before.map((p) => wibParts(p.ts).dayKey));
      const afterDates = new Set(after.map((p) => wibParts(p.ts).dayKey));
      const side = Math.min(3, beforeDates.size, afterDates.size);
      bestProgress = Math.max(bestProgress, side);
      if (beforeDates.size < 3 || afterDates.size < 3) return;
      const byHour = new Map();
      before.forEach((p) => {
        const h = wibParts(p.ts).hour;
        if (!byHour.has(h)) byHour.set(h, { before: [], after: [] });
        byHour.get(h).before.push(p.value);
      });
      after.forEach((p) => {
        const h = wibParts(p.ts).hour;
        if (!byHour.has(h)) byHour.set(h, { before: [], after: [] });
        byHour.get(h).after.push(p.value);
      });
      const pcts = [];
      byHour.forEach((slot) => {
        if (!slot.before.length || !slot.after.length) return;
        const b = slot.before.reduce((s, v) => s + v, 0) / slot.before.length;
        const a = slot.after.reduce((s, v) => s + v, 0) / slot.after.length;
        if (b > 0) pcts.push(((a - b) / b) * 100);
      });
      if (pcts.length < 6) return;
      const impact = pcts.reduce((s, v) => s + v, 0) / pcts.length;
      results.push({
        server: cand.server,
        name: serverLabel(cand.server),
        keyword: cand.keyword,
        ts: cand.ts,
        impact,
        hours: pcts.length,
      });
    });
    if (!results.length) {
      return progressCard("dampakEvent", title, fail(bestProgress, 3, "hari di tiap sisi"), `Ada ${candidates.length} perubahan nama bertema event, tapi data 3 hari sebelum dan sesudahnya belum lengkap.`, help);
    }
    results.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
    const top = results[0];
    const ago = Math.max(0, Math.floor((num(profile.now) - top.ts) / 86400));
    const arah = top.impact > 0 ? "naik" : top.impact < 0 ? "turun" : "tetap";
    const labelImpact = top.impact === 0 ? "0%" : `${top.impact > 0 ? "+" : "−"}${fmt1(Math.abs(top.impact), 1)}%`;
    const story = `${top.name}: ${labelImpact} sejak pasang ${top.keyword.toUpperCase()} — rata-rata pemain di jam WIB yang sama ${arah} dibanding 3 hari sebelumnya (${top.hours} jam pembanding, 3 hari sebelum vs sesudah). Bukan bukti sebab.`;
    return makeCard("dampakEvent", title, {
      big: `${labelImpact} sejak pasang ${top.keyword.toUpperCase()}`,
      note: `${top.name} · ${top.hours} jam WIB pembanding`,
      story,
      help,
      list: results.slice(0, 5).map((item) => ({
        id: item.server.id,
        name: item.name,
        value: `${item.impact > 0 ? "+" : item.impact < 0 ? "−" : ""}${fmt1(Math.abs(item.impact), 1)}% · ${item.keyword.toUpperCase()} · ${item.hours} jam`,
      })),
    });
  }

  function sloganCard(profile) {
    const title = "TREN SLOGAN";
    const help = "Hashtag di hostname (mis. #KotaDamai) yang dipakai 2 server atau lebih saat ini. Dihitung dari hostname terbaru.";
    const map = new Map();
    (profile.servers || []).forEach((s) => {
      const tags = String(s.hostname || "").match(/#[A-Za-z0-9_]+/g) || [];
      Array.from(new Set(tags.map((tag) => tag.toLowerCase()))).forEach((key) => {
        if (!map.has(key)) map.set(key, { tag: tags.find((t) => t.toLowerCase() === key) || key, servers: [] });
        map.get(key).servers.push(s);
      });
    });
    const trends = Array.from(map.values())
      .filter((item) => item.servers.length >= 2)
      .sort((a, b) => b.servers.length - a.servers.length || a.tag.localeCompare(b.tag));
    const top = trends[0];
    const story = top
      ? serverStory(top.servers[0], "renderLife", { slogan: true }, { tag: top.tag, n: top.servers.length }) ||
        `${top.tag} dipakai ${top.servers.length} server sekaligus.`
      : "Belum ada hashtag di hostname yang dipakai 2 server atau lebih saat ini.";
    return makeCard("slogan", title, {
      big: top ? `${top.tag} · ${top.servers.length} server` : "0 slogan tren",
      story,
      help,
      list: trends.slice(0, 5).map((item) => ({
        id: item.servers[0].id,
        name: item.tag,
        value: `${item.servers.length} server · ${item.servers.slice(0, 3).map(serverLabel).join(", ")}`,
      })),
    });
  }

  // ================= BUILD ALL =================
  function computeCategories(profileInput, rowsInput, nowInput) {
    const profile = profileInput && typeof profileInput === "object" ? { ...profileInput } : {};
    const rows = Array.isArray(rowsInput) ? rowsInput : [];
    const now = num(nowInput, num(profile.now, Math.floor(Date.now() / 1000)));
    profile.now = now;
    profile._rows = rows;
    profile._hourly = buildHourly(rows);
    const meta = profile.meta && typeof profile.meta === "object" ? profile.meta : {};
    const days = num(meta.days, 0);
    const categories = {
      cuaca: [
        siaranLangitCard(profile),
        forecastCard(profile, now),
        rainIndexCard(profile),
        dryStreakCard(profile),
        favoriteWeatherCard(profile),
        frozenSkyCard(profile),
        rareSkyCard(profile),
        rainEffectCard(profile),
        pabrikCard(profile),
      ],
      jam: [nightNowCard(profile), clockClassCard(profile)],
      akta: [
        ageCard(profile),
        generationCard(profile),
        veteranCard(profile),
        birthdayCard(profile),
        newServerSurvivalCard(profile),
      ],
      mesin: [ompCard(profile), customMapCard(profile), languageCard(profile)],
      warga: [pingCard(profile), newFaceCard(profile)],
      kebiasaan: [
        wakeCard(profile),
        birdCard(profile),
        rivalryCard(profile, rows),
        oppositeCard(profile, rows),
        dramaCard(profile, rows),
      ],
      radar: [radarEventCard(profile), eventImpactCard(profile, rows), sloganCard(profile)],
    };
    Object.keys(categories).forEach((key) => {
      categories[key] = categories[key].map((card) => ({
        ...card,
        category: key,
        shareText: `${card.title}: ${card.big}. ${card.story}`,
      }));
    });
    return {
      generatedAt: now,
      days,
      categories,
      rowSpan: rowSpanInfo(rows),
    };
  }

  const api = {
    WEATHER_HELP,
    EVENT_RE,
    fmtInt,
    fmt1,
    signPct,
    wibParts,
    dateLabel,
    hourLabel,
    weatherId,
    weatherName,
    weatherGroup,
    ageDays,
    ageText,
    anniversary,
    parseCsvFallback,
    buildHourly,
    computeCategories,
    _internals: {
      stationSnapshot,
      siaranLangitCard,
      pabrikCard,
      forecastCard,
      rainIndexCard,
      dryStreakCard,
      favoriteWeatherCard,
      frozenSkyCard,
      rareSkyCard,
      rainEffectCard,
      nightNowCard,
      clockClassCard,
      ageCard,
      generationCard,
      veteranCard,
      birthdayCard,
      newServerSurvivalCard,
      ompCard,
      customMapCard,
      languageCard,
      pingCard,
      newFaceCard,
      wakeCard,
      birdCard,
      rivalryCard,
      oppositeCard,
      dramaCard,
      radarEventCard,
      eventImpactCard,
      sloganCard,
      topPairsFromRows,
      oppositePairs,
      correlation,
      rowSpanInfo,
    },
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SampCeritaModel = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
