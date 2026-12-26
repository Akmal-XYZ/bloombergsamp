const admin = require("firebase-admin");
const { getDatabase } = require("../api/_firebase");

async function main() {
  const args = new Set(process.argv.slice(2));
  if (!args.has("--yes")) {
    console.error('Refusing to reset without "--yes".');
    process.exit(2);
  }

  const db = getDatabase();
  await db.ref().remove();

  console.log(JSON.stringify({ ok: true, reset: true, clearedRoot: true }));
}

main()
  .catch((error) => {
    console.error("Reset failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      if (admin.apps.length) await admin.app().delete();
    } catch {
      // ignore
    }
  });
