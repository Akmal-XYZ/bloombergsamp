/* Part 9: SERVER WATCH (F5) — radar server terbengkalai.
   Sumber v1: /api/leaderboard (gabung semua bulan di byMonth per ip:port).
   Modul ini murni untuk data; render hanya jalan kalau document tersedia. */
(function (global) {
  "use strict";

  const HOUR = 3600;
  const DAY = 86400;
  const MIN_TERBENGKALAI_HOURS = 168;
  const HILANG_SECONDS = 72 * HOUR;
  const OFFLINE_SECONDS = 1 * HOUR;
  const DEV_PATTERN = /\b(dev|develop\w*|beta|alpha|maintenance|coming soon|test)\b/i;
  const BEKAS_MIN_REC = 30;
  const BEKAS_NOW_RATIO = 0.1;

  // Urutan cek kelas (pertama cocok menang).
  const CLASS_ORDER = ["HILANG", "OFFLINE", "DEV", "TERBENGKALAI", "KOSONG", "KRITIS", "BEKAS RAMAI", "AKTIF"];
  const COMPOSITION_ORDER = ["AKTIF", "KRITIS", "KOSONG", "DEV", "TERBENGKALAI", "HILANG", "OFFLINE", "BEKAS RAMAI"];
  const CLASS_LABELS = {
    HILANG: "HILANG",
    OFFLINE: "OFFLINE",
    DEV: "DEV",
    TERBENGKALAI: "TERBENGKALAI",
    KOSONG: "KOSONG",
    KRITIS: "KRITIS",
    "BEKAS RAMAI": "BEKAS RAMAI",
    AKTIF: "AKTIF",
  };

  const intFmt = new Intl.NumberFormat("id-ID");
  const dec1Fmt = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  function toInt(value) {
    const n = Number(value);
    return Number.isFinite(n) ? intFmt.format(Math.round(n)) : "0";
  }

  function toDec1(value) {
    const n = Number(value);
    return Number.isFinite(n) ? dec1Fmt.format(n) : "0,0";
  }

  function safeNum(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback || 0;
  }

  function fmtAvg(value) {
    const n = safeNum(value, 0);
    if (n >= 100) return toInt(n);
    return toDec1(n);
  }

  function formatDuration(seconds) {
    const s = Math.max(0, safeNum(seconds, 0));
    if (s < 60) return "baru saja";
    if (s < HOUR) return `${Math.round(s / 60)} mnt`;
    if (s < DAY) {
      const h = s / HOUR;
      return h >= 10 ? `${toInt(h)} jam` : `${toDec1(h)} jam`;
    }
    const d = s / DAY;
    return d >= 10 ? `${toInt(d)} hari` : `${toDec1(d)} hari`;
  }

  function wibParts(unixSeconds) {
    const shifted = new Date((safeNum(unixSeconds, 0) + 7 * HOUR) * 1000);
    return {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth(),
      day: shifted.getUTCDate(),
      hour: shifted.getUTCHours(),
      minute: shifted.getUTCMinutes(),
    };
  }

  function wibDaypart(unixSeconds) {
    const hour = wibParts(unixSeconds).hour;
    if (hour < 5) return "subuh";
    if (hour < 11) return "pagi";
    if (hour < 15) return "siang";
    if (hour < 19) return "sore";
    return "prime";
  }

  function formatWibDate(unixSeconds) {
    const ts = safeNum(unixSeconds, 0);
    if (ts <= 0) return "belum pernah";
    try {
      if (typeof formatSnapshotTimestamp === "function") {
        return formatSnapshotTimestamp(ts);
      }
    } catch (error) {
      // lanjut ke format lokal
    }
    const parts = wibParts(ts);
    const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    return `${parts.day} ${months[parts.month]} ${String(parts.hour).padStart(2, "0")}.${String(parts.minute).padStart(2, "0")}`;
  }

  function shortName(name) {
    const text = String(name || "").trim() || "Tanpa nama";
    return text.length > 38 ? `${text.slice(0, 36)}…` : text;
  }

  function lookupMap(source, key) {
    if (!source) return undefined;
    if (typeof source.get === "function") return source.get(key);
    return source[key];
  }

  /**
   * Gabungkan SEMUA bulan di byMonth per ip:port.
   * Bulan berganti tiap 1 Januari (hitungan bulanan mulai nol lagi), jadi
   * sampel, rata-rata tertimbang, dan peak harus dijumlahkan lintas bulan.
   */
  function mergeLeaderboard(payload) {
    const byMonth = payload && payload.byMonth && typeof payload.byMonth === "object" ? payload.byMonth : {};
    const months = Object.keys(byMonth).sort();
    const merged = new Map();
    months.forEach((monthKey) => {
      const rows = Array.isArray(byMonth[monthKey]) ? byMonth[monthKey] : [];
      rows.forEach((row) => {
        if (!row || typeof row !== "object") return;
        const ip = String(row.ip || "").trim();
        const port = Number(row.port) || 0;
        const id = String(row.id || `${ip}:${port}`);
        if (!id || id === ":0") return;
        let acc = merged.get(id);
        if (!acc) {
          acc = {
            id,
            ip,
            port,
            hostname: String(row.hostname || ""),
            gamemode: String(row.gamemode || ""),
            mapname: String(row.mapname || ""),
            months: [],
            monthCount: 0,
            weightedSum: 0,
            samples: 0,
            rec: 0,
            lastSeenTs: 0,
            slot: 0,
          };
          merged.set(id, acc);
        }
        const samples = Math.max(0, safeNum(row.sampleCount, 0));
        const avg = Math.max(0, safeNum(row.avgPlayers, 0));
        const peak = Math.max(0, safeNum(row.peakPlayers, 0));
        const seen = Math.max(0, safeNum(row.lastSeenTimestamp, 0));
        const capacity = Math.max(0, safeNum(row.monthlyCapacity, 0));
        acc.weightedSum += avg * samples;
        acc.samples += samples;
        acc.rec = Math.max(acc.rec, peak);
        if (!acc.months.includes(monthKey)) {
          acc.months.push(monthKey);
          acc.monthCount += 1;
        }
        if (seen > acc.lastSeenTs) {
          acc.lastSeenTs = seen;
          acc.hostname = String(row.hostname || acc.hostname || "");
          acc.gamemode = String(row.gamemode || acc.gamemode || "");
          acc.mapname = String(row.mapname || acc.mapname || "");
          acc.ip = ip || acc.ip;
          acc.port = port || acc.port;
          acc.slot = capacity || acc.slot;
        } else if (seen === acc.lastSeenTs) {
          acc.slot = Math.max(acc.slot, capacity);
          if (!acc.hostname && row.hostname) acc.hostname = String(row.hostname);
          if (!acc.gamemode && row.gamemode) acc.gamemode = String(row.gamemode);
        }
      });
    });
    const list = Array.from(merged.values()).map((acc) => ({
      id: acc.id,
      ip: acc.ip,
      port: acc.port,
      hostname: acc.hostname || acc.id,
      gamemode: acc.gamemode,
      mapname: acc.mapname,
      months: acc.months.slice(),
      monthCount: acc.monthCount,
      samples: acc.samples,
      avg: acc.samples > 0 ? acc.weightedSum / acc.samples : 0,
      jam: acc.samples / 60,
      rec: acc.rec,
      slot: acc.slot,
      lastSeenTs: acc.lastSeenTs,
    }));
    list.sort((left, right) => left.id.localeCompare(right.id));
    return list;
  }

  function peakFromDaily(daily) {
    if (!Array.isArray(daily) || !daily.length) return null;
    let peak = 0;
    let found = false;
    daily.slice(-7).forEach((day) => {
      if (!day) return;
      const value = safeNum(day.peak, NaN);
      if (Number.isFinite(value)) {
        peak = Math.max(peak, value);
        found = true;
      }
    });
    return found ? peak : null;
  }

  /**
   * Kelas server, dicek berurutan (pertama cocok dipakai).
   * Server DEV tidak pernah dihitung TERBENGKALAI.
   */
  function classifyServer(input) {
    const rec = Math.max(0, safeNum(input.rec, 0));
    const avg = Math.max(0, safeNum(input.avg, 0));
    const jam = Math.max(0, safeNum(input.jam, 0));
    const diam = Math.max(0, safeNum(input.diam, 0));
    const nowPlayers = Math.max(0, safeNum(input.now, 0));
    const peak7d = input.peak7d === null || input.peak7d === undefined ? null : safeNum(input.peak7d, 0);
    const text = `${input.hostname || ""} ${input.gamemode || ""}`;
    if (diam >= HILANG_SECONDS) return "HILANG";
    if (diam >= OFFLINE_SECONDS) return "OFFLINE";
    if (avg < 5 && DEV_PATTERN.test(text)) return "DEV";
    const checkPeak = peak7d === null ? rec : peak7d;
    if (checkPeak <= 1 && jam >= MIN_TERBENGKALAI_HOURS) return "TERBENGKALAI";
    if (avg < 1) return "KOSONG";
    if (avg < 5) return "KRITIS";
    if (rec >= BEKAS_MIN_REC && nowPlayers <= rec * BEKAS_NOW_RATIO) return "BEKAS RAMAI";
    return "AKTIF";
  }

  function buildWatchModel(payload, options) {
    const opts = options || {};
    const now = safeNum(opts.now, 0) || safeNum(payload && payload.generatedAt, 0) || Math.floor(Date.now() / 1000);
    const currentPlayers = opts.currentPlayers || null;
    const archiveDaily = opts.archiveDaily || null;
    const merged = mergeLeaderboard(payload);
    const counts = {};
    CLASS_ORDER.forEach((key) => {
      counts[key] = 0;
    });

    const servers = merged.map((item) => {
      const daily = archiveDaily ? lookupMap(archiveDaily, item.id) : null;
      const peak7d = peakFromDaily(daily);
      const nowPlayers = Math.max(0, Math.round(safeNum(lookupMap(currentPlayers, item.id), 0)));
      const diam = Math.max(0, now - item.lastSeenTs);
      const cls = classifyServer({
        rec: item.rec,
        avg: item.avg,
        jam: item.jam,
        diam,
        now: nowPlayers,
        peak7d,
        hostname: item.hostname,
        gamemode: item.gamemode,
      });
      counts[cls] += 1;
      const peak = cls === "TERBENGKALAI" && peak7d !== null ? peak7d : item.rec;
      return {
        id: item.id,
        ip: item.ip,
        port: item.port,
        hostname: item.hostname,
        gamemode: item.gamemode,
        mapname: item.mapname,
        months: item.months,
        monthCount: item.monthCount,
        samples: item.samples,
        avg: item.avg,
        jam: item.jam,
        rec: item.rec,
        slot: item.slot,
        lastSeenTs: item.lastSeenTs,
        diam,
        now: nowPlayers,
        peak7d,
        peak,
        cls,
        daypart: wibDaypart(now),
        bekasRamai: item.rec >= BEKAS_MIN_REC && nowPlayers <= item.rec * BEKAS_NOW_RATIO,
      };
    });

    let totalSlots = 0;
    let totalPlayers = 0;
    let nearEmptyCount = 0;
    let nearEmptySlots = 0;
    let nearEmptyPlayers = 0;
    let nearEmptyFilled = 0;
    servers.forEach((server) => {
      totalSlots += server.slot;
      totalPlayers += server.now;
      if (server.avg < 1) {
        nearEmptyCount += 1;
        nearEmptySlots += server.slot;
        nearEmptyPlayers += server.now;
        if (server.rec > 0) nearEmptyFilled += 1;
      }
    });
    const total = servers.length;
    const sharePct = totalPlayers > 0 ? (nearEmptyPlayers / totalPlayers) * 100 : 0;
    const composition = COMPOSITION_ORDER.map((key) => ({
      cls: key,
      count: counts[key] || 0,
      pct: total > 0 ? ((counts[key] || 0) / total) * 100 : 0,
    }));
    const bekasRamai = servers
      .filter((server) => server.bekasRamai)
      .sort((left, right) => right.rec - right.rec || left.now - right.now || left.id.localeCompare(right.id));

    return {
      now,
      total,
      servers,
      counts,
      composition,
      totalSlots,
      totalPlayers,
      nearEmpty: {
        count: nearEmptyCount,
        slots: nearEmptySlots,
        players: nearEmptyPlayers,
        filled: nearEmptyFilled,
        neverFilled: nearEmptyCount - nearEmptyFilled,
        sharePct,
        serverSharePct: total > 0 ? (nearEmptyCount / total) * 100 : 0,
      },
      idleSlots: nearEmptySlots,
      bekasRamai,
      hasArchive: Boolean(archiveDaily),
    };
  }

  // ---------- Cerita per kelas (pakai mesin story yang ada) ----------

  function getStoryEngine() {
    if (typeof window !== "undefined" && window.SampStory) return window.SampStory;
    if (global && global.SampStory) return global.SampStory;
    return null;
  }

  function watchStoryData(server) {
    const cls = server.cls;
    const hoursRecorded = Math.max(0, server.jam);
    const daysSinceSeen = Math.max(0, server.diam / DAY);
    const hari = cls === "TERBENGKALAI" ? Math.max(1, Math.floor(hoursRecorded / 24)) : Math.max(1, Math.floor(daysSinceSeen));
    return {
      s: shortName(server.hostname),
      jam: String(Math.round(hoursRecorded)),
      hari: String(hari),
      peak: toInt(server.peak),
      avg: fmtAvg(server.avg),
      slot: toInt(server.slot),
      rec: toInt(server.rec),
      now: toInt(server.now),
      last: formatWibDate(server.lastSeenTs),
    };
  }

  function watchStoryFacts(server) {
    return {
      cls: server.cls,
      daypart: server.daypart,
      hari: Math.max(0, Number(server.jam) / 24),
      rec: safeNum(server.rec, 0),
      peak: safeNum(server.peak, 0),
      now: safeNum(server.now, 0),
    };
  }

  function renderServerStory(server, seed) {
    const engine = getStoryEngine();
    if (!engine || typeof engine.renderWatch !== "function") return "";
    try {
      return engine.renderWatch(watchStoryFacts(server), watchStoryData(server), seed || server.id) || "";
    } catch (error) {
      return "";
    }
  }

  function headlineData(model) {
    return {
      n: toInt(model.nearEmpty.count),
      total: toInt(model.total),
      slot: toInt(model.idleSlots),
      share: toDec1(model.nearEmpty.sharePct),
    };
  }

  function buildWatchHeadline(model, seed) {
    const engine = getStoryEngine();
    if (!engine || typeof engine.renderWatchHeadline !== "function" || !model || !model.total) return "";
    const ratio = model.total > 0 ? model.nearEmpty.count / model.total : 0;
    try {
      return engine.renderWatchHeadline(headlineData(model), seed || "watch", ratio) || "";
    } catch (error) {
      return "";
    }
  }

  // ---------- State ----------

  const watchState = {
    payload: null,
    model: null,
    archive: null,
    archiveDaily: null,
    archiveFetchedAt: 0,
    archiveLoading: false,
    filter: "ALL",
    sortKey: "avg",
    sortDir: 1,
    page: 1,
    query: "",
    bound: false,
    lastPayloadAt: 0,
    fetching: false,
  };

  function escapeText(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function byId(id) {
    return typeof document !== "undefined" ? document.getElementById(id) : null;
  }

  function readCurrentPlayersFromState() {
    const map = new Map();
    try {
      if (typeof state === "undefined" || !state || !Array.isArray(state.snapshots) || !state.snapshots.length) {
        return map;
      }
      const last = state.snapshots[state.snapshots.length - 1];
      (last.entries || []).forEach((row) => {
        if (!row || row.online === 0 || row.online === "0") return;
        map.set(`${row.ip}:${row.port}`, Math.max(0, Number(row.onlinePlayers) || 0));
      });
    } catch (error) {
      // biarkan kosong
    }
    return map;
  }

  function deriveArchiveDaily(archivePayload) {
    const map = new Map();
    const servers = archivePayload && Array.isArray(archivePayload.servers) ? archivePayload.servers : [];
    servers.forEach((server) => {
      if (!server) return;
      const daily = Array.isArray(server.daily7) ? server.daily7 : null;
      if (daily && daily.length && server.id) {
        map.set(server.id, daily);
      }
    });
    return map.size ? map : null;
  }

  function rebuildModel() {
    if (!watchState.payload) {
      watchState.model = null;
      return null;
    }
    watchState.model = buildWatchModel(watchState.payload, {
      now: safeNum(watchState.payload.generatedAt, 0) || Math.floor(Date.now() / 1000),
      currentPlayers: readCurrentPlayersFromState(),
      archiveDaily: watchState.archiveDaily,
    });
    return watchState.model;
  }

  function sortValue(server, key) {
    switch (key) {
      case "cls":
        return CLASS_ORDER.indexOf(server.cls);
      case "name":
        return String(server.hostname || "").toLowerCase();
      case "diam":
        return server.diam;
      case "peak":
        return server.peak;
      case "avg":
        return server.avg;
      case "slot":
        return server.slot;
      case "last":
        return server.lastSeenTs;
      default:
        return server.avg;
    }
  }

  function getFilteredServers(model) {
    if (!model) return [];
    const filter = watchState.filter;
    const query = String(watchState.query || "").trim().toLowerCase();
    const list = model.servers.filter((server) => {
      if (filter !== "ALL" && server.cls !== filter) return false;
      if (!query) return true;
      const code =
        typeof window !== "undefined" && typeof window.getServerCodeById === "function"
          ? window.getServerCodeById(server.id) || ""
          : "";
      const haystack = `${server.hostname || ""} ${server.gamemode || ""} ${server.id || ""} ${code}`.toLowerCase();
      return haystack.includes(query);
    });
    const key = watchState.sortKey;
    const dir = watchState.sortDir;
    return list.slice().sort((left, right) => {
      const a = sortValue(left, key);
      const b = sortValue(right, key);
      let diff;
      if (typeof a === "string" || typeof b === "string") {
        diff = String(a).localeCompare(String(b));
      } else {
        diff = a - b;
      }
      if (diff === 0) {
        diff = left.avg - right.avg || left.id.localeCompare(right.id);
      }
      return diff * dir;
    });
  }

  // ---------- Render ----------

  function renderSummary(model) {
    const box = byId("watchSummary");
    if (!box) return;
    if (!model || !model.total) {
      box.innerHTML = '<span class="watch-summary-text">Radar server belum siap. Ketuk untuk memuat ulang.</span>';
      return;
    }
    const headline = buildWatchHeadline(model, "summary");
    const near = model.nearEmpty;
    box.innerHTML = `
      <span class="watch-summary-kicker">SERVER WATCH</span>
      <strong class="watch-summary-headline">${escapeText(headline)}</strong>
      <span class="watch-summary-chips">
        <span class="watch-chip"><b>${toInt(near.count)}</b> nyaris kosong <i>dari ${toInt(model.total)}</i></span>
        <span class="watch-chip"><b>${toInt(model.idleSlots)}</b> slot menganggur</span>
        <span class="watch-chip"><b>${toDec1(near.sharePct)}%</b> pemain</span>
        <span class="watch-chip"><b>${toInt(model.counts.HILANG || 0)}</b> hilang dari radar</span>
      </span>
      <span class="watch-summary-cta">F5 Buka Server Watch →</span>`;
  }

  function renderBig(model) {
    const box = byId("watchBig");
    if (!box) return;
    if (!model || !model.total) {
      box.innerHTML = '<p class="world-empty">Memuat data /api/leaderboard…</p>';
      return;
    }
    const near = model.nearEmpty;
    box.innerHTML = `
      <article class="watch-big-card">
        <span class="panel-label">SERVER NYARIS KOSONG</span>
        <strong class="watch-big-value">${toInt(near.count)} <small>dari ${toInt(model.total)}</small></strong>
        <span class="watch-big-sub">avg di bawah 1 pemain · ${toDec1(near.serverSharePct)}% daftar</span>
      </article>
      <article class="watch-big-card">
        <span class="panel-label">SLOT MENANGGUR</span>
        <strong class="watch-big-value">${toInt(model.idleSlots)}</strong>
        <span class="watch-big-sub">dari ${toInt(model.totalSlots)} slot terdaftar · ${toDec1(model.totalSlots > 0 ? (model.idleSlots / model.totalSlots) * 100 : 0)}%</span>
      </article>
      <article class="watch-big-card">
        <span class="panel-label">PORSI PEMAINNYA</span>
        <strong class="watch-big-value">${toDec1(near.sharePct)}%</strong>
        <span class="watch-big-sub">${toInt(near.players)} dari ${toInt(model.totalPlayers)} pemain saat ini</span>
      </article>
      <article class="watch-big-card">
        <span class="panel-label">HILANG DARI RADAR</span>
        <strong class="watch-big-value">${toInt(model.counts.HILANG || 0)} <small>server</small></strong>
        <span class="watch-big-sub">tidak terbaca ≥ 72 jam</span>
      </article>`;
  }

  function renderComposition(model) {
    const box = byId("watchComposition");
    if (!box) return;
    if (!model || !model.total) {
      box.innerHTML = "";
      return;
    }
    const segments = model.composition
      .filter((item) => item.count > 0)
      .map((item) => {
        const key = item.cls.toLowerCase().replace(/\s+/g, "-");
        return `<span class="watch-seg watch-seg-${key}" style="width:${item.pct.toFixed(2)}%" title="${escapeText(item.cls)} ${toInt(item.count)} (${toDec1(item.pct)}%)"></span>`;
      })
      .join("");
    const legend = model.composition
      .map((item) => {
        const key = item.cls.toLowerCase().replace(/\s+/g, "-");
        return `<span class="watch-legend-item watch-legend-${key}"><i aria-hidden="true"></i>${escapeText(item.cls)} <b>${toInt(item.count)}</b> <small>${toDec1(item.pct)}%</small></span>`;
      })
      .join("");
    box.innerHTML = `<div class="watch-bar" role="img" aria-label="Komposisi ekosistem server">${segments}</div><div class="watch-legend">${legend}</div>`;
  }

  function renderFilters(model) {
    const box = byId("watchFilters");
    if (!box) return;
    if (!model || !model.total) {
      box.innerHTML = "";
      return;
    }
    const chips = [`<button type="button" class="watch-filter${watchState.filter === "ALL" ? " is-active" : ""}" data-watch-filter="ALL">SEMUA <b>${toInt(model.total)}</b></button>`];
    CLASS_ORDER.slice()
      .sort((a, b) => (model.counts[b] || 0) - (model.counts[a] || 0))
      .forEach((cls) => {
        const count = model.counts[cls] || 0;
        if (!count) return;
        const key = cls.toLowerCase().replace(/\s+/g, "-");
        chips.push(
          `<button type="button" class="watch-filter tone-${key}${watchState.filter === cls ? " is-active" : ""}" data-watch-filter="${escapeText(cls)}">${escapeText(cls)} <b>${toInt(count)}</b></button>`
        );
      });
    box.innerHTML = chips.join("");
  }

  function renderTable(model) {
    const wrap = byId("watchTableWrap");
    if (!wrap) return;
    if (!model || !model.total) {
      wrap.innerHTML = '<p class="world-empty">Menunggu data leaderboard…</p>';
      return;
    }
    const list = getFilteredServers(model);
    const columns = [
      { key: "cls", label: "KELAS" },
      { key: "name", label: "SERVER" },
      { key: "diam", label: "SUDAH BERAPA LAMA" },
      { key: "peak", label: "PEAK" },
      { key: "avg", label: "AVG" },
      { key: "slot", label: "SLOT" },
      { key: "last", label: "TERAKHIR ADA PEMAIN" },
    ];
    const head = columns
      .map((col) => {
        const active = watchState.sortKey === col.key;
        const arrow = active ? (watchState.sortDir > 0 ? " ▲" : " ▼") : "";
        return `<th scope="col"><button type="button" class="watch-sort${active ? " is-active" : ""}" data-watch-sort="${col.key}">${escapeText(col.label)}${arrow}</button></th>`;
      })
      .join("");
    const pageSize = 15;
    const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
    if (watchState.page > totalPages) watchState.page = totalPages;
    if (watchState.page < 1) watchState.page = 1;
    if (!list.length) {
      wrap.innerHTML = `<table class="watch-table"><thead><tr>${head}</tr></thead><tbody><tr><td colspan="7" class="watch-empty">Tidak ada server yang cocok.</td></tr></tbody></table>`;
      return;
    }
    const start = (watchState.page - 1) * pageSize;
    const rows = list
      .slice(start, start + pageSize)
      .map((server) => {
        const key = server.cls.toLowerCase().replace(/\s+/g, "-");
        const code =
          typeof window !== "undefined" && typeof window.getServerCodeById === "function"
            ? window.getServerCodeById(server.id) || ""
            : "";
        const story = renderServerStory(server, `${server.id}|${server.cls}`);
        return `<tr class="watch-row tone-${key}" data-watch-id="${escapeText(server.id)}" tabindex="0" title="Buka Server Intelligence">
          <td><span class="watch-badge tone-${key}">${escapeText(server.cls)}</span></td>
          <td class="watch-server-cell"><span class="watch-server-name">${escapeText(shortName(server.hostname))}</span><span class="watch-server-meta">${code ? `[${escapeText(code)}] ` : ""}${escapeText(server.gamemode || "—")} · ${toInt(server.samples)} sampel</span>${story ? `<span class="watch-server-story">${escapeText(story)}</span>` : ""}</td>
          <td><span class="watch-main">${escapeText(formatDuration(server.diam))}</span><span class="watch-sub">${toInt(server.jam)} jam rekaman</span></td>
          <td>${toInt(server.peak)}</td>
          <td>${escapeText(fmtAvg(server.avg))}</td>
          <td>${toInt(server.slot)}</td>
          <td><span class="watch-main">${escapeText(formatWibDate(server.lastSeenTs))}</span><span class="watch-sub">${toInt(server.now)} pemain sekarang</span></td>
        </tr>`;
      })
      .join("");
    const pager = `<div class="watch-pager">
      <button type="button" class="pager-button" data-watch-page="prev"${watchState.page <= 1 ? " disabled" : ""}>Previous</button>
      <span class="watch-page-info">Halaman ${toInt(watchState.page)} / ${toInt(totalPages)} · ${toInt(list.length)} server</span>
      <button type="button" class="pager-button" data-watch-page="next"${watchState.page >= totalPages ? " disabled" : ""}>Next</button>
    </div>`;
    wrap.innerHTML = `<table class="watch-table"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>${pager}`;
  }

  function renderBekas(model) {
    const box = byId("watchBekas");
    if (!box) return;
    if (!model || !model.total) {
      box.innerHTML = "";
      return;
    }
    if (!model.bekasRamai.length) {
      box.innerHTML = '<p class="world-empty">Belum ada server yang turun drastis dari record-nya.</p>';
      return;
    }
    box.innerHTML = model.bekasRamai
      .slice(0, 12)
      .map((server) => {
        const pct = server.rec > 0 ? (server.now / server.rec) * 100 : 0;
        const story = renderServerStory({ ...server, cls: "BEKAS RAMAI" }, `${server.id}|bekas`);
        return `<button type="button" class="watch-bekas-card" data-watch-id="${escapeText(server.id)}">
          <span class="watch-bekas-name">${escapeText(shortName(server.hostname))}</span>
          <span class="watch-bekas-nums"><b>${toInt(server.rec)}</b> <i>→</i> <b>${toInt(server.now)}</b></span>
          <span class="watch-bekas-bar"><span style="width:${Math.max(1, Math.min(100, pct)).toFixed(1)}%"></span></span>
          <span class="watch-bekas-sub">tinggal ${toDec1(pct)}% dari record · avg ${escapeText(fmtAvg(server.avg))}</span>
          ${story ? `<span class="watch-bekas-story">${escapeText(story)}</span>` : ""}
        </button>`;
      })
      .join("");
  }

  function render() {
    if (typeof document === "undefined") return;
    const model = watchState.model;
    renderSummary(model);
    const headlineEl = byId("watchHeadline");
    if (headlineEl) {
      headlineEl.textContent = model && model.total ? buildWatchHeadline(model, `headline|${model.total}|${model.nearEmpty.count}`) : "Memuat radar server…";
    }
    const metaEl = byId("watchMeta");
    if (metaEl) {
      metaEl.textContent = model && model.total
        ? `${toInt(model.total)} server · ${model.hasArchive ? "arsip 7 hari aktif" : "leaderboard saja"}`
        : "—";
    }
    renderBig(model);
    renderComposition(model);
    renderFilters(model);
    renderTable(model);
    renderBekas(model);
    if (global.SampWorld && global.SampWorld._internals && typeof global.SampWorld._internals.updateMapEmptyBox === "function") {
      try {
        global.SampWorld._internals.updateMapEmptyBox();
      } catch (error) {
        // biarkan
      }
    }
    if (global.SampSignals && typeof global.SampSignals.onWatchUpdate === "function") {
      try {
        global.SampSignals.onWatchUpdate();
      } catch (error) {
        // biarkan
      }
    }
  }

  // ---------- Public update / fetch ----------

  function update(payload, currentPlayersOverride) {
    if (!payload || !payload.byMonth) {
      // pertahankan data lama kalau ada
      if (!watchState.payload) render();
      return watchState.model;
    }
    watchState.payload = payload;
    watchState.lastPayloadAt = Date.now();
    if (currentPlayersOverride) {
      watchState.currentOverride = currentPlayersOverride;
    }
    rebuildModelWithOverride();
    render();
    return watchState.model;
  }

  function rebuildModelWithOverride() {
    if (!watchState.payload) {
      watchState.model = null;
      return null;
    }
    const currentPlayers = watchState.currentOverride || readCurrentPlayersFromState();
    watchState.model = buildWatchModel(watchState.payload, {
      now: safeNum(watchState.payload.generatedAt, 0) || Math.floor(Date.now() / 1000),
      currentPlayers,
      archiveDaily: watchState.archiveDaily,
    });
    return watchState.model;
  }

  async function fetchJson(url) {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) return null;
      return await response.json();
    } catch (error) {
      return null;
    }
  }

  async function refresh() {
    if (watchState.fetching) return watchState.model;
    watchState.fetching = true;
    try {
      const payload = await fetchJson("/api/leaderboard");
      if (payload && payload.byMonth) {
        watchState.payload = payload;
        watchState.lastPayloadAt = Date.now();
        rebuildModelWithOverride();
        render();
      } else if (!watchState.payload) {
        render();
      }
    } finally {
      watchState.fetching = false;
    }
    return watchState.model;
  }

  async function loadArchive(force) {
    if (watchState.archiveLoading) return watchState.archive;
    if (!force && watchState.archive && Date.now() - watchState.archiveFetchedAt < 10 * 60 * 1000) {
      return watchState.archive;
    }
    watchState.archiveLoading = true;
    try {
      const payload = await fetchJson("/api/history?days=30");
      if (payload && payload.success && Array.isArray(payload.servers)) {
        watchState.archive = payload;
        watchState.archiveFetchedAt = Date.now();
        watchState.archiveDaily = deriveArchiveDaily(payload);
        rebuildModelWithOverride();
        render();
      }
    } finally {
      watchState.archiveLoading = false;
    }
    return watchState.archive;
  }

  function getModel() {
    return watchState.model;
  }

  function getArchive() {
    return watchState.archive;
  }

  function getNearEmptyCount() {
    return watchState.model ? watchState.model.nearEmpty.count : 0;
  }

  function getBriefCounts(events) {
    const model = watchState.model;
    if (!model || !model.total) return null;
    let revived = 0;
    let fallen = 0;
    let list = Array.isArray(events) ? events : null;
    if (!list && typeof window !== "undefined" && window.SampWorld && typeof window.SampWorld.getModel === "function") {
      try {
        const worldModel = window.SampWorld.getModel();
        list = worldModel && Array.isArray(worldModel.events) ? worldModel.events : [];
      } catch (error) {
        list = [];
      }
    }
    (list || []).forEach((event) => {
      if (!event || !event.type) return;
      if (event.type === "revived") revived += 1;
      else if (event.type === "fallen") fallen += 1;
    });
    return {
      total: model.total,
      nearEmpty: model.nearEmpty.count,
      nearEmptyPlayers: model.nearEmpty.players,
      sharePct: model.nearEmpty.sharePct,
      idleSlots: model.idleSlots,
      missing: model.counts.HILANG || 0,
      revived,
      fallen,
    };
  }

  function openServer(serverId) {
    if (!serverId) return;
    if (typeof window !== "undefined" && window.SampTerminal && typeof window.SampTerminal.selectServer === "function") {
      window.SampTerminal.selectServer(serverId);
      return;
    }
    if (typeof selectSeriesFromWorld === "function") {
      selectSeriesFromWorld(serverId);
    }
    if (typeof window !== "undefined" && window.SampTerminal && typeof window.SampTerminal.setActiveCommand === "function") {
      window.SampTerminal.setActiveCommand("server");
    }
  }

  function bindEvents() {
    if (watchState.bound || typeof document === "undefined") return;
    watchState.bound = true;

    const summary = byId("watchSummary");
    if (summary) {
      summary.addEventListener("click", () => {
        if (typeof window !== "undefined" && window.SampTerminal && typeof window.SampTerminal.setActiveCommand === "function") {
          window.SampTerminal.setActiveCommand("watch");
        }
        if (!watchState.payload) refresh();
      });
      summary.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          summary.click();
        }
      });
    }

    const filters = byId("watchFilters");
    if (filters) {
      filters.addEventListener("click", (event) => {
        const chip = event.target.closest("[data-watch-filter]");
        if (!chip) return;
        watchState.filter = chip.dataset.watchFilter || "ALL";
        watchState.page = 1;
        renderFilters(watchState.model);
        renderTable(watchState.model);
      });
    }

    const watchSearch = byId("watchSearch");
    if (watchSearch) {
      watchSearch.addEventListener("input", () => {
        watchState.query = watchSearch.value || "";
        watchState.page = 1;
        renderTable(watchState.model);
      });
    }

    const panel = byId("serverWatchPanel");
    if (panel) {
      panel.addEventListener("click", (event) => {
        const pagerBtn = event.target.closest("[data-watch-page]");
        if (pagerBtn) {
          const dir = pagerBtn.dataset.watchPage;
          watchState.page += dir === "next" ? 1 : -1;
          renderTable(watchState.model);
          const wrap = byId("watchTableWrap");
          if (wrap && typeof wrap.scrollIntoView === "function") {
            try {
              wrap.scrollIntoView({ behavior: "smooth", block: "start" });
            } catch (error) {
              wrap.scrollIntoView();
            }
          }
          return;
        }
        const sortBtn = event.target.closest("[data-watch-sort]");
        if (sortBtn) {
          const key = sortBtn.dataset.watchSort || "avg";
          if (watchState.sortKey === key) {
            watchState.sortDir = -watchState.sortDir;
          } else {
            watchState.sortKey = key;
            watchState.sortDir = key === "name" || key === "cls" ? 1 : 1;
          }
          watchState.page = 1;
          renderTable(watchState.model);
          return;
        }
        const row = event.target.closest("[data-watch-id]");
        if (row) {
          openServer(row.dataset.watchId || "");
        }
      });
      panel.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const row = event.target.closest("tr[data-watch-id]");
        if (!row) return;
        event.preventDefault();
        openServer(row.dataset.watchId || "");
      });
    }
  }

  function init() {
    if (typeof document === "undefined") return;
    bindEvents();
    render();
    if (!watchState.payload) {
      refresh();
    }
    loadArchive(false);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }

  const api = {
    HOUR,
    DAY,
    MIN_TERBENGKALAI_HOURS,
    DEV_PATTERN,
    CLASS_ORDER,
    COMPOSITION_ORDER,
    CLASS_LABELS,
    mergeLeaderboard,
    classifyServer,
    buildWatchModel,
    peakFromDaily,
    watchStoryData,
    watchStoryFacts,
    renderServerStory,
    buildWatchHeadline,
    headlineData,
    formatDuration,
    wibDaypart,
    update,
    refresh,
    loadArchive,
    render,
    getModel,
    getArchive,
    getNearEmptyCount,
    getBriefCounts,
    state: watchState,
    _internals: {
      sortValue,
      getFilteredServers,
      formatWibDate,
      fmtAvg,
      deriveArchiveDaily,
    },
  };

  global.SampWatch = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
