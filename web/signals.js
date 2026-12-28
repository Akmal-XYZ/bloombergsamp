/* Part 9: Tab SIGNALS — 9 indikator lanjutan ISSG.
   Data: /api/leaderboard (lewat SampWatch), /api/data.csv (24h, 7d, 2h),
   dan /api/history (arsip) untuk SURVIVAL SERVER BARU. */
(function (global) {
  "use strict";

  const DAY = 86400;
  const HOUR = 3600;
  const intFmt = new Intl.NumberFormat("id-ID");
  const dec1Fmt = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const FROZEN_MIN_PLAYERS = 10;
  const FROZEN_MIN_SECONDS = 2 * HOUR;
  const CACHE_MS = 5 * 60 * 1000;

  function safeNum(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback || 0;
  }
  function toInt(value) {
    return intFmt.format(Math.round(safeNum(value, 0)));
  }
  function toDec1(value) {
    return dec1Fmt.format(safeNum(value, 0));
  }
  function signedInt(value) {
    const n = Math.round(safeNum(value, 0));
    return `${n > 0 ? "+" : n < 0 ? "−" : ""}${intFmt.format(Math.abs(n))}`;
  }
  function signedPct(value) {
    const n = safeNum(value, 0);
    return `${n > 0 ? "+" : n < 0 ? "−" : ""}${toDec1(Math.abs(n))}%`;
  }
  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function shortName(name) {
    const text = String(name || "").trim() || "Tanpa nama";
    return text.length > 34 ? `${text.slice(0, 32)}…` : text;
  }
  function wibParts(unixSeconds) {
    const shifted = new Date((safeNum(unixSeconds, 0) + 7 * HOUR) * 1000);
    return {
      day: shifted.getUTCDate(),
      dateKey: shifted.toISOString().slice(0, 10),
      hour: shifted.getUTCHours(),
      weekday: shifted.getUTCDay(),
    };
  }
  function daypartOf(hour) {
    if (hour < 5) return "subuh";
    if (hour < 11) return "pagi";
    if (hour < 15) return "siang";
    if (hour < 19) return "sore";
    return "prime";
  }

  // ---------- Persiapan data mentah ----------

  /** Kelompokkan baris CSV (agg60/agg5) jadi total per timestamp + seri per server. */
  function buildHourly(rows) {
    const totals = new Map();
    const perServer = new Map();
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      if (!row) return;
      const ts = safeNum(row.timestamp, 0);
      if (!(ts > 0)) return;
      const value = Math.max(0, safeNum(row.onlinePlayers, 0));
      const id = `${row.ip}:${row.port}`;
      totals.set(ts, (totals.get(ts) || 0) + value);
      let series = perServer.get(id);
      if (!series) {
        series = [];
        perServer.set(id, series);
      }
      series.push({ ts, v: value, name: String(row.hostname || id) });
    });
    const totalSeries = Array.from(totals.entries())
      .map(([ts, total]) => ({ ts, total }))
      .sort((a, b) => a.ts - b.ts);
    perServer.forEach((series) => {
      series.sort((a, b) => a.ts - b.ts);
      // buang timestamp duplikat (kalau ada) dengan menyimpan yang terakhir
      for (let i = series.length - 1; i > 0; i -= 1) {
        if (series[i].ts === series[i - 1].ts) series.splice(i - 1, 1);
      }
    });
    const timestamps = totalSeries.map((p) => p.ts);
    const spanSeconds = timestamps.length ? timestamps[timestamps.length - 1] - timestamps[0] : 0;
    const dates = new Set(timestamps.map((ts) => wibParts(ts).dateKey));
    return { totalSeries, perServer, timestamps, spanSeconds, dateCount: dates.size };
  }

  function mean(list) {
    if (!list.length) return null;
    return list.reduce((sum, value) => sum + value, 0) / list.length;
  }

  function hourlyAverages(totalSeries) {
    const buckets = new Map();
    totalSeries.forEach((point) => {
      const hour = wibParts(point.ts).hour;
      if (!buckets.has(hour)) buckets.set(hour, []);
      buckets.get(hour).push(point.total);
    });
    const result = new Map();
    buckets.forEach((values, hour) => result.set(hour, mean(values)));
    return result;
  }

  function serverHourlyAverages(series) {
    const buckets = new Map();
    series.forEach((point) => {
      const hour = wibParts(point.ts).hour;
      if (!buckets.has(hour)) buckets.set(hour, []);
      buckets.get(hour).push(point.v);
    });
    const result = new Map();
    buckets.forEach((values, hour) => result.set(hour, mean(values)));
    return result;
  }

  function rangeMean(map, startHour, endHour) {
    const values = [];
    for (let h = startHour; h <= endHour; h += 1) {
      if (map.has(h) && map.get(h) !== null) values.push(map.get(h));
    }
    return values.length ? mean(values) : null;
  }

  // a) RISIKO HOSTING — kelompok ip per /24.
  function computeHosting(watchModel) {
    if (!watchModel || !watchModel.servers || !watchModel.servers.length) {
      return { status: "kurang", reason: "Data leaderboard belum tersedia." };
    }
    const totalPlayers = watchModel.servers.reduce((sum, server) => sum + safeNum(server.now, 0), 0);
    if (totalPlayers <= 0) {
      return { status: "kurang", reason: "Belum ada pemain aktif untuk dihitung porsinya." };
    }
    const blocks = new Map();
    watchModel.servers.forEach((server) => {
      const octets = String(server.ip || "").split(".");
      if (octets.length < 3) return;
      const prefix = `${octets[0]}.${octets[1]}.${octets[2]}`;
      let block = blocks.get(prefix);
      if (!block) {
        block = { prefix, servers: 0, players: 0 };
        blocks.set(prefix, block);
      }
      block.servers += 1;
      block.players += safeNum(server.now, 0);
    });
    const list = Array.from(blocks.values())
      .map((block) => ({ ...block, share: (block.players / totalPlayers) * 100 }))
      .sort((a, b) => b.share - a.share || b.servers - a.servers || a.prefix.localeCompare(b.prefix));
    if (!list.length) {
      return { status: "kurang", reason: "Data IP server belum tersedia." };
    }
    const top = list[0];
    return {
      status: "ok",
      top,
      list: list.slice(0, 5),
      totalPlayers,
      number: `${toDec1(top.share)}%`,
      shareholder: `${toDec1(top.share)}%`,
      story: `${toDec1(top.share)}% pemain ada di satu blok IP. Jika blok itu bermasalah, ISSG ikut terguncang.`,
      help: `Server dikelompokkan dari tiga angka pertama IP-nya (blok /24). Blok ${top.prefix}.x berisi ${toInt(top.servers)} server dan ${toDec1(top.share)}% pemain. Blok IP sama belum tentu satu penyedia atau satu mesin.`,
    };
  }

  // b) DAYA TAHAN JAM SEPI — rata-rata 00-05 / 19-24, butuh 1 hari penuh, peak >= 30.
  function computeNightEndurance(hourly) {
    if (!hourly || !hourly.timestamps.length) {
      return { status: "kurang", reason: "Belum ada data 24 jam." };
    }
    const hourMap = hourlyAverages(hourly.totalSeries);
    for (let h = 0; h < 24; h += 1) {
      if (!hourMap.has(h)) {
        return { status: "kurang", reason: `Butuh 1 hari penuh 24 jam; baru ${hourMap.size} jam WIB yang terekam.` };
      }
    }
    const peak = hourly.totalSeries.reduce((best, point) => Math.max(best, point.total), 0);
    if (peak < 30) {
      return { status: "kurang", reason: `Butuh peak minimal 30 pemain; peak data ${toInt(peak)}.` };
    }
    const night = rangeMean(hourMap, 0, 5);
    const evening = rangeMean(hourMap, 19, 23);
    if (!(evening > 0) || night === null) {
      return { status: "kurang", reason: "Data jam malam belum cukup." };
    }
    const ratio = (night / evening) * 100;
    const ranks = [];
    hourly.perServer.forEach((series, id) => {
      const map = serverHourlyAverages(series);
      const sNight = rangeMean(map, 0, 5);
      const sEvening = rangeMean(map, 19, 23);
      if (sNight === null || sEvening === null || sEvening < 5) return;
      ranks.push({
        id,
        name: series[series.length - 1].name,
        ratio: (sNight / sEvening) * 100,
        night: sNight,
        evening: sEvening,
      });
    });
    ranks.sort((a, b) => b.ratio - a.ratio || a.id.localeCompare(b.id));
    return {
      status: "ok",
      ratio,
      night,
      evening,
      peak,
      list: ranks.slice(0, 5),
      number: `${toDec1(ratio)}%`,
      story: `Masih ${toDec1(ratio)}% penghuni bertahan lewat tengah malam.`,
      help: `Rata-rata pemain jam 00.00–05.59 WIB (${toDec1(night)}) dibanding jam 19.00–23.59 WIB (${toDec1(evening)}). Butuh data 24 jam penuh dan peak minimal 30 pemain.`,
    };
  }

  // c) MAGNET PRIME TIME — selisih rata-rata prime vs siang.
  function computePrimeMagnet(hourly) {
    if (!hourly || !hourly.timestamps.length) {
      return { status: "kurang", reason: "Belum ada data jam." };
    }
    const hourMap = hourlyAverages(hourly.totalSeries);
    const prime = rangeMean(hourMap, 19, 23);
    const siang = rangeMean(hourMap, 11, 14);
    if (prime === null || siang === null) {
      return { status: "kurang", reason: "Butuh data jam prime (19–24) dan siang (11–15)." };
    }
    const diff = prime - siang;
    const pct = siang > 0 ? (diff / siang) * 100 : 0;
    const ranks = [];
    hourly.perServer.forEach((series, id) => {
      const map = serverHourlyAverages(series);
      const sPrime = rangeMean(map, 19, 23);
      const sSiang = rangeMean(map, 11, 14);
      if (sPrime === null || sSiang === null) return;
      ranks.push({ id, name: series[series.length - 1].name, diff: sPrime - sSiang, prime: sPrime, siang: sSiang });
    });
    ranks.sort((a, b) => b.diff - a.diff || a.id.localeCompare(b.id));
    const arah = diff >= 0 ? "lebih tinggi" : "lebih rendah";
    return {
      status: "ok",
      prime,
      siang,
      diff,
      pct,
      list: ranks.slice(0, 5),
      number: `${signedInt(diff)} pemain`,
      story: `Jam prime rata-rata ${toInt(prime)} pemain, ${toInt(Math.abs(diff))} ${arah} (${signedPct(pct)}) dari siang ${toInt(siang)}.`,
      help: `Prime = jam 19.00–23.59 WIB, siang = jam 11.00–14.59 WIB. Selisih rata-rata pemain per jam menunjukkan kapan penonton paling ramai.`,
    };
  }

  // d) RISING SMALL — server < 50 pemain dengan pertumbuhan tertinggi (min +10).
  function computeRisingSmall(hourly) {
    if (!hourly || hourly.spanSeconds < DAY) {
      return { status: "kurang", reason: "Butuh data minimal 1 hari untuk mengukur pertumbuhan." };
    }
    const days = Math.max(1, Math.round(hourly.spanSeconds / DAY));
    const ranks = [];
    hourly.perServer.forEach((series, id) => {
      if (series.length < 2) return;
      const first = series[0];
      const last = series[series.length - 1];
      if (last.ts - first.ts < 12 * HOUR) return;
      const growth = last.v - first.v;
      if (last.v >= 50 || growth < 10) return;
      ranks.push({ id, name: last.name, growth, base: first.v, now: last.v });
    });
    ranks.sort((a, b) => b.growth - a.growth || a.id.localeCompare(b.id));
    if (!ranks.length) {
      return {
        status: "ok",
        list: [],
        number: "0 server",
        story: `Belum ada server di bawah 50 pemain yang naik minimal +10 pemain dalam ${toInt(days)} hari.`,
        help: "Kandidat: server dengan pemain sekarang di bawah 50 dan pertumbuhan minimal +10 pemain dibanding awal jendela data.",
      };
    }
    const top = ranks[0];
    return {
      status: "ok",
      list: ranks.slice(0, 5),
      top,
      days,
      number: `${signedInt(top.growth)} pemain`,
      story: `${shortName(top.name)} naik ${signedInt(top.growth)} pemain dalam ${toInt(days)} hari, dari ${toInt(top.base)} ke ${toInt(top.now)} dan masih di bawah 50.`,
      help: "Server kecil (di bawah 50 pemain) yang pertumbuhannya paling tinggi. Minimal naik 10 pemain dibanding awal jendela 7 hari.",
    };
  }

  // e) RECORD WATCH — paling dekat dengan record sendiri.
  function computeRecordWatch(watchModel) {
    if (!watchModel || !watchModel.servers || !watchModel.servers.length) {
      return { status: "kurang", reason: "Data leaderboard belum tersedia." };
    }
    const ranks = [];
    watchModel.servers.forEach((server) => {
      if (safeNum(server.rec, 0) < 30) return;
      if (safeNum(server.now, 0) <= 0) return;
      const ratio = (server.now / server.rec) * 100;
      ranks.push({ id: server.id, name: server.hostname, ratio, now: server.now, rec: server.rec, gap: Math.max(0, server.rec - server.now) });
    });
    if (!ranks.length) {
      return { status: "kurang", reason: "Belum ada server berrecord ≥ 30 yang sedang punya pemain." };
    }
    ranks.sort((a, b) => b.ratio - a.ratio || a.id.localeCompare(b.id));
    const top = ranks[0];
    const story =
      top.ratio >= 100
        ? `${shortName(top.name)} sudah ${toInt(top.now)} pemain, menyamai atau melewati record ${toInt(top.rec)}.`
        : `${shortName(top.name)} sudah di ${toDec1(top.ratio)}% dari record ${toInt(top.rec)}; kurang ${toInt(top.gap)} pemain lagi.`;
    return {
      status: "ok",
      top,
      list: ranks.slice(0, 5),
      number: `${toDec1(top.ratio)}%`,
      story,
      help: "Rasio pemain saat ini terhadap record tertinggi server itu sendiri. Semakin dekat 100%, semakin dekat ke puncaknya.",
    };
  }

  // f) UNDERDOG STABIL — kelas kecil-menengah dengan volatilitas terendah.
  function computeUnderdog(hourly) {
    if (!hourly || hourly.spanSeconds < DAY) {
      return { status: "kurang", reason: "Butuh data minimal 1 hari untuk mengukur volatilitas." };
    }
    const ranks = [];
    hourly.perServer.forEach((series, id) => {
      if (series.length < 12 || series[series.length - 1].ts - series[0].ts < DAY) return;
      const values = series.map((p) => p.v);
      const avg = mean(values);
      if (avg === null || avg < 5 || avg >= 50) return;
      const variance = mean(values.map((v) => (v - avg) * (v - avg)));
      const cv = avg > 0 ? (Math.sqrt(Math.max(0, variance)) / avg) * 100 : 0;
      ranks.push({ id, name: series[series.length - 1].name, cv, avg, samples: series.length });
    });
    if (!ranks.length) {
      return { status: "kurang", reason: "Belum ada server kelas kecil-menengah (rata-rata 5–50 pemain) dengan data cukup." };
    }
    ranks.sort((a, b) => a.cv - b.cv || a.id.localeCompare(b.id));
    const top = ranks[0];
    return {
      status: "ok",
      top,
      list: ranks.slice(0, 5),
      number: `${toDec1(top.cv)}%`,
      story: `${shortName(top.name)} rata-rata ${toDec1(top.avg)} pemain dengan volatilitas ${toDec1(top.cv)}% — paling stabil di kelas kecil-menengah.`,
      help: "Volatilitas = seberapa naik-turun pemain dibanding rata-ratanya (%). Kelas kecil-menengah: rata-rata 5 sampai di bawah 50 pemain selama data 7 hari.",
    };
  }

  // g) WEEKEND EFFECT — akhir pekan vs hari kerja, butuh 7 hari.
  function isWeekend(ts) {
    const wd = wibParts(ts).weekday;
    return wd === 0 || wd === 6;
  }
  function computeWeekendEffect(hourly) {
    if (!hourly || hourly.dateCount < 7) {
      return { status: "kurang", reason: `Butuh 7 hari data; baru ${hourly ? hourly.dateCount : 0} hari terekam.` };
    }
    const weekend = [];
    const weekday = [];
    hourly.totalSeries.forEach((point) => {
      if (isWeekend(point.ts)) weekend.push(point.total);
      else weekday.push(point.total);
    });
    const weAvg = mean(weekend);
    const wdAvg = mean(weekday);
    if (weAvg === null || wdAvg === null || wdAvg <= 0) {
      return { status: "kurang", reason: "Data akhir pekan atau hari kerja belum lengkap." };
    }
    const pct = ((weAvg - wdAvg) / wdAvg) * 100;
    const ranks = [];
    hourly.perServer.forEach((series, id) => {
      const we = [];
      const wd = [];
      series.forEach((point) => {
        if (isWeekend(point.ts)) we.push(point.v);
        else wd.push(point.v);
      });
      const a = mean(we);
      const b = mean(wd);
      if (a === null || b === null || b < 5) return;
      ranks.push({ id, name: series[series.length - 1].name, weekend: a, weekday: b, lift: a - b });
    });
    ranks.sort((a, b) => b.lift - a.lift || a.id.localeCompare(b.id));
    const arah = pct >= 0 ? "lebih tinggi" : "lebih rendah";
    return {
      status: "ok",
      weekendAvg: weAvg,
      weekdayAvg: wdAvg,
      pct,
      list: ranks.slice(0, 5),
      number: signedPct(pct),
      story: `Akhir pekan rata-rata ${toInt(weAvg)} pemain, ${toDec1(Math.abs(pct))}% ${arah} dari hari kerja (${toInt(wdAvg)}).`,
      help: `Akhir pekan = Sabtu dan Minggu (WIB), hari kerja = Senin–Jumat. Butuh data minimal 7 hari berbeda.`,
    };
  }

  // h) SURVIVAL SERVER BARU — server yang pertama terlihat minggu lalu.
  function computeSurvival(archivePayload, watchModel, nowSeconds) {
    if (!archivePayload || !Array.isArray(archivePayload.servers)) {
      return { status: "kurang", reason: "Butuh arsip /api/history; arsip belum tersedia." };
    }
    // Hari pertama arsip: semua server baru tercatat hari ini, belum bisa dinilai.
    if (safeNum(archivePayload.archive && archivePayload.archive.days, 0) < 1) {
      return { status: "kurang", reason: "Arsip harian baru mulai; butuh minimal 1 hari data sebelum server baru bisa dinilai." };
    }
    const now = safeNum(nowSeconds, Math.floor(Date.now() / 1000));
    const start = now - 7 * DAY;
    const end = now - HOUR;
    const fresh = archivePayload.servers.filter((server) => {
      const first = safeNum(server.firstSeenTs, 0);
      if (!(first >= start && first <= end)) return false;
      // Kalau arsip harian sudah mencatat server ini sebelum firstSeenTs, berarti
      // server lama yang jejak firstSeenTs-nya baru diisi belakangan: bukan server baru.
      const firstDate = wibParts(first).dateKey;
      const daily = Array.isArray(server.daily7) ? server.daily7 : [];
      const existedBefore = daily.some((day) => day && day.date && day.date < firstDate);
      return !existedBefore;
    });
    if (!fresh.length) {
      return { status: "kurang", reason: "Belum ada server yang pertama terlihat dalam 7 hari terakhir." };
    }
    const nowMap = new Map();
    if (watchModel && Array.isArray(watchModel.servers)) {
      watchModel.servers.forEach((server) => nowMap.set(server.id, safeNum(server.now, 0)));
    }
    const list = fresh
      .map((server) => ({
        id: server.id,
        name: server.hostname || server.id,
        now: nowMap.get(server.id) || 0,
        firstSeenTs: safeNum(server.firstSeenTs, 0),
        alive: (nowMap.get(server.id) || 0) > 0,
      }))
      .sort((a, b) => Number(b.alive) - Number(a.alive) || b.now - a.now || a.id.localeCompare(b.id));
    const survivors = list.filter((item) => item.alive).length;
    const pct = (survivors / list.length) * 100;
    return {
      status: "ok",
      total: list.length,
      survivors,
      pct,
      list: list.slice(0, 5),
      number: `${toInt(survivors)}/${toInt(list.length)}`,
      story: `${toInt(survivors)} dari ${toInt(list.length)} server yang pertama terlihat minggu ini masih punya pemain (${toDec1(pct)}%).`,
      help: "Server dihitung 'baru' kalau pertama kali terekam dalam 7 hari terakhir menurut arsip /api/history. Yang dihitung bertahan adalah server yang masih punya minimal 1 pemain saat ini.",
    };
  }

  // i) ANGKA BEKU — >10 pemain dan nilai persis sama >= 2 jam pada data menit.
  function detectFrozen(minuteRows) {
    const perServer = new Map();
    let minTs = Infinity;
    let maxTs = -Infinity;
    (Array.isArray(minuteRows) ? minuteRows : []).forEach((row) => {
      if (!row) return;
      const ts = safeNum(row.timestamp, 0);
      if (!(ts > 0)) return;
      if (row.online === 0 || row.online === "0") return;
      const id = `${row.ip}:${row.port}`;
      let series = perServer.get(id);
      if (!series) {
        series = [];
        perServer.set(id, series);
      }
      series.push({ ts, v: Math.round(safeNum(row.onlinePlayers, 0)), name: String(row.hostname || id) });
      minTs = Math.min(minTs, ts);
      maxTs = Math.max(maxTs, ts);
    });
    const span = Number.isFinite(minTs) && Number.isFinite(maxTs) ? Math.max(0, maxTs - minTs) : 0;
    const frozen = [];
    perServer.forEach((series, id) => {
      series.sort((a, b) => a.ts - b.ts);
      let best = null;
      let run = null;
      series.forEach((point) => {
        if (run && point.v === run.value && point.ts - run.lastTs <= 300) {
          run.lastTs = point.ts;
          run.samples += 1;
        } else {
          run = { id, name: point.name, value: point.v, startTs: point.ts, lastTs: point.ts, samples: 1 };
        }
        if (point.v > FROZEN_MIN_PLAYERS && run.lastTs - run.startTs >= FROZEN_MIN_SECONDS) {
          if (!best || run.lastTs - run.startTs > best.lastTs - best.startTs) {
            best = { ...run, duration: run.lastTs - run.startTs };
          }
        }
      });
      if (best) frozen.push(best);
    });
    frozen.sort((a, b) => b.duration - a.duration || b.value - a.value || a.id.localeCompare(b.id));
    return { frozen, span };
  }

  function computeFrozen(minuteRows) {
    const detected = detectFrozen(minuteRows);
    if (!detected.span || detected.span < FROZEN_MIN_SECONDS) {
      return { status: "kurang", reason: "Butuh data menit minimal 2 jam; data yang ada belum cukup." };
    }
    const hours = detected.span / HOUR;
    const count = detected.frozen.length;
    const list = detected.frozen.slice(0, 5);
    if (!count) {
      return {
        status: "ok",
        count: 0,
        list: [],
        number: "0 server",
        story: `Tidak ada server yang nilainya persis sama ≥ 2 jam pada ${toDec1(hours)} jam data menit.`,
        help: "Data per menit dibandingkan. Jika nilai persis sama selama 2 jam atau lebih (di atas 10 pemain), server ditandai. Ini bukan tuduhan; bisa jadi AFK, error data, atau hal lain.",
      };
    }
    const top = list[0];
    return {
      status: "ok",
      count,
      top,
      list,
      number: `${toInt(count)} server`,
      story: `${toInt(count)} server menahan angka sama persis minimal 2 jam meski di atas 10 pemain. Angka tidak bergerak. Bisa jadi AFK, error data, atau hal lain.`,
      help: "Data per menit dibandingkan. Jika nilai persis sama selama 2 jam atau lebih (di atas 10 pemain), server ditandai. Ini bukan tuduhan; bisa jadi AFK, error data, atau hal lain.",
    };
  }

  const SIGNAL_HELP = {
    hosting:
      "Server dikelompokkan dari tiga angka pertama IP-nya (blok /24). Blok IP sama belum tentu satu penyedia atau satu mesin.",
    endurance:
      "Rata-rata pemain jam 00.00–05.59 WIB dibanding jam 19.00–23.59 WIB. Butuh data 24 jam penuh dan peak minimal 30 pemain.",
    prime: "Prime = jam 19.00–23.59 WIB, siang = jam 11.00–14.59 WIB. Selisih rata-rata pemain per jam menunjukkan kapan penonton paling ramai.",
    rising: "Server kecil (di bawah 50 pemain) yang pertumbuhannya paling tinggi. Minimal naik 10 pemain dibanding awal jendela 7 hari.",
    record: "Rasio pemain saat ini terhadap record tertinggi server itu sendiri. Semakin dekat 100%, semakin dekat ke puncaknya.",
    underdog: "Volatilitas = seberapa naik-turun pemain dibanding rata-ratanya (%). Kelas kecil-menengah: rata-rata 5 sampai di bawah 50 pemain selama data 7 hari.",
    weekend: "Akhir pekan = Sabtu dan Minggu (WIB), hari kerja = Senin–Jumat. Butuh data minimal 7 hari berbeda.",
    survival:
      "Server dihitung 'baru' kalau pertama kali terekam dalam 7 hari terakhir menurut arsip /api/history. Yang dihitung bertahan adalah server yang masih punya minimal 1 pemain saat ini.",
    frozen:
      "Data per menit dibandingkan. Jika nilai persis sama selama 2 jam atau lebih (di atas 10 pemain), server ditandai. Ini bukan tuduhan; bisa jadi AFK, error data, atau hal lain.",
  };

  // ---------- Data fetching + cache ----------

  const sigState = {
    dayRows: null, // /api/data.csv?range=24h
    weekRows: null, // /api/data.csv?range=7d
    minuteRows: null, // /api/data.csv?range=2h
    fetchedAt: 0,
    loading: false,
    error: false,
    bound: false,
    renderedWhileHidden: false,
  };

  function parseCsvText(text) {
    if (typeof parseCsv === "function") return parseCsv(text);
    return [];
  }

  async function fetchText(url) {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) return null;
      return await response.text();
    } catch (error) {
      return null;
    }
  }

  async function ensureData(force) {
    if (sigState.loading) return;
    if (!force && sigState.fetchedAt && Date.now() - sigState.fetchedAt < CACHE_MS && sigState.dayRows) {
      return;
    }
    sigState.loading = true;
    sigState.error = false;
    try {
      const [dayText, weekText, minuteText] = await Promise.all([
        fetchText("/api/data.csv?range=24h"),
        fetchText("/api/data.csv?range=7d"),
        fetchText("/api/data.csv?range=2h"),
      ]);
      if (dayText) sigState.dayRows = parseCsvText(dayText);
      if (weekText) sigState.weekRows = parseCsvText(weekText);
      if (minuteText) sigState.minuteRows = parseCsvText(minuteText);
      sigState.fetchedAt = Date.now();
      if (dayRowsEmpty() && minuteRowsEmpty()) sigState.error = true;
    } finally {
      sigState.loading = false;
    }
    render();
  }

  function dayRowsEmpty() {
    return !sigState.dayRows || !sigState.dayRows.length;
  }
  function minuteRowsEmpty() {
    return !sigState.minuteRows || !sigState.minuteRows.length;
  }

  function readWatchModel() {
    if (typeof window !== "undefined" && window.SampWatch && typeof window.SampWatch.getModel === "function") {
      return window.SampWatch.getModel();
    }
    return null;
  }

  function readArchive() {
    if (typeof window !== "undefined" && window.SampWatch && typeof window.SampWatch.getArchive === "function") {
      return window.SampWatch.getArchive();
    }
    return null;
  }

  function computeAll() {
    const model = readWatchModel();
    const dayHourly = buildHourly(sigState.dayRows || []);
    const weekHourly = buildHourly(sigState.weekRows && sigState.weekRows.length ? sigState.weekRows : sigState.dayRows || []);
    const nowSeconds = model && model.now ? model.now : Math.floor(Date.now() / 1000);
    const list = [
      { key: "hosting", title: "RISIKO HOSTING", ...computeHosting(model) },
      { key: "endurance", title: "DAYA TAHAN JAM SEPI", ...computeNightEndurance(dayHourly) },
      { key: "prime", title: "MAGNET PRIME TIME", ...computePrimeMagnet(dayHourly) },
      { key: "rising", title: "RISING SMALL", ...computeRisingSmall(weekHourly) },
      { key: "record", title: "RECORD WATCH", ...computeRecordWatch(model) },
      { key: "underdog", title: "UNDERDOG STABIL", ...computeUnderdog(weekHourly) },
      { key: "weekend", title: "WEEKEND EFFECT", ...computeWeekendEffect(weekHourly) },
      { key: "survival", title: "SURVIVAL SERVER BARU", ...computeSurvival(readArchive(), model, nowSeconds) },
      { key: "frozen", title: "ANGKA BEKU", ...computeFrozen(sigState.minuteRows || []) },
    ];
    return list.map((indicator) => ({
      ...indicator,
      help: indicator.help || SIGNAL_HELP[indicator.key] || "",
    }));
  }

  function renderList(indicator) {
    const items = Array.isArray(indicator.list) ? indicator.list : [];
    if (!items.length) return "";
    const rows = items
      .slice(0, 5)
      .map((item, index) => {
        let right = "";
        if (indicator.key === "hosting") right = `${toInt(item.servers)} server · ${toDec1(item.share)}%`;
        else if (indicator.key === "endurance") right = `${toDec1(item.ratio)}% (${toDec1(item.night)} vs ${toDec1(item.evening)})`;
        else if (indicator.key === "prime") right = `${signedInt(item.diff)} pemain`;
        else if (indicator.key === "rising") right = `${signedInt(item.growth)} (${toInt(item.base)} → ${toInt(item.now)})`;
        else if (indicator.key === "record") right = `${toInt(item.now)}/${toInt(item.rec)} (${toDec1(item.ratio)}%)`;
        else if (indicator.key === "underdog") right = `avg ${toDec1(item.avg)} · volatilitas ${toDec1(item.cv)}%`;
        else if (indicator.key === "weekend") right = `${signedInt(item.lift)} pemain`;
        else if (indicator.key === "survival") right = item.alive ? `${toInt(item.now)} pemain` : "0 pemain";
        else if (indicator.key === "frozen") right = `${toInt(item.value)} pemain · ${toDec1(item.duration / HOUR)} jam`;
        const left = indicator.key === "hosting" ? `${item.prefix}.x` : shortName(item.name);
        const serverAttr = item.id ? ` data-signal-server="${esc(item.id)}" title="Buka Server Intelligence"` : "";
        return `<li class="signal-item${item.id ? " is-clickable" : ""}"${serverAttr}><span class="signal-item-rank">${index + 1}</span><span class="signal-item-name">${esc(left)}</span><span class="signal-item-val">${esc(right)}</span></li>`;
      })
      .join("");
    return `<ol class="signal-list">${rows}</ol>`;
  }

  function renderCard(indicator, index) {
    const kurang = indicator.status !== "ok";
    const numberHtml = kurang
      ? '<strong class="signal-number is-kurang">data kurang</strong>'
      : `<strong class="signal-number">${esc(indicator.number || "—")}</strong>`;
    const story = kurang ? indicator.reason || "Data belum cukup." : indicator.story || "";
    return `<article class="signal-card${kurang ? " is-kurang" : ""}" data-signal="${esc(indicator.key)}">
      <header class="signal-head">
        <span class="signal-rank">${String(index + 1).padStart(2, "0")}</span>
        <h3 class="signal-title">${esc(indicator.title)}</h3>
        <details class="signal-help"><summary aria-label="Penjelasan ${esc(indicator.title)}">?</summary><p>${esc(indicator.help || "")}</p></details>
      </header>
      ${numberHtml}
      <p class="signal-story">${esc(story)}</p>
      ${kurang ? "" : renderList(indicator)}
    </article>`;
  }

  function render() {
    if (typeof document === "undefined") return;
    const container = document.getElementById("signalsBody");
    if (!container) return;
    const panel = document.getElementById("signalsPanel");
    if (panel && panel.hidden) return;
    if (!sigState.fetchedAt && !sigState.loading) {
      container.innerHTML = '<p class="world-empty">Memuat indikator…</p>';
      ensureData(false);
      return;
    }
    if (sigState.loading && !sigState.dayRows) {
      container.innerHTML = '<p class="world-empty">Memuat indikator…</p>';
      return;
    }
    const indicators = computeAll();
    container.innerHTML = `<div class="signals-grid">${indicators.map(renderCard).join("")}</div>`;
  }

  function onWatchUpdate() {
    if (typeof document === "undefined") return;
    const panel = document.getElementById("signalsPanel");
    if (panel && !panel.hidden && sigState.fetchedAt) {
      render();
    }
  }

  function refresh() {
    if (typeof document !== "undefined") render();
    ensureData(true);
  }

  function init() {
    if (typeof document === "undefined" || sigState.bound) return;
    sigState.bound = true;
    const panel = document.getElementById("signalsPanel");
    if (panel) {
      panel.addEventListener("click", (event) => {
        const item = event.target.closest("[data-signal-server]");
        if (item && typeof window !== "undefined" && window.SampTerminal && typeof window.SampTerminal.selectServer === "function") {
          window.SampTerminal.selectServer(item.dataset.signalServer || "");
        }
      });
    }
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }

  const api = {
    FROZEN_MIN_PLAYERS,
    FROZEN_MIN_SECONDS,
    buildHourly,
    computeHosting,
    computeNightEndurance,
    computePrimeMagnet,
    computeRisingSmall,
    computeRecordWatch,
    computeUnderdog,
    computeWeekendEffect,
    computeSurvival,
    detectFrozen,
    computeFrozen,
    computeAll,
    render,
    refresh,
    onWatchUpdate,
    state: sigState,
    _internals: { hourlyAverages, serverHourlyAverages, rangeMean, daypartOf, wibParts },
  };
  global.SampSignals = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
