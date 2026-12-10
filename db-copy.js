// Copies every table (structure, indexes, rows) from one MySQL-compatible
// database to another, then checks row counts. Read-only on the source.
// Used by migrate-db.js (manual) and by server.js (MIGRATE_FROM_* env vars).
const mysql = require("mysql2/promise");

async function copyDatabase(srcCfg, dstCfg, { force = false, log = console.log } = {}) {
  const common = { charset: "utf8mb4", dateStrings: true, supportBigNumbers: true, connectTimeout: 20000 };
  const s = await mysql.createConnection({ ...common, ...srcCfg });
  // Some hosts (e.g. Aiven) default to ANSI mode, which makes SHOW CREATE TABLE
  // quote names with "double quotes". Use standard MySQL quoting for the copy.
  await s.query("SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'");
  const dstNoDb = { ...common, ...dstCfg }; delete dstNoDb.database;
  const d0 = await mysql.createConnection(dstNoDb);
  await d0.query("CREATE DATABASE IF NOT EXISTS `" + String(dstCfg.database).replace(/`/g, "") + "` CHARACTER SET utf8mb4");
  await d0.end();
  const d = await mysql.createConnection({ ...common, ...dstCfg });
  await d.query("SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'").catch(() => {});
  try {
    const [tables] = await s.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
    const names = tables.map(r => Object.values(r)[0]);
    const [existing] = await d.query("SHOW TABLES");
    const have = new Set(existing.map(r => Object.values(r)[0]));
    if (!force) {
      for (const n of names.filter(n => have.has(n))) {
        const [[c]] = await d.query("SELECT COUNT(*) n FROM `" + n + "`");
        if (Number(c.n) > 0) return { skipped: true, reason: "target already has data in " + n };
      }
    }
    const report = [];
    for (const t of names) {
      const [[row]] = await s.query("SHOW CREATE TABLE `" + t + "`");
      let ddl = row["Create Table"].replace(/ AUTO_INCREMENT=\d+/, "");
      await d.query("DROP TABLE IF EXISTS `" + t + "`");
      try { await d.query(ddl); }
      catch (e) { ddl = ddl.replace(/utf8mb4_0900_ai_ci/g, "utf8mb4_general_ci"); await d.query(ddl); }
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
      report.push({ table: t, source: Number(c1.n), copied: Number(c2.n) });
      log(`  ${t.padEnd(22)} ${String(c1.n).padStart(6)} -> ${String(c2.n).padStart(6)}  ${Number(c1.n) === Number(c2.n) ? "ok" : "MISMATCH"}`);
    }
    const bad = report.filter(r => r.source !== r.copied);
    return { skipped: false, report, ok: bad.length === 0, rows: report.reduce((a, r) => a + r.source, 0), bad };
  } finally {
    await s.end().catch(() => {}); await d.end().catch(() => {});
  }
}

module.exports = { copyDatabase };
