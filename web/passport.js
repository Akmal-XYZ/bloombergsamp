/* ISSG Paspor Server, lencana, kartu bagikan, rekap mingguan. */
(function (root) {
  "use strict";

  const PROFILE_URL = "/api/profile";
  const SKY_CSV_URL = "/api/data.csv?range=24h";
  const Sky = root.SampSky || (typeof require === "function" ? require("./sky.js") : null);
  const Story = root.SampStory || (typeof require === "function" ? require("./story.js") : null);

  const state = {
    profile: null,
    loading: false,
    loadedAt: 0,
    activeServer: null,
    selectedBadge: null,
    shareServer: null,
    pendingId: null,
    bound: false,
    skyRows: null,
    skyRowsAt: 0,
    skyLoading: false,
    skyPromise: null,
  };

  function byId(id) {
    return typeof document !== "undefined" ? document.getElementById(id) : null;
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
    return Number.isFinite(n) ? Math.round(n).toLocaleString("id-ID") : "—";
  }

  function pct1(value) {
    const n = Number(value);
    return Number.isFinite(n) ? (Math.round(n * 10) / 10).toLocaleString("id-ID") : "—";
  }

  function weatherName(raw) {
    const text = String(raw == null ? "" : raw).trim();
    if (!text) return "Belum tercatat";
    const item = Sky && Sky.info(text);
    if (!item) return "Langit Tak Dikenal";
    if (item.id !== null && item.id !== undefined) return `${item.nama} (ID ${item.id})`;
    return item.nama;
  }

  function wibParts(ts) {
    const d = new Date((Number(ts || 0) + 7 * 3600) * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      dayKey: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
      dateLabel: `${pad(d.getUTCDate())} ${["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"][d.getUTCMonth()]} ${d.getUTCFullYear()}`,
    };
  }

  // ---------- Kartu Langit & strip 24 jam ----------

  const KATEGORI_TEXT = {
    cerah: "cerah",
    berasap: "berasap",
    mendung: "mendung",
    badai: "badai petir",
    kabut: "kabut",
    panas: "panas",
    pasir: "badai pasir",
    interior: "interior",
    luar: "langit luar",
    kiamat: "langit kiamat",
  };

  function safeGrad(grad) {
    const text = String(grad || "").trim();
    if (!text || !/^[a-z0-9#(),.%\s-]+$/i.test(text)) return "linear-gradient(135deg, #1e293b, #0f172a)";
    return text;
  }

  function skyBoxHtml(grad) {
    return `<span class="sky-box" style="background:${esc(safeGrad(grad))}" title="ilustrasi warna, bukan tangkapan game" aria-hidden="true"></span>`;
  }

  function ukuranOf(n) {
    return Sky && typeof Sky.ukuran === "function" ? Sky.ukuran(n) || "" : "";
  }

  function buildSkyStrip(rows, serverId, nowSeconds) {
    const now = Number(nowSeconds) || Math.floor(Date.now() / 1000);
    const currentHour = Math.floor(now / 3600) * 3600;
    const start = currentHour - 23 * 3600;
    const pad = (n) => String(n).padStart(2, "0");
    const cells = [];
    for (let i = 0; i < 24; i += 1) {
      const hourStart = start + i * 3600;
      cells.push({
        hourStart,
        hour: wibParts(hourStart).hour,
        hourLabel: `${pad(wibParts(hourStart).hour)}.00`,
        kind: "hole",
        raw: "",
        info: null,
        key: null,
        grad: "",
        label: "tidak terekam",
        changed: false,
        _t: 0,
      });
    }
    const byHour = new Map();
    cells.forEach((cell) => byHour.set(cell.hourStart, cell));
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      if (!row) return;
      const id = `${row.ip}:${Number(row.port) || 0}`;
      if (id !== serverId) return;
      const t = Number(row.timestamp);
      if (!(t >= start && t < currentHour + 3600)) return;
      const cell = byHour.get(Math.floor(t / 3600) * 3600);
      if (!cell) return;
      const raw = row.weather === null || row.weather === undefined ? "" : String(row.weather).trim();
      if (!raw) return;
      if (!cell._t || t >= cell._t) {
        cell._t = t;
        cell.raw = raw;
        cell.info = Sky && typeof Sky.info === "function" ? Sky.info(raw) : null;
      }
    });
    cells.forEach((cell) => {
      if (cell.info) {
        cell.kind = "sky";
        cell.key = cell.info.id !== null && cell.info.id !== undefined ? String(cell.info.id) : cell.raw;
        cell.grad = cell.info.grad;
        cell.label = cell.info.nama;
      }
      delete cell._t;
    });
    let prevKey = null;
    cells.forEach((cell) => {
      if (cell.kind === "hole") return;
      cell.changed = prevKey !== null && cell.key !== prevKey;
      prevKey = cell.key;
    });
    return cells;
  }

  function loadSkyRows() {
    if (state.skyRows && Date.now() - state.skyRowsAt < 120000) return Promise.resolve(state.skyRows);
    if (state.skyLoading && state.skyPromise) return state.skyPromise;
    if (typeof fetch !== "function") return Promise.resolve(state.skyRows || []);
    state.skyLoading = true;
    state.skyPromise = fetch(SKY_CSV_URL, { cache: "no-store" })
      .then((res) => (res.ok ? res.text() : ""))
      .catch(() => "")
      .then((text) => {
        let rows = [];
        try {
          if (text) {
            if (typeof parseCsv === "function") rows = parseCsv(text);
            else if (root.SampNewswire && typeof root.SampNewswire.parseCsvLite === "function") rows = root.SampNewswire.parseCsvLite(text);
          }
        } catch (error) {
          rows = [];
        }
        state.skyRows = Array.isArray(rows) ? rows : [];
        state.skyRowsAt = Date.now();
        state.skyLoading = false;
        state.skyPromise = null;
        return state.skyRows;
      });
    return state.skyPromise;
  }

  function renderSkyCard(server, nowSeconds) {
    const nowInfo = (server && server.now) || {};
    const rawText = nowInfo.weather === null || nowInfo.weather === undefined ? "" : String(nowInfo.weather).trim();
    const info = rawText !== "" && Sky ? Sky.info(rawText) : null;
    const knownId = Boolean(info && info.id !== null && info.id !== undefined);
    const players = Number(nowInfo.onlinePlayers) || 0;
    const code = (server && server.code) || fallbackCode(server || {});
    const hourText = Sky && typeof Sky.parseHour === "function" ? Sky.parseHour(nowInfo.worldtime) || "" : "";
    const hourNum = hourText ? Number(hourText.slice(0, 2)) : null;
    const gameSlot = hourNum !== null && Number.isFinite(hourNum) && Sky && typeof Sky.slot === "function" ? Sky.slot(hourNum) : null;
    const grad = info ? info.grad : "";
    const skyTitle = info ? `${info.nama}${knownId ? ` (ID ${info.id})` : ""}` : "Belum tercatat";
    const idText = info ? (knownId ? `ID ${info.id}` : "ID tidak dikenal") : "ID tidak terekam";
    const categoryText = info ? KATEGORI_TEXT[info.kategori] || info.kategori : "tidak terekam";
    const windText = info && Sky ? Sky.windLabel(info.angin) : "tidak terekam";
    const jamText = hourText ? `${hourText}${gameSlot ? ` · ${gameSlot}` : ""}` : "tidak terekam";
    const ukuranText = ukuranOf(players);

    let storyText = "";
    if (info && Story && typeof Story.renderSky === "function") {
      try {
        storyText = Story.renderSky(
          { kat: info.kategori, p: players, waktu: gameSlot || undefined, lama: 0 },
          {
            s: code,
            p: intFmt(players),
            langit: info.nama,
            id: knownId ? String(info.id) : "",
            jam: hourText || "",
            ukuran: ukuranText || "",
            durasi: "",
          },
          `${server && server.id ? server.id : "srv"}|${rawText}|${nowInfo.worldtime || ""}|${players}`
        ) || "";
      } catch (error) {
        storyText = "";
      }
    }
    if (!storyText) {
      storyText = info
        ? `Langit server ${code} sekarang: ${info.nama}${knownId ? ` (ID ${info.id})` : ""}.`
        : "Langit server belum terekam di snapshot terbaru.";
    }

    const cells = buildSkyStrip(state.skyRows || [], (server && server.id) || `${(server && server.ip) || ""}:${(server && server.port) || 0}`, nowSeconds);
    const recorded = cells.filter((cell) => cell.kind === "sky").length;
    const holes = cells.length - recorded;
    const cellsHtml = cells
      .map((cell) => {
        if (cell.kind === "hole") {
          return `<span class="sky-strip-cell is-hole" title="${esc(cell.hourLabel)} WIB · tidak terekam"></span>`;
        }
        return `<span class="sky-strip-cell" style="background:${esc(safeGrad(cell.grad))}" title="${esc(cell.hourLabel)} WIB · ${esc(cell.label)}${cell.changed ? " · berubah" : ""}"></span>`;
      })
      .join("");
    const firstHour = cells.length ? cells[0].hourLabel : "00.00";
    const lastHour = cells.length ? cells[cells.length - 1].hourLabel : "00.00";

    return `<section class="sky-card" id="passportSkyCard" aria-label="Kartu Langit">
      <span class="panel-label">KARTU LANGIT</span>
      <div class="sky-card-head">
        ${skyBoxHtml(grad)}
        <div class="sky-card-title">
          <strong>${esc(skyTitle)}</strong>
          <span>${esc(idText)} · ${esc(categoryText)}</span>
        </div>
      </div>
      <div class="sky-card-facts">
        <span>Jam game <b>${esc(jamText)}</b></span>
        <span>Angin <b>${esc(windText)}</b></span>
        <span>Pemain <b>${esc(intFmt(players))}</b>${ukuranText ? ` · ≈ ${esc(ukuranText)}` : ""}</span>
      </div>
      <p class="sky-card-story">${esc(storyText)}</p>
      <div class="sky-strip-legend">
        <span class="panel-label">STRIP 24 JAM · ${esc(firstHour)}–${esc(lastHour)} WIB</span>
        <span>${recorded}/24 jam terekam${holes ? ` · ${holes} jam tidak terekam` : ""}</span>
        <span><i aria-hidden="true"></i>bolong bergaris = tidak terekam</span>
      </div>
      <div class="sky-strip" role="img" aria-label="Strip 24 jam perubahan langit: ${recorded} jam terekam, ${holes} jam tidak terekam">${cellsHtml}</div>
    </section>`;
  }

  function safeWebLink(raw) {
    const text = String(raw == null ? "" : raw).trim();
    if (!text) return null;
    const lower = text.toLowerCase();
    const placeholders = ["www.sa-mp.com", "sa-mp.com", "open.mp", "www.open.mp", "http://www.sa-mp.com", "https://www.sa-mp.com", "http://open.mp", "https://open.mp"];
    if (placeholders.includes(lower)) return null;
    if (/^https?:\/\//i.test(text)) {
      try {
        const url = new URL(text);
        if (url.protocol !== "http:" && url.protocol !== "https:") return null;
        if (placeholders.includes(url.hostname.toLowerCase())) return null;
        return url.href;
      } catch (error) {
        return null;
      }
    }
    if (/^(www\.)?discord\.gg\/[A-Za-z0-9-]{2,}/i.test(text)) {
      return `https://${text.replace(/^https?:\/\//i, "")}`;
    }
    return null;
  }

  function daysBetween(fromTs, toTs) {
    if (!fromTs) return null;
    return Math.floor((Number(toTs) - Number(fromTs)) / 86400);
  }

  function ageText(createdAtTs, nowSeconds) {
    const days = daysBetween(createdAtTs, nowSeconds);
    if (days === null || days < 0) return "Belum tercatat";
    if (days >= 365) {
      const years = Math.floor(days / 365);
      const rest = days % 365;
      return `${years} th ${rest} hr`;
    }
    return `${days} hari`;
  }

  function badgePrimeLeader(profile, server) {
    const servers = (profile && profile.servers) || [];
    let best = null;
    let bestValue = -1;
    servers.forEach((item) => {
      const hours = (item.summary && item.summary.hourAvg) || [];
      const values = [19, 20, 21, 22].map((h) => Number(hours[h]) || 0).filter((v) => v > 0);
      if (!values.length) return;
      const avg = values.reduce((sum, v) => sum + v, 0) / values.length;
      if (avg > bestValue) {
        bestValue = avg;
        best = item.id;
      }
    });
    return { leaderId: best, avg: bestValue };
  }

  function computeBadges(server, profile, nowSeconds) {
    const s = server || {};
    const summary = s.summary || {};
    const now = Number(nowSeconds) || Math.floor(Date.now() / 1000);
    const nowInfo = s.now || {};
    const badges = [];
    const add = (id, label, evidence) => badges.push({ id, label, evidence });

    const rainPct = summary.rainPct;
    const recordedMinutes = Number(summary.recordedMinutes) || 0;
    if (summary.days >= 7 && recordedMinutes > 0 && rainPct === 0) {
      add("anti_hujan", "Anti Hujan", `0 menit hujan dari ${intFmt(recordedMinutes)} menit rekaman (${summary.days} hari).`);
    }
    if (recordedMinutes > 0 && Number(rainPct) >= 30) {
      add("kota_hujan", "Kota Hujan", `${pct1(rainPct)}% waktu rekaman hujan (${intFmt(summary.rainMinutes)} dari ${intFmt(recordedMinutes)} menit).`);
    }
    const hours = Array.isArray(summary.hourAvg) ? summary.hourAvg : [];
    const nonZeroHours = hours.filter((v) => Number(v) > 0).map(Number);
    if (nonZeroHours.length >= 12) {
      const minH = Math.min(...nonZeroHours);
      const maxH = Math.max(...nonZeroHours);
      const ratio = maxH > 0 ? minH / maxH : 0;
      if (ratio >= 0.4) {
        add("tak_pernah_tidur", "Tak Pernah Tidur", `Jam tersepi ${pct1(minH)} vs jam teramai ${pct1(maxH)} pemain (rasio ${ratio.toFixed(2)} ≥ 0,40).`);
      }
    }
    const ageDays = s.createdAtTs ? daysBetween(s.createdAtTs, now) : null;
    if (ageDays !== null && ageDays >= 365) {
      add("veteran", "Veteran", `Terdaftar sejak ${s.createdAt || wibParts(s.createdAtTs).dateLabel} (${ageDays} hari).`);
    }
    if (ageDays !== null && ageDays >= 0 && ageDays < 30 && Number(nowInfo.onlinePlayers) >= 50) {
      add("pendatang_panas", "Pendatang Panas", `Baru ${ageDays} hari terdaftar, sudah ${intFmt(nowInfo.onlinePlayers)} pemain.`);
    }
    const prime = badgePrimeLeader(profile, s);
    if (prime.leaderId && prime.leaderId === s.id && prime.avg > 0) {
      add("raja_prime_time", "Raja Prime Time", `Rata-rata ${pct1(prime.avg)} pemain di jam 19.00–22.00 WIB, tertinggi di ISSG.`);
    }
    const timeline = summary.timeline || [];
    if (timeline.length >= 2) {
      const minDay = timeline.reduce((min, day) => (day.avg < min.avg ? day : min), timeline[0]);
      const last = timeline[timeline.length - 1];
      if (minDay.date !== last.date && Number(minDay.avg) <= 1 && Number(last.avg) >= 10) {
        add("comeback", "Comeback", `Sempat ${pct1(minDay.avg)} pemain (${minDay.date}), terakhir ${pct1(last.avg)} pemain (${last.date}).`);
      }
    }
    if (Number(nowInfo.maxplayers) > 0 && Number(nowInfo.onlinePlayers) >= Number(nowInfo.maxplayers)) {
      add("full_house", "Full House", `Slot penuh: ${intFmt(nowInfo.onlinePlayers)}/${intFmt(nowInfo.maxplayers)} pemain.`);
    }
    const validDays = timeline.filter((day) => Number(day.avg) > 0);
    if (validDays.length >= 3) {
      const avgs = validDays.map((day) => Number(day.avg));
      const minAvg = Math.min(...avgs);
      const maxAvg = Math.max(...avgs);
      if (maxAvg > 0 && (maxAvg - minAvg) / maxAvg <= 0.25) {
        add("si_stabil", "Si Stabil", `Rata-rata harian bergerak ${pct1(minAvg)}–${pct1(maxAvg)} pemain selama ${validDays.length} hari.`);
      }
    }
    if (/omp|open\.mp/i.test(String(s.version || ""))) {
      add("openmp_squad", "Open.mp Squad", `Mesin terdeteksi: ${s.version}.`);
    }
    return badges;
  }

  function findServer(profile, id) {
    if (!profile || !Array.isArray(profile.servers)) return null;
    return profile.servers.find((server) => server.id === id) || null;
  }

  function badgeChipsHtml(badges, selectedId) {
    if (!badges.length) return '<p class="cerita-sub">Belum ada lencana yang syaratnya terpenuhi dari data sekarang.</p>';
    return badges
      .map(
        (badge) =>
          `<button type="button" class="badge-chip${selectedId === badge.id ? " is-open" : ""}" data-badge-id="${esc(badge.id)}" aria-expanded="${selectedId === badge.id}">${esc(badge.label)}</button>`
      )
      .join("");
  }

  function renderPassport() {
    const view = byId("passportView");
    if (!view) return;
    const server = state.activeServer ? findServer(state.profile, state.activeServer) : null;
    if (!server) {
      view.innerHTML = `<section class="panel passport-card"><button type="button" class="action-button passport-back" data-passport-back>← Kembali</button><p class="world-empty">${state.loading ? "Memuat paspor server…" : "Server tidak ditemukan di data terbaru. Coba buka dari daftar server."}</p></section>`;
      return;
    }
    const summary = server.summary || {};
    const nowInfo = server.now || {};
    const nowSeconds = (state.profile && state.profile.now) || Math.floor(Date.now() / 1000);
    const badges = computeBadges(server, state.profile, nowSeconds);
    const selected = badges.find((b) => b.id === state.selectedBadge) || null;
    const code = server.code || fallbackCode(server);
    const link = safeWebLink(server.weburl);
    const ageDays = server.createdAtTs ? daysBetween(server.createdAtTs, nowSeconds) : null;
    const clock = summary.clock || {};
    let clockText = "Lagi dikumpulin";
    if (clock.samples > 0) {
      if (clock.kind === "sync") clockText = `Sinkron WIB (${pct1(clock.syncPct)}%)`;
      else if (clock.kind === "day") clockText = `Siang abadi (${clock.topValue || "—"})`;
      else if (clock.kind === "night") clockText = `Malam abadi (${clock.topValue || "—"})`;
      else clockText = `Zona sendiri (${clock.topValue || "—"})`;
    }
    const topWeather = summary.topWeather;
    const favWeather = topWeather ? `${weatherName(topWeather.id)} · ${pct1(topWeather.pct)}%` : "Belum tercatat";
    const wakeText = Number.isInteger(summary.wakeHour) && summary.wakeHour >= 0 ? `${String(summary.wakeHour).padStart(2, "0")}.00 WIB` : "Belum cukup data";
    const recordDate = server.recordTs ? wibParts(server.recordTs).dateLabel : "—";
    const logo =
      server.logoUrl && /^https?:\/\//i.test(server.logoUrl)
        ? `<img src="${esc(server.logoUrl)}" alt="Logo ${esc(server.hostname)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'">`
        : `<span>${esc(code)}</span>`;
    const recordUkuran = ukuranOf(server.recordPeak);
    const facts = [
      ["Kode", code, ""],
      ["Umur terdaftar", `${ageText(server.createdAtTs, nowSeconds)}${server.createdAt ? ` · sejak ${wibParts(server.createdAtTs).dateLabel}` : ""}`, ""],
      ["Mesin", server.version || "Tidak dilaporkan", ""],
      ["Jam kota", clockText, ""],
      ["Cuaca favorit", favWeather, ""],
      ["Jam bangun", wakeText, ""],
      ["Record", `${intFmt(server.recordPeak)} pemain · ${recordDate}`, recordUkuran ? `≈ ${recordUkuran}` : ""],
      ["Rank sekarang", `#${intFmt(server.rank)} · ${intFmt(nowInfo.onlinePlayers)} pemain`, ""],
    ];
    view.innerHTML = `
      <div class="passport-card">
        <button type="button" class="action-button passport-back" data-passport-back>← Kembali</button>
        <div class="passport-top">
          <div class="passport-emblem">${logo}</div>
          <div class="passport-title">
            <span class="panel-label">PASPOR SERVER · ${esc(server.id)}</span>
            <h2>${esc(server.hostname)}</h2>
            <span class="passport-code">${esc(code)}</span>
            <span class="meta-note">${esc(server.gamemode || "Gamemode tidak dilaporkan")}${server.mapname ? ` · ${esc(server.mapname)}` : ""}</span>
          </div>
        </div>
        <div class="passport-facts">
          ${facts.map(([label, value, hint]) => `<div class="passport-fact"><span>${esc(label)}</span><strong>${esc(value)}</strong>${hint ? `<span class="fact-hint">${esc(hint)}</span>` : ""}</div>`).join("")}
        </div>
        ${renderSkyCard(server, nowSeconds)}
        <div>
          <span class="panel-label">LENCANA (${badges.length})</span>
          <div class="passport-badges" id="passportBadges">${badgeChipsHtml(badges, state.selectedBadge)}</div>
          <p class="badge-evidence" id="passportBadgeEvidence"${selected ? "" : " hidden"}>${selected ? `${esc(selected.label)}: ${esc(selected.evidence)}` : ""}</p>
        </div>
        <div class="passport-actions">
          <button type="button" class="action-button" data-passport-share>Bagikan kartu PNG</button>
          <button type="button" class="action-button" data-passport-duel>Adu server</button>
          ${link ? `<a class="action-button" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Buka Discord / Web</a>` : ""}
        </div>
        <p class="cerita-sub">Umur memakai tanggal daftar di sa-mp.co.id, bukan tanggal server berdiri. Data rekaman: ${intFmt(summary.days || 0)} hari.</p>
      </div>`;
  }

  function fallbackCode(server) {
    try {
      const sc = root.SampServerCode;
      if (sc) {
        const code = sc.brandCode({ hostname: server.hostname || "", gamemode: server.gamemode || "" }) + sc.modeOf({ hostname: server.hostname || "", gamemode: server.gamemode || "", tags: (server.tags || []).join(",") });
        if (code) return code;
      }
    } catch (error) {
      // fallback
    }
    return String(server.hostname || "SRV").replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase() || "SRV";
  }

  function loadProfile(force) {
    if (state.loading) return Promise.resolve(state.profile);
    if (!force && state.profile && Date.now() - state.loadedAt < 120000) return Promise.resolve(state.profile);
    state.loading = true;
    return fetch(PROFILE_URL, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.success) {
          state.profile = data;
          state.loadedAt = Date.now();
        }
        return state.profile;
      })
      .catch(() => state.profile)
      .finally(() => {
        state.loading = false;
      });
  }

  function showPassportView() {
    const view = byId("passportView");
    if (!view) return;
    document.body.classList.add("is-passport");
    view.hidden = false;
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.hidden = true;
    });
    try {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      window.scrollTo(0, 0);
    }
  }

  function open(id, options) {
    const serverId = String(id || "").trim();
    if (!serverId) return;
    state.activeServer = serverId;
    state.selectedBadge = null;
    const opts = options || {};
    if (!opts.fromHash) {
      try {
        history.pushState(null, "", `#s=${serverId}`);
      } catch (error) {
        location.hash = `#s=${serverId}`;
      }
    }
    showPassportView();
    renderPassport();
    const view = byId("passportView");
    if (view && !state.profile) {
      view.innerHTML = '<section class="panel passport-card"><p class="world-empty">Memuat paspor server…</p></section>';
    }
    loadProfile(false).then(() => {
      if (state.activeServer === serverId) renderPassport();
    });
    loadSkyRows().then(() => {
      if (state.activeServer === serverId) renderPassport();
    });
  }

  function close() {
    state.activeServer = null;
    const view = byId("passportView");
    if (view) {
      view.hidden = true;
      view.innerHTML = "";
    }
    document.body.classList.remove("is-passport");
    try {
      history.replaceState(null, "", "#f1");
    } catch (error) {
      location.hash = "#f1";
    }
    if (window.SampTerminal && window.SampTerminal.setActiveCommand) {
      window.SampTerminal.setActiveCommand("issg", { hash: false });
    }
  }

  function applyHash() {
    const hash = String(location.hash || "").replace(/^#/, "");
    if (!hash.toLowerCase().startsWith("s=")) return false;
    const id = decodeURIComponent(hash.slice(2));
    if (!id) return true;
    open(id, { fromHash: true });
    return true;
  }

  // ---------- Share card (canvas murni, tanpa logo eksternal) ----------

  function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    words.forEach((word) => {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth || !line) {
        line = test;
      } else {
        lines.push(line);
        line = word;
      }
    });
    if (line) lines.push(line);
    const shown = lines.slice(0, maxLines || 3);
    shown.forEach((l, i) => {
      let textLine = l;
      if (i === shown.length - 1 && lines.length > shown.length) {
        textLine = `${l.slice(0, Math.max(0, l.length - 1))}…`;
      }
      ctx.fillText(textLine, x, y + i * lineHeight);
    });
    return (y + shown.length * lineHeight);
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function formatRainText(server) {
    const summary = server.summary || {};
    if (summary.rainPct === null || summary.rainPct === undefined) return "—";
    return `${pct1(summary.rainPct)}%`;
  }

  function drawShareCard(canvas, server, profile, format) {
    const W = 1080;
    const H = format === "square" ? 1080 : 1920;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const nowSeconds = (profile && profile.now) || Math.floor(Date.now() / 1000);
    const code = server.code || fallbackCode(server);
    const badges = computeBadges(server, profile, nowSeconds).slice(0, 2);
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#070b14");
    grad.addColorStop(0.55, "#101827");
    grad.addColorStop(1, "#1b1408");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // grid halus
    ctx.strokeStyle = "rgba(148,163,184,0.08)";
    ctx.lineWidth = 2;
    for (let x = 0; x <= W; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y <= H; y += 90) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // aksen
    ctx.fillStyle = "#f59e0b";
    drawRoundedRect(ctx, 70, 78, 14, 56, 7);
    ctx.fill();
    ctx.fillStyle = "#fbbf24";
    ctx.font = "700 30px system-ui, sans-serif";
    ctx.fillText("ISSG · PASPOR SERVER", 106, 118);

    const compact = format === "square";
    const codeY = compact ? 360 : 520;
    ctx.textAlign = "center";
    ctx.fillStyle = "#f8fafc";
    ctx.font = `900 ${compact ? 230 : 280}px "Cascadia Code", Consolas, monospace`;
    ctx.fillText(code, W / 2, codeY);
    ctx.font = `700 ${compact ? 46 : 54}px system-ui, sans-serif`;
    ctx.fillStyle = "#e2e8f0";
    const afterName = wrapCanvasText(ctx, server.hostname || server.id, W / 2, codeY + (compact ? 80 : 100), W - 160, compact ? 56 : 66, 2);
    ctx.textAlign = "left";

    const statTop = compact ? 560 : 810;
    const stats = [
      ["RECORD", intFmt(server.recordPeak)],
      ["PEMAIN SEKARANG", intFmt(server.now ? server.now.onlinePlayers : 0)],
      ["BADAI PETIR", formatRainText(server)],
    ];
    const boxW = (W - 140 - 32) / 3;
    stats.forEach(([label, value], i) => {
      const x = 70 + i * (boxW + 16);
      ctx.fillStyle = "rgba(15,23,42,0.82)";
      drawRoundedRect(ctx, x, statTop, boxW, compact ? 170 : 200, 24);
      ctx.fill();
      ctx.strokeStyle = "rgba(245,158,11,0.32)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#94a3b8";
      ctx.font = "700 22px system-ui, sans-serif";
      ctx.fillText(label, x + 24, statTop + 48);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 58px \"Cascadia Code\", Consolas, monospace";
      ctx.fillText(value, x + 24, statTop + (compact ? 128 : 148));
    });

    // lencana
    const badgeY = statTop + (compact ? 220 : 270);
    let bx = 70;
    if (badges.length) {
      badges.forEach((badge) => {
        ctx.font = "700 32px system-ui, sans-serif";
        const tw = ctx.measureText(badge.label).width;
        const bw = tw + 56;
        if (bx + bw > W - 70) return;
        ctx.fillStyle = "rgba(245,158,11,0.16)";
        drawRoundedRect(ctx, bx, badgeY, bw, 68, 34);
        ctx.fill();
        ctx.strokeStyle = "rgba(245,158,11,0.55)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#fef3c7";
        ctx.fillText(badge.label, bx + 28, badgeY + 45);
        bx += bw + 16;
      });
    } else {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 30px system-ui, sans-serif";
      ctx.fillText("Belum ada lencana yang terbuka", 70, badgeY + 44);
    }

    // footer
    const today = wibParts(nowSeconds).dateLabel;
    const daysRecorded = (server.summary && server.summary.days) || 0;
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 30px system-ui, sans-serif";
    const footY = H - (compact ? 130 : 190);
    ctx.fillText(`${today} · ${daysRecorded} hari rekaman`, 70, footY);
    ctx.fillStyle = "#f59e0b";
    ctx.font = "700 30px \"Cascadia Code\", Consolas, monospace";
    ctx.fillText(`bloombergsamp.vercel.app/#s=${server.id}`, 70, footY + 58);
    ctx.fillStyle = "rgba(148,163,184,0.55)";
    ctx.font = "500 24px system-ui, sans-serif";
    ctx.fillText("Data ISSG · sa-mp.co.id · oleh akmalshellby", 70, H - 52);
  }

  function openShare(serverId) {
    const server = findServer(state.profile, serverId);
    const modal = byId("shareModal");
    const canvas = byId("shareCanvas");
    if (!server || !modal || !canvas) return;
    state.shareServer = server;
    const note = byId("shareModalNote");
    if (note) note.textContent = "Kartu digambar lokal di browser. Logo eksternal tidak dipakai.";
    drawShareCard(canvas, server, state.profile, "story");
    modal.hidden = false;
    try {
      modal.dataset.format = "story";
    } catch (error) {
      // abaikan
    }
  }

  function closeShare() {
    const modal = byId("shareModal");
    if (modal) modal.hidden = true;
    state.shareServer = null;
  }

  function downloadShare(format) {
    const server = state.shareServer;
    const canvas = byId("shareCanvas");
    if (!server || !canvas) return;
    drawShareCard(canvas, server, state.profile, format);
    try {
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `issg-${server.code || "server"}-${format === "square" ? "1080x1080" : "1080x1920"}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      }, "image/png");
    } catch (error) {
      // abaikan
    }
    const note = byId("shareModalNote");
    if (note) note.textContent = `PNG ${format === "square" ? "1080×1080" : "1080×1920"} siap diunduh.`;
  }

  // ---------- Rekap Mingguan ----------

  function renderRecap() {
    const box = byId("weeklyRecap");
    if (!box) return;
    if (!state.profile) {
      box.innerHTML = '<div class="world-card-head"><span class="panel-label">REKAP MINGGUAN · SENIN</span></div><p class="world-empty">Memuat rekap mingguan…</p>';
      loadProfile(false).then(() => {
        if (state.profile) renderRecap();
      });
      return;
    }
    const profile = state.profile;
    const nowSeconds = profile.now || Math.floor(Date.now() / 1000);
    const today = wibParts(nowSeconds);
    const weekStartTs = nowSeconds - 7 * 86400;
    const servers = profile.servers || [];
    const weekDateSet = new Set();
    for (let i = 0; i < 7; i += 1) weekDateSet.add(wibParts(nowSeconds - i * 86400).dayKey);

    let topRiser = null;
    let topRecord = null;
    let topRain = null;
    let revived = null;
    servers.forEach((server) => {
      const timeline = (server.summary && server.summary.timeline) || [];
      const week = timeline.filter((day) => weekDateSet.has(day.date));
      if (week.length >= 2) {
        const first = week[0];
        const last = week[week.length - 1];
        if (Number(first.avg) > 0) {
          const deltaPct = ((Number(last.avg) - Number(first.avg)) / Number(first.avg)) * 100;
          if (!topRiser || deltaPct > topRiser.deltaPct) topRiser = { server, first, last, deltaPct };
        }
        const minDay = week.reduce((min, day) => (day.avg < min.avg ? day : min), week[0]);
        if (minDay.avg <= 1 && last.avg >= 10 && minDay.date !== last.date) {
          if (!revived || last.avg > revived.last.avg) revived = { server, minDay, last };
        }
      }
      if (server.recordTs >= weekStartTs && server.recordTs <= nowSeconds) {
        if (!topRecord || server.recordPeak > topRecord.recordPeak) topRecord = server;
      }
      const rainMinutes = Number(server.summary && server.summary.rainMinutes) || 0;
      if (rainMinutes > 0 && (!topRain || rainMinutes > topRain.rainMinutes)) {
        topRain = { server, rainMinutes };
      }
    });

    const wrappedStart = Date.UTC(today.year, 0, 1) / 1000;
    // Wrapped mulai 1 Januari 2027.
    const wrappedTarget = Date.UTC(2027, 0, 1) / 1000;
    const wrappedDays = Math.max(0, Math.ceil((wrappedTarget - nowSeconds) / 86400));
    const wrappedNote = wrappedDays > 0 ? `SA-MP Wrapped mulai dihitung 1 Januari 2027 (${wrappedDays} hari lagi).` : "SA-MP Wrapped sudah mulai dihitung sejak 1 Januari 2027.";

    const cells = [
      ["TOP NAIK", topRiser ? `${esc(topRiser.server.hostname)}<br><b>+${pct1(topRiser.deltaPct)}%</b> (${pct1(topRiser.first.avg)} → ${pct1(topRiser.last.avg)} pemain)` : "Belum cukup data mingguan."],
      ["RECORD BARU", topRecord ? `${esc(topRecord.hostname)}<br><b>${intFmt(topRecord.recordPeak)} pemain</b> · ${wibParts(topRecord.recordTs).dateLabel}` : "Belum ada record baru minggu ini."],
      ["BADAI PETIR TERBANYAK", topRain ? `${esc(topRain.server.hostname)}<br><b>${intFmt(topRain.rainMinutes)} menit badai petir</b> minggu ini` : "Belum ada badai petir terekam minggu ini."],
      ["SERVER HIDUP LAGI", revived ? `${esc(revived.server.hostname)}<br><b>${pct1(revived.minDay.avg)} → ${pct1(revived.last.avg)} pemain</b>` : "Belum ada server yang hidup lagi minggu ini."],
    ];
    box.innerHTML = `
      <div class="world-card-head">
        <span class="panel-label">REKAP MINGGUAN · EDISI SENIN ${esc(today.dateLabel)}</span>
        <span class="world-meta">${esc(wrappedNote)}</span>
      </div>
      <div class="weekly-recap-grid">
        ${cells.map(([title, body]) => `<div class="recap-cell"><strong>${title}</strong>${body}</div>`).join("")}
      </div>`;
  }

  function bind() {
    if (state.bound || typeof document === "undefined") return;
    state.bound = true;
    const view = byId("passportView");
    if (view) {
      view.addEventListener("click", (event) => {
        if (event.target.closest("[data-passport-back]")) {
          close();
          return;
        }
        const badgeBtn = event.target.closest("[data-badge-id]");
        if (badgeBtn) {
          state.selectedBadge = state.selectedBadge === badgeBtn.dataset.badgeId ? null : badgeBtn.dataset.badgeId;
          renderPassport();
          return;
        }
        if (event.target.closest("[data-passport-share]")) {
          openShare(state.activeServer);
          return;
        }
        if (event.target.closest("[data-passport-duel]")) {
          const serverId = state.activeServer;
          close();
          if (window.SampTerminal && window.SampTerminal.setActiveCommand) window.SampTerminal.setActiveCommand("vs", { hash: false });
          try {
            const selectA = byId("compareSelectA");
            const selectB = byId("compareSelectB");
            if (selectA && serverId) {
              selectA.value = serverId.includes(":") ? serverId : serverId;
              selectA.dispatchEvent(new Event("change", { bubbles: true }));
            }
            if (selectB) {
              const opt = Array.from(selectB.options).find((o) => o.value !== serverId);
              if (opt) {
                selectB.value = opt.value;
                selectB.dispatchEvent(new Event("change", { bubbles: true }));
              }
            }
          } catch (error) {
            // abaikan
          }
        }
      });
    }
    const modal = byId("shareModal");
    if (modal) {
      modal.addEventListener("click", (event) => {
        if (event.target === modal || event.target.closest("#shareModalClose")) {
          closeShare();
          return;
        }
        const btn = event.target.closest("[data-share-format]");
        if (btn) downloadShare(btn.dataset.shareFormat === "square" ? "square" : "story");
      });
    }
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && modal && !modal.hidden) closeShare();
    });
    window.addEventListener("hashchange", () => {
      const hash = String(location.hash || "");
      if (hash.toLowerCase().startsWith("#s=")) applyHash();
      else if (state.activeServer && !hash.toLowerCase().startsWith("#n=")) {
        state.activeServer = null;
        const v = byId("passportView");
        if (v) {
          v.hidden = true;
          v.innerHTML = "";
        }
        document.body.classList.remove("is-passport");
      }
    });
    // Rekap mingguan ikut terisi saat halaman dibuka langsung di #f7.
    if (String(location.hash || "").toLowerCase().startsWith("#f7")) renderRecap();
  }

  function init() {
    if (typeof document === "undefined") return;
    bind();
    if (String(location.hash || "").toLowerCase().startsWith("#s=")) applyHash();
    // Muat profile di latar supaya rekap & paspor cepat saat dibuka.
    loadProfile(false).then(() => {
      renderRecap();
    });
    loadSkyRows();
  }

  const api = {
    safeWebLink,
    computeBadges,
    ageText,
    weatherName,
    daysBetween,
    drawShareCard,
    buildSkyStrip,
    renderSkyCard,
    open,
    close,
    applyHash,
    renderRecap,
    resolveJson: function resolveJson() {
      return { ok: true };
    },
    getProfile: () => state.profile,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SampPassport = api;

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
