/* Mode "SERVER GUE" di F1 — pengingat server langganan, disimpan lokal. */
(function (root) {
  "use strict";

  const PROFILE_URL = "/api/profile";
  const STORAGE_KEY = "samp.serverGue.v1";

  const state = {
    profile: null,
    loading: false,
    loadedAt: 0,
    stored: null,
    sessionBaseline: null,
    settled: false,
    editing: false,
    bound: false,
    eventsSeen: 0,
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

  function fmtInt(value) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n).toLocaleString("id-ID") : "0";
  }

  function pct1(value) {
    const n = Number(value);
    return Number.isFinite(n) ? (Math.round(n * 10) / 10).toLocaleString("id-ID") : "0";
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
      dateLabel: `${pad(d.getUTCDate())} ${["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"][d.getUTCMonth()]} ${d.getUTCFullYear()}`,
      timeLabel: `${pad(d.getUTCHours())}.${pad(d.getUTCMinutes())} WIB`,
    };
  }

  function readStored() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      return parsed;
    } catch (error) {
      return null;
    }
  }

  function writeStored(value) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(value || {}));
    } catch (error) {
      // localStorage bisa diblokir; sesi ini tetap jalan
    }
  }

  function codeMapFor(profile) {
    const map = new Map();
    const servers = (profile && profile.servers) || [];
    servers.forEach((server) => {
      if (server.code) map.set(server.id, String(server.code));
    });
    try {
      if (root.SampServerCode && typeof root.SampServerCode.assignCodes === "function") {
        const assigned = root.SampServerCode.assignCodes(
          servers.map((server) => ({
            id: server.id,
            hostname: server.hostname || "",
            gamemode: server.gamemode || "",
            tags: Array.isArray(server.tags) ? server.tags.join(",") : "",
            recordPeak: Number(server.recordPeak) || 0,
          }))
        );
        servers.forEach((server) => {
          if (!map.has(server.id)) map.set(server.id, assigned.get(server.id) || "SRV");
        });
      }
    } catch (error) {
      // biarkan fallback
    }
    return map;
  }

  function codeOf(server, codeMap) {
    if (!server) return "";
    if (server.code) return String(server.code);
    if (codeMap && codeMap.has(server.id)) return codeMap.get(server.id);
    return "";
  }

  function findServer(profile, id) {
    if (!profile || !Array.isArray(profile.servers) || !id) return null;
    return profile.servers.find((server) => server.id === id) || null;
  }

  function resolveServer(query, profile, codeMap) {
    const raw = String(query == null ? "" : query).trim().toLowerCase();
    if (!raw) return null;
    const servers = (profile && profile.servers) || [];
    const maps = codeMap || codeMapFor(profile);
    const byId = servers.find((server) => String(server.id).toLowerCase() === raw);
    if (byId) return byId;
    const byCode = servers.find((server) => String(codeOf(server, maps)).toLowerCase() === raw);
    if (byCode) return byCode;
    const byStart = servers.find(
      (server) =>
        String(server.hostname || "").toLowerCase().startsWith(raw) ||
        String(codeOf(server, maps)).toLowerCase().startsWith(raw)
    );
    if (byStart) return byStart;
    return servers.find((server) => String(server.hostname || "").toLowerCase().includes(raw)) || null;
  }

  function weeklyChange(server, nowSeconds) {
    const now = Number(nowSeconds) || Math.floor(Date.now() / 1000);
    const summary = (server && server.summary) || {};
    const timeline = Array.isArray(summary.timeline) ? summary.timeline : [];
    const targetKey = wibParts(now - 7 * 86400).dayKey;
    const targetTs = now - 7 * 86400;
    let match = null;
    let bestDiff = Infinity;
    timeline.forEach((day) => {
      const ts = Date.parse(`${day.date}T00:00:00+07:00`) / 1000;
      if (!Number.isFinite(ts)) return;
      const diff = Math.abs(ts - targetTs);
      if (diff < bestDiff) {
        bestDiff = diff;
        match = day;
      }
    });
    // Toleransi ±1 hari supaya tanggal yang sama tetap ketemu walau ada bolong.
    const usable = match && bestDiff <= 36 * 3600 && match.date !== targetKey ? match : match && match.date === targetKey ? match : null;
    if (!usable) {
      return {
        available: false,
        days: Number(summary.days) || timeline.length || 0,
        text: `belum ada (${fmtInt(Math.min(7, Number(summary.days) || timeline.length || 0))}/7 hari)`,
      };
    }
    const currentOnline = server.now ? Number(server.now.onlinePlayers) || 0 : 0;
    const baseAvg = Number(usable.avg) || 0;
    if (baseAvg <= 0) {
      return { available: false, days: Number(summary.days) || 0, text: `belum ada (${fmtInt(Math.min(7, Number(summary.days) || 0))}/7 hari)` };
    }
    const deltaPct = ((currentOnline - baseAvg) / baseAvg) * 100;
    return {
      available: true,
      deltaPct,
      baseAvg,
      date: usable.date,
      currentOnline,
      text: `${deltaPct > 0 ? "▲ +" : deltaPct < 0 ? "▼ " : "• "}${pct1(deltaPct)}% dari ${pct1(baseAvg)} (${usable.date})`,
    };
  }

  function currentBadges(profile, server) {
    try {
      if (root.SampPassport && typeof root.SampPassport.computeBadges === "function") {
        return root.SampPassport.computeBadges(server, profile, (profile && profile.now) || Math.floor(Date.now() / 1000)) || [];
      }
    } catch (error) {
      // abaikan
    }
    return [];
  }

  function newsForServer(server, baseline, nowSeconds) {
    const since = Number(baseline && baseline.lastVisitTs) || 0;
    let events = [];
    try {
      if (root.SampNewswire && typeof root.SampNewswire.getState === "function") {
        const ws = root.SampNewswire.getState();
        events = (ws && Array.isArray(ws.events) && ws.events) || [];
      }
    } catch (error) {
      events = [];
    }
    const sinceFilter = since > 0 ? since : nowSeconds - 86400;
    const list = events
      .filter((ev) => ev && ev.serverId === server.id && Number(ev.t) > sinceFilter)
      .sort((a, b) => Number(b.t) - Number(a.t))
      .slice(0, 3);
    const oldest = Math.max(sinceFilter, nowSeconds - 86400);
    const capped = since === 0 || since < nowSeconds - 86400;
    return {
      list,
      since,
      capped,
      windowText: since > 0 ? `sejak ${wibParts(since).dateLabel} ${wibParts(since).timeLabel}` : "24 jam terakhir",
      note: capped && since > 0 ? "Berita yang tersedia hanya 24 jam terakhir." : "",
    };
  }

  function buildSummary(profile, server, baseline, events, nowSeconds) {
    const now = nowSeconds || (profile && profile.now) || Math.floor(Date.now() / 1000);
    const codeMap = codeMapFor(profile);
    const code = codeOf(server, codeMap);
    const rank = Number(server.rank) || 0;
    const lastRank = Number(baseline && baseline.lastRank) || 0;
    let rankText = rank > 0 ? `#${fmtInt(rank)}` : "—";
    let rankDelta = null;
    if (rank > 0 && lastRank > 0) {
      rankDelta = lastRank - rank;
      rankText = rankDelta > 0 ? `▲ ${fmtInt(rankDelta)} ke #${fmtInt(rank)}` : rankDelta < 0 ? `▼ ${fmtInt(Math.abs(rankDelta))} ke #${fmtInt(rank)}` : `• tetap #${fmtInt(rank)}`;
    }
    const badges = currentBadges(profile, server);
    const oldBadgeIds = baseline && Array.isArray(baseline.badges) ? baseline.badges : null;
    const newBadges = oldBadgeIds ? badges.filter((badge) => !oldBadgeIds.includes(badge.id)) : [];
    const news = newsForServer(server, baseline, now);
    return {
      code,
      rank,
      lastRank,
      rankDelta,
      rankText,
      online: Number(server.now && server.now.onlinePlayers) || 0,
      maxplayers: Number(server.now && server.now.maxplayers) || 0,
      recordPeak: Number(server.recordPeak) || 0,
      avg: Number(server.summary && server.summary.avg) || 0,
      weekly: weeklyChange(server, now),
      badges,
      newBadges,
      news,
      games: Number(server.summary && server.summary.days) || 0,
    };
  }

  function serverOptions(profile) {
    const map = codeMapFor(profile);
    return ((profile && profile.servers) || [])
      .slice()
      .sort((a, b) => (Number(b.now && b.now.onlinePlayers) || 0) - (Number(a.now && a.now.onlinePlayers) || 0))
      .map((server) => ({
        id: server.id,
        hostname: server.hostname || server.id,
        code: codeOf(server, map),
        online: Number(server.now && server.now.onlinePlayers) || 0,
      }));
  }

  // ---------- UI ----------

  function renderOnboarding(section, compact) {
    const options = serverOptions(state.profile);
    const listHtml = options
      .map((opt) => `<option value="${esc(opt.code || opt.hostname)}" label="${esc(opt.hostname)} · ${fmtInt(opt.online)} pemain">${esc(opt.hostname)}</option>`)
      .join("");
    if (compact) {
      section.innerHTML = `
        <div class="world-card-head">
          <span class="panel-label">SERVER GUE</span>
          <span class="world-meta">Belum dipilih</span>
        </div>
        <p class="cerita-sub">Server gue belum dipilih. Pilih sekali supaya F1 bisa menampilkan kabar server itu sejak kunjungan terakhir. <button type="button" class="cerita-link" data-mine-open>Pilih server gue</button></p>`;
      return;
    }
    section.innerHTML = `
      <div class="world-card-head">
        <span class="panel-label">SERVER GUE</span>
        <span class="world-meta">Kunjungan pertama</span>
      </div>
      <div class="server-gue-card">
        <h2 class="server-gue-name">Lu biasa main di mana?</h2>
        <p class="cerita-sub">Pilih server yang paling sering lu mainin. Cuma disimpan di browser ini (localStorage), bukan dikirim ke mana-mana. Bisa dilewati.</p>
        <div class="server-gue-pick">
          <input id="serverGueInput" class="search-input" type="search" list="serverGueList" placeholder="Ketik nama atau kode server, mis. JGRP" autocomplete="off" spellcheck="false" aria-label="Cari server gue">
          <datalist id="serverGueList">${listHtml}</datalist>
          <button type="button" class="action-button" data-mine-save>Ini server gue</button>
          <button type="button" class="action-button" data-mine-skip>Lewati</button>
        </div>
        <p id="serverGueHint" class="cerita-sub" role="status" hidden></p>
        ${state.profile ? "" : '<p class="cerita-sub">Memuat daftar server…</p>'}
      </div>`;
  }

  function renderCard(section, server, summary, baseline) {
    const news = summary.news;
    const newsHtml = news.list.length
      ? `<ul class="server-gue-news">${news.list.map((ev) => `<li><b>${esc(wibParts(ev.t).timeLabel)}</b> · ${esc(ev.text)}</li>`).join("")}</ul>${news.note ? `<p class="cerita-sub">${esc(news.note)}</p>` : ""}`
      : `<p class="cerita-sub">Belum ada kabar baru server ini ${esc(news.windowText)}.</p>${news.note ? `<p class="cerita-sub">${esc(news.note)}</p>` : ""}`;
    const badgeHtml = summary.newBadges.length
      ? `<div class="server-gue-top">${summary.newBadges.map((badge) => `<span class="badge-chip">${esc(badge.label)}</span>`).join("")}</div>`
      : `<p class="cerita-sub">${summary.badges.length ? `${summary.badges.length} lencana terbuka, belum ada yang baru sejak kunjungan terakhir.` : "Belum ada lencana yang syaratnya terpenuhi."}</p>`;
    const weekly = summary.weekly;
    section.innerHTML = `
      <div class="world-card-head">
        <span class="panel-label">SERVER GUE</span>
        <div class="action-button-row">
          <button type="button" class="cerita-share" data-mine-passport>Buka Paspor</button>
          <button type="button" class="cerita-share" data-mine-change>Ganti server</button>
        </div>
      </div>
      <div class="server-gue-card">
        <div class="server-gue-top">
          <span class="server-gue-code">${esc(summary.code || "SRV")}</span>
          <span class="server-gue-name">${esc(server.hostname || server.id)}</span>
          <span class="meta-note">${fmtInt(summary.online)}/${fmtInt(summary.maxplayers)} pemain sekarang</span>
        </div>
        <div class="server-gue-kpis">
          <div class="server-gue-kpi"><span>RANK SEKARANG</span><strong>${esc(summary.rankText)}</strong></div>
          <div class="server-gue-kpi"><span>VS MINGGU LALU</span><strong>${esc(weekly.text)}</strong></div>
          <div class="server-gue-kpi"><span>RECORD</span><strong>${fmtInt(summary.recordPeak)} pemain</strong></div>
          <div class="server-gue-kpi"><span>LENCANA BARU</span><strong>${fmtInt(summary.newBadges.length)}</strong></div>
        </div>
        <div>
          <span class="panel-label">KABAR ${esc(news.windowText.toUpperCase())}</span>
          ${newsHtml}
        </div>
        <div>
          <span class="panel-label">LENCANA BARU SEJAK KUNJUNGAN TERAKHIR</span>
          ${badgeHtml}
        </div>
      </div>`;
  }

  function baselineFor(profile, server, previous) {
    const now = (profile && profile.now) || Math.floor(Date.now() / 1000);
    const summary = buildSummary(profile, server, previous || {}, [], now);
    return {
      id: server.id,
      name: server.hostname || server.id,
      lastVisitTs: now,
      lastRank: summary.rank || (previous && previous.lastRank) || 0,
      lastOnline: summary.online,
      badges: summary.badges.map((badge) => badge.id),
      skipped: false,
    };
  }

  function render() {
    if (typeof document === "undefined") return;
    const section = byId("serverGue");
    if (!section) return;
    if (!state.stored) state.stored = readStored();
    const stored = state.stored || {};
    if (!state.profile) {
      if (state.editing || (!stored.id && !stored.skipped)) renderOnboarding(section, false);
      else if (!stored.id) renderOnboarding(section, true);
      else section.innerHTML = '<div class="world-card-head"><span class="panel-label">SERVER GUE</span></div><p class="cerita-sub">Memuat server gue…</p>';
      return;
    }
    if (state.editing || !stored.id) {
      if (!state.editing && stored.skipped) renderOnboarding(section, true);
      else renderOnboarding(section, false);
      return;
    }
    const profile = state.profile;
    const server = findServer(profile, stored.id);
    if (!server) {
      section.innerHTML = `
        <div class="world-card-head"><span class="panel-label">SERVER GUE</span><span class="world-meta">Tidak ditemukan</span></div>
        <p class="cerita-sub">Server pilihanmu (${esc(stored.id)}) tidak ada di data terbaru. Bisa jadi sudah delisting atau ganti alamat. <button type="button" class="cerita-link" data-mine-change>Ganti server gue</button></p>`;
      return;
    }
    const summary = buildSummary(profile, server, state.sessionBaseline || stored, [], profile.now || Math.floor(Date.now() / 1000));
    renderCard(section, server, summary, state.sessionBaseline || stored);
    // Setelah kabar sejak kunjungan terakhir ditampilkan, simpan baseline baru
    // untuk kunjungan berikutnya. Sesi ini tetap memakai baseline lama.
    if (!state.settled) {
      state.sessionBaseline = stored;
      state.settled = true;
      const next = baselineFor(profile, server, stored);
      state.stored = next;
      writeStored(next);
    }
  }

  function saveQuery(query) {
    const section = byId("serverGue");
    const hint = byId("serverGueHint");
    const server = resolveServer(query, state.profile, codeMapFor(state.profile));
    if (!server) {
      if (hint) {
        hint.hidden = false;
        hint.textContent = "Server tidak ketemu. Coba ketik nama atau kode lain (mis. JGRP, VSRP), atau klik Lewati.";
      }
      return;
    }
    const next = baselineFor(state.profile, server, state.stored || {});
    state.stored = next;
    state.sessionBaseline = null;
    state.settled = false;
    state.editing = false;
    writeStored(next);
    render();
    if (section && typeof section.scrollIntoView === "function") {
      try {
        section.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } catch (error) {
        // abaikan
      }
    }
  }

  function skip() {
    const next = { ...(state.stored || {}), skipped: true, id: "" };
    state.stored = next;
    state.editing = false;
    writeStored(next);
    render();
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
        render();
      });
  }

  function bind() {
    if (state.bound || typeof document === "undefined") return;
    state.bound = true;
    const section = byId("serverGue");
    if (section) {
      section.addEventListener("click", (event) => {
        if (event.target.closest("[data-mine-save]")) {
          const input = byId("serverGueInput");
          saveQuery(input ? input.value : "");
          return;
        }
        if (event.target.closest("[data-mine-skip]")) {
          skip();
          return;
        }
        if (event.target.closest("[data-mine-open]")) {
          state.editing = true;
          render();
          const input = byId("serverGueInput");
          if (input) input.focus();
          return;
        }
        if (event.target.closest("[data-mine-change]")) {
          state.editing = true;
          state.settled = false;
          state.sessionBaseline = null;
          render();
          const input = byId("serverGueInput");
          if (input) input.focus();
          return;
        }
        const passportBtn = event.target.closest("[data-mine-passport]");
        if (passportBtn) {
          const stored = state.stored || {};
          if (stored.id) {
            try {
              if (root.SampPassport && typeof root.SampPassport.open === "function") root.SampPassport.open(stored.id);
              else location.hash = `#s=${stored.id}`;
            } catch (error) {
              location.hash = `#s=${stored.id}`;
            }
          }
        }
      });
      section.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && event.target && event.target.id === "serverGueInput") {
          event.preventDefault();
          saveQuery(event.target.value);
        }
      });
    }
    window.addEventListener("samp:newswire-updated", () => {
      // Kabar server butuh events newswire; render ulang tanpa mengubah baseline.
      if (state.profile && (state.stored || {}).id) render();
    });
    window.addEventListener("hashchange", () => {
      if (String(location.hash || "").toLowerCase() === "#f1") render();
    });
  }

  function init() {
    if (typeof document === "undefined") return;
    bind();
    state.stored = readStored();
    render();
    loadProfile(false);
    // Newswire biasanya selesai setelah profil; cek sekali lagi tanpa mengganggu.
    setTimeout(() => {
      if (state.profile) render();
    }, 1800);
  }

  function getServerId() {
    if (!state.stored) state.stored = readStored();
    return (state.stored && state.stored.id) || "";
  }

  const api = {
    STORAGE_KEY,
    getServerId,
    readStored,
    resolveServer,
    weeklyChange,
    buildSummary,
    serverOptions,
    render,
    loadProfile,
    _internals: { codeMapFor, codeOf, newsForServer, baselineFor },
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SampMine = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
