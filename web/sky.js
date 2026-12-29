/* ISSG Sky - satu-satunya kamus cuaca/langit server (UMD, bisa di-require Node). */
(function (root) {
  "use strict";

  const GRAD = {
    cerah: "linear-gradient(135deg, #38bdf8, #bae6fd)",
    berasap: "linear-gradient(135deg, #94a3b8, #d6d3a5)",
    mendung: "linear-gradient(135deg, #64748b, #cbd5e1)",
    badai: "linear-gradient(135deg, #1e3a8a, #6d28d9)",
    kabut: "linear-gradient(135deg, #f8fafc, #94a3b8)",
    panas: "linear-gradient(135deg, #fb923c, #fde047)",
    pasir: "linear-gradient(135deg, #92400e, #fb923c)",
    interior: "linear-gradient(135deg, #3b0764, #6b21a8)",
    luar: "linear-gradient(135deg, #0d9488, #7c3aed)",
    kiamat: "linear-gradient(135deg, #000000, #dc2626)"
  };

  // ID 0-22: tabel resmi GTA SA (verbatim brief).
  const BASE = {
    0: ["Terik Los Santos", "cerah", 0],
    1: ["Cerah Los Santos", "cerah", 0.25],
    2: ["Terik Berasap", "berasap", 0],
    3: ["Cerah Berasap", "berasap", 0.2],
    4: ["Berawan Los Santos", "mendung", 0.7],
    5: ["Cerah San Fierro", "cerah", 0.25],
    6: ["Terik San Fierro", "cerah", 0],
    7: ["Berawan San Fierro", "mendung", 0.7],
    8: ["Badai Petir San Fierro", "badai", 1.0],
    9: ["Kabut Tebal", "kabut", 0],
    10: ["Cerah Las Venturas", "cerah", 0.2],
    11: ["Terik Las Venturas", "panas", 0],
    12: ["Berawan Las Venturas", "mendung", 0.4],
    13: ["Terik Pedesaan", "cerah", 0],
    14: ["Cerah Pedesaan", "cerah", 0.3],
    15: ["Mendung Pedesaan", "mendung", 0.7],
    16: ["Badai Petir Pedesaan", "badai", 1.0],
    17: ["Gurun Menyengat", "panas", 0],
    18: ["Gurun Cerah", "panas", 0.3],
    19: ["Badai Pasir", "pasir", 1.5],
    20: ["Langit Bawah Air", "interior", 0],
    21: ["Warna Interior A", "interior", 0],
    22: ["Warna Interior B", "interior", 0]
  };

  // ID di atas 22 (pengamatan komunitas). [mulai, akhir, nama, kategori]
  const EXTRA = [
    [23, 26, "Jingga Pucat", "luar"],
    [27, 29, "Biru Dingin", "luar"],
    [30, 32, "Mendung Toska Gelap", "luar"],
    [33, 33, "Mendung Cokelat", "luar"],
    [34, 34, "Biru Ungu", "luar"],
    [35, 35, "Cokelat Kusam", "luar"],
    [36, 38, "Kabut Jingga", "luar"],
    [39, 39, "Malam Seterang Siang", "luar"],
    [40, 42, "Awan Ungu", "luar"],
    [43, 43, "Awan Beracun", "kiamat"],
    [44, 44, "Langit Hitam Putih", "kiamat"],
    [45, 60, "Glitch Senja", "luar"],
    [100, 100, "Benda Menghilang", "kiamat"],
    [118, 118, "Badai Merah Muda", "kiamat"],
    [126, 150, "Merah Glitch", "kiamat"],
    [151, 175, "Awan Neon", "luar"]
  ];

  const KATEGORI = ["cerah", "berasap", "mendung", "badai", "kabut", "panas", "pasir", "interior", "luar", "kiamat"];

  function parseId(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed) return null;
      if (!/^-?\d+$/.test(trimmed)) return NaN;
      return Number(trimmed);
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return NaN;
      return Math.trunc(value);
    }
    return NaN;
  }

  function info(value) {
    const id = parseId(value);
    if (id === null) return null;
    if (Number.isFinite(id) && id >= 0 && id <= 22) {
      const row = BASE[id];
      return {
        id,
        nama: row[0],
        kategori: row[1],
        angin: row[2],
        grad: GRAD[row[1]]
      };
    }
    if (Number.isFinite(id) && id > 22) {
      for (let i = 0; i < EXTRA.length; i += 1) {
        const row = EXTRA[i];
        if (id >= row[0] && id <= row[1]) {
          return {
            id,
            nama: row[2],
            kategori: row[3],
            angin: 0,
            grad: GRAD[row[3]]
          };
        }
      }
    }
    return {
      id: Number.isFinite(id) ? id : null,
      nama: "Langit Tak Dikenal",
      kategori: "luar",
      angin: 0,
      grad: GRAD.luar
    };
  }

  function name(value) {
    const item = info(value);
    return item ? item.nama : null;
  }

  function category(value) {
    const item = info(value);
    return item ? item.kategori : null;
  }

  function windLabel(angin) {
    const n = Number(angin);
    if (!Number.isFinite(n)) return "tidak diketahui";
    if (n <= 0) return "tenang";
    if (n <= 0.4) return "sepoi";
    if (n <= 0.7) return "kencang";
    if (n <= 1.0) return "sangat kencang";
    return "mengamuk";
  }

  function parseHour(worldtime) {
    if (worldtime === null || worldtime === undefined) return null;
    if (typeof worldtime === "number") {
      if (!Number.isFinite(worldtime)) return null;
      const h = Math.trunc(worldtime);
      if (h < 0 || h > 23) return null;
      return `${String(h).padStart(2, "0")}.00`;
    }
    const text = String(worldtime).trim();
    if (!text) return null;
    const match = text.match(/^(\d{1,2})(?:[:.](\d{1,2}))?$/);
    if (!match) return null;
    const h = Number(match[1]);
    const m = match[2] === undefined ? 0 : Number(match[2]);
    if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
    return `${String(h).padStart(2, "0")}.${String(m).padStart(2, "0")}`;
  }

  function slot(hour) {
    let h = hour;
    if (typeof hour === "string") {
      const parsed = parseHour(hour);
      if (parsed === null) return null;
      h = Number(parsed.slice(0, 2));
    }
    if (h === null || h === undefined || typeof h === "boolean") return null;
    const n = Number(h);
    if (!Number.isFinite(n)) return null;
    const hh = ((Math.trunc(n) % 24) + 24) % 24;
    if (Number.isInteger(n) && (n < 0 || n > 23)) return null;
    if (hh <= 4) return "dinihari";
    if (hh === 5) return "subuh";
    if (hh === 6) return "terbit";
    if (hh <= 10) return "pagi";
    if (hh <= 14) return "siang";
    if (hh <= 18) return "sore";
    if (hh === 19) return "senja";
    return "malam";
  }

  function ukuran(n) {
    const value = Number(n);
    if (!Number.isFinite(value) || value <= 0) return null;
    if (value <= 7) return "bisa dihitung jari";
    if (value <= 17) return "seisi angkot";
    if (value <= 39) return "satu kelas sekolah";
    if (value <= 74) return "satu bus penuh";
    if (value <= 149) return `${Math.round(value / 50)} bus penuh`;
    if (value <= 249) return "satu studio bioskop";
    if (value <= 299) return "lebih dari satu studio bioskop";
    return `${Math.round(value / 200)} studio bioskop`;
  }

  const api = {
    GRAD,
    KATEGORI,
    info,
    name,
    category,
    windLabel,
    parseHour,
    slot,
    ukuran
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SampSky = api;
  }
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
