/* Part 8: Panel "KABAR SA-MP INDONESIA" — arsip harian dari /api/history. */
(function () {
  "use strict";

  const HISTORY_LIMIT_DAYS = 90;
  const historyState = {
    data: null,
    error: false,
    loading: false,
    serverDetail: null,
    serverQuery: "",
    serverError: "",
    serverLoading: false,
    chart: null,
    lastFetchAt: 0,
    bound: false,
  };

  function byId(id) {
    return typeof document !== "undefined" ? document.getElementById(id) : null;
  }

  function formatDateLabel(dateKey) {
    if (!dateKey || typeof dateKey !== "string") {
      return "—";
    }
    const parts = dateKey.split("-");
    if (parts.length !== 3) {
      return dateKey;
    }
    return `${parts[2]}/${parts[1]}`;
  }

  function formatSeenTimestamp(unixSeconds) {
    const ts = Number(unixSeconds);
    if (!Number.isFinite(ts) || ts <= 0) {
      return "—";
    }
    try {
      if (typeof formatSnapshotTimestamp === "function") {
        return formatSnapshotTimestamp(ts);
      }
    } catch (error) {
      // abaikan
    }
    return new Date(ts * 1000).toISOString();
  }

  function windowAverage(entries, valueKey) {
    let sum = 0;
    let samples = 0;
    let plain = 0;
    let count = 0;
    (entries || []).forEach((entry) => {
      const value = Number(entry && entry[valueKey]);
      if (!Number.isFinite(value)) {
        return;
      }
      const weight = Math.max(0, Number(entry.samples) || 0);
      plain += value;
      count += 1;
      if (weight > 0) {
        sum += value * weight;
        samples += weight;
      }
    });
    if (samples > 0) {
      return sum / samples;
    }
    return count > 0 ? plain / count : null;
  }

  function computeWeekCompare(total) {
    const list = (Array.isArray(total) ? total : []).filter((item) => item && item.date);
    const current = list.slice(-7);
    const previous = list.slice(-14, -7);
    const nowAvg = windowAverage(current, "avg");
    const prevAvg = windowAverage(previous, "avg");
    const nowPeak = current.reduce((max, item) => Math.max(max, Number(item.peak) || 0), 0);
    const prevPeak = previous.reduce((max, item) => Math.max(max, Number(item.peak) || 0), 0);
    let deltaPct = null;
    let deltaAbs = null;
    if (nowAvg !== null && prevAvg !== null && prevAvg > 0) {
      deltaAbs = nowAvg - prevAvg;
      deltaPct = (deltaAbs / prevAvg) * 100;
    }
    return {
      current,
      previous,
      nowAvg,
      prevAvg,
      nowPeak,
      prevPeak,
      deltaPct,
      deltaAbs,
    };
  }

  function renderWeek() {
    const data = historyState.data;
    const compare = computeWeekCompare(data ? data.total : []);
    const nowEl = byId("historyAvgNow");
    const nowSub = byId("historyAvgNowSub");
    const prevEl = byId("historyAvgPrev");
    const prevSub = byId("historyAvgPrevSub");
    const deltaEl = byId("historyDelta");
    const deltaSub = byId("historyDeltaSub");
    if (nowEl) {
      nowEl.textContent = compare.nowAvg === null ? "—" : fmtInt(Math.round(compare.nowAvg));
      nowEl.className = `history-big${compare.nowAvg === null ? "" : " neutral"}`;
    }
    if (nowSub) {
      nowSub.textContent =
        compare.nowAvg === null
          ? "Belum ada data harian"
          : `${compare.current.length} hari data · peak ${fmtInt(Math.round(compare.nowPeak))}`;
    }
    if (prevEl) {
      prevEl.textContent = compare.prevAvg === null ? "—" : fmtInt(Math.round(compare.prevAvg));
      prevEl.className = `history-big${compare.prevAvg === null ? "" : " neutral"}`;
    }
    if (prevSub) {
      prevSub.textContent =
        compare.prevAvg === null
          ? "Belum ada 7 hari sebelumnya"
          : `${compare.previous.length} hari data · peak ${fmtInt(Math.round(compare.prevPeak))}`;
    }
    if (deltaEl) {
      if (compare.deltaPct === null || compare.deltaAbs === null) {
        deltaEl.textContent = "belum ada pembanding";
        deltaEl.className = "history-big neutral history-delta-text";
      } else {
        const arrow = compare.deltaPct > 0 ? "▲" : compare.deltaPct < 0 ? "▼" : "▲▼";
        deltaEl.textContent = `${arrow} ${fmtSignedPct(compare.deltaPct)}`;
        deltaEl.className = `history-big ${compare.deltaPct > 0 ? "up" : compare.deltaPct < 0 ? "down" : "neutral"}`;
      }
    }
    if (deltaSub) {
      if (compare.deltaAbs === null) {
        deltaSub.textContent = "Butuh 2 minggu arsip untuk membandingkan";
      } else {
        deltaSub.textContent = `${fmtSignedInt(Math.round(compare.deltaAbs))} pemain rata-rata`;
      }
    }
  }

  function renderTrendList(elementId, items, emptyText, direction) {
    const el = byId(elementId);
    if (!el) {
      return;
    }
    if (!Array.isArray(items) || !items.length) {
      el.innerHTML = `<li class="history-empty">${escapeHtml(emptyText)}</li>`;
      return;
    }
    el.innerHTML = items
      .map((item) => {
        const tone = direction === "up" ? "up" : "down";
        const arrow = direction === "up" ? "▲" : "▼";
        const pctText = `${arrow} ${item.deltaPct > 0 ? "+" : ""}${fmtDec1(item.deltaPct)}%`;
        const code =
          typeof getServerCodeById === "function" && item.id
            ? getServerCodeById(item.id)
            : "";
        return `<li class="history-trend-item">
          <span class="history-trend-name" title="${escapeHtml(item.hostname)}">${
            code ? `<span class="server-code">${escapeHtml(code)}</span> ` : ""
          }${escapeHtml(item.hostname)}</span>
          <span class="history-trend-val ${tone}">${escapeHtml(pctText)}</span>
          <span class="history-trend-sub">avg ${fmtInt(Math.round(item.curAvg))} dari ${fmtInt(Math.round(item.prevAvg))} · ${fmtInt(item.curDays)} hari</span>
        </li>`;
      })
      .join("");
  }

  function renderServerDatalist() {
    const list = byId("historyServerList");
    if (!list) {
      return;
    }
    const servers = historyState.data && Array.isArray(historyState.data.servers) ? historyState.data.servers : [];
    list.innerHTML = servers
      .slice(0, 120)
      .map((server) => {
        const label = `${server.hostname || server.key} · ${server.gamemode || "—"}`;
        return `<option value="${escapeHtml(server.hostname || server.key)}" label="${escapeHtml(label)}"></option>`;
      })
      .join("");
  }

  function destroyServerChart() {
    if (historyState.chart) {
      historyState.chart.destroy();
      historyState.chart = null;
    }
  }

  function renderServerChart() {
    const canvas = byId("historyServerChart");
    if (!canvas) {
      return;
    }
    destroyServerChart();
    const detail = historyState.serverDetail;
    const daily = detail && Array.isArray(detail.daily) ? detail.daily : [];
    if (!daily.length || !window.Chart) {
      return;
    }
    const labels = daily.map((item) => formatDateLabel(item.date));
    historyState.chart = new Chart(canvas, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "Rata-rata pemain",
            data: daily.map((item) => Math.max(0, Number(item.avg) || 0)),
            borderColor: "#f59e0b",
            backgroundColor: "rgba(245, 158, 11, 0.14)",
            borderWidth: 2,
            fill: true,
            tension: 0.25,
            pointRadius: daily.length > 30 ? 0 : 2,
          },
          {
            label: "Peak harian",
            data: daily.map((item) => Math.max(0, Number(item.peak) || 0)),
            borderColor: "#38bdf8",
            backgroundColor: "rgba(56, 189, 248, 0.08)",
            borderWidth: 1.5,
            borderDash: [4, 3],
            fill: false,
            tension: 0.25,
            pointRadius: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            labels: { color: "#cbd5e1", usePointStyle: true, boxWidth: 10 },
          },
          tooltip: {
            callbacks: {
              label(item) {
                return `${item.dataset.label}: ${fmtInt(item.parsed.y)} pemain`;
              },
            },
          },
        },
        scales: {
          x: {
            ticks: { color: "#94a3b8", maxTicksLimit: 10 },
            grid: { color: "rgba(148, 163, 184, 0.08)" },
          },
          y: {
            beginAtZero: true,
            ticks: { color: "#94a3b8", precision: 0 },
            grid: { color: "rgba(148, 163, 184, 0.08)" },
          },
        },
      },
    });
  }

  function renderServerResult() {
    const resultEl = byId("historyServerResult");
    const box = document.querySelector(".history-chart-box");
    if (!resultEl) {
      return;
    }
    if (historyState.serverLoading) {
      resultEl.textContent = "Mencari server di arsip…";
      if (box) {
        box.classList.add("is-empty");
      }
      return;
    }
    if (historyState.serverError) {
      resultEl.textContent = historyState.serverError;
      if (box) {
        box.classList.add("is-empty");
      }
      return;
    }
    const detail = historyState.serverDetail;
    if (!detail) {
      resultEl.textContent = "Belum ada server dipilih. Ketik nama server lalu tekan Lihat.";
      if (box) {
        box.classList.add("is-empty");
      }
      destroyServerChart();
      return;
    }
    const daily = Array.isArray(detail.daily) ? detail.daily : [];
    const parts = [];
    parts.push(`<strong>${escapeHtml(detail.hostname || detail.key)}</strong>`);
    if (detail.gamemode) {
      parts.push(escapeHtml(detail.gamemode));
    }
    if (detail.firstSeenTs) {
      parts.push(`terlihat sejak ${escapeHtml(formatSeenTimestamp(detail.firstSeenTs))}`);
    }
    if (detail.lastSeenTs) {
      parts.push(`terakhir terlihat ${escapeHtml(formatSeenTimestamp(detail.lastSeenTs))}`);
    }
    if (detail.lastActiveTs) {
      parts.push(`terakhir ada pemain ≥2: ${escapeHtml(formatSeenTimestamp(detail.lastActiveTs))}`);
    }
    if (detail.recordPeak > 0) {
      parts.push(
        `record ${fmtInt(detail.recordPeak)} pemain${detail.recordTs ? ` (${escapeHtml(formatSeenTimestamp(detail.recordTs))})` : ""}`
      );
    }
    if (Array.isArray(detail.names) && detail.names.length > 1) {
      const trail = detail.names
        .map((item) => `${escapeHtml(item.name)}${item.ts ? ` <span class="history-sub">(${escapeHtml(formatSeenTimestamp(item.ts))})</span>` : ""}`)
        .join(" → ");
      parts.push(`riwayat nama: ${trail}`);
    }
    parts.push(
      daily.length
        ? `${fmtInt(daily.length)} hari data harian tersimpan`
        : "belum ada data harian untuk server ini"
    );
    resultEl.innerHTML = parts.join(" · ");
    if (box) {
      box.classList.toggle("is-empty", !daily.length);
    }
    renderServerChart();
  }

  function render() {
    const disclaimer = byId("historyDisclaimer");
    const context = byId("historyContext");
    const data = historyState.data;
    if (disclaimer) {
      if (historyState.error) {
        disclaimer.textContent = "Arsip harian belum bisa dimuat dari server. Coba refresh beberapa saat lagi.";
      } else if (!data) {
        disclaimer.textContent = "Memuat arsip harian…";
      } else {
        const days = Number(data.archive && data.archive.days) || 0;
        if (days < 14) {
          disclaimer.textContent = `Arsip baru ${days} hari, tren jangka panjang belum bisa disimpulkan.`;
        } else {
          disclaimer.textContent = `Arsip ${days} hari (${data.archive.firstDate} – ${data.archive.lastDate}) siap untuk tren jangka panjang.`;
        }
      }
    }
    if (context) {
      const days = Number(data && data.archive && data.archive.days) || 0;
      const first = data && data.archive && data.archive.firstDate;
      context.textContent =
        days > 0
          ? `Arsip harian ISSG sejak ${first} · ${days} hari tersimpan · perbandingan 7 hari ini vs 7 hari sebelumnya.`
          : "Rekaman harian ISSG: rata-rata 7 hari ini vs 7 hari sebelumnya.";
    }
    renderWeek();
    const trends = data && data.trends ? data.trends : null;
    const notReadyText = "Butuh minimal 2 minggu arsip untuk membandingkan.";
    renderTrendList(
      "historyRising",
      trends && trends.ready ? trends.rising : [],
      trends && !trends.ready ? notReadyText : "Belum ada server yang naik ≥10% dibanding minggu sebelumnya.",
      "up"
    );
    renderTrendList(
      "historyShrinking",
      trends && trends.ready ? trends.shrinking : [],
      trends && !trends.ready ? notReadyText : "Belum ada server yang menyusut ≥10% dibanding minggu sebelumnya.",
      "down"
    );
    renderServerDatalist();
    renderServerResult();
  }

  async function loadServerDetail(query) {
    const q = String(query || "").trim();
    historyState.serverQuery = q;
    if (!q) {
      historyState.serverDetail = null;
      historyState.serverError = "Ketik nama server dulu.";
      historyState.serverLoading = false;
      renderServerResult();
      return;
    }
    historyState.serverLoading = true;
    historyState.serverError = "";
    historyState.serverDetail = null;
    renderServerResult();
    try {
      const response = await fetch(
        `/api/history?server=${encodeURIComponent(q)}&days=${HISTORY_LIMIT_DAYS}`,
        { headers: { Accept: "application/json" }, cache: "no-store" }
      );
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const payload = await response.json();
      if (!payload || !payload.server) {
        historyState.serverDetail = null;
        historyState.serverError = `Server "${q}" tidak ditemukan di arsip.`;
      } else {
        historyState.serverDetail = payload.server;
        historyState.serverError = "";
      }
    } catch (error) {
      historyState.serverDetail = null;
      historyState.serverError = "Gagal memuat arsip server. Coba lagi sebentar.";
    } finally {
      historyState.serverLoading = false;
      renderServerResult();
    }
  }

  async function fetchHistory(force) {
    if (historyState.loading) {
      return;
    }
    const now = Date.now();
    if (!force && historyState.data && now - historyState.lastFetchAt < 30_000) {
      render();
      return;
    }
    historyState.loading = true;
    try {
      const response = await fetch("/api/history", {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const payload = await response.json();
      if (!payload || payload.success !== true) {
        throw new Error("invalid payload");
      }
      historyState.data = payload;
      historyState.error = false;
      historyState.lastFetchAt = Date.now();
    } catch (error) {
      historyState.error = true;
    } finally {
      historyState.loading = false;
      render();
    }
  }

  function bindEvents() {
    if (historyState.bound || typeof document === "undefined") {
      return;
    }
    historyState.bound = true;
    const input = byId("historyServerSearch");
    const button = byId("historyServerGo");
    if (input) {
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          loadServerDetail(input.value);
        }
      });
    }
    if (button) {
      button.addEventListener("click", () => {
        loadServerDetail(input ? input.value : "");
      });
    }
    const refreshButton = byId("refreshButton");
    if (refreshButton) {
      refreshButton.addEventListener("click", () => {
        window.setTimeout(() => fetchHistory(true), 400);
      });
    }
  }

  function init() {
    bindEvents();
    render();
    fetchHistory(true);
  }

  window.SampHistory = {
    refresh: () => fetchHistory(true),
    render,
    _internals: { computeWeekCompare, windowAverage, formatDateLabel },
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }
})();
