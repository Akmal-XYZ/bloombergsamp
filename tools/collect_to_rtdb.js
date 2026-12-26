const admin = require("firebase-admin");
const { getDatabase } = require("../api/_firebase");
const { collectOnce } = require("../api/_collector");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseIterations(argv) {
  const inline = argv.find((arg) => arg.startsWith("--iterations="));
  if (inline) {
    const value = Number(inline.split("=")[1]);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 1;
  }
  const index = argv.indexOf("--iterations");
  if (index >= 0 && argv[index + 1]) {
    const value = Number(argv[index + 1]);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 1;
  }
  return 1;
}

async function main() {
  const iterations = parseIterations(process.argv.slice(2));
  const db = getDatabase();
  const state = { catalog: null };
  const startedAt = Date.now();
  let okCount = 0;
  let skipCount = 0;
  let failCount = 0;

  for (let i = 0; i < iterations; i += 1) {
    // Grid tetap 60 detik dari collect pertama supaya tidak drift dan tidak
    // melewatkan menit saat proses sebelumnya melewati batas menit.
    if (i > 0) {
      const target = startedAt + i * 60_000;
      const waitMs = target - Date.now();
      if (waitMs > 0) await sleep(waitMs);
    }

    try {
      const result = await collectOnce(db, { state });
      if (result && result.skipped) {
        skipCount += 1;
      } else {
        okCount += 1;
      }
      console.log(JSON.stringify(result));
    } catch (error) {
      failCount += 1;
      console.error(
        JSON.stringify({
          ok: false,
          attempt: i + 1,
          iterations,
          message: error && error.message ? error.message : String(error),
        })
      );
      if (iterations === 1) throw error;
    }
  }

  if (iterations > 1 && okCount === 0 && skipCount === 0) {
    throw new Error("All collection attempts failed");
  }
  console.log(JSON.stringify({ ok: true, iterations, okCount, skipCount, failCount }));
}

main()
  .catch((error) => {
    console.error("Collect job failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      if (admin.apps.length) await admin.app().delete();
    } catch {
      // best-effort cleanup
    }
  });
