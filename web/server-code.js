/* ISSG server code — aturan komunitas: roleplay berakhiran RP, freeroam FR, deathmatch DM. */
(function (root) {
  "use strict";

  // ===== MULAI server-code.js =====
  const CODE_OVERRIDES = [ // [pola nama, singkatan brand] - kebiasaan komunitas menang
    [/vendetta/i, "VT"], [/mandalika/i, "MD"], [/lunar ?pride/i, "LP"], [/secret weapon/i, "SW"], [/^search:?\s?rp/i, "S"]
  ];
  const MODE_PATTERNS = [
    ["RP", /role ?play|\brp\b|:rp\b|reality/i],
    ["FR", /free ?roam/i],
    ["DM", /death ?match|\bt?dm\b|\bffa\b|\barena\b|\bwar\b/i]
  ];
  function titleOf(host) {
    const clean = String(host || "").replace(/\[[^\]]*\]/g, " ")
      .replace(/\b(winter|summer|christmas|new year)( event)?!+/ig, " ");
    return (clean.split(/\s*(?:\|+|#| - )\s*/).find((s) => s.trim()) || "").trim();
  }
  function modeOf(s) {
    const find = (text) => (MODE_PATTERNS.find(([, re]) => re.test(text)) || [])[0];
    const gm = String(s.gamemode || "");
    return find(titleOf(s.hostname)) || find(String(s.tags || "")) || find(gm)
      || (/[A-Z]{2,4}RP\b/.test(gm) ? "RP" : "");
  }
  function brandWords(host) {
    return titleOf(host).replace(/([a-z])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/)
      .filter((w) => w && !/^(role|play|roleplay|rp|reality|project|free|roam|freeroam|death|match|deathmatch|dm|ffa|multiplayer|server|gta|samp|online|the)$/i.test(w));
  }
  function brandCode(s) {
    const override = CODE_OVERRIDES.find(([re]) => re.test(s.hostname));
    if (override) return override[1];
    const first = titleOf(s.hostname).split(/\s+/)[0] || "";
    if (/^[A-Z]{2,3}RP$/.test(first)) return first.slice(0, -2);      // "TARP - Tanah Air..."
    const words = brandWords(s.hostname);
    const lead = (words[0] || "?")[0].toUpperCase();
    const gm = String(s.gamemode || "").match(/^\s*([A-Za-z]{2,4}):?\s?RP\b/); // "JG:RP", "NHRP"
    if (gm && gm[1][0].toUpperCase() === lead) return gm[1].toUpperCase();
    if (words.length >= 2) return words.slice(0, 3).map((w) => w[0]).join("").toUpperCase();
    const w = (words[0] || "SRV").toUpperCase();                        // satu kata: JOGJAGAMERS -> JG
    const m = w.match(/^.[^AIUEO]*[AIUEO]+([^AIUEO])/);
    return w[0] + (m ? m[1] : w[1] || "X");
  }
  // servers diurutkan dari yang terbesar (record peak) supaya server utama dapat kode polos.
  function assignCodes(servers) {
    const used = new Set(), out = new Map();
    [...servers].sort((a, b) => (b.recordPeak || 0) - (a.recordPeak || 0)).forEach((s) => {
      const brand = brandCode(s), mode = modeOf(s);
      let code = brand + mode;
      const words = brandWords(s.hostname), extra = words.length > 1 ? words[words.length - 1] : "";
      if (used.has(code) && extra) code = brand + extra[0].toUpperCase() + mode;
      for (let n = 2; used.has(code); n += 1) code = brand + n + mode;  // akhiran RP/FR/DM tetap di belakang
      used.add(code); out.set(s.id, code);
    });
    return out;
  }
  // ===== AKHIR server-code.js =====

  function uniqueCodeFor(server, usedCodes) {
    const used = usedCodes instanceof Set ? usedCodes : new Set(usedCodes || []);
    const brand = brandCode(server || {});
    const mode = modeOf(server || {});
    let code = brand + mode;
    const words = brandWords(server && server.hostname);
    const extra = words.length > 1 ? words[words.length - 1] : "";
    if (used.has(code) && extra) code = brand + extra[0].toUpperCase() + mode;
    for (let n = 2; used.has(code); n += 1) code = brand + n + mode;
    used.add(code);
    return code;
  }

  const api = {
    CODE_OVERRIDES,
    MODE_PATTERNS,
    titleOf,
    modeOf,
    brandWords,
    brandCode,
    assignCodes,
    uniqueCodeFor,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SampServerCode = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
