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
  const EVENT_TYPE_LABELS = {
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
    lonjakan: "up",
    jatuh: "down",
    salip: "tie",
    muncul: "neutral",
    hilang: "neutral",
    hidup: "up",
    penuh: "tie",
    rekor: "tie",
  };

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

  function buildWorldEvents(snapshotData, gapThreshold, serverNames) {
    const events = [];
    const seenHour = new Set();
    const names = serverNames instanceof Map ? serverNames : new Map();
    const addEvent = (type, serverId, timestamp, text) => {
      const hourKey = Math.floor(timestamp / 3600);
      const key = `${type}|${serverId || "__world__"}|${hourKey}`;
      if (seenHour.has(key)) {
        return;
      }
      seenHour.add(key);
      events.push({ type, serverId: serverId || null, t: timestamp, text });
    };
    const nameOf = (id, entry) =>
      truncateText(entry?.hostname || entry?.name || names.get(id) || id || "Server", 32);

    if (!Array.isArray(snapshotData) || !snapshotData.length) {
      return events;
    }

    let prev = snapshotData[0];
    const everOnline = new Set();
    prev.onlineList.forEach((entry) => everOnline.add(entry.id));
    const offlineStreak = new Map();
    const hidden = new Set();
    let maxTotal = prev.total;

    for (let index = 1; index < snapshotData.length; index += 1) {
      const cur = snapshotData[index];
      const dt = cur.timestamp - prev.timestamp;
      const continuous = Number.isFinite(dt) && dt > 0 && dt <= gapThreshold;

      if (!continuous) {
        // Lompatan lintas lubang data tidak boleh menghasilkan peristiwa apa pun.
        cur.onlineList.forEach((entry) => everOnline.add(entry.id));
        offlineStreak.clear();
        hidden.clear();
        maxTotal = Math.max(maxTotal, cur.total);
        prev = cur;
        continue;
      }

      // 1. Lonjakan / Jatuh: hanya jika kedua snapshot online.
      cur.onlineList.forEach((entry) => {
        const before = prev.entries.get(entry.id);
        if (!before || !before.online) {
          return;
        }
        const beforeValue = safeInt(before.value);
        const afterValue = safeInt(entry.value);
        const diff = afterValue - beforeValue;
        if (diff >= 25 && (beforeValue <= 0 || diff / beforeValue >= 0.15)) {
          addEvent("lonjakan", entry.id, cur.timestamp, `${entry.name} kedatangan ${fmtInt(diff)} penduduk`);
        } else if (diff <= -25 && beforeValue > 0 && -diff / beforeValue >= 0.15) {
          addEvent("jatuh", entry.id, cur.timestamp, `${entry.name} kehilangan ${fmtInt(Math.abs(diff))} penduduk`);
        }
      });

      // 2. Salip: dua server di 10 besar bertukar posisi, selisih sekarang >= 10.
      const prevRank = new Map();
      prev.onlineList.slice(0, 10).forEach((entry, rankIndex) => prevRank.set(entry.id, rankIndex));
      const curTop = cur.onlineList.slice(0, 10);
      for (let rankIndex = 0; rankIndex + 1 < curTop.length; rankIndex += 1) {
        const ahead = curTop[rankIndex];
        const behind = curTop[rankIndex + 1];
        const aheadPrev = prevRank.get(ahead.id);
        const behindPrev = prevRank.get(behind.id);
        if (
          aheadPrev !== undefined &&
          behindPrev !== undefined &&
          aheadPrev > behindPrev &&
          safeInt(ahead.value) - safeInt(behind.value) >= 10
        ) {
          addEvent("salip", ahead.id, cur.timestamp, `${ahead.name} menyalip ${behind.name}`);
        }
      }

      // 3. Penuh: melewati 95% slot.
      cur.onlineList.forEach((entry) => {
        const cap = safeInt(entry.cap);
        const value = safeInt(entry.value);
        if (!(cap > 0 && value / cap > 0.95)) {
          return;
        }
        const before = prev.entries.get(entry.id);
        const beforeCap = safeInt(before?.maxplayers);
        const beforeValue = safeInt(before?.value);
        const beforeFull = Boolean(before && before.online && beforeCap > 0 && beforeValue / beforeCap > 0.95);
        if (!beforeFull) {
          addEvent(
            "penuh",
            entry.id,
            cur.timestamp,
            `${entry.name} melewati 95% slot (${fmtInt(Math.round((value / cap) * 100))}%)`
          );
        }
      });

      // 4. Muncul / Hidup lagi.
      cur.onlineList.forEach((entry) => {
        if (hidden.has(entry.id)) {
          hidden.delete(entry.id);
          offlineStreak.set(entry.id, 0);
          addEvent("hidup", entry.id, cur.timestamp, `${entry.name} hidup lagi`);
        } else if (!everOnline.has(entry.id)) {
          everOnline.add(entry.id);
          addEvent("muncul", entry.id, cur.timestamp, `${entry.name} muncul di peta`);
        }
      });
      cur.onlineList.forEach((entry) => everOnline.add(entry.id));

      // 5. Hilang: offline/absen 3 snapshot bersambung.
      const onlineIds = new Set(cur.onlineList.map((entry) => entry.id));
      everOnline.forEach((id) => {
        if (onlineIds.has(id)) {
          offlineStreak.set(id, 0);
          return;
        }
        const streak = (offlineStreak.get(id) || 0) + 1;
        offlineStreak.set(id, streak);
        if (streak >= 3 && !hidden.has(id)) {
          hidden.add(id);
          addEvent("hilang", id, cur.timestamp, `${nameOf(id, prev.entries.get(id))} menghilang dari peta`);
        }
      });

      // 6. Rekor: total dunia mencapai tertinggi baru dalam rentang (minimal 8 titik).
      if (index >= 7 && cur.total > maxTotal) {
        addEvent("rekor", null, cur.timestamp, `Dunia mencapai rekor ${fmtInt(cur.total)} pemain`);
      }
      maxTotal = Math.max(maxTotal, cur.total);
      prev = cur;
    }

    const typeOrder = { rekor: 8, lonjakan: 7, jatuh: 7, salip: 6, muncul: 5, hilang: 5, hidup: 5, penuh: 4 };
    events.sort((left, right) => {
      if (right.t !== left.t) {
        return right.t - left.t;
      }
      const orderDiff = (typeOrder[right.type] || 0) - (typeOrder[left.type] || 0);
      if (orderDiff !== 0) {
        return orderDiff;
      }
      return left.text.localeCompare(right.text);
    });
    return events.slice(0, 30);
  }

  function getPulseStatusForSlice(points, rangeKey) {
    if (!Array.isArray(points) || points.length < 4) {
      return "Menunggu sinyal";
    }
    const metrics = computeSeriesMetrics(points, rangeKey);
    const latest = points[points.length - 1].v;
    if (!(metrics.max > 0)) {
      return "Dunia tenang";
    }
    if (latest >= 0.95 * metrics.max) {
      return "Dunia sedang di puncak ramai";
    }
    if (latest <= 1.08 * metrics.min) {
      return "Dunia sedang sunyi";
    }
    const rate = Number.isFinite(metrics.rate) ? metrics.rate : 0;
    const threshold = (metrics.median || 0) * 0.03;
    if (rate > threshold) {
      return "Dunia sedang bangun";
    }
    if (rate < -threshold) {
      return "Dunia mulai tidur";
    }
    return "Dunia tenang";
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
    if (status === "Dunia sedang di puncak ramai") {
      return "is-peak";
    }
    if (status === "Dunia sedang bangun") {
      return "is-up";
    }
    if (status === "Dunia sedang sunyi" || status === "Dunia mulai tidur") {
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
    const events = buildWorldEvents(snapshotData, gapThreshold, serverNames);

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
          ? `Dunia paling ramai ${describe(busy)}, paling sunyi ${describe(quiet)}.`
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

  function renderPulse(model, index) {
    const populationEl = byId("worldPopulation");
    const statusEl = byId("worldPulseStatus");
    const activeEl = byId("worldActive");
    const clockEl = byId("worldClock");
    const lastSignalEl = byId("worldLastSignal");
    if (!model || index < 0 || index >= model.snapshots.length) {
      if (populationEl) populationEl.textContent = "—";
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
      playBtn.textContent = worldState.playing ? "Jeda" : "Putar";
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
        gapEl.textContent = `Tidak terekam selama ${formatDuration(gapSeconds)}`;
      } else {
        gapEl.hidden = true;
        gapEl.textContent = "";
      }
    }
  }

  function renderMap(model, index) {
    const container = byId("worldMap");
    const meta = byId("worldMapMeta");
    if (!container) {
      return;
    }
    hideTip();
    if (!model || index < 0 || index >= model.snapshots.length) {
      showMapEmpty(container, "Belum ada data untuk dipetakan.");
      if (meta) meta.textContent = "—";
      return;
    }
    const slice = model.snapshots[index];
    const players = slice.players;
    if (meta) {
      meta.textContent = players.length
        ? `${fmtInt(players.length)} wilayah · ${fmtInt(slice.total)} pemain`
        : "Belum ada data";
    }
    if (!players.length) {
      showMapEmpty(container, "Belum ada penduduk untuk dipetakan.");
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
          `${fmtInt(item.count)} wilayah`,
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

  function renderEvents(model) {
    const container = byId("worldEvents");
    const meta = byId("worldEventsMeta");
    const events = model ? model.events : [];
    if (meta) {
      meta.textContent = `${fmtInt(events.length)} peristiwa`;
    }
    if (!container) {
      return;
    }
    if (!events.length) {
      container.innerHTML = '<p class="world-empty">Belum ada peristiwa berarti di rentang ini.</p>';
      return;
    }
    const threshold = model ? model.newEventThreshold : null;
    container.innerHTML = events
      .map((event) => {
        const tone = EVENT_TYPE_TONES[event.type] || "neutral";
        const isNew = threshold !== null && threshold !== undefined && event.t > threshold;
        const label = EVENT_TYPE_LABELS[event.type] || event.type;
        return `<button type="button" class="world-event tone-${tone}${isNew ? " is-new" : ""}" data-ts="${event.t}">
          <span class="world-event-dot" aria-hidden="true"></span>
          <span class="world-event-body">
            <span class="world-event-head"><span class="world-event-type">${escapeHtml(label)}</span><span class="world-event-time">${wibEventTime(event.t)}</span></span>
            <span class="world-event-text">${escapeHtml(event.text)}</span>
          </span>
        </button>`;
      })
      .join("");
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
          lineEl.textContent = "Belum ada penduduk untuk dihitung.";
        } else {
          const k = clamp(Math.round((top3Value / total) * 10), 0, 10);
          lineEl.textContent = `Dari 10 penduduk, ${k} tinggal di 3 wilayah teratas.`;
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
