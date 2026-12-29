/* ISSG Newswire v2 + Koran SA-MP — selalu pakai data 24 jam sendiri. */
(function (root) {
  "use strict";

  const DATA_URL = "/api/data.csv?range=24h";
  const PROFILE_URL = "/api/profile";
  const LAST_VISIT_KEY = "samp.newswire.lastVisitTs";
  const PAGE_SIZE = 20;
  const Sky = root.SampSky || (typeof require === "function" ? require("./sky.js") : null);
  const Story = root.SampStory || (typeof require === "function" ? require("./story.js") : null);
  const ServerCode = root.SampServerCode || (typeof require === "function" ? require("./server-code.js") : null);
  const WEATHER_PRIORITY = ["doom_start", "sand_start", "storm_start", "fog_start", "odd_start", "storm_end", "sky_back"];
  const TYPE_WEIGHT = { clock_change: 0.35, sky_back: 0.6, storm_start: 0.9, storm_end: 0.9, sand_start: 0.9, fog_start: 0.9, odd_start: 0.9, doom_start: 0.9 };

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
    storm_start: "cuaca",
    storm_end: "cuaca",
    sand_start: "cuaca",
    fog_start: "cuaca",
    odd_start: "cuaca",
    doom_start: "cuaca",
    sky_back: "cuaca",
    clock_change: "cuaca",
    birthday: "ulangtahun",
    event_on: "event",
    slogan_trend: "event",
    engine_move: "event",
    badge_earned: "event",
    new_listing: "event",
  };

  const DEFAULT_LEVELS = {
    storm_start: "UPDATE",
    storm_end: "UPDATE",
    sand_start: "FLASH",
    fog_start: "UPDATE",
    odd_start: "UPDATE",
    doom_start: "FLASH",
    sky_back: "RECAP",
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
    rows: [],
    dayStory: null,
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

  function skyInfo(value) {
    if (!Sky || typeof Sky.info !== "function") return null;
    return Sky.info(value);
  }

  function skyName(value) {
    const item = skyInfo(value);
    return item ? item.nama : null;
  }

  function shortServerCode(server, serverId) {
    if (server && server.code) return String(server.code);
    if (ServerCode && typeof ServerCode.uniqueCodeFor === "function") {
      try {
        return ServerCode.uniqueCodeFor(server || {}, new Set());
      } catch (error) {
        // fallback di bawah
      }
    }
    const name = String((server && server.hostname) || serverId || "Server");
    const first = name.replace(/\[[^\]]*\]/g, " ").trim().split(/[\s|:#/\\-]+/).filter(Boolean)[0] || "Server";
    return first.slice(0, 6).toUpperCase();
  }

  function jamWibText(ts) {
    const p = wibParts(ts);
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(p.hour)}.${pad(p.minute)}`;
  }

  function formatDuration(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    if (!total) return "0 mnt";
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    if (days > 0) return hours > 0 ? `${days} hari ${hours} jam` : `${days} hari`;
    if (hours > 0) return minutes > 0 ? `${hours} jam ${minutes} mnt` : `${hours} jam`;
    return `${Math.max(1, minutes)} mnt`;
  }

  function formatRata(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "";
    return (Math.round(n * 10) / 10).toLocaleString("id-ID", { maximumFractionDigits: 1 });
  }

  function ensureSentence(text) {
    const value = String(text == null ? "" : text).trim();
    if (!value) return "";
    return /[.!?]$/.test(value) ? value : `${value}.`;
  }

  function gameHourLabel(point) {
    if (!point || !point.worldtime) return "";
    if (Sky && typeof Sky.parseHour === "function") {
      const parsed = Sky.parseHour(point.worldtime);
      if (parsed) return parsed;
    }
    return "";
  }

  function wibSlot(ts) {
    if (!Sky || typeof Sky.slot !== "function") return null;
    return Sky.slot(wibParts(ts).hour);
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

  function seriesStats(series) {
    if (!Array.isArray(series) || !series.length) return { avg: null, span: 0 };
    let sum = 0;
    let count = 0;
    series.forEach((point) => {
      if (point.online === 0) return;
      const value = Number(point.value);
      if (Number.isFinite(value)) {
        sum += value;
        count += 1;
      }
    });
    const first = series[0];
    const last = series[series.length - 1];
    const span = Math.max(0, Number(last.t) - Number(first.t));
    return { avg: count > 0 ? sum / count : null, span };
  }

  function finalizeEvent(raw, context) {
    const ev = { ...raw };
    if (ev.t == null) ev.t = context.latestTs || context.now;
    ev.level = normalizeLevel(ev.type, ev.level);
    ev.category = categoryOf(ev.type);
    const serverInfo = ev.serverId ? context.serverMap.get(ev.serverId) : null;
    ev.serverName = ev.serverName || (serverInfo && serverInfo.hostname) || "";
    ev.hostname = ev.hostname || ev.serverName || "";
    ev.serverCode = ev.serverCode || shortServerCode(serverInfo || { id: ev.serverId, hostname: ev.hostname }, ev.serverId);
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
    if (ev.text) {
      let title = String(ev.text);
      const longNames = [ev.hostname, ev.serverName, serverInfo && serverInfo.hostname]
        .filter((name) => typeof name === "string" && name.length > ev.serverCode.length)
        .sort((a, b) => b.length - a.length);
      const seen = new Set();
      longNames.forEach((name) => {
        if (!name || seen.has(name)) return;
        seen.add(name);
        title = title.split(name).join(ev.serverCode);
        if (name.length > 32) {
          title = title.split(`${name.slice(0, 31)}…`).join(ev.serverCode);
        }
      });
      ev.text = title;
    }
    const sizeBase = Math.max(Number(ev.after) || 0, Number(ev.before) || 0, 1);
    ev.size = sizeBase;

    // Susun lede / konteks / catatan dari bank story.js.
    const meta = ev.meta && typeof ev.meta === "object" ? ev.meta : {};
    const series = ev.serverId ? context.seriesById.get(ev.serverId) || [] : context.totalSeries;
    let point = ev.point || null;
    if (!point && series.length) point = valueAround(series, ev.t).point;
    const afterNumber = Number(ev.after);
    const beforeNumber = Number(ev.before);
    const pNow = Number.isFinite(afterNumber) ? afterNumber : point ? Number(point.value) : null;
    const diff = Number.isFinite(afterNumber) && Number.isFinite(beforeNumber) ? Math.abs(afterNumber - beforeNumber) : null;
    const slotWib = wibSlot(ev.t);
    const gameJam = gameHourLabel(point) || meta.jam || "";
    const langit = meta.langit || (point && point.weather ? skyName(point.weather) : "");
    const seed = `${ev.type}|${ev.serverId || "issg"}|${ev.t}|${ev.serverCode}`;
    const data = {
      s: ev.serverCode,
      nama: ev.hostname || ev.serverName || ev.serverCode,
      p: Number.isFinite(pNow) ? intFmt(pNow) : "",
      from: Number.isFinite(beforeNumber) ? intFmt(beforeNumber) : "",
      d: diff !== null ? intFmt(diff) : "",
      jamWib: jamWibText(ev.t),
      jam: gameJam,
      langit,
      durasi: meta.durasi || "",
      ukuran: Number.isFinite(pNow) && pNow > 0 && Sky && typeof Sky.ukuran === "function" ? Sky.ukuran(pNow) || "" : "",
      other: meta.other || "",
      rank: meta.rank !== undefined && meta.rank !== null ? String(meta.rank) : "",
      dari: meta.dari || "",
      ke: meta.ke || "",
      id: meta.id !== undefined && meta.id !== null ? String(meta.id) : point && point.weather ? String(point.weather).trim() : "",
    };
    const facts = {
      type: ev.type,
      waktu: slotWib || undefined,
      p: Number.isFinite(pNow) ? pNow : undefined,
      keringLama: Boolean(meta.keringLama),
    };
    let lede = null;
    let konteks = null;
    let note = null;
    if (Story) {
      if (typeof Story.renderLede === "function") lede = Story.renderLede(facts, data, seed);
      if (typeof Story.renderNote === "function") note = Story.renderNote(facts, data, seed);
      const stats = seriesStats(series);
      if (stats.avg !== null && stats.avg >= 5 && stats.span >= 6 * 3600 && Number.isFinite(pNow)) {
        const vs = ((pNow - stats.avg) / stats.avg) * 100;
        const rataText = formatRata(stats.avg);
        if (rataText && Number.isFinite(vs) && typeof Story.renderKonteks === "function") {
          konteks = Story.renderKonteks({ vs }, { rata: rataText }, seed);
        }
      }
    }
    ev.lede = meta.lede || lede || null;
    ev.konteks = meta.konteks || konteks || null;
    ev.note = meta.note || note || null;
    ev.meta = { ...meta };
    ev.id = makeId(eventSeed(ev));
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
    const weight = TYPE_WEIGHT[ev.type] !== undefined ? TYPE_WEIGHT[ev.type] : 1;
    const importance = levelWeight * magnitude * size * weight;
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
      const server = serverMap.get(serverId) || { id: serverId };
      const code = shortServerCode(server, serverId);
      const weatherByDay = new Map();
      const clockCandidates = [];
      let clockDay = "";
      let prevWeather = null;
      let prevWorld = null;
      let drySince = null;
      let stormStart = null;
      let rareStart = null;
      let rawClockJumps = 0;

      series.forEach((point) => {
        const wxRaw = point.weather === null || point.weather === undefined ? "" : String(point.weather).trim();
        const gapFromPrev = prevWeather ? point.t - prevWeather.t : null;

        // Data bolong > 60 menit: bukan perbandingan, mulai catatan baru.
        if (gapFromPrev !== null && gapFromPrev > 3600) {
          drySince = null;
          stormStart = null;
          rareStart = null;
        }

        if (wxRaw !== "") {
          const info = skyInfo(wxRaw);
          const cat = info ? info.kategori : null;
          const wxKey = info && info.id !== null && info.id !== undefined ? String(info.id) : wxRaw;
          const normalCat = cat === "cerah" || cat === "berasap" || cat === "mendung" || cat === "panas";
          const rareCat = cat === "pasir" || cat === "kabut" || cat === "luar" || cat === "kiamat";
          const oddCat = cat === "interior" || cat === "luar";

          if (prevWeather && gapFromPrev !== null && gapFromPrev > 0 && gapFromPrev <= 3600 && prevWeather.wxKey !== wxKey) {
            const prevCat = prevWeather.cat;
            const prevRare = prevCat === "pasir" || prevCat === "kabut" || prevCat === "luar" || prevCat === "kiamat";
            const prevOdd = prevCat === "interior" || prevCat === "luar";
            const day = wibParts(point.t).dayKey;
            const addCandidate = (type, extra) => {
              if (!(Number(point.value) >= 5)) return;
              if (!weatherByDay.has(day)) weatherByDay.set(day, []);
              weatherByDay.get(day).push({ type, point, meta: { ...extra } });
            };
            if (cat === "kiamat" && prevCat !== "kiamat") addCandidate("doom_start", { kat: cat });
            if (cat === "pasir" && prevCat !== "pasir") addCandidate("sand_start", { kat: cat });
            if (cat === "badai" && prevCat !== "badai") {
              const dryDuration = drySince !== null ? point.t - drySince : null;
              const keringLama = dryDuration !== null && dryDuration >= 12 * 3600;
              addCandidate("storm_start", {
                kat: cat,
                keringLama,
                durasi: keringLama ? formatDuration(dryDuration) : "",
              });
            }
            if (cat !== "badai" && prevCat === "badai") {
              const dur = stormStart !== null ? point.t - stormStart : null;
              addCandidate("storm_end", { kat: cat, durasi: dur !== null ? formatDuration(dur) : "" });
            }
            if (cat === "kabut" && prevCat !== "kabut") addCandidate("fog_start", { kat: cat });
            if (oddCat && !prevOdd) addCandidate("odd_start", { kat: cat });
            if (normalCat && prevRare) {
              const dur = rareStart !== null ? point.t - rareStart : null;
              addCandidate("sky_back", { kat: cat, durasi: dur !== null ? formatDuration(dur) : "" });
            }
          }

          // Perbarui jejak kering/badai/langka.
          if (cat === "badai") {
            if (stormStart === null) stormStart = point.t;
            drySince = null;
          } else if (prevWeather && prevWeather.cat === "badai") {
            stormStart = null;
            drySince = normalCat ? point.t : null;
          } else {
            stormStart = null;
            if (normalCat) {
              if (drySince === null) drySince = point.t;
            } else {
              drySince = null;
            }
          }
          const isRareNow = rareCat || cat === "interior";
          if (isRareNow) {
            if (rareStart === null) rareStart = point.t;
          } else {
            rareStart = null;
          }
          prevWeather = { t: point.t, wxKey, cat };
        }

        const worldHour = parseWorldtimeHour(point.worldtime);
        if (worldHour !== null) {
          if (prevWorld && point.t - prevWorld.t > 0 && point.t - prevWorld.t <= 3600) {
            const jump = circularHourDiff(worldHour, prevWorld.hour);
            if (jump >= 4) {
              rawClockJumps += 1;
              if (point.value >= 10) {
                const wDay = wibParts(point.t).dayKey;
                if (clockDay !== wDay) {
                  clockDay = wDay;
                  clockCandidates.push({ point, prevWorld });
                }
              }
            }
          }
          prevWorld = {
            hour: worldHour,
            t: point.t,
            label: gameHourLabel(point) || `${String(worldHour).padStart(2, "0")}.00`,
            value: point.value,
          };
        }
      });

      // Server yang jamnya lompat >= 3 kali dalam 24 jam: jamnya memang jalan cepat, bukan berita.
      if (rawClockJumps < 3) {
        clockCandidates.forEach(({ point, prevWorld }) => {
          const dari = prevWorld.label;
          const ke = gameHourLabel(point) || `${String(parseWorldtimeHour(point.worldtime)).padStart(2, "0")}.00`;
          push({
            type: "clock_change",
            serverId,
            t: point.t,
            text: `Jam kota ${code} lompat dari ${dari} ke ${ke}`,
            level: "UPDATE",
            meta: { dari, ke },
            before: prevWorld.value,
            after: point.value,
          });
        });
      }

      // Anti-spam: maksimal 1 berita cuaca per server per hari, sesuai prioritas jenis.
      weatherByDay.forEach((list) => {
        if (!list.length) return;
        list.sort((a, b) => {
          const pa = WEATHER_PRIORITY.indexOf(a.type);
          const pb = WEATHER_PRIORITY.indexOf(b.type);
          return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb) || a.point.t - b.point.t;
        });
        const pick = list[0];
        const info = skyInfo(pick.point.weather);
        const langit = info ? info.nama : null;
        if (!langit) return;
        const meta = { ...pick.meta, langit, id: info.id !== null && info.id !== undefined ? info.id : null };
        const seed = `${pick.type}|${serverId}|${pick.point.t}|${code}`;
        let text = Story && typeof Story.renderNews === "function"
          ? Story.renderNews(pick.type, { s: code, langit, id: meta.id !== null ? String(meta.id) : "" }, seed)
          : null;
        if (!text) {
          const fallback = {
            storm_start: `Badai datang ke ${code}`,
            storm_end: `Badai di ${code} reda`,
            sand_start: `Badai pasir menelan ${code}`,
            fog_start: `Kabut turun di ${code}`,
            odd_start: `Langit ganjil di ${code}`,
            doom_start: `Kiamat kecil di ${code}`,
            sky_back: `Langit ${code} normal lagi`,
          };
          text = fallback[pick.type] || `${code}: ${pick.type}`;
        }
        push({ type: pick.type, serverId, t: pick.point.t, text, level: null, meta });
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
    if (!ev) return "";
    const parts = [];
    if (ev.text) parts.push(ensureSentence(ev.text));
    if (ev.lede) parts.push(ensureSentence(ev.lede));
    if (ev.konteks) parts.push(ensureSentence(ev.konteks));
    if (ev.note) parts.push(ensureSentence(ev.note));
    if (ev.hostname) parts.push(`Server: ${ev.hostname}.`);
    return parts.join(" ");
  }

  // ---------- Cerita hari ini (total pemain 24 jam) ----------

  function totalPointsFromRows(rows, nowSeconds) {
    const byTs = new Map();
    const from = nowSeconds - 24 * 3600;
    const to = nowSeconds + 300;
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      if (!row) return;
      const t = Number(row.timestamp);
      if (!(t > 0) || t < from || t > to) return;
      const val = Math.max(0, Number(row.onlinePlayers) || 0);
      byTs.set(t, (byTs.get(t) || 0) + val);
    });
    return Array.from(byTs.entries())
      .map(([t, value]) => ({ t, value }))
      .sort((a, b) => a.t - b.t);
  }

  function buildDayStory(rows, nowSeconds) {
    const now = Number(nowSeconds) || Math.floor(Date.now() / 1000);
    const points = totalPointsFromRows(rows, now);
    // Jam terekam = jumlah jam (UTC) yang punya minimal satu sampel dalam 24 jam terakhir.
    const recordedBuckets = new Set();
    points.forEach((p) => recordedBuckets.add(Math.floor(p.t / 3600)));
    const recordedHours = Math.min(24, recordedBuckets.size);
    if (recordedHours < 20) {
      const have = Math.max(0, Math.min(19, recordedHours));
      return {
        ready: false,
        hours: recordedHours,
        needHours: 20,
        parts: {},
        sentences: [],
        text: `Lagi dikumpulin (${have}/20 jam).`,
        brief: `Lagi dikumpulin (${have}/20 jam).`,
      };
    }
    const spanHours = points.length >= 2 ? (points[points.length - 1].t - points[0].t) / 3600 : 0;
    const minPoint = points.reduce((min, p) => (p.value < min.value ? p : min), points[0]);
    const maxPoint = points.reduce((max, p) => (p.value > max.value ? p : max), points[0]);
    const latest = points[points.length - 1];
    const before = points.filter((p) => p.t <= latest.t - 3600).pop() || points[0];
    let arah = "datar";
    if (before.value > 0) {
      const change = ((latest.value - before.value) / before.value) * 100;
      if (change >= 3) arah = "naik";
      else if (change <= -3) arah = "turun";
    } else if (latest.value > 0) {
      arah = "naik";
    }

    // Kenaikan terbesar dalam 1 jam: rata-rata total per jam WIB.
    const buckets = new Map();
    points.forEach((p) => {
      const key = Math.floor((p.t + 7 * 3600) / 3600);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(p.value);
    });
    const hourKeys = Array.from(buckets.keys()).sort((a, b) => a - b);
    const hourAvgs = hourKeys.map((key) => {
      const list = buckets.get(key);
      return { key, avg: list.reduce((s, v) => s + v, 0) / list.length, hour: ((key % 24) + 24) % 24 };
    });
    let bestRise = null;
    let peakAvg = null;
    hourAvgs.forEach((item) => {
      if (!peakAvg || item.avg > peakAvg.avg) peakAvg = item;
    });
    const hourText = (hour) => `${String(hour).padStart(2, "0")}.00`;
    if (hourAvgs.length >= 2) {
      for (let i = 1; i < hourAvgs.length; i += 1) {
        // Hanya bandingkan jam yang bersebelahan (tanpa lompatan data).
        if (hourAvgs[i].key - hourAvgs[i - 1].key !== 1) continue;
        const delta = hourAvgs[i].avg - hourAvgs[i - 1].avg;
        if (!bestRise || delta > bestRise.delta) {
          bestRise = { delta, jamWib: hourText(hourAvgs[i].hour) };
        }
      }
    }
    if (!bestRise || !(bestRise.delta > 0)) {
      bestRise = { delta: 0, jamWib: hourText(peakAvg ? peakAvg.hour : 0) };
    }

    const seedBase = `day|${latest.t}|${Math.round(latest.value)}|${points.length}`;
    const renderPart = (part, facts, data) => {
      if (!Story || typeof Story.renderDay !== "function") return null;
      const text = Story.renderDay(facts, data, `${seedBase}|${part}`);
      return text ? String(text).trim() : null;
    };
    const ukuranOf = (n) => (Sky && typeof Sky.ukuran === "function" ? Sky.ukuran(n) || "" : "");
    const slotOf = (ts) => (Sky && typeof Sky.slot === "function" ? Sky.slot(wibParts(ts).hour) : undefined);
    const buka = renderPart(
      "buka",
      { part: "buka", waktu: slotOf(minPoint.t), p: minPoint.value },
      { jamWib: jamWibText(minPoint.t), p: intFmt(minPoint.value) }
    );
    const naik = renderPart(
      "naik",
      { part: "naik" },
      { jamWib: bestRise.jamWib, d: intFmt(Math.round(bestRise.delta)) }
    );
    const puncak = renderPart(
      "puncak",
      { part: "puncak", waktu: slotOf(maxPoint.t), p: maxPoint.value },
      { jamWib: jamWibText(maxPoint.t), p: intFmt(maxPoint.value), ukuran: ukuranOf(maxPoint.value) }
    );
    const kini = renderPart(
      "kini",
      { part: "kini", arah },
      { p: intFmt(latest.value) }
    );
    const parts = { buka, naik, puncak, kini };
    const sentences = [buka, naik, puncak, kini].filter(Boolean);
    const briefParts = [puncak, kini].filter(Boolean);
    return {
      ready: true,
      hours: recordedHours,
      spanHours,
      needHours: 20,
      parts,
      sentences,
      text: sentences.join(" "),
      brief: (briefParts.length ? briefParts : sentences).join(" "),
      totals: { min: minPoint.value, max: maxPoint.value, now: latest.value, arah },
    };
  }

  // ---------- Ringkasan langit untuk Koran (STATION_RULES) ----------

  function countsByCategory(profile) {
    const counts = new Map();
    const add = (key, servers, players) => {
      if (!key) return;
      const info = { key, servers: 0, players: 0, grad: "", label: key };
      if (Sky && typeof Sky.info === "function") {
        const label = categoryLabelOf(key);
        info.label = label;
      }
      if (!counts.has(key)) counts.set(key, info);
      const g = counts.get(key);
      g.servers += Number(servers) || 0;
      g.players += Number(players) || 0;
    };
    const latest = profile && profile.latest ? profile.latest : null;
    const weatherMap = latest && latest.weather && typeof latest.weather === "object" ? latest.weather : null;
    if (weatherMap && Object.keys(weatherMap).length) {
      Object.keys(weatherMap).forEach((rawId) => {
        const item = weatherMap[rawId] || {};
        const info = skyInfo(rawId);
        if (!info) return;
        add(info.kategori, item.servers, item.players);
      });
    } else {
      ((profile && profile.servers) || []).forEach((server) => {
        const now = server && server.now ? server.now : null;
        if (!now) return;
        const info = skyInfo(now.weather);
        if (!info) return;
        add(info.kategori, 1, Number(now.onlinePlayers) || 0);
      });
    }
    return counts;
  }

  function categoryLabelOf(key) {
    const labels = {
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
    return labels[key] || key || "Langit";
  }

  function stationSummary(profile) {
    const counts = countsByCategory(profile);
    const latest = profile && profile.latest ? profile.latest : null;
    let totalServers = 0;
    let totalPlayers = 0;
    counts.forEach((item) => {
      totalServers += item.servers;
      totalPlayers += item.players;
    });
    const badai = counts.get("badai") || { servers: 0, players: 0 };
    const badaiShare = totalPlayers > 0 ? (badai.players / totalPlayers) * 100 : null;
    let dryPct = badaiShare === null ? null : Math.max(0, Math.min(100, 100 - badaiShare));
    if (dryPct === null && latest && latest.totalPlayers > 0) {
      const rainPlayers = Number(latest.rainPlayers) || 0;
      dryPct = Math.max(0, Math.min(100, 100 - (rainPlayers / Number(latest.totalPlayers)) * 100));
    }
    const merged = new Map();
    counts.forEach((item, key) => {
      const group = key === "interior" ? "luar" : key;
      if (!merged.has(group)) merged.set(group, { key: group, label: categoryLabelOf(group), servers: 0, players: 0 });
      const g = merged.get(group);
      g.servers += item.servers;
      g.players += item.players;
    });
    const priority = ["kiamat", "pasir", "badai", "kabut", "luar"];
    const present = priority.filter((key) => merged.has(key) && merged.get(key).servers > 0);
    const sentences = [];
    if (!present.length) {
      const cerah = counts.get("cerah") || { players: 0 };
      const text = Story && typeof Story.renderStation === "function"
        ? Story.renderStation({ ada: "tenang", p: 0 }, { cerahP: intFmt(cerah.players), srv: "0", p: "0", s: "" }, `station|tenang|${totalServers}|${totalPlayers}`)
        : null;
      sentences.push(text || "Siaran langit: aman. Tidak ada server yang disetel badai, pasir, atau kabut saat ini.");
    } else {
      present.slice(0, 3).forEach((key) => {
        const group = merged.get(key);
        // Server teramai di kategori ini (dari daftar server, kalau ada).
        let busiest = null;
        ((profile && profile.servers) || []).forEach((server) => {
          const now = server && server.now ? server.now : null;
          if (!now) return;
          const info = skyInfo(now.weather);
          if (!info) return;
          const cat = info.kategori === "interior" ? "luar" : info.kategori;
          if (cat !== key) return;
          const players = Number(now.onlinePlayers) || 0;
          if (!busiest || players > busiest.players) {
            busiest = {
              players,
              code: server.code || shortServerCode(server, server.id),
            };
          }
        });
        const facts = { ada: key, p: group.players };
        const data = {
          srv: intFmt(group.servers),
          p: intFmt(group.players),
          s: busiest ? busiest.code : "",
          cerahP: intFmt((counts.get("cerah") || { players: 0 }).players),
        };
        const text = Story && typeof Story.renderStation === "function"
          ? Story.renderStation(facts, data, `station|${key}|${group.servers}|${group.players}`)
          : null;
        if (text) sentences.push(text);
      });
      if (!sentences.length) sentences.push("Siaran langit: ada langit khusus di server, kalimatnya belum siap.");
    }
    return {
      sentences,
      counts: Array.from(counts.values()).sort((a, b) => b.players - a.players || b.servers - a.servers),
      merged: Array.from(merged.values()),
      present,
      totalServers,
      totalPlayers,
      badaiPlayers: badai.players,
      badaiServers: badai.servers,
      dryPct,
    };
  }

  function buildKoran(events, profile, nowSeconds, rows) {
    const now = Number(nowSeconds) || Math.floor(Date.now() / 1000);
    const wib = wibParts(now);
    const edition = `${wib.dayKey} · ${wib.hour < 12 ? "Pagi 07.00 WIB" : "Malam 21.00 WIB"}`;
    const sorted = (events || []).slice().sort((a, b) => (b.score || 0) - (a.score || 0) || b.t - a.t);
    const headline = sorted[0] || null;
    const items = [];
    const usedTypes = new Set(headline ? [headline.type] : []);
    for (let i = 1; i < sorted.length && items.length < 3; i += 1) {
      if (usedTypes.has(sorted[i].type)) continue;
      usedTypes.add(sorted[i].type);
      items.push(sorted[i]);
    }
    const latest = profile && profile.latest ? profile.latest : null;
    const station = stationSummary(profile || {});
    let forecast = "Belum tersedia: data langit masih dikumpulin.";
    let forecastPct = "";
    if (latest && (latest.serverCount || station.totalServers)) {
      forecast = station.sentences.join(" ");
      if (station.dryPct !== null && Number.isFinite(station.dryPct)) {
        const pct = Math.max(0, Math.min(100, station.dryPct));
        const digits = pct >= 99.9 && pct < 100 ? 100 : 10;
        const dryText = (Math.round(pct * digits) / digits).toLocaleString("id-ID");
        forecastPct = `${dryText}% pemain di luar badai petir`;
      }
    }
    const dayStory = rows && rows.length ? buildDayStory(rows, now) : null;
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
      `Prakiraan ISSG: ${forecast}${forecastPct ? ` (${forecastPct})` : ""}`,
      dayStory ? `Cerita hari ini: ${dayStory.brief}` : "Cerita hari ini: lagi dikumpulin.",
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
      forecastPct,
      dayStory,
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
        const hay = `${ev.text || ""} ${ev.lede || ""} ${ev.konteks || ""} ${ev.note || ""} ${ev.serverName || ""} ${ev.hostname || ""} ${ev.serverCode || ""} ${ev.type || ""}`.toLowerCase();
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
          ${ev.lede ? `<span class="newsv2-item-lede">${esc(ev.lede)}</span>` : ""}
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
    const hostname = ev.hostname || ev.serverName || (server && server.hostname) || "";
    panel.innerHTML = `
      <div class="newsv2-detail-head">
        <span class="panel-label">${esc(categoryLabel(ev.category))} · ${esc(wibParts(ev.t).timeLabel)}</span>
        <button type="button" class="action-button" data-news-close aria-label="Tutup detail">Tutup</button>
      </div>
      <h3>${esc(ev.text)}</h3>
      ${ev.lede ? `<p class="newsv2-detail-lede">${esc(ev.lede)}</p>` : ""}
      ${ev.konteks ? `<p class="newsv2-detail-konteks">${esc(ev.konteks)}</p>` : ""}
      ${ev.note ? `<p class="newsv2-detail-note">${esc(ev.note)}</p>` : ""}
      ${hostname ? `<p class="newsv2-detail-host">${esc(code ? `${code} · ` : "")}${esc(hostname)}</p>` : ""}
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
    const sorted = state.events
      .slice()
      .sort((a, b) => (b.score || 0) - (a.score || 0) || b.t - a.t);
    const top = [];
    const usedTypes = new Set();
    for (let i = 0; i < sorted.length && top.length < 3; i += 1) {
      if (usedTypes.has(sorted[i].type)) continue;
      usedTypes.add(sorted[i].type);
      top.push(sorted[i]);
    }
    if (!top.length) {
      body.innerHTML = '<p class="world-empty">Belum ada berita 24 jam yang menonjol.</p>';
      return;
    }
    body.innerHTML = top
      .map(
        (ev, index) => `<button type="button" class="topnews-item" data-topnews-id="${esc(ev.id)}">
          <span class="topnews-rank">#${index + 1}</span>
          <span class="topnews-text"><b>${esc(ev.text)}</b>${ev.lede ? `<span class="topnews-lede">${esc(ev.lede)}</span>` : ""}</span>
          <span class="topnews-meta">${esc(categoryLabel(ev.category))} · ${esc(wibParts(ev.t).timeLabel)}</span>
        </button>`
      )
      .join("");
  }

  function renderDayStoryUI() {
    const box = byId("ceritaHariIni");
    if (!box) return;
    const day = state.dayStory;
    const meta = day && day.ready ? `${Math.round(day.hours)} jam rekaman` : day ? `${Math.round(day.hours)}/20 jam rekaman` : "butuh 20 jam rekaman";
    let text = "Lagi dikumpulin (0/20 jam).";
    if (day && day.text) text = day.text;
    if (!day && state.rows && state.rows.length) {
      const built = buildDayStory(state.rows, Math.floor(Date.now() / 1000));
      state.dayStory = built;
      text = built.text;
    }
    if (!text || !String(text).trim()) text = "Lagi dikumpulin (0/20 jam).";
    const title = state.dayStory && state.dayStory.ready ? "CERITA HARI INI · 24 JAM" : "CERITA HARI INI";
    box.innerHTML = `
      <div class="world-card-head">
        <span class="panel-label">${esc(title)}</span>
        <span class="world-meta">${esc(meta)}</span>
      </div>
      <p class="day-story-text${state.dayStory && state.dayStory.ready ? "" : " is-kurang"}">${esc(text)}</p>`;
  }

  function renderKoranUI() {
    const editionEl = byId("koranEdition");
    const bodyEl = byId("koranBody");
    if (!bodyEl) return;
    const koran = buildKoran(state.events, state.profile, Math.floor(Date.now() / 1000), state.rows);
    if (editionEl) editionEl.textContent = koran.edition;
    const dayText = koran.dayStory ? koran.dayStory.brief : "Lagi dikumpulin.";
    bodyEl.innerHTML = `
      <div class="koran-edition-line">
        ${koran.headline ? `<h3 class="koran-headline">${esc(koran.headline.text)}</h3>` : '<p class="world-empty">Belum ada headline.</p>'}
      </div>
      <ol class="koran-list">${koran.items.map((item) => `<li>${esc(item.text)}</li>`).join("") || "<li>Berita lain masih dikumpulin.</li>"}</ol>
      <div class="koran-grid">
        <div class="koran-box"><strong>Prakiraan ISSG</strong><p>${esc(koran.forecast)}</p>${koran.forecastPct ? `<span class="koran-small">${esc(koran.forecastPct)}</span>` : ""}</div>
        <div class="koran-box"><strong>Cerita Hari Ini</strong><p>${esc(dayText)}</p></div>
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
        state.rows = rows;
        state.dayStory = rows.length ? buildDayStory(rows, Math.floor(Date.now() / 1000)) : null;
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
        renderDayStoryUI();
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
        const dayBox = byId("ceritaHariIni");
        if (dayBox) {
          dayBox.innerHTML =
            '<div class="world-card-head"><span class="panel-label">CERITA HARI INI</span><span class="world-meta">0/20 jam rekaman</span></div><p class="day-story-text is-kurang">Lagi dikumpulin (0/20 jam).</p>';
        }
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
          const line = `${buildDetailText(ev)} ${location.origin}/#n=${ev.id}`;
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
    buildDayStory,
    stationSummary,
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
