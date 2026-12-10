// One-time copy of the JD Marksheets database from Aiven MySQL to TiDB Cloud
// (or any MySQL-compatible server). Read-only on the old database.
//
//   node migrate-db.js            -> asks for the details it needs
//   node migrate-db.js --force    -> replaces tables already copied to the new database
//
// Passwords are typed into this terminal (hidden) and are never saved.
const mysql = require("mysql2/promise");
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

  const common = { charset: "utf8mb4", dateStrings: true, supportBigNumbers: true, bigNumberStrings: false, connectTimeout: 20000 };
  const s = await mysql.createConnection({ ...common, ...src, ssl: NO_SSL ? undefined : { rejectUnauthorized: false } });
  console.log("Connected to old database.");
  const dstNoDb = { ...common, ...dst }; delete dstNoDb.database;
  const d0 = await mysql.createConnection({ ...dstNoDb, ssl: NO_SSL ? undefined : { minVersion: "TLSv1.2", rejectUnauthorized: true } });
  await d0.query("CREATE DATABASE IF NOT EXISTS `" + dst.database.replace(/`/g, "") + "` CHARACTER SET utf8mb4");
  await d0.end();
  const d = await mysql.createConnection({ ...common, ...dst, ssl: NO_SSL ? undefined : { minVersion: "TLSv1.2", rejectUnauthorized: true } });
  console.log("Connected to new database.\n");

  const [tables] = await s.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
  const names = tables.map(r => Object.values(r)[0]);
  const [existing] = await d.query("SHOW TABLES");
  const have = new Set(existing.map(r => Object.values(r)[0]));
  const clash = names.filter(n => have.has(n));
  if (clash.length && !FORCE) {
    let rows = 0;
    for (const n of clash) { const [[c]] = await d.query("SELECT COUNT(*) n FROM `" + n + "`"); rows += Number(c.n); }
    if (rows > 0) {
      console.log(`The new database already has data in ${clash.length} of these tables.`);
      console.log("Nothing was changed. To replace it with a fresh copy, run:  node migrate-db.js --force");
      process.exit(1);
    }
  }

  const report = [];
  for (const t of names) {
    const [[row]] = await s.query("SHOW CREATE TABLE `" + t + "`");
    let ddl = row["Create Table"].replace(/ AUTO_INCREMENT=\d+/, "");
    await d.query("DROP TABLE IF EXISTS `" + t + "`");
    try { await d.query(ddl); }
    catch (e) {
      // Older servers may not know MySQL 8's default collation; fall back to a common one.
      ddl = ddl.replace(/utf8mb4_0900_ai_ci/g, "utf8mb4_general_ci");
      await d.query(ddl);
    }
    const [rows] = await s.query("SELECT * FROM `" + t + "`");
    if (rows.length) {
      const cols = Object.keys(rows[0]);
      const colSql = cols.map(c => "`" + c + "`").join(",");
      for (let i = 0; i < rows.length; i += 300) {
        const chunk = rows.slice(i, i + 300).map(r => cols.map(c => r[c]));
        await d.query("INSERT INTO `" + t + "` (" + colSql + ") VALUES ?", [chunk]);
      }
      if (cols.includes("id")) {
        const [[m]] = await d.query("SELECT MAX(id) m FROM `" + t + "`");
        if (m.m) { try { await d.query("ALTER TABLE `" + t + "` AUTO_INCREMENT = " + (Number(m.m) + 1)); } catch {} }
      }
    }
    const [[c1]] = await s.query("SELECT COUNT(*) n FROM `" + t + "`");
    const [[c2]] = await d.query("SELECT COUNT(*) n FROM `" + t + "`");
    report.push([t, Number(c1.n), Number(c2.n)]);
    console.log(`  ${t.padEnd(22)} ${String(c1.n).padStart(6)} -> ${String(c2.n).padStart(6)}  ${Number(c1.n) === Number(c2.n) ? "ok" : "MISMATCH"}`);
  }
  await s.end(); await d.end();
  const bad = report.filter(r => r[1] !== r[2]);
  const total = report.reduce((a, r) => a + r[1], 0);
  console.log(bad.length
    ? `\nPROBLEM: ${bad.length} table(s) did not copy fully: ${bad.map(r => r[0]).join(", ")}`
    : `\nDONE: ${report.length} tables, ${total} rows copied and checked. Your old database was not changed.`);
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error("\nFAILED:", e.message); process.exit(1); });
