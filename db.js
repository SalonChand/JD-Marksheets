// MySQL data layer for JD Marksheets (Aiven-compatible).
// Exposes get/all/run/exec that mirror the previous node:sqlite usage,
// so route handlers just become async + await.
const mysql = require("mysql2/promise");

const cfg = {
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "jd",
  password: process.env.DB_PASSWORD || "jdpass",
  database: process.env.DB_NAME || "jdmarks",
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_POOL || 8),
  charset: "utf8mb4",
  namedPlaceholders: false,
  // Keep pooled TLS connections warm so requests don't pay a fresh
  // connect + TLS handshake to the cloud database.
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  maxIdle: Number(process.env.DB_POOL || 8),
  idleTimeout: 240000,
};
// Aiven requires TLS. With a CA cert (DB_CA) we verify strictly; without one
// we still use TLS but don't reject Aiven's self-signed chain.
// DB_SSL=verify (TiDB Cloud etc.): TLS verified against the system CAs.
if (process.env.DB_SSL === "verify") {
  cfg.ssl = { minVersion: "TLSv1.2", rejectUnauthorized: true };
} else if (process.env.DB_SSL === "1" || process.env.DB_CA) {
  cfg.ssl = process.env.DB_CA
    ? { ca: process.env.DB_CA, rejectUnauthorized: true }
    : { rejectUnauthorized: false };
}

let pool = mysql.createPool(cfg);

async function run(sql, params = []) {
  const [res] = await pool.execute(sql, params);
  return { lastInsertRowid: res.insertId, changes: res.affectedRows };
}
async function get(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows[0] || undefined;
}
async function all(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}
// exec runs one or many statements with no params (used for schema).
async function exec(sqlText) {
  const conn = await mysql.createConnection({ ...cfg, multipleStatements: true });
  try { await conn.query(sqlText); }
  finally { await conn.end(); }
}
async function close() { await pool.end(); }

module.exports = { run, get, all, exec, close, pool: () => pool };
