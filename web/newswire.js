/* ISSG Newswire v2 + Koran SA-MP — selalu pakai data 24 jam sendiri. */
(function (root) {
  "use strict";

  const DATA_URL = "/api/data.csv?range=24h";
  const PROFILE_URL = "/api/profile";
  const LAST_VISIT_KEY = "samp.newswire.lastVisitTs";
  const PAGE_SIZE = 20;
  const Sky = root.SampSky || (typeof require === "function" ? require("./sky.js") : null);
  const RARE_CATEGORIES = ["kabut", "pasir", "interior", "luar", "kiamat"];

  function skyCategory(id) {
    return Sky && typeof Sky.category === "function" ? Sky.category(id) : null;
  }

  function isRareSky(id) {
    return RARE_CATEGORIES.includes(skyCategory(id));
  }

  const CHIPS = [
    { key: "all", label: "Semua" },
    { key: "persaingan", label: "Persaingan" },
    { key: "rekor", label: "Rekor" },
    { key: "ramai", label: "Ramai/Sepi" },
    { key: "cuaca", label: "Cuaca" },
    { key: "event", label: "Event" },
    { key: "ulangtahun", label: "Ulang Tahun" },
  ];

  const CATEGORY_BY_TYPE = {
    rank_top3: "persaingan",
    overtake: "persaingan",
    record_server: "rekor",
    record_issg: "rekor",
    milestone_up: "rekor",
    weather_first_rain: "cuaca",
    weather_rare: "cuaca",
    clock_change: "cuaca",
    birthday: "ulangtahun",
    event_on: "event",
    slogan_trend: "event",
    engine_move: "event",
    badge_earned: "event",
    new_listing: "event",
  };

  const DEFAULT_LEVELS = {
    weather_first_rain: "UPDATE",
    weather_rare: "UPDATE",
    clock_change: "UPDATE",
    birthday: "RECAP",
    event_on: "UPDATE",
    slogan_trend: "RECAP",
    engine_move: "FLASH",
    badge_earned: "UPDATE",
  };

  const state = {
    events: [],
    profile: null,
    seriesById: new Map(),
    totalByTs: new Map(),
    serverMap: new Map(),
    mode: "home",
    chip: "all",
    query: "",
    visible: PAGE_SIZE,
    detailId: null,
    visitedAt: 0,
    newCount: 0,
    loadedAt: 0,
    loading: false,
    bound: false,
    pendingOpenId: null,
  };

  function fnv1a(text) {
    const input = String(text == null ? "" : text);
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  function makeId(seed) {
    return `n${fnv1a(seed).toString(36)}`;
  }

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function intFmt(value) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n).toLocaleString("id-ID") : "0";
  }

  function round1(value) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
  }

  function wibParts(ts) {
    const d = new Date((Number(ts || 0) + 7 * 3600) * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      dayKey: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
      hourKey: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}`,
      hourLabel: `${pad(d.getUTCHours())}.00 WIB`,
      timeLabel: `${pad(d.getUTCHours())}.${pad(d.getUTCMinutes())} WIB`,
    };
  }

  function parseCsvLine(line) {
    const out = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        out.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  function parseCsvLite(text) {
    const lines = String(text || "").split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2) return [];
    const header = parseCsvLine(lines[0]).map((v) => v.trim());
    const idx = {};
    header.forEach((name, i) => {
      idx[name] = i;
    });
    const rows = [];
    for (let i = 1; i < lines.length; i += 1) {
      const cols = parseCsvLine(lines[i]);
      const timestamp = Number(cols[idx.timestamp]);
      const onlinePlayers = Number(cols[idx.onlinePlayers]);
      if (!Number.isFinite(timestamp) || !Number.isFinite(onlinePlayers)) continue;
      rows.push({
        timestamp,
        ip: cols[idx.ip] || "",
        port: Number(cols[idx.port]) || 0,
        hostname: cols[idx.hostname] || "",
        gamemode: cols[idx.gamemode] || "",
        mapname: cols[idx.mapname] || "",
        onlinePlayers,
        maxplayers: Number(cols[idx.maxplayers]) || 0,
        worldtime: idx.worldtime != null ? cols[idx.worldtime] || "" : "",
        weather: idx.weather != null ? cols[idx.weather] || "" : "",
        availability: idx.online != null ? Number(cols[idx.online]) : 1,
      });
    }
    return rows;
  }

  function parseWorldtimeHour(value) {
    const m = String(value == null ? "" : value).match(/^(\d{1,2})/);
    if (!m) return null;
    const h = Number(m[1]);
    return Number.isInteger(h) && h >= 0 && h <= 23 ? h : null;
  }

  function circularHourDiff(a, b) {
    const d = Math.abs(a - b) % 24;
    return Math.min(d, 24 - d);
  }

  // ---------- Pure data builder ----------

  function buildSeries(rows) {
    const seriesById = new Map();
    const totalByTs = new Map();
    const sorted = (rows || []).slice().sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
    sorted.forEach((row) => {
      const id = `${row.ip}:${Number(row.port) || 0}`;
      const t = Number(row.timestamp);
      const value = Number(row.onlinePlayers) || 0;
      if (!seriesById.has(id)) seriesById.set(id, []);
      seriesById.get(id).push({
        t,
        value,
        max: Number(row.maxplayers) || 0,
        online: row.availability === 0 || row.online === 0 ? 0 : 1,
        weather: row.weather == null ? "" : String(row.weather),
        worldtime: row.worldtime == null ? "" : String(row.worldtime),
        hostname: row.hostname || "",
      });
      totalByTs.set(t, (totalByTs.get(t) || 0) + value);
    });
    seriesById.forEach((list) => list.sort((a, b) => a.t - b.t));
    return { seriesById, totalByTs };
  }

  function valueAround(series, t) {
    if (!series || !series.length) return { before: null, after: null, point: null, prev: null };
    let index = -1;
    for (let i = 0; i < series.length; i += 1) {
      if (series[i].t <= t) index = i;
      else break;
    }
    if (index < 0) index = 0;
    const point = series[index];
    const prev = index > 0 ? series[index - 1] : null;
    return { before: prev ? prev.value : null, after: point ? point.value : null, point, prev };
  }

  function categoryOf(type) {
    return CATEGORY_BY_TYPE[type] || "ramai";
  }

  function normalizeLevel(type, level) {
    return level || (DEFAULT_LEVELS[type] || "UPDATE");
  }

  function eventSeed(ev) {
    return `${ev.type}|${ev.serverId || "issg"}|${ev.t}|${ev.text}`;
  }

  function finalizeEvent(raw, context) {
    const ev = { ...raw };
    ev.level = normalizeLevel(ev.type, ev.level);
    ev.category = categoryOf(ev.type);
    ev.id = makeId(eventSeed(ev));
    if (ev.t == null) ev.t = context.latestTs || context.now;
    const serverInfo = ev.serverId ? context.serverMap.get(ev.serverId) : null;
    ev.serverName = ev.serverName || (serverInfo && serverInfo.hostname) || "";
    ev.serverCode = ev.serverCode || (serverInfo && serverInfo.code) || "";
    if (ev.before == null && ev.after == null) {
      if (ev.serverId) {
        const near = valueAround(context.seriesById.get(ev.serverId), ev.t);
        ev.before = near.before;
        ev.after = near.after;
        ev.point = near.point;
      } else {
        const totalSeries = context.totalSeries;
        const near = valueAround(totalSeries, ev.t);
        ev.before = near.before;
        ev.after = near.after;
        ev.point = near.point;
      }
    }
    const sizeBase = Math.max(Number(ev.after) || 0, Number(ev.before) || 0, 1);
    ev.size = sizeBase;
    ev.score = computeImportance(ev);
    return ev;
  }

  function computeImportance(ev) {
    const levelWeight = ev.level === "FLASH" ? 3 : ev.level === "RECAP" ? 1 : 2;
    const before = Number(ev.before);
    const after = Number(ev.after);
    let pct = 0;
    if (Number.isFinite(before) && Number.isFinite(after) && after !== before) {
      const base = Math.max(before, 1);
      pct = Math.abs(after - before) / base * 100;
    }
    const magnitude = 1 + Math.min(4, pct / 25) + Math.min(2, Math.abs((Number.isFinite(after) ? after : 0) - (Number.isFinite(before) ? before : 0)) / 80);
    const size = 1 + Math.log10(Math.max(1, Number(ev.size) || 1)) * 1.8;
    const importance = levelWeight * magnitude * size;
    return Math.round(importance * 100) / 100;
  }

  function buildEventsFromData(options) {
    const rows = Array.isArray(options && options.rows) ? options.rows : [];
    const profile = options && options.profile ? options.profile : null;
    const baseEvents = Array.isArray(options && options.baseEvents) ? options.baseEvents : [];
    const nowSeconds = Number(options && options.nowSeconds) || Math.floor(Date.now() / 1000);
    const { seriesById, totalByTs } = buildSeries(rows);
    const totalSeries = Array.from(totalByTs.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([t, value]) => ({ t, value }));
    const latestTs = totalSeries.length ? totalSeries[totalSeries.length - 1].t : nowSeconds;
    const serverMap = new Map();
    ((profile && profile.servers) || []).forEach((server) => serverMap.set(server.id, server));
    rows.forEach((row) => {
      const id = `${row.ip}:${Number(row.port) || 0}`;
      if (!serverMap.has(id)) {
        serverMap.set(id, {
          id,
          hostname: row.hostname || id,
          gamemode: row.gamemode || "",
          code: "",
        });
      }
    });
    const context = { seriesById, totalSeries, serverMap, latestTs, now: nowSeconds };
    const events = [];
    const seenIds = new Set();
    const push = (raw) => {
      let ev = finalizeEvent(raw, context);
      let suffix = 1;
      while (seenIds.has(ev.id)) {
        suffix += 1;
        ev = { ...ev, id: makeId(`${eventSeed(raw)}|${suffix}`) };
      }
      seenIds.add(ev.id);
      events.push(ev);
    };

    // 1) Event dasar dari mesin world.js (kalau tersedia di browser).
    baseEvents.forEach((raw) => {
      if (!raw || !raw.type || raw.t == null) return;
      push({
        type: raw.type,
        serverId: raw.serverId || null,
        t: Number(raw.t),
        text: raw.text || raw.type,
        level: raw.level,
        repeat: raw.repeat || 1,
      });
    });

    // 2) Cuaca + jam kota dari deret 24 jam.
    seriesById.forEach((series, serverId) => {
      const server = serverMap.get(serverId) || {};
      const weatherByDay = new Map();
      let currentWeather = null;
      let lastWeather = null;
      let hadDrySample = false;
      let clockDay = "";
      let prevWorld = null;
      series.forEach((point) => {
        const day = wibParts(point.t).dayKey;
        const wx = point.weather === null || point.weather === undefined ? "" : String(point.weather).trim();
        if (wx !== "") {
          if (skyCategory(wx) === "badai") {
            if (!weatherByDay.has(day)) weatherByDay.set(day, {});
            const slot = weatherByDay.get(day);
            if (currentWeather !== "rain" && hadDrySample && point.value >= 10) {
              slot.firstRain = slot.firstRain || point;
            }
            currentWeather = "rain";
          } else {
            if (currentWeather !== "dry" && currentWeather !== null) hadDrySample = true;
            if (currentWeather === null) hadDrySample = true;
            currentWeather = "dry";
          }
          if (isRareSky(wx) && point.value >= 10 && lastWeather !== wx) {
            if (!weatherByDay.has(day)) weatherByDay.set(day, {});
            const slot = weatherByDay.get(day);
            if (!slot.rare) slot.rare = { ...point, wx };
          }
          lastWeather = wx;
        }

        const worldHour = parseWorldtimeHour(point.worldtime);
        if (worldHour !== null) {
          if (prevWorld !== null && point.value >= 10) {
            const jump = circularHourDiff(worldHour, prevWorld.hour);
            const wDay = wibParts(point.t).dayKey;
            if (jump >= 4 && clockDay !== wDay) {
              clockDay = wDay;
              push({
                type: "clock_change",
                serverId,
                t: point.t,
                text: `Jam kota ${server.hostname || serverId} lompat dari ${prevWorld.label} ke ${point.worldtime}`,
                level: "UPDATE",
                before: prevWorld.value,
                after: point.value,
              });
            }
          }
          prevWorld = { hour: worldHour, label: point.worldtime || `${worldHour}:00`, value: point.value };
        }
      });

      // Anti-spam: maksimal 1 berita cuaca per server per hari. Utamakan cuaca langka.
      weatherByDay.forEach((slot, day) => {
        const pick = slot.rare
          ? {
              type: "weather_rare",
              point: slot.rare,
              text: `Cuaca langka (ID ${slot.rare.wx}) terekam di ${server.hostname || serverId}`,
            }
          : slot.firstRain
            ? {
                type: "weather_first_rain",
                point: slot.firstRain,
                text: `Akhirnya hujan juga di ${server.hostname || serverId}`,
              }
            : null;
        if (!pick) return;
        const near = valueAround(series, pick.point.t);
        push({
          type: pick.type,
          serverId,
          t: pick.point.t,
          text: pick.text,
          level: "UPDATE",
          before: near.before,
          after: near.after,
        });
      });
    });

    // 3) Profil server: ulang tahun, event, slogan, pindah mesin, lencana.
    const tagCounts = new Map();
    ((profile && profile.servers) || []).forEach((server) => {
      const id = server.id;
      const name = server.hostname || id;
      const latestNear = valueAround(seriesById.get(id), latestTs);
      const lastValue = latestNear.after;

      // Ulang tahun terdaftar (tanggal daftar, bukan tanggal berdiri).
      if (server.createdAtTs) {
        const created = wibParts(server.createdAtTs);
        const today = wibParts(nowSeconds);
        if (created.month === today.month && created.day === today.day && today.year > created.year) {
          push({
            type: "birthday",
            serverId: id,
            t: latestTs,
            text: `${name} genap ${today.year - created.year} tahun terdaftar hari ini`,
            level: "RECAP",
            before: lastValue,
            after: lastValue,
          });
        }
      }

      // Event/promo dari hostname.
      const names = Array.isArray(server.names) ? server.names : [];
      const latestName = names.length ? names[names.length - 1] : null;
      const eventRe = /\b(event|christmas|xmas|winter|musim dingin|exp|open beta|new era|season)\b/i;
      if (latestName && eventRe.test(latestName.name || "")) {
        const nameTs = Number(latestName.ts) || 0;
        const withinWindow = nameTs >= nowSeconds - 36 * 3600 && nameTs <= nowSeconds + 300;
        if (withinWindow) {
          const match = String(latestName.name).match(eventRe);
          push({
            type: "event_on",
            serverId: id,
            t: Math.min(nameTs, latestTs),
            text: `${name} pasang tema ${match ? match[0] : "event"}`,
            level: "UPDATE",
            before: null,
            after: lastValue,
          });
        }
      }

      // Hashtag slogan.
      const hostText = String(server.hostname || "");
      const tags = hostText.match(/#[A-Za-z0-9_]+/g) || [];
      const uniqueTags = Array.from(new Set(tags.map((tag) => tag.toLowerCase())));
      uniqueTags.forEach((tag) => {
        if (!tagCounts.has(tag)) tagCounts.set(tag, { tag, servers: [] });
        tagCounts.get(tag).servers.push(server);
      });

      // Pindah mesin (butuh riwayat versi dari collector).
      const versions = Array.isArray(server.versions) ? server.versions : [];
      if (versions.length >= 2) {
        const last = versions[versions.length - 1];
        const prev = versions[versions.length - 2];
        const isOmp = (v) => /omp|open\.mp/i.test(String(v && v.version ? v.version : ""));
        const ts = Number(last.ts) || 0;
        if (ts >= nowSeconds - 24 * 3600 && !isOmp(prev.version) && isOmp(last.version)) {
          push({
            type: "engine_move",
            serverId: id,
            t: Math.min(ts, latestTs),
            text: `${name} pindah mesin dari ${prev.version} ke ${last.version}`,
            level: "FLASH",
            before: lastValue,
            after: lastValue,
          });
        }
      }

      // Lencana yang benar-benar memenuhi syarat saat ini.
      const nowInfo = server.now || {};
      if (nowInfo && Number(nowInfo.maxplayers) > 0 && Number(nowInfo.onlinePlayers) >= Number(nowInfo.maxplayers) && Number(nowInfo.onlinePlayers) >= 10) {
        push({
          type: "badge_earned",
          serverId: id,
          t: latestTs,
          text: `Lencana Full House terbuka untuk ${name} (${nowInfo.onlinePlayers}/${nowInfo.maxplayers})`,
          level: "UPDATE",
          before: null,
          after: lastValue,
        });
      }
      const ageDays = server.createdAtTs ? Math.floor((nowSeconds - server.createdAtTs) / 86400) : null;
      if (ageDays !== null && ageDays >= 0 && ageDays < 30 && Number(nowInfo.onlinePlayers) >= 50) {
        push({
          type: "badge_earned",
          serverId: id,
          t: latestTs,
          text: `Pendatang Panas: ${name} baru ${ageDays} hari dan sudah ${nowInfo.onlinePlayers} pemain`,
          level: "UPDATE",
          before: null,
          after: lastValue,
        });
      }
    });

    // Tren slogan: hashtag dipakai >= 2 server.
    tagCounts.forEach((info) => {
      if (info.servers.length >= 2) {
        push({
          type: "slogan_trend",
          serverId: null,
          t: latestTs,
          text: `${info.tag} dipakai ${info.servers.length} server sekaligus`,
          level: "RECAP",
          before: null,
          after: totalSeries.length ? totalSeries[totalSeries.length - 1].value : null,
        });
      }
    });

    return { events, seriesById, totalByTs, totalSeries, latestTs, serverMap };
  }

  function categoryLabel(key) {
    const found = CHIPS.find((c) => c.key === key);
    return found ? found.label : key;
  }

  function buildDetailText(ev) {
    const parts = [];
    const first = String(ev.text || "").trim();
    if (first) parts.push(/[.!?]$/.test(first) ? first : `${first}.`);
    const before = Number(ev.before);
    const after = Number(ev.after);
    if (Number.isFinite(before) && Number.isFinite(after) && after !== before) {
      const diff = after - before;
      const sign = diff > 0 ? "+" : "";
      parts.push(`Angka pemain bergerak dari ${intFmt(before)} ke ${intFmt(after)} (${sign}${intFmt(diff)}).`);
    } else if (Number.isFinite(after)) {
      parts.push(`Posisi terakhir tercatat ${intFmt(after)} pemain.`);
    }
    parts.push("Ini catatan dari data 24 jam terakhir, bukan vonis sebab-akibat.");
    return parts.slice(0, 3).join(" ");
  }

  function buildKoran(events, profile, nowSeconds) {
    const now = Number(nowSeconds) || Math.floor(Date.now() / 1000);
    const wib = wibParts(now);
    const edition = `${wib.dayKey} · ${wib.hour < 12 ? "Pagi 07.00 WIB" : "Malam 21.00 WIB"}`;
    const sorted = (events || []).slice().sort((a, b) => (b.score || 0) - (a.score || 0) || b.t - a.t);
    const headline = sorted[0] || null;
    const items = sorted.slice(1, 4);
    const latest = profile && profile.latest ? profile.latest : null;
    let forecast = "Belum tersedia: data cuaca masih dikumpulin.";
    if (latest && latest.serverCount) {
      const dry = Math.max(0, Math.min(100, 100 - round1(latest.rainPlayerShare || 0)));
      forecast = `${dry}% pemain tidak kehujanan. Hujan cuma di ${intFmt(latest.rainServers || 0)} server (${intFmt(latest.rainPlayers || 0)} pemain).`;
    }
    const birthdays = [];
    ((profile && profile.servers) || []).forEach((server) => {
      if (!server.createdAtTs) return;
      const c = wibParts(server.createdAtTs);
      const base = Date.UTC(wib.year, c.month - 1, c.day) / 1000;
      let dayTs = base;
      if (dayTs < Date.UTC(wib.year, wib.month - 1, wib.day) / 1000) {
        dayTs = Date.UTC(wib.year + 1, c.month - 1, c.day) / 1000;
      }
      const days = Math.round((Date.UTC(wib.year, wib.month - 1, wib.day) / 1000 - dayTs) / 86400);
      if (days >= 0 && days <= 14) {
        birthdays.push({
          name: server.hostname,
          age: dayTs === base ? wib.year - c.year : wib.year + 1 - c.year,
          days: Math.abs(days),
        });
      }
    });
    birthdays.sort((a, b) => a.days - b.days);
    const radarRe = /\b(event|christmas|xmas|winter|musim dingin|exp|open beta|new era|season)\b/i;
    const radar = ((profile && profile.servers) || [])
      .filter((server) => radarRe.test(String(server.hostname || "")))
      .map((server) => server.hostname);
    const waLines = [
      `KORAN SA-MP — ${edition}`,
      headline ? `HEADLINE: ${headline.text}` : "Belum ada berita menonjol.",
      ...items.map((item, i) => `${i + 1}. ${item.text}`),
      `Prakiraan ISSG: ${forecast}`,
      birthdays.length
        ? `Ulang tahun: ${birthdays.map((b) => `${b.name} (${b.days === 0 ? "hari ini" : `${b.days} hari lagi`})`).join("; ")}`
        : "Ulang tahun: tidak ada dalam 14 hari ke depan.",
      radar.length ? `Radar event: ${radar.join("; ")}` : "Radar event: belum ada tema event terdeteksi.",
      "Sumber: ISSG / sa-mp.co.id",
    ];
    return {
      edition,
      headline,
      items,
      forecast,
      birthdays: birthdays.slice(0, 5),
      radar: radar.slice(0, 6),
      waText: waLines.join("\n"),
    };
  }

  // ---------- Browser UI ----------

  function byId(id) {
    return typeof document !== "undefined" ? document.getElementById(id) : null;
  }

  function copyText(text) {
    try {
      if (typeof window !== "undefined" && window.SampWorld && typeof window.SampWorld.copyTextToClipboard === "function") {
        return window.SampWorld.copyTextToClipboard(text);
      }
    } catch (error) {
      // fallback
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    } catch (error) {
      // fallback
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    } catch (error) {
      // diamkan
    }
    return Promise.resolve();
  }

  function readLastVisit() {
    try {
      const raw = localStorage.getItem(LAST_VISIT_KEY);
      const value = Number(raw);
      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch (error) {
      return 0;
    }
  }

  function writeLastVisit(ts) {
    try {
      localStorage.setItem(LAST_VISIT_KEY, String(ts));
    } catch (error) {
      // localStorage bisa diblokir
    }
  }

  function setHash(hash) {
    try {
      if (location.hash !== hash) history.replaceState(null, "", hash);
    } catch (error) {
      location.hash = hash;
    }
  }

  function modeEvents() {
    let list = state.events.slice();
    if (state.mode === "mine") {
      let mineId = "";
      try {
        if (window.SampMine && typeof window.SampMine.getServerId === "function") mineId = window.SampMine.getServerId();
      } catch (error) {
        mineId = "";
      }
      list = mineId ? list.filter((ev) => ev.serverId === mineId) : [];
    }
    if (state.chip && state.chip !== "all") {
      list = list.filter((ev) => ev.category === state.chip);
    }
    const query = String(state.query || "").trim().toLowerCase();
    if (query) {
      list = list.filter((ev) => {
        const hay = `${ev.text || ""} ${ev.serverName || ""} ${ev.serverCode || ""} ${ev.type || ""}`.toLowerCase();
        return hay.includes(query);
      });
    }
    if (state.mode === "home") {
      list.sort((a, b) => (b.score || 0) - (a.score || 0) || b.t - a.t);
    } else {
      list.sort((a, b) => b.t - a.t || (b.score || 0) - (a.score || 0));
    }
    return list;
  }

  function renderChips() {
    const box = byId("newsv2Chips");
    if (!box) return;
    box.innerHTML = CHIPS.map(
      (chip) =>
        `<button type="button" class="newsv2-chip${state.chip === chip.key ? " is-active" : ""}" data-news-chip="${chip.key}" aria-pressed="${state.chip === chip.key}">${esc(chip.label)}</button>`
    ).join("");
  }

  function renderList() {
    const listEl = byId("newsv2List");
    const moreBtn = byId("newsv2More");
    if (!listEl) return;
    const filtered = modeEvents();
    if (!filtered.length) {
      const mineNote =
        state.mode === "mine"
          ? "Pilih server gue dulu di tab ISSG supaya berita server itu muncul di sini."
          : "Belum ada berita yang cocok. Coba hapus filter atau cari kata lain.";
      listEl.innerHTML = `<p class="world-empty">${esc(mineNote)}</p>`;
      if (moreBtn) moreBtn.hidden = true;
      return;
    }
    const visible = filtered.slice(0, state.visible);
    let html = "";
    let lastHour = "";
    visible.forEach((ev) => {
      const wib = wibParts(ev.t);
      if (wib.hourKey !== lastHour) {
        lastHour = wib.hourKey;
        html += `<div class="newsv2-hour">${esc(wib.hourLabel)} · ${esc(wib.dayKey)}</div>`;
      }
      const isNew = state.visitedAt > 0 && ev.t > state.visitedAt;
      const delta =
        Number.isFinite(Number(ev.before)) && Number.isFinite(Number(ev.after)) && Number(ev.before) !== Number(ev.after)
          ? `<span>${intFmt(ev.before)}→${intFmt(ev.after)}</span>`
          : "";
      html += `<button type="button" class="newsv2-item${isNew ? " is-new" : ""}${state.detailId === ev.id ? " is-active" : ""}" data-news-id="${esc(ev.id)}">
        <span class="newsv2-item-text">${isNew ? '<span class="newsv2-new">BARU</span> ' : ""}<b>${esc(ev.text)}</b>
          <span class="newsv2-item-meta"><span>${esc(categoryLabel(ev.category))}</span>${ev.serverName ? `<span>${esc(ev.serverCode || ev.serverName)}</span>` : "<span>ISSG</span>"}${delta}</span>
        </span>
        <span class="newsv2-item-time">${esc(wib.timeLabel)}</span>
      </button>`;
    });
    listEl.innerHTML = html;
    if (moreBtn) {
      moreBtn.hidden = visible.length >= filtered.length;
      moreBtn.textContent = `Muat 20 lagi (${Math.max(0, filtered.length - visible.length)} tersisa)`;
    }
    const sinceEl = byId("newsv2Since");
    if (sinceEl) {
      const stamp = state.events.length ? wibParts(state.events[state.events.length - 1].t).timeLabel : "-";
      sinceEl.textContent = !state.visitedAt
        ? `${state.events.length} berita dalam 24 jam terakhir · data 24 jam sendiri (terbaru ${stamp})`
        : state.newCount > 0
          ? `${state.newCount} berita baru sejak kunjungan terakhirmu · data 24 jam sendiri (terbaru ${stamp})`
          : `Data 24 jam sendiri · ${state.events.length} berita (terbaru ${stamp})`;
    }
  }

  function drawMiniChart(canvas, ev) {
    if (!canvas) return;
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width || 600;
    const H = canvas.height || 220;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(2,6,23,0.35)";
    ctx.fillRect(0, 0, W, H);
    const series = ev.serverId
      ? state.seriesById.get(ev.serverId) || []
      : Array.from(state.totalByTs.entries()).sort((a, b) => a[0] - b[0]).map(([t, value]) => ({ t, value }));
    const points = series.filter((p) => p.t >= ev.t - 2 * 3600 && p.t <= ev.t + 2 * 3600);
    if (points.length < 2) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "20px sans-serif";
      ctx.fillText("Data di sekitar momen ini belum cukup.", 20, H / 2);
      return;
    }
    const values = points.map((p) => Number(p.value) || 0);
    const min = Math.min(...values);
    const max = Math.max(...values, min + 1);
    const padX = 16;
    const padY = 18;
    const x = (t) => padX + ((t - (ev.t - 7200)) / 14400) * (W - padX * 2);
    const y = (v) => H - padY - ((v - min) / (max - min)) * (H - padY * 2);
    ctx.strokeStyle = "rgba(148,163,184,0.25)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i += 1) {
      const gy = padY + (i / 3) * (H - padY * 2);
      ctx.beginPath();
      ctx.moveTo(padX, gy);
      ctx.lineTo(W - padX, gy);
      ctx.stroke();
    }
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    points.forEach((p, i) => {
      const px = x(p.t);
      const py = y(Number(p.value) || 0);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.strokeStyle = "rgba(248,250,252,0.6)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x(ev.t), padY);
    ctx.lineTo(x(ev.t), H - padY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "16px sans-serif";
    ctx.fillText("−2 jam", padX, H - 2);
    const rightLabel = "+2 jam";
    ctx.fillText(rightLabel, W - padX - ctx.measureText(rightLabel).width, H - 2);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(String(intFmt(values[values.length - 1])), padX, padY + 14);
  }

  function findServerById(id) {
    if (!id) return null;
    if (state.profile && Array.isArray(state.profile.servers)) {
      const found = state.profile.servers.find((server) => server.id === id);
      if (found) return found;
    }
    try {
      if (typeof state !== "undefined" && state.servers) {
        return state.servers.find((server) => server.id === id) || null;
      }
    } catch (error) {
      // abaikan
    }
    return null;
  }

  function otherEventsFor(ev) {
    if (!ev.serverId) return [];
    return state.events
      .filter((other) => other.id !== ev.id && other.serverId === ev.serverId)
      .sort((a, b) => b.t - a.t)
      .slice(0, 5);
  }

  function renderDetail() {
    const panel = byId("newsv2Detail");
    const layout = document.querySelector(".newsv2-layout");
    if (!panel) return;
    const ev = state.events.find((item) => item.id === state.detailId);
    if (!ev) {
      panel.hidden = true;
      panel.innerHTML = "";
      if (layout) layout.classList.remove("has-detail");
      return;
    }
    if (layout) layout.classList.add("has-detail");
    panel.hidden = false;
    const before = Number.isFinite(Number(ev.before)) ? intFmt(ev.before) : "—";
    const after = Number.isFinite(Number(ev.after)) ? intFmt(ev.after) : "—";
    const others = otherEventsFor(ev);
    const pinned = Boolean(ev.serverId && typeof window !== "undefined" && typeof window.isServerPinned === "function" && window.isServerPinned(ev.serverId));
    const server = findServerById(ev.serverId);
    const code = ev.serverCode || (server && server.code) || "";
    panel.innerHTML = `
      <div class="newsv2-detail-head">
        <span class="panel-label">${esc(categoryLabel(ev.category))} · ${esc(wibParts(ev.t).timeLabel)}</span>
        <button type="button" class="action-button" data-news-close aria-label="Tutup detail">Tutup</button>
      </div>
      <h3>${esc(ev.text)}</h3>
      <p>${esc(buildDetailText(ev))}</p>
      <div class="newsv2-detail-nums"><span>${esc(before)}</span><b>→</b><span>${esc(after)}</span>
        <span class="meta-note">${ev.serverName ? `${esc(code || "")} ${esc(ev.serverName)}` : "ISSG"}</span></div>
      <canvas id="newsv2MiniChart" width="600" height="220" aria-label="Grafik mini dua jam sebelum dan sesudah momen"></canvas>
      ${others.length ? `<div class="newsv2-other"><span class="panel-label">BERITA LAIN SERVER INI</span>${others.map((o) => `<button type="button" data-news-id="${esc(o.id)}">${esc(wibParts(o.t).timeLabel)} · ${esc(o.text)}</button>`).join("")}</div>` : ""}
      <div class="newsv2-detail-actions">
        ${ev.serverId ? `<button type="button" class="action-button" data-news-action="passport">Buka paspor</button>
        <button type="button" class="action-button" data-news-action="duel">Adu</button>` : ""}
        <button type="button" class="action-button" data-news-action="copy">Salin</button>
        ${ev.serverId ? `<button type="button" class="action-button" data-news-action="follow">${pinned ? "Diikuti ✓" : "Ikuti server"}</button>` : ""}
        <button type="button" class="action-button" data-news-action="replay">Putar momen ini</button>
      </div>`;
    drawMiniChart(byId("newsv2MiniChart"), ev);
  }

  function openEvent(id, forceNewsTab) {
    const ev = state.events.find((item) => item.id === id);
    if (!ev) {
      state.pendingOpenId = id;
      return;
    }
    state.pendingOpenId = null;
    state.detailId = id;
    if (forceNewsTab !== false) {
      try {
        if (window.SampTerminal && typeof window.SampTerminal.setActiveCommand === "function") {
          window.SampTerminal.setActiveCommand("news", { hash: false });
        }
      } catch (error) {
        // abaikan
      }
      setHash(`#n=${id}`);
    }
    renderList();
    renderDetail();
    const panel = byId("newsv2Detail");
    if (panel && typeof panel.scrollIntoView === "function" && forceNewsTab === "scroll") {
      try {
        panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } catch (error) {
        panel.scrollIntoView();
      }
    }
  }

  function closeDetail() {
    if (!state.detailId) return;
    state.detailId = null;
    if (String(location.hash || "").startsWith("#n=")) setHash("#f3");
    renderList();
    renderDetail();
  }

  function playMoment(ev) {
    try {
      if (window.SampTerminal && typeof window.SampTerminal.setActiveCommand === "function") {
        window.SampTerminal.setActiveCommand("issg", { hash: false });
      }
      const extra = byId("issgExtra");
      if (extra) extra.open = true;
      if (window.SampWorld && typeof window.SampWorld.jumpToTimestamp === "function") {
        window.SampWorld.jumpToTimestamp(ev.t);
      }
      setHash("#f1");
      const panel = byId("worldPanel");
      if (panel && typeof panel.scrollIntoView === "function") {
        try {
          panel.scrollIntoView({ behavior: "smooth", block: "start" });
        } catch (error) {
          panel.scrollIntoView();
        }
      }
    } catch (error) {
      // abaikan
    }
  }

  function duelWith(ev) {
    if (!ev.serverId) return;
    try {
      if (window.SampTerminal && typeof window.SampTerminal.setActiveCommand === "function") {
        window.SampTerminal.setActiveCommand("vs");
      }
      const selectA = byId("compareSelectA");
      const selectB = byId("compareSelectB");
      const mineId = (() => {
        try {
          return window.SampMine && window.SampMine.getServerId ? window.SampMine.getServerId() : "";
        } catch (error) {
          return "";
        }
      })();
      let opponent = mineId && mineId !== ev.serverId ? mineId : "";
      if (!opponent) {
        const others = Array.from(state.totalByTs.keys()).length
          ? []
          : [];
        const servers = (state.profile && state.profile.servers) || [];
        const sorted = servers.slice().sort((a, b) => (b.now ? b.now.onlinePlayers : 0) - (a.now ? a.now.onlinePlayers : 0));
        const friend = sorted.find((s) => s.id !== ev.serverId);
        opponent = friend ? friend.id : "";
      }
      if (selectA) {
        selectA.value = ev.serverId;
        selectA.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (selectB && opponent) {
        selectB.value = opponent;
        selectB.dispatchEvent(new Event("change", { bubbles: true }));
      }
    } catch (error) {
      // abaikan
    }
  }

  function renderTopNews() {
    const body = byId("issgTopNewsBody");
    if (!body) return;
    const top = state.events
      .slice()
      .sort((a, b) => (b.score || 0) - (a.score || 0) || b.t - a.t)
      .slice(0, 3);
    if (!top.length) {
      body.innerHTML = '<p class="world-empty">Belum ada berita 24 jam yang menonjol.</p>';
      return;
    }
    body.innerHTML = top
      .map(
        (ev, index) => `<button type="button" class="topnews-item" data-topnews-id="${esc(ev.id)}">
          <span class="topnews-rank">#${index + 1}</span>
          <span class="topnews-text"><b>${esc(ev.text)}</b></span>
          <span class="topnews-meta">${esc(categoryLabel(ev.category))} · ${esc(wibParts(ev.t).timeLabel)}</span>
        </button>`
      )
      .join("");
  }

  function renderKoranUI() {
    const editionEl = byId("koranEdition");
    const bodyEl = byId("koranBody");
    if (!bodyEl) return;
    const koran = buildKoran(state.events, state.profile, Math.floor(Date.now() / 1000));
    if (editionEl) editionEl.textContent = koran.edition;
    bodyEl.innerHTML = `
      <div class="koran-edition-line">
        ${koran.headline ? `<h3 class="koran-headline">${esc(koran.headline.text)}</h3>` : '<p class="world-empty">Belum ada headline.</p>'}
      </div>
      <ol class="koran-list">${koran.items.map((item) => `<li>${esc(item.text)}</li>`).join("") || "<li>Berita lain masih dikumpulin.</li>"}</ol>
      <div class="koran-grid">
        <div class="koran-box"><strong>Prakiraan ISSG</strong><p>${esc(koran.forecast)}</p></div>
        <div class="koran-box"><strong>Ulang Tahun</strong><p>${esc(koran.birthdays.length ? koran.birthdays.map((b) => `${b.name}${b.days === 0 ? " (hari ini)" : ` (${b.days} hari lagi)`}`).join("; ") : "Belum ada ulang tahun dalam 14 hari ke depan.")}</p></div>
        <div class="koran-box"><strong>Radar Event</strong><p>${esc(koran.radar.length ? koran.radar.join("; ") : "Belum ada tema event terdeteksi di hostname.")}</p></div>
        <div class="koran-box"><strong>Grup WA</strong><p><button type="button" class="action-button" id="koranCopyBtn">Salin koran untuk WA</button></p></div>
      </div>`;
    const copyBtn = byId("koranCopyBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        copyText(koran.waText);
        copyBtn.textContent = "Tersalin ✓";
        setTimeout(() => {
          copyBtn.textContent = "Salin koran untuk WA";
        }, 1600);
      });
    }
  }

  function usingWorldBaseEvents() {
    try {
      if (typeof parseCsv !== "function" || typeof buildSnapshotState !== "function") return [];
      if (!window.SampWorld || !window.SampWorld._internals) return [];
      return state.rawSnapshots || [];
    } catch (error) {
      return [];
    }
  }

  function loadData() {
    if (state.loading) return Promise.resolve();
    state.loading = true;
    const csvPromise = fetch(DATA_URL, { cache: "no-store" })
      .then((res) => (res.ok ? res.text() : ""))
      .catch(() => "");
    const profilePromise = fetch(PROFILE_URL, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);
    return Promise.all([csvPromise, profilePromise])
      .then(([csvText, profile]) => {
        let rows = [];
        try {
          rows = typeof parseCsv === "function" ? parseCsv(csvText) : parseCsvLite(csvText);
        } catch (error) {
          rows = parseCsvLite(csvText);
        }
        state.profile = profile && profile.success ? profile : null;
        let baseEvents = [];
        try {
          if (window.SampWorld && window.SampWorld._internals && rows.length) {
            const snapshots = buildSnapshotState(rows.map((row) => ({ ...row, timestamp: row.timestamp })));
            const model = window.SampWorld._internals.buildWorldModel("24h", snapshots);
            baseEvents = (model && model.events) || [];
          }
        } catch (error) {
          baseEvents = [];
        }
        const built = buildEventsFromData({
          rows,
          profile: state.profile,
          baseEvents,
          nowSeconds: Math.floor(Date.now() / 1000),
        });
        state.events = built.events;
        state.seriesById = built.seriesById;
        state.totalByTs = built.totalByTs;
        state.loadedAt = Date.now();
        if (state.pendingOpenId) {
          const pending = state.pendingOpenId;
          state.pendingOpenId = null;
          openEvent(pending, true);
        }
        renderChips();
        renderList();
        renderDetail();
        renderTopNews();
        renderKoranUI();
        try {
          window.dispatchEvent(new CustomEvent("samp:newswire-updated"));
        } catch (error) {
          // CustomEvent tidak tersedia
        }
      })
      .catch(() => {
        const listEl = byId("newsv2List");
        if (listEl) listEl.innerHTML = '<p class="world-empty">Berita belum bisa dimuat. Coba lagi sebentar lagi.</p>';
      })
      .finally(() => {
        state.loading = false;
      });
  }

  function applyHash() {
    const hash = String(location.hash || "").replace(/^#/, "");
    if (!hash.toLowerCase().startsWith("n=")) return false;
    const id = decodeURIComponent(hash.slice(2));
    if (!id) return true;
    try {
      if (window.SampTerminal && typeof window.SampTerminal.setActiveCommand === "function") {
        window.SampTerminal.setActiveCommand("news", { hash: false });
      }
    } catch (error) {
      // abaikan
    }
    openEvent(id, false);
    return true;
  }

  function bind() {
    if (state.bound || typeof document === "undefined") return;
    state.bound = true;
    const modes = document.querySelector(".newsv2-modes");
    if (modes) {
      modes.addEventListener("click", (event) => {
        const btn = event.target.closest("[data-news-mode]");
        if (!btn) return;
        state.mode = btn.dataset.newsMode || "home";
        state.visible = PAGE_SIZE;
        modes.querySelectorAll("[data-news-mode]").forEach((el) => {
          const on = el.dataset.newsMode === state.mode;
          el.classList.toggle("is-active", on);
          el.setAttribute("aria-selected", on ? "true" : "false");
        });
        renderList();
      });
    }
    const chips = byId("newsv2Chips");
    if (chips) {
      chips.addEventListener("click", (event) => {
        const chip = event.target.closest("[data-news-chip]");
        if (!chip) return;
        state.chip = chip.dataset.newsChip || "all";
        state.visible = PAGE_SIZE;
        renderChips();
        renderList();
      });
    }
    const search = byId("newsv2Search");
    if (search) {
      search.addEventListener("input", () => {
        state.query = search.value || "";
        state.visible = PAGE_SIZE;
        renderList();
      });
    }
    const more = byId("newsv2More");
    if (more) {
      more.addEventListener("click", () => {
        state.visible += PAGE_SIZE;
        renderList();
      });
    }
    const listEl = byId("newsv2List");
    const onClickEvent = (event) => {
      const item = event.target.closest("[data-news-id]");
      if (!item) return;
      openEvent(item.dataset.newsId, true);
      const panel = byId("newsv2Detail");
      if (panel && window.innerWidth <= 900) {
        try {
          panel.scrollIntoView({ behavior: "smooth", block: "end" });
        } catch (error) {
          // abaikan
        }
      }
    };
    if (listEl) listEl.addEventListener("click", onClickEvent);
    const detail = byId("newsv2Detail");
    if (detail) {
      detail.addEventListener("click", (event) => {
        if (event.target.closest("[data-news-close]")) {
          closeDetail();
          return;
        }
        const other = event.target.closest("[data-news-id]");
        if (other) {
          openEvent(other.dataset.newsId, true);
          return;
        }
        const action = event.target.closest("[data-news-action]");
        if (!action) return;
        const ev = state.events.find((item) => item.id === state.detailId);
        if (!ev) return;
        const kind = action.dataset.newsAction;
        if (kind === "passport" && ev.serverId) {
          try {
            if (window.SampPassport && typeof window.SampPassport.open === "function") window.SampPassport.open(ev.serverId);
            else location.hash = `#s=${ev.serverId}`;
          } catch (error) {
            location.hash = `#s=${ev.serverId}`;
          }
        } else if (kind === "duel") {
          duelWith(ev);
        } else if (kind === "copy") {
          const line = `${ev.text} — ${buildDetailText(ev)} ${location.origin}/#n=${ev.id}`;
          copyText(line);
          action.textContent = "Tersalin ✓";
          setTimeout(() => {
            action.textContent = "Salin";
          }, 1600);
        } else if (kind === "follow" && ev.serverId) {
          try {
            if (typeof window.togglePinnedServer === "function") {
              window.togglePinnedServer(ev.serverId);
              const nowPinned = typeof window.isServerPinned === "function" && window.isServerPinned(ev.serverId);
              action.textContent = nowPinned ? "Diikuti ✓" : "Ikuti server";
            }
          } catch (error) {
            // abaikan
          }
        } else if (kind === "replay") {
          playMoment(ev);
        }
      });
    }
    const topBody = byId("issgTopNewsBody");
    if (topBody) {
      topBody.addEventListener("click", (event) => {
        const item = event.target.closest("[data-topnews-id]");
        if (item) openEvent(item.dataset.topnewsId, true);
      });
    }
    const topMore = byId("issgTopNewsMore");
    if (topMore) {
      topMore.addEventListener("click", () => {
        if (window.SampTerminal && window.SampTerminal.setActiveCommand) window.SampTerminal.setActiveCommand("news");
      });
    }
    window.addEventListener("hashchange", () => {
      if (String(location.hash || "").startsWith("#n=")) {
        if (!applyHash()) loadData();
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeDetail();
    });
  }

  function init() {
    if (typeof document === "undefined") return;
    bind();
    renderChips();
    state.visitedAt = readLastVisit();
    const marker = Math.floor(Date.now() / 1000);
    // Jangan timpa kunjungan sebelumnya sebelum berita selesai dihitung.
    loadData().then(() => {
      state.newCount = state.events.filter((ev) => state.visitedAt > 0 && ev.t > state.visitedAt).length;
      renderList();
      writeLastVisit(marker);
      applyHash();
    });
  }

  const api = {
    CHIPS,
    buildSeries,
    categoryOf,
    computeImportance,
    buildEventsFromData,
    buildDetailText,
    buildKoran,
    parseCsvLite,
    wibParts,
    openEvent,
    closeDetail,
    onShow() {
      if (!state.loadedAt || Date.now() - state.loadedAt > 120000) loadData();
      else {
        renderList();
        renderDetail();
      }
    },
    onWorldModel() {
      // Data 24 jam newswire diambil sendiri; hook ini hanya supaya refresh terasa.
      if (state.loadedAt && Date.now() - state.loadedAt > 120000) loadData();
    },
    applyHash,
    getState: () => state,
    renderKoran: renderKoranUI,
    renderTopNews,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SampNewswire = api;

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
