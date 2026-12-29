/* Part 6: Terminal look — ticker tape, command bar, strip indikator ISSG,
   watchlist (pin), kode server unik, dan kolom tambahan leaderboard. */
(function () {
  "use strict";

  const PIN_STORAGE_KEY = "samp.pinnedServers";
  const COMMAND_KEYS = ["issg", "server", "news", "vs", "watch", "cerita", "arsip"];
  const TAB_HASH = { issg: "f1", server: "f2", news: "f3", vs: "f4", watch: "f5", cerita: "f6", arsip: "f7" };
  const HASH_TAB = { f1: "issg", f2: "server", f3: "news", f4: "vs", f5: "watch", f6: "cerita", f7: "arsip" };
  const terminalState = {
    activeCommand: "issg",
    codeSignature: "",
    codeById: new Map(),
    codeUsed: new Set(),
    pinned: null,
    bound: false,
    flashTimer: 0,
  };

  function byId(id) {
    return typeof document !== "undefined" ? document.getElementById(id) : null;
  }

  function fmtSignedPct1(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) {
      return "0,0%";
    }
    return `${n > 0 ? "+" : n < 0 ? "-" : ""}${fmtDec1(Math.abs(n))}%`;
  }

  function arrowFor(delta) {
    if (delta > 0) {
      return "▲";
    }
    if (delta < 0) {
      return "▼";
    }
    return "▲▼";
  }

  function toneFor(delta) {
    if (delta > 0) {
      return "up";
    }
    if (delta < 0) {
      return "down";
    }
    return "neutral";
  }

  // ---------- Kode server unik dari inisial nama (VSRP, JGRP, ...) ----------

  function getServerNameForCode(server) {
    if (!server) {
      return "";
    }
    return String(server.hostname || (server.latest && server.latest.hostname) || server.name || "");
  }

  function baseCodeFor(server) {
    const sc = typeof window !== "undefined" ? window.SampServerCode : null;
    if (sc && typeof sc.uniqueCodeFor === "function") {
      return sc.uniqueCodeFor(server || {}, new Set());
    }
    if (sc && typeof sc.brandCode === "function") {
      return sc.brandCode(server || {}) + (typeof sc.modeOf === "function" ? sc.modeOf(server || {}) : "");
    }
    const name = typeof server === "string" ? server : getServerNameForCode(server);
    const words = String(name || "").split(/[^A-Za-z0-9]+/).filter(Boolean);
    let code = "";
    words.forEach((word) => {
      if (code.length < 4) code += word[0].toUpperCase();
    });
    return code.slice(0, 4) || "SRV";
  }

  function recordPeakOf(server) {
    if (!server) return 0;
    if (Number.isFinite(Number(server.peakPlayers))) return Number(server.peakPlayers);
    if (Number.isFinite(Number(server.peak))) return Number(server.peak);
    if (Number.isFinite(Number(server.recordPeak))) return Number(server.recordPeak);
    if (Array.isArray(server.entries)) {
      return server.entries.reduce((max, entry) => Math.max(max, Number(entry.onlinePlayers) || 0), 0);
    }
    return 0;
  }

  function ensureCodeMap() {
    const servers = typeof state !== "undefined" && Array.isArray(state.servers) ? state.servers : [];
    const storedCodes =
      typeof window !== "undefined" && window.SampCodes && typeof window.SampCodes === "object"
        ? window.SampCodes
        : {};
    const signature = servers
      .map((server) => `${server.id}\u0001${getServerNameForCode(server)}\u0001${recordPeakOf(server)}`)
      .join("\u0002") + "|" + Object.keys(storedCodes).length;
    if (signature === terminalState.codeSignature && terminalState.codeById.size) {
      return terminalState.codeById;
    }
    const sc = typeof window !== "undefined" ? window.SampServerCode : null;
    const byId = new Map();
    if (sc && typeof sc.assignCodes === "function") {
      const input = servers.map((server) => ({
        id: server.id,
        hostname: getServerNameForCode(server),
        gamemode: server.gamemode || (server.latest && server.latest.gamemode) || "",
        tags: server.tags || "",
        recordPeak: recordPeakOf(server),
      }));
      const assigned = sc.assignCodes(input);
      servers.forEach((server) => {
        const stored = storedCodes[server.id];
        byId.set(server.id, stored || assigned.get(server.id) || "SRV");
      });
    } else {
      const sorted = servers.slice().sort((left, right) => String(left.id).localeCompare(String(right.id)));
      sorted.forEach((server) => {
        byId.set(server.id, baseCodeFor(server));
      });
    }
    terminalState.codeSignature = signature;
    terminalState.codeById = byId;
    terminalState.codeUsed = new Set(byId.values());
    return byId;
  }

  function getServerCodeById(id) {
    if (!id) {
      return "";
    }
    const storedCodes =
      typeof window !== "undefined" && window.SampCodes && typeof window.SampCodes === "object"
        ? window.SampCodes
        : {};
    if (storedCodes[id]) return storedCodes[id];
    const map = ensureCodeMap();
    if (map.has(id)) {
      return map.get(id);
    }
    const sc = typeof window !== "undefined" ? window.SampServerCode : null;
    if (sc && typeof sc.uniqueCodeFor === "function") {
      const servers = typeof state !== "undefined" && Array.isArray(state.servers) ? state.servers : [];
      const server = servers.find((item) => item.id === id) || { hostname: "", gamemode: "" };
      return sc.uniqueCodeFor(server, new Set(terminalState.codeUsed));
    }
    return baseCodeFor({ hostname: String(id), gamemode: "" });
  }

  // ---------- Watchlist (pin server di localStorage, dibungkus try/catch) ----------

  function readPinnedFromStorage() {
    const out = new Set();
    try {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem(PIN_STORAGE_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((id) => {
            if (typeof id === "string" && id) {
              out.add(id);
            }
          });
        }
      }
    } catch (error) {
      // localStorage tidak tersedia / isinya rusak
    }
    return out;
  }

  function getPinnedSet() {
    if (!terminalState.pinned) {
      terminalState.pinned = readPinnedFromStorage();
    }
    return terminalState.pinned;
  }

  function isServerPinned(id) {
    return Boolean(id) && getPinnedSet().has(id);
  }

  function togglePinnedServer(id) {
    if (!id) {
      return false;
    }
    const set = new Set(getPinnedSet());
    if (set.has(id)) {
      set.delete(id);
    } else {
      set.add(id);
    }
    terminalState.pinned = set;
    try {
      localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(Array.from(set)));
    } catch (error) {
      // penyimpanan gagal: tetap berlaku untuk sesi ini
    }
    try {
      window.dispatchEvent(new CustomEvent("samp:pins-changed", { detail: { id, pinned: set.has(id) } }));
    } catch (error) {
      // CustomEvent tidak tersedia
    }
    return set.has(id);
  }

  // ---------- Data bantu leaderboard ----------

  function getServerSparkValues(server) {
    if (!server) {
      return [];
    }
    if (Array.isArray(server.entries) && server.entries.length > 1) {
      return server.entries.slice(-48).map((entry) => Math.max(0, Number(entry.onlinePlayers) || 0));
    }
    if (typeof state !== "undefined" && Array.isArray(state.snapshots)) {
      const values = [];
      state.snapshots.slice(-48).forEach((snapshot) => {
        const entry = (snapshot.entries || []).find((row) => `${row.ip}:${row.port}` === server.id);
        if (entry) {
          values.push(Math.max(0, Number(entry.onlinePlayers) || 0));
        }
      });
      return values;
    }
    return [];
  }

  function getServerSharePct(server, mode) {
    if (!server) {
      return null;
    }
    if (mode === "tracked") {
      const rows =
        typeof state !== "undefined" && Array.isArray(state.leaderboardRows) ? state.leaderboardRows : [];
      const total = rows.reduce((sum, row) => sum + (Number(row.peakPlayers) || 0), 0);
      const peak = Number(server.peakPlayers) || 0;
      return total > 0 ? (peak / total) * 100 : null;
    }
    const latestValue = Number(server.latest?.onlinePlayers) || 0;
    let total = 0;
    if (typeof state !== "undefined" && Array.isArray(state.snapshots) && state.snapshots.length) {
      total = Number(state.snapshots[state.snapshots.length - 1].totalPlayers) || 0;
    }
    if (!total && typeof state !== "undefined" && Array.isArray(state.servers)) {
      total = state.servers.reduce((sum, item) => sum + (Number(item.latest?.onlinePlayers) || 0), 0);
    }
    return total > 0 ? (latestValue / total) * 100 : null;
  }

  function getRankChangeInfo(server, rank, mode) {
    if (!server) {
      return { available: false, diff: 0 };
    }
    if (mode === "tracked") {
      const months =
        typeof state !== "undefined" && Array.isArray(state.availableLeaderboardMonths)
          ? state.availableLeaderboardMonths
          : [];
      const index = months.indexOf(state.selectedLeaderboardMonth);
      const prevKey = index >= 0 ? months[index + 1] : null;
      if (!prevKey) {
        return { available: false, diff: 0 };
      }
      const prevRows = state.monthlyLeaderboardByMonth?.get(prevKey) || [];
      const prevIndex = prevRows.findIndex((row) => row.id === server.id);
      if (prevIndex < 0) {
        return { available: false, diff: 0 };
      }
      const prevRank = prevIndex + 1;
      return { available: true, diff: prevRank - rank, prevRank };
    }
    const snapshots =
      typeof state !== "undefined" && Array.isArray(state.snapshots) ? state.snapshots : [];
    if (snapshots.length < 2) {
      return { available: false, diff: 0 };
    }
    const prev = snapshots[snapshots.length - 2];
    const ranked = (prev.entries || [])
      .filter((entry) => Number(entry.onlinePlayers) > 0)
      .slice()
      .sort((left, right) => {
        const diff = (Number(right.onlinePlayers) || 0) - (Number(left.onlinePlayers) || 0);
        if (diff !== 0) {
          return diff;
        }
        return `${left.ip}:${left.port}`.localeCompare(`${right.ip}:${right.port}`);
      });
    const prevIndex = ranked.findIndex((entry) => `${entry.ip}:${entry.port}` === server.id);
    if (prevIndex < 0) {
      return { available: false, diff: 0 };
    }
    const prevRank = prevIndex + 1;
    return { available: true, diff: prevRank - rank, prevRank };
  }

  function drawSpark(canvas, values, colors) {
    if (!canvas || typeof canvas.getContext !== "function") {
      return;
    }
    const width = 64;
    const height = 20;
    const dpr = Math.max(1, Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const clean = (values || []).map((value) => Number(value)).filter((value) => Number.isFinite(value));
    if (clean.length < 2) {
      return;
    }
    const maxPoints = 24;
    let points = clean;
    if (clean.length > maxPoints) {
      points = [];
      for (let i = 0; i < maxPoints; i += 1) {
        const index = Math.round((i * (clean.length - 1)) / (maxPoints - 1));
        points.push(clean[index]);
      }
    }
    const min = Math.min(...points);
    const max = Math.max(...points);
    const span = max - min;
    const padX = 1.5;
    const padY = 3;
    const stepX = (width - padX * 2) / (points.length - 1);
    ctx.beginPath();
    points.forEach((value, index) => {
      const x = padX + index * stepX;
      const y = span > 0 ? height - padY - ((value - min) / span) * (height - padY * 2) : height / 2;
      if (index === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });
    const palette = colors || { up: "#22c55e", down: "#ef4444", neutral: "#94a3b8" };
    const first = points[0];
    const last = points[points.length - 1];
    const tone = last > first ? "up" : last < first ? "down" : "neutral";
    ctx.strokeStyle = palette[tone] || palette.neutral;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
  }

  function drawLeaderboardSparklines() {
    if (typeof document === "undefined") {
      return;
    }
    const canvases = document.querySelectorAll("canvas.row-spark");
    if (!canvases.length) {
      return;
    }
    const pool =
      typeof state !== "undefined" && Array.isArray(state.leaderboardRows) && state.leaderboardRows.length
        ? state.leaderboardRows
        : typeof state !== "undefined" && Array.isArray(state.servers)
          ? state.servers
          : [];
    const byIdMap = new Map(pool.map((server) => [server.id, server]));
    canvases.forEach((canvas) => {
      const server = byIdMap.get(canvas.dataset.id);
      drawSpark(canvas, getServerSparkValues(server));
    });
  }

  // ---------- Ticker tape ----------

  function renderTicker(model) {
    const track = byId("tickerTrack");
    if (!track) {
      return;
    }
    const snapshots = model && Array.isArray(model.snapshots) ? model.snapshots : [];
    if (!snapshots.length) {
      track.innerHTML = '<span class="ticker-item ticker-empty">Ticker menunggu data…</span>';
      track.style.animationDuration = "";
      return;
    }
    const last = snapshots[snapshots.length - 1];
    const prev = snapshots.length > 1 ? snapshots[snapshots.length - 2] : null;
    const items = last.onlineList.slice(0, 24).map((entry) => {
      const before = prev ? prev.entries.get(entry.id) : null;
      const beforeValue = before && before.online ? before.value : entry.value;
      const delta = entry.value - beforeValue;
      const code = getServerCodeById(entry.id);
      const tone = toneFor(delta);
      return `<button type="button" class="ticker-item" data-ticker-server="${escapeHtml(entry.id)}" title="${escapeHtml(entry.name || entry.id)}"><span class="ticker-code">${escapeHtml(code)}</span><span class="ticker-value">${fmtInt(entry.value)}</span><span class="ticker-delta ${tone}">${arrowFor(delta)} ${fmtInt(Math.abs(delta))}</span></button>`;
    });
    if (!items.length) {
      track.innerHTML = '<span class="ticker-item ticker-empty">Belum ada server aktif.</span>';
      track.style.animationDuration = "";
      return;
    }
    const loop = items.join("");
    track.innerHTML = loop + loop;
    track.style.animationDuration = `${Math.max(28, items.length * 2.4)}s`;
  }

  // ---------- Strip indikator ISSG ----------

  function stripCell(label, value, sub, tone, extra) {
    return `<div class="strip-cell"><span class="strip-label">${label}</span><strong class="strip-value ${tone || ""}">${value}</strong><span class="strip-sub">${sub || "&nbsp;"}</span>${extra || ""}</div>`;
  }

  const SKY_CATEGORY_F1 = {
    cerah: "cerah",
    berasap: "berasap",
    mendung: "mendung",
    badai: "badai petir",
    kabut: "kabut",
    panas: "panas",
    pasir: "badai pasir",
    luar: "langit luar",
    kiamat: "langit kiamat",
  };

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function f1ShortCode(entry) {
    const sc = typeof window !== "undefined" ? window.SampServerCode : null;
    try {
      if (sc && typeof sc.uniqueCodeFor === "function") {
        const code = sc.uniqueCodeFor(
          { id: entry.id, hostname: entry.hostname || "", gamemode: entry.gamemode || "", tags: (entry.tags || "").toString() },
          new Set()
        );
        if (code) return String(code);
      }
    } catch (error) {
      // fallback di bawah
    }
    const name = String(entry.hostname || entry.id || "Server").replace(/\[[^\]]*\]/g, " ").trim();
    const first = name.split(/[\s|:#/\-]+/).filter(Boolean)[0] || "Server";
    return first.slice(0, 6).toUpperCase();
  }

  // SIARAN LANGIT di F1: cukup satu baris dari snapshot terbaru.
  function updateSkyLine(last) {
    const el = byId("issgSkyLine");
    if (!el) return;
    const sky = typeof window !== "undefined" ? window.SampSky : null;
    const story = typeof window !== "undefined" ? window.SampStory : null;
    const list = last && Array.isArray(last.onlineList) ? last.onlineList : [];
    if (!list.length || !sky || typeof sky.info !== "function") {
      el.innerHTML = "<b>SIARAN LANGIT</b> · menunggu data langit.";
      return;
    }
    const counts = new Map();
    let totalServers = 0;
    list.forEach((entry) => {
      if (!entry) return;
      const raw = entry.weather === null || entry.weather === undefined ? "" : String(entry.weather).trim();
      if (!raw) return;
      const info = sky.info(raw);
      if (!info) return;
      const key = info.kategori === "interior" ? "luar" : info.kategori;
      totalServers += 1;
      if (!counts.has(key)) counts.set(key, { key, servers: 0, players: 0, top: null });
      const g = counts.get(key);
      const players = Number(entry.onlinePlayers) || 0;
      g.servers += 1;
      g.players += players;
      if (!g.top || players > g.top.players) g.top = { players, code: f1ShortCode(entry) };
    });
    if (!totalServers) {
      el.innerHTML = "<b>SIARAN LANGIT</b> · data langit belum terekam di snapshot terbaru.";
      return;
    }
    const priority = ["kiamat", "pasir", "badai", "kabut", "luar"];
    const present = priority.filter((key) => counts.has(key) && counts.get(key).servers > 0);
    const cerahPlayers = (counts.get("cerah") || { players: 0 }).players;
    const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("id-ID");
    const renderStation = (facts, data, seed) => {
      if (!story || typeof story.renderStation !== "function") return "";
      try {
        return String(story.renderStation(facts, data, seed) || "").trim();
      } catch (error) {
        return "";
      }
    };
    let sentence = "";
    if (!present.length) {
      sentence =
        renderStation({ ada: "tenang", p: 0 }, { srv: "0", p: "0", s: "", cerahP: fmt(cerahPlayers) }, `f1|tenang|${totalServers}`) ||
        "Siaran langit: aman. Tidak ada server yang disetel badai, pasir, atau kabut saat ini.";
    } else {
      const key = present[0];
      const g = counts.get(key);
      sentence =
        renderStation(
          { ada: key, p: g.players },
          { srv: fmt(g.servers), p: fmt(g.players), s: g.top ? g.top.code : "", cerahP: fmt(cerahPlayers) },
          `f1|${key}|${g.servers}|${g.players}`
        ) || `Ada langit khusus di ${fmt(g.servers)} server.`;
      if (present.length > 1) {
        const rest = present
          .slice(1)
          .map((k) => `${fmt(counts.get(k).servers)} server ${SKY_CATEGORY_F1[k] || k}`)
          .join(", ");
        sentence = `${sentence} Juga: ${rest}.`;
      }
    }
    const boxGrad = present.length && sky.GRAD ? sky.GRAD[present[0]] || "" : "";
    const box = boxGrad
      ? `<span class="sky-box" style="background:${escapeHtml(boxGrad)}" title="ilustrasi warna, bukan tangkapan game" aria-hidden="true"></span>`
      : "";
    el.innerHTML = `<b>SIARAN LANGIT</b> · ${box}${escapeHtml(sentence)}`;
  }

  function renderIndicatorStrip(model) {
    const el = byId("issgStrip");
    if (!el) {
      return;
    }
    const snapshots = model && Array.isArray(model.snapshots) ? model.snapshots : [];
    if (!snapshots.length) {
      el.innerHTML = stripCell("TOTAL ISSG", "—", "Menunggu data", "neutral");
      updateSkyLine(null);
      return;
    }
    const last = snapshots[snapshots.length - 1];
    const prev = snapshots.length > 1 ? snapshots[snapshots.length - 2] : null;

    // 1) Total ISSG
    const totalCell = stripCell(
      "TOTAL ISSG",
      fmtInt(last.total),
      `${fmtInt(last.activeServers)} server aktif`,
      "neutral"
    );

    // 2) vs jam yang sama kemarin
    let yCell;
    try {
      const comparator =
        typeof getYesterdayComparator === "function"
          ? getYesterdayComparator({ ts: last.timestamp, value: last.total })
          : { available: false };
      if (comparator && comparator.available) {
        const pct = Number(comparator.pct) || 0;
        yCell = stripCell(
          "VS JAM SAMA KEMARIN",
          `${arrowFor(pct)} ${fmtSignedPct1(pct)}`,
          `kemarin ${fmtInt(comparator.yesterdayValue)} pemain`,
          toneFor(pct)
        );
      } else {
        yCell = stripCell(
          "VS JAM SAMA KEMARIN",
          "belum ada",
          "pembanding belum tersedia",
          "neutral"
        );
      }
    } catch (error) {
      yCell = stripCell("VS JAM SAMA KEMARIN", "belum ada", "pembanding belum tersedia", "neutral");
    }

    // 3) Server naik / turun + bar breadth
    let up = 0;
    let down = 0;
    if (prev) {
      last.onlineList.forEach((entry) => {
        const before = prev.entries.get(entry.id);
        if (!before || !before.online) {
          return;
        }
        const delta = entry.value - before.value;
        if (delta > 0) {
          up += 1;
        } else if (delta < 0) {
          down += 1;
        }
      });
    }
    const moved = up + down;
    const upPct = moved > 0 ? (up / moved) * 100 : 0;
    const breadthCell = stripCell(
      "SERVER NAIK / TURUN",
      `<span class="up">▲ ${fmtInt(up)}</span> <span class="down">▼ ${fmtInt(down)}</span>`,
      moved > 0 ? `${fmtDec1(upPct)}% naik dari ${fmtInt(moved)} server bergerak` : "belum ada pergerakan di snapshot terakhir",
      "neutral",
      `<span class="breadth-bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, upPct)).toFixed(1)}%"></i></span>`
    );

    // 4) Top-3 share
    const top3Pct = Number(last.top3Share);
    const top3Cell = stripCell(
      "TOP-3 SHARE",
      Number.isFinite(top3Pct) ? `${fmtDec1(top3Pct)}%` : "—",
      "3 server teratas dari total ISSG",
      "neutral"
    );

    // 5) Gini
    const gini = last.gini !== null && last.gini !== undefined && Number.isFinite(Number(last.gini)) ? Number(last.gini) : null;
    const giniText = gini === null ? "—" : new Intl.NumberFormat("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(gini);
    const giniCell = stripCell("GINI", giniText, "0 = merata, 1 = timpang", "neutral");

    // 6) Slot terisi total %
    const capSum = last.onlineList.reduce((sum, entry) => sum + (Number(entry.cap) || 0), 0);
    const occPct = capSum > 0 ? (last.total / capSum) * 100 : null;
    const occCell = stripCell(
      "SLOT TERISI",
      occPct === null ? "—" : `${fmtDec1(occPct)}%`,
      capSum > 0 ? `${fmtInt(last.total)} / ${fmtInt(capSum)} slot` : "kapasitas tidak tersedia",
      "neutral"
    );

    // 7) Peak hari ini (WIB)
    let peakToday = null;
    try {
      const dayKey = typeof getWibDateKey === "function" ? getWibDateKey(last.timestamp) : "";
      snapshots.forEach((snapshot) => {
        const key = typeof getWibDateKey === "function" ? getWibDateKey(snapshot.timestamp) : "";
        if (key === dayKey && (!peakToday || snapshot.total > peakToday.total)) {
          peakToday = snapshot;
        }
      });
    } catch (error) {
      peakToday = null;
    }
    const peakCell = stripCell(
      "PEAK HARI INI",
      peakToday ? fmtInt(peakToday.total) : "—",
      peakToday ? `pukul ${fmtWibTime(peakToday.timestamp)}` : "belum ada data hari ini",
      "neutral"
    );

    // 8) Server baru / offline dibanding snapshot sebelumnya
    let newCount = 0;
    let offCount = 0;
    if (prev) {
      last.onlineList.forEach((entry) => {
        const before = prev.entries.get(entry.id);
        if (!before || !before.online) {
          newCount += 1;
        }
      });
      prev.onlineList.forEach((entry) => {
        const after = last.entries.get(entry.id);
        if (!after || !after.online) {
          offCount += 1;
        }
      });
    }
    const churnCell = stripCell(
      "SERVER BARU / OFFLINE",
      `<span class="up">▲ ${fmtInt(newCount)}</span> <span class="down">▼ ${fmtInt(offCount)}</span>`,
      prev ? `dibanding ${fmtWibTime(prev.timestamp)}` : "butuh minimal 2 snapshot",
      "neutral"
    );

    el.innerHTML = [totalCell, yCell, breadthCell, top3Cell, giniCell, occCell, peakCell, churnCell].join("");
    updateSkyLine(last);
  }

  // ---------- Command bar (F1-F5 / tombol 1-5 + cari kode server) ----------

  function updateCommandTabs() {
    if (typeof document === "undefined") {
      return;
    }
    document.body.dataset.command = terminalState.activeCommand;
    document.querySelectorAll(".command-tab").forEach((tab) => {
      const active = tab.dataset.command === terminalState.activeCommand;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.setAttribute("tabindex", active ? "0" : "-1");
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      const active = panel.dataset.tab === terminalState.activeCommand;
      panel.hidden = !active;
    });
  }

  function writeHash(key) {
    if (typeof location === "undefined" || !TAB_HASH[key]) {
      return;
    }
    const next = `#${TAB_HASH[key]}`;
    if (location.hash !== next) {
      try {
        history.replaceState(null, "", next);
      } catch (error) {
        location.hash = next;
      }
    }
  }

  function setActiveCommand(key, options) {
    if (!COMMAND_KEYS.includes(key)) {
      return;
    }
    terminalState.activeCommand = key;
    updateCommandTabs();
    if (!options || options.hash !== false) {
      writeHash(key);
    }
    if (options && options.scroll === true) {
      const panel = document.querySelector(`.tab-panel[data-tab="${key}"]`);
      if (panel && typeof panel.scrollIntoView === "function") {
        try {
          panel.scrollIntoView({ behavior: "smooth", block: "start" });
        } catch (error) {
          panel.scrollIntoView();
        }
      }
    }
    // Pastikan modul yang merender saat tab terlihat ikut bangun.
    try {
      if (key === "news" && window.SampNewswire && typeof window.SampNewswire.onShow === "function") {
        window.SampNewswire.onShow();
      }
      if (key === "cerita" && window.SampCerita && typeof window.SampCerita.onShow === "function") {
        window.SampCerita.onShow();
      }
      if (key === "arsip" && window.SampPassport && typeof window.SampPassport.renderRecap === "function") {
        window.SampPassport.renderRecap();
      }
      if (key === "issg" && window.SampMine && typeof window.SampMine.render === "function") {
        window.SampMine.render();
      }
    } catch (error) {
      // modul belum siap
    }
  }

  function applyHash() {
    if (typeof location === "undefined") {
      return;
    }
    const hash = String(location.hash || "").replace(/^#/, "");
    const lower = hash.toLowerCase();
    if (HASH_TAB[lower]) {
      setActiveCommand(HASH_TAB[lower], { hash: false });
      return;
    }
    if (lower.startsWith("s=") || lower.startsWith("n=")) {
      // Biarkan modul paspor / newswire menangani deep link-nya.
      try {
        if (lower.startsWith("s=") && window.SampPassport && typeof window.SampPassport.applyHash === "function") {
          window.SampPassport.applyHash();
        } else if (lower.startsWith("n=") && window.SampNewswire && typeof window.SampNewswire.applyHash === "function") {
          window.SampNewswire.applyHash();
        }
      } catch (error) {
        // biarkan
      }
      return;
    }
    if (!lower) {
      setActiveCommand("issg", { hash: false });
    }
  }

  function findServerByQuery(query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) {
      return null;
    }
    const servers = typeof state !== "undefined" && Array.isArray(state.servers) ? state.servers : [];
    if (!servers.length) {
      return null;
    }
    const codeMap = ensureCodeMap();
    const codeOf = (server) => String(codeMap.get(server.id) || "").toLowerCase();
    let found = servers.find((server) => codeOf(server) === q);
    if (found) {
      return found;
    }
    found = servers.find((server) => codeOf(server).startsWith(q));
    if (found) {
      return found;
    }
    found = servers.find((server) => String(getServerDisplayName(server)).toLowerCase().includes(q));
    if (found) {
      return found;
    }
    return servers.find((server) => String(server.id).toLowerCase().includes(q)) || null;
  }

  function flashChartPanel() {
    const panel = document.querySelector(".chart-panel");
    if (!panel) {
      return;
    }
    panel.classList.add("is-terminal-flash");
    if (terminalState.flashTimer) {
      clearTimeout(terminalState.flashTimer);
    }
    terminalState.flashTimer = setTimeout(() => {
      panel.classList.remove("is-terminal-flash");
    }, 1400);
  }

  function selectServerFromTerminal(seriesId) {
    const servers = typeof state !== "undefined" && Array.isArray(state.servers) ? state.servers : [];
    if (!seriesId || !servers.some((server) => server.id === seriesId)) {
      return;
    }
    if (typeof selectSeriesFromWorld === "function") {
      selectSeriesFromWorld(seriesId);
    }
    if (window.SampWorld && typeof window.SampWorld.selectServer === "function") {
      window.SampWorld.selectServer(seriesId);
    }
    setActiveCommand("server");
    flashChartPanel();
  }

  function renderCommandDatalist() {
    const list = byId("commandServerList");
    if (!list) {
      return;
    }
    const servers = typeof state !== "undefined" && Array.isArray(state.servers) ? state.servers : [];
    const codeMap = ensureCodeMap();
    list.innerHTML = servers
      .map((server) => {
        const code = codeMap.get(server.id) || getServerCodeById(server.id);
        const name = getServerDisplayName(server);
        return `<option value="${escapeHtml(code)}" label="${escapeHtml(name)}">${escapeHtml(name)}</option>`;
      })
      .join("");
  }

  function handleCommandSearchCommit(input) {
    if (!input) {
      return;
    }
    const server = findServerByQuery(input.value);
    if (!server) {
      input.classList.add("is-miss");
      return;
    }
    input.classList.remove("is-miss");
    const code = getServerCodeById(server.id);
    input.value = code ? `${code}` : "";
    selectServerFromTerminal(server.id);
  }

  function bindTerminalEvents() {
    if (terminalState.bound || typeof document === "undefined") {
      return;
    }
    terminalState.bound = true;

    const tickerBar = byId("tickerBar");
    if (tickerBar) {
      tickerBar.addEventListener("click", (event) => {
        const item = event.target.closest("[data-ticker-server]");
        if (!item) {
          return;
        }
        selectServerFromTerminal(item.dataset.tickerServer || "");
      });
    }

    const commandBar = byId("commandBar");
    if (commandBar) {
      commandBar.addEventListener("click", (event) => {
        const tab = event.target.closest("[data-command]");
        if (!tab) {
          return;
        }
        setActiveCommand(tab.dataset.command || "");
      });
    }

    const searchInput = byId("commandSearch");
    if (searchInput) {
      searchInput.addEventListener("change", () => handleCommandSearchCommit(searchInput));
      searchInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          handleCommandSearchCommit(searchInput);
        } else if (event.key === "Escape") {
          searchInput.value = "";
          searchInput.classList.remove("is-miss");
          searchInput.blur();
        }
      });
      searchInput.addEventListener("input", () => {
        searchInput.classList.remove("is-miss");
      });
    }

    document.addEventListener("keydown", (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      const target = event.target;
      const tag = target && target.tagName ? String(target.tagName).toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select" || (target && target.isContentEditable)) {
        return;
      }
      const fnMatch = /^F([1-9])$/.exec(String(event.key || ""));
      if (fnMatch) {
        const fnIndex = Number(fnMatch[1]) - 1;
        if (fnIndex >= 0 && fnIndex < COMMAND_KEYS.length) {
          event.preventDefault();
          setActiveCommand(COMMAND_KEYS[fnIndex]);
        }
        return;
      }
      const index = Number(event.key) - 1;
      if (index >= 0 && index < COMMAND_KEYS.length) {
        setActiveCommand(COMMAND_KEYS[index]);
      }
    });

    const tableBody = byId("serverTableBody");
    if (tableBody) {
      tableBody.addEventListener("click", (event) => {
        const pinBtn = event.target.closest("[data-pin-server]");
        if (pinBtn) {
          event.preventDefault();
          const id = pinBtn.dataset.pinServer || "";
          if (id) {
            togglePinnedServer(id);
            if (typeof renderTable === "function") {
              renderTable();
            }
            if (window.SampWorld && typeof window.SampWorld.refreshEvents === "function") {
              window.SampWorld.refreshEvents();
            }
          }
          return;
        }
        const row = event.target.closest("tr[data-server-id]");
        if (row && !event.target.closest("button, a, input, canvas")) {
          selectServerFromTerminal(row.dataset.serverId || "");
        }
      });
    }

    window.addEventListener("hashchange", applyHash);
    updateCommandTabs();
    applyHash();
  }

  function render() {
    const model =
      window.SampWorld && typeof window.SampWorld.getModel === "function"
        ? window.SampWorld.getModel()
        : null;
    renderTicker(model);
    renderIndicatorStrip(model);
    renderCommandDatalist();
  }

  window.getServerCodeById = getServerCodeById;
  window.isServerPinned = isServerPinned;
  window.togglePinnedServer = togglePinnedServer;
  window.getServerSparkValues = getServerSparkValues;
  window.getServerSharePct = getServerSharePct;
  window.getRankChangeInfo = getRankChangeInfo;
  window.drawSpark = drawSpark;

  window.SampTerminal = {
    render,
    drawLeaderboardSparklines,
    selectServer: selectServerFromTerminal,
    setActiveCommand,
    applyHash,
    _internals: {
      baseCodeFor,
      ensureCodeMap,
      findServerByQuery,
      getServerSharePct,
      getRankChangeInfo,
      getServerSparkValues,
    },
  };

  if (typeof document !== "undefined") {
    bindTerminalEvents();
  }
})();
