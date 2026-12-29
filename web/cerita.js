/* ISSG CERITA (F6) — 7 kelompok indikator + akses SIGNALS lama. */
(function (root) {
  "use strict";

  const PROFILE_URL = "/api/profile";
  const CSV_URL = "/api/data.csv?range=14d";
  const TABS = ["cuaca", "jam", "akta", "mesin", "warga", "kebiasaan", "radar", "signals"];

  const state = {
    profile: null,
    rows: [],
    model: null,
    loading: false,
    loadedAt: 0,
    failed: false,
    activeTab: "cuaca",
    bound: false,
  };

  function byId(id) {
    return typeof document !== "undefined" ? document.getElementById(id) : null;
  }

  function modelLib() {
    return root.SampCeritaModel || (typeof require === "function" ? require("./cerita-model.js") : null);
  }

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function copyText(text) {
    try {
      if (root.SampWorld && typeof root.SampWorld.copyTextToClipboard === "function") {
        return root.SampWorld.copyTextToClipboard(text);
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

  function parseRows(text) {
    const lib = modelLib();
    try {
      if (typeof parseCsv === "function") return parseCsv(text);
    } catch (error) {
      // fallback parser
    }
    try {
      if (typeof window !== "undefined" && window.parseCsv) return window.parseCsv(text);
    } catch (error) {
      // fallback parser
    }
    return lib && lib.parseCsvFallback ? lib.parseCsvFallback(text) : [];
  }

  function renderList(card) {
    if (!card.list || !card.list.length) return "";
    const items = card.list
      .map((item, index) => {
        const name = item.id
          ? `<button type="button" class="cerita-link" data-cerita-server="${esc(item.id)}">${esc(item.name)}</button>`
          : esc(item.name);
        const duel = item.duel
          ? `<button type="button" class="cerita-share" data-duel-a="${esc(item.duel.a)}" data-duel-b="${esc(item.duel.b)}">Adu</button>`
          : "";
        return `<li${duel ? ' class="has-duel"' : ""}><span class="rank">${index + 1}</span><span class="name">${name}</span><span class="val">${esc(item.value)}</span>${duel}</li>`;
      })
      .join("");
    return `<ol class="cerita-list">${items}</ol>`;
  }

  function safeGrad(grad) {
    const text = String(grad || "").trim();
    if (!text || !/^[a-z0-9#(),.%\s-]+$/i.test(text)) return "linear-gradient(135deg, #1e293b, #0f172a)";
    return text;
  }

  function skyBox(grad) {
    return `<span class="sky-box" style="background:${esc(safeGrad(grad))}" title="ilustrasi warna, bukan tangkapan game" aria-hidden="true"></span>`;
  }

  function renderAlerts(card) {
    const alerts = Array.isArray(card.alerts) ? card.alerts : [];
    if (!alerts.length) return "";
    const items = alerts
      .map((item) => {
        const name = item.id
          ? `<button type="button" class="cerita-link sky-alert-name" data-cerita-server="${esc(item.id)}">${esc(item.name)}</button>`
          : `<span class="sky-alert-name">${esc(item.name)}</span>`;
        const idText = item.skyId !== null && item.skyId !== undefined ? ` · ID ${item.skyId}` : "";
        return `<li class="sky-alert">
          ${skyBox(item.grad)}
          <span class="sky-alert-main">
            ${name}
            <span class="sky-alert-sub">${esc(item.skyName)}${esc(idText)} · <span class="sky-alert-players">${esc(item.playersText)}</span></span>
          </span>
        </li>`;
      })
      .join("");
    return `<div class="sky-alerts-wrap"><span class="panel-label">SERVER DENGAN LANGIT KHUSUS</span><ul class="sky-alerts">${items}</ul></div>`;
  }

  function renderCard(card) {
    const progress = card.progress
      ? `<div class="cerita-progress" role="progressbar" aria-label="Progres data ${esc(card.title)}" aria-valuemin="0" aria-valuemax="${esc(card.progress.total)}" aria-valuenow="${esc(card.progress.done)}"><i style="width:${Math.max(0, Math.min(100, Number(card.progress.pct) || 0)).toFixed(1)}%"></i></div>`
      : "";
    const note = card.note ? `<p class="cerita-sub">${esc(card.note)}</p>` : "";
    return `<article class="cerita-card${card.wide ? " is-wide" : ""}${card.kurang ? " is-kurang" : ""}" data-cerita-id="${esc(card.id)}">
      <header class="cerita-head">
        <h3 class="cerita-title">${esc(card.title)}</h3>
        <details class="cerita-help"><summary aria-label="Penjelasan ${esc(card.title)}">?</summary><p>${esc(card.help)}</p></details>
      </header>
      <div class="cerita-big${card.kurang ? " is-kurang" : ""}">${esc(card.big)}</div>
      ${progress}
      ${note}
      <p class="cerita-story">${esc(card.story)}</p>
      ${card.kurang ? "" : renderList(card)}
      ${card.kurang ? "" : renderAlerts(card)}
      <div class="cerita-actions">
        <button type="button" class="cerita-share" data-cerita-share="${esc(card.id)}">Bagikan</button>
      </div>
    </article>`;
  }

  function renderTabs() {
    if (typeof document === "undefined") return;
    document.querySelectorAll("#ceritaTabs [data-cerita-tab]").forEach((tab) => {
      const on = tab.dataset.ceritaTab === state.activeTab;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  function render() {
    if (typeof document === "undefined") return;
    renderTabs();
    const body = byId("ceritaBody");
    const signalsPanel = byId("signalsPanel");
    const signalsMode = state.activeTab === "signals";
    if (signalsPanel) signalsPanel.hidden = !signalsMode;
    if (body) body.hidden = signalsMode;
    if (signalsMode) {
      try {
        if (root.SampSignals && typeof root.SampSignals.render === "function") root.SampSignals.render();
      } catch (error) {
        // modul signals menangani errornya sendiri
      }
      return;
    }
    const ctx = byId("ceritaContext");
    const meta = byId("ceritaMeta");
    if (!body) return;
    if (state.failed && !state.model) {
      body.innerHTML = '<p class="world-empty">Data cerita belum bisa dimuat. Coba buka lagi sebentar lagi atau tekan Refresh Data.</p>';
      return;
    }
    if (!state.model) {
      body.innerHTML = '<p class="world-empty">Memuat indikator…</p>';
      return;
    }
    const cards = state.model.categories[state.activeTab] || [];
    if (ctx) {
      const days = state.model.days;
      ctx.textContent = days > 0
        ? `Rekaman harian ${days} hari${state.model.profile && state.model.profile.meta && state.model.profile.meta.firstDate ? ` (sejak ${state.model.profile.meta.firstDate})` : ""}. Indikator yang belum cukup data ditandai progres, bukan angka.`
        : "Rekaman harian baru dimulai. Indikator yang belum cukup data ditampilkan sebagai progres.";
    }
    if (meta) meta.textContent = `${cards.length} indikator · ${state.rows.length ? `${state.rows.length.toLocaleString("id-ID")} baris 14 hari` : "tanpa CSV 14 hari"}`;
    body.innerHTML = `<div class="cerita-grid">${cards.map(renderCard).join("")}</div>`;
  }

  function load() {
    if (state.loading) return Promise.resolve();
    state.loading = true;
    state.failed = false;
    render();
    const profilePromise = fetch(PROFILE_URL, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);
    const csvPromise = fetch(CSV_URL, { cache: "no-store" })
      .then((res) => (res.ok ? res.text() : ""))
      .catch(() => "");
    return Promise.all([profilePromise, csvPromise]).then(([profile, csvText]) => {
      const lib = modelLib();
      state.profile = profile && profile.success ? profile : null;
      let rows = [];
      try {
        rows = csvText ? parseRows(csvText) : [];
      } catch (error) {
        rows = [];
      }
      state.rows = rows;
      if (state.profile && lib && typeof lib.computeCategories === "function") {
        const model = lib.computeCategories(state.profile, rows, state.profile.now || Math.floor(Date.now() / 1000));
        model.profile = state.profile;
        state.model = model;
        state.failed = false;
        state.loadedAt = Date.now();
      } else {
        state.model = null;
        state.failed = true;
      }
      state.loading = false;
      render();
    });
  }

  function findCard(category, id) {
    if (!state.model) return null;
    const list = state.model.categories[category] || [];
    return list.find((card) => card.id === id) || null;
  }

  function openServer(id) {
    if (!id) return;
    try {
      if (root.SampPassport && typeof root.SampPassport.open === "function") {
        root.SampPassport.open(id);
        return;
      }
    } catch (error) {
      // fallback hash
    }
    if (typeof location !== "undefined") location.hash = `#s=${id}`;
  }

  function openDuel(a, b) {
    if (!a || !b) return;
    try {
      if (root.SampTerminal && typeof root.SampTerminal.setActiveCommand === "function") {
        root.SampTerminal.setActiveCommand("vs");
      }
    } catch (error) {
      // abaikan
    }
    try {
      const selectA = byId("compareSelectA");
      const selectB = byId("compareSelectB");
      if (selectA) {
        selectA.value = a;
        selectA.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (selectB) {
        selectB.value = b;
        selectB.dispatchEvent(new Event("change", { bubbles: true }));
      }
    } catch (error) {
      // abaikan
    }
  }

  function setTab(key) {
    if (!TABS.includes(key)) return;
    state.activeTab = key;
    try {
      history.replaceState(null, "", "#f6");
    } catch (error) {
      // abaikan
    }
    render();
    if (key === "signals") {
      try {
        if (root.SampSignals && typeof root.SampSignals.onShow === "function") root.SampSignals.onShow();
      } catch (error) {
        // abaikan
      }
    }
  }

  function bind() {
    if (state.bound || typeof document === "undefined") return;
    state.bound = true;
    const tabs = byId("ceritaTabs");
    if (tabs) {
      tabs.addEventListener("click", (event) => {
        const tab = event.target.closest("[data-cerita-tab]");
        if (!tab) return;
        setTab(tab.dataset.ceritaTab || "cuaca");
      });
    }
    const panel = byId("ceritaPanel");
    if (panel) {
      panel.addEventListener("click", (event) => {
        const shareBtn = event.target.closest("[data-cerita-share]");
        if (shareBtn) {
          const card = findCard(state.activeTab, shareBtn.dataset.ceritaShare || "");
          if (!card) return;
          const origin = typeof location !== "undefined" ? location.origin : "";
          const text = `${card.shareText}${origin ? ` — ${origin}/#f6` : ""}`;
          copyText(text);
          shareBtn.classList.add("is-copied");
          shareBtn.textContent = "Tersalin ✓";
          setTimeout(() => {
            shareBtn.classList.remove("is-copied");
            shareBtn.textContent = "Bagikan";
          }, 1600);
          return;
        }
        const duelBtn = event.target.closest("[data-duel-a]");
        if (duelBtn) {
          openDuel(duelBtn.dataset.duelA, duelBtn.dataset.duelB);
          return;
        }
        const serverBtn = event.target.closest("[data-cerita-server]");
        if (serverBtn) {
          openServer(serverBtn.dataset.ceritaServer || "");
        }
      });
    }
  }

  function onShow() {
    if (!state.loadedAt && !state.loading) load();
    else if (state.model && Date.now() - state.loadedAt > 180000) load();
    else render();
  }

  function init() {
    if (typeof document === "undefined") return;
    bind();
    const hash = String(location.hash || "").toLowerCase();
    if (hash === "#f6") load();
  }

  const api = {
    load,
    render,
    onShow,
    setTab,
    getState: () => state,
    _internals: { renderCard, renderAlerts, skyBox, parseRows, findCard },
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SampCerita = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
