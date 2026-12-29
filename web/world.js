(function () {
  "use strict";

  const worldState = {
    model: null,
    signature: "",
    selectedTs: null,
    isLive: true,
    playing: false,
    playTimer: null,
    currentIndex: -1,
    heatmapStatus: "idle",
    heatmapData: null,
    lastNewestEventTs: null,
    bound: false,
    resizeObserver: null,
    fauxFullscreen: false,
    rafId: 0,
    lastMapWidth: 0,
    lastMapHeight: 0,
    cellEls: new Map(),
    cellInfo: new Map(),
    newsTab: "flash",
    newsType: "",
    newsHour: "",
    newsServerCode: "",
  };

  const WIB_OFFSET_SECONDS = 7 * 60 * 60;
  const WEEKDAYS_SHORT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  const WEEKDAYS_FULL = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const HEAT_BLOCK_HOURS = 2;
  const HEAT_COLS = 24 / HEAT_BLOCK_HOURS;
  const HEAT_DAYS = 7;
  const HEAT_TOTAL_CELLS = HEAT_DAYS * HEAT_COLS;
  const MAP_TOP_COUNT = 30;
  const PLAYBACK_INTERVAL_MS = 600;
  const ID_DEC2_FORMAT = new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  function byId(id) {
    return typeof document !== "undefined" ? document.getElementById(id) : null;
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function safeInt(value) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.round(numeric) : 0;
  }

  function fmtDec2(value) {
    return Number.isFinite(value) ? ID_DEC2_FORMAT.format(value) : "—";
  }

  function wibParts(unixSeconds) {
    const shifted = Math.floor(Number(unixSeconds) || 0) + WIB_OFFSET_SECONDS;
    const dayIndex = Math.floor(shifted / 86400);
    const secondsInDay = shifted - dayIndex * 86400;
    const date = new Date(dayIndex * 86400000);
    return {
      dayIndex,
      hour: Math.floor(secondsInDay / 3600),
      minute: Math.floor((secondsInDay % 3600) / 60),
      weekday: date.getUTCDay(),
      day: date.getUTCDate(),
      month: date.getUTCMonth() + 1,
      year: date.getUTCFullYear(),
    };
  }

  function wibTimeLabel(unixSeconds) {
    const parts = wibParts(unixSeconds);
    return `${pad2(parts.hour)}.${pad2(parts.minute)}`;
  }

  function wibShortDate(unixSeconds) {
    const parts = wibParts(unixSeconds);
    return `${parts.day} ${MONTHS_SHORT[parts.month - 1]} ${pad2(parts.hour)}.${pad2(parts.minute)} WIB`;
  }

  function wibEventTime(unixSeconds) {
    const parts = wibParts(unixSeconds);
    return `${parts.day} ${MONTHS_SHORT[parts.month - 1]} ${pad2(parts.hour)}.${pad2(parts.minute)}`;
  }

  function relTimeLabel(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    if (total < 60) {
      return "baru saja";
    }
    const minutes = Math.floor(total / 60);
    if (minutes < 60) {
      return `${minutes} menit lalu`;
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
      return `${hours} jam lalu`;
    }
    const days = Math.floor(hours / 24);
    return `${days} hari lalu`;
  }

  function entryIsOnline(entry) {
    if (!entry) {
      return false;
    }
    if (entry.availability === 0 || entry.availability === 1) {
      return entry.availability === 1;
    }
    if (entry.availability === "0" || entry.availability === "1") {
      return entry.availability === "1";
    }
    // CSV lama tanpa kolom online: samakan dengan getPopulationEntries() di app.js.
    return Number(entry.onlinePlayers) > 0 || Number(entry.maxplayers) === 0;
  }

  function serverIdOf(entry) {
    return `${entry.ip}:${entry.port}`;
  }

  function computeGini(values) {
    const sorted = (values || [])
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0)
      .sort((a, b) => a - b);
    const count = sorted.length;
    if (!count) {
      return null;
    }
    const sum = sorted.reduce((total, value) => total + value, 0);
    if (sum <= 0) {
      return null;
    }
    let weighted = 0;
    sorted.forEach((value, index) => {
      weighted += (index + 1) * value;
    });
    return clamp((2 * weighted) / (count * sum) - (count + 1) / count, 0, 1);
  }

  function getTotalFromSnapshot(snapshot) {
    const total = Number(snapshot?.totalPlayers ?? snapshot?.issg);
    return Number.isFinite(total) ? total : 0;
  }

  function getSnapshotActiveFromSnapshot(snapshot) {
    return Number.isFinite(Number(snapshot?.activeServers))
      ? Math.max(0, Number(snapshot.activeServers))
      : null;
  }

  function buildSignature(rangeKey, snapshots) {
    const list = Array.isArray(snapshots) ? snapshots : [];
    let sumTotal = 0;
    let sumActive = 0;
    let entryCount = 0;
    list.forEach((snapshot) => {
      sumTotal += getTotalFromSnapshot(snapshot);
      sumActive += Number.isFinite(Number(snapshot?.activeServers)) ? Number(snapshot.activeServers) : 0;
      entryCount += Array.isArray(snapshot?.entries) ? snapshot.entries.length : 0;
    });
    const firstTs = list.length ? Number(list[0].timestamp) || 0 : 0;
    const lastTs = list.length ? Number(list[list.length - 1].timestamp) || 0 : 0;
    return `${rangeKey}|${list.length}|${firstTs}|${lastTs}|${sumTotal}|${sumActive}|${entryCount}`;
  }

  const EVENT_TYPE_LABELS = {
    // ISSG Newswire (NEWS)
    record_server: "Record server",
    record_issg: "Record ISSG",
    rank_top3: "Top 3",
    overtake: "Salip",
    surge: "Naik",
    surge_big: "Lonjakan",
    plunge: "Turun",
    plunge_big: "Jatuh",
    recovery: "Pulih",
    comeback: "Online lagi",
    offline: "Offline",
    new_listing: "Baru",
    full: "Penuh",
    milestone_up: "Milestone",
    milestone_down: "Milestone",
    streak_up: "Streak naik",
    streak_down: "Streak turun",
    breadth_up: "Pasar naik",
    breadth_down: "Pasar turun",
    concentration: "Konsentrasi",
    vs_yesterday: "Vs kemarin",
    prime_open: "Prime time",
    daily_wrap: "Rekap hari",
    data_gap: "Jeda data",
    went_empty: "Kosong",
    revived: "Hidup lagi",
    fallen: "Bekas ramai",
    abandoned: "Terbengkalai",
    // jenis peristiwa lama (tetap dikenali)
    lonjakan: "Lonjakan",
    jatuh: "Jatuh",
    salip: "Salip",
    muncul: "Muncul",
    hilang: "Hilang",
    hidup: "Hidup lagi",
    penuh: "Penuh",
    rekor: "Rekor",
  };
  const EVENT_TYPE_TONES = {
    record_server: "tie",
    record_issg: "tie",
    rank_top3: "up",
    overtake: "tie",
    surge: "up",
    surge_big: "up",
    plunge: "down",
    plunge_big: "down",
    recovery: "up",
    comeback: "up",
    offline: "down",
    new_listing: "neutral",
    full: "tie",
    milestone_up: "up",
    milestone_down: "down",
    streak_up: "up",
    streak_down: "down",
    breadth_up: "up",
    breadth_down: "down",
    concentration: "tie",
    vs_yesterday: "tie",
    prime_open: "tie",
    daily_wrap: "neutral",
    data_gap: "neutral",
    went_empty: "down",
    revived: "up",
    fallen: "down",
    abandoned: "down",
    // jenis lama
    lonjakan: "up",
    jatuh: "down",
    salip: "tie",
    muncul: "neutral",
    hilang: "neutral",
    hidup: "up",
    penuh: "tie",
    rekor: "tie",
  };
  const EVENT_LEVEL_PRIORITY = { FLASH: 3, UPDATE: 2, RECAP: 1 };
  const NEWS_FALLBACK_LEVELS = {
    record_server: "FLASH",
    record_issg: "FLASH",
    rank_top3: "FLASH",
    surge_big: "FLASH",
    plunge_big: "FLASH",
    offline: "FLASH",
    breadth_up: "RECAP",
    breadth_down: "RECAP",
    concentration: "RECAP",
    vs_yesterday: "RECAP",
    prime_open: "RECAP",
    daily_wrap: "RECAP",
    data_gap: "RECAP",
    went_empty: "UPDATE",
    revived: "UPDATE",
    fallen: "FLASH",
    abandoned: "RECAP",
  };
  const NEWS_MILESTONES = [100, 250, 500, 750, 1000];
  const NEWS_CONCENTRATION_STEPS = [40, 50, 60];
  const MAX_NEWS_EVENTS = 100;
  const NEWS_MAX_PINNED_FALLBACK = 0;

  function getStoryNewsEngine() {
    if (typeof SampStory !== "undefined" && SampStory) {
      return SampStory;
    }
    if (typeof window !== "undefined" && window.SampStory) {
      return window.SampStory;
    }
    if (typeof globalThis !== "undefined" && globalThis.SampStory) {
      return globalThis.SampStory;
    }
    return null;
  }

  function getWibDayKey(unixSeconds) {
    const parts = wibParts(unixSeconds);
    return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
  }

  function getWibMonthKey(unixSeconds) {
    const parts = wibParts(unixSeconds);
    return `${parts.year}-${pad2(parts.month)}`;
  }

  function formatGapDuration(seconds) {
    if (typeof formatDuration === "function") {
      return formatDuration(seconds);
    }
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    if (!total) {
      return "0 mnt";
    }
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    if (days > 0) {
      return hours > 0 ? `${days} hari ${hours} jam` : `${days} hari`;
    }
    if (hours > 0) {
      return minutes > 0 ? `${hours} jam ${minutes} mnt` : `${hours} jam`;
    }
    return `${Math.max(1, minutes)} mnt`;
  }

  function getEventLevel(type, story) {
    const fromStory = story && story.NEWS && story.NEWS[type] ? story.NEWS[type].level : null;
    return fromStory || NEWS_FALLBACK_LEVELS[type] || "UPDATE";
  }

  function buildWorldEvents(snapshotData, gapThreshold, serverNames, options) {
    const events = [];
    const seenHour = new Set();
    const names = serverNames instanceof Map ? serverNames : new Map();
    const story = getStoryNewsEngine();
    const opts = options || {};

    const addEvent = (type, serverId, timestamp, data, fallbackText) => {
      const hourKey = Math.floor(timestamp / 3600);
      const key = `${type}|${serverId || "__issg__"}|${hourKey}`;
      if (seenHour.has(key)) {
        return false;
      }
      seenHour.add(key);
      const seed = `${type}|${serverId || "issg"}|${timestamp}`;
      let text = story && story.renderNews ? story.renderNews(type, data || {}, seed) : null;
      if (!text && fallbackText) {
        text = fallbackText;
      }
      if (!text) {
        const who = data && (data.s || data.top3 || data.mark || data.p);
        text = who ? `${type}: ${who}` : type;
      }
      events.push({
        type,
        serverId: serverId || null,
        t: timestamp,
        text,
        level: getEventLevel(type, story),
        repeat: 1,
      });
      return true;
    };

    if (!Array.isArray(snapshotData) || !snapshotData.length) {
      return events;
    }

    const yesterday = Array.isArray(opts.yesterdaySnapshots)
      ? opts.yesterdaySnapshots
          .map((snapshot) => ({
            timestamp: Number(snapshot.timestamp),
            total: Number(snapshot.totalPlayers ?? snapshot.total ?? snapshot.issg),
          }))
          .filter((snapshot) => Number.isFinite(snapshot.timestamp) && Number.isFinite(snapshot.total) && snapshot.total > 0)
      : [];

    const findYesterday = (ts, total) => {
      if (!yesterday.length) {
        return null;
      }
      const target = ts - 86400;
      let best = null;
      let bestDistance = Infinity;
      yesterday.forEach((snapshot) => {
        const distance = Math.abs(snapshot.timestamp - target);
        if (distance <= 3600 && distance < bestDistance) {
          best = snapshot;
          bestDistance = distance;
        }
      });
      if (!best || !(best.total > 0)) {
        return null;
      }
      return { value: best.total, pct: ((total - best.total) / best.total) * 100 };
    };

    let prev = snapshotData[0];
    const everOnline = new Set();
    const lastSeen = new Map();
    prev.onlineList.forEach((entry) => {
      everOnline.add(entry.id);
      lastSeen.set(entry.id, { value: safeInt(entry.value), name: entry.name });
    });
    const offlineMap = new Map();
    const hidden = new Set();
    let maxTotal = prev.total;
    let currentMonth = getWibMonthKey(prev.timestamp);
    const serverMonthMax = new Map();
    prev.onlineList.forEach((entry) => serverMonthMax.set(entry.id, safeInt(entry.value)));
    const streaks = new Map();
    const dropRef = new Map();
    // Radar terbengkalai: jejak kosong, revived, bekas ramai, terbengkalai.
    const zeroSince = new Map();
    const zeroPeak = new Map();
    const zeroEmitted = new Set();
    const emptySince = new Map();
    const serverPeak = new Map();
    const fallenSet = new Set();
    const firstSeenTs = new Map();
    const serverMaxSeen = new Map();
    const abandonedSet = new Set();
    prev.onlineList.forEach((entry) => {
      const startValue = safeInt(entry.value);
      serverPeak.set(entry.id, startValue);
      firstSeenTs.set(entry.id, prev.timestamp);
      serverMaxSeen.set(entry.id, startValue);
      if (startValue === 0) {
        emptySince.set(entry.id, prev.timestamp);
      }
    });
    let dayKey = getWibDayKey(prev.timestamp);
    let dayStats = { peak: prev.total, peakTs: prev.timestamp, min: prev.total };

    const updateDayStats = (ts, total) => {
      const key = getWibDayKey(ts);
      if (key !== dayKey) {
        dayKey = key;
        dayStats = { peak: total, peakTs: ts, min: total };
        return;
      }
      if (total > dayStats.peak) {
        dayStats.peak = total;
        dayStats.peakTs = ts;
      }
      if (total < dayStats.min) {
        dayStats.min = total;
      }
    };

    for (let index = 1; index < snapshotData.length; index += 1) {
      const cur = snapshotData[index];
      const dt = cur.timestamp - prev.timestamp;
      const continuous = Number.isFinite(dt) && dt > 0 && dt <= gapThreshold;
      updateDayStats(cur.timestamp, cur.total);

      if (!continuous) {
        // Lompatan lintas lubang data tidak boleh menghasilkan peristiwa apa pun kecuali data_gap.
        if (Number.isFinite(dt) && dt > gapThreshold) {
          addEvent(
            "data_gap",
            null,
            cur.timestamp,
            { dur: formatGapDuration(dt) },
            `Rekaman terputus ${formatGapDuration(dt)}`
          );
        }
        const monthKey = getWibMonthKey(cur.timestamp);
        if (monthKey !== currentMonth) {
          currentMonth = monthKey;
          serverMonthMax.clear();
        }
        cur.onlineList.forEach((entry) => {
          everOnline.add(entry.id);
          lastSeen.set(entry.id, { value: safeInt(entry.value), name: entry.name });
          const known = serverMonthMax.get(entry.id);
          if (known === undefined || safeInt(entry.value) > known) {
            serverMonthMax.set(entry.id, safeInt(entry.value));
          }
        });
        offlineMap.clear();
        hidden.clear();
        streaks.clear();
        dropRef.clear();
        zeroSince.clear();
        zeroPeak.clear();
        zeroEmitted.clear();
        emptySince.clear();
        fallenSet.clear();
        cur.onlineList.forEach((entry) => {
          const gapValue = safeInt(entry.value);
          if (!firstSeenTs.has(entry.id)) firstSeenTs.set(entry.id, cur.timestamp);
          serverPeak.set(entry.id, Math.max(serverPeak.get(entry.id) || 0, gapValue));
          serverMaxSeen.set(entry.id, Math.max(serverMaxSeen.get(entry.id) || 0, gapValue));
          if (gapValue === 0 && !emptySince.has(entry.id)) emptySince.set(entry.id, cur.timestamp);
        });
        maxTotal = Math.max(maxTotal, cur.total);
        prev = cur;
        continue;
      }

      const monthKey = getWibMonthKey(cur.timestamp);
      if (monthKey !== currentMonth) {
        currentMonth = monthKey;
        serverMonthMax.clear();
        prev.onlineList.forEach((entry) => serverMonthMax.set(entry.id, safeInt(entry.value)));
      }
      const nameFor = (entry) =>
        entry?.name || truncateText(names.get(entry?.id) || entry?.id || "Server", 32);
      const onlineIds = new Set(cur.onlineList.map((entry) => entry.id));

      // 1) Per server: streak, recovery, surge/plunge, milestone, full, record.
      cur.onlineList.forEach((entry) => {
        const before = prev.entries.get(entry.id);
        const beforeOnline = Boolean(before && before.online);
        if (!firstSeenTs.has(entry.id)) firstSeenTs.set(entry.id, cur.timestamp);
        if (!serverPeak.has(entry.id)) serverPeak.set(entry.id, 0);
        if (!serverMaxSeen.has(entry.id)) serverMaxSeen.set(entry.id, 0);
        if (!beforeOnline) {
          streaks.delete(entry.id);
          const freshValue = safeInt(entry.value);
          serverMaxSeen.set(entry.id, Math.max(serverMaxSeen.get(entry.id) || 0, freshValue));
          serverPeak.set(entry.id, Math.max(serverPeak.get(entry.id) || 0, freshValue));
          return;
        }
        const beforeValue = safeInt(before.value);
        const afterValue = safeInt(entry.value);
        const diff = afterValue - beforeValue;
        const name = nameFor(entry);

        // went_empty: dari >=10 ke 0 dan bertahan >= 1 jam.
        if (afterValue === 0 && beforeValue >= 10 && !zeroSince.has(entry.id)) {
          zeroSince.set(entry.id, cur.timestamp);
          zeroPeak.set(entry.id, Math.max(serverPeak.get(entry.id) || 0, beforeValue));
          zeroEmitted.delete(entry.id);
        }
        if (afterValue === 0) {
          if (
            zeroSince.has(entry.id) &&
            !zeroEmitted.has(entry.id) &&
            cur.timestamp - zeroSince.get(entry.id) >= 3600
          ) {
            zeroEmitted.add(entry.id);
            addEvent("went_empty", entry.id, cur.timestamp, {
              s: name,
              peak: fmtInt(zeroPeak.get(entry.id) || beforeValue),
            });
          }
        } else {
          zeroSince.delete(entry.id);
          zeroPeak.delete(entry.id);
          zeroEmitted.delete(entry.id);
        }

        // revived: kosong >= 24 jam lalu kembali >= 5 pemain.
        if (afterValue === 0) {
          if (!emptySince.has(entry.id)) emptySince.set(entry.id, cur.timestamp);
        } else {
          if (
            afterValue >= 5 &&
            emptySince.has(entry.id) &&
            cur.timestamp - emptySince.get(entry.id) >= 24 * 3600
          ) {
            const emptyDuration = cur.timestamp - emptySince.get(entry.id);
            addEvent("revived", entry.id, cur.timestamp, {
              s: name,
              now: fmtInt(afterValue),
              hari: fmtInt(Math.max(1, Math.floor(emptyDuration / 86400))),
            });
          }
          emptySince.delete(entry.id);
        }

        // fallen: masuk BEKAS RAMAI (rec >= 30 dan pemain sekarang <= 10% rec).
        let externalRecord = 0;
        if (opts.recordsById) {
          externalRecord =
            typeof opts.recordsById.get === "function"
              ? opts.recordsById.get(entry.id) || 0
              : opts.recordsById[entry.id] || 0;
        }
        const recNow = Math.max(serverPeak.get(entry.id) || 0, afterValue, safeInt(externalRecord));
        serverPeak.set(entry.id, Math.max(serverPeak.get(entry.id) || 0, afterValue));
        const isFallen = recNow >= 30 && afterValue <= recNow * 0.1;
        if (isFallen) {
          if (!fallenSet.has(entry.id)) {
            fallenSet.add(entry.id);
            addEvent("fallen", entry.id, cur.timestamp, {
              s: name,
              now: fmtInt(afterValue),
              rec: fmtInt(recNow),
            });
          }
        } else {
          fallenSet.delete(entry.id);
        }

        // Streak: langkah berurutan searah; selisih 0 memutus.
        let st = streaks.get(entry.id);
        if (diff === 0) {
          st = { dir: 0, count: 0, sum: 0 };
        } else {
          const dir = diff > 0 ? 1 : -1;
          if (st && st.dir === dir) {
            st = { dir, count: st.count + 1, sum: st.sum + diff };
          } else {
            st = { dir, count: 1, sum: diff };
          }
        }
        streaks.set(entry.id, st);
        if (st.dir > 0 && st.count >= 5) {
          addEvent("streak_up", entry.id, cur.timestamp, {
            s: name,
            n: fmtInt(st.count),
            d: fmtInt(Math.abs(st.sum)),
            p: fmtInt(afterValue),
          });
        } else if (st.dir < 0 && st.count >= 5) {
          addEvent("streak_down", entry.id, cur.timestamp, {
            s: name,
            n: fmtInt(st.count),
            d: fmtInt(Math.abs(st.sum)),
            p: fmtInt(afterValue),
          });
        }

        // Recovery: sempat jatuh, lalu kembali mendekati angka sebelum jatuh.
        const ref = dropRef.get(entry.id);
        if (ref) {
          if (cur.timestamp - ref.ts > 12 * 3600) {
            dropRef.delete(entry.id);
          } else if (diff >= 0 && afterValue >= Math.max(ref.before * 0.95, ref.before - 1)) {
            addEvent("recovery", entry.id, cur.timestamp, {
              s: name,
              p: fmtInt(afterValue),
              dur: formatGapDuration(cur.timestamp - ref.ts),
            });
            dropRef.delete(entry.id);
          }
        }

        // Surge / plunge (+ versi big).
        if (diff > 0) {
          const pct = beforeValue > 0 ? (diff / beforeValue) * 100 : 100;
          const big = diff >= 75 || pct >= 35;
          if (diff >= 10 && pct >= 10) {
            addEvent(big ? "surge_big" : "surge", entry.id, cur.timestamp, {
              s: name,
              d: fmtInt(diff),
              p: fmtInt(afterValue),
              from: fmtInt(beforeValue),
              pct: fmtDec1(pct),
            });
          }
        } else if (diff < 0) {
          const absDiff = -diff;
          const pct = beforeValue > 0 ? (absDiff / beforeValue) * 100 : 0;
          const big = absDiff >= 75 || pct >= 35;
          if (beforeValue > 0 && absDiff >= 10 && pct >= 10) {
            addEvent(big ? "plunge_big" : "plunge", entry.id, cur.timestamp, {
              s: name,
              d: fmtInt(absDiff),
              p: fmtInt(afterValue),
              from: fmtInt(beforeValue),
              pct: fmtDec1(pct),
            });
            dropRef.set(entry.id, { before: beforeValue, ts: cur.timestamp });
          }
        }

        // Milestone 100 / 250 / 500 / 750 / 1000.
        const upCrossed = NEWS_MILESTONES.filter((mark) => beforeValue < mark && afterValue >= mark);
        if (upCrossed.length) {
          addEvent("milestone_up", entry.id, cur.timestamp, {
            s: name,
            mark: fmtInt(upCrossed[upCrossed.length - 1]),
            p: fmtInt(afterValue),
          });
        }
        const downCrossed = NEWS_MILESTONES.filter((mark) => beforeValue >= mark && afterValue < mark);
        if (downCrossed.length) {
          addEvent("milestone_down", entry.id, cur.timestamp, {
            s: name,
            mark: fmtInt(downCrossed[downCrossed.length - 1]),
            p: fmtInt(afterValue),
          });
        }

        // Penuh: melewati 95% slot.
        const cap = safeInt(entry.cap);
        const beforeCap = safeInt(before.cap);
        const nowFull = cap > 0 && afterValue / cap > 0.95;
        const beforeFull = Boolean(beforeOnline && beforeCap > 0 && beforeValue / beforeCap > 0.95);
        if (nowFull && !beforeFull) {
          addEvent("full", entry.id, cur.timestamp, {
            s: name,
            p: fmtInt(afterValue),
            cap: fmtInt(cap),
            free: fmtInt(Math.max(0, cap - afterValue)),
            occ_pct: fmtDec1((afterValue / cap) * 100),
          });
        }

        // Record bulan ini (tertinggi baru di bulan WIB yang sama).
        const serverMax = serverMonthMax.get(entry.id);
        if (serverMax !== undefined && afterValue > serverMax) {
          addEvent("record_server", entry.id, cur.timestamp, {
            s: name,
            p: fmtInt(afterValue),
            rec: fmtInt(serverMax),
          });
        }
        serverMonthMax.set(entry.id, Math.max(serverMax === undefined ? afterValue : serverMax, afterValue));
        lastSeen.set(entry.id, { value: afterValue, name });
      });

      // 2) Server yang hilang / offline (3 snapshot bersambung) + comeback / new listing.
      everOnline.forEach((id) => {
        if (onlineIds.has(id)) {
          return;
        }
        const prior = offlineMap.get(id);
        const last = lastSeen.get(id);
        const state = prior
          ? { ...prior, count: prior.count + 1 }
          : {
              count: 1,
              sinceTs: cur.timestamp,
              lastValue: last ? last.value : 0,
              name: last ? last.name : truncateText(names.get(id) || id, 32),
            };
        offlineMap.set(id, state);
        streaks.delete(id);
        if (state.count >= 3 && !hidden.has(id)) {
          hidden.add(id);
          addEvent("offline", id, cur.timestamp, {
            s: state.name,
            from: fmtInt(state.lastValue),
            time: wibTimeLabel(cur.timestamp),
          });
        }
      });

      cur.onlineList.forEach((entry) => {
        const off = offlineMap.get(entry.id);
        const wasHidden = hidden.has(entry.id);
        if (wasHidden) {
          hidden.delete(entry.id);
          addEvent("comeback", entry.id, cur.timestamp, {
            s: nameFor(entry),
            p: fmtInt(safeInt(entry.value)),
            dur: formatGapDuration(cur.timestamp - (off ? off.sinceTs : cur.timestamp)),
          });
          offlineMap.delete(entry.id);
        } else if (!everOnline.has(entry.id)) {
          addEvent("new_listing", entry.id, cur.timestamp, {
            s: nameFor(entry),
            p: fmtInt(safeInt(entry.value)),
          });
        }
        if (off) {
          offlineMap.delete(entry.id);
        }
        everOnline.add(entry.id);
      });

      // 3) Salip / top 3 (hanya top 15, selisih sekarang >= 10).
      const prevRank = new Map();
      prev.onlineList.slice(0, 15).forEach((entry, rankIndex) => prevRank.set(entry.id, rankIndex + 1));
      const curTop = cur.onlineList.slice(0, 15);
      for (let rankIndex = 0; rankIndex + 1 < curTop.length; rankIndex += 1) {
        const ahead = curTop[rankIndex];
        const behind = curTop[rankIndex + 1];
        const aheadPrev = prevRank.get(ahead.id);
        const behindPrev = prevRank.get(behind.id);
        if (aheadPrev === undefined || behindPrev === undefined) {
          continue;
        }
        const gap = safeInt(ahead.value) - safeInt(behind.value);
        if (aheadPrev > behindPrev && gap >= 10) {
          const rank = rankIndex + 1;
          const payload = {
            s: nameFor(ahead),
            other: nameFor(behind),
            rank: fmtInt(rank),
            d: fmtInt(gap),
            p: fmtInt(safeInt(ahead.value)),
          };
          addEvent(rank <= 3 ? "rank_top3" : "overtake", ahead.id, cur.timestamp, payload);
        }
      }

      // 4) Breadth: >=70% server bergerak searah.
      let upCount = 0;
      let downCount = 0;
      cur.onlineList.forEach((entry) => {
        const before = prev.entries.get(entry.id);
        if (!before || !before.online) {
          return;
        }
        const delta = safeInt(entry.value) - safeInt(before.value);
        if (delta > 0) {
          upCount += 1;
        } else if (delta < 0) {
          downCount += 1;
        }
      });
      const moved = upCount + downCount;
      if (moved >= 3) {
        if (upCount / moved >= 0.7) {
          addEvent("breadth_up", null, cur.timestamp, {
            up: fmtInt(upCount),
            down: fmtInt(downCount),
          });
        } else if (downCount / moved >= 0.7) {
          addEvent("breadth_down", null, cur.timestamp, {
            down: fmtInt(downCount),
            up: fmtInt(upCount),
          });
        }
      }

      // 5) Konsentrasi: top-3 share melewati 40 / 50 / 60%.
      const top3Now = Number(cur.top3Share) || 0;
      const top3Prev = Number(prev.top3Share) || 0;
      let crossedStep = null;
      NEWS_CONCENTRATION_STEPS.forEach((step) => {
        if ((top3Prev < step && top3Now >= step) || (top3Prev >= step && top3Now < step)) {
          crossedStep = step;
        }
      });
      if (crossedStep !== null) {
        addEvent("concentration", null, cur.timestamp, { top3: fmtDec1(top3Now) });
      }

      // 6) Rekor ISSG (minimal 8 titik).
      if (index >= 7 && cur.total > maxTotal) {
        addEvent("record_issg", null, cur.timestamp, { p: fmtInt(cur.total) });
      }
      maxTotal = Math.max(maxTotal, cur.total);

      // 7) Prime time 19.00 & rekap hari 23.59 WIB.
      const prevParts = wibParts(prev.timestamp);
      const curParts = wibParts(cur.timestamp);
      const prevMin = prevParts.hour * 60 + prevParts.minute;
      const curMin = curParts.hour * 60 + curParts.minute;
      if (prevParts.dayIndex === curParts.dayIndex) {
        if (prevMin < 19 * 60 && curMin >= 19 * 60) {
          addEvent("prime_open", null, cur.timestamp, { p: fmtInt(cur.total) });
        }
        if (prevMin < 23 * 60 + 30 && curMin >= 23 * 60 + 30) {
          addEvent("daily_wrap", null, cur.timestamp, {
            peak: fmtInt(dayStats.peak),
            time: wibTimeLabel(dayStats.peakTs),
            min: fmtInt(dayStats.min),
          });
        }
      }

      // 8) vs jam yang sama kemarin (toleransi +-1 jam, data range=7d).
      if (yesterday.length) {
        const y = findYesterday(cur.timestamp, cur.total);
        if (y && Math.abs(y.pct) >= 15) {
          addEvent("vs_yesterday", null, cur.timestamp, {
            sign: y.pct < 0 ? "-" : "+",
            yPct: fmtDec1(Math.abs(y.pct)),
            p: fmtInt(cur.total),
            from: fmtInt(y.value),
          });
        }
      }

      prev = cur;
    }

    // Memori cerita: "Ke-2 hari ini", "Ke-3 hari ini" untuk jenis+server yang sama di hari WIB sama.
    const memory = new Map();
    events.forEach((event) => {
      const key = `${event.type}|${event.serverId || "__issg__"}|${getWibDayKey(event.t)}`;
      const count = (memory.get(key) || 0) + 1;
      memory.set(key, count);
      event.repeat = count;
    });

    events.sort((left, right) => {
      if (right.t !== left.t) {
        return right.t - left.t;
      }
      const priorityDiff =
        (EVENT_LEVEL_PRIORITY[right.level] || 2) - (EVENT_LEVEL_PRIORITY[left.level] || 2);
      if (priorityDiff !== 0) {
        return priorityDiff;
      }
      return left.text.localeCompare(right.text);
    });
    return events.slice(0, MAX_NEWS_EVENTS);
  }

  function getPulseStatusForSlice(points, rangeKey) {
    if (!Array.isArray(points) || points.length < 4) {
      return "Menunggu sinyal";
    }
    const metrics = computeSeriesMetrics(points, rangeKey);
    const latest = points[points.length - 1].v;
    if (!(metrics.max > 0)) {
      return "Traffic stabil";
    }
    if (latest >= 0.95 * metrics.max) {
      return "ISSG sedang peak";
    }
    if (latest <= 1.08 * metrics.min) {
      return "ISSG sedang sepi";
    }
    const rate = Number.isFinite(metrics.rate) ? metrics.rate : 0;
    const threshold = (metrics.median || 0) * 0.03;
    if (rate > threshold) {
      return "Traffic naik";
    }
    if (rate < -threshold) {
      return "Traffic turun";
    }
    return "Traffic stabil";
  }

  function getPulseStatusAt(model, index) {
    if (!model || index < 0 || index >= model.snapshots.length) {
      return "Menunggu sinyal";
    }
    const cached = model.pulseStatuses[index];
    if (cached) {
      return cached;
    }
    const points = model.worldPoints.slice(0, index + 1);
    const status = getPulseStatusForSlice(points, model.rangeKey);
    model.pulseStatuses[index] = status;
    return status;
  }

  function getPulseTone(status) {
    if (status === "ISSG sedang peak") {
      return "is-peak";
    }
    if (status === "Traffic naik") {
      return "is-up";
    }
    if (status === "ISSG sedang sepi" || status === "Traffic turun") {
      return "is-dim";
    }
    return "is-neutral";
  }

  function buildWorldModel(rangeKey, snapshotsRaw) {
    const gapThreshold = getChartGapThresholdSeconds(rangeKey);
    const serverNames = new Map();
    (state.servers || []).forEach((server) => {
      if (server && server.id) {
        serverNames.set(server.id, getServerDisplayName(server));
      }
    });
    const rawSnapshots = (Array.isArray(snapshotsRaw) ? snapshotsRaw : [])
      .slice()
      .sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0));
    const snapshotData = [];
    let baselineEntries = new Map();

    rawSnapshots.forEach((snapshot, snapshotIndex) => {
      const timestamp = Number(snapshot.timestamp) || 0;
      const entries = new Map();
      (snapshot.entries || []).forEach((entry) => {
        if (!entry || !entry.ip) {
          return;
        }
        const id = serverIdOf(entry);
        const rawName = entry.hostname || serverNames.get(id) || id;
        if (!serverNames.has(id)) {
          serverNames.set(id, rawName);
        }
        entries.set(id, {
          ...entry,
          id,
          name: truncateText(rawName, 32),
          value: Math.max(0, safeInt(entry.onlinePlayers)),
          cap: Math.max(0, safeInt(entry.maxplayers)),
          online: entryIsOnline(entry),
        });
      });

      const onlineList = Array.from(entries.values())
        .filter((entry) => entry.online)
        .sort((left, right) => {
          if (right.value !== left.value) {
            return right.value - left.value;
          }
          return left.id.localeCompare(right.id);
        });
      const players = onlineList.filter((entry) => entry.value > 0);
      const sumPlayers = players.reduce((sum, entry) => sum + entry.value, 0);
      const snapshotTotalNumber = Number(snapshot.totalPlayers ?? snapshot.issg);
      const total =
        Number.isFinite(snapshotTotalNumber) && snapshotTotalNumber > 0 ? snapshotTotalNumber : sumPlayers;
      onlineList.forEach((entry, rankIndex) => {
        entry.rank = rankIndex + 1;
        entry.share = total > 0 ? (entry.value / total) * 100 : 0;
      });

      if (snapshotIndex === 0) {
        baselineEntries = new Map();
        entries.forEach((entry, id) => {
          baselineEntries.set(id, { value: entry.value, online: entry.online });
        });
      }

      entries.forEach((entry, id) => {
        const base = baselineEntries.get(id);
        let changePct = null;
        let tone = "neutral";
        if (base && base.online && base.value >= 10 && entry.online) {
          changePct = ((entry.value - base.value) / base.value) * 100;
          if (Number.isFinite(changePct) && Math.abs(changePct) > 2) {
            tone = changePct > 0 ? "up" : "down";
          } else {
            changePct = Number.isFinite(changePct) ? changePct : null;
          }
        }
        entry.changePct = changePct;
        entry.tone = tone;
      });

      const top3Value = players.slice(0, 3).reduce((sum, entry) => sum + entry.value, 0);
      const top3Share = total > 0 ? (top3Value / total) * 100 : 0;
      const gini = computeGini(players.map((entry) => entry.value));
      const snapshotActive = getSnapshotActiveFromSnapshot(snapshot);
      snapshotData.push({
        timestamp,
        total,
        activeServers: snapshotActive === null ? players.length : snapshotActive,
        entries,
        onlineList,
        players,
        top3Share,
        gini,
        pulseStatus: "",
      });
    });

    const worldPoints = snapshotData.map((slice) => ({ t: slice.timestamp, v: slice.total, cap: 0 }));
    const weekSnapshots =
      typeof state !== "undefined" && Array.isArray(state.weekSnapshots) ? state.weekSnapshots : [];
    const recordsById = new Map();
    let watchModel = null;
    try {
      if (typeof window !== "undefined" && window.SampWatch && typeof window.SampWatch.getModel === "function") {
        watchModel = window.SampWatch.getModel();
      }
    } catch (error) {
      watchModel = null;
    }
    if (watchModel && Array.isArray(watchModel.servers)) {
      watchModel.servers.forEach((server) => {
        if (server && server.id) recordsById.set(server.id, Number(server.rec) || 0);
      });
    }
    const events = buildWorldEvents(snapshotData, gapThreshold, serverNames, {
      yesterdaySnapshots: weekSnapshots,
      recordsById,
    });
    if (watchModel && snapshotData.length) {
      const abandonedCount = Number(watchModel.counts && watchModel.counts.TERBENGKALAI) || 0;
      if (abandonedCount > 0) {
        const story = getStoryNewsEngine();
        const latestTs = snapshotData[snapshotData.length - 1].timestamp;
        const text =
          (story && typeof story.renderNews === "function"
            ? story.renderNews("abandoned", { n: fmtInt(abandonedCount) }, `abandoned|${abandonedCount}`)
            : "") || `${fmtInt(abandonedCount)} server resmi terbengkalai minggu ini`;
        events.push({
          type: "abandoned",
          serverId: null,
          t: latestTs,
          text,
          level: getEventLevel("abandoned", story),
          repeat: 1,
        });
      }
    }

    let movers = { gainers: [], losers: [] };
    if (snapshotData.length >= 2) {
      const first = snapshotData[0];
      const last = snapshotData[snapshotData.length - 1];
      const ids = new Set([...first.entries.keys(), ...last.entries.keys()]);
      const diffs = [];
      ids.forEach((id) => {
        const beforeEntry = first.entries.get(id);
        const afterEntry = last.entries.get(id);
        const beforeValue = beforeEntry && beforeEntry.online ? beforeEntry.value : 0;
        const afterValue = afterEntry && afterEntry.online ? afterEntry.value : 0;
        const diff = afterValue - beforeValue;
        if (diff === 0) {
          return;
        }
        const nameSource = afterEntry?.hostname || beforeEntry?.hostname || serverNames.get(id) || id;
        diffs.push({ id, diff, name: truncateText(nameSource, 32) });
      });
      movers = {
        gainers: diffs
          .filter((item) => item.diff > 0)
          .sort((a, b) => b.diff - a.diff || a.name.localeCompare(b.name))
          .slice(0, 5),
        losers: diffs
          .filter((item) => item.diff < 0)
          .sort((a, b) => a.diff - b.diff || a.name.localeCompare(b.name))
          .slice(0, 5),
      };
    }

    return {
      rangeKey,
      gapThreshold,
      serverNames,
      snapshots: snapshotData,
      worldPoints,
      pulseStatuses: new Array(snapshotData.length).fill(""),
      events,
      movers,
      latestTs: snapshotData.length ? snapshotData[snapshotData.length - 1].timestamp : 0,
      newEventThreshold: null,
    };
  }

  function buildHeatmapModel(snapshots) {
    const usable = (Array.isArray(snapshots) ? snapshots : [])
      .map((snapshot) => ({
        timestamp: Number(snapshot?.timestamp),
        total: getTotalFromSnapshot(snapshot),
      }))
      .filter((snapshot) => Number.isFinite(snapshot.timestamp) && snapshot.timestamp > 0)
      .sort((a, b) => a.timestamp - b.timestamp);
    const empty = {
      available: false,
      filled: 0,
      totalCells: HEAT_TOTAL_CELLS,
      rows: [],
      summary: "",
      maxAvg: 0,
    };
    if (!usable.length) {
      return empty;
    }
    const latestParts = wibParts(usable[usable.length - 1].timestamp);
    const latestDayIndex = latestParts.dayIndex;
    const sums = Array.from({ length: HEAT_DAYS }, () => Array(HEAT_COLS).fill(0));
    const counts = Array.from({ length: HEAT_DAYS }, () => Array(HEAT_COLS).fill(0));

    usable.forEach((snapshot) => {
      const parts = wibParts(snapshot.timestamp);
      const dayOffset = latestDayIndex - parts.dayIndex;
      if (dayOffset < 0 || dayOffset >= HEAT_DAYS) {
        return;
      }
      const row = HEAT_DAYS - 1 - dayOffset;
      const col = Math.floor(parts.hour / HEAT_BLOCK_HOURS);
      sums[row][col] += snapshot.total;
      counts[row][col] += 1;
    });

    let filled = 0;
    let maxAvg = 0;
    let busy = null;
    let quiet = null;
    const rows = [];
    for (let row = 0; row < HEAT_DAYS; row += 1) {
      const dayIndex = latestDayIndex - (HEAT_DAYS - 1) + row;
      const date = new Date(dayIndex * 86400000);
      const weekday = date.getUTCDay();
      const day = date.getUTCDate();
      const month = date.getUTCMonth() + 1;
      const rowLabel = `${WEEKDAYS_SHORT[weekday]} ${pad2(day)}`;
      const fullDay = `${WEEKDAYS_FULL[weekday]} ${pad2(day)} ${MONTHS_SHORT[month - 1]}`;
      const cells = [];
      for (let col = 0; col < HEAT_COLS; col += 1) {
        const count = counts[row][col];
        const avg = count > 0 ? sums[row][col] / count : null;
        if (avg !== null) {
          filled += 1;
          maxAvg = Math.max(maxAvg, avg);
          if (!busy || avg > busy.avg) {
            busy = { avg, rowLabel, fullDay, weekday, col, count };
          }
          if (!quiet || avg < quiet.avg) {
            quiet = { avg, rowLabel, fullDay, weekday, col, count };
          }
        }
        cells.push({ avg, count });
      }
      rows.push({ rowLabel, fullDay, cells });
    }

    const available = filled / HEAT_TOTAL_CELLS >= 0.5;
    const describe = (cell) => {
      if (!cell) {
        return "";
      }
      const startHour = pad2(cell.col * HEAT_BLOCK_HOURS);
      const endHour = pad2((cell.col * HEAT_BLOCK_HOURS + HEAT_BLOCK_HOURS) % 24);
      return `${WEEKDAYS_FULL[cell.weekday]} ${startHour}.00-${endHour}.00 WIB`;
    };
    return {
      available,
      filled,
      totalCells: HEAT_TOTAL_CELLS,
      rows,
      maxAvg,
      summary:
        busy && quiet
          ? `ISSG paling ramai ${describe(busy)}, paling sunyi ${describe(quiet)}.`
          : "",
    };
  }

  function findNearestIndex(snapshots, targetTs) {
    if (!snapshots || !snapshots.length) {
      return -1;
    }
    let bestIndex = 0;
    let bestDistance = Infinity;
    snapshots.forEach((snapshot, index) => {
      const distance = Math.abs(snapshot.timestamp - targetTs);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });
    return bestIndex;
  }

  // ---- Squarified treemap (pure JS, pixel coordinates) ----

  function worstAspect(row, rowArea, side) {
    if (!row.length || !(rowArea > 0) || !(side > 0)) {
      return Infinity;
    }
    let maxArea = 0;
    let minArea = Infinity;
    row.forEach((item) => {
      maxArea = Math.max(maxArea, item.area);
      minArea = Math.min(minArea, item.area);
    });
    if (!(minArea > 0)) {
      return Infinity;
    }
    const sideSquared = side * side;
    const areaSquared = rowArea * rowArea;
    return Math.max((sideSquared * maxArea) / areaSquared, areaSquared / (sideSquared * minArea));
  }

  function layoutTreemap(items, width, height) {
    const rects = [];
    if (!Array.isArray(items) || !items.length || !(width > 0) || !(height > 0)) {
      return rects;
    }
    const usable = items.filter((item) => item && Number.isFinite(item.value) && item.value > 0);
    const total = usable.reduce((sum, item) => sum + item.value, 0);
    if (!(total > 0)) {
      return rects;
    }
    const scale = (width * height) / total;
    const remaining = usable.map((item) => ({ item, area: item.value * scale }));
    let rx = 0;
    let ry = 0;
    let rw = width;
    let rh = height;
    let cursor = 0;

    while (cursor < remaining.length && rw > 0 && rh > 0) {
      const side = Math.min(rw, rh);
      const row = [remaining[cursor]];
      let rowArea = remaining[cursor].area;
      let next = cursor + 1;
      while (next < remaining.length) {
        const candidateArea = remaining[next].area;
        const currentWorst = worstAspect(row, rowArea, side);
        const nextWorst = worstAspect([...row, remaining[next]], rowArea + candidateArea, side);
        if (nextWorst <= currentWorst) {
          row.push(remaining[next]);
          rowArea += candidateArea;
          next += 1;
        } else {
          break;
        }
      }

      if (rw >= rh) {
        const colWidth = rowArea / rh;
        let cy = ry;
        row.forEach((entry) => {
          const cellHeight = entry.area / colWidth;
          rects.push({ item: entry.item, x: rx, y: cy, w: colWidth, h: cellHeight });
          cy += cellHeight;
        });
        rx += colWidth;
        rw -= colWidth;
      } else {
        const rowHeight = rowArea / rw;
        let cx = rx;
        row.forEach((entry) => {
          const cellWidth = entry.area / rowHeight;
          rects.push({ item: entry.item, x: cx, y: ry, w: cellWidth, h: rowHeight });
          cx += cellWidth;
        });
        ry += rowHeight;
        rh -= rowHeight;
      }
      cursor = next;
    }
    return rects;
  }

  // ---- Pointer / tooltip helpers ----

  function hideTip() {
    const tip = byId("worldMapTip");
    if (tip) {
      tip.hidden = true;
      tip.innerHTML = "";
    }
  }

  function showTip(cellId, clientX, clientY) {
    const tip = byId("worldMapTip");
    const info = worldState.cellInfo.get(cellId);
    if (!tip || !info) {
      return;
    }
    const card = tip.parentElement;
    if (!card) {
      return;
    }
    tip.innerHTML = `<strong>${escapeHtml(info.title)}</strong>${info.lines
      .map((line) => `<span>${escapeHtml(line)}</span>`)
      .join("")}`;
    tip.hidden = false;
    const cardRect = card.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const tipWidth = tipRect.width || 200;
    const tipHeight = tipRect.height || 64;
    let left = clientX - cardRect.left + 14;
    let top = clientY - cardRect.top + 14;
    if (left + tipWidth > cardRect.width - 8) {
      left = Math.max(8, clientX - cardRect.left - tipWidth - 14);
    }
    if (top + tipHeight > cardRect.height - 8) {
      top = Math.max(8, clientY - cardRect.top - tipHeight - 14);
    }
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  // ---- Rendering ----

  function showMapEmpty(container, text) {
    let emptyEl = container.querySelector(".world-map-empty");
    worldState.cellEls.forEach((cell) => cell.remove());
    worldState.cellEls.clear();
    worldState.cellInfo.clear();
    if (!emptyEl) {
      emptyEl = document.createElement("p");
      emptyEl.className = "world-map-empty";
      container.appendChild(emptyEl);
    }
    emptyEl.textContent = text;
  }

  function renderSignal() {
    const textEl = byId("worldSignalText");
    const dot = typeof document !== "undefined" ? document.querySelector(".world-pulse-dot") : null;
    const model = worldState.model;
    const hasData = Boolean(model && model.snapshots.length);
    if (textEl) {
      textEl.textContent = hasData
        ? `Sinyal terakhir ${relTimeLabel(Date.now() / 1000 - model.latestTs)}`
        : "Menunggu sinyal";
    }
    if (dot) {
      dot.classList.toggle("is-live", hasData);
    }
  }

  function getSkyApi() {
    if (typeof SampSky !== "undefined" && SampSky) return SampSky;
    if (typeof window !== "undefined" && window.SampSky) return window.SampSky;
    if (typeof globalThis !== "undefined" && globalThis.SampSky) return globalThis.SampSky;
    return null;
  }

  function ukuranText(n) {
    const sky = getSkyApi();
    if (!sky || typeof sky.ukuran !== "function") return "";
    const text = sky.ukuran(n);
    return text ? `≈ ${text}` : "";
  }

  function renderPulse(model, index) {
    const populationEl = byId("worldPopulation");
    const sizeEl = byId("worldPopulationSize");
    const statusEl = byId("worldPulseStatus");
    const activeEl = byId("worldActive");
    const clockEl = byId("worldClock");
    const lastSignalEl = byId("worldLastSignal");
    if (!model || index < 0 || index >= model.snapshots.length) {
      if (populationEl) populationEl.textContent = "—";
      if (sizeEl) sizeEl.textContent = "";
      if (statusEl) {
        statusEl.textContent = "Menunggu sinyal";
        statusEl.className = "world-pulse-status";
      }
      if (activeEl) activeEl.textContent = "—";
      if (clockEl) clockEl.textContent = "--.-- WIB";
      if (lastSignalEl) lastSignalEl.textContent = "—";
      return;
    }
    const slice = model.snapshots[index];
    const status = getPulseStatusAt(model, index);
    if (populationEl) populationEl.textContent = fmtInt(slice.total);
    if (sizeEl) sizeEl.textContent = ukuranText(slice.total);
    if (statusEl) {
      statusEl.textContent = status;
      statusEl.className = `world-pulse-status ${getPulseTone(status)}`;
    }
    if (activeEl) activeEl.textContent = fmtInt(slice.activeServers);
    if (clockEl) clockEl.textContent = `${wibTimeLabel(slice.timestamp)} WIB`;
    if (lastSignalEl) lastSignalEl.textContent = wibTimeLabel(model.latestTs);
  }

  function renderTimeControls(model, index) {
    const slider = byId("worldSlider");
    const playBtn = byId("worldPlayBtn");
    const labelEl = byId("worldTimeLabel");
    const gapEl = byId("worldGapNotice");
    const count = model ? model.snapshots.length : 0;
    if (slider) {
      slider.min = "0";
      slider.max = String(Math.max(0, count - 1));
      slider.value = String(Math.max(0, index));
      slider.disabled = count < 2;
      slider.setAttribute("aria-valuetext", count ? wibShortDate(model.snapshots[Math.max(0, index)].timestamp) : "Belum ada data");
    }
    if (playBtn) {
      playBtn.disabled = count < 2;
      playBtn.textContent = worldState.playing ? "Jeda" : "Play";
      playBtn.setAttribute("aria-pressed", worldState.playing ? "true" : "false");
    }
    if (labelEl) {
      if (!count || index < 0) {
        labelEl.textContent = "Langsung";
      } else if (worldState.playing) {
        labelEl.textContent = `Memutar · ${wibShortDate(model.snapshots[index].timestamp)}`;
      } else if (worldState.isLive) {
        labelEl.textContent = "Langsung";
      } else {
        labelEl.textContent = wibShortDate(model.snapshots[index].timestamp);
      }
    }
    if (gapEl) {
      let gapSeconds = 0;
      if (model && index > 0 && index < count) {
        const dt = model.snapshots[index].timestamp - model.snapshots[index - 1].timestamp;
        if (Number.isFinite(dt) && dt > model.gapThreshold) {
          gapSeconds = dt;
        }
      }
      if (gapSeconds > 0) {
        gapEl.hidden = false;
        gapEl.textContent = `Tidak terekam selama ${formatGapDuration(gapSeconds)}`;
      } else {
        gapEl.hidden = true;
        gapEl.textContent = "";
      }
    }
  }

  function updateMapEmptyBox() {
    const box = byId("worldMapEmptyBox");
    if (!box) {
      return;
    }
    let count = 0;
    try {
      if (window.SampWatch && typeof window.SampWatch.getNearEmptyCount === "function") {
        count = Number(window.SampWatch.getNearEmptyCount()) || 0;
      }
    } catch (error) {
      count = 0;
    }
    box.textContent = `Server Kosong (${fmtInt(count)})`;
    box.setAttribute(
      "aria-label",
      `Server Kosong: ${fmtInt(count)} server nyaris tanpa pemain. Buka Server Watch.`
    );
    box.classList.toggle("is-empty", count === 0);
  }

  function renderMap(model, index) {
    const container = byId("worldMap");
    const meta = byId("worldMapMeta");
    if (!container) {
      return;
    }
    hideTip();
    updateMapEmptyBox();
    if (!model || index < 0 || index >= model.snapshots.length) {
      showMapEmpty(container, "Belum ada data untuk dipetakan.");
      if (meta) meta.textContent = "—";
      return;
    }
    const slice = model.snapshots[index];
    const players = slice.players;
    if (meta) {
      meta.textContent = players.length
        ? `${fmtInt(players.length)} server · ${fmtInt(slice.total)} pemain`
        : "Belum ada data";
    }
    if (!players.length) {
      showMapEmpty(container, "Belum ada pemain untuk dipetakan.");
      return;
    }

    const existingEmpty = container.querySelector(".world-map-empty");
    if (existingEmpty) {
      existingEmpty.remove();
    }

    let width = Math.floor(container.clientWidth || 0);
    let height = Math.floor(container.clientHeight || 0);
    if (!width) width = worldState.lastMapWidth || 800;
    if (!height) height = worldState.lastMapHeight || 400;
    worldState.lastMapWidth = width;
    worldState.lastMapHeight = height;

    const items = players.slice(0, MAP_TOP_COUNT).map((entry) => ({
      id: entry.id,
      name: entry.name,
      value: entry.value,
      tone: entry.tone,
      changePct: entry.changePct,
      isOthers: false,
    }));
    if (players.length > MAP_TOP_COUNT) {
      const rest = players.slice(MAP_TOP_COUNT);
      const restValue = rest.reduce((sum, entry) => sum + entry.value, 0);
      if (restValue > 0) {
        items.push({
          id: "__others__",
          name: "Lainnya",
          value: restValue,
          tone: "neutral",
          changePct: null,
          isOthers: true,
          count: rest.length,
        });
      }
    }
    items.sort((left, right) => {
      if (right.value !== left.value) {
        return right.value - left.value;
      }
      return left.id.localeCompare(right.id);
    });

    const rects = layoutTreemap(items, width, height);
    const selectedId = state.selectedServerId || null;
    const keep = new Set();
    worldState.cellInfo.clear();

    rects.forEach(({ item, x, y, w, h }) => {
      if (!(w >= 2) || !(h >= 2)) {
        return;
      }
      keep.add(item.id);
      let cell = worldState.cellEls.get(item.id);
      if (!cell) {
        cell = document.createElement("div");
        cell.innerHTML = '<span class="world-cell-name"></span><span class="world-cell-value"></span>';
        worldState.cellEls.set(item.id, cell);
      }
      if (cell.parentNode !== container) {
        container.appendChild(cell);
      }
      const innerWidth = Math.max(0, w - 2);
      const innerHeight = Math.max(0, h - 2);
      cell.className = `world-cell is-${item.tone}${item.isOthers ? " is-others" : ""}${
        !item.isOthers && item.id === selectedId ? " is-selected" : ""
      }`;
      cell.dataset.id = item.id;
      cell.style.left = `${(x + 1).toFixed(2)}px`;
      cell.style.top = `${(y + 1).toFixed(2)}px`;
      cell.style.width = `${innerWidth.toFixed(2)}px`;
      cell.style.height = `${innerHeight.toFixed(2)}px`;

      const showName = innerWidth >= 46 && innerHeight >= 24;
      const showValue = innerWidth >= 44 && innerHeight >= 40;
      const nameEl = cell.querySelector(".world-cell-name");
      const valueEl = cell.querySelector(".world-cell-value");
      if (nameEl) nameEl.textContent = showName ? item.name : "";
      if (valueEl) valueEl.textContent = showValue ? fmtInt(item.value) : "";

      if (item.isOthers) {
        const share = slice.total > 0 ? (item.value / slice.total) * 100 : 0;
        const lines = [
          `${fmtInt(item.count)} server`,
          `Total ${fmtInt(item.value)} pemain`,
          `Pangsa ${fmtDec1(share)}%`,
        ];
        worldState.cellInfo.set(item.id, { title: "Lainnya", lines });
        cell.setAttribute("aria-label", `Lainnya: ${lines.join(", ")}`);
        cell.removeAttribute("title");
      } else {
        const entry = slice.entries.get(item.id);
        const rank = entry ? entry.rank : null;
        const share = entry ? entry.share : null;
        const changeText =
          item.changePct === null || item.changePct === undefined
            ? "Perubahan: —"
            : `Perubahan: ${fmtSignedPct(item.changePct)}`;
        const lines = [];
        if (rank !== null && rank !== undefined) {
          lines.push(`Peringkat #${fmtInt(rank)}`);
        }
        if (share !== null && share !== undefined) {
          lines.push(`Pangsa ${fmtDec1(share)}%`);
        }
        lines.push(changeText);
        const tipTitle = entry?.name || item.name;
        worldState.cellInfo.set(item.id, { title: tipTitle, lines });
        cell.setAttribute("aria-label", `${tipTitle}: ${lines.join(", ")}`);
        cell.removeAttribute("title");
      }
    });

    worldState.cellEls.forEach((cell, id) => {
      if (!keep.has(id)) {
        cell.remove();
        worldState.cellEls.delete(id);
      }
    });
  }

  function getPinnedServerIds() {
    const out = new Set();
    try {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem("samp.pinnedServers") : null;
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
      // localStorage tidak tersedia / rusak
    }
    return out;
  }

  function getCodeForSeriesId(id) {
    if (!id) {
      return "";
    }
    if (typeof getServerCodeById === "function") {
      const code = getServerCodeById(id);
      if (code) {
        return code;
      }
    }
    return String(id).slice(0, 6).toUpperCase();
  }

  function populateNewsFilters(events) {
    const typeSel = byId("newsTypeFilter");
    if (typeSel) {
      const types = Array.from(new Set(events.map((event) => event.type)));
      const current = worldState.newsType || "";
      typeSel.innerHTML =
        '<option value="">Semua jenis</option>' +
        types
          .map(
            (type) =>
              `<option value="${escapeHtml(type)}">${escapeHtml(EVENT_TYPE_LABELS[type] || type)}</option>`
          )
          .join("");
      typeSel.value = types.includes(current) ? current : "";
      worldState.newsType = typeSel.value || "";
    }
    const hourSel = byId("newsHourFilter");
    if (hourSel) {
      const hours = Array.from(new Set(events.map((event) => wibParts(event.t).hour))).sort(
        (a, b) => b - a
      );
      const current = worldState.newsHour === null || worldState.newsHour === undefined ? "" : String(worldState.newsHour);
      hourSel.innerHTML =
        '<option value="">Semua jam</option>' +
        hours
          .map((hour) => `<option value="${hour}">${pad2(hour)}.00 WIB</option>`)
          .join("");
      hourSel.value = hours.map(String).includes(current) ? current : "";
      worldState.newsHour = hourSel.value;
    }
  }

  function getNewsFilteredEvents(model) {
    const all = model ? model.events || [] : [];
    const tab = worldState.newsTab || "flash";
    const typeFilter = worldState.newsType || "";
    const hourFilter =
      worldState.newsHour === "" || worldState.newsHour === null || worldState.newsHour === undefined
        ? null
        : Number(worldState.newsHour);
    const codeFilter = String(worldState.newsServerCode || "").trim().toLowerCase();
    const pinned = tab === "pinned" ? getPinnedServerIds() : null;
    return all.filter((event) => {
      if (tab === "flash" && event.level !== "FLASH") {
        return false;
      }
      if (pinned && (!event.serverId || !pinned.has(event.serverId))) {
        return false;
      }
      if (typeFilter && event.type !== typeFilter) {
        return false;
      }
      if (hourFilter !== null && Number.isFinite(hourFilter) && wibParts(event.t).hour !== hourFilter) {
        return false;
      }
      if (codeFilter) {
        const code = getCodeForSeriesId(event.serverId).toLowerCase();
        const name = String(event.text || "").toLowerCase();
        if (!code.includes(codeFilter) && !name.includes(codeFilter)) {
          return false;
        }
      }
      return true;
    });
  }

  function renderEvents(model) {
    // Newswire v2 punya modul sendiri; jangan sentuh panel sinyal di tab CERITA.
    if (!byId("worldEvents")) {
      try {
        if (typeof window !== "undefined" && window.SampNewswire && typeof window.SampNewswire.onWorldModel === "function") {
          window.SampNewswire.onWorldModel(model);
        }
      } catch (error) {
        // biarkan modul lain
      }
      return;
    }
    const container = byId("worldEvents");
    const meta = byId("worldEventsMeta");
    const allEvents = model ? model.events || [] : [];
    const activeTab = worldState.newsTab || "flash";
    const tabs = typeof document !== "undefined" ? document.querySelectorAll(".news-tab") : [];
    tabs.forEach((tab) => {
      tab.classList.toggle("is-active", tab.dataset.newsTab === activeTab);
    });
    const signalsPanel = byId("signalsPanel");
    const filtersBox = typeof document !== "undefined" ? document.querySelector(".news-filters") : null;
    const signalsMode = activeTab === "signals";
    if (signalsPanel) signalsPanel.hidden = !signalsMode;
    if (container) container.hidden = signalsMode;
    if (filtersBox) filtersBox.hidden = signalsMode;
    if (signalsMode) {
      if (meta) meta.textContent = "9 indikator";
      if (typeof window !== "undefined" && window.SampSignals && typeof window.SampSignals.render === "function") {
        window.SampSignals.render();
      }
      return;
    }
    populateNewsFilters(allEvents);
    const events = getNewsFilteredEvents(model);
    if (meta) {
      meta.textContent = `${fmtInt(events.length)} / ${fmtInt(allEvents.length)} berita`;
    }
    if (!container) {
      return;
    }
    if (!allEvents.length) {
      container.innerHTML = '<p class="world-empty">Belum ada peristiwa berarti di rentang ini.</p>';
      return;
    }
    if (!events.length) {
      const tab = worldState.newsTab || "flash";
      const message =
        tab === "pinned"
          ? "Belum ada berita dari server yang dipin. Klik ★ di leaderboard untuk pin server."
          : tab === "flash"
            ? "Belum ada berita FLASH di rentang ini. Cek tab ALL."
            : "Tidak ada berita yang cocok dengan filter.";
      container.innerHTML = `<p class="world-empty">${escapeHtml(message)}</p>`;
      return;
    }
    const threshold = model ? model.newEventThreshold : null;
    container.innerHTML = events
      .map((event) => {
        const tone = EVENT_TYPE_TONES[event.type] || "neutral";
        const level = event.level || "UPDATE";
        const isNew = threshold !== null && threshold !== undefined && event.t > threshold;
        const label = EVENT_TYPE_LABELS[event.type] || event.type;
        const flashClass = level === "FLASH" && isNew ? " is-flash" : "";
        const code = event.serverId ? getCodeForSeriesId(event.serverId) : "";
        const repeatLabel = event.repeat > 1 ? `Ke-${event.repeat} hari ini` : "";
        return `<button type="button" class="world-event tone-${tone} level-${level.toLowerCase()}${isNew ? " is-new" : ""}${flashClass}" data-ts="${event.t}" data-server="${escapeHtml(event.serverId || "")}" data-type="${escapeHtml(event.type)}">
          <span class="world-event-dot" aria-hidden="true"></span>
          <span class="world-event-body">
            <span class="world-event-head">
              <span class="news-badge level-${level.toLowerCase()}">${escapeHtml(level)}</span>
              <span class="world-event-type">${escapeHtml(label)}</span>
              ${code ? `<span class="news-code">${escapeHtml(code)}</span>` : ""}
              ${repeatLabel ? `<span class="news-repeat">${escapeHtml(repeatLabel)}</span>` : ""}
              <span class="world-event-time">${wibEventTime(event.t)}</span>
            </span>
            <span class="world-event-text">${escapeHtml(event.text)}</span>
          </span>
        </button>`;
      })
      .join("");
  }

  function buildBriefText(model) {
    if (!model || !model.snapshots.length) {
      return "";
    }
    const latest = model.snapshots[model.snapshots.length - 1];
    const first = model.snapshots[0];
    const lines = [];
    lines.push(`ISSG BRIEF | ${wibShortDate(latest.timestamp)}`);
    let up = 0;
    let down = 0;
    latest.onlineList.forEach((entry) => {
      const base = first.entries.get(entry.id);
      if (!base) {
        return;
      }
      if (entry.value > base.value) {
        up += 1;
      } else if (entry.value < base.value) {
        down += 1;
      }
    });
    lines.push(
      `Total ISSG: ${fmtInt(latest.total)} pemain (${fmtInt(up)} server naik, ${fmtInt(down)} turun sejak ${wibTimeLabel(first.timestamp)} WIB)`
    );
    lines.push("");
    lines.push("TOP 5 SERVER");
    latest.onlineList.slice(0, 5).forEach((entry, index) => {
      const base = first.entries.get(entry.id);
      const diff = base ? entry.value - base.value : 0;
      const code = getCodeForSeriesId(entry.id);
      lines.push(
        `${index + 1}. ${code ? `[${code}] ` : ""}${entry.name}: ${fmtInt(entry.value)} (${fmtSignedInt(diff)})`
      );
    });
    lines.push("");
    lines.push("3 BERITA TERPENTING");
    const priority = { FLASH: 3, UPDATE: 2, RECAP: 1 };
    const topNews = (model.events || [])
      .slice()
      .sort((a, b) => {
        const diff = (priority[b.level] || 0) - (priority[a.level] || 0);
        if (diff !== 0) {
          return diff;
        }
        return b.t - a.t;
      })
      .slice(0, 3);
    topNews.forEach((event) => {
      lines.push(`- [${event.level || "UPDATE"}] ${event.text} (${wibEventTime(event.t)} WIB)`);
    });
    try {
      const watchBrief =
        typeof window !== "undefined" &&
        window.SampWatch &&
        typeof window.SampWatch.getBriefCounts === "function"
          ? window.SampWatch.getBriefCounts(model.events)
          : null;
      if (watchBrief && Number(watchBrief.total) > 0) {
        lines.push("");
        lines.push("SERVER WATCH");
        lines.push(
          `- Server nyaris kosong: ${fmtInt(watchBrief.nearEmpty)} dari ${fmtInt(watchBrief.total)}`
        );
        lines.push(`- Slot menganggur: ${fmtInt(watchBrief.idleSlots)} slot`);
        lines.push(
          `- Revived: ${fmtInt(watchBrief.revived)} · Fallen: ${fmtInt(watchBrief.fallen)}`
        );
      }
    } catch (error) {
      // blok watch opsional kalau modul watch belum siap
    }
    const url =
      typeof location !== "undefined" && location.origin && location.origin !== "null"
        ? `${location.origin}${location.pathname}`
        : "https://bloombergsamp.vercel.app/";
    lines.push("");
    lines.push(url);
    const hours = (latest.timestamp - first.timestamp) / 3600;
    lines.push(`Data: ${fmtDec1(Math.max(0, hours))} jam rekaman`);
    return lines.join("\n");
  }

  function legacyCopyText(text) {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      if (typeof document.execCommand === "function") {
        document.execCommand("copy");
      }
      area.remove();
    } catch (error) {
      // abaikan
    }
  }

  function copyTextToClipboard(text) {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).catch(() => legacyCopyText(text));
    }
    legacyCopyText(text);
    return Promise.resolve();
  }

  function renderMovers(model) {
    const gainersEl = byId("worldGainers");
    const losersEl = byId("worldLosers");
    const movers = model?.movers || { gainers: [], losers: [] };
    const renderList = (list, container) => {
      if (!container) {
        return;
      }
      if (!list.length) {
        container.innerHTML = '<li class="world-empty-row">Belum ada.</li>';
        return;
      }
      container.innerHTML = list
        .map((item) => {
          const diffClass = item.diff > 0 ? "up" : "down";
          return `<li><span class="world-mover-name">${escapeHtml(item.name)}</span><span class="world-mover-diff ${diffClass}">${fmtSignedInt(item.diff)}</span></li>`;
        })
        .join("");
    };
    renderList(movers.gainers, gainersEl);
    renderList(movers.losers, losersEl);
  }

  function renderBalance(model, index) {
    const lineEl = byId("worldTop3Line");
    const badgeEl = byId("worldGiniBadge");
    const slice = model && index >= 0 && index < model.snapshots.length ? model.snapshots[index] : null;
    if (lineEl) {
      if (!slice) {
        lineEl.textContent = "Belum ada data.";
      } else {
        const total = slice.total;
        const top3Value = slice.players.slice(0, 3).reduce((sum, entry) => sum + entry.value, 0);
        if (!(total > 0) || !slice.players.length) {
          lineEl.textContent = "Belum ada pemain untuk dihitung.";
        } else {
          const k = clamp(Math.round((top3Value / total) * 10), 0, 10);
          lineEl.textContent = `${k} dari 10 pemain ada di 3 server teratas.`;
        }
      }
    }
    if (badgeEl) {
      if (!slice || slice.gini === null || slice.gini === undefined || !slice.players.length) {
        badgeEl.textContent = "—";
      } else {
        const label = slice.gini < 0.4 ? "merata" : slice.gini < 0.6 ? "timpang" : "sangat timpang";
        badgeEl.textContent = `Gini ${fmtDec2(slice.gini)} · ${label}`;
      }
    }
    renderMovers(model);
  }

  function renderHeatmap() {
    const container = byId("worldHeatmap");
    const summaryEl = byId("worldRhythmSummary");
    const metaEl = byId("worldRhythmMeta");
    if (!container) {
      return;
    }
    if (summaryEl) {
      summaryEl.textContent = "";
    }
    if (metaEl) {
      metaEl.textContent = "7 hari · blok 2 jam WIB";
    }
    if (worldState.heatmapStatus === "idle" || worldState.heatmapStatus === "loading") {
      container.innerHTML = '<p class="world-empty">Memuat data 7 hari…</p>';
      return;
    }
    const heatmap = worldState.heatmapData;
    if (worldState.heatmapStatus === "error" || !heatmap) {
      container.innerHTML = '<p class="world-empty">Data 7 hari belum tersedia.</p>';
      return;
    }
    if (!heatmap.available) {
      container.innerHTML = `<p class="world-empty">Heatmap butuh minimal 50% sel terisi (baru ${fmtInt(
        heatmap.filled
      )} dari ${fmtInt(heatmap.totalCells)}).</p>`;
      return;
    }
    let html =
      '<div class="world-heat-row world-heat-head"><span class="world-heat-day" aria-hidden="true"></span>';
    for (let col = 0; col < HEAT_COLS; col += 2) {
      html += `<span class="world-heat-hour" style="grid-column: span 2">${pad2(col * HEAT_BLOCK_HOURS)}</span>`;
    }
    html += "</div>";
    heatmap.rows.forEach((row) => {
      html += `<div class="world-heat-row"><span class="world-heat-day" title="${escapeHtml(
        row.fullDay
      )}">${escapeHtml(row.rowLabel)}</span>`;
      row.cells.forEach((cell, col) => {
        const startHour = pad2(col * HEAT_BLOCK_HOURS);
        const endHour = pad2((col * HEAT_BLOCK_HOURS + HEAT_BLOCK_HOURS) % 24);
        if (cell.avg === null) {
          html +=
            '<span class="world-heat-cell is-empty" title="tidak terekam" aria-label="tidak terekam"></span>';
        } else {
          const ratio = heatmap.maxAvg > 0 ? clamp(cell.avg / heatmap.maxAvg, 0, 1) : 0;
          const alpha = (0.16 + ratio * 0.74).toFixed(2);
          const label = `${row.fullDay} ${startHour}.00-${endHour}.00 WIB: rata-rata ${fmtInt(
            cell.avg
          )} pemain`;
          html += `<span class="world-heat-cell" style="background-color: rgba(245, 158, 11, ${alpha})" title="${escapeHtml(
            label
          )}" aria-label="${escapeHtml(label)}"></span>`;
        }
      });
      html += "</div>";
    });
    container.innerHTML = html;
    if (summaryEl) {
      summaryEl.textContent = heatmap.summary;
    }
  }

  function renderEmptyState() {
    renderPulse(null, -1);
    renderTimeControls(null, -1);
    const map = byId("worldMap");
    if (map) {
      showMapEmpty(map, "Belum ada data untuk dipetakan.");
    }
    const meta = byId("worldMapMeta");
    if (meta) meta.textContent = "—";
    updateMapEmptyBox();
    renderEvents(null);
    renderBalance(null, -1);
  }

  // ---- State transitions ----

  function pausePlayback() {
    if (worldState.playTimer) {
      clearInterval(worldState.playTimer);
      worldState.playTimer = null;
    }
    worldState.playing = false;
  }

  function applyIndex(index) {
    const model = worldState.model;
    if (!model || index < 0 || index >= model.snapshots.length) {
      return;
    }
    worldState.currentIndex = index;
    renderPulse(model, index);
    renderTimeControls(model, index);
    renderMap(model, index);
    renderBalance(model, index);
  }

  function jumpToTimestamp(timestamp) {
    const model = worldState.model;
    if (!model || !model.snapshots.length) {
      return;
    }
    const index = findNearestIndex(model.snapshots, timestamp);
    if (index < 0) {
      return;
    }
    pausePlayback();
    worldState.selectedTs = model.snapshots[index].timestamp;
    worldState.isLive = index === model.snapshots.length - 1;
    applyIndex(index);
  }

  function playbackTick() {
    const model = worldState.model;
    if (!model || !model.snapshots.length) {
      pausePlayback();
      return;
    }
    if (worldState.currentIndex < 0) {
      worldState.currentIndex = findNearestIndex(model.snapshots, worldState.selectedTs ?? model.latestTs);
    }
    const last = model.snapshots.length - 1;
    if (worldState.currentIndex >= last) {
      pausePlayback();
      renderTimeControls(model, worldState.currentIndex);
      return;
    }
    const next = worldState.currentIndex + 1;
    worldState.selectedTs = model.snapshots[next].timestamp;
    worldState.isLive = next === last;
    if (next === last) {
      pausePlayback();
    }
    applyIndex(next);
  }

  function startPlayback() {
    const model = worldState.model;
    if (!model || model.snapshots.length < 2 || worldState.playing) {
      return;
    }
    if (worldState.currentIndex >= model.snapshots.length - 1) {
      worldState.currentIndex = 0;
      worldState.selectedTs = model.snapshots[0].timestamp;
      worldState.isLive = false;
    }
    worldState.playing = true;
    if (worldState.playTimer) {
      clearInterval(worldState.playTimer);
    }
    worldState.playTimer = setInterval(playbackTick, PLAYBACK_INTERVAL_MS);
    applyIndex(worldState.currentIndex);
  }

  function selectMapServer(seriesId) {
    if (typeof selectSeriesFromWorld === "function") {
      selectSeriesFromWorld(seriesId);
    } else {
      state.selectedServerId = seriesId;
      renderChart();
      renderInsights();
    }
    worldState.cellEls.forEach((cell, id) => {
      if (id === "__others__") {
        return;
      }
      cell.classList.toggle("is-selected", id === seriesId);
    });
  }

  function scheduleLayout() {
    if (worldState.rafId || typeof document === "undefined") {
      return;
    }
    const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (callback) => setTimeout(callback, 16);
    worldState.rafId = raf(() => {
      worldState.rafId = 0;
      const model = worldState.model;
      if (!model || worldState.currentIndex < 0) {
        return;
      }
      const container = byId("worldMap");
      if (!container) {
        return;
      }
      const width = Math.floor(container.clientWidth || 0);
      const height = Math.floor(container.clientHeight || 0);
      if (width === worldState.lastMapWidth && height === worldState.lastMapHeight) {
        return;
      }
      renderMap(model, worldState.currentIndex);
    });
  }

  // ---- Fullscreen ----

  function updateFullscreenUi() {
    if (typeof document === "undefined") {
      return;
    }
    const panel = byId("worldPanel");
    const button = byId("worldFullscreenBtn");
    const native = Boolean(document.fullscreenElement && document.fullscreenElement === panel);
    const active = native || worldState.fauxFullscreen;
    if (panel) {
      panel.classList.toggle("is-world-fullscreen", active);
    }
    document.body.classList.toggle("world-fullscreen-active", active);
    if (button) {
      button.textContent = active ? "Keluar Layar Penuh" : "Layar Penuh";
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }
  }

  function toggleFullscreen() {
    const panel = byId("worldPanel");
    if (!panel) {
      return;
    }
    const native = Boolean(document.fullscreenElement && document.fullscreenElement === panel);
    if (native) {
      if (typeof document.exitFullscreen === "function") {
        const result = document.exitFullscreen();
        if (result && typeof result.catch === "function") {
          result.catch(() => {});
        }
      }
      return;
    }
    if (worldState.fauxFullscreen) {
      worldState.fauxFullscreen = false;
      updateFullscreenUi();
      scheduleLayout();
      return;
    }
    if (typeof panel.requestFullscreen === "function") {
      const result = panel.requestFullscreen();
      if (result && typeof result.catch === "function") {
        result.catch(() => {
          worldState.fauxFullscreen = true;
          updateFullscreenUi();
          scheduleLayout();
        });
      }
    } else {
      worldState.fauxFullscreen = true;
      updateFullscreenUi();
      scheduleLayout();
    }
  }

  // ---- Heatmap (7d, fetched once) ----

  function loadHeatmap() {
    if (worldState.heatmapStatus === "loading" || worldState.heatmapStatus === "ready") {
      return;
    }
    const isHttp =
      typeof location !== "undefined" && (location.protocol === "http:" || location.protocol === "https:");
    if (!isHttp || typeof fetch !== "function") {
      worldState.heatmapStatus = "error";
      renderHeatmap();
      return;
    }
    worldState.heatmapStatus = "loading";
    renderHeatmap();
    fetch(`${DATA_URL}?range=7d`, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.text();
      })
      .then((text) => {
        const rows = parseCsv(text);
        const snapshots = buildSnapshotState(rows);
        worldState.heatmapData = buildHeatmapModel(snapshots);
        worldState.heatmapStatus = "ready";
      })
      .catch(() => {
        worldState.heatmapData = null;
        worldState.heatmapStatus = "error";
      })
      .then(() => {
        renderHeatmap();
      });
  }

  // ---- Event bindings ----

  function bindEvents() {
    if (worldState.bound || typeof document === "undefined") {
      return;
    }
    worldState.bound = true;

    const slider = byId("worldSlider");
    if (slider) {
      slider.addEventListener("input", () => {
        const model = worldState.model;
        if (!model || !model.snapshots.length) {
          return;
        }
        const rawIndex = Number(slider.value);
        const index = clamp(Number.isFinite(rawIndex) ? Math.round(rawIndex) : 0, 0, model.snapshots.length - 1);
        pausePlayback();
        worldState.selectedTs = model.snapshots[index].timestamp;
        worldState.isLive = index === model.snapshots.length - 1;
        applyIndex(index);
      });
    }

    const playBtn = byId("worldPlayBtn");
    if (playBtn) {
      playBtn.addEventListener("click", () => {
        if (worldState.playing) {
          pausePlayback();
          if (worldState.model) {
            renderTimeControls(worldState.model, worldState.currentIndex);
          }
          return;
        }
        startPlayback();
      });
    }

    const fullscreenBtn = byId("worldFullscreenBtn");
    if (fullscreenBtn) {
      fullscreenBtn.addEventListener("click", toggleFullscreen);
    }

    const eventsEl = byId("worldEvents");
    if (eventsEl) {
      eventsEl.addEventListener("click", (event) => {
        const row = event.target.closest("[data-ts]");
        if (!row) {
          return;
        }
        const timestamp = Number(row.dataset.ts);
        if (Number.isFinite(timestamp)) {
          jumpToTimestamp(timestamp);
        }
        const serverId = row.dataset.server || "";
        if (serverId) {
          selectMapServer(serverId);
        }
      });
    }

    // Newswire: tab FLASH | ALL | SERVER SAYA, filter jenis / jam / kode server, Copy Brief.
    const tabsEl = byId("newsTabs");
    if (tabsEl) {
      tabsEl.addEventListener("click", (event) => {
        const tab = event.target.closest("[data-news-tab]");
        if (!tab) {
          return;
        }
        worldState.newsTab = tab.dataset.newsTab || "flash";
        renderEvents(worldState.model);
      });
    }
    const typeSel = byId("newsTypeFilter");
    if (typeSel) {
      typeSel.addEventListener("change", () => {
        worldState.newsType = typeSel.value || "";
        renderEvents(worldState.model);
      });
    }
    const hourSel = byId("newsHourFilter");
    if (hourSel) {
      hourSel.addEventListener("change", () => {
        worldState.newsHour = hourSel.value || "";
        renderEvents(worldState.model);
      });
    }
    const serverInput = byId("newsServerFilter");
    if (serverInput) {
      serverInput.addEventListener("input", () => {
        worldState.newsServerCode = serverInput.value || "";
        renderEvents(worldState.model);
      });
    }
    const copyBtn = byId("newsCopyBrief");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        const text = buildBriefText(worldState.model);
        if (!text) {
          return;
        }
        const original = copyBtn.dataset.label || copyBtn.textContent;
        copyBtn.dataset.label = original;
        Promise.resolve(copyTextToClipboard(text)).then(() => {
          copyBtn.textContent = "Tersalin!";
          setTimeout(() => {
            copyBtn.textContent = original;
          }, 1500);
        });
      });
    }

    const emptyBox = byId("worldMapEmptyBox");
    if (emptyBox) {
      emptyBox.addEventListener("click", () => {
        if (window.SampTerminal && typeof window.SampTerminal.setActiveCommand === "function") {
          window.SampTerminal.setActiveCommand("watch");
        }
      });
    }

    const map = byId("worldMap");
    if (map) {
      map.addEventListener("pointermove", (event) => {
        const cell = event.target.closest(".world-cell");
        if (!cell) {
          hideTip();
          return;
        }
        showTip(cell.dataset.id, event.clientX, event.clientY);
      });
      map.addEventListener("pointerleave", hideTip);
      map.addEventListener("pointerdown", (event) => {
        if (event.pointerType === "mouse") {
          return;
        }
        const cell = event.target.closest(".world-cell");
        if (cell) {
          showTip(cell.dataset.id, event.clientX, event.clientY);
        }
      });
      map.addEventListener("click", (event) => {
        const cell = event.target.closest(".world-cell");
        if (!cell) {
          return;
        }
        const id = cell.dataset.id;
        if (!id || id === "__others__") {
          return;
        }
        selectMapServer(id);
      });
      if (typeof ResizeObserver === "function") {
        worldState.resizeObserver = new ResizeObserver(() => scheduleLayout());
        worldState.resizeObserver.observe(map);
      }
    }

    window.addEventListener("resize", scheduleLayout);
    document.addEventListener("fullscreenchange", () => {
      updateFullscreenUi();
      scheduleLayout();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && worldState.fauxFullscreen) {
        worldState.fauxFullscreen = false;
        updateFullscreenUi();
        scheduleLayout();
      }
    });
    setInterval(() => {
      if (worldState.model) {
        renderSignal();
      }
    }, 30000);
  }

  function render() {
    if (typeof document === "undefined") {
      return;
    }
    const rangeKey = state.selectedRange || "24h";
    const snapshots = filterByRange(state.snapshots || [], rangeKey);
    const signature = buildSignature(rangeKey, snapshots);
    const prevModel = worldState.model;
    const rangeChanged = !prevModel || prevModel.rangeKey !== rangeKey;

    if (!prevModel || signature !== worldState.signature) {
      const previousNewest =
        rangeChanged || !prevModel ? null : worldState.lastNewestEventTs ?? 0;
      const model = buildWorldModel(rangeKey, snapshots);
      model.newEventThreshold = previousNewest;
      const newest = model.events.length ? model.events[0].t : null;
      worldState.lastNewestEventTs = newest;
      worldState.model = model;
      worldState.signature = signature;

      if (rangeChanged) {
        pausePlayback();
        worldState.isLive = true;
        worldState.selectedTs = null;
      }
      if (!model.snapshots.length) {
        pausePlayback();
        worldState.isLive = true;
        worldState.selectedTs = null;
        worldState.currentIndex = -1;
      } else {
        let index = -1;
        if (worldState.isLive || worldState.selectedTs === null) {
          index = model.snapshots.length - 1;
          worldState.isLive = true;
        } else {
          index = findNearestIndex(model.snapshots, worldState.selectedTs);
          if (index === model.snapshots.length - 1 && worldState.selectedTs === model.snapshots[index].timestamp) {
            worldState.isLive = true;
          }
        }
        worldState.selectedTs = model.snapshots[index].timestamp;
        worldState.currentIndex = index;
        if (worldState.playing) {
          pausePlayback();
        }
      }
      renderEvents(model);
    }

    renderSignal();
    if (!worldState.model || worldState.currentIndex < 0) {
      renderEmptyState();
    } else {
      applyIndex(worldState.currentIndex);
    }
    renderHeatmap();
  }

  function init() {
    bindEvents();
    updateFullscreenUi();
    loadHeatmap();
    render();
  }

  const rootObject = typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {};
  rootObject.SampWorld = {
    render,
    copyTextToClipboard,
    refreshEvents: () => renderEvents(worldState.model),
    jumpToTimestamp,
    selectServer: selectMapServer,
    refreshHeatmap: loadHeatmap,
    getState: () => worldState,
    getModel: () => worldState.model,
    _internals: {
      buildWorldModel,
      buildWorldEvents,
      buildHeatmapModel,
      buildSignature,
      getPulseStatusForSlice,
      getPulseStatusAt,
      layoutTreemap,
      findNearestIndex,
      computeGini,
      wibParts,
      relTimeLabel,
      entryIsOnline,
      getWibDayKey,
      getWibMonthKey,
      formatGapDuration,
      buildBriefText,
      getNewsFilteredEvents,
      updateMapEmptyBox,
    },
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }
})();
