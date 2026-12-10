// One-time copy of the JD Marksheets database from Aiven MySQL to TiDB Cloud
// (or any MySQL-compatible server). Read-only on the old database.
//
//   node migrate-db.js            -> asks for the details it needs
//   node migrate-db.js --force    -> replaces tables already copied to the new database
//
// Passwords are typed into this terminal (hidden) and are never saved.
const { copyDatabase } = require("./db-copy");
const readline = require("readline");

const FORCE = process.argv.includes("--force");
const NO_SSL = process.argv.includes("--no-ssl"); // local testing only

function ask(q, def, hidden) {
  const envKey = { "Old DB password": "SRC_PASSWORD", "New DB password": "DST_PASSWORD" }[q];
  if (envKey && process.env[envKey]) return Promise.resolve(process.env[envKey]);
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const label = def ? `${q} [${def}]: ` : `${q}: `;
    if (hidden) {
      rl._writeToOutput = s => { if (s.includes(label)) rl.output.write(s); else rl.output.write("*"); };
    }
    rl.question(label, a => { rl.close(); if (hidden) process.stdout.write("\n"); resolve((a || "").trim() || def || ""); });
  });
}

(async () => {
  console.log("\n=== JD Marksheets: copy database (old -> new) ===\n");
  const src = {
    host: process.env.SRC_HOST || await ask("Old DB host", "mysql-3c17f625-sodarisalon26-e295.l.aivencloud.com"),
    port: Number(process.env.SRC_PORT || await ask("Old DB port", "14213")),
    user: process.env.SRC_USER || await ask("Old DB user", "avnadmin"),
    password: await ask("Old DB password", "", true),
    database: process.env.SRC_DB || await ask("Old DB name", "jdmarksheets"),
  };
  const dst = {
    host: process.env.DST_HOST || await ask("New DB host (TiDB 'Host')", ""),
    port: Number(process.env.DST_PORT || await ask("New DB port", "4000")),
    user: process.env.DST_USER || await ask("New DB user (TiDB 'Username', like xxxx.root)", ""),
    password: await ask("New DB password", "", true),
    database: process.env.DST_DB || await ask("New DB name", "jdmarksheets"),
  };
  if (!dst.host || !dst.user || !dst.password) { console.log("New database host, user and password are required."); process.exit(1); }

  const srcSsl = NO_SSL ? undefined : { rejectUnauthorized: false };
  const dstSsl = NO_SSL ? undefined : { minVersion: "TLSv1.2", rejectUnauthorized: true };
  console.log("\nCopying...\n");
  const r = await copyDatabase({ ...src, ssl: srcSsl }, { ...dst, ssl: dstSsl }, { force: FORCE });
  if (r.skipped) {
    console.log("The new database already has data (" + r.reason + ").");
    console.log("Nothing was changed. To replace it with a fresh copy, run:  node migrate-db.js --force");
    process.exit(1);
  }
  console.log(r.ok
    ? `\nDONE: ${r.report.length} tables, ${r.rows} rows copied and checked. Your old database was not changed.`
    : `\nPROBLEM: ${r.bad.length} table(s) did not copy fully: ${r.bad.map(x => x.table).join(", ")}`);
  process.exit(r.ok ? 0 : 1);
})().catch(e => { console.error("\nFAILED:", e.message); process.exit(1); });
