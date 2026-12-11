const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const db = require("./db");
const fsp = fs.promises;
const { buildCurriculum, GRADE_SCALE, ACHIEVEMENT_LEVELS } = require("./curriculum");
const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
// "Today" in the school's time zone (Nepal), not the server's (Render runs UTC).
const SCHOOL_TZ = process.env.SCHOOL_TZ || "Asia/Kathmandu";
function schoolDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: SCHOOL_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
function weekdayOf(isoDate) { return new Date(isoDate + "T00:00:00Z").getUTCDay(); } // 0=Sun..6=Sat
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
function validDay(s) { return typeof s === "string" && ISO_DAY.test(s) && !isNaN(new Date(s + "T00:00:00Z")); }

const PORT = process.env.PORT || 4100;


function hash(pw, salt) {
  return crypto.scryptSync(pw, salt, 32).toString("hex");
}
function makePassword(pw) {
  const salt = crypto.randomBytes(8).toString("hex");
  return salt + ":" + hash(pw, salt);
}
function checkPassword(pw, stored) {
  const [salt, h] = stored.split(":");
  try {
    return crypto.timingSafeEqual(Buffer.from(hash(pw, salt)), Buffer.from(h));
  } catch {
    return false;
  }
}
async function setSetting(key, value) {
  await db.run("INSERT INTO settings(`key`,value) VALUES(?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)", [key, String(value)]);
  MEMO.clear();
}

let SECRET = null;

async function init() {
  await db.exec(require("fs").readFileSync(require("path").join(__dirname, "schema.sql"), "utf8"));
  SECRET = await getSetting("secret");
  if (!SECRET) {
    SECRET = crypto.randomBytes(32).toString("hex");
    await setSetting("secret", SECRET);
  }
  if (!(await getSetting("seeded"))) {
    await db.run("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)", ["Administrator", "johndewey06@gmail.com", makePassword("johndewey2026@"), "admin"]);
    const cur = buildCurriculum();
    for (const g of Object.keys(cur)) await db.run("INSERT INTO curriculum(grade,data) VALUES(?,?)", [Number(g), JSON.stringify(cur[g])]);
    await setSetting("school_name", "John Dewey H.S. School");
    await setSetting("school_address", "Kapan Marg, Peepalbot, Maharajgunj, Nepal");
    await setSetting("school_phone", "01 5911792/93/94/95");
    await setSetting("school_pobox", "13236");
    await setSetting("school_email", "johndewey06@gmail.com");
    await setSetting("school_web", "http://www.johndewey.edu.np");
    await setSetting("principal", "Urbashi Subba");
    await setSetting("current_term", "First Term");
    await setSetting("seeded", "1");
  }
  const CURRICULUM_VERSION = "3";
  if ((await getSetting("curriculum_version")) !== CURRICULUM_VERSION) {
    const cur = buildCurriculum();
    for (const g of Object.keys(cur)) await db.run("INSERT INTO curriculum(grade,data) VALUES(?,?) ON DUPLICATE KEY UPDATE data=VALUES(data)", [Number(g), JSON.stringify(cur[g])]);
    await setSetting("curriculum_version", CURRICULUM_VERSION);
  }
  await ensureColumns();
  await ensureIndexes();
  await upgradeJuniorMarksheets();
}

// --- Grades 1–3: switch to the school's Dec 2026 sample marksheets ---------
// Replaces only the Grade 1–3 curriculum (Grades 4–10 and any admin edits to
// them are untouched) and moves grades already entered onto the new outcome
// order by matching outcome text, so nothing lands next to the wrong outcome.
const JUNIOR_VERSION = "jr-2026-12";
const SUBJECT_RENAMES = { "SPANISH/CHINESE": "THIRD LANGUAGE", "ICT SKILLS/ COMPUTER": "ICT SKILLS/COMPUTER" };
function normOutcome(t) {
  return String(t || "").toLowerCase().replace(/\s+-\s+i+$/, "").replace(/&/g, " and ")
    .replace(/[’'‘`]/g, "").replace(/[^a-z0-9\u0900-\u097f]+/g, " ").trim()
    .replace(/\b(a|an|the|of)\b/g, "").replace(/\s+/g, " ").trim();
}
function outcomeSimilarity(a, b) {
  const A = new Set(normOutcome(a).split(" ").filter(Boolean)), B = new Set(normOutcome(b).split(" ").filter(Boolean));
  if (!A.size || !B.size) return 0;
  let common = 0; for (const w of A) if (B.has(w)) common++;
  return (2 * common) / (A.size + B.size);
}
function remapJuniorMarks(marks, oldCur, newCur) {
  const out = {};
  for (const ns of newCur.subjects) {
    const oldName = Object.keys(SUBJECT_RENAMES).find(k => SUBJECT_RENAMES[k] === ns.name && marks[k]) || ns.name;
    const os = (oldCur.subjects || []).find(x => x.name === oldName);
    const oldGrades = ((marks[oldName] || {}).outcomes) || [];
    const used = new Set();
    out[ns.name] = { outcomes: ns.outcomes.map(text => {
      if (!os) return "";
      let best = -1, score = 0;
      os.outcomes.forEach((ot, i) => {
        if (used.has(i) || !oldGrades[i]) return;
        const sc = normOutcome(ot) === normOutcome(text) ? 1 : outcomeSimilarity(ot, text);
        if (sc > score) { score = sc; best = i; }
      });
      if (best >= 0 && score >= 0.75) { used.add(best); return oldGrades[best]; }
      return "";
    }) };
  }
  // keep anything that no longer has a place on the sheet, so it isn't lost
  for (const k of Object.keys(marks)) if (!out[k] && !SUBJECT_RENAMES[k]) out[k] = marks[k];
  return out;
}
async function upgradeJuniorMarksheets() {
  if ((await getSetting("junior_marksheet_version")) === JUNIOR_VERSION) return;
  const fresh = buildCurriculum();
  let moved = 0;
  for (const g of [1, 2, 3]) {
    const row = await db.get("SELECT data FROM curriculum WHERE grade=?", [g]);
    const oldCur = row ? JSON.parse(row.data) : null;
    if (oldCur && oldCur.subjects) {
      const reps = await db.all("SELECT r.id, r.data FROM reports r JOIN students s ON s.id=r.student_id WHERE s.grade=?", [g]);
      for (const r of reps) {
        let d; try { d = JSON.parse(r.data); } catch { continue; }
        if (!d || !d.marks) continue;
        d.marks = remapJuniorMarks(d.marks, oldCur, fresh[g]);
        await db.run("UPDATE reports SET data=? WHERE id=?", [JSON.stringify(d), r.id]); moved++;
      }
    }
    await db.run("INSERT INTO curriculum(grade,data) VALUES(?,?) ON DUPLICATE KEY UPDATE data=VALUES(data)", [g, JSON.stringify(fresh[g])]);
    for (const [from, to] of Object.entries(SUBJECT_RENAMES)) {
      await db.run("UPDATE teacher_subjects SET subject=? WHERE grade=? AND subject=?", [to, g, from]).catch(() => {});
      await db.run("UPDATE timetable SET subject=? WHERE grade=? AND subject=?", [to, g, from]).catch(() => {});
    }
  }
  await setSetting("junior_marksheet_version", JUNIOR_VERSION);
  console.log(`[curriculum] Grades 1–3 updated to the ${JUNIOR_VERSION} marksheets (${moved} existing reports carried over)`);
}

async function ensureColumns() {
  const cols = [["notices", "section", "VARCHAR(10) DEFAULT NULL"]];
  for (const [table, col, def] of cols) {
    try {
      const row = await db.get("SELECT 1 AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ? LIMIT 1", [table, col]);
      if (!row) await db.run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    } catch (e) { console.error("ensureColumns:", e.message); }
  }
}
async function ensureIndexes() {
  // Idempotent: create each index only if missing (MySQL 8 has no IF NOT EXISTS for indexes).
  const idx = [
    ["students", "idx_students_grade_sec", "grade, section"],
    ["students", "idx_students_active", "active"],
    ["users", "idx_users_student", "student_id"],
    ["users", "idx_users_role", "role"],
    ["guardian_students", "idx_gs_student", "student_id"],
    ["teacher_subjects", "idx_ts_user", "user_id"],
    ["timetable", "idx_tt_teacher", "teacher"],
    ["homework", "idx_hw_grade_sec", "grade, section"],
    ["notices", "idx_notices_grade", "grade"],
    ["classes", "idx_classes_gt", "grade_teacher_id"],
    ["eca_enrollment", "idx_eca_enr_student", "student_id"],
    ["eca_instructors", "idx_eca_inst_user", "user_id"],
  ];
  for (const [table, name, cols] of idx) {
    try {
      const row = await db.get(
        "SELECT 1 AS n FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? LIMIT 1",
        [table, name]);
      if (!row) await db.run(`CREATE INDEX ${name} ON ${table} (${cols})`);
    } catch (e) { /* non-fatal: a missing index only costs speed */ }
  }
}

function signToken(userId) {
  const payload = Buffer.from(JSON.stringify({ u: userId, e: Date.now() + 12 * 3600 * 1000 })).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  return payload + "." + sig;
}
// Short-lived in-memory cache (single server instance). Any non-GET request
// clears it, so edits are seen immediately.
const MEMO = new Map();
async function memo(key, ttlMs, fn) {
  const hit = MEMO.get(key);
  if (hit && Date.now() - hit.t < ttlMs) return hit.p;
  const p = Promise.resolve().then(fn);
  MEMO.set(key, { t: Date.now(), p });
  p.catch(() => MEMO.delete(key));
  return p;
}

async function verifyToken(token) {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expect = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  if (sig !== expect) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (data.e < Date.now()) return null;
    const u = await memo("user:" + data.u, 60000, () => db.get("SELECT id,name,email,role,student_id FROM users WHERE id=?", [data.u]));
    return u ? { ...u } : null;
  } catch {
    return null;
  }
}

async function classesForTeacher(userId) {
  return await db.all("SELECT id,grade,section FROM classes WHERE grade_teacher_id=? ORDER BY grade,section", [userId]);
}
async function subjectsForTeacher(userId) {
  return await db.all("SELECT grade,section,subject FROM teacher_subjects WHERE user_id=? ORDER BY grade,section,subject", [userId]);
}
async function teacherContext(user) {
  if (user.role === "admin") return { role: "admin" };
  if (user.role === "grade_teacher") return { role: "grade_teacher", classes: await classesForTeacher(user.id) };
  if (user.role === "eca_incharge") return { role: "eca_incharge" };
  if (user.role === "eca_instructor") return { role: "eca_instructor", activities: await activitiesForInstructor(user.id) };
  if (user.role === "student") {
    const s = user.student_id ? await db.get("SELECT id,name,grade,section FROM students WHERE id=?", [user.student_id]) : null;
    return { role: "student", student: s };
  }
  return { role: "subject_teacher", subjects: await subjectsForTeacher(user.id) };
}
// Who may see a class / a student: admin; the class's grade teacher; a
// subject teacher assigned to that class. Everyone else (ECA staff etc.) no.
async function canSeeClass(user, grade, section) {
  if (user.role === "admin") return true;
  section = String(section || "").toUpperCase();
  if (user.role === "grade_teacher") return await isGradeTeacherOf(user.id, Number(grade), section);
  if (user.role === "subject_teacher") return (await subjectsForTeacher(user.id)).some(x => x.grade === Number(grade) && (x.section || "") === section);
  return false;
}
async function canSeeStudent(user, st) {
  return !!st && await canSeeClass(user, st.grade, st.section || "");
}
const STAFF_MARK_ROLES = ["admin", "grade_teacher", "subject_teacher"];

async function activitiesForInstructor(userId) {
  return await db.all(`SELECT a.id,a.name FROM eca_activities a
    JOIN eca_instructors i ON i.activity_id=a.id WHERE i.user_id=? ORDER BY a.name`, [userId]);
}
async function isInstructorOf(userId, activityId) {
  return !!(await db.get("SELECT id FROM eca_instructors WHERE user_id=? AND activity_id=?", [userId, Number(activityId)]));
}
function canManageEca(user) {
  return user.role === "admin" || user.role === "eca_incharge";
}
async function canAccessActivity(user, activityId) {
  return canManageEca(user) || (user.role === "eca_instructor" && await isInstructorOf(user.id, activityId));
}
async function isGradeTeacherOf(userId, grade, section) {
  const row = await db.get("SELECT id FROM classes WHERE grade=? AND section=? AND grade_teacher_id=?", [Number(grade), String(section || "").toUpperCase(), userId]);
  return !!row;
}
async function studentInTeacherClass(userId, student) {
  return await isGradeTeacherOf(userId, student.grade, student.section);
}
async function teacherCanEditSubject(userId, grade, section, subject) {
  const row = await db.get("SELECT id FROM teacher_subjects WHERE user_id=? AND grade=? AND section=? AND subject=?", [userId, Number(grade), String(section || "").toUpperCase(), subject]);
  return !!row;
}

const app = express();
// CORS for split frontend (Vercel) -> backend (Render). Set CORS_ORIGIN to your Vercel URL,
// or leave unset/"*" to allow all (fine for a same-origin deploy or during setup).
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", CORS_ORIGIN);
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: "2mb" }));
app.use((req, res, next) => { if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") MEMO.clear(); next(); });

// Public health check for Render (no auth) — returns 200 as soon as the app is up.
app.get("/api/health", (req, res) => res.json({ ok: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/.well-known", express.static(path.join(__dirname, "public", ".well-known"), { dotfiles: "allow" }));

async function auth(req, res, next) {
  const user = await verifyToken((req.headers.authorization || "").replace("Bearer ", ""));
  if (!user) return res.status(401).json({ error: "Unauthorized" });
  req.user = user;
  if (user.role === "student") {
    const allowed = ["/api/me", "/api/settings", "/api/grade-scale", "/api/my/report", "/api/my/homework", "/api/my/timetable", "/api/notices", "/api/today", "/api/exams"];
    const path = req.path;
    const ok = allowed.includes(path) || path.startsWith("/api/exams/") || path.startsWith("/api/curriculum/") || path.startsWith("/api/notifications");
    if (!ok) return res.status(403).json({ error: "Not allowed" });
  }
  if (user.role === "guardian") {
    const allowed = ["/api/me", "/api/settings", "/api/grade-scale", "/api/notices", "/api/exams"];
    const path = req.path;
    const ok = allowed.includes(path) || path.startsWith("/api/guardian/") || path.startsWith("/api/exams/") || path.startsWith("/api/curriculum/") || path.startsWith("/api/notifications") || path === "/api/leave";
    if (!ok) return res.status(403).json({ error: "Not allowed" });
  }
  next();
}
function adminOnly(req, res, next) {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Admin only" });
  next();
}
function gradeTeacherOrAdmin(req, res, next) {
  if (req.user.role !== "admin" && req.user.role !== "grade_teacher") return res.status(403).json({ error: "Grade teacher or admin only" });
  next();
}

async function allSettings() {
  return memo("settings", 60000, async () => {
    const rows = await db.all("SELECT `key`,value FROM settings", []);
    const out = {};
    for (const r of rows) out[r.key] = r.value;
    return out;
  });
}
async function getSetting(k, def) {
  const all = await allSettings();
  return Object.prototype.hasOwnProperty.call(all, k) ? all[k] : def;
}

async function normalizePhone(raw) {
  if (!raw) return null;
  let p = String(raw).replace(/[^0-9+]/g, "");
  if (!p) return null;
  const cc = await getSetting("sms_country_code", "977");
  if (p.startsWith("+")) return p;
  if (p.startsWith("00")) return "+" + p.slice(2);
  if (cc && p.length <= 10) return "+" + cc + p.replace(/^0+/, "");
  return "+" + p;
}

async function sendSms(toRaw, text) {
  if (await getSetting("sms_enabled", "") !== "1") return;
  const to = await normalizePhone(toRaw);
  if (!to) return;
  const provider = await getSetting("sms_provider", "");
  const token = await getSetting("sms_token", "");
  const from = await getSetting("sms_from", "");
  if (!token) return;
  try {
    if (provider === "sparrow") {
      const body = new URLSearchParams({ token, from: from || "Demo", to: to.replace(/^\+/, ""), text }).toString();
      fetch("https://api.sparrowsms.com/v2/sms/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body })
        .catch(() => {});
    } else if (provider === "twilio") {
      const sid = await getSetting("sms_from_sid", "");
      const auth = Buffer.from(sid + ":" + token).toString("base64");
      const body = new URLSearchParams({ From: from, To: to, Body: text }).toString();
      fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: "POST", headers: { "Authorization": "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded" }, body })
        .catch(() => {});
    } else {
      const url = await getSetting("sms_webhook", "");
      if (url) fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to, text }) }).catch(() => {});
    }
  } catch (e) {}
}

async function smsGuardiansOfStudent(studentId, text) {
  const st = await db.get("SELECT contact FROM students WHERE id=?", [studentId]);
  const seen = new Set();
  if (st && st.contact) { const p = await normalizePhone(st.contact); if (p) { seen.add(p); sendSms(st.contact, text); } }
}

async function notifyUsers(userIds, type, title, body, link) {
  const now = new Date().toISOString();
  
  const seen = new Set();
  for (const raw of userIds) {
    const uid = Number(raw);
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    await db.run("INSERT INTO notifications(user_id,type,title,body,link,created_at) VALUES(?,?,?,?,?,?)", [uid, type, String(title).slice(0, 140), String(body || "").slice(0, 300), link || "", now]);
  }
  return seen.size;
}

async function audienceForStudents(studentIds) {
  if (!studentIds.length) return [];
  const qs = studentIds.map(() => "?").join(",");
  const su = (await db.all(`SELECT id FROM users WHERE role='student' AND student_id IN (${qs})`, [...studentIds])).map(r => r.id);
  const gu = (await db.all(`SELECT DISTINCT guardian_id AS id FROM guardian_students WHERE student_id IN (${qs})`, [...studentIds])).map(r => r.id);
  return su.concat(gu);
}

async function studentsOf(grade, section) {
  let sql = "SELECT id FROM students WHERE active=1 AND (status IS NULL OR status='current') AND grade=?";
  const p = [Number(grade)];
  if (section) { sql += " AND section=?"; p.push(String(section).toUpperCase()); }
  return (await db.all(sql, p)).map(r => r.id);
}

app.get("/api/notifications", auth, async (req, res) => {
  const items = await db.all("SELECT id,type,title,body,link,created_at,`read` FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50", [req.user.id]);
  const unread = (await db.get("SELECT COUNT(*) c FROM notifications WHERE user_id=? AND `read`=0", [req.user.id])).c;
  res.json({ unread, items });
});

app.get("/api/notifications/unread-count", auth, async (req, res) => {
  res.json({ unread: (await db.get("SELECT COUNT(*) c FROM notifications WHERE user_id=? AND `read`=0", [req.user.id])).c });
});

app.post("/api/notifications/read", auth, async (req, res) => {
  const { ids, all } = req.body || {};
  if (all) {
    await db.run("UPDATE notifications SET `read`=1 WHERE user_id=? AND `read`=0", [req.user.id]);
  } else if (Array.isArray(ids) && ids.length) {
    const qs = ids.map(() => "?").join(",");
    await db.run(`UPDATE notifications SET \`read\`=1 WHERE user_id=? AND id IN (${qs})`, [req.user.id, ...ids.map(Number)]);
  }
  res.json({ ok: true });
});

app.post("/api/login", async (req, res) => {
  const { email, password } = req.body || {};
  const user = await db.get("SELECT * FROM users WHERE email=?", [(email || "").trim().toLowerCase()]);
  if (!user || !checkPassword(password || "", user.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  res.json({
    token: signToken(user.id),
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
    context: await teacherContext({ id: user.id, role: user.role, student_id: user.student_id })
  });
});

app.get("/api/me", auth, async (req, res) => res.json({ user: req.user, context: await teacherContext(req.user) }));

app.get("/api/settings", auth, async (req, res) => {
  const out = { ...(await allSettings()) };
  delete out.secret; delete out.seeded;
  res.json(out);
});
app.put("/api/settings", auth, adminOnly, async (req, res) => {
  const allowed = ["school_name","school_address","school_phone","school_pobox","school_email","school_web","principal","current_term","sms_enabled","sms_provider","sms_token","sms_from","sms_country_code"];
  for (const k of allowed) if (req.body[k] !== undefined) await setSetting(k, req.body[k]);
  res.json({ ok: true });
});

app.get("/api/grade-scale", auth, async (req, res) => res.json({ scale: GRADE_SCALE, levels: ACHIEVEMENT_LEVELS }));

// ---- Leave requests ----
async function leaveRow(r) {
  const st = await db.get("SELECT name,grade,section FROM students WHERE id=?", [r.student_id]) || {};
  const rb = await db.get("SELECT name FROM users WHERE id=?", [r.requested_by]);
  return { ...r, student_name: st.name, grade: st.grade, section: st.section, requested_by_name: rb ? rb.name : "" };
}

app.post("/api/leave", auth, async (req, res) => {
  const { studentId, from, to, reason } = req.body || {};
  const sid = Number(studentId);
  const st = await db.get("SELECT * FROM students WHERE id=?", [sid]);
  if (!st) return res.status(404).json({ error: "Student not found" });
  // who may request: guardian of child, admin, or the class's grade teacher
  const isG = req.user.role === "guardian" && (await guardianChildIds(req.user.id)).includes(sid);
  const isGT = req.user.role === "grade_teacher" && await isGradeTeacherOf(req.user.id, st.grade, st.section);
  if (!isG && !isGT && req.user.role !== "admin") return res.status(403).json({ error: "Not allowed for this student" });
  if (!from || !to) return res.status(400).json({ error: "Choose the leave dates" });
  if (!validDay(from) || !validDay(to)) return res.status(400).json({ error: "Invalid date" });
  if (to < from) return res.status(400).json({ error: "End date is before start date" });
  if ((new Date(to + "T00:00:00Z") - new Date(from + "T00:00:00Z")) / 86400000 > 60) return res.status(400).json({ error: "Leave can be at most 60 days at a time" });
  const overlap = await db.get("SELECT from_date, to_date, status FROM leave_requests WHERE student_id=? AND status IN ('pending','approved') AND from_date<=? AND to_date>=? LIMIT 1", [sid, to, from]);
  if (overlap) return res.status(400).json({ error: `There is already a ${overlap.status} leave request for ${overlap.from_date}${overlap.to_date !== overlap.from_date ? " to " + overlap.to_date : ""}` });
  const now = new Date().toISOString();
  const r = await db.run("INSERT INTO leave_requests(student_id,from_date,to_date,reason,status,requested_by,created_at) VALUES(?,?,?,?,'pending',?,?)", [sid, from, to, (reason || "").trim(), req.user.id, now]);
  // notify the class's grade teacher(s)
  try {
    const gts = (await db.all("SELECT grade_teacher_id AS id FROM classes WHERE grade=? AND section=? AND grade_teacher_id IS NOT NULL", [st.grade, st.section || ""])).map(x => x.id);
    await notifyUsers(gts, "leave", `Leave request: ${st.name}`, `${from}${to !== from ? " to " + to : ""}${reason ? " · " + reason : ""}`, "#/leave");
  } catch {}
  res.json({ id: Number(r.lastInsertRowid) });
});

app.get("/api/leave", auth, async (req, res) => {
  const role = req.user.role;
  let rows;
  if (role === "admin") {
    rows = await db.all("SELECT * FROM leave_requests ORDER BY (status='pending') DESC, id DESC LIMIT 200", []);
  } else if (role === "grade_teacher") {
    const cls = await classesForTeacher(req.user.id);
    if (!cls.length) return res.json([]);
    const conds = cls.map(() => "(s.grade=? AND s.section=?)").join(" OR ");
    const params = [];
    cls.forEach(c => { params.push(c.grade, c.section || ""); });
    rows = await db.all(`SELECT lr.* FROM leave_requests lr JOIN students s ON s.id=lr.student_id WHERE ${conds} ORDER BY (lr.status='pending') DESC, lr.id DESC LIMIT 200`, [...params]);
  } else if (role === "guardian") {
    const ids = await guardianChildIds(req.user.id);
    if (!ids.length) return res.json([]);
    const qs = ids.map(() => "?").join(",");
    rows = await db.all(`SELECT * FROM leave_requests WHERE student_id IN (${qs}) ORDER BY id DESC LIMIT 100`, [...ids]);
  } else {
    return res.status(403).json({ error: "Not allowed" });
  }
  res.json(await Promise.all(rows.map(leaveRow)));
});

app.post("/api/leave/:id/decide", auth, gradeTeacherOrAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const decision = (req.body && req.body.decision) || "";
  if (!["approved", "declined"].includes(decision)) return res.status(400).json({ error: "Bad decision" });
  const lr = await db.get("SELECT * FROM leave_requests WHERE id=?", [id]);
  if (!lr) return res.status(404).json({ error: "Not found" });
  const st = await db.get("SELECT * FROM students WHERE id=?", [lr.student_id]);
  if (!st) return res.status(404).json({ error: "Student gone" });
  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, st.grade, st.section)) return res.status(403).json({ error: "Not your class" });
  if (lr.status !== "pending") return res.status(400).json({ error: `This request was already ${lr.status}` });
  const now = new Date().toISOString();
  await db.run("UPDATE leave_requests SET status=?, reviewed_by=?, decided_at=? WHERE id=?", [decision, req.user.id, now, id]);
  // approved -> mark those days 'leave' in attendance (only within a sane range)
  let marked = 0;
  if (decision === "approved") {
    
    // Work in UTC so the dates don't shift on servers in other time zones.
    let d = new Date(lr.from_date + "T00:00:00Z");
    const end = new Date(lr.to_date + "T00:00:00Z");
    let guard = 0;
    while (d <= end && guard < 90) {
      const iso = d.toISOString().slice(0, 10);
      if (d.getUTCDay() !== 6) { // Saturday is the weekly holiday
        await db.run(`INSERT INTO attendance(student_id,date,status) VALUES(?,?, 'leave')
        ON DUPLICATE KEY UPDATE status='leave'`, [st.id, iso]); marked++;
      }
      d.setUTCDate(d.getUTCDate() + 1); guard++;
    }
  }
  // notify + SMS the guardians of the child
  try {
    const gu = (await db.all("SELECT guardian_id AS id FROM guardian_students WHERE student_id=?", [st.id])).map(x => x.id);
    const msg = decision === "approved"
      ? `Leave approved for ${st.name}: ${lr.from_date}${lr.to_date !== lr.from_date ? " to " + lr.to_date : ""}`
      : `Leave request for ${st.name} was declined`;
    await notifyUsers(gu, "leave", decision === "approved" ? "Leave approved" : "Leave declined", msg, "#/gleave");
    await smsGuardiansOfStudent(st.id, `${await getSetting("school_name","School")}: ${msg}`);
  } catch {}
  res.json({ ok: true, marked });
});

app.get("/api/grade-scale-noop", auth, async (req, res) => res.json({}));

app.get("/api/users", auth, adminOnly, async (req, res) => {
  res.json(await db.all(`SELECT u.id, u.name, u.email, u.role,
    CASE WHEN u.role='guardian' THEN (
      SELECT GROUP_CONCAT(s.name ORDER BY s.name SEPARATOR ', ') FROM guardian_students g JOIN students s ON s.id=g.student_id WHERE g.guardian_id=u.id
    ) ELSE NULL END AS children
    FROM users u WHERE u.role != 'student' ORDER BY u.name`, []));
});
app.post("/api/users", auth, adminOnly, async (req, res) => {
  const { name, email, password, role } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: "Name, email and password required" });
  const validRole = ["admin", "grade_teacher", "subject_teacher", "eca_incharge", "eca_instructor"].includes(role) ? role : "grade_teacher";
  try {
    const r = await db.run("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)", [name.trim(), email.trim().toLowerCase(), makePassword(password), validRole]);
    res.json({ id: Number(r.lastInsertRowid) });
  } catch {
    res.status(400).json({ error: "Email already exists" });
  }
});
app.delete("/api/users/:id", auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: "Cannot delete yourself" });
  await db.run("DELETE FROM users WHERE id=?", [id]);
  res.json({ ok: true });
});
app.put("/api/password", auth, async (req, res) => {
  const { current, next } = req.body || {};
  const user = await db.get("SELECT * FROM users WHERE id=?", [req.user.id]);
  if (!checkPassword(current || "", user.password_hash)) return res.status(400).json({ error: "Current password incorrect" });
  if (!next || next.length < 6) return res.status(400).json({ error: "New password must be at least 6 characters" });
  await db.run("UPDATE users SET password_hash=? WHERE id=?", [makePassword(next), req.user.id]);
  res.json({ ok: true });
});

async function attachGuardians(rows) {
  if (!rows.length) return rows;
  const ids = rows.map(r => r.id);
  const qs = ids.map(() => "?").join(",");
  const gmap = {};
  const gs = await db.all(
    `SELECT g.student_id AS sid, u.name, u.email FROM guardian_students g JOIN users u ON u.id=g.guardian_id WHERE g.student_id IN (${qs}) ORDER BY u.name`,
    ids);
  for (const g of gs) { (gmap[g.sid] = gmap[g.sid] || []).push(g); }
  return rows.map(r => {
    const list = gmap[r.id] || [];
    return { ...r, linkedGuardians: list.map(x => x.name).join(", "), linkedGuardianEmails: list.map(x => x.email).join(", ") };
  });
}

app.get("/api/students", auth, async (req, res) => {
  const { grade, section, batch, status } = req.query;
  let sql = "SELECT * FROM students WHERE active=1";
  const params = [];
  if (status === "passed") { sql += " AND status='passed'"; }
  else if (status === "current" || status === undefined) { sql += " AND (status IS NULL OR status='current')"; }
  if (grade) { sql += " AND grade=?"; params.push(Number(grade)); }
  if (section) { sql += " AND section=?"; params.push(String(section).toUpperCase()); }
  if (batch) { sql += " AND batch=?"; params.push(String(batch)); }
  if (req.user.role === "eca_incharge" || req.user.role === "eca_instructor") {
    return res.status(403).json({ error: "Not allowed" });
  }
  if (req.user.role === "subject_teacher") {
    const keys = [...new Set((await subjectsForTeacher(req.user.id)).map(x => x.grade + "|" + (x.section || "")))];
    if (!keys.length) return res.json([]);
    sql += " AND (" + keys.map(() => "(grade=? AND section=?)").join(" OR ") + ")";
    keys.forEach(k => { const [g, sec] = k.split("|"); params.push(Number(g), sec); });
  }
  if (req.user.role === "grade_teacher") {
    const classes = await classesForTeacher(req.user.id);
    if (!classes.length) return res.json([]);
    const ors = classes.map(() => "(grade=? AND section=?)").join(" OR ");
    sql += " AND (" + ors + ")";
    classes.forEach(c => { params.push(c.grade, c.section); });
  }
  sql += " ORDER BY grade, section, roll, name";
  const rows = await db.all(sql, params);
  
  res.json(await attachGuardians(rows));
});
app.get("/api/batches", auth, async (req, res) => {
  const rows = await db.all("SELECT batch, COUNT(*) c FROM students WHERE active=1 AND status='passed' AND batch != '' GROUP BY batch ORDER BY batch DESC", []);
  res.json(rows);
});
app.post("/api/students", auth, gradeTeacherOrAdmin, async (req, res) => {
  const { name, grade, section, roll, dob, guardian, contact, admission, batch } = req.body || {};
  if (!name || !grade) return res.status(400).json({ error: "Name and grade required" });
  const r = await db.run("INSERT INTO students(name,grade,section,roll,dob,guardian,contact,admission,batch) VALUES(?,?,?,?,?,?,?,?,?)", [name.trim(), Number(grade), (section || "").trim().toUpperCase(), roll ? Number(roll) : null, (dob || "").trim(), (guardian || "").trim(), (contact || "").trim(), (admission || "").trim(), (batch || "").trim()]);
  res.json({ id: Number(r.lastInsertRowid) });
});
app.post("/api/students/bulk", auth, gradeTeacherOrAdmin, async (req, res) => {
  const { names, grade, section } = req.body || {};
  if (!Array.isArray(names) || !grade) return res.status(400).json({ error: "Names and grade required" });
  
  let count = 0;
  for (const raw of names) {
    const name = String(raw).trim();
    if (!name) continue;
    await db.run("INSERT INTO students(name,grade,section,roll) VALUES(?,?,?,?)", [name, Number(grade), (section || "").trim().toUpperCase(), ++count]);
  }
  res.json({ added: count });
});
app.put("/api/students/:id", auth, gradeTeacherOrAdmin, async (req, res) => {
  const cur = await db.get("SELECT * FROM students WHERE id=?", [Number(req.params.id)]);
  if (!cur) return res.status(404).json({ error: "Not found" });
  if (req.user.role === "grade_teacher" && !await studentInTeacherClass(req.user.id, cur)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const { name, grade, section, roll, dob, guardian, contact, admission, batch } = req.body || {};
  await db.run("UPDATE students SET name=?, grade=?, section=?, roll=?, dob=?, guardian=?, contact=?, admission=?, batch=? WHERE id=?", [name.trim(), Number(grade), (section || "").trim().toUpperCase(), roll ? Number(roll) : null, (dob || "").trim(), (guardian || "").trim(), (contact || "").trim(), (admission || "").trim(), (batch || "").trim(), Number(req.params.id)]);
  res.json({ ok: true });
});
app.post("/api/students/graduate", auth, adminOnly, async (req, res) => {
  const { ids, batch } = req.body || {};
  if (!Array.isArray(ids) || !ids.length || !batch) return res.status(400).json({ error: "Students and passed-out year required" });
  
  let n = 0;
  for (const id of ids) { await db.run("UPDATE students SET status='passed', batch=? WHERE id=?", [String(batch), Number(id)]); n++; }
  res.json({ graduated: n });
});
app.delete("/api/students/:id", auth, gradeTeacherOrAdmin, async (req, res) => {
  const cur = await db.get("SELECT * FROM students WHERE id=?", [Number(req.params.id)]);
  if (cur && req.user.role === "grade_teacher" && !await studentInTeacherClass(req.user.id, cur)) {
    return res.status(403).json({ error: "Not your class" });
  }
  await db.run("UPDATE students SET active=0 WHERE id=?", [Number(req.params.id)]);
  res.json({ ok: true });
});

app.get("/api/students/:id/profile", auth, async (req, res) => {
  const s = await db.get("SELECT * FROM students WHERE id=?", [Number(req.params.id)]);
  if (!s) return res.status(404).json({ error: "Student not found" });
  if (!await canSeeStudent(req.user, s)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const reports = (await db.all("SELECT term,data,updated_at FROM reports WHERE student_id=?", [s.id]))
    .map(r => ({ term: r.term, data: JSON.parse(r.data), updated_at: r.updated_at }));
  const cls = await db.get("SELECT c.grade,c.section,u.name AS teacher FROM classes c LEFT JOIN users u ON u.id=c.grade_teacher_id WHERE c.grade=? AND c.section=?", [s.grade, s.section]);
  const login = await db.get("SELECT email FROM users WHERE role='student' AND student_id=?", [s.id]);
  const linkedGuardians = await db.all(`SELECT u.name, u.email FROM guardian_students g JOIN users u ON u.id=g.guardian_id WHERE g.student_id=? ORDER BY u.name`, [s.id]);
  res.json({ student: s, reports, classInfo: cls || null, login: login ? { email: login.email } : null, linkedGuardians });
});

app.put("/api/students/:id/login", auth, gradeTeacherOrAdmin, async (req, res) => {
  const s = await db.get("SELECT * FROM students WHERE id=?", [Number(req.params.id)]);
  if (!s) return res.status(404).json({ error: "Student not found" });
  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, s.grade, s.section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: "Login email and password required" });
  const existing = await db.get("SELECT id FROM users WHERE role='student' AND student_id=?", [s.id]);
  try {
    if (existing) {
      await db.run("UPDATE users SET email=?, password_hash=? WHERE id=?", [email.trim().toLowerCase(), makePassword(password), existing.id]);
    } else {
      await db.run("INSERT INTO users(name,email,password_hash,role,student_id) VALUES(?,?,?,'student',?)", [s.name, email.trim().toLowerCase(), makePassword(password), s.id]);
    }
    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: "That email is already used by another account" });
  }
});
app.delete("/api/students/:id/login", auth, gradeTeacherOrAdmin, async (req, res) => {
  const s = await db.get("SELECT * FROM students WHERE id=?", [Number(req.params.id)]);
  if (!s) return res.json({ ok: true });
  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, s.grade, s.section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  await db.run("DELETE FROM users WHERE role='student' AND student_id=?", [s.id]);
  res.json({ ok: true });
});

app.put("/api/me", auth, async (req, res) => {
  if (["student", "guardian"].includes(req.user.role)) return res.status(403).json({ error: "Ask your teacher or the school to update your account" });
  const { name, email } = req.body || {};
  if (!name || !email) return res.status(400).json({ error: "Name and email required" });
  const em = String(email).trim().toLowerCase();
  const clash = await db.get("SELECT id FROM users WHERE email=? AND id<>?", [em, req.user.id]);
  if (clash) return res.status(400).json({ error: "That email is already used by another account" });
  await db.run("UPDATE users SET name=?, email=? WHERE id=?", [String(name).trim(), em, req.user.id]);
  res.json({ ok: true });
});

app.get("/api/students/:id/eca", auth, async (req, res) => {
  if (!["admin", "grade_teacher", "subject_teacher"].includes(req.user.role)) return res.status(403).json({ error: "Not allowed" });
  const sid = Number(req.params.id);
  const st = await db.get("SELECT * FROM students WHERE id=?", [sid]);
  if (!st) return res.status(404).json({ error: "Not found" });
  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, st.grade, st.section)) return res.status(403).json({ error: "Not your class" });
  if (req.user.role === "subject_teacher") {
    const teaches = (await subjectsForTeacher(req.user.id)).some(x => x.grade === st.grade && (x.section || "") === (st.section || ""));
    if (!teaches) return res.status(403).json({ error: "Not your class" });
  }
  const rows = await db.all(`SELECT e.grade_val, e.remarks, a.name,
      (SELECT GROUP_CONCAT(u.name ORDER BY u.name SEPARATOR ', ') FROM eca_instructors i JOIN users u ON u.id=i.user_id WHERE i.activity_id=a.id) AS instructors
    FROM eca_enrollment e JOIN eca_activities a ON a.id=e.activity_id WHERE e.student_id=? ORDER BY a.name`, [sid]);
  res.json(rows);
});

app.get("/api/students/:id/guardians", auth, gradeTeacherOrAdmin, async (req, res) => {
  const st = await db.get("SELECT id,grade,section FROM students WHERE id=?", [Number(req.params.id)]);
  if (!st) return res.status(404).json({ error: "Student not found" });
  if (!await canSeeStudent(req.user, st)) return res.status(403).json({ error: "Not your class" });
  const rows = await db.all(`SELECT u.id, u.name, u.email,
      (SELECT COUNT(*) FROM guardian_students g2 WHERE g2.guardian_id=u.id) AS children
    FROM guardian_students g JOIN users u ON u.id=g.guardian_id WHERE g.student_id=? ORDER BY u.name`, [Number(req.params.id)]);
  res.json(rows);
});
app.put("/api/students/:id/guardian", auth, gradeTeacherOrAdmin, async (req, res) => {
  const s = await db.get("SELECT * FROM students WHERE id=?", [Number(req.params.id)]);
  if (!s) return res.status(404).json({ error: "Student not found" });
  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, s.grade, s.section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const { email, password, name } = req.body || {};
  if (!email) return res.status(400).json({ error: "Guardian email required" });
  const em = email.trim().toLowerCase();
  let g = await db.get("SELECT * FROM users WHERE email=?", [em]);
  if (g && g.role !== "guardian") return res.status(400).json({ error: "That email belongs to a non-guardian account" });
  if (!g) {
    if (!password) return res.status(400).json({ error: "Password required for a new guardian" });
    const r = await db.run("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'guardian')", [(name || "Guardian of " + s.name).trim(), em, makePassword(password)]);
    g = { id: Number(r.lastInsertRowid) };
  } else if (password) {
    if (req.user.role !== "admin") {
      const kids = await db.all("SELECT s.grade, s.section FROM guardian_students gs JOIN students s ON s.id=gs.student_id WHERE gs.guardian_id=?", [g.id]);
      for (const k of kids) {
        if (!await isGradeTeacherOf(req.user.id, k.grade, k.section || "")) {
          return res.status(403).json({ error: "This guardian also has a child in another class, so only an admin can change their password. Leave the password empty to just link them." });
        }
      }
    }
    await db.run("UPDATE users SET password_hash=? WHERE id=?", [makePassword(password), g.id]);
  }
  await db.run("INSERT IGNORE INTO guardian_students(guardian_id,student_id) VALUES(?,?)", [g.id, s.id]);
  res.json({ ok: true, guardianId: g.id });
});
app.delete("/api/students/:id/guardian/:gid", auth, gradeTeacherOrAdmin, async (req, res) => {
  const s = await db.get("SELECT * FROM students WHERE id=?", [Number(req.params.id)]);
  if (!s) return res.json({ ok: true });
  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, s.grade, s.section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const gid = Number(req.params.gid);
  await db.run("DELETE FROM guardian_students WHERE guardian_id=? AND student_id=?", [gid, s.id]);
  const left = (await db.get("SELECT COUNT(*) n FROM guardian_students WHERE guardian_id=?", [gid])).n;
  if (!left) await db.run("DELETE FROM users WHERE id=? AND role='guardian'", [gid]);
  res.json({ ok: true });
});

function guardianOnly(req, res, next) {
  if (req.user.role !== "guardian") return res.status(403).json({ error: "Guardians only" });
  next();
}
async function guardianChildIds(gid) {
  return (await db.all("SELECT student_id FROM guardian_students WHERE guardian_id=?", [gid])).map(r => r.student_id);
}
async function guardianChild(req, res) {
  const sid = Number(req.params.sid);
  if (!(await guardianChildIds(req.user.id)).includes(sid)) { res.status(403).json({ error: "Not your child" }); return null; }
  const s = await db.get("SELECT * FROM students WHERE id=?", [sid]);
  if (!s) { res.status(404).json({ error: "Not found" }); return null; }
  return s;
}

app.get("/api/guardian/children", auth, guardianOnly, async (req, res) => {
  const today = schoolDate();
  const ids = await guardianChildIds(req.user.id);
  const out = (await Promise.all(ids.map(async id => {
    const [s, att, tr] = await Promise.all([
      db.get("SELECT id,name,grade,section,roll FROM students WHERE id=?", [id]),
      db.get("SELECT status FROM attendance WHERE student_id=? AND date=?", [id, today]),
      db.get("SELECT COUNT(*) n FROM reports WHERE student_id=?", [id])
    ]);
    if (!s) return null;
    const cls = await db.get("SELECT u.name AS teacher FROM classes c LEFT JOIN users u ON u.id=c.grade_teacher_id WHERE c.grade=? AND c.section=?", [s.grade, s.section || ""]);
    const terms = tr.n;
    return { ...s, teacher: cls ? cls.teacher : null, attendanceToday: att ? att.status : null, reportCount: terms };
  }))).filter(Boolean);
  res.json(out);
});
app.get("/api/guardian/child/:sid/report", auth, guardianOnly, async (req, res) => {
  const s = await guardianChild(req, res); if (!s) return;
  const reports = (await db.all("SELECT term,data,updated_at FROM reports WHERE student_id=?", [s.id]))
    .map(r => ({ term: r.term, data: JSON.parse(r.data), updated_at: r.updated_at }));
  const cls = await db.get("SELECT c.grade,c.section,u.name AS teacher FROM classes c LEFT JOIN users u ON u.id=c.grade_teacher_id WHERE c.grade=? AND c.section=?", [s.grade, s.section]);
  res.json({ student: s, reports, classInfo: cls || null });
});
app.get("/api/guardian/child/:sid/homework", auth, guardianOnly, async (req, res) => {
  const s = await guardianChild(req, res); if (!s) return;
  const rows = await db.all(`SELECT h.*, u.name AS author FROM homework h LEFT JOIN users u ON u.id=h.created_by
    WHERE h.grade=? AND (h.section='' OR h.section=?) ORDER BY (h.due_date='') ASC, h.due_date ASC, h.created_at DESC`, [s.grade, s.section || ""]);
  res.json(rows);
});
app.get("/api/guardian/child/:sid/timetable", auth, guardianOnly, async (req, res) => {
  const s = await guardianChild(req, res); if (!s) return;
  const rows = await db.all("SELECT * FROM timetable WHERE grade=? AND section=? ORDER BY day, period", [s.grade, s.section || ""]);
  res.json({ rows, grade: s.grade, section: s.section });
});
app.get("/api/guardian/child/:sid/attendance", auth, guardianOnly, async (req, res) => {
  const s = await guardianChild(req, res); if (!s) return;
  const from = String(req.query.from || "0000-01-01");
  const to = String(req.query.to || "9999-12-31");
  const rows = await db.all("SELECT date,status FROM attendance WHERE student_id=? AND date>=? AND date<=? ORDER BY date DESC", [s.id, from, to]);
  const sum = { present: 0, absent: 0, late: 0, leave: 0 };
  for (const r of rows) if (sum[r.status] !== undefined) sum[r.status]++;
  res.json({ rows, summary: sum });
});

function studentOnly(req, res, next) {
  if (req.user.role !== "student" || !req.user.student_id) return res.status(403).json({ error: "Students only" });
  next();
}
app.get("/api/my/report", auth, studentOnly, async (req, res) => {
  const s = await db.get("SELECT * FROM students WHERE id=?", [req.user.student_id]);
  if (!s) return res.status(404).json({ error: "Not found" });
  const reports = (await db.all("SELECT term,data,updated_at FROM reports WHERE student_id=?", [s.id]))
    .map(r => ({ term: r.term, data: JSON.parse(r.data), updated_at: r.updated_at }));
  const cls = await db.get("SELECT c.grade,c.section,u.name AS teacher FROM classes c LEFT JOIN users u ON u.id=c.grade_teacher_id WHERE c.grade=? AND c.section=?", [s.grade, s.section]);
  res.json({ student: s, reports, classInfo: cls || null });
});
app.get("/api/my/homework", auth, studentOnly, async (req, res) => {
  const s = await db.get("SELECT grade,section FROM students WHERE id=?", [req.user.student_id]);
  if (!s) return res.json([]);
  const rows = await db.all(`SELECT h.*, u.name AS author FROM homework h LEFT JOIN users u ON u.id=h.created_by
    WHERE h.grade=? AND (h.section='' OR h.section=?) ORDER BY (h.due_date='') ASC, h.due_date ASC, h.created_at DESC`, [s.grade, s.section || ""]);
  res.json(rows);
});

app.get("/api/classes", auth, async (req, res) => {
  const rows = await db.all(`SELECT c.id,c.grade,c.section,c.grade_teacher_id,u.name AS teacher_name,u.email AS teacher_email,
    (SELECT COUNT(*) FROM students s WHERE s.active=1 AND s.grade=c.grade AND s.section=c.section) AS students
    FROM classes c LEFT JOIN users u ON u.id=c.grade_teacher_id ORDER BY c.grade,c.section`, []);
  res.json(rows);
});
app.post("/api/classes", auth, adminOnly, async (req, res) => {
  const { grade, section, grade_teacher_id } = req.body || {};
  if (!grade) return res.status(400).json({ error: "Grade required" });
  try {
    const r = await db.run("INSERT INTO classes(grade,section,grade_teacher_id) VALUES(?,?,?)", [Number(grade), String(section || "").toUpperCase(), grade_teacher_id ? Number(grade_teacher_id) : null]);
    res.json({ id: Number(r.lastInsertRowid) });
  } catch {
    res.status(400).json({ error: "That grade and section already exists" });
  }
});
app.put("/api/classes/:id", auth, adminOnly, async (req, res) => {
  const { grade_teacher_id } = req.body || {};
  await db.run("UPDATE classes SET grade_teacher_id=? WHERE id=?", [grade_teacher_id ? Number(grade_teacher_id) : null, Number(req.params.id)]);
  res.json({ ok: true });
});
app.delete("/api/classes/:id", auth, adminOnly, async (req, res) => {
  await db.run("DELETE FROM classes WHERE id=?", [Number(req.params.id)]);
  res.json({ ok: true });
});

app.get("/api/my-classes", auth, async (req, res) => {
  if (req.user.role === "admin") {
    const rows = await db.all("SELECT id,grade,section,grade_teacher_id FROM classes ORDER BY grade,section", []);
    return res.json({ role: "admin", classes: rows });
  }
  if (req.user.role === "grade_teacher") return res.json({ role: "grade_teacher", classes: await classesForTeacher(req.user.id) });
  return res.json({ role: "subject_teacher", subjects: await subjectsForTeacher(req.user.id) });
});

app.get("/api/classes/:grade/:section/teachers", auth, async (req, res) => {
  const grade = Number(req.params.grade), section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  if (req.user.role !== "admin" && !await isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const rows = await db.all(`SELECT u.id,u.name,u.email,
    (SELECT GROUP_CONCAT(subject ORDER BY subject SEPARATOR '||') FROM teacher_subjects ts WHERE ts.user_id=u.id AND ts.grade=? AND ts.section=?) AS subjects
    FROM users u WHERE u.role='subject_teacher' AND u.id IN
    (SELECT DISTINCT user_id FROM teacher_subjects WHERE grade=? AND section=?)`, [grade, section, grade, section]);
  const gt = await db.get(`SELECT u.id,u.name,u.email FROM classes c JOIN users u ON u.id=c.grade_teacher_id
    WHERE c.grade=? AND c.section=?`, [grade, section]) || null;
  const studentCount = (await db.get("SELECT COUNT(*) c FROM students WHERE active=1 AND grade=? AND section=?", [grade, section])).c;
  res.json({
    gradeTeacher: gt,
    studentCount,
    subjectTeachers: rows.map(r => ({ id: r.id, name: r.name, email: r.email, subjects: r.subjects ? r.subjects.split("||") : [] }))
  });
});

app.post("/api/classes/:grade/:section/teachers", auth, gradeTeacherOrAdmin, async (req, res) => {
  const grade = Number(req.params.grade), section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  if (req.user.role !== "admin" && !await isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "You are not the grade teacher of this class" });
  }
  const { name, email, password, subjects, userId } = req.body || {};
  if (!Array.isArray(subjects) || !subjects.length) return res.status(400).json({ error: "Select at least one subject" });
  let uid = userId ? Number(userId) : null;
  if (uid && !await db.get("SELECT id FROM users WHERE id=? AND role='subject_teacher'", [uid])) {
    return res.status(400).json({ error: "That account is not a subject teacher" });
  }
  if (!uid) {
    if (!name || !email || !password) return res.status(400).json({ error: "Name, email and password required" });
    try {
      const r = await db.run("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'subject_teacher')", [name.trim(), email.trim().toLowerCase(), makePassword(password)]);
      uid = Number(r.lastInsertRowid);
    } catch {
      return res.status(400).json({ error: "Email already exists" });
    }
  }
  await db.run("DELETE FROM teacher_subjects WHERE user_id=? AND grade=? AND section=?", [uid, grade, section]);
  
  for (const sub of subjects) await db.run("INSERT INTO teacher_subjects(user_id,grade,section,subject) VALUES(?,?,?,?)", [uid, grade, section, String(sub)]);
  res.json({ id: uid });
});

app.delete("/api/classes/:grade/:section/teachers/:userId", auth, gradeTeacherOrAdmin, async (req, res) => {
  const grade = Number(req.params.grade), section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  if (req.user.role !== "admin" && !await isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const uid = Number(req.params.userId);
  await db.run("DELETE FROM teacher_subjects WHERE user_id=? AND grade=? AND section=?", [uid, grade, section]);
  const remaining = (await db.get("SELECT COUNT(*) c FROM teacher_subjects WHERE user_id=?", [uid])).c;
  if (remaining === 0) await db.run("DELETE FROM users WHERE id=? AND role='subject_teacher'", [uid]);
  res.json({ ok: true });
});

app.get("/api/subject-teachers", auth, gradeTeacherOrAdmin, async (req, res) => {
  const rows = await db.all(`SELECT u.id,u.name,u.email,
    (SELECT COUNT(DISTINCT CONCAT(grade, '-', section)) FROM teacher_subjects ts WHERE ts.user_id=u.id) AS class_count
    FROM users u WHERE u.role='subject_teacher' ORDER BY u.name`, []);
  res.json(rows);
});

app.get("/api/teachers", auth, async (req, res) => {
  if (req.user.role !== "admin" && req.user.role !== "grade_teacher") return res.status(403).json({ error: "Not allowed" });
  const users = await db.all(`SELECT u.id,u.name,u.email,u.role,
    (SELECT GROUP_CONCAT(CONCAT(grade, '|', section) ORDER BY grade, section SEPARATOR '::') FROM classes c WHERE c.grade_teacher_id=u.id) AS gt_classes
    FROM users u WHERE u.role IN ('grade_teacher','subject_teacher') ORDER BY u.role, u.name`, []);
  const subjRows = await db.all("SELECT user_id, grade, section, subject FROM teacher_subjects ORDER BY grade, section, subject", []);
  const byUser = {};
  for (const r of subjRows) {
    const k = r.grade + "|" + r.section;
    byUser[r.user_id] = byUser[r.user_id] || {};
    (byUser[r.user_id][k] = byUser[r.user_id][k] || { grade: r.grade, section: r.section, subjects: [] }).subjects.push(r.subject);
  }
  let out = users.map(r => ({
    id: r.id, name: r.name, email: r.email, role: r.role,
    gradeClasses: r.gt_classes ? r.gt_classes.split("::").map(x => { const [g, s] = x.split("|"); return { grade: Number(g), section: s }; }) : [],
    teaching: byUser[r.id] ? Object.values(byUser[r.id]) : []
  }));
  if (req.user.role === "grade_teacher") {
    const mine = new Set((await classesForTeacher(req.user.id)).map(c => c.grade + "|" + (c.section || "")));
    out = out.map(t => ({ ...t, teaching: t.teaching.filter(x => mine.has(x.grade + "|" + (x.section || ""))) }))
      .filter(t => t.id === req.user.id || t.teaching.length);
  }
  res.json(out);
});

app.get("/api/teachers/:id/profile", auth, async (req, res) => {
  if (req.user.role !== "admin" && req.user.role !== "grade_teacher") return res.status(403).json({ error: "Not allowed" });
  const u = await db.get("SELECT id,name,email,role FROM users WHERE id=? AND role IN ('grade_teacher','subject_teacher')", [Number(req.params.id)]);
  if (!u) return res.status(404).json({ error: "Teacher not found" });
  const gradeClasses = await db.all("SELECT grade,section FROM classes WHERE grade_teacher_id=? ORDER BY grade,section", [u.id]);
  let rows = await db.all("SELECT grade,section,subject FROM teacher_subjects WHERE user_id=? ORDER BY grade,section,subject", [u.id]);
  if (req.user.role === "grade_teacher" && u.id !== req.user.id) {
    const mine = new Set((await classesForTeacher(req.user.id)).map(c => c.grade + "|" + (c.section || "")));
    rows = rows.filter(r => mine.has(r.grade + "|" + (r.section || "")));
    if (!rows.length) return res.status(403).json({ error: "Not a teacher of your class" });
  }
  const byClass = {};
  for (const r of rows) {
    const k = r.grade + "|" + r.section;
    (byClass[k] = byClass[k] || { grade: r.grade, section: r.section, subjects: [] }).subjects.push(r.subject);
  }
  res.json({ teacher: u, gradeClasses, subjectClasses: Object.values(byClass) });
});

app.get("/api/curriculum/:grade", auth, async (req, res) => {
  const r = await db.get("SELECT data FROM curriculum WHERE grade=?", [Number(req.params.grade)]);
  if (!r) return res.status(404).json({ error: "No curriculum for this grade" });
  res.json(JSON.parse(r.data));
});
app.put("/api/curriculum/:grade", auth, adminOnly, async (req, res) => {
  await db.run("INSERT INTO curriculum(grade,data) VALUES(?,?) ON DUPLICATE KEY UPDATE data=VALUES(data)", [Number(req.params.grade), JSON.stringify(req.body)]);
  res.json({ ok: true });
});

app.get("/api/reports/:studentId/:term", auth, async (req, res) => {
  const st = await db.get("SELECT id,grade,section FROM students WHERE id=?", [Number(req.params.studentId)]);
  if (!st) return res.status(404).json({ error: "Student not found" });
  if (!await canSeeStudent(req.user, st)) return res.status(403).json({ error: "Not your class" });
  const r = await db.get("SELECT * FROM reports WHERE student_id=? AND term=?", [Number(req.params.studentId), req.params.term]);
  if (!r) return res.json(null);
  res.json({ ...r, data: JSON.parse(r.data) });
});
app.put("/api/reports/:studentId/:term", auth, async (req, res) => {
  if (!STAFF_MARK_ROLES.includes(req.user.role)) return res.status(403).json({ error: "Not allowed" });
  const student = await db.get("SELECT * FROM students WHERE id=?", [Number(req.params.studentId)]);
  if (!student) return res.status(404).json({ error: "Student not found" });
  const now = new Date().toISOString();

  if (req.user.role === "subject_teacher") {
    const allowed = new Set((await subjectsForTeacher(req.user.id))
      .filter(s => s.grade === student.grade && s.section === (student.section || ""))
      .map(s => s.subject));
    if (!allowed.size) return res.status(403).json({ error: "You are not assigned to this class" });
    const existing = await db.get("SELECT data FROM reports WHERE student_id=? AND term=?", [student.id, req.params.term]);
    const base = existing ? JSON.parse(existing.data) : {};
    base.marks = base.marks || {};
    const incoming = req.body || {};
    for (const subj of Object.keys(incoming.marks || {})) {
      if (allowed.has(subj)) base.marks[subj] = incoming.marks[subj];
    }
    if (incoming.attendance && (incoming.attendance.present !== undefined || incoming.attendance.total !== undefined)) {
      base.attendance = incoming.attendance;
    }
    await db.run(`INSERT INTO reports(student_id,term,data,updated_at) VALUES(?,?,?,?)
      ON DUPLICATE KEY UPDATE data=VALUES(data), updated_at=VALUES(updated_at)`, [student.id, req.params.term, JSON.stringify(base), now]);
    return res.json({ ok: true, updated_at: now, partial: true });
  }

  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, student.grade, student.section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const existing = await db.get("SELECT data FROM reports WHERE student_id=? AND term=?", [student.id, req.params.term]);
  const prev = existing ? JSON.parse(existing.data) : {};
  const incoming = req.body || {};
  const merged = { ...prev, ...incoming };
  merged.marks = { ...(prev.marks || {}), ...(incoming.marks || {}) };
  await db.run(`INSERT INTO reports(student_id,term,data,updated_at) VALUES(?,?,?,?)
    ON DUPLICATE KEY UPDATE data=VALUES(data), updated_at=VALUES(updated_at)`, [student.id, req.params.term, JSON.stringify(merged), now]);
  res.json({ ok: true, updated_at: now });
});
app.get("/api/reports/class/:grade/:term", auth, async (req, res) => {
  if (!STAFF_MARK_ROLES.includes(req.user.role)) return res.status(403).json({ error: "Not allowed" });
  const section = (req.query.section || "").toUpperCase();
  const grade = Number(req.params.grade);
  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  let stAllowed = null;
  if (req.user.role === "subject_teacher") {
    stAllowed = new Set((await subjectsForTeacher(req.user.id))
      .filter(x => x.grade === grade && (x.section || "") === section)
      .map(x => x.subject));
    if (!stAllowed.size) return res.status(403).json({ error: "You are not assigned to this class" });
  }
  let sql = "SELECT s.*, r.data AS report FROM students s LEFT JOIN reports r ON r.student_id=s.id AND r.term=? WHERE s.active=1 AND s.grade=?";
  const params = [req.params.term, grade];
  if (section) { sql += " AND s.section=?"; params.push(section); }
  sql += " ORDER BY s.roll, s.name";
  const rows = (await db.all(sql, params)).map(r => {
    let rep = r.report ? JSON.parse(r.report) : null;
    if (rep && stAllowed) {
      const marks = {};
      for (const k of Object.keys(rep.marks || {})) if (stAllowed.has(k)) marks[k] = rep.marks[k];
      rep = { marks, attendance: rep.attendance };
    }
    return { ...r, report: rep };
  });
  res.json(rows);
});

app.put("/api/marks/class/:grade/:term", auth, async (req, res) => {
  if (!["admin", "grade_teacher", "subject_teacher"].includes(req.user.role)) return res.status(403).json({ error: "Not allowed" });
  const grade = Number(req.params.grade);
  const term = req.params.term;
  const section = String((req.body && req.body.section) || "").toUpperCase();
  const rowsIn = (req.body && req.body.rows) || [];
  if (!Array.isArray(rowsIn) || !rowsIn.length) return res.status(400).json({ error: "Nothing to save" });
  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  let allowed = null;
  if (req.user.role === "subject_teacher") {
    allowed = new Set((await subjectsForTeacher(req.user.id))
      .filter(x => x.grade === grade && (x.section || "") === section)
      .map(x => x.subject));
    if (!allowed.size) return res.status(403).json({ error: "You are not assigned to this class" });
  }
  const curRow = await db.get("SELECT data FROM curriculum WHERE grade=?", [grade]).catch(() => null);
  if (curRow && JSON.parse(curRow.data).type !== "gpa") return res.status(400).json({ error: "This grade is graded outcome by outcome — open each student to enter grades." });
  const now = new Date().toISOString();
  let saved = 0;
  try {
    for (const row of rowsIn) {
      const student = await db.get("SELECT * FROM students WHERE id=?", [Number(row.studentId)]);
      if (!student || student.grade !== grade || (student.section || "") !== section) continue;
      const existing = await db.get("SELECT data FROM reports WHERE student_id=? AND term=?", [student.id, term]);
      const base = existing ? JSON.parse(existing.data) : {};
      base.marks = base.marks || {};
      for (const subj of Object.keys(row.marks || {})) {
        if (allowed && !allowed.has(subj)) continue;
        const cur = base.marks[subj] || {};
        base.marks[subj] = { ...cur, ...row.marks[subj] };
      }
      await db.run(`INSERT INTO reports(student_id,term,data,updated_at) VALUES(?,?,?,?)
    ON DUPLICATE KEY UPDATE data=VALUES(data), updated_at=VALUES(updated_at)`, [student.id, term, JSON.stringify(base), now]);
      saved++;
    }
  } catch (e) {
    throw e;
  }
  res.json({ ok: true, saved });
});

app.post("/api/students/promote", auth, gradeTeacherOrAdmin, async (req, res) => {
  const { ids, toGrade, toSection } = req.body || {};
  if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: "No students selected" });
  if (req.user.role === "grade_teacher") {
    for (const id of ids) {
      const st = await db.get("SELECT grade,section FROM students WHERE id=?", [Number(id)]);
      if (!st || !await isGradeTeacherOf(req.user.id, st.grade, st.section)) return res.status(403).json({ error: "You can only promote students of your own class" });
    }
  }
  
  let n = 0;
  for (const id of ids) {
    const s = await db.get("SELECT grade,section FROM students WHERE id=?", [Number(id)]);
    if (!s) continue;
    const g = toGrade === "next" ? Math.min(10, s.grade + 1) : Number(toGrade || s.grade);
    await db.run("UPDATE students SET grade=?, section=? WHERE id=?", [g, toSection !== undefined && toSection !== "" ? String(toSection).toUpperCase() : s.section, Number(id)]);
    n++;
  }
  res.json({ promoted: n });
});

app.post("/api/reports/copy", auth, async (req, res) => {
  const { grade, section, fromTerm, toTerm, mode } = req.body || {};
  if (!grade || !fromTerm || !toTerm) return res.status(400).json({ error: "grade, fromTerm and toTerm required" });
  if (fromTerm === toTerm) return res.status(400).json({ error: "Source and destination terms are the same" });
  if (req.user.role !== "admin" && !(req.user.role === "grade_teacher" && await isGradeTeacherOf(req.user.id, Number(grade), String(section || "").toUpperCase()))) {
    return res.status(403).json({ error: "Only the class's grade teacher or an admin can copy a term" });
  }
  let sql = "SELECT id FROM students WHERE active=1 AND grade=?";
  const params = [Number(grade)];
  if (section) { sql += " AND section=?"; params.push(String(section).toUpperCase()); }
  const students = await db.all(sql, params);
  const now = new Date().toISOString();
  
  
  
  let copied = 0, skipped = 0;
  for (const s of students) {
    const src = await db.get("SELECT data FROM reports WHERE student_id=? AND term=?", [s.id, fromTerm]);
    if (!src) continue;
    if (mode === "fill" && await db.get("SELECT id FROM reports WHERE student_id=? AND term=?", [s.id, toTerm])) { skipped++; continue; }
    await db.run(`INSERT INTO reports(student_id,term,data,updated_at) VALUES(?,?,?,?)
    ON DUPLICATE KEY UPDATE data=VALUES(data), updated_at=VALUES(updated_at)`, [s.id, toTerm, src.data, now]);
    copied++;
  }
  res.json({ copied, skipped });
});

function gradeOf(cur, m) {
  const GP = { "A+": 4.0, "A": 3.6, "B+": 3.2, "B": 2.8, "C+": 2.4, "C": 2.0, "D": 1.6, "NG": 0 };
  const TIERS = [["A+", 4.0], ["A", 3.6], ["B+", 3.2], ["B", 2.8], ["C+", 2.4], ["C", 2.0], ["D", 1.6], ["NG", 0]];
  if (m.final && GP[m.final] !== undefined) return { grade: m.final, point: GP[m.final] };
  const a = GP[m.th], b = GP[m.pr];
  if (a === undefined && b === undefined) return null;
  const avg = a === undefined ? b : b === undefined ? a : (a + b) / 2;
  for (const [g, p] of TIERS) if (avg >= p - 1e-9) return { grade: g, point: p };
  return { grade: "NG", point: 0 };
}
function gpaFor(cur, data) {
  const marks = (data && data.marks) || {};
  let sum = 0, credits = 0;
  for (const s of cur.subjects) {
    const m = marks[s.name] || {};
    const credit = m.credit !== undefined && m.credit !== "" ? Number(m.credit) : s.credit;
    const fin = gradeOf(cur, m);
    if (fin && m.th !== "NA" && credit > 0) { sum += fin.point * credit; credits += credit; }
  }
  return credits ? sum / credits : null;
}

app.get("/api/analytics/:grade/:term", auth, async (req, res) => {
  const grade = Number(req.params.grade);
  const term = req.params.term;
  const section = (req.query.section || "").toUpperCase();
  if (!await canSeeClass(req.user, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const curRow = await db.get("SELECT data FROM curriculum WHERE grade=?", [grade]);
  if (!curRow) return res.status(404).json({ error: "No curriculum for this grade" });
  const cur = JSON.parse(curRow.data);
  let sql = "SELECT s.id,s.name,s.roll,s.section,r.data FROM students s LEFT JOIN reports r ON r.student_id=s.id AND r.term=? WHERE s.active=1 AND s.grade=?";
  const params = [term, grade];
  if (section) { sql += " AND s.section=?"; params.push(section); }
  const rows = await db.all(sql, params);

  if (cur.type === "gpa") {
    const list = rows.map(r => {
      const data = r.data ? JSON.parse(r.data) : null;
      const gpa = data ? gpaFor(cur, data) : null;
      let att = null;
      if (data && data.attendance && data.attendance.total) {
        const p = Number(data.attendance.present), t = Number(data.attendance.total);
        if (t > 0) att = Math.round((p / t) * 1000) / 10;
      }
      return { id: r.id, name: r.name, roll: r.roll, section: r.section, entered: !!data, gpa, attendance: att };
    });
    const graded = list.filter(x => x.gpa != null).sort((a, b) => b.gpa - a.gpa);
    graded.forEach((x, i) => { x.rank = i + 1; });
    const gpas = graded.map(x => x.gpa);
    const summary = {
      type: "gpa",
      total: list.length,
      entered: list.filter(x => x.entered).length,
      avgGpa: gpas.length ? Math.round((gpas.reduce((a, b) => a + b, 0) / gpas.length) * 100) / 100 : null,
      topGpa: gpas.length ? Math.round(Math.max(...gpas) * 100) / 100 : null,
      lowGpa: gpas.length ? Math.round(Math.min(...gpas) * 100) / 100 : null
    };
    const bySubject = cur.subjects.map(sub => {
      const points = [];
      for (const r of rows) {
        if (!r.data) continue;
        const m = (JSON.parse(r.data).marks || {})[sub.name] || {};
        const fin = gradeOf(cur, m);
        if (fin && m.th !== "NA") points.push(fin.point);
      }
      return { subject: sub.name, avg: points.length ? Math.round((points.reduce((a, b) => a + b, 0) / points.length) * 100) / 100 : null, count: points.length };
    });
    return res.json({ summary, students: list.sort((a, b) => (a.rank || 999) - (b.rank || 999)), bySubject });
  }

  const list = rows.map(r => {
    const data = r.data ? JSON.parse(r.data) : null;
    let att = null;
    if (data && data.attendance && data.attendance.total) {
      const p = Number(data.attendance.present), t = Number(data.attendance.total);
      if (t > 0) att = Math.round((p / t) * 1000) / 10;
    }
    return { id: r.id, name: r.name, roll: r.roll, section: r.section, entered: !!data, attendance: att };
  });
  res.json({
    summary: { type: "descriptive", total: list.length, entered: list.filter(x => x.entered).length },
    students: list.sort((a, b) => (a.roll || 999) - (b.roll || 999)),
    bySubject: []
  });
});

app.get("/api/attendance/:grade/:section/:date", auth, async (req, res) => {
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  const date = req.params.date;
  if (req.user.role !== "admin" && !(req.user.role === "grade_teacher" && await isGradeTeacherOf(req.user.id, grade, section))) {
    return res.status(403).json({ error: "Not your class" });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: "Invalid date" });
  const students = await db.all("SELECT id,name,roll FROM students WHERE active=1 AND (status IS NULL OR status='current') AND grade=? AND section=? ORDER BY roll,name", [grade, section]);
  const marks = {};
  for (const r of await db.all("SELECT student_id,status FROM attendance WHERE date=? AND student_id IN (SELECT id FROM students WHERE grade=? AND section=?)", [date, grade, section])) {
    marks[r.student_id] = r.status;
  }
  res.json({ date, students: students.map(s => ({ ...s, status: marks[s.id] || null })) });
});

app.put("/api/attendance/:grade/:section/:date", auth, gradeTeacherOrAdmin, async (req, res) => {
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  const date = req.params.date;
  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: "Invalid date" });
  const marks = (req.body && req.body.marks) || {};
  const inClass = new Set((await db.all("SELECT id FROM students WHERE active=1 AND grade=? AND section=?", [grade, section])).map(r => String(r.id)));
  let saved = 0;
  for (const sid of Object.keys(marks)) {
    if (!inClass.has(String(Number(sid)))) continue;
    const st = marks[sid];
    const before = await db.get("SELECT status FROM attendance WHERE student_id=? AND date=?", [Number(sid), date]);
    if (st === "leave") {
      await db.run("INSERT INTO attendance(student_id,date,status) VALUES(?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status)", [Number(sid), date, "leave"]); saved++;
    } else if (st === "present" || st === "absent" || st === "late") {
      await db.run("INSERT INTO attendance(student_id,date,status) VALUES(?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status)", [Number(sid), date, st]); saved++;
      if ((st === "absent" || st === "late") && (!before || before.status !== st)) {
        try {
          const gs = (await db.all("SELECT guardian_id FROM guardian_students WHERE student_id=?", [Number(sid)])).map(x => x.guardian_id);
          if (gs.length) {
            const nm = (await db.get("SELECT name FROM students WHERE id=?", [Number(sid)]) || {}).name || "Your child";
            await notifyUsers(gs, "attendance", `${nm} was marked ${st} today`, `Date: ${date}`, "#/gatt");
            await smsGuardiansOfStudent(Number(sid), `${await getSetting("school_name","School")}: ${nm} was marked ${st} on ${date}.`);
          }
        } catch {}
      }
    }
    else await db.run("DELETE FROM attendance WHERE student_id=? AND date=?", [Number(sid), date]);
  }
  await db.run("INSERT INTO school_days(date,grade,section) VALUES(?,?,?) ON DUPLICATE KEY UPDATE date=date", [date, grade, section]);
  res.json({ ok: true, saved });
});

app.get("/api/attendance-summary/:grade/:section", auth, async (req, res) => {
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  if (req.user.role !== "admin" && !(req.user.role === "grade_teacher" && await isGradeTeacherOf(req.user.id, grade, section))) {
    return res.status(403).json({ error: "Not your class" });
  }
  const from = req.query.from || "0000-01-01";
  const to = req.query.to || "9999-12-31";
  const students = await db.all("SELECT id,name,roll FROM students WHERE active=1 AND (status IS NULL OR status='current') AND grade=? AND section=? ORDER BY roll,name", [grade, section]);
  const totalDays = Number((await db.get("SELECT COUNT(DISTINCT date) c FROM attendance WHERE status IN ('present','absent','late') AND date>=? AND date<=? AND student_id IN (SELECT id FROM students WHERE grade=? AND section=?)", [from, to, grade, section])).c);
  let rows;
  if (!students.length) { rows = []; }
  else {
    const ids = students.map(s => s.id);
    const qs = ids.map(() => "?").join(",");
    const agg = await db.all(
      `SELECT student_id,
         SUM(status IN ('present','late')) AS present,
         SUM(status = 'absent') AS absent,
         SUM(status = 'leave') AS onleave
       FROM attendance WHERE date>=? AND date<=? AND student_id IN (${qs})
       GROUP BY student_id`,
      [from, to, ...ids]);
    const m = {};
    for (const a of agg) m[a.student_id] = { present: Number(a.present) || 0, absent: Number(a.absent) || 0, leave: Number(a.onleave) || 0 };
    rows = students.map(s => {
      const c = m[s.id] || { present: 0, absent: 0, leave: 0 };
      return { ...s, present: c.present, absent: c.absent, leave: c.leave, recorded: c.present + c.absent };
    });
  }
  res.json({ totalDays, students: rows });
});

app.post("/api/attendance-to-report/:grade/:section", auth, gradeTeacherOrAdmin, async (req, res) => {
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const { term, from, to } = req.body || {};
  if (!term) return res.status(400).json({ error: "Term required" });
  const f = from || "0000-01-01", t = to || "9999-12-31";
  const students = await db.all("SELECT id FROM students WHERE active=1 AND grade=? AND section=?", [grade, section]);
  const totalDays = Number((await db.get("SELECT COUNT(DISTINCT date) c FROM attendance WHERE status IN ('present','absent','late') AND date>=? AND date<=? AND student_id IN (SELECT id FROM students WHERE grade=? AND section=?)", [f, t, grade, section])).c);
  const now = new Date().toISOString();
  let updated = 0;
  for (const s of students) {
    const present = (await db.get("SELECT COUNT(*) c FROM attendance WHERE student_id=? AND date>=? AND date<=? AND status IN ('present','late')", [s.id, f, t])).c;
    const existing = await db.get("SELECT data FROM reports WHERE student_id=? AND term=?", [s.id, term]);
    const data = existing ? JSON.parse(existing.data) : {};
    data.attendance = { present: String(present), total: String(totalDays) };
    await db.run(`INSERT INTO reports(student_id,term,data,updated_at) VALUES(?,?,?,?)
      ON DUPLICATE KEY UPDATE data=VALUES(data), updated_at=VALUES(updated_at)`, [s.id, term, JSON.stringify(data), now]);
    updated++;
  }
  res.json({ ok: true, updated, totalDays });
});

function ecaManageOnly(req, res, next) {
  if (!canManageEca(req.user)) return res.status(403).json({ error: "ECA incharge or admin only" });
  next();
}

app.get("/api/eca/activities", auth, async (req, res) => {
  let acts;
  if (req.user.role === "eca_instructor") {
    acts = await db.all(`SELECT a.* FROM eca_activities a JOIN eca_instructors i ON i.activity_id=a.id WHERE i.user_id=? ORDER BY a.name`, [req.user.id]);
  } else if (canManageEca(req.user) || req.user.role === "grade_teacher") {
    acts = await db.all("SELECT * FROM eca_activities ORDER BY name", []);
  } else {
    return res.status(403).json({ error: "Not allowed" });
  }
  if (!acts.length) return res.json([]);
  const ids = acts.map(a => a.id), ph = ids.map(() => "?").join(",");
  const [counts, instr] = await Promise.all([
    db.all(`SELECT activity_id, COUNT(*) c FROM eca_enrollment WHERE activity_id IN (${ph}) GROUP BY activity_id`, ids),
    db.all(`SELECT i.activity_id, u.id, u.name, u.email FROM eca_instructors i JOIN users u ON u.id=i.user_id WHERE i.activity_id IN (${ph}) ORDER BY u.name`, ids)
  ]);
  const cMap = {}, iMap = {};
  for (const r of counts) cMap[r.activity_id] = Number(r.c);
  for (const r of instr) (iMap[r.activity_id] = iMap[r.activity_id] || []).push({ id: r.id, name: r.name, email: r.email });
  res.json(acts.map(a => ({ ...a, students: cMap[a.id] || 0, instructors: iMap[a.id] || [] })));
});

app.post("/api/eca/activities", auth, ecaManageOnly, async (req, res) => {
  const { name, description } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: "Activity name required" });
  const r = await db.run("INSERT INTO eca_activities(name,description,created_at) VALUES(?,?,?)", [name.trim(), (description || "").trim(), new Date().toISOString()]);
  res.json({ id: Number(r.lastInsertRowid) });
});

app.delete("/api/eca/activities/:id", auth, ecaManageOnly, async (req, res) => {
  const id = Number(req.params.id);
  await db.run("DELETE FROM eca_activities WHERE id=?", [id]);
  await db.run("DELETE FROM eca_instructors WHERE activity_id=?", [id]);
  await db.run("DELETE FROM eca_enrollment WHERE activity_id=?", [id]);
  await db.run("DELETE FROM eca_attendance WHERE activity_id=?", [id]);
  res.json({ ok: true });
});

app.get("/api/eca/activities/:id", auth, async (req, res) => {
  const id = Number(req.params.id);
  const isGT = req.user.role === "grade_teacher";
  if (!isGT && !await canAccessActivity(req.user, id)) return res.status(403).json({ error: "Not your activity" });
  const act = await db.get("SELECT * FROM eca_activities WHERE id=?", [id]);
  if (!act) return res.status(404).json({ error: "Activity not found" });
  const instructors = await db.all(`SELECT u.id,u.name,u.email FROM eca_instructors i JOIN users u ON u.id=i.user_id WHERE i.activity_id=?`, [id]);
  let students = await db.all(`SELECT e.id AS enroll_id, e.grade_val, e.remarks, s.id, s.name, s.grade, s.section, s.roll
    FROM eca_enrollment e JOIN students s ON s.id=e.student_id WHERE e.activity_id=? AND s.active=1 ORDER BY s.grade, s.section, s.roll, s.name`, [id]);
  if (isGT) {
    const mine = new Set((await classesForTeacher(req.user.id)).map(c => c.grade + "|" + (c.section || "")));
    students = students.filter(st => mine.has(st.grade + "|" + (st.section || "")));
  }
  res.json({ activity: act, instructors, students, canManage: canManageEca(req.user) });
});

// ECA incharge/instructors can view student lists (read-only) to enroll them
app.get("/api/eca/students", auth, async (req, res) => {
  if (!await canAccessActivity(req.user, req.query.activity || 0) && !canManageEca(req.user) && req.user.role !== "eca_instructor") {
    return res.status(403).json({ error: "Not allowed" });
  }
  const grade = req.query.grade;
  let sql = "SELECT id,name,grade,section,roll FROM students WHERE active=1 AND (status IS NULL OR status='current')";
  const params = [];
  if (grade) { sql += " AND grade=?"; params.push(Number(grade)); }
  sql += " ORDER BY grade, section, roll, name";
  res.json(await db.all(sql, params));
});

app.post("/api/eca/activities/:id/instructors", auth, ecaManageOnly, async (req, res) => {
  const id = Number(req.params.id);
  const { name, email, password, userId } = req.body || {};
  let uid = userId ? Number(userId) : null;
  if (!uid) {
    if (!name || !email || !password) return res.status(400).json({ error: "Name, email and password required" });
    try {
      const r = await db.run("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'eca_instructor')", [name.trim(), email.trim().toLowerCase(), makePassword(password)]);
      uid = Number(r.lastInsertRowid);
    } catch { return res.status(400).json({ error: "Email already exists" }); }
  }
  try { await db.run("INSERT INTO eca_instructors(activity_id,user_id) VALUES(?,?)", [id, uid]); } catch {}
  res.json({ id: uid });
});

app.delete("/api/eca/activities/:id/instructors/:userId", auth, ecaManageOnly, async (req, res) => {
  const id = Number(req.params.id), uid = Number(req.params.userId);
  await db.run("DELETE FROM eca_instructors WHERE activity_id=? AND user_id=?", [id, uid]);
  const remaining = (await db.get("SELECT COUNT(*) c FROM eca_instructors WHERE user_id=?", [uid])).c;
  if (remaining === 0) await db.run("DELETE FROM users WHERE id=? AND role='eca_instructor'", [uid]);
  res.json({ ok: true });
});

app.post("/api/eca/activities/:id/enroll", auth, async (req, res) => {
  const id = Number(req.params.id);
  if (!await canAccessActivity(req.user, id)) return res.status(403).json({ error: "Not your activity" });
  const ids = (req.body && req.body.studentIds) || [];
  
  let n = 0;
  for (const sid of ids) { await db.run("INSERT INTO eca_enrollment(activity_id,student_id) VALUES(?,?) ON DUPLICATE KEY UPDATE id=id", [id, Number(sid)]); n++; }
  res.json({ enrolled: n });
});

app.delete("/api/eca/activities/:id/enroll/:studentId", auth, async (req, res) => {
  const id = Number(req.params.id);
  if (!await canAccessActivity(req.user, id)) return res.status(403).json({ error: "Not your activity" });
  await db.run("DELETE FROM eca_enrollment WHERE activity_id=? AND student_id=?", [id, Number(req.params.studentId)]);
  res.json({ ok: true });
});

app.put("/api/eca/activities/:id/grade/:studentId", auth, async (req, res) => {
  const id = Number(req.params.id);
  if (!await canAccessActivity(req.user, id)) return res.status(403).json({ error: "Not your activity" });
  const { grade_val, remarks } = req.body || {};
  await db.run("UPDATE eca_enrollment SET grade_val=?, remarks=? WHERE activity_id=? AND student_id=?", [(grade_val || "").trim(), (remarks || "").trim(), id, Number(req.params.studentId)]);
  res.json({ ok: true });
});

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
app.get("/api/eca/activities/:id/attendance/:date", auth, async (req, res) => {
  const id = Number(req.params.id);
  if (!await canAccessActivity(req.user, id)) return res.status(403).json({ error: "Not your activity" });
  const date = req.params.date;
  if (!ISO_DATE.test(date)) return res.status(400).json({ error: "Invalid date" });
  const students = await db.all(`SELECT s.id,s.name,s.grade,s.section,s.roll FROM eca_enrollment e JOIN students s ON s.id=e.student_id
    WHERE e.activity_id=? AND s.active=1 ORDER BY s.grade,s.section,s.roll,s.name`, [id]);
  const marks = {};
  for (const r of await db.all("SELECT student_id,status FROM eca_attendance WHERE activity_id=? AND date=?", [id, date])) marks[r.student_id] = r.status;
  res.json({ date, students: students.map(s => ({ ...s, status: marks[s.id] || null })) });
});

app.put("/api/eca/activities/:id/attendance/:date", auth, async (req, res) => {
  const id = Number(req.params.id);
  if (!await canAccessActivity(req.user, id)) return res.status(403).json({ error: "Not your activity" });
  const date = req.params.date;
  if (!ISO_DATE.test(date)) return res.status(400).json({ error: "Invalid date" });
  const marks = (req.body && req.body.marks) || {};
  const enrolled = new Set((await db.all("SELECT student_id FROM eca_enrollment WHERE activity_id=?", [id])).map(r => String(r.student_id)));
  let n = 0;
  for (const sid of Object.keys(marks)) {
    if (!enrolled.has(String(Number(sid)))) continue;
    const st = marks[sid];
    if (st === "present" || st === "absent") { await db.run("INSERT INTO eca_attendance(activity_id,student_id,date,status) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status)", [id, Number(sid), date, st]); n++; }
    else await db.run("DELETE FROM eca_attendance WHERE activity_id=? AND student_id=? AND date=?", [id, Number(sid), date]);
  }
  res.json({ ok: true, saved: n });
});

app.get("/api/exams", auth, async (req, res) => {
  if (req.user.role === "guardian") {
    const grades = [...new Set(await Promise.all((await guardianChildIds(req.user.id)).map(async id => {
      const st = await db.get("SELECT grade FROM students WHERE id=?", [id]); return st ? st.grade : -1;
    })))];
    if (!grades.length) return res.json([]);
    const ph = grades.map(() => "?").join(",");
    const rows = await db.all(`SELECT e.*, (SELECT COUNT(*) FROM exam_rows r WHERE r.exam_id=e.id AND r.grade IN (${ph})) AS papers
      FROM exams e WHERE EXISTS (SELECT 1 FROM exam_rows r WHERE r.exam_id=e.id AND r.grade IN (${ph})) ORDER BY e.created_at DESC`, [...grades, ...grades]);
    return res.json(rows);
  }
  if (req.user.role === "student") {
    const s = await db.get("SELECT grade FROM students WHERE id=?", [req.user.student_id]);
    const g = s ? s.grade : -1;
    const rows = await db.all(`SELECT e.*, (SELECT COUNT(*) FROM exam_rows r WHERE r.exam_id=e.id AND r.grade=?) AS papers
      FROM exams e WHERE EXISTS (SELECT 1 FROM exam_rows r WHERE r.exam_id=e.id AND r.grade=?) ORDER BY e.created_at DESC`, [g, g]);
    return res.json(rows);
  }
  const rows = await db.all(`SELECT e.*, (SELECT COUNT(*) FROM exam_rows r WHERE r.exam_id=e.id) AS papers
    FROM exams e ORDER BY e.created_at DESC`, []);
  res.json(rows);
});
app.post("/api/exams", auth, adminOnly, async (req, res) => {
  const { name, term } = req.body || {};
  if (!name) return res.status(400).json({ error: "Exam name required" });
  const r = await db.run("INSERT INTO exams(name,term,created_at) VALUES(?,?,?)", [name.trim(), (term || "").trim(), new Date().toISOString()]);
  res.json({ id: Number(r.lastInsertRowid) });
});
app.delete("/api/exams/:id", auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  await db.run("DELETE FROM exams WHERE id=?", [id]);
  await db.run("DELETE FROM exam_rows WHERE exam_id=?", [id]);
  res.json({ ok: true });
});
app.get("/api/exams/:id", auth, async (req, res) => {
  const id = Number(req.params.id);
  const exam = await db.get("SELECT * FROM exams WHERE id=?", [id]);
  if (!exam) return res.status(404).json({ error: "Not found" });
  let rows;
  if (req.user.role === "guardian") {
    const grades = [...new Set(await Promise.all((await guardianChildIds(req.user.id)).map(async cid => {
      const st = await db.get("SELECT grade FROM students WHERE id=?", [cid]); return st ? st.grade : -1;
    })))];
    const ph = grades.map(() => "?").join(",") || "-1";
    rows = await db.all(`SELECT * FROM exam_rows WHERE exam_id=? AND grade IN (${ph}) ORDER BY grade, date, start_time, sort`, [id, ...grades]);
  } else if (req.user.role === "student") {
    const s = await db.get("SELECT grade FROM students WHERE id=?", [req.user.student_id]);
    const g = s ? s.grade : -1;
    rows = await db.all("SELECT * FROM exam_rows WHERE exam_id=? AND grade=? ORDER BY date, start_time, sort", [id, g]);
  } else {
    rows = await db.all("SELECT * FROM exam_rows WHERE exam_id=? ORDER BY grade, date, start_time, sort", [id]);
  }
  res.json({ exam, rows });
});
app.put("/api/exams/:id/rows", auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!await db.get("SELECT id FROM exams WHERE id=?", [id])) return res.status(404).json({ error: "Not found" });
  const rows = (req.body && req.body.rows) || [];
  const problems = [];
  rows.forEach((r, i) => {
    const n = i + 1, g = Number(r.grade);
    if (!g || g < 1 || g > 12) problems.push(`row ${n}: choose a grade`);
    if (!String(r.subject || "").trim()) problems.push(`row ${n}: enter the subject`);
    if (!validDay(String(r.date || "").trim())) problems.push(`row ${n}: choose a date`);
    if (r.start_time && r.end_time && r.end_time <= r.start_time) problems.push(`row ${n}: end time must be after start time`);
  });
  if (problems.length) return res.status(400).json({ error: "Please fix: " + problems.join("; ") });
  await db.run("DELETE FROM exam_rows WHERE exam_id=?", [id]);
  
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    await db.run("INSERT INTO exam_rows(exam_id,grade,subject,date,start_time,end_time,sort) VALUES(?,?,?,?,?,?,?)", [id, r.grade ? Number(r.grade) : null, (r.subject || "").trim(), (r.date || "").trim(), (r.start_time || "").trim(), (r.end_time || "").trim(), i]);
  }
  res.json({ ok: true, saved: rows.length });
});

app.get("/api/homework", auth, async (req, res) => {
  const { grade, section, subject } = req.query;
  let sql = "SELECT h.*, u.name AS author FROM homework h LEFT JOIN users u ON u.id=h.created_by WHERE 1=1";
  const params = [];
  if (grade) { sql += " AND h.grade=?"; params.push(Number(grade)); }
  if (section) { sql += " AND h.section=?"; params.push(String(section).toUpperCase()); }
  if (subject) { sql += " AND h.subject=?"; params.push(subject); }
  if (req.user.role === "grade_teacher" || req.user.role === "subject_teacher") {
    const mine = req.user.role === "grade_teacher"
      ? (await classesForTeacher(req.user.id)).map(c => [c.grade, c.section || ""])
      : [...new Map((await subjectsForTeacher(req.user.id)).map(x => [x.grade + "|" + (x.section || ""), [x.grade, x.section || ""]])).values()];
    if (!mine.length) return res.json([]);
    sql += " AND (" + mine.map(() => "(h.grade=? AND (h.section='' OR h.section=?))").join(" OR ") + ")";
    mine.forEach(([g, sec]) => params.push(Number(g), String(sec)));
  } else if (req.user.role !== "admin") {
    return res.status(403).json({ error: "Not allowed" });
  }
  sql += " ORDER BY (h.due_date='') ASC, h.due_date ASC, h.created_at DESC";
  res.json(await db.all(sql, params));
});
app.post("/api/homework", auth, async (req, res) => {
  if (!["admin", "grade_teacher", "subject_teacher"].includes(req.user.role)) return res.status(403).json({ error: "Not allowed" });
  const { grade, section, subject, title, details, due_date } = req.body || {};
  if (!grade || !title || !String(title).trim()) return res.status(400).json({ error: "Grade and title required" });
  if (due_date && !validDay(String(due_date))) return res.status(400).json({ error: "Invalid due date" });
  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, Number(grade), section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  if (req.user.role === "subject_teacher" && !await teacherCanEditSubject(req.user.id, Number(grade), section, subject)) {
    return res.status(403).json({ error: "You can only post homework for your assigned subjects" });
  }
  const r = await db.run("INSERT INTO homework(grade,section,subject,title,details,due_date,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)", [Number(grade), (section || "").trim().toUpperCase(), (subject || "").trim(), title.trim(), (details || "").trim(), (due_date || "").trim(), req.user.id, new Date().toISOString()]);
  try {
    const aud = await audienceForStudents(await studentsOf(Number(grade), (section || "").trim()));
    await notifyUsers(aud, "homework",
      `Homework: ${title.trim()}${subject ? " · " + String(subject).trim() : ""}`,
      `Grade ${grade}${section ? " – " + String(section).trim().toUpperCase() : ""}${due_date ? " · due " + due_date : ""}`, "#/homework");
  } catch {}
  res.json({ id: Number(r.lastInsertRowid) });
});
app.delete("/api/homework/:id", auth, async (req, res) => {
  const hw = await db.get("SELECT * FROM homework WHERE id=?", [Number(req.params.id)]);
  if (!hw) return res.json({ ok: true });
  const owner = hw.created_by === req.user.id;
  if (req.user.role !== "admin" && !owner) {
    if (!(req.user.role === "grade_teacher" && await isGradeTeacherOf(req.user.id, hw.grade, hw.section))) {
      return res.status(403).json({ error: "Not allowed" });
    }
  }
  await db.run("DELETE FROM homework WHERE id=?", [Number(req.params.id)]);
  res.json({ ok: true });
});

// Notice audience: grade NULL = whole school; grade set + section empty = that
// whole grade (admin); grade + section = that one class (grade teacher).
// Returns null for "everything" (admin) or a list of [grade, section] classes.
async function noticeClassesFor(user) {
  if (user.role === "admin") return null;
  if (user.role === "student") {
    const s = await db.get("SELECT grade, section FROM students WHERE id=?", [user.student_id]);
    return s ? [[s.grade, s.section || ""]] : [];
  }
  if (user.role === "guardian") {
    const ids = await guardianChildIds(user.id);
    if (!ids.length) return [];
    const rows = await db.all(`SELECT DISTINCT grade, section FROM students WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
    return rows.map(r => [r.grade, r.section || ""]);
  }
  if (user.role === "grade_teacher") return (await classesForTeacher(user.id)).map(c => [c.grade, c.section || ""]);
  if (user.role === "subject_teacher") {
    const seen = {};
    for (const x of await subjectsForTeacher(user.id)) seen[x.grade + "|" + (x.section || "")] = [x.grade, x.section || ""];
    return Object.values(seen);
  }
  return [];
}
async function noticesFor(user, limit) {
  const classes = await noticeClassesFor(user);
  let where = "1=1", params = [];
  if (classes) {
    const parts = ["n.grade IS NULL", "n.created_by=?"]; params.push(user.id);
    for (const [g, sec] of classes) { parts.push("(n.grade=? AND (n.section IS NULL OR n.section='' OR n.section=?))"); params.push(Number(g), String(sec)); }
    where = "(" + parts.join(" OR ") + ")";
  }
  return await db.all(`SELECT n.*, u.name AS author FROM notices n LEFT JOIN users u ON u.id=n.created_by
    WHERE ${where} ORDER BY n.pinned DESC, n.created_at DESC${limit ? " LIMIT " + Number(limit) : ""}`, params);
}

app.get("/api/notices", auth, async (req, res) => {
  res.json(await noticesFor(req.user));
});
app.post("/api/notices", auth, async (req, res) => {
  if (!["admin", "grade_teacher"].includes(req.user.role)) return res.status(403).json({ error: "Not allowed" });
  const { title, body, pinned } = req.body || {};
  let grade = req.body && req.body.grade ? Number(req.body.grade) : null;
  let section = null;
  if (!title || !String(title).trim()) return res.status(400).json({ error: "Title required" });
  if (req.user.role === "grade_teacher") {
    // Grade teachers post to their own class only.
    section = String((req.body && req.body.section) || "").toUpperCase();
    if (!grade) {
      const mine = await classesForTeacher(req.user.id);
      if (mine.length === 1) { grade = Number(mine[0].grade); section = String(mine[0].section || "").toUpperCase(); }
      else return res.status(400).json({ error: "Choose which of your classes this notice is for" });
    }
    if (!await isGradeTeacherOf(req.user.id, grade, section)) return res.status(403).json({ error: "You can only post notices to your own class" });
  }
  const r = await db.run("INSERT INTO notices(title,body,grade,section,pinned,created_by,created_at) VALUES(?,?,?,?,?,?,?)", [String(title).trim(), (body || "").trim(), grade, section, pinned ? 1 : 0, req.user.id, new Date().toISOString()]);
  try {
    let audience;
    if (grade && section !== null) {
      audience = await audienceForStudents(await studentsOf(grade, section));
    } else if (grade) {
      audience = await audienceForStudents(await studentsOf(Number(grade), ""));
      audience = audience.concat((await db.all("SELECT DISTINCT grade_teacher_id AS id FROM classes WHERE grade=? AND grade_teacher_id IS NOT NULL", [Number(grade)])).map(x => x.id));
    } else {
      audience = (await db.all("SELECT id FROM users", [])).map(x => x.id);
    }
    await notifyUsers(audience.filter(id => id !== req.user.id), "notice",
      (grade ? `Grade ${grade} notice: ` : "Notice: ") + title.trim(), (body || "").trim().slice(0, 120), "#/notices");
  } catch {}
  res.json({ id: Number(r.lastInsertRowid) });
});
app.delete("/api/notices/:id", auth, async (req, res) => {
  const n = await db.get("SELECT * FROM notices WHERE id=?", [Number(req.params.id)]);
  if (!n) return res.json({ ok: true });
  if (req.user.role !== "admin" && n.created_by !== req.user.id) return res.status(403).json({ error: "Not allowed" });
  await db.run("DELETE FROM notices WHERE id=?", [Number(req.params.id)]);
  res.json({ ok: true });
});

app.get("/api/timetable/:grade/:section", auth, async (req, res) => {
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  const rows = await db.all("SELECT * FROM timetable WHERE grade=? AND section=? ORDER BY day, period", [grade, section]);
  res.json(rows);
});
app.put("/api/timetable/:grade/:section", auth, gradeTeacherOrAdmin, async (req, res) => {
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  if (req.user.role === "grade_teacher" && !await isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const cells = (req.body && req.body.cells) || [];
  await db.run("DELETE FROM timetable WHERE grade=? AND section=?", [grade, section]);
  
  let n = 0;
  for (const c of cells) {
    if (!c.subject && !c.teacher) continue;
    await db.run("INSERT INTO timetable(grade,section,day,period,subject,teacher) VALUES(?,?,?,?,?,?)", [grade, section, Number(c.day), Number(c.period), (c.subject || "").trim(), (c.teacher || "").trim()]);
    n++;
  }
  res.json({ ok: true, saved: n });
});
app.get("/api/my/timetable", auth, studentOnly, async (req, res) => {
  const s = await db.get("SELECT grade,section FROM students WHERE id=?", [req.user.student_id]);
  if (!s) return res.json({ rows: [], grade: null, section: null });
  const rows = await db.all("SELECT * FROM timetable WHERE grade=? AND section=? ORDER BY day, period", [s.grade, s.section || ""]);
  res.json({ rows, grade: s.grade, section: s.section });
});

app.get("/api/teacher/classes", auth, async (req, res) => {
  const seen = {};
  if (req.user.role === "grade_teacher" || req.user.role === "admin") {
    for (const c of await classesForTeacher(req.user.id)) seen[c.grade + "|" + c.section] = { grade: c.grade, section: c.section, subjects: [] };
  }
  for (const s of await subjectsForTeacher(req.user.id)) {
    const k = s.grade + "|" + (s.section || "");
    if (!seen[k]) seen[k] = { grade: s.grade, section: s.section || "", subjects: [] };
    seen[k].subjects.push(s.subject);
  }
  res.json(Object.values(seen));
});

app.put("/api/timetable/my-schedule", auth, async (req, res) => {
  if (req.user.role !== "subject_teacher") return res.status(403).json({ error: "Subject teachers only" });
  const teacherName = req.user.name;
  const allowed = new Set((await subjectsForTeacher(req.user.id)).map(s => s.grade + "|" + (s.section || "") + "|" + s.subject));
  const cells = (req.body && req.body.cells) || [];
  const conflicts = [];
  const slotSeen = {};
  const valid = [];
  for (const c of cells) {
    const grade = Number(c.grade), section = String(c.section || "").toUpperCase();
    const day = Number(c.day), period = Number(c.period), subject = (c.subject || "").trim();
    if (!subject) continue;
    if (!allowed.has(grade + "|" + section + "|" + subject)) { conflicts.push(`Not your subject: ${subject}`); continue; }
    const slot = day + "-" + period;
    if (slotSeen[slot]) { conflicts.push(`You picked two classes on ${WEEKDAY_NAMES[day]} period ${period}`); continue; }
    slotSeen[slot] = true;
    valid.push({ grade, section, day, period, subject });
  }
  await db.run("DELETE FROM timetable WHERE teacher=?", [teacherName]);
  
  let saved = 0;
  for (const c of valid) {
    const existing = await db.get("SELECT * FROM timetable WHERE grade=? AND section=? AND day=? AND period=?", [c.grade, c.section, c.day, c.period]);
    if (existing && existing.teacher !== teacherName) {
      conflicts.push(`Grade ${c.grade}${c.section ? " " + c.section : ""} ${WEEKDAY_NAMES[c.day]} period ${c.period} is already taken by ${existing.subject}`);
      continue;
    }
    await db.run("INSERT INTO timetable(grade,section,day,period,subject,teacher) VALUES(?,?,?,?,?,?)", [c.grade, c.section, c.day, c.period, c.subject, teacherName]);
    saved++;
  }
  res.json({ ok: true, saved, conflicts });
});

app.put("/api/timetable/mine/:grade/:section", auth, async (req, res) => {
  if (req.user.role !== "subject_teacher") return res.status(403).json({ error: "Subject teachers only" });
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  const mySubjects = new Set((await subjectsForTeacher(req.user.id))
    .filter(s => s.grade === grade && (s.section || "") === section).map(s => s.subject));
  if (!mySubjects.size) return res.status(403).json({ error: "You are not assigned to this class" });
  const teacherName = req.user.name;
  const cells = (req.body && req.body.cells) || [];
  const conflicts = [];
  const toSet = [];
  for (const c of cells) {
    const day = Number(c.day), period = Number(c.period);
    const subject = (c.subject || "").trim();
    const existing = await db.get("SELECT * FROM timetable WHERE grade=? AND section=? AND day=? AND period=?", [grade, section, day, period]);
    if (!subject) {
      if (existing && existing.teacher === teacherName && mySubjects.has(existing.subject)) toSet.push({ day, period, clear: true });
      continue;
    }
    if (!mySubjects.has(subject)) { conflicts.push(`You cannot place "${subject}" (not your subject)`); continue; }
    if (existing && !(existing.teacher === teacherName || mySubjects.has(existing.subject))) {
      conflicts.push(`${WEEKDAY_NAMES[day]} period ${period} is already taken by ${existing.subject}`); continue;
    }
    const clash = await db.get("SELECT grade,section FROM timetable WHERE teacher=? AND day=? AND period=? AND NOT (grade=? AND section=?)", [teacherName, day, period, grade, section]);
    if (clash) { conflicts.push(`You are already teaching Grade ${clash.grade}${clash.section ? " " + clash.section : ""} on ${WEEKDAY_NAMES[day]} period ${period}`); continue; }
    toSet.push({ day, period, subject });
  }
  if (conflicts.length) return res.status(409).json({ error: conflicts.join("; ") });
  
  
  let n = 0;
  for (const c of toSet) {
    if (c.clear) await db.run("DELETE FROM timetable WHERE grade=? AND section=? AND day=? AND period=?", [grade, section, c.day, c.period]);
    else { await db.run("INSERT INTO timetable(grade,section,day,period,subject,teacher) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE subject=VALUES(subject), teacher=VALUES(teacher)", [grade, section, c.day, c.period, c.subject, teacherName]); n++; }
  }
  res.json({ ok: true, saved: n });
});

app.get("/api/my-routine", auth, async (req, res) => {
  if (req.user.role !== "subject_teacher") return res.status(403).json({ error: "Subject teachers only" });
  const mine = await subjectsForTeacher(req.user.id);
  const classes = [];
  const seen = {};
  for (const s of mine) {
    const k = s.grade + "|" + (s.section || "");
    if (!seen[k]) { seen[k] = { grade: s.grade, section: s.section || "", subjects: [] }; classes.push(seen[k]); }
    seen[k].subjects.push(s.subject);
  }
  const slots = (await db.all("SELECT grade,section,day,period,subject FROM timetable WHERE teacher=? ORDER BY day,period", [req.user.name]))
    .filter(r => mine.some(s => s.grade === r.grade && (s.section || "") === (r.section || "") && s.subject === r.subject));
  res.json({ classes, slots });
});

app.put("/api/timetable/mine-all", auth, async (req, res) => {
  if (req.user.role !== "subject_teacher") return res.status(403).json({ error: "Subject teachers only" });
  const teacherName = req.user.name;
  const mine = await subjectsForTeacher(req.user.id);
  const allowed = new Set(mine.map(s => s.grade + "|" + (s.section || "") + "|" + s.subject));
  const cells = (req.body && req.body.cells) || [];
  const seen = {};
  for (const c of cells) {
    const grade = Number(c.grade), section = String(c.section || "").toUpperCase();
    const key = grade + "|" + section + "|" + (c.subject || "");
    if (!allowed.has(key)) return res.status(403).json({ error: "You are not assigned to teach that subject in that class" });
    const slot = c.day + "-" + c.period;
    if (seen[slot]) return res.status(409).json({ error: `${WEEKDAY_NAMES[Number(c.day)]} period ${c.period} is set twice — you can only be in one class at a time` });
    seen[slot] = true;
    const existing = await db.get("SELECT * FROM timetable WHERE grade=? AND section=? AND day=? AND period=?", [grade, section, Number(c.day), Number(c.period)]);
    if (existing && existing.teacher !== teacherName) {
      return res.status(409).json({ error: `Grade ${grade}${section ? " " + section : ""} ${WEEKDAY_NAMES[Number(c.day)]} period ${c.period} is already taken by ${existing.subject}` });
    }
  }
  // remove this teacher's own existing slots (only their assigned class-subjects)
  
  for (const s of mine) await db.run("DELETE FROM timetable WHERE grade=? AND section=? AND subject=? AND teacher=?", [s.grade, s.section || "", s.subject, teacherName]);
  // insert the new routine
  
  let n = 0;
  for (const c of cells) {
    if (!c.subject) continue;
    await db.run("INSERT INTO timetable(grade,section,day,period,subject,teacher) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE subject=VALUES(subject), teacher=VALUES(teacher)", [Number(c.grade), String(c.section || "").toUpperCase(), Number(c.day), Number(c.period), c.subject, teacherName]);
    n++;
  }
  res.json({ ok: true, saved: n });
});

app.get("/api/today", auth, async (req, res) => {
  const today = schoolDate();
  const mmdd = today.slice(5);
  const weekAhead = schoolDate(7);
  const jsDay = weekdayOf(today);
  const ttDay = jsDay >= 1 && jsDay <= 5 ? jsDay - 1 : null;

  const out = { date: today, weekday: ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][jsDay], isSchoolDay: ttDay !== null };

  if (req.user.role === "student") {
    const s = await db.get("SELECT * FROM students WHERE id=?", [req.user.student_id]);
    if (!s) return res.json(out);
    [out.periods, out.homeworkDue, out.examsSoon, out.notices] = await Promise.all([
      ttDay === null ? [] : db.all("SELECT period,subject,teacher FROM timetable WHERE grade=? AND section=? AND day=? ORDER BY period", [s.grade, s.section || "", ttDay]),
      db.all(`SELECT title,subject,due_date FROM homework WHERE grade=? AND (section='' OR section=?) AND due_date>=? AND due_date<=? ORDER BY due_date`, [s.grade, s.section || "", today, weekAhead]),
      db.all(`SELECT r.date, r.subject, r.start_time, e.name FROM exam_rows r JOIN exams e ON e.id=r.exam_id
      WHERE r.grade=? AND r.date>=? AND r.date<=? ORDER BY r.date, r.start_time`, [s.grade, today, weekAhead]),
      noticesFor(req.user, 4)
    ]);
    return res.json(out);
  }

  if (req.user.role === "subject_teacher") {
    if (ttDay !== null) {
      out.periods = await db.all("SELECT period,subject,grade,section FROM timetable WHERE teacher=? AND day=? ORDER BY period", [req.user.name, ttDay]);
    } else out.periods = [];
    out.notices = await noticesFor(req.user, 4);
    return res.json(out);
  }

  if (req.user.role === "eca_incharge" || req.user.role === "eca_instructor") {
    out.notices = await noticesFor(req.user, 4);
    return res.json(out);
  }

  // admin and grade teacher
  let classes = null;
  if (req.user.role === "grade_teacher") classes = await classesForTeacher(req.user.id);

  let bSql = "SELECT name,grade,section,dob FROM students WHERE active=1 AND (status IS NULL OR status='current') AND dob LIKE ?";
  const bParams = ["%-" + mmdd];
  if (classes) {
    if (!classes.length) { out.birthdays = []; }
    else {
      bSql += " AND (" + classes.map(() => "(grade=? AND section=?)").join(" OR ") + ")";
      classes.forEach(c => bParams.push(c.grade, c.section));
    }
  }
  const classListP = classes ? Promise.resolve(classes) : db.all("SELECT grade,section FROM classes ORDER BY grade,section", []);
  const [birthdays, classList, totals, marks, examsSoon, homeworkDue, notices] = await Promise.all([
    out.birthdays === undefined ? db.all(bSql, bParams) : out.birthdays,
    classListP,
    // per-class totals / marked / absent in 2 grouped queries instead of 3 per class
    db.all("SELECT grade, section, COUNT(*) n FROM students WHERE active=1 AND (status IS NULL OR status='current') GROUP BY grade, section", []),
    db.all(`SELECT s.grade, s.section, COUNT(*) marked, SUM(a.status='absent') absent FROM attendance a JOIN students s ON s.id=a.student_id
      WHERE a.date=? GROUP BY s.grade, s.section`, [today]),
    db.all(`SELECT r.date, r.grade, r.subject, e.name FROM exam_rows r JOIN exams e ON e.id=r.exam_id
    WHERE r.date>=? AND r.date<=? ORDER BY r.date LIMIT 8`, [today, weekAhead]),
    db.all(`SELECT title, grade, section, due_date FROM homework WHERE due_date>=? AND due_date<=? ORDER BY due_date LIMIT 8`, [today, weekAhead]),
    noticesFor(req.user, 4)
  ]);
  out.birthdays = birthdays;
  const key = (g, s) => g + "|" + (s || "");
  const tMap = {}, mMap = {};
  for (const r of totals) tMap[key(r.grade, r.section)] = Number(r.n);
  for (const r of marks) mMap[key(r.grade, r.section)] = { marked: Number(r.marked), absent: Number(r.absent || 0) };
  out.attendanceToday = classList.map(c => {
    const k = key(c.grade, c.section), m = mMap[k] || { marked: 0, absent: 0 };
    return { grade: c.grade, section: c.section, total: tMap[k] || 0, marked: m.marked, absent: m.absent, taken: m.marked > 0 };
  });
  out.examsSoon = examsSoon;
  out.homeworkDue = homeworkDue;
  out.notices = notices;
  res.json(out);
});

app.get("/api/stats", auth, async (req, res) => {
  if (req.user.role !== "admin" && req.user.role !== "grade_teacher") return res.status(403).json({ error: "Not allowed" });
  if (req.user.role === "grade_teacher") {
    const classes = await classesForTeacher(req.user.id);
    let students = 0, reports = 0;
    const byGrade = [];
    const [counts, term] = await Promise.all([
      Promise.all(classes.map(c => Promise.all([
        db.get("SELECT COUNT(*) n FROM students WHERE active=1 AND grade=? AND section=?", [c.grade, c.section]),
        db.get(`SELECT COUNT(*) n FROM reports r JOIN students s ON s.id=r.student_id
        WHERE s.grade=? AND s.section=?`, [c.grade, c.section])
      ]))),
      getSetting("current_term")
    ]);
    classes.forEach((c, i) => {
      const cnt = counts[i][0].n;
      students += cnt;
      byGrade.push({ grade: c.grade, section: c.section, c: cnt });
      reports += counts[i][1].n;
    });
    return res.json({ students, reports, byGrade, classCount: classes.length, teacherCount: 0, term: term || "", myClasses: classes });
  }
  const term = await getSetting("current_term") || "";
  const [st, rp, byGrade, cc, tc, et, recent] = await Promise.all([
    db.get("SELECT COUNT(*) c FROM students WHERE active=1", []),
    db.get("SELECT COUNT(*) c FROM reports", []),
    db.all("SELECT grade, COUNT(*) c FROM students WHERE active=1 GROUP BY grade ORDER BY grade", []),
    db.get("SELECT COUNT(*) c FROM classes", []),
    db.get("SELECT COUNT(*) c FROM users WHERE role IN ('grade_teacher','subject_teacher')", []),
    db.get("SELECT COUNT(*) c FROM reports WHERE term=?", [term]),
    db.all(`SELECT s.name, s.grade, s.section, r.term, r.updated_at
    FROM reports r JOIN students s ON s.id=r.student_id WHERE s.active=1
    ORDER BY r.updated_at DESC LIMIT 6`, [])
  ]);
  const students = st.c, reports = rp.c, classCount = cc.c, teacherCount = tc.c, enteredThisTerm = et.c;
  res.json({ students, reports, byGrade, classCount, teacherCount, term, enteredThisTerm, recent });
});

app.get(/^\/(?!api\/).*/, async (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use((err, req, res, next) => {
  if (err && err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON body" });
  console.error(err);
  res.status(500).json({ error: "Server error" });
});

let server;
// One-time move from an old database: if MIGRATE_FROM_HOST is set and this
// database is still empty, copy everything across before starting. Read-only
// on the old database; skipped automatically once this database has data.
async function migrateFromOldDatabase() {
  if (!process.env.MIGRATE_FROM_HOST) return;
  const { copyDatabase } = require("./db-copy");
  const src = {
    host: process.env.MIGRATE_FROM_HOST,
    port: Number(process.env.MIGRATE_FROM_PORT || 3306),
    user: process.env.MIGRATE_FROM_USER,
    password: process.env.MIGRATE_FROM_PASSWORD,
    database: process.env.MIGRATE_FROM_DB || process.env.DB_NAME,
    ssl: process.env.MIGRATE_FROM_SSL === "0" ? undefined : { rejectUnauthorized: false },
  };
  const dst = {
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
    ssl: process.env.DB_SSL === "verify" ? { minVersion: "TLSv1.2", rejectUnauthorized: true }
      : (process.env.DB_SSL === "1" ? { rejectUnauthorized: false } : undefined),
  };
  // Already migrated? Check the new database first, so the old one is never
  // contacted again (it may no longer exist).
  try {
    const n = await db.get("SELECT COUNT(*) n FROM users", []);
    if (n && Number(n.n) > 0) { console.log("[migrate] new database already has data - skipping (you can remove the MIGRATE_FROM_* settings)"); return; }
  } catch { /* tables not created yet: new database is empty */ }
  console.log("[migrate] copying from old database " + src.host + " ...");
  const r = await copyDatabase(src, dst, { force: false, log: m => console.log("[migrate]" + m) });
  if (r.skipped) console.log("[migrate] skipped: " + r.reason + " (already migrated)");
  else if (!r.ok) throw new Error("migration incomplete: " + r.bad.map(x => x.table).join(", "));
  else console.log(`[migrate] DONE: ${r.report.length} tables, ${r.rows} rows copied and verified`);
}

async function start() {
  try {
    await migrateFromOldDatabase();
    await init();
  } catch (e) {
    console.error("Database init failed:", e.message);
    console.error("Check DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME (and DB_SSL for Aiven).");
    process.exit(1);
  }
  server = app.listen(PORT, "0.0.0.0", () => {
  const os = require("os");
  const nets = os.networkInterfaces();
  const addrs = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === "IPv4" && !net.internal) addrs.push(net.address);
    }
  }
  const host = os.hostname().replace(/\.local$/i, "");
  const hostUrl = "http://" + host + ".local:" + PORT;
  const ipUrl = addrs.length ? "http://" + addrs[0] + ":" + PORT : "";

  console.log("");
  console.log("  ============================================");
  console.log("   John Dewey Marksheets is running");
  console.log("  ============================================");
  console.log("");
  console.log("  On THIS computer:   http://localhost:" + PORT);
  console.log("");
  if (addrs.length) {
    console.log("  On phones / tablets (same WiFi), use EITHER:");
    console.log("     " + hostUrl + "   <-- stays the same, never changes");
    for (const a of addrs) console.log("     http://" + a + ":" + PORT + "   (current WiFi address)");
    console.log("");
    console.log("  Best: on the phone, open " + hostUrl);
    console.log("  once and 'Add to Home Screen'. It keeps working even after the");
    console.log("  WiFi address changes, so you never have to type an IP again.");
    console.log("");
    try {
      const qr = require("qrcode-terminal");
      console.log("  Scan to open the STABLE address (" + host + ".local):");
      console.log("");
      qr.generate(hostUrl, { small: true });
      console.log("  If a phone can't open the .local address, scan this instead");
      console.log("  (current WiFi address, works right now):");
      console.log("");
      qr.generate(ipUrl, { small: true });
    } catch (e) {
      console.log("  (qrcode-terminal not installed - run npm install to show QR codes.)");
    }
    console.log("  After it opens: menu -> 'Add to Home Screen' to install as an app.");
  } else {
    console.log("  No WiFi/LAN address detected. Connect to WiFi and restart");
    console.log("  so phones and tablets on the same network can reach it.");
  }
  console.log("");
});

  server.on("error", (err) => {
    if (err && err.code === "EADDRINUSE") {
      console.error("Port " + PORT + " is already in use. Another copy of the server is probably running. Exiting.");
      process.exit(0);
    } else {
      console.error("Server error:", err);
      process.exit(1);
    }
  });
}

start();

