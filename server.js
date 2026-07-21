const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");
const { buildCurriculum, GRADE_SCALE, ACHIEVEMENT_LEVELS } = require("./curriculum");
const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

const PORT = process.env.PORT || 4100;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, "marksheet.db"));

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'teacher'
);
CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  grade INTEGER NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  roll INTEGER,
  dob TEXT DEFAULT '',
  guardian TEXT DEFAULT '',
  contact TEXT DEFAULT '',
  admission TEXT DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS curriculum (
  grade INTEGER PRIMARY KEY,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  term TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(student_id, term)
);
CREATE TABLE IF NOT EXISTS classes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grade INTEGER NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  grade_teacher_id INTEGER,
  UNIQUE(grade, section)
);
CREATE TABLE IF NOT EXISTS teacher_subjects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  grade INTEGER NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS leave_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  reason TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  requested_by INTEGER NOT NULL,
  reviewed_by INTEGER,
  decided_at TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_leave_student ON leave_requests(student_id, status);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT DEFAULT '',
  link TEXT DEFAULT '',
  created_at TEXT,
  read INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read, id);
CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'present',
  UNIQUE(student_id, date)
);
CREATE TABLE IF NOT EXISTS school_days (
  date TEXT PRIMARY KEY,
  grade INTEGER,
  section TEXT
);
CREATE TABLE IF NOT EXISTS eca_activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS eca_instructors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  UNIQUE(activity_id, user_id)
);
CREATE TABLE IF NOT EXISTS eca_enrollment (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  grade_val TEXT DEFAULT '',
  remarks TEXT DEFAULT '',
  UNIQUE(activity_id, student_id)
);
CREATE TABLE IF NOT EXISTS eca_attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'present',
  UNIQUE(activity_id, student_id, date)
);
CREATE TABLE IF NOT EXISTS exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  term TEXT DEFAULT '',
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS exam_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exam_id INTEGER NOT NULL,
  grade INTEGER,
  subject TEXT DEFAULT '',
  date TEXT DEFAULT '',
  start_time TEXT DEFAULT '',
  end_time TEXT DEFAULT '',
  sort INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS homework (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grade INTEGER NOT NULL,
  section TEXT DEFAULT '',
  subject TEXT DEFAULT '',
  title TEXT NOT NULL,
  details TEXT DEFAULT '',
  due_date TEXT DEFAULT '',
  created_by INTEGER,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT DEFAULT '',
  grade INTEGER,
  pinned INTEGER DEFAULT 0,
  created_by INTEGER,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS guardian_students (
  guardian_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  UNIQUE(guardian_id, student_id)
);
CREATE TABLE IF NOT EXISTS timetable (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grade INTEGER NOT NULL,
  section TEXT DEFAULT '',
  day INTEGER NOT NULL,
  period INTEGER NOT NULL,
  subject TEXT DEFAULT '',
  teacher TEXT DEFAULT '',
  UNIQUE(grade, section, day, period)
);
`);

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
function getSetting(key) {
  const r = db.prepare("SELECT value FROM settings WHERE key=?").get(key);
  return r ? r.value : null;
}
function setSetting(key, value) {
  db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key, String(value));
}

let SECRET = getSetting("secret");
if (!SECRET) {
  SECRET = crypto.randomBytes(32).toString("hex");
  setSetting("secret", SECRET);
}

if (!getSetting("seeded")) {
  db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)").run(
    "Administrator", "johndewey06@gmail.com", makePassword("johndewey2026@"), "admin"
  );
  const cur = buildCurriculum();
  const ins = db.prepare("INSERT INTO curriculum(grade,data) VALUES(?,?)");
  for (const g of Object.keys(cur)) ins.run(Number(g), JSON.stringify(cur[g]));
  setSetting("school_name", "John Dewey H.S. School");
  setSetting("school_address", "Kapan Marg, Peepalbot, Maharajgunj, Nepal");
  setSetting("school_phone", "01 5911792/93/94/95");
  setSetting("school_pobox", "13236");
  setSetting("school_email", "johndewey06@gmail.com");
  setSetting("school_web", "http://www.johndewey.edu.np");
  setSetting("principal", "Urbashi Subba");
  setSetting("current_term", "First Term");
  setSetting("seeded", "1");
}

const CURRICULUM_VERSION = "3";
if (getSetting("curriculum_version") !== CURRICULUM_VERSION) {
  const cur = buildCurriculum();
  const up = db.prepare("INSERT INTO curriculum(grade,data) VALUES(?,?) ON CONFLICT(grade) DO UPDATE SET data=excluded.data");
  for (const g of Object.keys(cur)) up.run(Number(g), JSON.stringify(cur[g]));
  setSetting("curriculum_version", CURRICULUM_VERSION);
}

function ensureColumn(table, col, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some(c => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
for (const c of ["dob", "guardian", "contact", "admission"]) ensureColumn("students", c, "TEXT DEFAULT ''");
ensureColumn("students", "batch", "TEXT DEFAULT ''");
ensureColumn("students", "status", "TEXT DEFAULT 'current'");
ensureColumn("users", "student_id", "INTEGER");

function signToken(userId) {
  const payload = Buffer.from(JSON.stringify({ u: userId, e: Date.now() + 12 * 3600 * 1000 })).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  return payload + "." + sig;
}
function verifyToken(token) {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expect = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  if (sig !== expect) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (data.e < Date.now()) return null;
    return db.prepare("SELECT id,name,email,role,student_id FROM users WHERE id=?").get(data.u) || null;
  } catch {
    return null;
  }
}

function classesForTeacher(userId) {
  return db.prepare("SELECT id,grade,section FROM classes WHERE grade_teacher_id=? ORDER BY grade,section").all(userId);
}
function subjectsForTeacher(userId) {
  return db.prepare("SELECT grade,section,subject FROM teacher_subjects WHERE user_id=? ORDER BY grade,section,subject").all(userId);
}
function teacherContext(user) {
  if (user.role === "admin") return { role: "admin" };
  if (user.role === "grade_teacher") return { role: "grade_teacher", classes: classesForTeacher(user.id) };
  if (user.role === "eca_incharge") return { role: "eca_incharge" };
  if (user.role === "eca_instructor") return { role: "eca_instructor", activities: activitiesForInstructor(user.id) };
  if (user.role === "student") {
    const s = user.student_id ? db.prepare("SELECT id,name,grade,section FROM students WHERE id=?").get(user.student_id) : null;
    return { role: "student", student: s };
  }
  return { role: "subject_teacher", subjects: subjectsForTeacher(user.id) };
}
function activitiesForInstructor(userId) {
  return db.prepare(`SELECT a.id,a.name FROM eca_activities a
    JOIN eca_instructors i ON i.activity_id=a.id WHERE i.user_id=? ORDER BY a.name`).all(userId);
}
function isInstructorOf(userId, activityId) {
  return !!db.prepare("SELECT id FROM eca_instructors WHERE user_id=? AND activity_id=?").get(userId, Number(activityId));
}
function canManageEca(user) {
  return user.role === "admin" || user.role === "eca_incharge";
}
function canAccessActivity(user, activityId) {
  return canManageEca(user) || (user.role === "eca_instructor" && isInstructorOf(user.id, activityId));
}
function isGradeTeacherOf(userId, grade, section) {
  const row = db.prepare("SELECT id FROM classes WHERE grade=? AND section=? AND grade_teacher_id=?").get(Number(grade), String(section || "").toUpperCase(), userId);
  return !!row;
}
function studentInTeacherClass(userId, student) {
  return isGradeTeacherOf(userId, student.grade, student.section);
}
function teacherCanEditSubject(userId, grade, section, subject) {
  const row = db.prepare("SELECT id FROM teacher_subjects WHERE user_id=? AND grade=? AND section=? AND subject=?").get(userId, Number(grade), String(section || "").toUpperCase(), subject);
  return !!row;
}

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/.well-known", express.static(path.join(__dirname, "public", ".well-known"), { dotfiles: "allow" }));

function auth(req, res, next) {
  const user = verifyToken((req.headers.authorization || "").replace("Bearer ", ""));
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

function getSetting(k, def) {
  const r = db.prepare("SELECT value FROM settings WHERE key=?").get(k);
  return r ? r.value : def;
}

function normalizePhone(raw) {
  if (!raw) return null;
  let p = String(raw).replace(/[^0-9+]/g, "");
  if (!p) return null;
  const cc = getSetting("sms_country_code", "977");
  if (p.startsWith("+")) return p;
  if (p.startsWith("00")) return "+" + p.slice(2);
  if (cc && p.length <= 10) return "+" + cc + p.replace(/^0+/, "");
  return "+" + p;
}

function sendSms(toRaw, text) {
  if (getSetting("sms_enabled", "") !== "1") return;
  const to = normalizePhone(toRaw);
  if (!to) return;
  const provider = getSetting("sms_provider", "");
  const token = getSetting("sms_token", "");
  const from = getSetting("sms_from", "");
  if (!token) return;
  try {
    if (provider === "sparrow") {
      const body = new URLSearchParams({ token, from: from || "Demo", to: to.replace(/^\+/, ""), text }).toString();
      fetch("https://api.sparrowsms.com/v2/sms/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body })
        .catch(() => {});
    } else if (provider === "twilio") {
      const sid = getSetting("sms_from_sid", "");
      const auth = Buffer.from(sid + ":" + token).toString("base64");
      const body = new URLSearchParams({ From: from, To: to, Body: text }).toString();
      fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: "POST", headers: { "Authorization": "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded" }, body })
        .catch(() => {});
    } else {
      const url = getSetting("sms_webhook", "");
      if (url) fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to, text }) }).catch(() => {});
    }
  } catch (e) {}
}

function smsGuardiansOfStudent(studentId, text) {
  const st = db.prepare("SELECT contact FROM students WHERE id=?").get(studentId);
  const seen = new Set();
  if (st && st.contact) { const p = normalizePhone(st.contact); if (p) { seen.add(p); sendSms(st.contact, text); } }
}

function notifyUsers(userIds, type, title, body, link) {
  const now = new Date().toISOString();
  const ins = db.prepare("INSERT INTO notifications(user_id,type,title,body,link,created_at) VALUES(?,?,?,?,?,?)");
  const seen = new Set();
  for (const raw of userIds) {
    const uid = Number(raw);
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    ins.run(uid, type, String(title).slice(0, 140), String(body || "").slice(0, 300), link || "", now);
  }
  return seen.size;
}

function audienceForStudents(studentIds) {
  if (!studentIds.length) return [];
  const qs = studentIds.map(() => "?").join(",");
  const su = db.prepare(`SELECT id FROM users WHERE role='student' AND student_id IN (${qs})`).all(...studentIds).map(r => r.id);
  const gu = db.prepare(`SELECT DISTINCT guardian_id AS id FROM guardian_students WHERE student_id IN (${qs})`).all(...studentIds).map(r => r.id);
  return su.concat(gu);
}

function studentsOf(grade, section) {
  let sql = "SELECT id FROM students WHERE active=1 AND (status IS NULL OR status='current') AND grade=?";
  const p = [Number(grade)];
  if (section) { sql += " AND section=?"; p.push(String(section).toUpperCase()); }
  return db.prepare(sql).all(...p).map(r => r.id);
}

app.get("/api/notifications", auth, (req, res) => {
  const items = db.prepare("SELECT id,type,title,body,link,created_at,read FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50").all(req.user.id);
  const unread = db.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id=? AND read=0").get(req.user.id).c;
  res.json({ unread, items });
});

app.get("/api/notifications/unread-count", auth, (req, res) => {
  res.json({ unread: db.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id=? AND read=0").get(req.user.id).c });
});

app.post("/api/notifications/read", auth, (req, res) => {
  const { ids, all } = req.body || {};
  if (all) {
    db.prepare("UPDATE notifications SET read=1 WHERE user_id=? AND read=0").run(req.user.id);
  } else if (Array.isArray(ids) && ids.length) {
    const qs = ids.map(() => "?").join(",");
    db.prepare(`UPDATE notifications SET read=1 WHERE user_id=? AND id IN (${qs})`).run(req.user.id, ...ids.map(Number));
  }
  res.json({ ok: true });
});

app.post("/api/login", (req, res) => {
  const { email, password } = req.body || {};
  const user = db.prepare("SELECT * FROM users WHERE email=?").get((email || "").trim().toLowerCase());
  if (!user || !checkPassword(password || "", user.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  res.json({
    token: signToken(user.id),
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
    context: teacherContext({ id: user.id, role: user.role, student_id: user.student_id })
  });
});

app.get("/api/me", auth, (req, res) => res.json({ user: req.user, context: teacherContext(req.user) }));

app.get("/api/settings", auth, (req, res) => {
  const rows = db.prepare("SELECT key,value FROM settings WHERE key NOT IN ('secret','seeded')").all();
  const out = {};
  for (const r of rows) out[r.key] = r.value;
  res.json(out);
});
app.put("/api/settings", auth, adminOnly, (req, res) => {
  const allowed = ["school_name","school_address","school_phone","school_pobox","school_email","school_web","principal","current_term","sms_enabled","sms_provider","sms_token","sms_from","sms_country_code"];
  for (const k of allowed) if (req.body[k] !== undefined) setSetting(k, req.body[k]);
  res.json({ ok: true });
});

app.get("/api/grade-scale", auth, (req, res) => res.json({ scale: GRADE_SCALE, levels: ACHIEVEMENT_LEVELS }));

// ---- Leave requests ----
function leaveRow(r) {
  const st = db.prepare("SELECT name,grade,section FROM students WHERE id=?").get(r.student_id) || {};
  const rb = db.prepare("SELECT name FROM users WHERE id=?").get(r.requested_by);
  return { ...r, student_name: st.name, grade: st.grade, section: st.section, requested_by_name: rb ? rb.name : "" };
}

app.post("/api/leave", auth, (req, res) => {
  const { studentId, from, to, reason } = req.body || {};
  const sid = Number(studentId);
  const st = db.prepare("SELECT * FROM students WHERE id=?").get(sid);
  if (!st) return res.status(404).json({ error: "Student not found" });
  // who may request: guardian of child, admin, or the class's grade teacher
  const isG = req.user.role === "guardian" && guardianChildIds(req.user.id).includes(sid);
  const isGT = req.user.role === "grade_teacher" && isGradeTeacherOf(req.user.id, st.grade, st.section);
  if (!isG && !isGT && req.user.role !== "admin") return res.status(403).json({ error: "Not allowed for this student" });
  if (!from || !to) return res.status(400).json({ error: "Choose the leave dates" });
  if (to < from) return res.status(400).json({ error: "End date is before start date" });
  const now = new Date().toISOString();
  const r = db.prepare("INSERT INTO leave_requests(student_id,from_date,to_date,reason,status,requested_by,created_at) VALUES(?,?,?,?,'pending',?,?)")
    .run(sid, from, to, (reason || "").trim(), req.user.id, now);
  // notify the class's grade teacher(s)
  try {
    const gts = db.prepare("SELECT grade_teacher_id AS id FROM classes WHERE grade=? AND section=? AND grade_teacher_id IS NOT NULL").all(st.grade, st.section || "").map(x => x.id);
    notifyUsers(gts, "leave", `Leave request: ${st.name}`, `${from}${to !== from ? " to " + to : ""}${reason ? " · " + reason : ""}`, "#/leave");
  } catch {}
  res.json({ id: Number(r.lastInsertRowid) });
});

app.get("/api/leave", auth, (req, res) => {
  const role = req.user.role;
  let rows;
  if (role === "admin") {
    rows = db.prepare("SELECT * FROM leave_requests ORDER BY (status='pending') DESC, id DESC LIMIT 200").all();
  } else if (role === "grade_teacher") {
    const cls = classesForTeacher(req.user.id);
    if (!cls.length) return res.json([]);
    const conds = cls.map(() => "(s.grade=? AND s.section=?)").join(" OR ");
    const params = [];
    cls.forEach(c => { params.push(c.grade, c.section || ""); });
    rows = db.prepare(`SELECT lr.* FROM leave_requests lr JOIN students s ON s.id=lr.student_id WHERE ${conds} ORDER BY (lr.status='pending') DESC, lr.id DESC LIMIT 200`).all(...params);
  } else if (role === "guardian") {
    const ids = guardianChildIds(req.user.id);
    if (!ids.length) return res.json([]);
    const qs = ids.map(() => "?").join(",");
    rows = db.prepare(`SELECT * FROM leave_requests WHERE student_id IN (${qs}) ORDER BY id DESC LIMIT 100`).all(...ids);
  } else {
    return res.status(403).json({ error: "Not allowed" });
  }
  res.json(rows.map(leaveRow));
});

app.post("/api/leave/:id/decide", auth, gradeTeacherOrAdmin, (req, res) => {
  const id = Number(req.params.id);
  const decision = (req.body && req.body.decision) || "";
  if (!["approved", "declined"].includes(decision)) return res.status(400).json({ error: "Bad decision" });
  const lr = db.prepare("SELECT * FROM leave_requests WHERE id=?").get(id);
  if (!lr) return res.status(404).json({ error: "Not found" });
  const st = db.prepare("SELECT * FROM students WHERE id=?").get(lr.student_id);
  if (!st) return res.status(404).json({ error: "Student gone" });
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, st.grade, st.section)) return res.status(403).json({ error: "Not your class" });
  const now = new Date().toISOString();
  db.prepare("UPDATE leave_requests SET status=?, reviewed_by=?, decided_at=? WHERE id=?").run(decision, req.user.id, now, id);
  // approved -> mark those days 'leave' in attendance (only within a sane range)
  let marked = 0;
  if (decision === "approved") {
    const up = db.prepare(`INSERT INTO attendance(student_id,date,status) VALUES(?,?, 'leave')
      ON CONFLICT(student_id,date) DO UPDATE SET status='leave'`);
    let d = new Date(lr.from_date + "T00:00:00");
    const end = new Date(lr.to_date + "T00:00:00");
    let guard = 0;
    while (d <= end && guard < 90) {
      const iso = d.toISOString().slice(0, 10);
      up.run(st.id, iso); marked++;
      d.setDate(d.getDate() + 1); guard++;
    }
  }
  // notify + SMS the guardians of the child
  try {
    const gu = db.prepare("SELECT guardian_id AS id FROM guardian_students WHERE student_id=?").all(st.id).map(x => x.id);
    const msg = decision === "approved"
      ? `Leave approved for ${st.name}: ${lr.from_date}${lr.to_date !== lr.from_date ? " to " + lr.to_date : ""}`
      : `Leave request for ${st.name} was declined`;
    notifyUsers(gu, "leave", decision === "approved" ? "Leave approved" : "Leave declined", msg, "#/gleave");
    smsGuardiansOfStudent(st.id, `${getSetting("school_name","School")}: ${msg}`);
  } catch {}
  res.json({ ok: true, marked });
});

app.get("/api/grade-scale-noop", auth, (req, res) => res.json({}));

app.get("/api/users", auth, adminOnly, (req, res) => {
  res.json(db.prepare(`SELECT u.id, u.name, u.email, u.role,
    CASE WHEN u.role='guardian' THEN (
      SELECT group_concat(s.name, ', ') FROM guardian_students g JOIN students s ON s.id=g.student_id WHERE g.guardian_id=u.id
    ) ELSE NULL END AS children
    FROM users u WHERE u.role != 'student' ORDER BY u.name`).all());
});
app.post("/api/users", auth, adminOnly, (req, res) => {
  const { name, email, password, role } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: "Name, email and password required" });
  const validRole = ["admin", "grade_teacher", "subject_teacher", "eca_incharge"].includes(role) ? role : "grade_teacher";
  try {
    const r = db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)").run(
      name.trim(), email.trim().toLowerCase(), makePassword(password), validRole
    );
    res.json({ id: Number(r.lastInsertRowid) });
  } catch {
    res.status(400).json({ error: "Email already exists" });
  }
});
app.delete("/api/users/:id", auth, adminOnly, (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: "Cannot delete yourself" });
  db.prepare("DELETE FROM users WHERE id=?").run(id);
  res.json({ ok: true });
});
app.put("/api/password", auth, (req, res) => {
  const { current, next } = req.body || {};
  const user = db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id);
  if (!checkPassword(current || "", user.password_hash)) return res.status(400).json({ error: "Current password incorrect" });
  if (!next || next.length < 6) return res.status(400).json({ error: "New password must be at least 6 characters" });
  db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(makePassword(next), req.user.id);
  res.json({ ok: true });
});

app.get("/api/students", auth, (req, res) => {
  const { grade, section, batch, status } = req.query;
  let sql = "SELECT * FROM students WHERE active=1";
  const params = [];
  if (status === "passed") { sql += " AND status='passed'"; }
  else if (status === "current" || status === undefined) { sql += " AND (status IS NULL OR status='current')"; }
  if (grade) { sql += " AND grade=?"; params.push(Number(grade)); }
  if (section) { sql += " AND section=?"; params.push(String(section).toUpperCase()); }
  if (batch) { sql += " AND batch=?"; params.push(String(batch)); }
  if (req.user.role === "grade_teacher") {
    const classes = classesForTeacher(req.user.id);
    if (!classes.length) return res.json([]);
    const ors = classes.map(() => "(grade=? AND section=?)").join(" OR ");
    sql += " AND (" + ors + ")";
    classes.forEach(c => { params.push(c.grade, c.section); });
  }
  sql += " ORDER BY grade, section, roll, name";
  const rows = db.prepare(sql).all(...params);
  const gStmt = db.prepare(`SELECT u.name, u.email FROM guardian_students g JOIN users u ON u.id=g.guardian_id WHERE g.student_id=? ORDER BY u.name`);
  res.json(rows.map(r => {
    const gs = gStmt.all(r.id);
    return { ...r, linkedGuardians: gs.map(x => x.name).join(", "), linkedGuardianEmails: gs.map(x => x.email).join(", ") };
  }));
});
app.get("/api/batches", auth, (req, res) => {
  const rows = db.prepare("SELECT batch, COUNT(*) c FROM students WHERE active=1 AND status='passed' AND batch != '' GROUP BY batch ORDER BY batch DESC").all();
  res.json(rows);
});
app.post("/api/students", auth, gradeTeacherOrAdmin, (req, res) => {
  const { name, grade, section, roll, dob, guardian, contact, admission, batch } = req.body || {};
  if (!name || !grade) return res.status(400).json({ error: "Name and grade required" });
  const r = db.prepare("INSERT INTO students(name,grade,section,roll,dob,guardian,contact,admission,batch) VALUES(?,?,?,?,?,?,?,?,?)").run(
    name.trim(), Number(grade), (section || "").trim().toUpperCase(), roll ? Number(roll) : null,
    (dob || "").trim(), (guardian || "").trim(), (contact || "").trim(), (admission || "").trim(), (batch || "").trim()
  );
  res.json({ id: Number(r.lastInsertRowid) });
});
app.post("/api/students/bulk", auth, gradeTeacherOrAdmin, (req, res) => {
  const { names, grade, section } = req.body || {};
  if (!Array.isArray(names) || !grade) return res.status(400).json({ error: "Names and grade required" });
  const ins = db.prepare("INSERT INTO students(name,grade,section,roll) VALUES(?,?,?,?)");
  let count = 0;
  for (const raw of names) {
    const name = String(raw).trim();
    if (!name) continue;
    ins.run(name, Number(grade), (section || "").trim().toUpperCase(), ++count);
  }
  res.json({ added: count });
});
app.put("/api/students/:id", auth, gradeTeacherOrAdmin, (req, res) => {
  const cur = db.prepare("SELECT * FROM students WHERE id=?").get(Number(req.params.id));
  if (!cur) return res.status(404).json({ error: "Not found" });
  if (req.user.role === "grade_teacher" && !studentInTeacherClass(req.user.id, cur)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const { name, grade, section, roll, dob, guardian, contact, admission, batch } = req.body || {};
  db.prepare("UPDATE students SET name=?, grade=?, section=?, roll=?, dob=?, guardian=?, contact=?, admission=?, batch=? WHERE id=?").run(
    name.trim(), Number(grade), (section || "").trim().toUpperCase(), roll ? Number(roll) : null,
    (dob || "").trim(), (guardian || "").trim(), (contact || "").trim(), (admission || "").trim(), (batch || "").trim(), Number(req.params.id)
  );
  res.json({ ok: true });
});
app.post("/api/students/graduate", auth, adminOnly, (req, res) => {
  const { ids, batch } = req.body || {};
  if (!Array.isArray(ids) || !ids.length || !batch) return res.status(400).json({ error: "Students and passed-out year required" });
  const up = db.prepare("UPDATE students SET status='passed', batch=? WHERE id=?");
  let n = 0;
  for (const id of ids) { up.run(String(batch), Number(id)); n++; }
  res.json({ graduated: n });
});
app.delete("/api/students/:id", auth, gradeTeacherOrAdmin, (req, res) => {
  const cur = db.prepare("SELECT * FROM students WHERE id=?").get(Number(req.params.id));
  if (cur && req.user.role === "grade_teacher" && !studentInTeacherClass(req.user.id, cur)) {
    return res.status(403).json({ error: "Not your class" });
  }
  db.prepare("UPDATE students SET active=0 WHERE id=?").run(Number(req.params.id));
  res.json({ ok: true });
});

app.get("/api/students/:id/profile", auth, (req, res) => {
  const s = db.prepare("SELECT * FROM students WHERE id=?").get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Student not found" });
  if (req.user.role === "grade_teacher" && !studentInTeacherClass(req.user.id, s)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const reports = db.prepare("SELECT term,data,updated_at FROM reports WHERE student_id=?").all(s.id)
    .map(r => ({ term: r.term, data: JSON.parse(r.data), updated_at: r.updated_at }));
  const cls = db.prepare("SELECT c.grade,c.section,u.name AS teacher FROM classes c LEFT JOIN users u ON u.id=c.grade_teacher_id WHERE c.grade=? AND c.section=?")
    .get(s.grade, s.section);
  const login = db.prepare("SELECT email FROM users WHERE role='student' AND student_id=?").get(s.id);
  const linkedGuardians = db.prepare(`SELECT u.name, u.email FROM guardian_students g JOIN users u ON u.id=g.guardian_id WHERE g.student_id=? ORDER BY u.name`).all(s.id);
  res.json({ student: s, reports, classInfo: cls || null, login: login ? { email: login.email } : null, linkedGuardians });
});

app.put("/api/students/:id/login", auth, gradeTeacherOrAdmin, (req, res) => {
  const s = db.prepare("SELECT * FROM students WHERE id=?").get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Student not found" });
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, s.grade, s.section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: "Login email and password required" });
  const existing = db.prepare("SELECT id FROM users WHERE role='student' AND student_id=?").get(s.id);
  try {
    if (existing) {
      db.prepare("UPDATE users SET email=?, password_hash=? WHERE id=?").run(email.trim().toLowerCase(), makePassword(password), existing.id);
    } else {
      db.prepare("INSERT INTO users(name,email,password_hash,role,student_id) VALUES(?,?,?,'student',?)").run(
        s.name, email.trim().toLowerCase(), makePassword(password), s.id);
    }
    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: "That email is already used by another account" });
  }
});
app.delete("/api/students/:id/login", auth, gradeTeacherOrAdmin, (req, res) => {
  const s = db.prepare("SELECT * FROM students WHERE id=?").get(Number(req.params.id));
  if (!s) return res.json({ ok: true });
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, s.grade, s.section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  db.prepare("DELETE FROM users WHERE role='student' AND student_id=?").run(s.id);
  res.json({ ok: true });
});

app.put("/api/me", auth, (req, res) => {
  if (["student", "guardian"].includes(req.user.role)) return res.status(403).json({ error: "Ask your teacher or the school to update your account" });
  const { name, email } = req.body || {};
  if (!name || !email) return res.status(400).json({ error: "Name and email required" });
  const em = String(email).trim().toLowerCase();
  const clash = db.prepare("SELECT id FROM users WHERE email=? AND id<>?").get(em, req.user.id);
  if (clash) return res.status(400).json({ error: "That email is already used by another account" });
  db.prepare("UPDATE users SET name=?, email=? WHERE id=?").run(String(name).trim(), em, req.user.id);
  res.json({ ok: true });
});

app.get("/api/students/:id/eca", auth, (req, res) => {
  if (!["admin", "grade_teacher", "subject_teacher"].includes(req.user.role)) return res.status(403).json({ error: "Not allowed" });
  const sid = Number(req.params.id);
  const st = db.prepare("SELECT * FROM students WHERE id=?").get(sid);
  if (!st) return res.status(404).json({ error: "Not found" });
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, st.grade, st.section)) return res.status(403).json({ error: "Not your class" });
  if (req.user.role === "subject_teacher") {
    const teaches = subjectsForTeacher(req.user.id).some(x => x.grade === st.grade && (x.section || "") === (st.section || ""));
    if (!teaches) return res.status(403).json({ error: "Not your class" });
  }
  const rows = db.prepare(`SELECT e.grade_val, e.remarks, a.name,
      (SELECT group_concat(u.name, ', ') FROM eca_instructors i JOIN users u ON u.id=i.user_id WHERE i.activity_id=a.id) AS instructors
    FROM eca_enrollment e JOIN eca_activities a ON a.id=e.activity_id WHERE e.student_id=? ORDER BY a.name`).all(sid);
  res.json(rows);
});

app.get("/api/students/:id/guardians", auth, gradeTeacherOrAdmin, (req, res) => {
  const rows = db.prepare(`SELECT u.id, u.name, u.email,
      (SELECT COUNT(*) FROM guardian_students g2 WHERE g2.guardian_id=u.id) AS children
    FROM guardian_students g JOIN users u ON u.id=g.guardian_id WHERE g.student_id=? ORDER BY u.name`).all(Number(req.params.id));
  res.json(rows);
});
app.put("/api/students/:id/guardian", auth, gradeTeacherOrAdmin, (req, res) => {
  const s = db.prepare("SELECT * FROM students WHERE id=?").get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Student not found" });
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, s.grade, s.section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const { email, password, name } = req.body || {};
  if (!email) return res.status(400).json({ error: "Guardian email required" });
  const em = email.trim().toLowerCase();
  let g = db.prepare("SELECT * FROM users WHERE email=?").get(em);
  if (g && g.role !== "guardian") return res.status(400).json({ error: "That email belongs to a non-guardian account" });
  if (!g) {
    if (!password) return res.status(400).json({ error: "Password required for a new guardian" });
    const r = db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'guardian')").run(
      (name || "Guardian of " + s.name).trim(), em, makePassword(password));
    g = { id: Number(r.lastInsertRowid) };
  } else if (password) {
    db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(makePassword(password), g.id);
  }
  db.prepare("INSERT OR IGNORE INTO guardian_students(guardian_id,student_id) VALUES(?,?)").run(g.id, s.id);
  res.json({ ok: true, guardianId: g.id });
});
app.delete("/api/students/:id/guardian/:gid", auth, gradeTeacherOrAdmin, (req, res) => {
  const s = db.prepare("SELECT * FROM students WHERE id=?").get(Number(req.params.id));
  if (!s) return res.json({ ok: true });
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, s.grade, s.section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const gid = Number(req.params.gid);
  db.prepare("DELETE FROM guardian_students WHERE guardian_id=? AND student_id=?").run(gid, s.id);
  const left = db.prepare("SELECT COUNT(*) n FROM guardian_students WHERE guardian_id=?").get(gid).n;
  if (!left) db.prepare("DELETE FROM users WHERE id=? AND role='guardian'").run(gid);
  res.json({ ok: true });
});

function guardianOnly(req, res, next) {
  if (req.user.role !== "guardian") return res.status(403).json({ error: "Guardians only" });
  next();
}
function guardianChildIds(gid) {
  return db.prepare("SELECT student_id FROM guardian_students WHERE guardian_id=?").all(gid).map(r => r.student_id);
}
function guardianChild(req, res) {
  const sid = Number(req.params.sid);
  if (!guardianChildIds(req.user.id).includes(sid)) { res.status(403).json({ error: "Not your child" }); return null; }
  const s = db.prepare("SELECT * FROM students WHERE id=?").get(sid);
  if (!s) { res.status(404).json({ error: "Not found" }); return null; }
  return s;
}

app.get("/api/guardian/children", auth, guardianOnly, (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const ids = guardianChildIds(req.user.id);
  const out = ids.map(id => {
    const s = db.prepare("SELECT id,name,grade,section,roll FROM students WHERE id=?").get(id);
    if (!s) return null;
    const cls = db.prepare("SELECT u.name AS teacher FROM classes c LEFT JOIN users u ON u.id=c.grade_teacher_id WHERE c.grade=? AND c.section=?").get(s.grade, s.section || "");
    const att = db.prepare("SELECT status FROM attendance WHERE student_id=? AND date=?").get(id, today);
    const terms = db.prepare("SELECT COUNT(*) n FROM reports WHERE student_id=?").get(id).n;
    return { ...s, teacher: cls ? cls.teacher : null, attendanceToday: att ? att.status : null, reportCount: terms };
  }).filter(Boolean);
  res.json(out);
});
app.get("/api/guardian/child/:sid/report", auth, guardianOnly, (req, res) => {
  const s = guardianChild(req, res); if (!s) return;
  const reports = db.prepare("SELECT term,data,updated_at FROM reports WHERE student_id=?").all(s.id)
    .map(r => ({ term: r.term, data: JSON.parse(r.data), updated_at: r.updated_at }));
  const cls = db.prepare("SELECT c.grade,c.section,u.name AS teacher FROM classes c LEFT JOIN users u ON u.id=c.grade_teacher_id WHERE c.grade=? AND c.section=?").get(s.grade, s.section);
  res.json({ student: s, reports, classInfo: cls || null });
});
app.get("/api/guardian/child/:sid/homework", auth, guardianOnly, (req, res) => {
  const s = guardianChild(req, res); if (!s) return;
  const rows = db.prepare(`SELECT h.*, u.name AS author FROM homework h LEFT JOIN users u ON u.id=h.created_by
    WHERE h.grade=? AND (h.section='' OR h.section=?) ORDER BY (h.due_date='') ASC, h.due_date ASC, h.created_at DESC`).all(s.grade, s.section || "");
  res.json(rows);
});
app.get("/api/guardian/child/:sid/timetable", auth, guardianOnly, (req, res) => {
  const s = guardianChild(req, res); if (!s) return;
  const rows = db.prepare("SELECT * FROM timetable WHERE grade=? AND section=? ORDER BY day, period").all(s.grade, s.section || "");
  res.json({ rows, grade: s.grade, section: s.section });
});
app.get("/api/guardian/child/:sid/attendance", auth, guardianOnly, (req, res) => {
  const s = guardianChild(req, res); if (!s) return;
  const from = String(req.query.from || "0000-01-01");
  const to = String(req.query.to || "9999-12-31");
  const rows = db.prepare("SELECT date,status FROM attendance WHERE student_id=? AND date>=? AND date<=? ORDER BY date DESC").all(s.id, from, to);
  const sum = { present: 0, absent: 0, late: 0 };
  for (const r of rows) if (sum[r.status] !== undefined) sum[r.status]++;
  res.json({ rows, summary: sum });
});

function studentOnly(req, res, next) {
  if (req.user.role !== "student" || !req.user.student_id) return res.status(403).json({ error: "Students only" });
  next();
}
app.get("/api/my/report", auth, studentOnly, (req, res) => {
  const s = db.prepare("SELECT * FROM students WHERE id=?").get(req.user.student_id);
  if (!s) return res.status(404).json({ error: "Not found" });
  const reports = db.prepare("SELECT term,data,updated_at FROM reports WHERE student_id=?").all(s.id)
    .map(r => ({ term: r.term, data: JSON.parse(r.data), updated_at: r.updated_at }));
  const cls = db.prepare("SELECT c.grade,c.section,u.name AS teacher FROM classes c LEFT JOIN users u ON u.id=c.grade_teacher_id WHERE c.grade=? AND c.section=?").get(s.grade, s.section);
  res.json({ student: s, reports, classInfo: cls || null });
});
app.get("/api/my/homework", auth, studentOnly, (req, res) => {
  const s = db.prepare("SELECT grade,section FROM students WHERE id=?").get(req.user.student_id);
  if (!s) return res.json([]);
  const rows = db.prepare(`SELECT h.*, u.name AS author FROM homework h LEFT JOIN users u ON u.id=h.created_by
    WHERE h.grade=? AND (h.section='' OR h.section=?) ORDER BY (h.due_date='') ASC, h.due_date ASC, h.created_at DESC`).all(s.grade, s.section || "");
  res.json(rows);
});

app.get("/api/classes", auth, (req, res) => {
  const rows = db.prepare(`SELECT c.id,c.grade,c.section,c.grade_teacher_id,u.name AS teacher_name,u.email AS teacher_email,
    (SELECT COUNT(*) FROM students s WHERE s.active=1 AND s.grade=c.grade AND s.section=c.section) AS students
    FROM classes c LEFT JOIN users u ON u.id=c.grade_teacher_id ORDER BY c.grade,c.section`).all();
  res.json(rows);
});
app.post("/api/classes", auth, adminOnly, (req, res) => {
  const { grade, section, grade_teacher_id } = req.body || {};
  if (!grade) return res.status(400).json({ error: "Grade required" });
  try {
    const r = db.prepare("INSERT INTO classes(grade,section,grade_teacher_id) VALUES(?,?,?)").run(
      Number(grade), String(section || "").toUpperCase(), grade_teacher_id ? Number(grade_teacher_id) : null
    );
    res.json({ id: Number(r.lastInsertRowid) });
  } catch {
    res.status(400).json({ error: "That grade and section already exists" });
  }
});
app.put("/api/classes/:id", auth, adminOnly, (req, res) => {
  const { grade_teacher_id } = req.body || {};
  db.prepare("UPDATE classes SET grade_teacher_id=? WHERE id=?").run(
    grade_teacher_id ? Number(grade_teacher_id) : null, Number(req.params.id)
  );
  res.json({ ok: true });
});
app.delete("/api/classes/:id", auth, adminOnly, (req, res) => {
  db.prepare("DELETE FROM classes WHERE id=?").run(Number(req.params.id));
  res.json({ ok: true });
});

app.get("/api/my-classes", auth, (req, res) => {
  if (req.user.role === "admin") {
    const rows = db.prepare("SELECT id,grade,section,grade_teacher_id FROM classes ORDER BY grade,section").all();
    return res.json({ role: "admin", classes: rows });
  }
  if (req.user.role === "grade_teacher") return res.json({ role: "grade_teacher", classes: classesForTeacher(req.user.id) });
  return res.json({ role: "subject_teacher", subjects: subjectsForTeacher(req.user.id) });
});

app.get("/api/classes/:grade/:section/teachers", auth, (req, res) => {
  const grade = Number(req.params.grade), section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  if (req.user.role !== "admin" && !isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const rows = db.prepare(`SELECT u.id,u.name,u.email,
    (SELECT GROUP_CONCAT(subject, '||') FROM teacher_subjects ts WHERE ts.user_id=u.id AND ts.grade=? AND ts.section=?) AS subjects
    FROM users u WHERE u.role='subject_teacher' AND u.id IN
    (SELECT DISTINCT user_id FROM teacher_subjects WHERE grade=? AND section=?)`).all(grade, section, grade, section);
  const gt = db.prepare(`SELECT u.id,u.name,u.email FROM classes c JOIN users u ON u.id=c.grade_teacher_id
    WHERE c.grade=? AND c.section=?`).get(grade, section) || null;
  const studentCount = db.prepare("SELECT COUNT(*) c FROM students WHERE active=1 AND grade=? AND section=?").get(grade, section).c;
  res.json({
    gradeTeacher: gt,
    studentCount,
    subjectTeachers: rows.map(r => ({ id: r.id, name: r.name, email: r.email, subjects: r.subjects ? r.subjects.split("||") : [] }))
  });
});

app.post("/api/classes/:grade/:section/teachers", auth, gradeTeacherOrAdmin, (req, res) => {
  const grade = Number(req.params.grade), section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  if (req.user.role !== "admin" && !isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "You are not the grade teacher of this class" });
  }
  const { name, email, password, subjects, userId } = req.body || {};
  if (!Array.isArray(subjects) || !subjects.length) return res.status(400).json({ error: "Select at least one subject" });
  let uid = userId ? Number(userId) : null;
  if (!uid) {
    if (!name || !email || !password) return res.status(400).json({ error: "Name, email and password required" });
    try {
      const r = db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'subject_teacher')").run(
        name.trim(), email.trim().toLowerCase(), makePassword(password)
      );
      uid = Number(r.lastInsertRowid);
    } catch {
      return res.status(400).json({ error: "Email already exists" });
    }
  }
  db.prepare("DELETE FROM teacher_subjects WHERE user_id=? AND grade=? AND section=?").run(uid, grade, section);
  const ins = db.prepare("INSERT INTO teacher_subjects(user_id,grade,section,subject) VALUES(?,?,?,?)");
  for (const sub of subjects) ins.run(uid, grade, section, String(sub));
  res.json({ id: uid });
});

app.delete("/api/classes/:grade/:section/teachers/:userId", auth, gradeTeacherOrAdmin, (req, res) => {
  const grade = Number(req.params.grade), section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  if (req.user.role !== "admin" && !isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const uid = Number(req.params.userId);
  db.prepare("DELETE FROM teacher_subjects WHERE user_id=? AND grade=? AND section=?").run(uid, grade, section);
  const remaining = db.prepare("SELECT COUNT(*) c FROM teacher_subjects WHERE user_id=?").get(uid).c;
  if (remaining === 0) db.prepare("DELETE FROM users WHERE id=? AND role='subject_teacher'").run(uid);
  res.json({ ok: true });
});

app.get("/api/subject-teachers", auth, gradeTeacherOrAdmin, (req, res) => {
  const rows = db.prepare(`SELECT u.id,u.name,u.email,
    (SELECT COUNT(DISTINCT grade || '-' || section) FROM teacher_subjects ts WHERE ts.user_id=u.id) AS class_count
    FROM users u WHERE u.role='subject_teacher' ORDER BY u.name`).all();
  res.json(rows);
});

app.get("/api/teachers", auth, (req, res) => {
  if (req.user.role !== "admin" && req.user.role !== "grade_teacher") return res.status(403).json({ error: "Not allowed" });
  const users = db.prepare(`SELECT u.id,u.name,u.email,u.role,
    (SELECT GROUP_CONCAT(grade || '|' || section, '::') FROM classes c WHERE c.grade_teacher_id=u.id) AS gt_classes
    FROM users u WHERE u.role IN ('grade_teacher','subject_teacher') ORDER BY u.role, u.name`).all();
  const subjRows = db.prepare("SELECT user_id, grade, section, subject FROM teacher_subjects ORDER BY grade, section, subject").all();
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
    const mine = new Set(classesForTeacher(req.user.id).map(c => c.grade + "|" + (c.section || "")));
    out = out.map(t => ({ ...t, teaching: t.teaching.filter(x => mine.has(x.grade + "|" + (x.section || ""))) }))
      .filter(t => t.id === req.user.id || t.teaching.length);
  }
  res.json(out);
});

app.get("/api/teachers/:id/profile", auth, (req, res) => {
  if (req.user.role !== "admin" && req.user.role !== "grade_teacher") return res.status(403).json({ error: "Not allowed" });
  const u = db.prepare("SELECT id,name,email,role FROM users WHERE id=? AND role IN ('grade_teacher','subject_teacher')").get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: "Teacher not found" });
  const gradeClasses = db.prepare("SELECT grade,section FROM classes WHERE grade_teacher_id=? ORDER BY grade,section").all(u.id);
  let rows = db.prepare("SELECT grade,section,subject FROM teacher_subjects WHERE user_id=? ORDER BY grade,section,subject").all(u.id);
  if (req.user.role === "grade_teacher" && u.id !== req.user.id) {
    const mine = new Set(classesForTeacher(req.user.id).map(c => c.grade + "|" + (c.section || "")));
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

app.get("/api/curriculum/:grade", auth, (req, res) => {
  const r = db.prepare("SELECT data FROM curriculum WHERE grade=?").get(Number(req.params.grade));
  if (!r) return res.status(404).json({ error: "No curriculum for this grade" });
  res.json(JSON.parse(r.data));
});
app.put("/api/curriculum/:grade", auth, adminOnly, (req, res) => {
  db.prepare("INSERT INTO curriculum(grade,data) VALUES(?,?) ON CONFLICT(grade) DO UPDATE SET data=excluded.data").run(
    Number(req.params.grade), JSON.stringify(req.body)
  );
  res.json({ ok: true });
});

app.get("/api/reports/:studentId/:term", auth, (req, res) => {
  const r = db.prepare("SELECT * FROM reports WHERE student_id=? AND term=?").get(
    Number(req.params.studentId), req.params.term
  );
  if (!r) return res.json(null);
  res.json({ ...r, data: JSON.parse(r.data) });
});
app.put("/api/reports/:studentId/:term", auth, (req, res) => {
  const student = db.prepare("SELECT * FROM students WHERE id=?").get(Number(req.params.studentId));
  if (!student) return res.status(404).json({ error: "Student not found" });
  const now = new Date().toISOString();

  if (req.user.role === "subject_teacher") {
    const allowed = new Set(subjectsForTeacher(req.user.id)
      .filter(s => s.grade === student.grade && s.section === (student.section || ""))
      .map(s => s.subject));
    if (!allowed.size) return res.status(403).json({ error: "You are not assigned to this class" });
    const existing = db.prepare("SELECT data FROM reports WHERE student_id=? AND term=?").get(student.id, req.params.term);
    const base = existing ? JSON.parse(existing.data) : {};
    base.marks = base.marks || {};
    const incoming = req.body || {};
    for (const subj of Object.keys(incoming.marks || {})) {
      if (allowed.has(subj)) base.marks[subj] = incoming.marks[subj];
    }
    if (incoming.attendance && (incoming.attendance.present !== undefined || incoming.attendance.total !== undefined)) {
      base.attendance = incoming.attendance;
    }
    db.prepare(`INSERT INTO reports(student_id,term,data,updated_at) VALUES(?,?,?,?)
      ON CONFLICT(student_id,term) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at`).run(
      student.id, req.params.term, JSON.stringify(base), now
    );
    return res.json({ ok: true, updated_at: now, partial: true });
  }

  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, student.grade, student.section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const existing = db.prepare("SELECT data FROM reports WHERE student_id=? AND term=?").get(student.id, req.params.term);
  const prev = existing ? JSON.parse(existing.data) : {};
  const incoming = req.body || {};
  const merged = { ...prev, ...incoming };
  merged.marks = { ...(prev.marks || {}), ...(incoming.marks || {}) };
  db.prepare(`INSERT INTO reports(student_id,term,data,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(student_id,term) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at`).run(
    student.id, req.params.term, JSON.stringify(merged), now
  );
  res.json({ ok: true, updated_at: now });
});
app.get("/api/reports/class/:grade/:term", auth, (req, res) => {
  const section = (req.query.section || "").toUpperCase();
  const grade = Number(req.params.grade);
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  let stAllowed = null;
  if (req.user.role === "subject_teacher") {
    stAllowed = new Set(subjectsForTeacher(req.user.id)
      .filter(x => x.grade === grade && (x.section || "") === section)
      .map(x => x.subject));
    if (!stAllowed.size) return res.status(403).json({ error: "You are not assigned to this class" });
  }
  let sql = "SELECT s.*, r.data AS report FROM students s LEFT JOIN reports r ON r.student_id=s.id AND r.term=? WHERE s.active=1 AND s.grade=?";
  const params = [req.params.term, grade];
  if (section) { sql += " AND s.section=?"; params.push(section); }
  sql += " ORDER BY s.roll, s.name";
  const rows = db.prepare(sql).all(...params).map(r => {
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

app.put("/api/marks/class/:grade/:term", auth, (req, res) => {
  if (!["admin", "grade_teacher", "subject_teacher"].includes(req.user.role)) return res.status(403).json({ error: "Not allowed" });
  const grade = Number(req.params.grade);
  const term = req.params.term;
  const section = String((req.body && req.body.section) || "").toUpperCase();
  const rowsIn = (req.body && req.body.rows) || [];
  if (!Array.isArray(rowsIn) || !rowsIn.length) return res.status(400).json({ error: "Nothing to save" });
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  let allowed = null;
  if (req.user.role === "subject_teacher") {
    allowed = new Set(subjectsForTeacher(req.user.id)
      .filter(x => x.grade === grade && (x.section || "") === section)
      .map(x => x.subject));
    if (!allowed.size) return res.status(403).json({ error: "You are not assigned to this class" });
  }
  const now = new Date().toISOString();
  const getStudent = db.prepare("SELECT * FROM students WHERE id=?");
  const getRep = db.prepare("SELECT data FROM reports WHERE student_id=? AND term=?");
  const upsert = db.prepare(`INSERT INTO reports(student_id,term,data,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(student_id,term) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at`);
  let saved = 0;
  db.exec("BEGIN");
  try {
    for (const row of rowsIn) {
      const student = getStudent.get(Number(row.studentId));
      if (!student || student.grade !== grade || (student.section || "") !== section) continue;
      const existing = getRep.get(student.id, term);
      const base = existing ? JSON.parse(existing.data) : {};
      base.marks = base.marks || {};
      for (const subj of Object.keys(row.marks || {})) {
        if (allowed && !allowed.has(subj)) continue;
        const cur = base.marks[subj] || {};
        base.marks[subj] = { ...cur, ...row.marks[subj] };
      }
      upsert.run(student.id, term, JSON.stringify(base), now);
      saved++;
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  res.json({ ok: true, saved });
});

app.post("/api/students/promote", auth, gradeTeacherOrAdmin, (req, res) => {
  const { ids, toGrade, toSection } = req.body || {};
  if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: "No students selected" });
  if (req.user.role === "grade_teacher") {
    for (const id of ids) {
      const st = db.prepare("SELECT grade,section FROM students WHERE id=?").get(Number(id));
      if (!st || !isGradeTeacherOf(req.user.id, st.grade, st.section)) return res.status(403).json({ error: "You can only promote students of your own class" });
    }
  }
  const up = db.prepare("UPDATE students SET grade=?, section=? WHERE id=?");
  let n = 0;
  for (const id of ids) {
    const s = db.prepare("SELECT grade,section FROM students WHERE id=?").get(Number(id));
    if (!s) continue;
    const g = toGrade === "next" ? Math.min(10, s.grade + 1) : Number(toGrade || s.grade);
    up.run(g, toSection !== undefined && toSection !== "" ? String(toSection).toUpperCase() : s.section, Number(id));
    n++;
  }
  res.json({ promoted: n });
});

app.post("/api/reports/copy", auth, (req, res) => {
  const { grade, section, fromTerm, toTerm, mode } = req.body || {};
  if (!grade || !fromTerm || !toTerm) return res.status(400).json({ error: "grade, fromTerm and toTerm required" });
  if (fromTerm === toTerm) return res.status(400).json({ error: "Source and destination terms are the same" });
  let sql = "SELECT id FROM students WHERE active=1 AND grade=?";
  const params = [Number(grade)];
  if (section) { sql += " AND section=?"; params.push(String(section).toUpperCase()); }
  const students = db.prepare(sql).all(...params);
  const now = new Date().toISOString();
  const getFrom = db.prepare("SELECT data FROM reports WHERE student_id=? AND term=?");
  const getTo = db.prepare("SELECT id FROM reports WHERE student_id=? AND term=?");
  const put = db.prepare(`INSERT INTO reports(student_id,term,data,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(student_id,term) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at`);
  let copied = 0, skipped = 0;
  for (const s of students) {
    const src = getFrom.get(s.id, fromTerm);
    if (!src) continue;
    if (mode === "fill" && getTo.get(s.id, toTerm)) { skipped++; continue; }
    put.run(s.id, toTerm, src.data, now);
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

app.get("/api/analytics/:grade/:term", auth, (req, res) => {
  const grade = Number(req.params.grade);
  const term = req.params.term;
  const section = (req.query.section || "").toUpperCase();
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const curRow = db.prepare("SELECT data FROM curriculum WHERE grade=?").get(grade);
  if (!curRow) return res.status(404).json({ error: "No curriculum for this grade" });
  const cur = JSON.parse(curRow.data);
  let sql = "SELECT s.id,s.name,s.roll,s.section,r.data FROM students s LEFT JOIN reports r ON r.student_id=s.id AND r.term=? WHERE s.active=1 AND s.grade=?";
  const params = [term, grade];
  if (section) { sql += " AND s.section=?"; params.push(section); }
  const rows = db.prepare(sql).all(...params);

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

app.get("/api/attendance/:grade/:section/:date", auth, (req, res) => {
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  const date = req.params.date;
  if (req.user.role === "subject_teacher") return res.status(403).json({ error: "Not allowed" });
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const students = db.prepare("SELECT id,name,roll FROM students WHERE active=1 AND (status IS NULL OR status='current') AND grade=? AND section=? ORDER BY roll,name").all(grade, section);
  const marks = {};
  for (const r of db.prepare("SELECT student_id,status FROM attendance WHERE date=? AND student_id IN (SELECT id FROM students WHERE grade=? AND section=?)").all(date, grade, section)) {
    marks[r.student_id] = r.status;
  }
  res.json({ date, students: students.map(s => ({ ...s, status: marks[s.id] || null })) });
});

app.put("/api/attendance/:grade/:section/:date", auth, gradeTeacherOrAdmin, (req, res) => {
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  const date = req.params.date;
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const marks = (req.body && req.body.marks) || {};
  const up = db.prepare(`INSERT INTO attendance(student_id,date,status) VALUES(?,?,?)
    ON CONFLICT(student_id,date) DO UPDATE SET status=excluded.status`);
  const del = db.prepare("DELETE FROM attendance WHERE student_id=? AND date=?");
  const prev = db.prepare("SELECT status FROM attendance WHERE student_id=? AND date=?");
  const sname = db.prepare("SELECT name FROM students WHERE id=?");
  let saved = 0;
  for (const sid of Object.keys(marks)) {
    const st = marks[sid];
    const before = prev.get(Number(sid), date);
    if (st === "present" || st === "absent" || st === "late") {
      up.run(Number(sid), date, st); saved++;
      if ((st === "absent" || st === "late") && (!before || before.status !== st)) {
        try {
          const gs = db.prepare("SELECT guardian_id FROM guardian_students WHERE student_id=?").all(Number(sid)).map(x => x.guardian_id);
          if (gs.length) {
            const nm = (sname.get(Number(sid)) || {}).name || "Your child";
            notifyUsers(gs, "attendance", `${nm} was marked ${st} today`, `Date: ${date}`, "#/gatt");
            smsGuardiansOfStudent(Number(sid), `${getSetting("school_name","School")}: ${nm} was marked ${st} on ${date}.`);
          }
        } catch {}
      }
    }
    else del.run(Number(sid), date);
  }
  db.prepare("INSERT INTO school_days(date,grade,section) VALUES(?,?,?) ON CONFLICT(date) DO NOTHING").run(date, grade, section);
  res.json({ ok: true, saved });
});

app.get("/api/attendance-summary/:grade/:section", auth, (req, res) => {
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  const from = req.query.from || "0000-01-01";
  const to = req.query.to || "9999-12-31";
  const students = db.prepare("SELECT id,name,roll FROM students WHERE active=1 AND (status IS NULL OR status='current') AND grade=? AND section=? ORDER BY roll,name").all(grade, section);
  const totalDays = db.prepare("SELECT COUNT(DISTINCT date) c FROM attendance WHERE date>=? AND date<=? AND student_id IN (SELECT id FROM students WHERE grade=? AND section=?)").get(from, to, grade, section).c;
  const rows = students.map(s => {
    const present = db.prepare("SELECT COUNT(*) c FROM attendance WHERE student_id=? AND date>=? AND date<=? AND status IN ('present','late')").get(s.id, from, to).c;
    const absent = db.prepare("SELECT COUNT(*) c FROM attendance WHERE student_id=? AND date>=? AND date<=? AND status='absent'").get(s.id, from, to).c;
    return { ...s, present, absent, recorded: present + absent };
  });
  res.json({ totalDays, students: rows });
});

app.post("/api/attendance-to-report/:grade/:section", auth, gradeTeacherOrAdmin, (req, res) => {
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const { term, from, to } = req.body || {};
  if (!term) return res.status(400).json({ error: "Term required" });
  const f = from || "0000-01-01", t = to || "9999-12-31";
  const students = db.prepare("SELECT id FROM students WHERE active=1 AND grade=? AND section=?").all(grade, section);
  const totalDays = db.prepare("SELECT COUNT(DISTINCT date) c FROM attendance WHERE date>=? AND date<=? AND student_id IN (SELECT id FROM students WHERE grade=? AND section=?)").get(f, t, grade, section).c;
  const now = new Date().toISOString();
  let updated = 0;
  for (const s of students) {
    const present = db.prepare("SELECT COUNT(*) c FROM attendance WHERE student_id=? AND date>=? AND date<=? AND status IN ('present','late')").get(s.id, f, t).c;
    const existing = db.prepare("SELECT data FROM reports WHERE student_id=? AND term=?").get(s.id, term);
    const data = existing ? JSON.parse(existing.data) : {};
    data.attendance = { present: String(present), total: String(totalDays) };
    db.prepare(`INSERT INTO reports(student_id,term,data,updated_at) VALUES(?,?,?,?)
      ON CONFLICT(student_id,term) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at`).run(
      s.id, term, JSON.stringify(data), now);
    updated++;
  }
  res.json({ ok: true, updated, totalDays });
});

function ecaManageOnly(req, res, next) {
  if (!canManageEca(req.user)) return res.status(403).json({ error: "ECA incharge or admin only" });
  next();
}

app.get("/api/eca/activities", auth, (req, res) => {
  let acts;
  if (req.user.role === "eca_instructor") {
    acts = db.prepare(`SELECT a.* FROM eca_activities a JOIN eca_instructors i ON i.activity_id=a.id WHERE i.user_id=? ORDER BY a.name`).all(req.user.id);
  } else if (canManageEca(req.user) || req.user.role === "grade_teacher") {
    acts = db.prepare("SELECT * FROM eca_activities ORDER BY name").all();
  } else {
    return res.status(403).json({ error: "Not allowed" });
  }
  res.json(acts.map(a => ({
    ...a,
    students: db.prepare("SELECT COUNT(*) c FROM eca_enrollment WHERE activity_id=?").get(a.id).c,
    instructors: db.prepare(`SELECT u.id,u.name,u.email FROM eca_instructors i JOIN users u ON u.id=i.user_id WHERE i.activity_id=?`).all(a.id)
  })));
});

app.post("/api/eca/activities", auth, ecaManageOnly, (req, res) => {
  const { name, description } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: "Activity name required" });
  const r = db.prepare("INSERT INTO eca_activities(name,description,created_at) VALUES(?,?,?)").run(name.trim(), (description || "").trim(), new Date().toISOString());
  res.json({ id: Number(r.lastInsertRowid) });
});

app.delete("/api/eca/activities/:id", auth, ecaManageOnly, (req, res) => {
  const id = Number(req.params.id);
  db.prepare("DELETE FROM eca_activities WHERE id=?").run(id);
  db.prepare("DELETE FROM eca_instructors WHERE activity_id=?").run(id);
  db.prepare("DELETE FROM eca_enrollment WHERE activity_id=?").run(id);
  db.prepare("DELETE FROM eca_attendance WHERE activity_id=?").run(id);
  res.json({ ok: true });
});

app.get("/api/eca/activities/:id", auth, (req, res) => {
  const id = Number(req.params.id);
  const isGT = req.user.role === "grade_teacher";
  if (!isGT && !canAccessActivity(req.user, id)) return res.status(403).json({ error: "Not your activity" });
  const act = db.prepare("SELECT * FROM eca_activities WHERE id=?").get(id);
  if (!act) return res.status(404).json({ error: "Activity not found" });
  const instructors = db.prepare(`SELECT u.id,u.name,u.email FROM eca_instructors i JOIN users u ON u.id=i.user_id WHERE i.activity_id=?`).all(id);
  let students = db.prepare(`SELECT e.id AS enroll_id, e.grade_val, e.remarks, s.id, s.name, s.grade, s.section, s.roll
    FROM eca_enrollment e JOIN students s ON s.id=e.student_id WHERE e.activity_id=? AND s.active=1 ORDER BY s.grade, s.section, s.roll, s.name`).all(id);
  if (isGT) {
    const mine = new Set(classesForTeacher(req.user.id).map(c => c.grade + "|" + (c.section || "")));
    students = students.filter(st => mine.has(st.grade + "|" + (st.section || "")));
  }
  res.json({ activity: act, instructors, students, canManage: canManageEca(req.user) });
});

// ECA incharge/instructors can view student lists (read-only) to enroll them
app.get("/api/eca/students", auth, (req, res) => {
  if (!canAccessActivity(req.user, req.query.activity || 0) && !canManageEca(req.user) && req.user.role !== "eca_instructor") {
    return res.status(403).json({ error: "Not allowed" });
  }
  const grade = req.query.grade;
  let sql = "SELECT id,name,grade,section,roll FROM students WHERE active=1 AND (status IS NULL OR status='current')";
  const params = [];
  if (grade) { sql += " AND grade=?"; params.push(Number(grade)); }
  sql += " ORDER BY grade, section, roll, name";
  const rows = db.prepare(sql).all(...params);
  const gStmt = db.prepare(`SELECT u.name, u.email FROM guardian_students g JOIN users u ON u.id=g.guardian_id WHERE g.student_id=? ORDER BY u.name`);
  res.json(rows.map(r => {
    const gs = gStmt.all(r.id);
    return { ...r, linkedGuardians: gs.map(x => x.name).join(", "), linkedGuardianEmails: gs.map(x => x.email).join(", ") };
  }));
});

app.post("/api/eca/activities/:id/instructors", auth, ecaManageOnly, (req, res) => {
  const id = Number(req.params.id);
  const { name, email, password, userId } = req.body || {};
  let uid = userId ? Number(userId) : null;
  if (!uid) {
    if (!name || !email || !password) return res.status(400).json({ error: "Name, email and password required" });
    try {
      const r = db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'eca_instructor')").run(name.trim(), email.trim().toLowerCase(), makePassword(password));
      uid = Number(r.lastInsertRowid);
    } catch { return res.status(400).json({ error: "Email already exists" }); }
  }
  try { db.prepare("INSERT INTO eca_instructors(activity_id,user_id) VALUES(?,?)").run(id, uid); } catch {}
  res.json({ id: uid });
});

app.delete("/api/eca/activities/:id/instructors/:userId", auth, ecaManageOnly, (req, res) => {
  const id = Number(req.params.id), uid = Number(req.params.userId);
  db.prepare("DELETE FROM eca_instructors WHERE activity_id=? AND user_id=?").run(id, uid);
  const remaining = db.prepare("SELECT COUNT(*) c FROM eca_instructors WHERE user_id=?").get(uid).c;
  if (remaining === 0) db.prepare("DELETE FROM users WHERE id=? AND role='eca_instructor'").run(uid);
  res.json({ ok: true });
});

app.post("/api/eca/activities/:id/enroll", auth, (req, res) => {
  const id = Number(req.params.id);
  if (!canAccessActivity(req.user, id)) return res.status(403).json({ error: "Not your activity" });
  const ids = (req.body && req.body.studentIds) || [];
  const ins = db.prepare("INSERT INTO eca_enrollment(activity_id,student_id) VALUES(?,?) ON CONFLICT(activity_id,student_id) DO NOTHING");
  let n = 0;
  for (const sid of ids) { ins.run(id, Number(sid)); n++; }
  res.json({ enrolled: n });
});

app.delete("/api/eca/activities/:id/enroll/:studentId", auth, (req, res) => {
  const id = Number(req.params.id);
  if (!canAccessActivity(req.user, id)) return res.status(403).json({ error: "Not your activity" });
  db.prepare("DELETE FROM eca_enrollment WHERE activity_id=? AND student_id=?").run(id, Number(req.params.studentId));
  res.json({ ok: true });
});

app.put("/api/eca/activities/:id/grade/:studentId", auth, (req, res) => {
  const id = Number(req.params.id);
  if (!canAccessActivity(req.user, id)) return res.status(403).json({ error: "Not your activity" });
  const { grade_val, remarks } = req.body || {};
  db.prepare("UPDATE eca_enrollment SET grade_val=?, remarks=? WHERE activity_id=? AND student_id=?").run(
    (grade_val || "").trim(), (remarks || "").trim(), id, Number(req.params.studentId));
  res.json({ ok: true });
});

app.get("/api/eca/activities/:id/attendance/:date", auth, (req, res) => {
  const id = Number(req.params.id);
  if (!canAccessActivity(req.user, id)) return res.status(403).json({ error: "Not your activity" });
  const date = req.params.date;
  const students = db.prepare(`SELECT s.id,s.name,s.grade,s.section,s.roll FROM eca_enrollment e JOIN students s ON s.id=e.student_id
    WHERE e.activity_id=? AND s.active=1 ORDER BY s.grade,s.section,s.roll,s.name`).all(id);
  const marks = {};
  for (const r of db.prepare("SELECT student_id,status FROM eca_attendance WHERE activity_id=? AND date=?").all(id, date)) marks[r.student_id] = r.status;
  res.json({ date, students: students.map(s => ({ ...s, status: marks[s.id] || null })) });
});

app.put("/api/eca/activities/:id/attendance/:date", auth, (req, res) => {
  const id = Number(req.params.id);
  if (!canAccessActivity(req.user, id)) return res.status(403).json({ error: "Not your activity" });
  const date = req.params.date;
  const marks = (req.body && req.body.marks) || {};
  const up = db.prepare(`INSERT INTO eca_attendance(activity_id,student_id,date,status) VALUES(?,?,?,?)
    ON CONFLICT(activity_id,student_id,date) DO UPDATE SET status=excluded.status`);
  const del = db.prepare("DELETE FROM eca_attendance WHERE activity_id=? AND student_id=? AND date=?");
  let n = 0;
  for (const sid of Object.keys(marks)) {
    const st = marks[sid];
    if (st === "present" || st === "absent") { up.run(id, Number(sid), date, st); n++; }
    else del.run(id, Number(sid), date);
  }
  res.json({ ok: true, saved: n });
});

app.get("/api/exams", auth, (req, res) => {
  if (req.user.role === "guardian") {
    const grades = [...new Set(guardianChildIds(req.user.id).map(id => {
      const st = db.prepare("SELECT grade FROM students WHERE id=?").get(id); return st ? st.grade : -1;
    }))];
    if (!grades.length) return res.json([]);
    const ph = grades.map(() => "?").join(",");
    const rows = db.prepare(`SELECT e.*, (SELECT COUNT(*) FROM exam_rows r WHERE r.exam_id=e.id AND r.grade IN (${ph})) AS papers
      FROM exams e WHERE EXISTS (SELECT 1 FROM exam_rows r WHERE r.exam_id=e.id AND r.grade IN (${ph})) ORDER BY e.created_at DESC`).all(...grades, ...grades);
    return res.json(rows);
  }
  if (req.user.role === "student") {
    const s = db.prepare("SELECT grade FROM students WHERE id=?").get(req.user.student_id);
    const g = s ? s.grade : -1;
    const rows = db.prepare(`SELECT e.*, (SELECT COUNT(*) FROM exam_rows r WHERE r.exam_id=e.id AND r.grade=?) AS papers
      FROM exams e WHERE EXISTS (SELECT 1 FROM exam_rows r WHERE r.exam_id=e.id AND r.grade=?) ORDER BY e.created_at DESC`).all(g, g);
    return res.json(rows);
  }
  const rows = db.prepare(`SELECT e.*, (SELECT COUNT(*) FROM exam_rows r WHERE r.exam_id=e.id) AS papers
    FROM exams e ORDER BY e.created_at DESC`).all();
  res.json(rows);
});
app.post("/api/exams", auth, adminOnly, (req, res) => {
  const { name, term } = req.body || {};
  if (!name) return res.status(400).json({ error: "Exam name required" });
  const r = db.prepare("INSERT INTO exams(name,term,created_at) VALUES(?,?,?)").run(name.trim(), (term || "").trim(), new Date().toISOString());
  res.json({ id: Number(r.lastInsertRowid) });
});
app.delete("/api/exams/:id", auth, adminOnly, (req, res) => {
  const id = Number(req.params.id);
  db.prepare("DELETE FROM exams WHERE id=?").run(id);
  db.prepare("DELETE FROM exam_rows WHERE exam_id=?").run(id);
  res.json({ ok: true });
});
app.get("/api/exams/:id", auth, (req, res) => {
  const id = Number(req.params.id);
  const exam = db.prepare("SELECT * FROM exams WHERE id=?").get(id);
  if (!exam) return res.status(404).json({ error: "Not found" });
  let rows;
  if (req.user.role === "guardian") {
    const grades = [...new Set(guardianChildIds(req.user.id).map(cid => {
      const st = db.prepare("SELECT grade FROM students WHERE id=?").get(cid); return st ? st.grade : -1;
    }))];
    const ph = grades.map(() => "?").join(",") || "-1";
    rows = db.prepare(`SELECT * FROM exam_rows WHERE exam_id=? AND grade IN (${ph}) ORDER BY grade, date, start_time, sort`).all(id, ...grades);
  } else if (req.user.role === "student") {
    const s = db.prepare("SELECT grade FROM students WHERE id=?").get(req.user.student_id);
    const g = s ? s.grade : -1;
    rows = db.prepare("SELECT * FROM exam_rows WHERE exam_id=? AND grade=? ORDER BY date, start_time, sort").all(id, g);
  } else {
    rows = db.prepare("SELECT * FROM exam_rows WHERE exam_id=? ORDER BY grade, date, start_time, sort").all(id);
  }
  res.json({ exam, rows });
});
app.put("/api/exams/:id/rows", auth, adminOnly, (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare("SELECT id FROM exams WHERE id=?").get(id)) return res.status(404).json({ error: "Not found" });
  const rows = (req.body && req.body.rows) || [];
  db.prepare("DELETE FROM exam_rows WHERE exam_id=?").run(id);
  const ins = db.prepare("INSERT INTO exam_rows(exam_id,grade,subject,date,start_time,end_time,sort) VALUES(?,?,?,?,?,?,?)");
  rows.forEach((r, i) => ins.run(id, r.grade ? Number(r.grade) : null, (r.subject || "").trim(), (r.date || "").trim(), (r.start_time || "").trim(), (r.end_time || "").trim(), i));
  res.json({ ok: true, saved: rows.length });
});

app.get("/api/homework", auth, (req, res) => {
  const { grade, section, subject } = req.query;
  let sql = "SELECT h.*, u.name AS author FROM homework h LEFT JOIN users u ON u.id=h.created_by WHERE 1=1";
  const params = [];
  if (grade) { sql += " AND h.grade=?"; params.push(Number(grade)); }
  if (section) { sql += " AND h.section=?"; params.push(String(section).toUpperCase()); }
  if (subject) { sql += " AND h.subject=?"; params.push(subject); }
  sql += " ORDER BY (h.due_date='') ASC, h.due_date ASC, h.created_at DESC";
  res.json(db.prepare(sql).all(...params));
});
app.post("/api/homework", auth, (req, res) => {
  if (!["admin", "grade_teacher", "subject_teacher"].includes(req.user.role)) return res.status(403).json({ error: "Not allowed" });
  const { grade, section, subject, title, details, due_date } = req.body || {};
  if (!grade || !title) return res.status(400).json({ error: "Grade and title required" });
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, Number(grade), section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  if (req.user.role === "subject_teacher" && !teacherCanEditSubject(req.user.id, Number(grade), section, subject)) {
    return res.status(403).json({ error: "You can only post homework for your assigned subjects" });
  }
  const r = db.prepare("INSERT INTO homework(grade,section,subject,title,details,due_date,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)").run(
    Number(grade), (section || "").trim().toUpperCase(), (subject || "").trim(), title.trim(), (details || "").trim(), (due_date || "").trim(), req.user.id, new Date().toISOString());
  try {
    const aud = audienceForStudents(studentsOf(Number(grade), (section || "").trim()));
    notifyUsers(aud, "homework",
      `Homework: ${title.trim()}${subject ? " · " + String(subject).trim() : ""}`,
      `Grade ${grade}${section ? " – " + String(section).trim().toUpperCase() : ""}${due_date ? " · due " + due_date : ""}`, "#/homework");
  } catch {}
  res.json({ id: Number(r.lastInsertRowid) });
});
app.delete("/api/homework/:id", auth, (req, res) => {
  const hw = db.prepare("SELECT * FROM homework WHERE id=?").get(Number(req.params.id));
  if (!hw) return res.json({ ok: true });
  const owner = hw.created_by === req.user.id;
  if (req.user.role !== "admin" && !owner) {
    if (!(req.user.role === "grade_teacher" && isGradeTeacherOf(req.user.id, hw.grade, hw.section))) {
      return res.status(403).json({ error: "Not allowed" });
    }
  }
  db.prepare("DELETE FROM homework WHERE id=?").run(Number(req.params.id));
  res.json({ ok: true });
});

app.get("/api/notices", auth, (req, res) => {
  if (req.user.role === "guardian") {
    const grades = [...new Set(guardianChildIds(req.user.id).map(cid => {
      const st = db.prepare("SELECT grade FROM students WHERE id=?").get(cid); return st ? st.grade : -1;
    }))];
    const ph = grades.map(() => "?").join(",") || "-1";
    const rows = db.prepare(`SELECT n.*, u.name AS author FROM notices n LEFT JOIN users u ON u.id=n.created_by
      WHERE n.grade IS NULL OR n.grade IN (${ph}) ORDER BY n.pinned DESC, n.created_at DESC`).all(...grades);
    return res.json(rows);
  }
  let grade = null;
  if (req.user.role === "student") {
    const s = db.prepare("SELECT grade FROM students WHERE id=?").get(req.user.student_id);
    grade = s ? s.grade : -1;
  }
  let rows;
  if (grade !== null) {
    rows = db.prepare(`SELECT n.*, u.name AS author FROM notices n LEFT JOIN users u ON u.id=n.created_by
      WHERE n.grade IS NULL OR n.grade=? ORDER BY n.pinned DESC, n.created_at DESC`).all(grade);
  } else {
    rows = db.prepare(`SELECT n.*, u.name AS author FROM notices n LEFT JOIN users u ON u.id=n.created_by
      ORDER BY n.pinned DESC, n.created_at DESC`).all();
  }
  res.json(rows);
});
app.post("/api/notices", auth, (req, res) => {
  if (!["admin", "grade_teacher"].includes(req.user.role)) return res.status(403).json({ error: "Not allowed" });
  const { title, body, grade, pinned } = req.body || {};
  if (!title) return res.status(400).json({ error: "Title required" });
  const r = db.prepare("INSERT INTO notices(title,body,grade,pinned,created_by,created_at) VALUES(?,?,?,?,?,?)").run(
    title.trim(), (body || "").trim(), grade ? Number(grade) : null, pinned ? 1 : 0, req.user.id, new Date().toISOString());
  try {
    let audience;
    if (grade) {
      audience = audienceForStudents(studentsOf(Number(grade), ""));
      audience = audience.concat(db.prepare("SELECT DISTINCT grade_teacher_id AS id FROM classes WHERE grade=? AND grade_teacher_id IS NOT NULL").all(Number(grade)).map(x => x.id));
    } else {
      audience = db.prepare("SELECT id FROM users").all().map(x => x.id);
    }
    notifyUsers(audience.filter(id => id !== req.user.id), "notice",
      (grade ? `Grade ${grade} notice: ` : "Notice: ") + title.trim(), (body || "").trim().slice(0, 120), "#/notices");
  } catch {}
  res.json({ id: Number(r.lastInsertRowid) });
});
app.delete("/api/notices/:id", auth, (req, res) => {
  const n = db.prepare("SELECT * FROM notices WHERE id=?").get(Number(req.params.id));
  if (!n) return res.json({ ok: true });
  if (req.user.role !== "admin" && n.created_by !== req.user.id) return res.status(403).json({ error: "Not allowed" });
  db.prepare("DELETE FROM notices WHERE id=?").run(Number(req.params.id));
  res.json({ ok: true });
});

app.get("/api/timetable/:grade/:section", auth, (req, res) => {
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  const rows = db.prepare("SELECT * FROM timetable WHERE grade=? AND section=? ORDER BY day, period").all(grade, section);
  res.json(rows);
});
app.put("/api/timetable/:grade/:section", auth, gradeTeacherOrAdmin, (req, res) => {
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  if (req.user.role === "grade_teacher" && !isGradeTeacherOf(req.user.id, grade, section)) {
    return res.status(403).json({ error: "Not your class" });
  }
  const cells = (req.body && req.body.cells) || [];
  db.prepare("DELETE FROM timetable WHERE grade=? AND section=?").run(grade, section);
  const ins = db.prepare("INSERT INTO timetable(grade,section,day,period,subject,teacher) VALUES(?,?,?,?,?,?)");
  let n = 0;
  for (const c of cells) {
    if (!c.subject && !c.teacher) continue;
    ins.run(grade, section, Number(c.day), Number(c.period), (c.subject || "").trim(), (c.teacher || "").trim());
    n++;
  }
  res.json({ ok: true, saved: n });
});
app.get("/api/my/timetable", auth, studentOnly, (req, res) => {
  const s = db.prepare("SELECT grade,section FROM students WHERE id=?").get(req.user.student_id);
  if (!s) return res.json({ rows: [], grade: null, section: null });
  const rows = db.prepare("SELECT * FROM timetable WHERE grade=? AND section=? ORDER BY day, period").all(s.grade, s.section || "");
  res.json({ rows, grade: s.grade, section: s.section });
});

app.get("/api/teacher/classes", auth, (req, res) => {
  const seen = {};
  if (req.user.role === "grade_teacher" || req.user.role === "admin") {
    for (const c of classesForTeacher(req.user.id)) seen[c.grade + "|" + c.section] = { grade: c.grade, section: c.section, subjects: [] };
  }
  for (const s of subjectsForTeacher(req.user.id)) {
    const k = s.grade + "|" + (s.section || "");
    if (!seen[k]) seen[k] = { grade: s.grade, section: s.section || "", subjects: [] };
    seen[k].subjects.push(s.subject);
  }
  res.json(Object.values(seen));
});

app.put("/api/timetable/my-schedule", auth, (req, res) => {
  if (req.user.role !== "subject_teacher") return res.status(403).json({ error: "Subject teachers only" });
  const teacherName = req.user.name;
  const allowed = new Set(subjectsForTeacher(req.user.id).map(s => s.grade + "|" + (s.section || "") + "|" + s.subject));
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
  db.prepare("DELETE FROM timetable WHERE teacher=?").run(teacherName);
  const up = db.prepare(`INSERT INTO timetable(grade,section,day,period,subject,teacher) VALUES(?,?,?,?,?,?)
    ON CONFLICT(grade,section,day,period) DO UPDATE SET subject=excluded.subject, teacher=excluded.teacher`);
  let saved = 0;
  for (const c of valid) {
    const existing = db.prepare("SELECT * FROM timetable WHERE grade=? AND section=? AND day=? AND period=?").get(c.grade, c.section, c.day, c.period);
    if (existing && existing.teacher !== teacherName) {
      conflicts.push(`Grade ${c.grade}${c.section ? " " + c.section : ""} ${WEEKDAY_NAMES[c.day]} period ${c.period} is already taken by ${existing.subject}`);
      continue;
    }
    up.run(c.grade, c.section, c.day, c.period, c.subject, teacherName);
    saved++;
  }
  res.json({ ok: true, saved, conflicts });
});

app.put("/api/timetable/mine/:grade/:section", auth, (req, res) => {
  if (req.user.role !== "subject_teacher") return res.status(403).json({ error: "Subject teachers only" });
  const grade = Number(req.params.grade);
  const section = String(req.params.section === "-" ? "" : req.params.section).toUpperCase();
  const mySubjects = new Set(subjectsForTeacher(req.user.id)
    .filter(s => s.grade === grade && (s.section || "") === section).map(s => s.subject));
  if (!mySubjects.size) return res.status(403).json({ error: "You are not assigned to this class" });
  const teacherName = req.user.name;
  const cells = (req.body && req.body.cells) || [];
  const conflicts = [];
  const toSet = [];
  for (const c of cells) {
    const day = Number(c.day), period = Number(c.period);
    const subject = (c.subject || "").trim();
    const existing = db.prepare("SELECT * FROM timetable WHERE grade=? AND section=? AND day=? AND period=?").get(grade, section, day, period);
    if (!subject) {
      if (existing && existing.teacher === teacherName && mySubjects.has(existing.subject)) toSet.push({ day, period, clear: true });
      continue;
    }
    if (!mySubjects.has(subject)) { conflicts.push(`You cannot place "${subject}" (not your subject)`); continue; }
    if (existing && !(existing.teacher === teacherName || mySubjects.has(existing.subject))) {
      conflicts.push(`${WEEKDAY_NAMES[day]} period ${period} is already taken by ${existing.subject}`); continue;
    }
    const clash = db.prepare("SELECT grade,section FROM timetable WHERE teacher=? AND day=? AND period=? AND NOT (grade=? AND section=?)").get(teacherName, day, period, grade, section);
    if (clash) { conflicts.push(`You are already teaching Grade ${clash.grade}${clash.section ? " " + clash.section : ""} on ${WEEKDAY_NAMES[day]} period ${period}`); continue; }
    toSet.push({ day, period, subject });
  }
  if (conflicts.length) return res.status(409).json({ error: conflicts.join("; ") });
  const up = db.prepare(`INSERT INTO timetable(grade,section,day,period,subject,teacher) VALUES(?,?,?,?,?,?)
    ON CONFLICT(grade,section,day,period) DO UPDATE SET subject=excluded.subject, teacher=excluded.teacher`);
  const del = db.prepare("DELETE FROM timetable WHERE grade=? AND section=? AND day=? AND period=?");
  let n = 0;
  for (const c of toSet) {
    if (c.clear) del.run(grade, section, c.day, c.period);
    else { up.run(grade, section, c.day, c.period, c.subject, teacherName); n++; }
  }
  res.json({ ok: true, saved: n });
});

app.get("/api/my-routine", auth, (req, res) => {
  if (req.user.role !== "subject_teacher") return res.status(403).json({ error: "Subject teachers only" });
  const mine = subjectsForTeacher(req.user.id);
  const classes = [];
  const seen = {};
  for (const s of mine) {
    const k = s.grade + "|" + (s.section || "");
    if (!seen[k]) { seen[k] = { grade: s.grade, section: s.section || "", subjects: [] }; classes.push(seen[k]); }
    seen[k].subjects.push(s.subject);
  }
  const slots = db.prepare("SELECT grade,section,day,period,subject FROM timetable WHERE teacher=? ORDER BY day,period").all(req.user.name)
    .filter(r => mine.some(s => s.grade === r.grade && (s.section || "") === (r.section || "") && s.subject === r.subject));
  res.json({ classes, slots });
});

app.put("/api/timetable/mine-all", auth, (req, res) => {
  if (req.user.role !== "subject_teacher") return res.status(403).json({ error: "Subject teachers only" });
  const teacherName = req.user.name;
  const mine = subjectsForTeacher(req.user.id);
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
    const existing = db.prepare("SELECT * FROM timetable WHERE grade=? AND section=? AND day=? AND period=?").get(grade, section, Number(c.day), Number(c.period));
    if (existing && existing.teacher !== teacherName) {
      return res.status(409).json({ error: `Grade ${grade}${section ? " " + section : ""} ${WEEKDAY_NAMES[Number(c.day)]} period ${c.period} is already taken by ${existing.subject}` });
    }
  }
  // remove this teacher's own existing slots (only their assigned class-subjects)
  const delStmt = db.prepare("DELETE FROM timetable WHERE grade=? AND section=? AND subject=? AND teacher=?");
  for (const s of mine) delStmt.run(s.grade, s.section || "", s.subject, teacherName);
  // insert the new routine
  const up = db.prepare(`INSERT INTO timetable(grade,section,day,period,subject,teacher) VALUES(?,?,?,?,?,?)
    ON CONFLICT(grade,section,day,period) DO UPDATE SET subject=excluded.subject, teacher=excluded.teacher`);
  let n = 0;
  for (const c of cells) {
    if (!c.subject) continue;
    up.run(Number(c.grade), String(c.section || "").toUpperCase(), Number(c.day), Number(c.period), c.subject, teacherName);
    n++;
  }
  res.json({ ok: true, saved: n });
});

app.get("/api/today", auth, (req, res) => {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const mmdd = today.slice(5);
  const weekAhead = new Date(now.getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const jsDay = now.getDay();
  const ttDay = jsDay >= 1 && jsDay <= 5 ? jsDay - 1 : null;

  const out = { date: today, weekday: now.toLocaleDateString("en-US", { weekday: "long" }), isSchoolDay: ttDay !== null };

  if (req.user.role === "student") {
    const s = db.prepare("SELECT * FROM students WHERE id=?").get(req.user.student_id);
    if (!s) return res.json(out);
    out.periods = ttDay === null ? [] : db.prepare("SELECT period,subject,teacher FROM timetable WHERE grade=? AND section=? AND day=? ORDER BY period").all(s.grade, s.section || "", ttDay);
    out.homeworkDue = db.prepare(`SELECT title,subject,due_date FROM homework WHERE grade=? AND (section='' OR section=?) AND due_date>=? AND due_date<=? ORDER BY due_date`).all(s.grade, s.section || "", today, weekAhead);
    out.examsSoon = db.prepare(`SELECT r.date, r.subject, r.start_time, e.name FROM exam_rows r JOIN exams e ON e.id=r.exam_id
      WHERE r.grade=? AND r.date>=? AND r.date<=? ORDER BY r.date, r.start_time`).all(s.grade, today, weekAhead);
    out.notices = db.prepare(`SELECT title, pinned FROM notices WHERE grade IS NULL OR grade=? ORDER BY pinned DESC, created_at DESC LIMIT 4`).all(s.grade);
    return res.json(out);
  }

  if (req.user.role === "subject_teacher") {
    if (ttDay !== null) {
      out.periods = db.prepare("SELECT period,subject,grade,section FROM timetable WHERE teacher=? AND day=? ORDER BY period").all(req.user.name, ttDay);
    } else out.periods = [];
    out.notices = db.prepare("SELECT title, pinned FROM notices ORDER BY pinned DESC, created_at DESC LIMIT 4").all();
    return res.json(out);
  }

  if (req.user.role === "eca_incharge" || req.user.role === "eca_instructor") {
    out.notices = db.prepare("SELECT title, pinned FROM notices ORDER BY pinned DESC, created_at DESC LIMIT 4").all();
    return res.json(out);
  }

  // admin and grade teacher
  let classes = null;
  if (req.user.role === "grade_teacher") classes = classesForTeacher(req.user.id);

  let bSql = "SELECT name,grade,section,dob FROM students WHERE active=1 AND (status IS NULL OR status='current') AND dob LIKE ?";
  const bParams = ["%-" + mmdd];
  if (classes) {
    if (!classes.length) { out.birthdays = []; }
    else {
      bSql += " AND (" + classes.map(() => "(grade=? AND section=?)").join(" OR ") + ")";
      classes.forEach(c => bParams.push(c.grade, c.section));
    }
  }
  if (out.birthdays === undefined) out.birthdays = db.prepare(bSql).all(...bParams);

  const classList = classes || db.prepare("SELECT grade,section FROM classes ORDER BY grade,section").all();
  out.attendanceToday = classList.map(c => {
    const total = db.prepare("SELECT COUNT(*) n FROM students WHERE active=1 AND (status IS NULL OR status='current') AND grade=? AND section=?").get(c.grade, c.section).n;
    const marked = db.prepare(`SELECT COUNT(*) n FROM attendance a JOIN students s ON s.id=a.student_id
      WHERE a.date=? AND s.grade=? AND s.section=?`).get(today, c.grade, c.section).n;
    const absent = db.prepare(`SELECT COUNT(*) n FROM attendance a JOIN students s ON s.id=a.student_id
      WHERE a.date=? AND a.status='absent' AND s.grade=? AND s.section=?`).get(today, c.grade, c.section).n;
    return { grade: c.grade, section: c.section, total, marked, absent, taken: marked > 0 };
  });

  out.examsSoon = db.prepare(`SELECT r.date, r.grade, r.subject, e.name FROM exam_rows r JOIN exams e ON e.id=r.exam_id
    WHERE r.date>=? AND r.date<=? ORDER BY r.date LIMIT 8`).all(today, weekAhead);
  out.homeworkDue = db.prepare(`SELECT title, grade, section, due_date FROM homework WHERE due_date>=? AND due_date<=? ORDER BY due_date LIMIT 8`).all(today, weekAhead);
  out.notices = db.prepare("SELECT title, pinned FROM notices ORDER BY pinned DESC, created_at DESC LIMIT 4").all();
  res.json(out);
});

app.get("/api/stats", auth, (req, res) => {
  if (req.user.role === "grade_teacher") {
    const classes = classesForTeacher(req.user.id);
    let students = 0, reports = 0;
    const byGrade = [];
    for (const c of classes) {
      const cnt = db.prepare("SELECT COUNT(*) n FROM students WHERE active=1 AND grade=? AND section=?").get(c.grade, c.section).n;
      students += cnt;
      byGrade.push({ grade: c.grade, section: c.section, c: cnt });
      reports += db.prepare(`SELECT COUNT(*) n FROM reports r JOIN students s ON s.id=r.student_id
        WHERE s.grade=? AND s.section=?`).get(c.grade, c.section).n;
    }
    return res.json({ students, reports, byGrade, classCount: classes.length, teacherCount: 0, term: getSetting("current_term") || "", myClasses: classes });
  }
  const students = db.prepare("SELECT COUNT(*) c FROM students WHERE active=1").get().c;
  const reports = db.prepare("SELECT COUNT(*) c FROM reports").get().c;
  const byGrade = db.prepare("SELECT grade, COUNT(*) c FROM students WHERE active=1 GROUP BY grade ORDER BY grade").all();
  const classCount = db.prepare("SELECT COUNT(*) c FROM classes").get().c;
  const teacherCount = db.prepare("SELECT COUNT(*) c FROM users WHERE role IN ('grade_teacher','subject_teacher')").get().c;
  const term = getSetting("current_term") || "";
  const enteredThisTerm = db.prepare("SELECT COUNT(*) c FROM reports WHERE term=?").get(term).c;
  const recent = db.prepare(`SELECT s.name, s.grade, s.section, r.term, r.updated_at
    FROM reports r JOIN students s ON s.id=r.student_id WHERE s.active=1
    ORDER BY r.updated_at DESC LIMIT 6`).all();
  res.json({ students, reports, byGrade, classCount, teacherCount, term, enteredThisTerm, recent });
});

app.get(/^\/(?!api\/).*/, (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use((err, req, res, next) => {
  if (err && err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON body" });
  console.error(err);
  res.status(500).json({ error: "Server error" });
});

const server = app.listen(PORT, "0.0.0.0", () => {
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

