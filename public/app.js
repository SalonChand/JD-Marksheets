window.__jdStart = Date.now();
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const GRADES = ["A+", "A", "B+", "B", "C+", "C", "D", "NG", "NA"];
const GP = { "A+": 4.0, "A": 3.6, "B+": 3.2, "B": 2.8, "C+": 2.4, "C": 2.0, "D": 1.6, "NG": 0 };
const TIERS = [["A+", 4.0], ["A", 3.6], ["B+", 3.2], ["B", 2.8], ["C+", 2.4], ["C", 2.0], ["D", 1.6], ["NG", 0]];
const TERMS = ["First Term", "Second Term", "Final Term"];

let TOKEN = localStorage.getItem("jd_token") || "";
let USER = null;
let SETTINGS = {};
let SCALE = [];
let CONTEXT = { role: "admin" };

function showVitals() {
  let old = document.getElementById("vitals-pane");
  if (old) { old.remove(); return; }
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);";
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const saTop = cs.paddingTop, saBottom = cs.paddingBottom;
  probe.remove();
  const vv = window.visualViewport;
  const lines = [
    ["innerHeight", window.innerHeight],
    ["outerHeight", window.outerHeight],
    ["screen.height", screen.height],
    ["screen.availHeight", screen.availHeight],
    ["visualViewport.h", vv ? Math.round(vv.height) : "n/a"],
    ["vv.offsetTop", vv ? Math.round(vv.offsetTop) : "n/a"],
    ["safe-area top", saTop],
    ["safe-area bottom", saBottom],
    ["standalone", String(navigator.standalone)],
    ["dpr", window.devicePixelRatio],
    ["app version", "v59"]
  ];
  const pane = document.createElement("div");
  pane.id = "vitals-pane";
  pane.style.cssText = "position:fixed;top:70px;left:12px;right:12px;z-index:9999;background:#3d1e0c;color:#f3e6c8;border:1px solid #b7891f;border-radius:14px;padding:14px 16px;font:13px/1.7 monospace;box-shadow:0 8px 30px rgba(0,0,0,.4)";
  pane.innerHTML = lines.map(([k, v]) => `<div>${k}: <b style="color:#e7c568">${v}</b></div>`).join("") +
    `<button style="margin-top:10px;background:#b7891f;color:#3d1e0c;border:0;border-radius:8px;padding:7px 14px;font-weight:700" onclick="this.parentNode.remove()">Close</button>`;
  document.body.appendChild(pane);
}

function fitShell() {
  try {
    document.documentElement.style.setProperty("--shellh", window.innerHeight + "px");
  } catch {}
}
try { if (TOKEN && window.AndroidBridge && AndroidBridge.setAuth) AndroidBridge.setAuth(TOKEN, location.origin); } catch {}
window.addEventListener("resize", fitShell);
window.addEventListener("orientationchange", () => setTimeout(fitShell, 300));
if (window.visualViewport) window.visualViewport.addEventListener("resize", fitShell);
fitShell();
function gtClasses() {
  return isGradeTeacher() && CONTEXT.classes && CONTEXT.classes.length ? CONTEXT.classes : null;
}
function gtClassField(id, grade, section, width) {
  const cls = gtClasses();
  if (!cls) return null;
  if (cls.length === 1) {
    const c = cls[0];
    return `<label class="field shrink" style="width:${width || 190}px"><span>Class</span><input value="Grade ${c.grade}${c.section ? " – " + esc(c.section) : ""}" disabled></label><input type="hidden" id="${id}-g" value="${c.grade}"><input type="hidden" id="${id}-s" value="${esc(c.section || "")}">`;
  }
  return `<label class="field shrink" style="width:${width || 200}px"><span>Class</span>
    <select id="${id}">${cls.map(c => `<option value="${c.grade}|${c.section || ""}" ${String(c.grade) === String(grade) && (c.section || "") === (section || "") ? "selected" : ""}>Grade ${c.grade}${c.section ? " – " + esc(c.section) : ""}</option>`).join("")}</select></label>`;
}
function gtClassValue(id) {
  const sel = $("#" + id);
  if (sel) { const [g, sec] = sel.value.split("|"); return { grade: g, section: sec }; }
  if ($("#" + id + "-g")) return { grade: $("#" + id + "-g").value, section: $("#" + id + "-s").value };
  return null;
}
function gtDefault(paramsObj) {
  const cls = gtClasses();
  if (cls && !paramsObj.get("grade")) return { grade: String(cls[0].grade), section: cls[0].section || "" };
  return null;
}
function gradeChoices() {
  if (isGradeTeacher() && CONTEXT.classes && CONTEXT.classes.length) {
    return [...new Set(CONTEXT.classes.map(c => c.grade))].sort((a, b) => a - b);
  }
  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
}

const isAdmin = () => USER && USER.role === "admin";
const isGradeTeacher = () => USER && USER.role === "grade_teacher";
const isSubjectTeacher = () => USER && USER.role === "subject_teacher";
const isEcaIncharge = () => USER && USER.role === "eca_incharge";
const isEcaInstructor = () => USER && USER.role === "eca_instructor";
const isEcaRole = () => isEcaIncharge() || isEcaInstructor();
const isStudent = () => USER && USER.role === "student";
const isGuardian = () => USER && USER.role === "guardian";
const canManageClass = () => isAdmin() || isGradeTeacher();
const canManageEca = () => isAdmin() || isEcaIncharge();

const API_BASE = (typeof window !== "undefined" && window.JD_API_BASE) ? window.JD_API_BASE.replace(/\/$/, "") : "";
// Rarely-changing GETs are reused for a short time (and identical in-flight
// requests share one fetch). Any write (POST/PUT/DELETE) clears the cache.
const API_CACHE = new Map();
const API_CACHE_RULES = [[/^\/curriculum\//, 300000], [/^\/grade-scale$/, 600000], [/^\/settings$/, 120000],
  [/^\/my-classes$/, 120000], [/^\/batches$/, 120000], [/^\/today$/, 45000], [/^\/guardian\/children$/, 30000]];
function apiCacheTtl(path) { for (const [re, ttl] of API_CACHE_RULES) if (re.test(path)) return ttl; return 0; }
async function api(path, opts = {}) {
  const method = (opts.method || "GET").toUpperCase();
  if (method !== "GET") API_CACHE.clear();
  const ttl = method === "GET" ? apiCacheTtl(path) : 0;
  if (ttl) {
    const hit = API_CACHE.get(path);
    if (hit && Date.now() - hit.t < ttl) return hit.p;
    const p = apiFetch(path, opts);
    API_CACHE.set(path, { t: Date.now(), p });
    p.catch(() => API_CACHE.delete(path));
    return p;
  }
  return apiFetch(path, opts);
}
async function apiFetch(path, opts = {}) {
  const res = await fetch(API_BASE + "/api" + path, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(TOKEN ? { Authorization: "Bearer " + TOKEN } : {}),
      ...(opts.headers || {})
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  if (res.status === 401 && !path.startsWith("/login")) {
    logout();
    throw new Error("Session expired");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

function logout() {
  API_CACHE.clear();
  TOKEN = "";
  USER = null;
  localStorage.removeItem("jd_token");
  try { if (window.AndroidBridge && AndroidBridge.clearAuth) AndroidBridge.clearAuth(); } catch {}
  location.hash = "#/login";
  render();
}

function finalFrom(th, pr) {
  const a = GP[th], b = GP[pr];
  if (a === undefined && b === undefined) return null;
  const avg = a === undefined ? b : b === undefined ? a : (a + b) / 2;
  for (const [g, p] of TIERS) if (avg >= p - 1e-9) return { grade: g, point: p };
  return { grade: "NG", point: 0 };
}

function computeGPA(cur, marks) {
  let sum = 0, credits = 0;
  const rows = cur.subjects.map(s => {
    const m = marks[s.name] || {};
    const credit = m.credit !== undefined && m.credit !== "" ? Number(m.credit) : s.credit;
    const fin = m.final && GP[m.final] !== undefined ? { grade: m.final, point: GP[m.final] } : finalFrom(m.th, m.pr);
    if (fin && m.th !== "NA" && credit > 0) {
      sum += fin.point * credit;
      credits += credit;
    }
    return { subject: s.name, credit, th: m.th || "", pr: m.pr || "", final: fin ? fin.grade : "", point: fin ? fin.point.toFixed(1) : "", ref: m.ref || "" };
  });
  return { rows, gpa: credits ? (sum / credits).toFixed(2) : "" };
}

const ICONS = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-7h6v7"/></svg>',
  students: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.7-3.6 3.4-5.5 6.5-5.5s5.8 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M17.7 14.8c2.1.7 3.5 2.3 3.9 5.2"/></svg>',
  marks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h7"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 0 2 2h13"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><rect x="7" y="11" width="3" height="6"/><rect x="12" y="7" width="3" height="10"/><rect x="17" y="13" width="3" height="4"/></svg>',
  print: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9V3h12v6"/><rect x="4" y="9" width="16" height="8" rx="1"/><path d="M8 17h8v4H8z"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 4v16"/></svg>',
  teacher: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M8 14l2 2 4-4"/></svg>',
  clip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM8 12h8M8 16h5"/></svg>',
  exam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16v16H4z"/><path d="M4 9h16M9 4v16"/></svg>',
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z"/></svg>'
};

function inboxNavLink(active) {
  return `<a href="#/inbox" class="${active === "inbox" ? "active" : ""}">${ICONS.bell}<span>Inbox</span><span class="nav-badge" data-bell hidden></span></a>`;
}
function navLinks(active) {
  const link = (route, icon, label) => `<a href="#/${route}" class="${active === route ? "active" : ""}">${icon} ${label}</a>`;
  if (isStudent()) {
    return link("dashboard", ICONS.home, "Home") + link("myresults", ICONS.print, "My Results") + link("homework", ICONS.clip, "Homework") + link("exams", ICONS.exam, "Exam Routine") + link("timetable", ICONS.grid, "Timetable") + link("notices", ICONS.bell, "Notices");
  }
  if (isGuardian()) {
    return link("dashboard", ICONS.home, "Home") + link("gresults", ICONS.print, "Results") + link("gatt", ICONS.calendar, "Attendance") + link("gleave", ICONS.clip, "Leave") + link("ghw", ICONS.clip, "Homework") + link("exams", ICONS.exam, "Exam Routine") + link("gtt", ICONS.grid, "Timetable") + link("notices", ICONS.bell, "Notices");
  }
  if (isSubjectTeacher()) {
    return link("dashboard", ICONS.home, "Dashboard") + link("marks", ICONS.marks, "My Subjects") + link("homework", ICONS.clip, "Homework") + link("exams", ICONS.exam, "Exam Routine") + link("timetable", ICONS.grid, "Timetable") + link("notices", ICONS.bell, "Notices") + link("analytics", ICONS.chart, "Analytics");
  }
  if (isEcaRole()) {
    return link("dashboard", ICONS.home, "Dashboard") + link("eca", ICONS.star, "ECA Activities");
  }
  let links = link("dashboard", ICONS.home, "Dashboard") +
    link("students", ICONS.students, "Students") +
    link("marks", ICONS.marks, "Marks Entry") +
    link("attendance", ICONS.calendar, "Attendance") +
    link("leave", ICONS.clip, "Leave requests") +
    link("homework", ICONS.clip, "Homework") +
    link("exams", ICONS.exam, "Exam Routine") +
    link("timetable", ICONS.grid, "Timetable") +
    link("notices", ICONS.bell, "Notices") +
    link("analytics", ICONS.chart, "Analytics") +
    link("reports", ICONS.print, "Reports") +
    link("classes", ICONS.people, "Classes") +
    link("teachers", ICONS.teacher, "Teachers") +
    link("eca", ICONS.star, "ECA");
  if (isAdmin()) links += link("curriculum", ICONS.book, "Curriculum");
  links += link("settings", ICONS.gear, "Settings");
  return links;
}

function bottomTabs(active) {
  const item = (route, icon, label) => `
    <a href="#/${route}" class="tb-item ${active === route ? "on" : ""}" aria-label="${label}" ${active === route ? 'aria-current="page"' : ""}>
      <span class="tb-ico">${icon}</span>
      <span class="tb-lbl">${label}</span>
    </a>`;
  let items;
  if (isStudent()) {
    items = item("dashboard", ICONS.home, "Home") + item("myresults", ICONS.print, "Results") + item("homework", ICONS.clip, "Homework") + item("exams", ICONS.exam, "Exams");
  } else if (isGuardian()) {
    items = item("dashboard", ICONS.home, "Home") + item("gresults", ICONS.print, "Results") + item("gatt", ICONS.calendar, "Attend.") + item("ghw", ICONS.clip, "Homework");
  } else if (isSubjectTeacher()) {
    items = item("dashboard", ICONS.home, "Home") + item("marks", ICONS.marks, "Subjects") + item("analytics", ICONS.chart, "Stats");
  } else if (isEcaRole()) {
    items = item("dashboard", ICONS.home, "Home") + item("eca", ICONS.star, "ECA");
  } else {
    items = item("dashboard", ICONS.home, "Home") +
      item("students", ICONS.students, "Students") +
      item("marks", ICONS.marks, "Marks") +
      item("eca", ICONS.star, "ECA") +
      item("classes", ICONS.grid, "Classes");
  }
  return `<nav class="tabbar" role="navigation" aria-label="Primary">${items}</nav>`;
}

function shell(active, content) {
  const roleLabel = USER.role === "admin" ? "Administrator" : USER.role === "grade_teacher" ? "Grade Teacher" : USER.role === "subject_teacher" ? "Subject Teacher" : USER.role === "eca_incharge" ? "ECA Incharge" : USER.role === "eca_instructor" ? "ECA Instructor" : USER.role === "student" ? "Student" : USER.role === "guardian" ? "Guardian" : "Teacher";
  return `
  <div class="mobile-top"><button id="menu-toggle">≡</button><span class="t">John Dewey Marksheets</span>
    <a href="#/inbox" id="bell-btn" aria-label="Notifications">${ICONS.bell}<span id="bell-badge" class="bell-badge" hidden></span></a></div>
  <aside class="sidebar" id="sidebar">
    <div class="brand">
      <img src="/logo.png" alt="">
      <div class="name">John Dewey<br>H.S. School</div>
      <div class="sub">Marksheets</div>
    </div>
    <nav>${navLinks(active)}${inboxNavLink(active)}</nav>
    <div class="foot">
      <div class="who">${esc(USER.name)}</div>
      <div>${esc(roleLabel)}</div>
      <button id="logout-btn">Sign out</button>
    </div>
  </aside>
  <main class="main">${content}</main>
  ${bottomTabs(active)}`;
}

function mountShell() {
  const title = document.querySelector(".mobile-top .mt-title") || document.querySelector(".mobile-top span") || document.querySelector(".mobile-top");
  if (title && !title.dataset.vt) {
    title.dataset.vt = "1";
    let taps = 0, timer = null;
    title.addEventListener("click", () => {
      taps++;
      clearTimeout(timer);
      timer = setTimeout(() => { taps = 0; }, 1200);
      if (taps >= 3) { taps = 0; showVitals(); }
    });
  }
  const t = $("#menu-toggle"), sb = $("#sidebar");
  if (t) t.onclick = () => {
    sb.classList.toggle("open");
    let ov = $(".overlay");
    if (sb.classList.contains("open") && !ov) {
      ov = document.createElement("div");
      ov.className = "overlay";
      ov.onclick = () => { sb.classList.remove("open"); ov.remove(); };
      $("#app").insertBefore(ov, sb);
    } else if (ov) ov.remove();
  };
  const lb = $("#logout-btn");
  if (lb) lb.onclick = logout;
  refreshBell();
}

async function refreshBell() {
  if (!TOKEN) return;
  try {
    const r = await api("/notifications/unread-count");
    const n = r.unread || 0;
    const b1 = document.getElementById("bell-badge");
    if (b1) { b1.textContent = n > 99 ? "99+" : n; b1.hidden = !n; }
    document.querySelectorAll("[data-bell]").forEach(el => { el.textContent = n > 99 ? "99+" : n; el.hidden = !n; });
  } catch {}
}

function gradeSelect(name, value, opts = GRADES) {
  return `<select class="grade-select" data-k="${esc(name)}">
    <option value=""></option>
    ${opts.map(g => `<option ${g === value ? "selected" : ""}>${g}</option>`).join("")}
  </select>`;
}

async function viewLogin() {
  setPrintMode(false);
  $("#app").innerHTML = `
  <div class="login-wrap">
    <div class="login-card">
      <img src="/logo.png" alt="John Dewey H.S. School">
      <h1>Marksheet System</h1>
      <div class="sub">Leadership · Character · Service</div>
      <div id="login-msg"></div>
      <form id="login-form">
        <label class="field"><span>Email</span><input type="email" name="email" required autocomplete="username"></label>
        <label class="field"><span>Password</span><input type="password" name="password" required autocomplete="current-password"></label>
        <button class="btn gold" id="login-btn" type="submit"><span class="btn-label">Sign in</span></button>
      </form>
    </div>
  </div>`;
  $("#login-form").onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = $("#login-btn");
    $("#login-msg").innerHTML = "";
    btn.disabled = true;
    btn.classList.add("loading");
    btn.innerHTML = '<span class="spinner"></span><span class="btn-label">Signing in…</span>';
    const slow = setTimeout(() => {
      $("#login-msg").innerHTML = `<div class="msg">Waking up the server, this can take up to a minute on the first sign-in of the day…</div>`;
    }, 4000);
    try {
      const r = await api("/login", { method: "POST", body: { email: f.get("email"), password: f.get("password") } });
      clearTimeout(slow);
      TOKEN = r.token;
      USER = null;
      localStorage.setItem("jd_token", TOKEN);
      try { if (window.AndroidBridge && AndroidBridge.setAuth) AndroidBridge.setAuth(TOKEN, location.origin); } catch {}
      location.hash = "#/dashboard";
    } catch (err) {
      clearTimeout(slow);
      btn.disabled = false;
      btn.classList.remove("loading");
      btn.innerHTML = '<span class="btn-label">Sign in</span>';
      $("#login-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`;
    }
  };
}

function todaySection(t) {
  if (!t) return "";
  const chunks = [];
  const dateLine = `${t.weekday}, ${t.date}${t.isSchoolDay === false ? " · Holiday" : ""}`;

  if (t.periods) {
    chunks.push(`<div class="today-block"><h3>Today's periods</h3>
      ${t.periods.length ? `<div class="today-periods">${t.periods.map(p =>
        `<span class="tp"><b>P${p.period}</b> ${esc(p.subject || "")}${p.grade ? ` <i>(Grade ${p.grade}${p.section ? " " + esc(p.section) : ""})</i>` : p.teacher ? ` <i>${esc(p.teacher)}</i>` : ""}</span>`).join("")}</div>`
      : `<p class="muted">${t.isSchoolDay ? "No periods set for today." : "No school today."}</p>`}</div>`);
  }
  if (t.birthdays) {
    chunks.push(`<div class="today-block"><h3>🎂 Birthdays today</h3>
      ${t.birthdays.length ? t.birthdays.map(b => `<div class="today-line">${esc(b.name)} <span class="muted">— Grade ${b.grade}${b.section ? " " + esc(b.section) : ""}</span></div>`).join("")
      : `<p class="muted">No birthdays today.</p>`}</div>`);
  }
  if (t.attendanceToday && t.attendanceToday.length) {
    chunks.push(`<div class="today-block"><h3>Attendance today</h3>
      ${t.attendanceToday.map(a => `<div class="today-line">
        <a href="#/attendance?grade=${a.grade}&section=${encodeURIComponent(a.section)}&date=${t.date}">Grade ${a.grade}${a.section ? " – " + esc(a.section) : ""}</a>
        ${a.taken ? `<span class="badge done">Taken · ${a.absent} absent</span>` : `<span class="badge empty">Not taken</span>`}
      </div>`).join("")}</div>`);
  }
  if (t.examsSoon) {
    chunks.push(`<div class="today-block"><h3>Exams this week</h3>
      ${t.examsSoon.length ? t.examsSoon.map(e => `<div class="today-line">${esc(e.date)} — ${esc(e.subject)}${e.grade ? ` <span class="muted">(Grade ${e.grade})</span>` : ""}${e.start_time ? ` <span class="muted">${esc(e.start_time)}</span>` : ""}</div>`).join("")
      : `<p class="muted">No exams in the next 7 days.</p>`}</div>`);
  }
  if (t.homeworkDue) {
    chunks.push(`<div class="today-block"><h3>Homework due this week</h3>
      ${t.homeworkDue.length ? t.homeworkDue.map(h => `<div class="today-line">${esc(h.title)} <span class="muted">— ${h.grade ? "Grade " + h.grade + (h.section ? " " + esc(h.section) : "") + " · " : ""}${h.subject ? esc(h.subject) + " · " : ""}due ${esc(h.due_date)}</span></div>`).join("")
      : `<p class="muted">Nothing due in the next 7 days.</p>`}</div>`);
  }
  if (t.notices && t.notices.length) {
    chunks.push(`<div class="today-block"><h3>Notices</h3>
      ${t.notices.map(n => `<div class="today-line">${n.pinned ? "📌 " : ""}${esc(n.title)}</div>`).join("")}
      <a class="btn ghost sm" href="#/notices" style="margin-top:6px">All notices</a></div>`);
  }
  if (!chunks.length) return "";
  return `<div class="card today-card">
    <div class="today-head"><h2 style="margin:0">Today at school</h2><span class="muted" style="font-size:13px">${esc(dateLine)}</span></div>
    <div class="today-grid">${chunks.join("")}</div>
  </div>`;
}

async function viewDashboard() {
  if (isGuardian()) return viewGuardianHome();
  if (isStudent()) {
    const me = CONTEXT.student || {};
    let [hw, t] = await Promise.all([api("/my/homework").catch(() => []), api("/today").catch(() => null)]);
    const upcoming = hw.filter(h => !h.due_date || h.due_date >= localDay()).slice(0, 4);
    $("#app").innerHTML = shell("dashboard", `
      <div class="page-head"><h1>Hi, ${esc((USER.name || "").split(" ")[0])}</h1></div>
      <div class="stars">★ ★ ★ ★ ★ ★</div>
      <div class="hero">
        <div class="hero-text">
          <div class="hero-greet">${esc(SETTINGS.school_name || "John Dewey H.S. School")}</div>
          <div class="hero-name">${esc(me.name || USER.name)}</div>
          <div class="hero-sub">Grade ${me.grade || ""}${me.section ? " – " + esc(me.section) : ""} · ${esc(SETTINGS.current_term || "")}</div>
        </div>
        <img class="hero-logo" src="/logo.png" alt="">
      </div>
      <div class="quick-actions">
        <a class="qa" href="#/myresults"><span class="qa-ic">${ICONS.print}</span>My Results</a>
        <a class="qa" href="#/homework"><span class="qa-ic">${ICONS.clip}</span>Homework</a>
        <a class="qa" href="#/exams"><span class="qa-ic">${ICONS.exam}</span>Exam Routine</a>
      </div>
      ${todaySection(t)}
      <div class="card">
        <h2>Upcoming homework</h2>
        ${upcoming.length ? `<div class="hw-grid">${upcoming.map(h => `
          <div class="hw-card">
            <div class="hw-top"><div>${h.subject ? esc(h.subject) : "General"}</div>${h.due_date ? `<span class="hw-due">Due ${esc(h.due_date)}</span>` : ""}</div>
            <div class="hw-title">${esc(h.title)}</div>
            ${h.details ? `<div class="hw-details">${esc(h.details)}</div>` : ""}
          </div>`).join("")}</div>` : `<p class="muted">No upcoming homework. </p>`}
        <a class="btn ghost sm" href="#/homework" style="margin-top:10px">See all homework</a>
      </div>`);
    mountShell();
    return;
  }
  if (isEcaIncharge() || isEcaInstructor()) {
    let activities = [];
    try { activities = await api("/eca/activities"); } catch {}
    $("#app").innerHTML = shell("dashboard", `
      <div class="page-head"><h1>Welcome, ${esc(USER.name.split(" ")[0])}</h1>
        <div class="actions"><a class="btn gold" href="#/eca">ECA Activities</a></div></div>
      <div class="stars">★ ★ ★ ★ ★ ★</div>
      <div class="card">
        <h2>${isEcaIncharge() ? "ECA — you are the incharge" : "My ECA activities"}</h2>
        ${activities.length ? `<div class="report-grid">${activities.map(a => `
          <div class="report-card">
            <div class="rc-head"><span>${esc(a.name)}</span><span class="rc-count">${a.students} students</span></div>
            <div class="rc-actions"><a class="btn gold sm" href="#/activity?id=${a.id}">Open</a></div>
          </div>`).join("")}</div>`
        : `<p class="muted">${isEcaIncharge() ? "No activities yet. Create them in ECA Activities." : "You have not been assigned to any activity yet."}</p>`}
      </div>`);
    mountShell();
    return;
  }
  if (isSubjectTeacher()) {
    let [t, mine] = await Promise.all([api("/today").catch(() => null), api("/my-classes")]);
    const subs = mine.subjects || [];
    const byClass = {};
    for (const s of subs) {
      const key = s.grade + "|" + s.section;
      (byClass[key] = byClass[key] || { grade: s.grade, section: s.section, subjects: [] }).subjects.push(s.subject);
    }
    const groups = Object.values(byClass);
    $("#app").innerHTML = shell("dashboard", `
      <div class="page-head"><h1>Welcome, ${esc(USER.name.split(" ")[0])}</h1>
        <div class="actions"><a class="btn gold" href="#/marks">Enter my subjects</a></div></div>
      <div class="stars">★ ★ ★ ★ ★ ★</div>
      <div class="card">
        <h2>My teaching assignments</h2>
        ${groups.length ? `<div class="report-grid">${groups.map(g => `
          <div class="report-card">
            <div class="rc-head"><span>Grade ${g.grade}${g.section ? " – " + esc(g.section) : ""}</span></div>
            <div style="margin:6px 0 10px">${g.subjects.map(s => `<span class="pill">${esc(s)}</span>`).join(" ")}</div>
            <div class="rc-actions"><a class="btn gold sm" href="#/marks?term=${encodeURIComponent(SETTINGS.current_term || TERMS[0])}">Enter marks</a></div>
          </div>`).join("")}</div>` : `<p>No classes assigned yet. Your grade teacher will assign your subjects.</p>`}
      </div>
      ${todaySection(t)}`);
    mountShell();
    return;
  }

  let [stats, t] = await Promise.all([api("/stats"), api("/today").catch(() => null)]);
  const totalStudents = stats.students;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = USER.name.split(" ")[0];
  const gt = isGradeTeacher();
  const gradeChips = stats.byGrade.map(g =>
    `<a class="grade-chip" href="#/marks?grade=${g.grade}${g.section ? "&section=" + encodeURIComponent(g.section) : ""}"><span class="gc-grade">Grade ${g.grade}${g.section ? " – " + esc(g.section) : ""}</span><span class="gc-count">${g.c}</span></a>`
  ).join("");
  $("#app").innerHTML = shell("dashboard", `
    <div class="hero">
      <div class="hero-text">
        <div class="hero-greet">${greet},</div>
        <div class="hero-name">${esc(firstName)}</div>
        <div class="hero-sub">${esc(SETTINGS.school_name || "John Dewey H.S. School")} · ${esc(SETTINGS.current_term || "")}${gt ? " · Grade Teacher" : ""}</div>
      </div>
      <img class="hero-logo" src="/logo.png" alt="">
    </div>
    <div class="quick-actions">
      <a class="qa" href="#/students"><span class="qa-ic">${ICONS.students}</span><span>Students</span></a>
      <a class="qa" href="#/marks"><span class="qa-ic">${ICONS.marks}</span><span>Enter Marks</span></a>
      <a class="qa" href="#/attendance"><span class="qa-ic">${ICONS.calendar}</span><span>Attendance</span></a>
      <a class="qa" href="#/analytics"><span class="qa-ic">${ICONS.chart}</span><span>Analytics</span></a>
      ${canManageClass() ? `<a class="qa" href="#/classes"><span class="qa-ic">${ICONS.people}</span><span>Classes</span></a>` : ""}
    </div>
    <div class="stat-grid">
      <div class="stat"><div class="n">${totalStudents}</div><div class="l">${gt ? "My students" : "Students"}</div></div>
      <div class="stat"><div class="n">${stats.reports}</div><div class="l">Saved reports</div></div>
      <div class="stat"><div class="n">${stats.byGrade.length}</div><div class="l">${gt ? "My classes" : "Active grades"}</div></div>
    </div>
    <div class="card">
      <h2>${gt ? "My classes" : "Students by grade"}</h2>
      ${stats.byGrade.length ? `<div class="grade-chips">${gradeChips}</div>`
        : `<p>${gt ? "You have not been assigned a class yet. Ask an administrator to assign you." : "No students yet. Tap <b>Students</b> above to add your first class."}</p>`}
    </div>
    ${todaySection(t)}`);
  mountShell();
}

async function viewStudents() {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const grade = params.get("grade") || "";
  const section = params.get("section") || "";
  const q = (params.get("q") || "").toLowerCase();
  const statusView = params.get("status") === "passed" ? "passed" : "current";
  const batch = params.get("batch") || "";
  const qs = new URLSearchParams();
  if (grade) qs.set("grade", grade);
  if (section) qs.set("section", section);
  qs.set("status", statusView);
  if (batch) qs.set("batch", batch);
  let [students, batches] = await Promise.all([api("/students?" + qs.toString()), api("/batches").catch(() => [])]);
  if (q) students = students.filter(s => s.name.toLowerCase().includes(q));
  const admin = USER.role === "admin";
  const rows = students.map(s => `
    <tr data-id="${s.id}">
      ${statusView === "current" ? `<td><input type="checkbox" class="pick"></td>` : ""}
      <td>${s.roll ?? ""}</td><td><a href="#/student?id=${s.id}" class="stlink">${esc(s.name)}</a></td>
      <td>Grade ${s.grade}${s.section ? " – " + esc(s.section) : ""}</td>
      <td>${statusView === "passed" ? esc(s.batch || "") : (s.linkedGuardians ? `${esc(s.linkedGuardians)} <span class="glink-badge">app</span>` : esc(s.guardian || ""))}</td>
      <td>${esc(s.contact || "") || esc(s.linkedGuardianEmails || "")}</td>
      <td class="r">
        <a class="btn ghost sm" href="#/student?id=${s.id}">Profile</a>
        <button class="btn ghost sm edit-st">Edit</button>
        <button class="btn danger sm del-st">Remove</button>
      </td>
    </tr>`).join("");
  $("#app").innerHTML = shell("students", `
    <div class="page-head"><h1>Students</h1>
      ${canManageClass() && statusView === "current" ? `<div class="actions"><a class="btn gold" href="#/add-student">+ Add student</a></div>` : ""}
    </div>
    <div class="seg-tabs">
      <a class="${statusView === "current" ? "active" : ""}" href="#/students">Current students</a>
      <a class="${statusView === "passed" ? "active" : ""}" href="#/students?status=passed">Passed out</a>
    </div>
    <div class="card">
      <div class="row" style="margin-bottom:12px">
        ${statusView === "passed" ? `<label class="field shrink" style="width:170px"><span>Passed-out year</span>
          <select id="filter-batch"><option value="">All batches</option>${batches.map(b => `<option value="${esc(b.batch)}" ${b.batch === batch ? "selected" : ""}>${esc(b.batch)} (${b.c})</option>`).join("")}</select></label>` : ""}
        ${isGradeTeacher() && CONTEXT.classes && CONTEXT.classes.length ? (
          CONTEXT.classes.length === 1
            ? `<label class="field shrink" style="width:170px"><span>Class</span><input value="Grade ${CONTEXT.classes[0].grade}${CONTEXT.classes[0].section ? " – " + esc(CONTEXT.classes[0].section) : ""}" disabled></label>`
            : `<label class="field shrink" style="width:190px"><span>Class</span>
                <select id="filter-class"><option value="">All my classes</option>${CONTEXT.classes.map(c => `<option value="${c.grade}|${c.section || ""}" ${String(c.grade) === grade && (c.section || "") === section ? "selected" : ""}>Grade ${c.grade}${c.section ? " – " + esc(c.section) : ""}</option>`).join("")}</select></label>`
        ) : `<label class="field shrink" style="width:150px"><span>Grade</span>
          <select id="filter-grade"><option value="">All grades</option>${gradeChoices().map(g => `<option value="${g}" ${String(g) === grade ? "selected" : ""}>Grade ${g}</option>`).join("")}</select></label>
        <label class="field shrink" style="width:120px"><span>Section</span><input type="text" id="filter-section" value="${esc(section)}" placeholder="All"></label>`}
        <label class="field"><span>Search name</span><input type="text" id="filter-q" value="${esc(params.get("q") || "")}" placeholder="Type a name…"></label>
      </div>
      <h2 style="margin-top:4px">${statusView === "passed" ? "Passed-out students" : "All students"} ${grade ? `— Grade ${esc(grade)}` : ""} <span style="font-weight:400;color:var(--muted);font-size:14px">(${students.length})</span></h2>
      ${statusView === "current" ? `<div class="promote-bar" id="promote-bar" style="display:none">
        <span id="pick-count">0 selected</span>
        <select id="promote-to"><option value="next">Move to next grade</option>${(admin ? gradeChoices() : []).map(g => `<option value="${g}">Set to Grade ${g}</option>`).join("")}</select>
        <input type="text" id="promote-section" placeholder="New section (optional)" style="width:150px">
        <button class="btn gold sm" id="promote-go">Apply</button>
        ${admin ? `<span style="width:1px;height:22px;background:var(--line)"></span>
        <input type="number" id="grad-year" placeholder="Passed-out year" style="width:150px" value="${new Date().getFullYear()}">
        <button class="btn sm" id="graduate-go">Mark passed out</button>` : ""}
      </div>` : ""}
      ${students.length ? `<table class="list"><thead><tr>${statusView === "current" ? '<th style="width:34px"><input type="checkbox" id="pick-all"></th>' : ""}<th>Roll</th><th>Name</th><th>Class</th><th>${statusView === "passed" ? "Batch" : "Guardian"}</th><th>Contact</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : `<p>No students found.${canManageClass() && statusView === "current" ? ` <a href="#/add-student">Add one</a>.` : ""}</p>`}
    </div>`);
  mountShell();

  const applyFilter = () => {
    let g = "", sec = "";
    if ($("#filter-class")) {
      const v = $("#filter-class").value;
      if (v) { const [cg, cs] = v.split("|"); g = cg; sec = cs; }
    } else if ($("#filter-grade")) {
      g = $("#filter-grade").value; sec = $("#filter-section").value.trim();
    }
    const query = $("#filter-q").value.trim();
    const bt = $("#filter-batch") ? $("#filter-batch").value : "";
    const parts = [
      statusView === "passed" && "status=passed",
      g && `grade=${g}`, sec && `section=${encodeURIComponent(sec)}`,
      bt && `batch=${encodeURIComponent(bt)}`, query && `q=${encodeURIComponent(query)}`
    ].filter(Boolean).join("&");
    location.hash = "#/students" + (parts ? "?" + parts : "");
  };
  if ($("#filter-grade")) $("#filter-grade").onchange = applyFilter;
  if ($("#filter-section")) $("#filter-section").onchange = applyFilter;
  if ($("#filter-class")) $("#filter-class").onchange = applyFilter;
  if ($("#filter-batch")) $("#filter-batch").onchange = applyFilter;
  let qt;
  $("#filter-q").oninput = () => { clearTimeout(qt); qt = setTimeout(applyFilter, 350); };

  $$(".del-st").forEach(b => b.onclick = async () => {
    const tr = b.closest("tr");
    if (!confirm("Remove this student?")) return;
    await api("/students/" + tr.dataset.id, { method: "DELETE" });
    render();
  });
  $$(".edit-st").forEach(b => b.onclick = () => {
    const s = students.find(x => x.id === Number(b.closest("tr").dataset.id));
    openStudentModal(s);
  });

  if (statusView === "current") {
    const picks = () => $$(".pick").filter(c => c.checked).map(c => Number(c.closest("tr").dataset.id));
    const refresh = () => {
      const n = picks().length;
      $("#pick-count").textContent = n + " selected";
      $("#promote-bar").style.display = n ? "flex" : "none";
    };
    $$(".pick").forEach(c => c.onchange = refresh);
    if ($("#pick-all")) $("#pick-all").onchange = e => { $$(".pick").forEach(c => c.checked = e.target.checked); refresh(); };
    if ($("#graduate-go")) $("#graduate-go").onclick = async () => {
      const ids = picks();
      if (!ids.length) return;
      const year = $("#grad-year").value.trim();
      if (!year) { alert("Enter the passed-out year."); return; }
      if (!confirm(`Mark ${ids.length} student(s) as passed out in ${year}? They move to the Passed-out list.`)) return;
      await api("/students/graduate", { method: "POST", body: { ids, batch: year } });
      render();
    };
    $("#promote-go").onclick = async () => {
      const ids = picks();
      if (!ids.length) return;
      const toGrade = $("#promote-to").value;
      const toSection = $("#promote-section").value.trim();
      if (!confirm(`Update class for ${ids.length} student(s)?`)) return;
      await api("/students/promote", { method: "POST", body: { ids, toGrade, toSection } });
      render();
    };
  }
}

async function viewAddStudent() {
  if (!canManageClass()) { location.hash = "#/students"; return; }
  $("#app").innerHTML = shell("students", `
    <div class="page-head"><h1>Add student</h1>
      <div class="actions"><a class="btn ghost" href="#/students">Back to list</a></div>
    </div>
    <div id="st-msg"></div>
    <div class="card">
      <h2>Student details</h2>
      <form id="add-st">
        <div class="row">
          <label class="field"><span>Full name</span><input type="text" name="name" required></label>
          ${gtClasses() ? gtClassField("ast-class") : `<label class="field shrink" style="width:100px"><span>Grade</span>
            <select name="grade">${gradeChoices().map(g => `<option value="${g}">${g}</option>`).join("")}</select></label>
          <label class="field shrink" style="width:90px"><span>Section</span><input type="text" name="section" placeholder="A"></label>`}
          <label class="field shrink" style="width:80px"><span>Roll</span><input type="number" name="roll"></label>
        </div>
        <div class="row">
          <label class="field"><span>Guardian</span><input type="text" name="guardian"></label>
          <label class="field"><span>Contact</span><input type="text" name="contact"></label>
          <label class="field shrink" style="width:150px"><span>Date of birth</span><input type="date" name="dob"></label>
          <label class="field shrink" style="width:130px"><span>Admission no.</span><input type="text" name="admission"></label>
        </div>
        <div class="actions" style="margin-top:8px">
          <button class="btn gold" type="submit">Save student</button>
          <button class="btn ghost" type="button" id="save-add-another">Save & add another</button>
        </div>
      </form>
      <details style="margin-top:14px">
        <summary style="cursor:pointer;color:var(--brown);font-weight:600">Bulk add — paste many names at once</summary>
        <form id="bulk-st" style="margin-top:12px">
          <textarea name="names" placeholder="Aayushree Hajur Ghale&#10;Bibek Shrestha&#10;..."></textarea>
          <div class="row" style="margin-top:10px">
            ${gtClasses() ? gtClassField("bst-class") : `<label class="field shrink" style="width:120px"><span>Grade</span>
              <select name="grade">${gradeChoices().map(g => `<option value="${g}">${g}</option>`).join("")}</select></label>
            <label class="field shrink" style="width:120px"><span>Section</span><input type="text" name="section"></label>`}
            <div class="shrink"><button class="btn" type="submit" style="margin-bottom:13px">Add all</button></div>
          </div>
        </form>
      </details>
    </div>`);
  mountShell();

  async function saveStudent(form) {
    const f = new FormData(form);
    const body = Object.fromEntries(f);
    const gv = gtClassValue("ast-class");
    if (gv) { body.grade = gv.grade; body.section = gv.section; }
    await api("/students", { method: "POST", body });
  }
  $("#add-st").onsubmit = async e => {
    e.preventDefault();
    try { await saveStudent(e.target); location.hash = "#/students"; }
    catch (err) { $("#st-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; window.scrollTo({top:0}); }
  };
  $("#save-add-another").onclick = async () => {
    const form = $("#add-st");
    if (!form.name.value.trim()) { form.reportValidity(); return; }
    try {
      await saveStudent(form);
      $("#st-msg").innerHTML = `<div class="msg ok">Saved. Add the next student.</div>`;
      form.reset();
      form.name.focus();
      window.scrollTo({top:0});
    } catch (err) { $("#st-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; window.scrollTo({top:0}); }
  };
  $("#bulk-st").onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const names = String(f.get("names")).split("\n").map(s => s.trim()).filter(Boolean);
    if (!names.length) return;
    try {
      const bv = gtClassValue("bst-class");
      await api("/students/bulk", { method: "POST", body: { names, grade: bv ? bv.grade : f.get("grade"), section: bv ? bv.section : f.get("section") } });
      location.hash = "#/students";
    } catch (err) { $("#st-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; window.scrollTo({top:0}); }
  };
}

function openStudentModal(s) {
  const wrap = document.createElement("div");
  wrap.className = "modal-back";
  wrap.innerHTML = `<div class="modal">
    <h2>Edit student</h2>
    <div id="modal-msg"></div>
    <div class="row"><label class="field"><span>Full name</span><input id="e-name" value="${esc(s.name)}"></label></div>
    <div class="row">
      <label class="field shrink" style="width:100px"><span>Grade</span><select id="e-grade">${gradeChoices().map(g => `<option ${g === s.grade ? "selected" : ""}>${g}</option>`).join("")}</select></label>
      <label class="field shrink" style="width:100px"><span>Section</span><input id="e-section" value="${esc(s.section || "")}"></label>
      <label class="field shrink" style="width:90px"><span>Roll</span><input type="number" id="e-roll" value="${esc(s.roll ?? "")}"></label>
      <label class="field shrink" style="width:160px"><span>Date of birth</span><input type="date" id="e-dob" value="${esc(s.dob || "")}"></label>
    </div>
    <div class="row">
      <label class="field"><span>Guardian</span><input id="e-guardian" value="${esc(s.guardian || "")}"></label>
      <label class="field"><span>Contact</span><input id="e-contact" value="${esc(s.contact || "")}"></label>
      <label class="field shrink" style="width:140px"><span>Admission no.</span><input id="e-admission" value="${esc(s.admission || "")}"></label>
      <label class="field shrink" style="width:130px"><span>Passed-out year</span><input id="e-batch" value="${esc(s.batch || "")}" placeholder="—"></label>
    </div>
    <div class="actions" style="margin-top:16px;justify-content:flex-end">
      <button class="btn ghost" id="e-cancel">Cancel</button>
      <button class="btn gold" id="e-save">Save changes</button>
    </div>
  </div>`;
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.onclick = e => { if (e.target === wrap) close(); };
  $("#e-cancel", wrap).onclick = close;
  $("#e-save", wrap).onclick = async () => {
    try {
      await api("/students/" + s.id, { method: "PUT", body: {
        name: $("#e-name", wrap).value, grade: $("#e-grade", wrap).value, section: $("#e-section", wrap).value,
        roll: $("#e-roll", wrap).value, dob: $("#e-dob", wrap).value, guardian: $("#e-guardian", wrap).value,
        contact: $("#e-contact", wrap).value, admission: $("#e-admission", wrap).value, batch: $("#e-batch", wrap).value
      } });
      close();
      render();
    } catch (err) { $("#modal-msg", wrap).innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
  };
}

async function viewMyResults() {
  if (!isStudent()) { location.hash = "#/dashboard"; return; }
  const knownGrade = CONTEXT.student && CONTEXT.student.grade;
  const [p, cur0] = await Promise.all([api("/my/report"), knownGrade ? api("/curriculum/" + knownGrade).catch(() => null) : null]);
  const s = p.student;
  const cur = (cur0 && Number(knownGrade) === Number(s.grade)) ? cur0 : await api("/curriculum/" + s.grade).catch(() => null);
  const reportByTerm = {};
  for (const r of p.reports) reportByTerm[r.term] = r;

  const cards = TERMS.map(term => {
    const rep = reportByTerm[term];
    if (!rep) return `
      <div class="term-card empty"><div class="tc-head"><span>${esc(term)}</span><span class="badge empty">Not published</span></div></div>`;
    const data = rep.data || {};
    let summary = "";
    if (cur && cur.type === "gpa") {
      const { gpa } = computeGPA(cur, data.marks || {});
      summary = `<div class="tc-gpa">GPA <b>${gpa || "—"}</b></div>`;
    }
    let att = "";
    if (data.attendance && data.attendance.total) {
      const pr = Number(data.attendance.present), t = Number(data.attendance.total);
      if (t > 0) att = `<div class="tc-att">Attendance <b>${Math.round(pr / t * 100)}%</b> <span>(${pr}/${t})</span></div>`;
    }
    return `
      <div class="term-card">
        <div class="tc-head"><span>${esc(term)}</span><span class="badge done">Published</span></div>
        ${summary}${att}
        <div class="tc-actions"><a class="btn gold sm" href="#/myprint?term=${encodeURIComponent(term)}">View / Print</a></div>
      </div>`;
  }).join("");

  $("#app").innerHTML = shell("myresults", `
    <div class="page-head"><h1>My Results</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card">
      <h2>${esc(s.name)}</h2>
      <p class="muted">Grade ${s.grade}${s.section ? " – " + esc(s.section) : ""}${p.classInfo && p.classInfo.teacher ? " · Class teacher: " + esc(p.classInfo.teacher) : ""}</p>
      <div class="term-grid" style="margin-top:12px">${cards}</div>
    </div>`);
  mountShell();
}

async function viewMyPrint() {
  if (!isStudent() && !isGuardian()) { location.hash = "#/dashboard"; return; }
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const term = params.get("term") || SETTINGS.current_term || TERMS[0];
  const child = params.get("child");
  const knownGrade = isGuardian() ? null : (CONTEXT.student && CONTEXT.student.grade);
  const [p, cur0] = await Promise.all([
    isGuardian() ? api("/guardian/child/" + child + "/report") : api("/my/report"),
    knownGrade ? api("/curriculum/" + knownGrade).catch(() => null) : null
  ]);
  const s = p.student;
  const cur = (cur0 && Number(knownGrade) === Number(s.grade)) ? cur0 : await api("/curriculum/" + s.grade);
  const rep = p.reports.find(r => r.term === term);
  if (!rep) {
    $("#app").innerHTML = shell("myresults", `<div class="page-head"><h1>${esc(term)}</h1></div><div class="card"><p>This report has not been published yet.</p><a class="btn ghost" href="#/myresults">Back</a></div>`);
    mountShell(); return;
  }
  const sheets = cur.type === "gpa" ? renderGpaSheets(s, term, cur, rep.data) : renderDescriptiveSheets(s, term, cur, rep.data);
  setPrintMode(true);
  $("#app").innerHTML = `
    <div id="print-scale">${sheets}</div>
    ${printBar("location.hash=isGuardian()?'#/gresults':'#/myresults'")}`;
  fitJuniorSheets();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitJuniorSheets);
  fitPrintScale();
}

let PRINT_ZOOM = 1;
const VP_APP = "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover, user-scalable=no";
// Report/print views become a normal scrolling page. The browser's own zoom
// stays OFF everywhere (native zoom is what makes iPhone Safari auto-inflate
// random rows of text); pinch-zoom on reports is handled by our own code below.
function setPrintMode(on) {
  const was = document.body.classList.contains("print-mode");
  document.body.classList.toggle("print-mode", on);
  document.documentElement.classList.toggle("print-mode", on);
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp && vp.getAttribute("content") !== VP_APP) vp.setAttribute("content", VP_APP);
  if (on && !was) PRINT_ZOOM = 1;
}
function printBar(backJs) {
  return `<div class="printbar">
      <button class="btn ghost" onclick="${backJs}">Back</button>
      <button class="btn ghost zbtn" onclick="zoomPrint(-1)" aria-label="Zoom out">&minus;</button>
      <button class="btn ghost zbtn" onclick="zoomPrint(1)" aria-label="Zoom in">+</button>
      <button class="btn gold" onclick="window.print()">Print / Save PDF</button>
    </div>`;
}
const ZMIN = 0.6, ZMAX = 4;
function zoomPrint(dir) {
  setPrintZoom(PRINT_ZOOM * (dir > 0 ? 1.25 : 0.8), innerWidth / 2, innerHeight / 2);
}
// Change zoom while keeping the point under (cx, cy) in place on screen.
function setPrintZoom(z, cx, cy) {
  const wrap = document.getElementById("print-scale");
  if (!wrap) return;
  const before = Number(wrap.style.zoom) || 1;
  z = Math.min(ZMAX, Math.max(ZMIN, z));
  if (Math.abs(z - 1) < 0.04) z = 1;
  const r = wrap.getBoundingClientRect();
  const px = (cx - r.left) / before, py = (cy - r.top) / before;
  PRINT_ZOOM = z;
  fitPrintScale();
  const after = Number(wrap.style.zoom) || 1;
  const r2 = wrap.getBoundingClientRect();
  window.scrollBy(r2.left + px * after - cx, r2.top + py * after - cy);
}
// Fit the Letter-width sheets to narrow screens, times the user's zoom.
// Uses CSS zoom (shrinks layout too, so scrolling height is correct).
function fitPrintScale() {
  const wrap = document.getElementById("print-scale");
  if (!wrap) return;
  const sheetEl = wrap.querySelector(".sheet");
  if (!sheetEl) return;
  wrap.style.zoom = "";
  const natural = sheetEl.offsetWidth;
  const avail = document.documentElement.clientWidth - 24;
  const fit = natural > avail ? avail / natural : 1;
  const scale = fit * PRINT_ZOOM;
  wrap.style.zoom = Math.abs(scale - 1) < 0.01 ? "" : String(scale);
}
window.addEventListener("resize", () => { if (document.body.classList.contains("print-mode")) fitPrintScale(); });
// Two-finger pinch on report pages -> our zoom (native zoom stays blocked).
(function () {
  let pinch = null, raf = 0, pending = null;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = t => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
  document.addEventListener("touchstart", e => {
    if (!document.body.classList.contains("print-mode") || e.touches.length !== 2) return;
    pinch = { d: dist(e.touches), z: PRINT_ZOOM };
  }, { passive: true });
  document.addEventListener("touchmove", e => {
    if (!document.body.classList.contains("print-mode")) return;
    if (e.touches.length === 2) {
      e.preventDefault();
      if (!pinch) pinch = { d: dist(e.touches), z: PRINT_ZOOM };
      const [cx, cy] = mid(e.touches);
      pending = [pinch.z * dist(e.touches) / pinch.d, cx, cy];
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (pending) setPrintZoom(...pending); pending = null; });
    }
  }, { passive: false });
  document.addEventListener("touchend", e => { if (e.touches.length < 2) pinch = null; }, { passive: true });
  // Old iOS Safari: block its own gesture zoom on reports.
  ["gesturestart", "gesturechange"].forEach(t => document.addEventListener(t, e => {
    if (document.body.classList.contains("print-mode")) e.preventDefault();
  }, { passive: false }));
})();

async function viewStudentProfile() {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const id = params.get("id");
  if (!id) { location.hash = "#/students"; return; }
  const p = await api(`/students/${id}/profile`);
  const s = p.student;
  const cur = await api("/curriculum/" + s.grade).catch(() => null);
  const reportByTerm = {};
  for (const r of p.reports) reportByTerm[r.term] = r;

  const termCards = TERMS.map(term => {
    const rep = reportByTerm[term];
    if (!rep) return `
      <div class="term-card empty">
        <div class="tc-head"><span>${esc(term)}</span><span class="badge empty">No report</span></div>
        ${canManageClass() ? `<a class="btn ghost sm" href="#/entry?student=${s.id}&term=${encodeURIComponent(term)}">Enter marks</a>` : ""}
      </div>`;
    const data = rep.data || {};
    let summary = "";
    if (cur && cur.type === "gpa") {
      const { gpa } = computeGPA(cur, data.marks || {});
      summary = `<div class="tc-gpa">GPA <b>${gpa || "—"}</b></div>`;
    }
    let att = "";
    if (data.attendance && data.attendance.total) {
      const pr = Number(data.attendance.present), t = Number(data.attendance.total);
      if (t > 0) att = `<div class="tc-att">Attendance <b>${Math.round(pr / t * 100)}%</b> <span>(${pr}/${t})</span></div>`;
    }
    return `
      <div class="term-card">
        <div class="tc-head"><span>${esc(term)}</span><span class="badge done">Entered</span></div>
        ${summary}${att}
        <div class="tc-actions">
          <a class="btn ghost sm" href="#/print?student=${s.id}&term=${encodeURIComponent(term)}">Print</a>
          ${canManageClass() ? `<a class="btn ghost sm" href="#/entry?student=${s.id}&term=${encodeURIComponent(term)}">Edit</a>` : ""}
        </div>
      </div>`;
  }).join("");

  const [guardians, eca] = await Promise.all([
    canManageClass() ? api("/students/" + s.id + "/guardians").catch(() => []) : Promise.resolve([]),
    api("/students/" + s.id + "/eca").catch(() => [])
  ]);
  const infoRows = [
    ["Full name", s.name],
    ["Class", `Grade ${s.grade}${s.section ? " – " + s.section : ""}`],
    ["Roll number", s.roll ?? "—"],
    ["Grade teacher", p.classInfo && p.classInfo.teacher ? p.classInfo.teacher : "—"],
    ["Date of birth", s.dob || "—"],
    ["Guardian", (p.linkedGuardians && p.linkedGuardians.length) ? p.linkedGuardians.map(g => g.name).join(", ") + " (app login)" : (s.guardian || "—")],
    ["Contact", s.contact || ((p.linkedGuardians && p.linkedGuardians.length) ? p.linkedGuardians.map(g => g.email).join(", ") : "—")],
    ["Admission no.", s.admission || "—"]
  ];
  if (s.status === "passed") infoRows.push(["Status", "Passed out" + (s.batch ? " · Batch " + s.batch : "")]);
  const info = infoRows.map(([k, v]) => `<div class="info-item"><span class="k">${esc(k)}</span><span class="v">${esc(String(v))}</span></div>`).join("");

  $("#app").innerHTML = shell("students", `
    <div class="page-head">
      <h1>${esc(s.name)}</h1>
      <div class="actions">
        <a class="btn ghost" href="#/students?grade=${s.grade}">Back to students</a>
        ${canManageClass() ? `<button class="btn ghost" id="prof-edit">Edit details</button>` : ""}
      </div>
    </div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card">
      <h2>Student record</h2>
      <div class="info-grid">${info}</div>
    </div>
    <div class="card">
      <h2>Report history</h2>
      <div class="term-grid">${termCards}</div>
    </div>
    ${canManageClass() ? `<div class="card">
      <h2>Student login</h2>
      <p class="muted" style="font-size:13px">${p.login ? `This student can log in as <b>${esc(p.login.email)}</b> to see their homework, results and exam routine.` : "Give this student a login so they can see their own homework, results and exam routine."}</p>
      <div id="login-msg"></div>
      <form id="set-login"><div class="row">
        <label class="field"><span>Login email</span><input name="email" type="email" value="${p.login ? esc(p.login.email) : ""}" required></label>
        <label class="field shrink" style="width:200px"><span>${p.login ? "New password" : "Password"}</span><input name="password" required></label>
        <div class="shrink"><button class="btn gold" type="submit" style="margin-bottom:13px">${p.login ? "Update login" : "Create login"}</button></div>
        ${p.login ? `<div class="shrink"><button class="btn danger" type="button" id="del-login" style="margin-bottom:13px">Remove login</button></div>` : ""}
      </div></form>
    </div>` : ""}
    ${eca.length ? `<div class="card">
      <h2>ECA activities</h2>
      <table class="list"><thead><tr><th>Activity</th><th>Instructor</th><th style="width:90px">Grade</th><th>Remark</th></tr></thead><tbody>
      ${eca.map(a => `<tr><td><b>${esc(a.name)}</b></td><td>${esc(a.instructors || "")}</td><td>${a.grade_val ? `<span class="badge done">${esc(a.grade_val)}</span>` : `<span class="muted">—</span>`}</td><td>${esc(a.remarks || "")}</td></tr>`).join("")}
      </tbody></table>
    </div>` : ""}
    ${canManageClass() ? `<div class="card">
      <h2>Guardian logins</h2>
      <p class="muted" style="font-size:13px">Guardians see this student's results, attendance, homework, timetable and notices — read only. One guardian account can be linked to several children: to link an existing guardian, just enter their email and leave the password empty.</p>
      <div id="guardian-msg"></div>
      ${guardians.length ? guardians.map(g => `
        <div class="today-line" data-gid="${g.id}">
          <span><b>${esc(g.name)}</b> — ${esc(g.email)}${g.children > 1 ? ` <span class="muted">(${g.children} children linked)</span>` : ""}</span>
          <button class="btn danger sm g-unlink">Unlink</button>
        </div>`).join("") : ""}
      <form id="add-guardian" style="margin-top:10px"><div class="row">
        <label class="field shrink" style="width:180px"><span>Guardian name</span><input name="gname" placeholder="e.g. Ram Sharma"></label>
        <label class="field"><span>Email</span><input name="gemail" type="email" required></label>
        <label class="field shrink" style="width:180px"><span>Password</span><input name="gpassword" placeholder="Empty = link existing"></label>
        <div class="shrink"><button class="btn gold" type="submit" style="margin-bottom:13px">Add / link guardian</button></div>
      </div></form>
    </div>` : ""}`);
  mountShell();
  if ($("#add-guardian")) {
    $("#add-guardian").onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        await api(`/students/${s.id}/guardian`, { method: "PUT", body: { name: f.get("gname"), email: f.get("gemail"), password: f.get("gpassword") } });
        $("#guardian-msg").innerHTML = `<div class="msg ok">Guardian saved.</div>`;
        setTimeout(render, 700);
      } catch (err) { $("#guardian-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    };
    $$(".g-unlink").forEach(b => b.onclick = async () => {
      if (!confirm("Unlink this guardian from " + s.name + "?")) return;
      await api(`/students/${s.id}/guardian/${b.closest("[data-gid]").dataset.gid}`, { method: "DELETE" });
      render();
    });
  }
  if ($("#prof-edit")) $("#prof-edit").onclick = () => openStudentModal(s);
  if ($("#set-login")) {
    $("#set-login").onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        await api(`/students/${s.id}/login`, { method: "PUT", body: { email: f.get("email"), password: f.get("password") } });
        $("#login-msg").innerHTML = `<div class="msg ok">Login saved.</div>`;
        setTimeout(render, 700);
      } catch (err) { $("#login-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    };
    if ($("#del-login")) $("#del-login").onclick = async () => {
      if (!confirm("Remove this student's login?")) return;
      await api(`/students/${s.id}/login`, { method: "DELETE" });
      render();
    };
  }
}

function bulkMarksGrid(rows, subjects, term, grade, section, extraCol) {
  const gsel = (sid, subj, part, val) => `<select class="grade-select bm" data-sid="${sid}" data-subj="${esc(subj)}" data-part="${part}">
    <option value=""></option>${GRADES.map(x => `<option ${x === val ? "selected" : ""}>${x}</option>`).join("")}</select>`;
  return `<div class="bulk-wrap"><table class="list bulk-marks"><thead><tr><th style="width:52px">Roll</th><th>Name</th>
    ${subjects.map(su => `<th colspan="2" style="text-align:center">${esc(su.length > 22 ? su.slice(0, 20) + "…" : su)}</th>`).join("")}<th></th></tr>
    <tr><th></th><th></th>${subjects.map(() => `<th style="width:76px">TH</th><th style="width:76px">PR</th>`).join("")}<th></th></tr></thead><tbody>
  ${rows.map(s => {
    const mk = (s.report && s.report.marks) || {};
    return `<tr data-sid="${s.id}"><td>${s.roll ?? ""}</td><td>${esc(s.name)}</td>
      ${subjects.map(su => { const m = mk[su] || {}; return `<td>${gsel(s.id, su, "th", m.th)}</td><td>${gsel(s.id, su, "pr", m.pr)}</td>`; }).join("")}
      <td class="r nowrap">${extraCol ? extraCol(s) : `<a class="btn ghost sm" href="#/entry?student=${s.id}&term=${encodeURIComponent(term)}">Details</a>`}</td></tr>`;
  }).join("")}
  </tbody></table></div>
  <div class="actions" style="margin-top:14px">
    <button class="btn gold save-class-marks" data-grade="${grade}" data-section="${esc(section || "")}">Save all marks</button>
    <span class="bulk-msg"></span>
  </div>`;
}

// Grades 1–3 are graded outcome by outcome (no theory/practical), so the class
// page lists students with how many outcomes are graded and a button to grade them.
const isJuniorGrade = g => [1, 2, 3].includes(Number(g));
function juniorClassList(rows, cur, term, subjectsOnly, extraCol) {
  const subs = (cur && cur.subjects || []).filter(x => !subjectsOnly || subjectsOnly.includes(x.name));
  const total = subs.reduce((a, x) => a + x.outcomes.length, 0);
  return `<div class="bulk-wrap"><table class="list"><thead><tr><th style="width:52px">Roll</th><th>Name</th><th style="width:130px">Outcomes graded</th><th></th></tr></thead><tbody>
  ${rows.map(st => {
    const mk = (st.report && st.report.marks) || {};
    const n = subs.reduce((a, x) => a + (((mk[x.name] || {}).outcomes) || []).slice(0, x.outcomes.length).filter(Boolean).length, 0);
    return `<tr><td>${st.roll ?? ""}</td><td>${esc(st.name)}</td>
      <td><span class="pill" style="${n === total && total ? "background:#e3f1e3;color:#245c24" : ""}">${n}/${total}</span></td>
      <td class="r nowrap"><a class="btn ${n === total ? "ghost" : "gold"} sm" href="#/entry?student=${st.id}&term=${encodeURIComponent(term)}">${n ? "Edit grades" : "Enter grades"}</a>${extraCol ? " " + extraCol(st) : ""}</td></tr>`;
  }).join("")}
  </tbody></table></div>`;
}

function bindBulkMarksSave(term) {
  $$(".save-class-marks").forEach(btn => btn.onclick = async () => {
    const card = btn.closest(".card");
    const msgEl = card.querySelector(".bulk-msg");
    const byStudent = {};
    card.querySelectorAll(".bm").forEach(sel => {
      if (!sel.value) return;
      const sid = sel.dataset.sid, subj = sel.dataset.subj, part = sel.dataset.part;
      byStudent[sid] = byStudent[sid] || {};
      byStudent[sid][subj] = byStudent[sid][subj] || {};
      byStudent[sid][subj][part] = sel.value;
    });
    const rows = Object.entries(byStudent).map(([studentId, marks]) => ({ studentId: Number(studentId), marks }));
    if (!rows.length) { msgEl.innerHTML = `<span class="msg err" style="display:inline-block">No grades entered yet.</span>`; return; }
    btn.disabled = true; btn.textContent = "Saving…";
    try {
      const r = await api(`/marks/class/${btn.dataset.grade}/${encodeURIComponent(term)}`, { method: "PUT", body: { section: btn.dataset.section, rows } });
      msgEl.innerHTML = `<span class="msg ok" style="display:inline-block">Saved marks for ${r.saved} student${r.saved === 1 ? "" : "s"}.</span>`;
    } catch (err) {
      msgEl.innerHTML = `<span class="msg err" style="display:inline-block">${esc(err.message)}</span>`;
    }
    btn.disabled = false; btn.textContent = "Save all marks";
  });
}

async function viewMarks() {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const term = params.get("term") || SETTINGS.current_term || TERMS[0];
  if (!isSubjectTeacher()) { const d = gtDefault(params); if (d) { params.set("grade", d.grade); params.set("section", d.section); } }

  if (isSubjectTeacher()) {
    let [t, mine] = await Promise.all([api("/today").catch(() => null), api("/my-classes")]);
    const subs = mine.subjects || [];
    const byClass = {};
    for (const s of subs) {
      const key = s.grade + "|" + s.section;
      (byClass[key] = byClass[key] || { grade: s.grade, section: s.section, subjects: [] }).subjects.push(s.subject);
    }
    const groups = Object.values(byClass);
    let cards = "";
    const [allRows, allCur] = await Promise.all([
      Promise.all(groups.map(g => api(`/reports/class/${g.grade}/${encodeURIComponent(term)}${g.section ? `?section=${encodeURIComponent(g.section)}` : ""}`))),
      Promise.all(groups.map(g => isJuniorGrade(g.grade) ? api("/curriculum/" + g.grade).catch(() => null) : null))]);
    for (const [gi, g] of groups.entries()) {
      const rows = allRows[gi], jr = isJuniorGrade(g.grade) && allCur[gi] && allCur[gi].type !== "gpa";
      cards += `<div class="card">
        <h2>Grade ${g.grade}${g.section ? " – " + esc(g.section) : ""} · ${esc(term)}</h2>
        <p style="color:var(--muted);font-size:13px">Your subjects: ${g.subjects.map(s => `<span class="pill">${esc(s)}</span>`).join(" ")} — ${jr ? "grade each learning outcome per student." : "enter grades for the whole class, then save once."}</p>
        ${jr ? juniorClassList(rows, allCur[gi], term, g.subjects) : bulkMarksGrid(rows, g.subjects, term, g.grade, g.section)}</div>`;
    }
    $("#app").innerHTML = shell("marks", `
      <div class="page-head"><h1>My Subjects</h1>
        <div class="actions"><select id="st-term">${TERMS.map(t => `<option ${t === term ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      </div>
      <div class="stars">★ ★ ★ ★ ★ ★</div>
      ${groups.length ? cards : `<div class="card"><p>You have not been assigned to any class yet. Ask your grade teacher to add you.</p></div>`}`);
    mountShell();
    $("#st-term").onchange = e => { location.hash = "#/marks?term=" + encodeURIComponent(e.target.value); };
    bindBulkMarksSave(term);
    return;
  }

  const grade = params.get("grade") || "";
  const section = params.get("section") || "";
  let listHtml = "";
  if (grade) {
    const [rows, cur] = await Promise.all([api(`/reports/class/${grade}/${encodeURIComponent(term)}${section ? `?section=${encodeURIComponent(section)}` : ""}`), api("/curriculum/" + grade).catch(() => null)]);
    const done = rows.filter(s => s.report).length;
    listHtml = rows.length ? `
      <div class="progress-line"><div class="bar"><span style="width:${rows.length ? Math.round(done / rows.length * 100) : 0}%"></span></div>
        <span class="lbl">${done}/${rows.length} entered</span></div>
      ${cur && cur.type !== "gpa" ? `<p style="color:var(--muted);font-size:13px">Grade ${esc(grade)} is graded outcome by outcome. Open a student to grade each learning outcome and write remarks.</p>
      ${juniorClassList(rows, cur, term, null, st => `<a class="btn ghost sm" href="#/print?student=${st.id}&term=${encodeURIComponent(term)}">Print</a>`)}` : `
      <p style="color:var(--muted);font-size:13px">Enter grades for the whole class below, then save once. Open Details for attendance, non-academic grades and remarks.</p>
      ${(() => {
        const subjects = (cur && cur.subjects ? cur.subjects.map(x => x.name) : []);
        return bulkMarksGrid(rows, subjects, term, grade, section, s => `
          <a class="btn ghost sm" href="#/entry?student=${s.id}&term=${encodeURIComponent(term)}">Details</a>
          <a class="btn ghost sm" href="#/print?student=${s.id}&term=${encodeURIComponent(term)}">Print</a>`);
      })()}`}
      <div class="actions" style="margin-top:14px">
        <a class="btn gold" href="#/print?grade=${grade}&section=${encodeURIComponent(section)}&term=${encodeURIComponent(term)}">Print whole class</a>
        <a class="btn ghost" href="#/print?grade=${grade}&section=${encodeURIComponent(section)}&term=${encodeURIComponent(term)}&only=entered">Print entered only</a>
        <a class="btn ghost" href="#/analytics?grade=${grade}&section=${encodeURIComponent(section)}&term=${encodeURIComponent(term)}">View analytics</a>
      </div>
      ${USER.role === "admin" ? `<details style="margin-top:16px"><summary style="cursor:pointer;color:var(--brown)">Copy grades from another term into ${esc(term)}</summary>
        <div class="row" style="margin-top:12px">
          <label class="field shrink" style="width:200px"><span>Copy from term</span>
            <select id="ct-from">${TERMS.filter(t => t !== term).map(t => `<option>${t}</option>`).join("")}</select></label>
          <label class="field shrink" style="width:230px"><span>Mode</span>
            <select id="ct-mode"><option value="fill">Only students with no ${esc(term)} report</option><option value="overwrite">Overwrite all</option></select></label>
          <div class="shrink"><button class="btn" id="ct-go" style="margin-bottom:13px">Copy grades</button></div>
        </div><div id="ct-msg"></div>
      </details>` : ""}`
      : `<p>No students in this class yet. <a href="#/students">Add students</a> first.</p>`;
  }
  $("#app").innerHTML = shell("marks", `
    <div class="page-head"><h1>Marks Entry</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card">
      <div class="row">
        ${gtClasses() ? gtClassField("m-class", grade, section) : `<label class="field"><span>Grade</span>
          <select id="m-grade"><option value="">Choose grade</option>${gradeChoices().map(g => `<option value="${g}" ${String(g) === grade ? "selected" : ""}>Grade ${g}</option>`).join("")}</select></label>
        <label class="field"><span>Section (optional)</span><input type="text" id="m-section" value="${esc(section)}" placeholder="A"></label>`}
        <label class="field"><span>Term</span>
          <select id="m-term">${TERMS.map(t => `<option ${t === term ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <div class="shrink"><button class="btn" id="m-go" style="margin-bottom:13px">Load class</button></div>
      </div>
    </div>
    ${grade ? `<div class="card"><h2>Grade ${esc(grade)}${section ? " – " + esc(section) : ""} · ${esc(term)}</h2>${listHtml}</div>` : ""}`);
  mountShell();
  bindBulkMarksSave(term);
  $("#m-go").onclick = () => {
    const gv = gtClassValue("m-class");
    const g = gv ? gv.grade : $("#m-grade").value;
    const sec = gv ? gv.section : $("#m-section").value.trim();
    if (!g) return;
    location.hash = `#/marks?grade=${g}&section=${encodeURIComponent(sec)}&term=${encodeURIComponent($("#m-term").value)}`;
  };
  if ($("#ct-go")) $("#ct-go").onclick = async () => {
    const fromTerm = $("#ct-from").value, mode = $("#ct-mode").value;
    if (!confirm(`Copy grades from ${fromTerm} into ${term}?`)) return;
    try {
      const r = await api("/reports/copy", { method: "POST", body: { grade, section, fromTerm, toTerm: term, mode } });
      $("#ct-msg").innerHTML = `<div class="msg ok">Copied ${r.copied} report(s)${r.skipped ? `, skipped ${r.skipped} existing` : ""}.</div>`;
      setTimeout(render, 900);
    } catch (err) { $("#ct-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
  };
}

async function viewEntry() {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const studentId = params.get("student");
  const term = params.get("term") || SETTINGS.current_term || TERMS[0];
  const [students, existing] = await Promise.all([api("/students"), api(`/reports/${Number(studentId)}/${encodeURIComponent(term)}`).catch(() => null)]);
  const student = students.find(s => s.id === Number(studentId));
  if (!student) { location.hash = "#/marks"; return; }
  const fullCur = await api("/curriculum/" + student.grade);
  const data = existing ? existing.data : {};
  const back = `#/marks?grade=${student.grade}&section=${encodeURIComponent(student.section || "")}&term=${encodeURIComponent(term)}`;

  let allowedSubjects = null;
  if (isSubjectTeacher()) {
    let [t, mine] = await Promise.all([api("/today").catch(() => null), api("/my-classes")]);
    allowedSubjects = new Set((mine.subjects || [])
      .filter(s => s.grade === student.grade && s.section === (student.section || ""))
      .map(s => s.subject));
    if (!allowedSubjects.size) {
      $("#app").innerHTML = shell("marks", `<div class="page-head"><h1>${esc(student.name)}</h1></div><div class="card"><div class="msg err">You are not assigned to this student's class.</div></div>`);
      mountShell();
      return;
    }
  }
  const cur = allowedSubjects
    ? { ...fullCur, subjects: fullCur.subjects.filter(s => allowedSubjects.has(s.name)), learningSkills: [], curricular: [] }
    : fullCur;
  const restricted = !!allowedSubjects;

  let body = "";
  if (cur.type === "gpa") {
    const marks = data.marks || {};
    body = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <h2 style="margin:0">Subjects</h2>
        <div class="quickfill">
          <span>Quick fill:</span>
          ${GRADES.filter(g => g !== "NA").map(g => `<button type="button" class="chip qf-all" data-g="${g}">${g}</button>`).join("")}
          <button type="button" class="chip qf-copy">TH → PR</button>
          <button type="button" class="chip qf-clear">Clear</button>
        </div>
      </div>
      <table class="list" id="gpa-table"><thead>
        <tr><th>Subject</th><th style="width:80px">Credit</th><th style="width:90px">TH</th><th style="width:90px">PR</th><th style="width:90px">Final</th><th style="width:70px">GP</th></tr>
      </thead><tbody>
      ${cur.subjects.map((s, i) => {
        const m = marks[s.name] || {};
        return `<tr data-subject="${esc(s.name)}">
          <td>${esc(s.name)}</td>
          <td><input type="number" class="credit-in" style="width:70px" value="${m.credit ?? s.credit}"></td>
          <td>${gradeSelect("th-" + i, m.th)}</td>
          <td>${gradeSelect("pr-" + i, m.pr)}</td>
          <td class="fin c" style="font-weight:700"></td>
          <td class="gp c"></td>
        </tr>`;
      }).join("")}
      </tbody></table>
      <div style="text-align:right;margin-top:12px">Grade Point Average <span class="gpa-pill" id="gpa-out">—</span></div>
    </div>
    <div class="card">
      <h2>Learning skills and work habits</h2>
      <table class="list"><tbody>
      ${(cur.learningSkills || []).map((s, i) => `<tr data-skill="${esc(s.name)}">
        <td><b>${esc(s.name)}</b><br><span style="font-size:12px;color:var(--muted)">${esc(s.desc)}</span></td>
        <td style="width:100px">${gradeSelect("sk-" + i, (data.skills || {})[s.name])}</td>
      </tr>`).join("")}
      </tbody></table>
    </div>
    <div class="card">
      <h2>Curricular activities</h2>
      <table class="list"><tbody>
      ${(cur.curricular || []).map((c, i) => `<tr data-curr="${esc(c)}">
        <td>${esc(c)}</td><td style="width:100px">${gradeSelect("cu-" + i, (data.curricular || {})[c], [...GRADES, "-"])}</td>
      </tr>`).join("")}
      </tbody></table>
    </div>`;
  } else {
    const marks = data.marks || {};
    body = cur.subjects.map((s, si) => `
      <div class="subject-block" data-subject="${esc(s.name)}">
        <h3 style="display:flex;justify-content:space-between;align-items:center">
          <span>${esc(s.name)}</span>
          <span class="quickfill light">${GRADES.filter(g => g !== "NA").map(g => `<button type="button" class="chip qf-block" data-g="${g}">${g}</button>`).join("")}</span>
        </h3>
        <table><tbody>
        ${s.outcomes.map((o, oi) => `<tr data-outcome="${oi}">
          <td>${s.single ? "Grade" : esc(o)}</td>
          <td>${gradeSelect(`o-${si}-${oi}`, ((marks[s.name] || {}).outcomes || [])[oi])}</td>
        </tr>`).join("")}
        </tbody></table>
      </div>`).join("");
    const fillIns = cur.subjects.filter(s => s.label && /:$/.test(s.label));
    const lbl = data.labels || {};
    const fillCard = fillIns.length && !restricted ? `<div class="card">
      <h2>Names on the report card</h2>
      <p style="color:var(--muted);font-size:13px;margin:0 0 8px">Printed after the headings, e.g. “ECA I: Football”. Leave blank to print it empty.</p>
      <div class="row">${fillIns.map(s => `<label class="field"><span>${esc(s.label)}</span>
        <input type="text" class="jr-label-in" data-subject="${esc(s.name)}" value="${esc(lbl[s.name] || "")}" placeholder="${/ECA/.test(s.name) ? "Activity" : "Language"}"></label>`).join("")}</div>
    </div>` : "";
    body = `${fillCard}<div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <h2 style="margin:0">Learning outcomes</h2>
        <div class="quickfill">
          <span>Fill all subjects:</span>
          ${GRADES.filter(g => g !== "NA").map(g => `<button type="button" class="chip qf-all-desc" data-g="${g}">${g}</button>`).join("")}
          <button type="button" class="chip qf-clear-desc">Clear</button>
        </div>
      </div>${body}</div>`;
  }

  $("#app").innerHTML = shell("marks", `
    <div class="page-head">
      <h1>${esc(student.name)}</h1>
      <div class="actions">
        <a class="btn ghost" href="${back}">Back to class</a>
        ${restricted ? "" : `<a class="btn ghost" href="#/print?student=${student.id}&term=${encodeURIComponent(term)}">Print</a>`}
        <button class="btn gold" id="save-report">Save${restricted ? " my subjects" : " report"}</button>
      </div>
    </div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    ${restricted ? `<div class="card"><div class="row">
      <label class="field"><span>Class</span><input type="text" value="Grade ${student.grade}${student.section ? " – " + esc(student.section) : ""}" disabled></label>
      <label class="field"><span>Term</span><input type="text" value="${esc(term)}" disabled></label>
    </div><p style="color:var(--muted);font-size:13px;margin:6px 0 0">You are entering your assigned subjects and attendance. Other subjects and remarks are managed by the grade teacher.</p></div>`
    : `<div class="card"><div class="row">
      <label class="field"><span>Class</span><input type="text" value="Grade ${student.grade}${student.section ? " – " + esc(student.section) : ""}" disabled></label>
      <label class="field"><span>Term</span><input type="text" value="${esc(term)}" disabled></label>
      <label class="field"><span>Report date</span><input type="date" id="r-date" value="${esc(data.date || localDay())}"></label>
      <label class="field shrink" style="width:210px"><span>Copy grades from</span>
        <select id="copy-term"><option value="">Choose a term…</option>${TERMS.filter(t => t !== term).map(t => `<option>${t}</option>`).join("")}</select></label>
      <div class="shrink"><button class="btn ghost" id="copy-btn" style="margin-bottom:13px">Copy</button></div>
    </div></div>`}
    <div id="entry-msg"></div>
    ${body}
    <div class="card">
      <h2>Attendance</h2>
      <div class="row">
        <label class="field"><span>Days present</span><input type="number" id="att-present" value="${esc(data.attendance?.present ?? "")}"></label>
        <label class="field"><span>Total school days</span><input type="number" id="att-total" value="${esc(data.attendance?.total ?? "")}"></label>
      </div>
    </div>
    ${(!restricted && cur.nonAcademic && cur.nonAcademic.length) ? `<div class="card">
      <h2>Non-Academic</h2>
      <p style="color:var(--muted);font-size:13px;margin:0 0 8px">Graded separately and shown below the total on the report card.</p>
      <table class="list"><thead><tr><th>Area</th><th style="width:120px">Grade</th><th>Remark</th></tr></thead>
      <tbody>${cur.nonAcademic.map(n => {
        const na = (data.nonAcademic || {})[n] || {};
        return `<tr data-na="${esc(n)}"><td>${esc(n)}</td>
          <td><select class="na-grade"><option value="">—</option>${GRADES.filter(g => g !== "NA").map(g => `<option ${na.grade === g ? "selected" : ""}>${g}</option>`).join("")}</select></td>
          <td><input class="na-remark" value="${esc(na.remark || "")}" placeholder="Optional"></td></tr>`;
      }).join("")}</tbody></table>
    </div>` : ""}
    ${restricted ? "" : `<div class="card">
      <h2>Remarks</h2>
      ${cur.type === "gpa"
        ? `<label class="field"><span>Academic remarks</span><textarea id="rem-academic">${esc(data.remarksAcademic || "")}</textarea></label>
           <label class="field"><span>Non-academic remarks</span><textarea id="rem-nonacademic">${esc(data.remarksNonAcademic || "")}</textarea></label>`
        : `<label class="field"><span>Remarks</span><textarea id="rem-academic">${esc(data.remarksAcademic || "")}</textarea></label>`}
      <div class="row">
        <label class="field"><span>Teacher(s)</span><input type="text" id="r-teacher" value="${esc(data.teacher || "")}"></label>
        <label class="field"><span>Principal</span><input type="text" id="r-principal" value="${esc(data.principal || SETTINGS.principal || "")}"></label>
      </div>
    </div>`}
    <div style="text-align:right"><button class="btn gold" id="save-report-2">Save${restricted ? " my subjects & attendance" : " report"}</button></div>`);
  mountShell();

  // Suggest ECA I / ECA II from the activities the student is enrolled in.
  if ($$(".jr-label-in").some(i => /^ECA/.test(i.dataset.subject) && !i.value)) {
    api("/students/" + student.id + "/eca").then(list => {
      const names = (list || []).map(a => a.name).filter(Boolean);
      ["ECA I", "ECA II"].forEach((k, i) => {
        const el = $$(".jr-label-in").find(x => x.dataset.subject === k);
        if (el && !el.value && names[i]) el.value = names[i];
      });
    }).catch(() => {});
  }

  function setSelect(el, val) {
    el.value = val;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  if (cur.type === "gpa") {
    $$(".qf-all").forEach(b => b.onclick = () => {
      $$("#gpa-table tbody tr").forEach(tr => { const s = $$("select", tr); setSelect(s[0], b.dataset.g); setSelect(s[1], b.dataset.g); });
    });
    $$(".qf-copy").forEach(b => b.onclick = () => {
      $$("#gpa-table tbody tr").forEach(tr => { const s = $$("select", tr); setSelect(s[1], s[0].value); });
    });
    $$(".qf-clear").forEach(b => b.onclick = () => {
      $$("#gpa-table tbody tr").forEach(tr => $$("select", tr).forEach(s => setSelect(s, "")));
    });
  } else {
    $$(".qf-block").forEach(b => b.onclick = e => {
      e.stopPropagation();
      const block = b.closest(".subject-block");
      $$("select", block).forEach(s => s.value = b.dataset.g);
    });
    $$(".qf-all-desc").forEach(b => b.onclick = () => {
      $$(".subject-block select").forEach(s => s.value = b.dataset.g);
    });
    $$(".qf-clear-desc").forEach(b => b.onclick = () => {
      $$(".subject-block select").forEach(s => s.value = "");
    });
  }

  if ($("#copy-btn")) $("#copy-btn").onclick = async () => {
    const fromTerm = $("#copy-term").value;
    if (!fromTerm) return;
    if (!confirm(`Copy grades from ${fromTerm} into this report? Unsaved changes here will be replaced.`)) return;
    const src = await api(`/reports/${student.id}/${encodeURIComponent(fromTerm)}`);
    if (!src || !src.data) { $("#entry-msg").innerHTML = `<div class="msg err">No ${esc(fromTerm)} report to copy.</div>`; return; }
    const sd = src.data;
    if (cur.type === "gpa") {
      $$("#gpa-table tbody tr").forEach(tr => {
        const m = (sd.marks || {})[tr.dataset.subject] || {};
        const sels = $$("select", tr);
        sels[0].value = m.th || ""; sels[1].value = m.pr || "";
        if (m.credit !== undefined && m.credit !== "") $(".credit-in", tr).value = m.credit;
      });
      $$("[data-skill]").forEach(tr => { $("select", tr).value = (sd.skills || {})[tr.dataset.skill] || ""; });
      $$("[data-curr]").forEach(tr => { $("select", tr).value = (sd.curricular || {})[tr.dataset.curr] || ""; });
      recompute();
    } else {
      $$(".subject-block").forEach(block => {
        const arr = ((sd.marks || {})[block.dataset.subject] || {}).outcomes || [];
        $$("select", block).forEach((s, i) => s.value = arr[i] || "");
      });
    }
    $("#entry-msg").innerHTML = `<div class="msg ok">Grades copied from ${esc(fromTerm)}. Review, then Save.</div>`;
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  function recompute() {
    if (cur.type !== "gpa") return;
    let sum = 0, credits = 0;
    $$("#gpa-table tbody tr").forEach(tr => {
      const th = $$("select", tr)[0].value, pr = $$("select", tr)[1].value;
      const credit = Number($(".credit-in", tr).value) || 0;
      const fin = finalFrom(th, pr);
      $(".fin", tr).textContent = fin ? fin.grade : "";
      $(".gp", tr).textContent = fin ? fin.point.toFixed(1) : "";
      if (fin && th !== "NA" && credit > 0) { sum += fin.point * credit; credits += credit; }
    });
    $("#gpa-out").textContent = credits ? (sum / credits).toFixed(2) : "—";
  }
  if (cur.type === "gpa") {
    $$("#gpa-table select, #gpa-table .credit-in").forEach(el => el.addEventListener("input", recompute));
    recompute();
  }

  function collect() {
    if (restricted) {
      const out = { marks: {}, attendance: { present: $("#att-present").value, total: $("#att-total").value } };
      if (cur.type === "gpa") {
        $$("#gpa-table tbody tr").forEach(tr => {
          const sels = $$("select", tr);
          out.marks[tr.dataset.subject] = { th: sels[0].value, pr: sels[1].value, credit: $(".credit-in", tr).value };
        });
      } else {
        $$(".subject-block").forEach(block => {
          out.marks[block.dataset.subject] = { outcomes: $$("select", block).map(s => s.value) };
        });
      }
      return out;
    }
    const out = {
      date: $("#r-date").value,
      attendance: { present: $("#att-present").value, total: $("#att-total").value },
      remarksAcademic: $("#rem-academic").value,
      remarksNonAcademic: $("#rem-nonacademic") ? $("#rem-nonacademic").value : "",
      teacher: $("#r-teacher").value,
      principal: $("#r-principal").value,
      marks: {}
    };
    if (cur.type === "gpa") {
      $$("#gpa-table tbody tr").forEach(tr => {
        const sels = $$("select", tr);
        out.marks[tr.dataset.subject] = { th: sels[0].value, pr: sels[1].value, credit: $(".credit-in", tr).value };
      });
      out.skills = {};
      $$("[data-skill]").forEach(tr => { out.skills[tr.dataset.skill] = $("select", tr).value; });
      out.curricular = {};
      $$("[data-curr]").forEach(tr => { out.curricular[tr.dataset.curr] = $("select", tr).value; });
    } else {
      $$(".subject-block").forEach(block => {
        const grades = $$("select", block).map(s => s.value);
        out.marks[block.dataset.subject] = { outcomes: grades };
      });
      if ($$(".jr-label-in").length) {
        out.labels = { ...(data.labels || {}) };
        $$(".jr-label-in").forEach(i => { out.labels[i.dataset.subject] = i.value.trim(); });
      } else if (data.labels) out.labels = data.labels;
    }
    if (cur.nonAcademic && cur.nonAcademic.length) {
      out.nonAcademic = {};
      $$("[data-na]").forEach(tr => {
        out.nonAcademic[tr.dataset.na] = { grade: $(".na-grade", tr).value, remark: $(".na-remark", tr).value };
      });
    }
    return out;
  }

  async function save() {
    try {
      await api(`/reports/${student.id}/${encodeURIComponent(term)}`, { method: "PUT", body: collect() });
      $("#entry-msg").innerHTML = `<div class="msg ok">Report saved.</div>`;
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      $("#entry-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`;
    }
  }
  $("#save-report").onclick = save;
  $("#save-report-2").onclick = save;
}

function juniorHead() {
  return `
  <div class="dochead">
    <img src="/logo.png" alt="">
    <div class="schoolname">John Dewey School</div>
    <div class="addr">${esc(SETTINGS.school_address || "Kapan Marg, Peepalbot, Maharajgunj, Nepal")}</div>
    <div class="contact">Phone No: ${esc(SETTINGS.school_phone || "")} | PO Box: ${esc(SETTINGS.school_pobox || "")} | Email: ${esc(SETTINGS.school_email || "")} | ${esc(SETTINGS.school_web || "")}</div>
  </div>
  <div class="rptband">PROGRESS REPORT</div>`;
}

function seniorHead() {
  return `
  <div class="dochead">
    <img src="/logo.png" alt="">
    <div class="schoolname">John Dewey HS School</div>
    <div class="contact">Phone No: ${esc(SETTINGS.school_phone || "")} | PO Box: ${esc(SETTINGS.school_pobox || "")} | Email: ${esc(SETTINGS.school_email || "")} | ${esc(SETTINGS.school_web || "")}</div>
  </div>
  <div class="rptband">PROGRESS REPORT</div>`;
}

function infoTable(student, term, data, classLabel) {
  return `<table class="info"><tr>
    <td style="width:45%"><span class="lbl">NAME:</span> ${esc(student.name)}</td>
    <td style="width:27%"><span class="lbl">${classLabel}:</span> ${student.grade}</td>
    <td style="width:28%"><span class="lbl">SECTION:</span> ${esc(student.section || "")}</td>
  </tr><tr>
    <td><span class="lbl">TERM:</span> ${esc(term)}</td>
    <td colspan="2"><span class="lbl">DATE:</span> ${esc(data.date || "")}</td>
  </tr></table>`;
}

function oblock(title, rows) {
  return `<div class="oblock"><table>
    <tr><th>${title}</th><th class="g">GRADE</th></tr>
    ${rows}
  </table></div>`;
}

function renderGpaSheets(student, term, cur, data) {
  const { rows, gpa } = computeGPA(cur, data.marks || {});
  const skills = data.skills || {};
  const curric = data.curricular || {};
  const totalIdx = cur.subjects.findIndex(s => s.name === cur.totalAfter);
  const splitAt = totalIdx >= 0 ? totalIdx + 1 : rows.length;
  const rowHtml = r => `<tr>
    <td class="subj">${esc(r.subject)}</td><td class="c">${r.credit === 0 || r.credit === "" ? "" : r.credit}</td>
    <td class="c">${r.th}</td><td class="c">${r.pr}</td><td class="c"><b>${r.final}</b></td><td class="c">${r.point}</td><td style="width:26mm"></td>
  </tr>`;
  return `
  <div class="sheet">
    ${seniorHead()}
    ${infoTable(student, term, data, "LEVEL")}
    <table class="marks">
      <thead><tr>
        <th style="text-align:left">SUBJECTS</th><th style="width:14mm">CREDIT HOUR</th>
        <th style="width:9mm">TH</th><th style="width:9mm">PR</th>
        <th style="width:13mm">FINAL GRADE</th><th style="width:15mm">GRADE POINT</th><th style="width:26mm">REFERENCE</th>
      </tr></thead>
      <tbody>
      ${rows.slice(0, splitAt).map(rowHtml).join("")}
      <tr class="gparow"><td>Total</td><td colspan="3" style="text-align:right">GRADE POINT AVERAGE</td><td colspan="3" class="c">${gpa}</td></tr>
      ${rows.slice(splitAt).map(rowHtml).join("")}
      </tbody>
    </table>
    ${(cur.nonAcademic && cur.nonAcademic.length) ? `<table class="marks na-table" style="margin-top:3mm">
      <thead><tr><th style="text-align:left">NON-ACADEMIC</th><th style="width:16mm">GRADE</th><th style="text-align:left">REMARK</th></tr></thead>
      <tbody>${cur.nonAcademic.map(n => {
        const na = (data.nonAcademic || {})[n] || {};
        return `<tr><td class="subj">${esc(n)}</td><td class="c"><b>${esc(na.grade || "")}</b></td><td>${esc(na.remark || "")}</td></tr>`;
      }).join("")}</tbody>
    </table>` : ""}
    <div class="lbl-box"><div class="side">ACADEMIC REMARKS</div><div class="remarks-box">${esc(data.remarksAcademic || "")}</div></div>
  </div>
  <div class="sheet">
    <div style="display:flex;gap:5mm">
      <div style="flex:1.15">
        <table class="marks">
          <thead><tr><th style="text-align:left">LEARNING SKILLS AND WORK HABITS</th><th style="width:12mm">GRADE</th></tr></thead>
          <tbody>${(cur.learningSkills || []).map(s => `<tr>
            <td><b>${esc(s.name)}</b><br>${esc(s.desc)}</td><td class="c"><b>${esc(skills[s.name] || "")}</b></td>
          </tr>`).join("")}</tbody>
        </table>
        <table class="marks" style="margin-top:4mm">
          <thead><tr><th style="text-align:left">CURRICULAR ACTIVITIES</th><th style="width:12mm">GRADE</th></tr></thead>
          <tbody>${(cur.curricular || []).map(c => `<tr><td class="subj">${esc(c)}</td><td class="c"><b>${esc(curric[c] || "")}</b></td></tr>`).join("")}</tbody>
        </table>
      </div>
      <div style="flex:1">
        <table class="marks">
          <thead><tr><th>GRADE</th><th>SCORE</th><th>INDICATION</th><th>DESCRIPTION</th></tr></thead>
          <tbody>${SCALE.scale.map(s => `<tr><td class="c"><b>${s.grade}</b></td><td class="c">${esc(s.score)}</td><td>${esc(s.indication)}</td><td>${esc(s.desc)}</td></tr>`).join("")}</tbody>
        </table>
        <table class="marks" style="margin-top:4mm">
          <thead><tr><th style="text-align:left">ATTENDANCE</th><th style="width:14mm">DAYS</th></tr></thead>
          <tbody>
            <tr><td>Number of days present</td><td class="c">${esc(data.attendance?.present ?? "")}</td></tr>
            <tr><td>Total number of school days</td><td class="c">${esc(data.attendance?.total ?? "")}</td></tr>
          </tbody>
        </table>
        <div class="disclaimer"><b>Disclaimer:</b> This Report Card shows a reflection of the student's achievement to date. The grades and remarks in each criterion is based on subjective assessment made by respective teachers and their exact interpretation may differ subject to standards and context. The school administration can be contacted for the school's exact interpretation.</div>
      </div>
    </div>
    <div class="lbl-box"><div class="side">NON ACADEMIC REMARKS</div><div class="remarks-box">${esc(data.remarksNonAcademic || "")}</div></div>
    <div class="sigs">
      <div class="sig"><div class="line">${esc(data.teacher || "")}</div><div class="role">Teacher</div></div>
      <div class="sig"><div class="line">${esc(data.principal || SETTINGS.principal || "")}</div><div class="role">Principal</div></div>
    </div>
  </div>`;
}

// Grades 1–3 progress report — laid out like the school's sample marksheets
// (two Letter pages: subjects in two columns; achievement levels, note,
// remarks, signatures and the school footer on page 2).
function renderDescriptiveSheets(student, term, cur, data) {
  const marks = data.marks || {};
  const labels = data.labels || {};
  const byName = Object.fromEntries(cur.subjects.map(s => [s.name, s]));
  const roman = cur.roman || ({ 1: "I", 2: "II", 3: "III" })[student.grade] || String(student.grade);
  const isDeva = t => /[ऀ-ॿ]/.test(t);
  const block = s => {
    if (!s) return "";
    const grades = (marks[s.name] || {}).outcomes || [];
    const fill = labels[s.name] ? ` <span class="jr-fill">${esc(labels[s.name])}</span>` : "";
    const title = `${esc(s.label || s.name)}${fill}`;
    return `<table class="jr-block${isDeva(s.name) ? " deva" : ""}" data-subject="${esc(s.name)}">
      <tr><th>${title}</th><th class="g">GRADE</th></tr>
      ${s.outcomes.map((o, i) => `<tr><td${isDeva(o) ? ' class="deva"' : ""}>${esc(o)}</td><td class="g">${esc(grades[i] || "")}</td></tr>`).join("")}
    </table>`;
  };
  // Fall back to an even split if a curriculum has no layout (e.g. edited by hand)
  const layout = cur.layout || (() => {
    const n = cur.subjects.map(s => s.name), h = Math.ceil(n.length / 2), q = Math.ceil(h / 2);
    return { p1: [n.slice(0, q), n.slice(q, h)], p2: [n.slice(h, h + Math.ceil((n.length - h) / 2)), n.slice(h + Math.ceil((n.length - h) / 2))] };
  })();
  const placed = new Set([...layout.p1.flat(), ...layout.p2.flat()]);
  const leftovers = cur.subjects.filter(s => !placed.has(s.name)).map(s => s.name);
  const col = names => names.map(n => block(byName[n])).join("");
  const levels = `<table class="jr-block jr-levels"><tr><th colspan="2">ACHIEVEMENT LEVELS</th></tr>
    ${SCALE.levels.map(l => `<tr><td colspan="2"><b>${esc(l.grade)}</b> ${esc(l.text)}</td></tr>`).join("")}</table>`;
  const contact = [SETTINGS.school_email, SETTINGS.school_web].filter(Boolean);
  return `
  <div class="sheet jr jr-g${roman}${cur.accent ? " jr-accent" : ""}">
    <div class="jr-inner">
    <div class="jr-head">
      <img src="/logo.png" alt="">
      <div class="jr-name">John Dewey School</div>
      <div class="jr-addr">${esc(SETTINGS.school_address || "Kapan Marg, Peepalbot, Maharajgunj, Nepal")}</div>
      <div class="jr-contact">Phone No: ${esc(SETTINGS.school_phone || "")} | PO Box: ${esc(SETTINGS.school_pobox || "")} | Email: <span class="jr-link">${esc(SETTINGS.school_email || "")}</span> | <span class="jr-link">${esc(SETTINGS.school_web || "")}</span></div>
    </div>
    <div class="jr-band">PROGRESS REPORT</div>
    <div class="jr-info">
      <div><span>NAME:</span> ${esc(student.name)}</div><div><span>CLASS:</span> ${roman}</div><div><span>SECTION:</span> ${esc(student.section || "")}</div>
      <div><span>TERM:</span> ${esc(term)}</div><div><span>DATE:</span> ${esc(data.date || "")}</div><div></div>
    </div>
    <div class="jr-title">YOUR CHILD'S LEARNING THIS TERM/SUBJECTS</div>
    <div class="jr-cols jr-flow"><div>${col(layout.p1[0])}</div><div>${col(layout.p1[1])}</div></div>
  </div></div>
  <div class="sheet jr jr-g${roman}${cur.accent ? " jr-accent" : ""}">
    <div class="jr-inner">
    <div class="jr-cols jr-flow"><div>${col(layout.p2[0])}</div><div>${col(layout.p2[1])}${col(leftovers)}</div></div>
    <div class="jr-cols jr-lower">
      <div>${levels}</div>
      <div class="jr-note"><b>Note</b><br>This Report Card shows the student's achievement to date but doesn't encompass everything. The grades and remarks in each criterion are based on subjective continuous assessment made by respective teachers and its exact interpretation may differ subject to standards and context.</div>
    </div>
    <div class="jr-remarks"><b>Remarks:</b><div>${esc(data.remarksAcademic || "")}</div></div>
    <div class="jr-sigs">
      <div><div class="nm">${esc(data.teacher || "")}</div><div class="dots">……………………..</div><div>Teacher</div></div>
      <div><div class="nm">${esc(data.principal || SETTINGS.principal || "")}</div><div class="dots">……………..</div><div>Principal</div></div>
      <div><div class="nm"></div><div class="dots">……………..</div><div>Guardian</div></div>
    </div>
    <div class="jr-foot">
      <div class="jr-foot-name">JOHN DEWEY SCHOOL</div>
      <div>Kapan Marg, Peepalbot, Maharajgunj, Kathmandu</div>
      <div>Tel: +977-01-5911792/93/94/95 | Email: <span class="jr-link">${esc(SETTINGS.school_email || "johndewey06@gmail.com")}</span> | <span class="jr-link">www.johndewey.edu.np</span></div>
    </div>
  </div></div>`;
}

// A Grades 1–3 page must always print on exactly one Letter page. If a page
// is too tall (long remarks, outcomes added in the curriculum editor), shrink
// just that page until it fits — nothing is ever cut off.
const JR_PAGE_MM = 258; // 279.4mm Letter minus printed padding (15mm), with a little spare
function fitJuniorSheets() {
  const sheets = $$(".sheet.jr .jr-inner");
  if (!sheets.length) return;
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;height:" + JR_PAGE_MM + "mm";
  document.body.appendChild(probe);
  const max = probe.offsetHeight; probe.remove();
  sheets.forEach(el => {
    el.style.zoom = "";
    el.querySelectorAll(".jr-flow").forEach(balanceJuniorColumns);
    const h = el.offsetHeight;
    if (h > max) el.style.zoom = String(Math.floor((max / h) * 1000) / 1000);
  });
}
window.addEventListener("beforeprint", fitJuniorSheets);

// Even out the two subject columns so neither leaves a big empty space, the
// way the school's sheet carries Mathematics over from one column to the next.
// Rows move one at a time across the column break; reading order never changes.
function balanceJuniorColumns(flow) {
  const [L, R] = flow.children;
  if (!L || !R) return;
  const dataRows = t => [...t.rows].filter(r => r.querySelector("td"));
  const headRow = t => [...t.rows].find(r => r.querySelector("th"));
  const newTable = like => { const t = document.createElement("table"); t.className = like.className; t.dataset.subject = like.dataset.subject; t.appendChild(document.createElement("tbody")); return t; };
  for (let guard = 0; guard < 80; guard++) {
    const diff = R.offsetHeight - L.offsetHeight;
    if (diff > 0) {                       // right is taller: move its first row to the end of the left
      const rt = R.querySelector("table"); if (!rt) return;
      const row = dataRows(rt)[0]; if (!row) return;
      const h = row.offsetHeight + (headRow(rt) ? headRow(rt).offsetHeight : 0);
      if (diff < h * 2) return;            // moving it would not make the columns more even
      let lt = L.lastElementChild;
      if (!lt || lt.dataset.subject !== rt.dataset.subject) {
        lt = newTable(rt); L.appendChild(lt);
        const hr = headRow(rt); if (hr) lt.tBodies[0].appendChild(hr);
      }
      lt.tBodies[0].appendChild(row);
      if (!dataRows(rt).length) rt.remove();
    } else if (diff < 0) {                // left is taller: move its last row to the top of the right
      const lt = L.lastElementChild; if (!lt) return;
      const rows = dataRows(lt);
      if (rows.length < 2) return;         // never leave a heading on its own
      const row = rows[rows.length - 1];
      if (-diff < row.offsetHeight * 2) return;
      let rt = R.firstElementChild;
      if (!rt || rt.dataset.subject !== lt.dataset.subject || headRow(rt)) { rt = newTable(lt); R.insertBefore(rt, R.firstChild); }
      rt.tBodies[0].insertBefore(row, rt.tBodies[0].firstChild);
    } else return;
  }
}

async function viewPrint() {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const term = params.get("term") || SETTINGS.current_term || TERMS[0];
  let sheets = "";
  if (params.get("student")) {
    const [students, rep] = await Promise.all([api("/students"), api(`/reports/${Number(params.get("student"))}/${encodeURIComponent(term)}`).catch(() => null)]);
    const student = students.find(s => s.id === Number(params.get("student")));
    if (!student) { location.hash = "#/marks"; return; }
    const cur = await api("/curriculum/" + student.grade);
    const data = rep ? rep.data : {};
    sheets = cur.type === "gpa" ? renderGpaSheets(student, term, cur, data) : renderDescriptiveSheets(student, term, cur, data);
  } else if (params.get("grade")) {
    const grade = params.get("grade");
    const only = params.get("only");
    let [cur, rows] = await Promise.all([api("/curriculum/" + grade), api(`/reports/class/${grade}/${encodeURIComponent(term)}${params.get("section") ? `?section=${encodeURIComponent(params.get("section"))}` : ""}`)]);
    if (only === "entered") rows = rows.filter(s => s.report);
    sheets = rows.map(s => {
      const data = s.report || {};
      return cur.type === "gpa" ? renderGpaSheets(s, term, cur, data) : renderDescriptiveSheets(s, term, cur, data);
    }).join("");
    if (!sheets) sheets = `<div class="sheet"><p>No matching students to print.</p></div>`;
  }
  setPrintMode(true);
  $("#app").innerHTML = `
    <div id="print-scale">${sheets}</div>
    ${printBar("history.back()")}`;

  fitJuniorSheets();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitJuniorSheets);
  fitPrintScale();
}

async function viewAnalytics() {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  { const d = gtDefault(params); if (d) { params.set("grade", d.grade); params.set("section", d.section); } }
  const grade = params.get("grade") || "";
  const section = params.get("section") || "";
  const term = params.get("term") || SETTINGS.current_term || TERMS[0];

  let myClasses = null;
  if (isSubjectTeacher()) {
    let [t, mine] = await Promise.all([api("/today").catch(() => null), api("/my-classes")]);
    const seen = {};
    (mine.subjects || []).forEach(s => { seen[s.grade + "|" + s.section] = { grade: s.grade, section: s.section }; });
    myClasses = Object.values(seen);
  } else if (gtClasses()) {
    myClasses = gtClasses().map(c => ({ grade: c.grade, section: c.section || "" }));
  }

  let body = `<p>Choose a grade and term to see rankings, averages and attendance.</p>`;
  if (grade) {
    const a = await api(`/analytics/${grade}/${encodeURIComponent(term)}${section ? `?section=${encodeURIComponent(section)}` : ""}`);
    const s = a.summary;
    if (s.type === "gpa") {
      const medal = r => r === 1 ? "🥇" : r === 2 ? "🥈" : r === 3 ? "🥉" : r;
      body = `
        <div class="stat-grid">
          <div class="stat"><div class="n">${s.entered}/${s.total}</div><div class="l">Reports entered</div></div>
          <div class="stat"><div class="n">${s.avgGpa ?? "—"}</div><div class="l">Class average GPA</div></div>
          <div class="stat"><div class="n">${s.topGpa ?? "—"}</div><div class="l">Top GPA</div></div>
          <div class="stat"><div class="n">${s.lowGpa ?? "—"}</div><div class="l">Lowest GPA</div></div>
        </div>
        <div class="card"><h2>Class ranking</h2>
          <table class="list"><thead><tr><th style="width:60px">Rank</th><th>Name</th><th>Section</th><th style="width:90px">GPA</th><th style="width:110px">Attendance</th><th></th></tr></thead><tbody>
          ${a.students.map(st => `<tr>
            <td style="font-weight:700">${st.rank ? medal(st.rank) : "—"}</td>
            <td>${esc(st.name)}</td><td>${esc(st.section || "")}</td>
            <td>${st.gpa != null ? st.gpa.toFixed(2) : '<span class="badge empty">Pending</span>'}</td>
            <td>${st.attendance != null ? st.attendance + "%" : ""}</td>
            <td class="r">${isSubjectTeacher()
              ? `<a class="btn ghost sm" href="#/student?id=${st.id}">Profile</a>`
              : `<a class="btn ghost sm" href="#/entry?student=${st.id}&term=${encodeURIComponent(term)}">Edit</a>
                 <a class="btn ghost sm" href="#/print?student=${st.id}&term=${encodeURIComponent(term)}">Print</a>`}</td>
          </tr>`).join("")}
          </tbody></table>
        </div>
        <div class="card"><h2>Subject averages (grade points)</h2>
          <table class="list"><thead><tr><th>Subject</th><th style="width:120px">Avg point</th><th style="width:100px">Graded</th><th>Bar</th></tr></thead><tbody>
          ${a.bySubject.map(sub => `<tr>
            <td>${esc(sub.subject)}</td><td>${sub.avg != null ? sub.avg.toFixed(2) : "—"}</td><td>${sub.count}</td>
            <td><div class="minibar"><span style="width:${sub.avg != null ? Math.round(sub.avg / 4 * 100) : 0}%"></span></div></td>
          </tr>`).join("")}
          </tbody></table>
        </div>`;
    } else {
      body = `
        <div class="stat-grid">
          <div class="stat"><div class="n">${s.entered}/${s.total}</div><div class="l">Reports entered</div></div>
          <div class="stat"><div class="n">${s.total}</div><div class="l">Students</div></div>
        </div>
        <div class="card"><h2>Class list · ${esc(term)}</h2>
          <p style="color:var(--muted)">Grades 1–3 use descriptive assessment, so there is no GPA ranking. Attendance and completion are shown below.</p>
          <table class="list"><thead><tr><th>Roll</th><th>Name</th><th>Status</th><th style="width:120px">Attendance</th><th></th></tr></thead><tbody>
          ${a.students.map(st => `<tr>
            <td>${st.roll ?? ""}</td><td>${esc(st.name)}</td>
            <td>${st.entered ? '<span class="badge done">Entered</span>' : '<span class="badge empty">Pending</span>'}</td>
            <td>${st.attendance != null ? st.attendance + "%" : ""}</td>
            <td class="r"><a class="btn ghost sm" href="#/entry?student=${st.id}&term=${encodeURIComponent(term)}">Edit</a></td>
          </tr>`).join("")}
          </tbody></table>
        </div>`;
    }
  }
  $("#app").innerHTML = shell("analytics", `
    <div class="page-head"><h1>Analytics</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card"><div class="row">
      ${myClasses && myClasses.length === 1 && isGradeTeacher() ? `<label class="field shrink" style="width:190px"><span>Class</span><input value="Grade ${myClasses[0].grade}${myClasses[0].section ? " – " + esc(myClasses[0].section) : ""}" disabled></label>`
      : myClasses ? `<label class="field"><span>Class</span>
        <select id="a-classpick"><option value="">Choose class</option>${myClasses.map(c => `<option value="${c.grade}|${c.section}" ${String(c.grade) === grade && c.section === section ? "selected" : ""}>Grade ${c.grade}${c.section ? " – " + esc(c.section) : ""}</option>`).join("")}</select></label>`
      : `<label class="field"><span>Grade</span>
        <select id="a-grade"><option value="">Choose grade</option>${gradeChoices().map(g => `<option value="${g}" ${String(g) === grade ? "selected" : ""}>Grade ${g}</option>`).join("")}</select></label>
      <label class="field"><span>Section (optional)</span><input type="text" id="a-section" value="${esc(section)}" placeholder="A"></label>`}
      <label class="field"><span>Term</span><select id="a-term">${TERMS.map(t => `<option ${t === term ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <div class="shrink"><button class="btn" id="a-go" style="margin-bottom:13px">Load</button></div>
    </div></div>
    ${body}`);
  mountShell();
  $("#a-go").onclick = () => {
    let g, sec;
    if (myClasses) {
      if (!$("#a-classpick")) { g = String(myClasses[0].grade); sec = myClasses[0].section || ""; }
      else {
        const v = $("#a-classpick").value;
        if (!v) return;
        [g, sec] = v.split("|");
      }
    } else {
      g = $("#a-grade").value;
      if (!g) return;
      sec = $("#a-section").value.trim();
    }
    location.hash = `#/analytics?grade=${g}&section=${encodeURIComponent(sec || "")}&term=${encodeURIComponent($("#a-term").value)}`;
  };
}

async function viewReports() {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const term = params.get("term") || SETTINGS.current_term || TERMS[0];
  const stats = await api("/stats");
  const gradeCards = stats.byGrade.map(g => `
    <div class="report-card">
      <div class="rc-head"><span>Grade ${g.grade}</span><span class="rc-count">${g.c} student${g.c === 1 ? "" : "s"}</span></div>
      <div class="rc-actions">
        <a class="btn gold sm" href="#/print?grade=${g.grade}&term=${encodeURIComponent(term)}">Print all</a>
        <a class="btn ghost sm" href="#/print?grade=${g.grade}&term=${encodeURIComponent(term)}&only=entered">Entered only</a>
        <a class="btn ghost sm" href="#/analytics?grade=${g.grade}&term=${encodeURIComponent(term)}">Analytics</a>
      </div>
    </div>`).join("");
  $("#app").innerHTML = shell("reports", `
    <div class="page-head"><h1>Reports & Printing</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card">
      <div class="row">
        <label class="field shrink" style="width:220px"><span>Term to print</span>
          <select id="rp-term">${TERMS.map(t => `<option ${t === term ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      </div>
      <p style="color:var(--muted)">Open a class to print every marksheet at once, then use your browser's Print dialog to save as one PDF or send to a printer. Each student prints on its own pages exactly matching the original layout.</p>
    </div>
    <div class="report-grid">${gradeCards || "<p>No students yet.</p>"}</div>`);
  mountShell();
  $("#rp-term").onchange = e => { location.hash = "#/reports?term=" + encodeURIComponent(e.target.value); };
}

async function viewClasses() {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const openGrade = params.get("grade");
  const openSection = params.get("section") || "";

  if (openGrade !== null && openGrade !== undefined && openGrade !== "") {
    return viewClassDetail(openGrade, openSection);
  }

  let body = "";
  if (isAdmin()) {
    const [classes, users] = await Promise.all([api("/classes"), api("/users")]);
    const gradeTeachers = users.filter(u => u.role === "grade_teacher" || u.role === "admin");
    const rows = classes.map(c => `
      <tr data-id="${c.id}" data-grade="${c.grade}" data-section="${esc(c.section)}">
        <td><a href="#/classes?grade=${c.grade}&section=${encodeURIComponent(c.section)}" class="stlink">Grade ${c.grade}${c.section ? " – " + esc(c.section) : ""}</a></td>
        <td>
          <select class="gt-select" data-id="${c.id}">
            <option value="">— unassigned —</option>
            ${gradeTeachers.map(u => `<option value="${u.id}" ${u.id === c.grade_teacher_id ? "selected" : ""}>${esc(u.name)}</option>`).join("")}
          </select>
        </td>
        <td class="r">${c.students}</td>
        <td class="r">
          <a class="btn ghost sm" href="#/classes?grade=${c.grade}&section=${encodeURIComponent(c.section)}">Manage</a>
          <button class="btn danger sm del-class">Remove</button>
        </td>
      </tr>`).join("");
    body = `
      <div class="card">
        <h2>Create a class</h2>
        <div id="cl-msg"></div>
        <form id="add-class"><div class="row">
          <label class="field shrink" style="width:130px"><span>Grade</span>
            <select name="grade">${gradeChoices().map(g => `<option value="${g}">Grade ${g}</option>`).join("")}</select></label>
          <label class="field shrink" style="width:120px"><span>Section</span><input type="text" name="section" placeholder="A"></label>
          <label class="field"><span>Grade teacher</span>
            <select name="grade_teacher_id"><option value="">Assign later</option>${gradeTeachers.map(u => `<option value="${u.id}">${esc(u.name)} (${esc(u.role)})</option>`).join("")}</select></label>
          <div class="shrink"><button class="btn" type="submit" style="margin-bottom:13px">Create class</button></div>
        </div></form>
        <p style="color:var(--muted);font-size:13px;margin-top:4px">Need a new grade teacher account first? Create one in <a href="#/settings">Settings → Teacher accounts</a>, then assign them here.</p>
      </div>
      <div class="card">
        <h2>All classes</h2>
        ${classes.length ? `<table class="list"><thead><tr><th>Class</th><th>Grade teacher</th><th class="r">Students</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : `<p>No classes yet. Create one above.</p>`}
      </div>`;
  } else {
    const mine = await api("/my-classes");
    const classes = mine.classes || [];
    body = `
      <div class="card">
        <h2>My classes</h2>
        ${classes.length ? `<div class="report-grid">${classes.map(c => `
          <div class="report-card">
            <div class="rc-head"><span>Grade ${c.grade}${c.section ? " – " + esc(c.section) : ""}</span></div>
            <div class="rc-actions">
              <a class="btn gold sm" href="#/classes?grade=${c.grade}&section=${encodeURIComponent(c.section)}">Manage subject teachers</a>
              <a class="btn ghost sm" href="#/students?grade=${c.grade}&section=${encodeURIComponent(c.section)}">Students</a>
              <a class="btn ghost sm" href="#/marks?grade=${c.grade}&section=${encodeURIComponent(c.section)}">Enter marks</a>
            </div>
          </div>`).join("")}</div>` : `<p>You have not been assigned as a grade teacher of any class yet. Ask an administrator to assign you.</p>`}
      </div>`;
  }

  $("#app").innerHTML = shell("classes", `
    <div class="page-head"><h1>Classes</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    ${body}`);
  mountShell();

  if (isAdmin()) {
    $("#add-class").onsubmit = async e => {
      e.preventDefault();
      try {
        await api("/classes", { method: "POST", body: Object.fromEntries(new FormData(e.target)) });
        render();
      } catch (err) { $("#cl-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    };
    $$(".gt-select").forEach(sel => sel.onchange = async () => {
      await api("/classes/" + sel.dataset.id, { method: "PUT", body: { grade_teacher_id: sel.value || null } });
    });
    $$(".del-class").forEach(b => b.onclick = async () => {
      if (!confirm("Remove this class? Students and their reports are not deleted.")) return;
      await api("/classes/" + b.closest("tr").dataset.id, { method: "DELETE" });
      render();
    });
  }
}

async function viewClassDetail(grade, section) {
  const secKey = section || "-";
  let data;
  try {
    data = await api(`/classes/${grade}/${encodeURIComponent(secKey)}/teachers`);
  } catch (err) {
    $("#app").innerHTML = shell("classes", `<div class="page-head"><h1>Class</h1></div><div class="card"><div class="msg err">${esc(err.message)}</div></div>`);
    mountShell();
    return;
  }
  const gt = data.gradeTeacher;
  const teachers = data.subjectTeachers || [];
  const cur = await api("/curriculum/" + grade);
  const subjectNames = cur.subjects.map(s => s.name);

  // existing subject teachers school-wide, to reuse across classes
  let existing = [];
  try { existing = await api("/subject-teachers"); } catch {}
  const assignedIds = new Set(teachers.map(t => t.id));
  const reusable = existing.filter(e => !assignedIds.has(e.id));

  const teacherRows = teachers.map(t => `
    <tr data-id="${t.id}">
      <td><b>${esc(t.name)}</b></td><td>${esc(t.email)}</td>
      <td>${t.subjects.map(s => `<span class="pill">${esc(s)}</span>`).join(" ")}</td>
      <td class="r"><button class="btn danger sm del-teacher">Remove</button></td>
    </tr>`).join("");

  const gtCard = gt ? `
    <div class="teacher-profile">
      <div class="tp-avatar">${esc(gt.name.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase())}</div>
      <div class="tp-info">
        <div class="tp-name">${esc(gt.name)}</div>
        <div class="tp-role">Grade Teacher (class in-charge)</div>
        <div class="tp-email">${esc(gt.email)}</div>
      </div>
    </div>`
    : `<p style="color:var(--muted)">No grade teacher assigned yet.${isAdmin() ? " Assign one from the Classes list." : ""}</p>`;

  $("#app").innerHTML = shell("classes", `
    <div class="page-head">
      <h1>Grade ${esc(grade)}${section ? " – " + esc(section) : ""}</h1>
      <div class="actions"><a class="btn ghost" href="#/classes">Back</a>
        <a class="btn ghost" href="#/students?grade=${grade}&section=${encodeURIComponent(section)}">Students</a>
        <a class="btn gold" href="#/marks?grade=${grade}&section=${encodeURIComponent(section)}">Enter marks</a></div>
    </div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div id="td-msg"></div>
    <div class="card">
      <h2>Grade teacher</h2>
      ${gtCard}
      <div class="class-meta">${data.studentCount} student${data.studentCount === 1 ? "" : "s"} in this class</div>
    </div>
    <div class="card">
      <h2>Assigned subject teachers</h2>
      ${teachers.length ? `<table class="list"><thead><tr><th>Name</th><th>Email</th><th>Subjects</th><th></th></tr></thead><tbody>${teacherRows}</tbody></table>` : `<p>No subject teachers assigned to this class yet.</p>`}
    </div>
    ${reusable.length ? `
    <div class="card">
      <h2>Assign an existing teacher</h2>
      <p style="color:var(--muted);font-size:13px">Pick a teacher who already has a login (added by any grade teacher) and choose which subjects they teach in this class.</p>
      <form id="assign-existing">
        <div class="row">
          <label class="field"><span>Teacher</span>
            <select name="userId" required><option value="">Choose a teacher…</option>${reusable.map(e => `<option value="${e.id}">${esc(e.name)} — ${esc(e.email)}</option>`).join("")}</select></label>
        </div>
        <div class="field"><span>Subjects in this class</span>
          <div class="subject-picker">
            ${subjectNames.map(s => `<label class="pick-sub"><input type="checkbox" name="subjects" value="${esc(s)}"> ${esc(s)}</label>`).join("")}
          </div>
        </div>
        <button class="btn gold" type="submit" style="margin-top:12px">Assign to this class</button>
      </form>
    </div>` : ""}
    <div class="card">
      <h2>Add a new subject teacher</h2>
      <p style="color:var(--muted);font-size:13px">Creates a new login and assigns the subjects they can enter marks for in this class.</p>
      <form id="add-teacher">
        <div class="row">
          <label class="field"><span>Full name</span><input type="text" name="name" required></label>
          <label class="field"><span>Login email</span><input type="email" name="email" required></label>
          <label class="field shrink" style="width:170px"><span>Password</span><input type="text" name="password" required></label>
        </div>
        <div class="field"><span>Subjects they teach</span>
          <div class="subject-picker">
            ${subjectNames.map(s => `<label class="pick-sub"><input type="checkbox" name="subjects" value="${esc(s)}"> ${esc(s)}</label>`).join("")}
          </div>
        </div>
        <button class="btn gold" type="submit" style="margin-top:12px">Create teacher & assign subjects</button>
      </form>
    </div>`);
  mountShell();

  const secParam = section ? encodeURIComponent(section) : "-";
  $("#add-teacher").onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const subjects = f.getAll("subjects");
    if (!subjects.length) { $("#td-msg").innerHTML = `<div class="msg err">Select at least one subject.</div>`; window.scrollTo({top:0}); return; }
    try {
      await api(`/classes/${grade}/${secParam}/teachers`, { method: "POST", body: {
        name: f.get("name"), email: f.get("email"), password: f.get("password"), subjects
      } });
      render();
    } catch (err) { $("#td-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; window.scrollTo({top:0}); }
  };
  if ($("#assign-existing")) $("#assign-existing").onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const subjects = f.getAll("subjects");
    if (!f.get("userId")) { $("#td-msg").innerHTML = `<div class="msg err">Choose a teacher.</div>`; window.scrollTo({top:0}); return; }
    if (!subjects.length) { $("#td-msg").innerHTML = `<div class="msg err">Select at least one subject.</div>`; window.scrollTo({top:0}); return; }
    try {
      await api(`/classes/${grade}/${secParam}/teachers`, { method: "POST", body: { userId: f.get("userId"), subjects } });
      render();
    } catch (err) { $("#td-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; window.scrollTo({top:0}); }
  };
  $$(".del-teacher").forEach(b => b.onclick = async () => {
    if (!confirm("Remove this subject teacher from this class?")) return;
    await api(`/classes/${grade}/${secParam}/teachers/${b.closest("tr").dataset.id}`, { method: "DELETE" });
    render();
  });
}

async function viewTeachers() {
  if (!canManageClass()) { location.hash = "#/dashboard"; return; }
  let teachers = [];
  try { teachers = await api("/teachers"); } catch (err) {
    $("#app").innerHTML = shell("teachers", `<div class="page-head"><h1>Teachers</h1></div><div class="card"><div class="msg err">${esc(err.message)}</div></div>`);
    mountShell(); return;
  }
  const cls = c => `Grade ${c.grade}${c.section ? " – " + esc(c.section) : ""}`;
  const gradeTeachers = teachers.filter(t => t.role === "grade_teacher");
  const subjectTeachers = teachers.filter(t => t.role === "subject_teacher");

  const gtCard = t => `
    <div class="teacher-card">
      <div class="tc-top">
        <div class="tp-avatar sm">${esc(t.name.split(" ").map(w => w[0]).slice(0,2).join("").toUpperCase())}</div>
        <div><div class="tc-name">${esc(t.name)}</div><div class="tc-email">${esc(t.email)}</div></div>
      </div>
      <div class="tc-body">
        <div class="tc-label">In charge of</div>
        ${t.gradeClasses.length ? t.gradeClasses.map(c => `<a class="chiplink" href="#/classes?grade=${c.grade}&section=${encodeURIComponent(c.section)}">${cls(c)}</a>`).join(" ") : `<span class="muted">No class assigned</span>`}
        ${t.teaching.length ? `<div class="tc-label" style="margin-top:10px">Also teaches</div>${t.teaching.map(x => `<div class="teach-row"><b>${cls(x)}:</b> ${x.subjects.map(s => `<span class="pill">${esc(s)}</span>`).join(" ")}</div>`).join("")}` : ""}
      </div>
    </div>`;

  const stCard = t => `
    <div class="teacher-card">
      <div class="tc-top">
        <div class="tp-avatar sm alt">${esc(t.name.split(" ").map(w => w[0]).slice(0,2).join("").toUpperCase())}</div>
        <div><div class="tc-name">${esc(t.name)}</div><div class="tc-email">${esc(t.email)}</div></div>
      </div>
      <div class="tc-body">
        <div class="tc-label">Teaches</div>
        ${t.teaching.length ? t.teaching.map(x => `<div class="teach-row"><a class="chiplink" href="#/classes?grade=${x.grade}&section=${encodeURIComponent(x.section)}">${cls(x)}</a> ${x.subjects.map(s => `<span class="pill">${esc(s)}</span>`).join(" ")}</div>`).join("") : `<span class="muted">Not assigned to any class yet</span>`}
      </div>
    </div>`;

  $("#app").innerHTML = shell("teachers", `
    <div class="page-head"><h1>Teachers</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card">
      <h2>Grade teachers <span class="count">(${gradeTeachers.length})</span></h2>
      ${gradeTeachers.length ? `<div class="teacher-grid">${gradeTeachers.map(gtCard).join("")}</div>` : `<p class="muted">No grade teachers yet. Add them in <a href="#/settings">Settings</a>, then assign to a class in <a href="#/classes">Classes</a>.</p>`}
    </div>
    <div class="card">
      <h2>Subject teachers <span class="count">(${subjectTeachers.length})</span></h2>
      ${subjectTeachers.length ? `<div class="teacher-grid">${subjectTeachers.map(stCard).join("")}</div>` : `<p class="muted">No subject teachers yet. A grade teacher can add them from their class page.</p>`}
    </div>`);
  mountShell();
}

async function viewAttendance() {
  if (!canManageClass()) { location.hash = "#/dashboard"; return; }
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  { const d = gtDefault(params); if (d) { params.set("grade", d.grade); params.set("section", d.section); } }
  const grade = params.get("grade") || "";
  const section = params.get("section") || "";
  const today = localDay();
  const date = params.get("date") || today;
  const secKey = section ? encodeURIComponent(section) : "-";

  let register = "";
  if (grade) {
    let data;
    try { data = await api(`/attendance/${grade}/${secKey}/${date}`); }
    catch (err) {
      $("#app").innerHTML = shell("attendance", `<div class="page-head"><h1>Attendance</h1></div><div class="card"><div class="msg err">${esc(err.message)}</div></div>`);
      mountShell(); return;
    }
    const rows = data.students.map(s => `
      <tr data-id="${s.id}">
        <td>${s.roll ?? ""}</td>
        <td>${esc(s.name)}</td>
        <td class="att-cell">
          <div class="att-toggle" data-status="${s.status || ""}">
            <button type="button" class="att-btn present ${s.status === "present" ? "on" : ""}" data-set="present">Present</button>
            <button type="button" class="att-btn absent ${s.status === "absent" ? "on" : ""}" data-set="absent">Absent</button>
            <button type="button" class="att-btn late ${s.status === "late" ? "on" : ""}" data-set="late">Late</button>
            <button type="button" class="att-btn leave ${s.status === "leave" ? "on" : ""}" data-set="leave" title="On approved leave">Leave</button>
          </div>
        </td>
      </tr>`).join("");
    register = data.students.length ? `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <h2 style="margin:0">Register — ${esc(date)}</h2>
          <div class="quickfill"><span>Mark all:</span>
            <button type="button" class="chip" id="all-present">Present</button>
            <button type="button" class="chip" id="all-absent">Absent</button>
            <button type="button" class="chip" id="all-clear">Clear</button>
          </div>
        </div>
        <table class="list att-table att-register"><thead><tr><th style="width:60px">Roll</th><th>Name</th><th style="width:300px">Status</th></tr></thead><tbody>${rows}</tbody></table>
        ${data.students.some(s => s.status === "leave") ? `<p class="muted" style="font-size:13px;margin:8px 0 0">Students on approved leave stay on <b>Leave</b> when you use "Mark all".</p>` : ""}
        <div class="actions" style="margin-top:14px">
          <button class="btn gold" id="save-att">Save attendance</button>
          <span id="att-msg"></span>
        </div>
      </div>
      <div class="card">
        <h2>Send totals to report cards</h2>
        <p style="color:var(--muted);font-size:13px">Adds up each student's present days over a date range and fills the "days present / total school days" on their report for a term.</p>
        <div class="row">
          <label class="field shrink" style="width:170px"><span>From date</span><input type="date" id="sum-from"></label>
          <label class="field shrink" style="width:170px"><span>To date</span><input type="date" id="sum-to" value="${date}"></label>
          <label class="field shrink" style="width:180px"><span>Term</span><select id="sum-term">${TERMS.map(t => `<option>${t}</option>`).join("")}</select></label>
          <div class="shrink"><button class="btn" id="sum-go" style="margin-bottom:13px">Fill report attendance</button></div>
        </div>
        <div id="sum-msg"></div>
      </div>` : `<div class="card"><p>No current students in this class.</p></div>`;
  }

  $("#app").innerHTML = shell("attendance", `
    <div class="page-head"><h1>Attendance register</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card"><div class="row">
      ${gtClasses() ? gtClassField("at-class", grade, section) : `<label class="field"><span>Grade</span>
        <select id="at-grade"><option value="">Choose grade</option>${gradeChoices().map(g => `<option value="${g}" ${String(g) === grade ? "selected" : ""}>Grade ${g}</option>`).join("")}</select></label>
      <label class="field"><span>Section</span><input type="text" id="at-section" value="${esc(section)}" placeholder="A"></label>`}
      <label class="field shrink" style="width:180px"><span>Date</span><input type="date" id="at-date" value="${esc(date)}"></label>
      <div class="shrink"><button class="btn" id="at-go" style="margin-bottom:13px">Open register</button></div>
    </div></div>
    ${register}`);
  mountShell();

  $("#at-go").onclick = () => {
    const gv = gtClassValue("at-class");
    const g = gv ? gv.grade : $("#at-grade").value;
    const sec = gv ? gv.section : $("#at-section").value.trim();
    if (!g) return;
    location.hash = `#/attendance?grade=${g}&section=${encodeURIComponent(sec)}&date=${$("#at-date").value}`;
  };
  $("#at-date").onchange = () => { if (grade) location.hash = `#/attendance?grade=${grade}&section=${encodeURIComponent(section)}&date=${$("#at-date").value}`; };

  if (grade && $("#save-att")) {
    $$(".att-toggle").forEach(tog => {
      $$(".att-btn", tog).forEach(btn => btn.onclick = () => {
        const set = btn.dataset.set;
        const cur = tog.dataset.status;
        const next = cur === set ? "" : set;
        tog.dataset.status = next;
        $$(".att-btn", tog).forEach(b => b.classList.toggle("on", b.dataset.set === next));
      });
    });
    const setAll = st => $$(".att-toggle").forEach(tog => {
      if (tog.dataset.status === "leave") return;
      tog.dataset.status = st;
      $$(".att-btn", tog).forEach(b => b.classList.toggle("on", b.dataset.set === st));
    });
    $("#all-present").onclick = () => setAll("present");
    $("#all-absent").onclick = () => setAll("absent");
    $("#all-clear").onclick = () => setAll("");
    $("#save-att").onclick = async () => {
      const marks = {};
      $$("tr[data-id]").forEach(tr => { marks[tr.dataset.id] = $(".att-toggle", tr).dataset.status; });
      try {
        const r = await api(`/attendance/${grade}/${secKey}/${date}`, { method: "PUT", body: { marks } });
        $("#att-msg").innerHTML = `<span class="msg ok" style="display:inline-block">Saved ${r.saved} student(s).</span>`;
      } catch (err) { $("#att-msg").innerHTML = `<span class="msg err" style="display:inline-block">${esc(err.message)}</span>`; }
    };
    $("#sum-go").onclick = async () => {
      try {
        const r = await api(`/attendance-to-report/${grade}/${secKey}`, { method: "POST", body: { term: $("#sum-term").value, from: $("#sum-from").value, to: $("#sum-to").value } });
        $("#sum-msg").innerHTML = `<div class="msg ok">Filled attendance for ${r.updated} student(s) over ${r.totalDays} school day(s).</div>`;
      } catch (err) { $("#sum-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    };
  }
}

async function viewEca() {
  const canManage = isAdmin() || isEcaIncharge();
  let activities = [];
  try { activities = await api("/eca/activities"); } catch (err) {
    $("#app").innerHTML = shell("eca", `<div class="page-head"><h1>ECA</h1></div><div class="card"><div class="msg err">${esc(err.message)}</div></div>`);
    mountShell(); return;
  }
  const cards = activities.map(a => `
    <div class="report-card">
      <div class="rc-head"><span>${esc(a.name)}</span><span class="rc-count">${a.students} student${a.students === 1 ? "" : "s"}</span></div>
      ${a.description ? `<p style="color:var(--muted);font-size:13px;margin:0 0 10px">${esc(a.description)}</p>` : ""}
      <div style="margin-bottom:10px">${(a.instructors || []).length ? a.instructors.map(i => `<span class="pill">${esc(i.name)}</span>`).join(" ") : `<span class="muted" style="font-size:12px">No instructor yet</span>`}</div>
      <div class="rc-actions">
        <a class="btn gold sm" href="#/activity?id=${a.id}">Open</a>
        ${canManage ? `<button class="btn danger sm del-act" data-id="${a.id}">Remove</button>` : ""}
      </div>
    </div>`).join("");

  $("#app").innerHTML = shell("eca", `
    <div class="page-head"><h1>ECA Activities</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    ${canManage ? `<div class="card">
      <h2>Create an activity</h2>
      <div id="eca-msg"></div>
      <form id="add-act"><div class="row">
        <label class="field"><span>Activity name</span><input type="text" name="name" placeholder="Football, Dance, Art…" required></label>
        <label class="field"><span>Description (optional)</span><input type="text" name="description"></label>
        <div class="shrink"><button class="btn" type="submit" style="margin-bottom:13px">Create</button></div>
      </div></form>
    </div>` : ""}
    <div class="card">
      <h2>All activities <span class="count">(${activities.length})</span></h2>
      ${activities.length ? `<div class="report-grid">${cards}</div>` : `<p class="muted">No activities yet.${canManage ? " Create one above." : ""}</p>`}
    </div>`);
  mountShell();

  if (canManage) {
    $("#add-act").onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        await api("/eca/activities", { method: "POST", body: { name: f.get("name"), description: f.get("description") } });
        render();
      } catch (err) { $("#eca-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    };
    $$(".del-act").forEach(b => b.onclick = async () => {
      if (!confirm("Remove this activity and all its enrollments?")) return;
      try { await api("/eca/activities/" + b.dataset.id, { method: "DELETE" }); render(); }
      catch (err) { $("#eca-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    });
  }
}

async function viewEcaActivity() {
  const gtNote = isGradeTeacher() ? `<p class="muted" style="font-size:13px;margin:0 0 8px">Showing only students from your class.</p>` : "";
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const id = params.get("id");
  if (!id) { location.hash = "#/eca"; return; }
  const canManage = isAdmin() || isEcaIncharge();
  let act;
  try { act = await api("/eca/activities/" + id); } catch (err) {
    $("#app").innerHTML = shell("eca", `<div class="page-head"><h1>Activity</h1></div><div class="card"><div class="msg err">${esc(err.message)}</div></div>`);
    mountShell(); return;
  }
  const canEdit = act.canManage || isEcaInstructor();
  const tab = canEdit ? (params.get("tab") || "students") : "students";

  const enrolledRows = act.students.map(s => canEdit ? `
    <tr data-id="${s.id}">
      <td>${esc(s.name)}</td><td>Grade ${s.grade}${s.section ? " – " + esc(s.section) : ""}</td>
      <td><input class="eca-grade" data-id="${s.id}" value="${esc(s.grade_val || "")}" placeholder="Grade" style="width:80px"></td>
      <td><input class="eca-remark" data-id="${s.id}" value="${esc(s.remarks || "")}" placeholder="Remark"></td>
      <td class="r"><button class="btn ghost sm save-grade" data-id="${s.id}">Save</button>
        <button class="btn danger sm unenroll" data-id="${s.id}">Remove</button></td>
    </tr>` : `
    <tr data-id="${s.id}">
      <td>${esc(s.name)}</td><td>Grade ${s.grade}${s.section ? " – " + esc(s.section) : ""}</td>
      <td>${s.grade_val ? `<b>${esc(s.grade_val)}</b>` : `<span class="muted">—</span>`}</td>
      <td>${esc(s.remarks || "")}</td><td></td>
    </tr>`).join("");

  const instrRows = (act.instructors || []).map(i => `
    <tr data-id="${i.id}"><td><b>${esc(i.name)}</b></td><td>${esc(i.email)}</td>
      ${canManage ? `<td class="r"><button class="btn danger sm del-instr" data-id="${i.id}">Remove</button></td>` : "<td></td>"}
    </tr>`).join("");

  const tabContent = tab === "attendance" ? `
    <div class="card">
      <div class="row">
        <label class="field shrink" style="width:200px"><span>Date</span><input type="date" id="eca-att-date" value="${localDay()}"></label>
        <div class="shrink"><button class="btn" id="load-att" style="margin-bottom:13px">Load</button></div>
      </div>
      <div id="eca-att-body"></div>
    </div>`
    : `
    <div class="card">
      <h2>Enrolled students <span class="count">(${act.students.length})</span></h2>
      ${act.students.length ? `<table class="list"><thead><tr><th>Name</th><th>Class</th><th>ECA Grade</th><th>Remark</th><th></th></tr></thead><tbody>${enrolledRows}</tbody></table>` : `<p class="muted">No students enrolled yet. Use "Add students" below.</p>`}
    </div>
    ${act.canManage ? `<div class="card">
      <h2>Add students to this activity</h2>
      <div class="row">
        <label class="field shrink" style="width:150px"><span>Filter grade</span>
          <select id="enroll-grade"><option value="">All grades</option>${gradeChoices().map(g => `<option value="${g}">Grade ${g}</option>`).join("")}</select></label>
        <label class="field"><span>Search name</span><input type="text" id="enroll-q" placeholder="Type a name…"></label>
      </div>
      <div id="enroll-list" class="enroll-list"></div>
      <div class="actions" style="margin-top:12px"><button class="btn gold" id="enroll-go">Add selected</button><span id="enroll-msg"></span></div>
    </div>` : ""}`;

  $("#app").innerHTML = shell("eca", `
    <div class="page-head">
      <h1>${esc(act.name)}</h1>
      <div class="actions"><a class="btn ghost" href="#/eca">Back</a></div>
    </div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    ${gtNote}
    ${act.description ? `<p style="color:var(--muted);margin-top:-6px">${esc(act.description)}</p>` : ""}
    <div class="card">
      <h2>Instructors</h2>
      ${(act.instructors || []).length ? `<table class="list"><thead><tr><th>Name</th><th>Email</th><th></th></tr></thead><tbody>${instrRows}</tbody></table>` : `<p class="muted">No instructors assigned.</p>`}
      ${canManage ? `<details style="margin-top:12px"><summary style="cursor:pointer;color:var(--brown);font-weight:600">Add an instructor</summary>
        <form id="add-instr" style="margin-top:12px"><div class="row">
          <label class="field"><span>Name</span><input name="name" required></label>
          <label class="field"><span>Login email</span><input name="email" type="email" required></label>
          <label class="field shrink" style="width:160px"><span>Password</span><input name="password" required></label>
          <div class="shrink"><button class="btn" type="submit" style="margin-bottom:13px">Add</button></div>
        </div></form></details>` : ""}
    </div>
    ${canEdit ? `<div class="seg-tabs">
      <a class="${tab === "students" ? "active" : ""}" href="#/activity?id=${id}">Students & grades</a>
      <a class="${tab === "attendance" ? "active" : ""}" href="#/activity?id=${id}&tab=attendance">Attendance</a>
    </div>` : ""}
    <div id="td-msg"></div>
    ${tabContent}`);
  mountShell();

  if (canManage && $("#add-instr")) {
    $("#add-instr").onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        await api(`/eca/activities/${id}/instructors`, { method: "POST", body: { name: f.get("name"), email: f.get("email"), password: f.get("password") } });
        render();
      } catch (err) { $("#td-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    };
    $$(".del-instr").forEach(b => b.onclick = async () => {
      if (!confirm("Remove this instructor from the activity? If they have no other activity, their login is deleted too.")) return;
      try { await api(`/eca/activities/${id}/instructors/${b.dataset.id}`, { method: "DELETE" }); render(); }
      catch (err) { $("#td-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    });
  }

  if (tab === "attendance") {
    const loadAtt = async () => {
      const date = $("#eca-att-date").value;
      if (!date) return;
      let data;
      try { data = await api(`/eca/activities/${id}/attendance/${date}`); }
      catch (err) { $("#eca-att-body").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; return; }
      if (!data.students.length) { $("#eca-att-body").innerHTML = `<p class="muted">No students enrolled.</p>`; return; }
      $("#eca-att-body").innerHTML = `
        <table class="list att-table"><thead><tr><th>Name</th><th>Class</th><th style="width:240px">Status</th></tr></thead><tbody>
        ${data.students.map(s => `<tr data-id="${s.id}">
          <td>${esc(s.name)}</td><td>Grade ${s.grade}${s.section ? " – " + esc(s.section) : ""}</td>
          <td><div class="att-toggle" data-status="${s.status || ""}">
            <button type="button" class="att-btn present ${s.status === "present" ? "on" : ""}" data-set="present">Present</button>
            <button type="button" class="att-btn absent ${s.status === "absent" ? "on" : ""}" data-set="absent">Absent</button>
          </div></td></tr>`).join("")}
        </tbody></table>
        <div class="actions" style="margin-top:12px"><button class="btn gold" id="save-eca-att">Save</button><span id="eca-att-msg"></span></div>`;
      $$(".att-toggle").forEach(tog => $$(".att-btn", tog).forEach(btn => btn.onclick = () => {
        const next = tog.dataset.status === btn.dataset.set ? "" : btn.dataset.set;
        tog.dataset.status = next;
        $$(".att-btn", tog).forEach(b => b.classList.toggle("on", b.dataset.set === next));
      }));
      $("#save-eca-att").onclick = async () => {
        const marks = {};
        $$("#eca-att-body tr[data-id]").forEach(tr => { marks[tr.dataset.id] = $(".att-toggle", tr).dataset.status; });
        try {
          await api(`/eca/activities/${id}/attendance/${date}`, { method: "PUT", body: { marks } });
          $("#eca-att-msg").innerHTML = `<span class="msg ok" style="display:inline-block">Saved for ${esc(date)}.</span>`;
        } catch (err) { $("#eca-att-msg").innerHTML = `<span class="msg err" style="display:inline-block">${esc(err.message)}</span>`; }
      };
    };
    $("#load-att").onclick = loadAtt;
    $("#eca-att-date").onchange = loadAtt;
    loadAtt();
    return;
  }

  // students tab handlers
  $$(".save-grade").forEach(b => b.onclick = async () => {
    const sid = b.dataset.id;
    const grade_val = $(`.eca-grade[data-id="${sid}"]`).value;
    const remarks = $(`.eca-remark[data-id="${sid}"]`).value;
    try {
      await api(`/eca/activities/${id}/grade/${sid}`, { method: "PUT", body: { grade_val, remarks } });
      b.textContent = "Saved";
      setTimeout(() => { b.textContent = "Save"; }, 1200);
    } catch (err) { $("#td-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
  });
  $$(".unenroll").forEach(b => b.onclick = async () => {
    if (!confirm("Remove this student from the activity?")) return;
    try { await api(`/eca/activities/${id}/enroll/${b.dataset.id}`, { method: "DELETE" }); render(); }
    catch (err) { $("#td-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
  });

  if (!act.canManage || !$("#enroll-grade")) return;
  const enrolledIds = new Set(act.students.map(s => s.id));
  const loadEnroll = async () => {
    const g = $("#enroll-grade").value;
    const q = $("#enroll-q").value.toLowerCase();
    let list = await api("/eca/students?activity=" + id + (g ? "&grade=" + g : ""));
    list = list.filter(s => !enrolledIds.has(s.id) && (!q || s.name.toLowerCase().includes(q)));
    $("#enroll-list").innerHTML = list.length ? list.map(s => `
      <label class="pick-sub"><input type="checkbox" class="enroll-pick" value="${s.id}"> ${esc(s.name)} — Grade ${s.grade}${s.section ? " " + esc(s.section) : ""}</label>`).join("")
      : `<p class="muted">No more students to add.</p>`;
  };
  $("#enroll-grade").onchange = loadEnroll;
  let et; $("#enroll-q").oninput = () => { clearTimeout(et); et = setTimeout(loadEnroll, 300); };
  loadEnroll();
  $("#enroll-go").onclick = async () => {
    const ids = $$(".enroll-pick").filter(c => c.checked).map(c => Number(c.value));
    if (!ids.length) return;
    try {
      const r = await api(`/eca/activities/${id}/enroll`, { method: "POST", body: { studentIds: ids } });
      $("#enroll-msg").innerHTML = `<span class="msg ok" style="display:inline-block">Added ${r.enrolled}.</span>`;
      render();
    } catch (err) { $("#enroll-msg").innerHTML = `<span class="msg err" style="display:inline-block">${esc(err.message)}</span>`; }
  };
}

async function viewHomework() {
  if (isStudent()) {
    const list = await api("/my/homework");
    const cards = list.map(h => {
      const overdue = h.due_date && h.due_date < localDay();
      return `<div class="hw-card ${overdue ? "overdue" : ""}">
        <div class="hw-top"><div>${h.subject ? esc(h.subject) : "General"}</div>${h.due_date ? `<span class="hw-due ${overdue ? "over" : ""}">Due ${esc(h.due_date)}</span>` : ""}</div>
        <div class="hw-title">${esc(h.title)}</div>
        ${h.details ? `<div class="hw-details">${esc(h.details)}</div>` : ""}
        <div class="hw-foot"><span>${h.author ? "by " + esc(h.author) : ""}</span></div>
      </div>`;
    }).join("");
    $("#app").innerHTML = shell("homework", `
      <div class="page-head"><h1>Homework</h1></div>
      <div class="stars">★ ★ ★ ★ ★ ★</div>
      <div class="card">
        <h2>Your assignments <span class="count">(${list.length})</span></h2>
        ${list.length ? `<div class="hw-grid">${cards}</div>` : `<p class="muted">No homework right now. </p>`}
      </div>`);
    mountShell();
    return;
  }
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const showAll = params.get("all") === "1";
  if (!showAll) { const d = gtDefault(params); if (d) { params.set("grade", d.grade); params.set("section", d.section); } }
  const grade = params.get("grade") || "";
  const section = params.get("section") || "";
  const canPost = isAdmin() || isGradeTeacher() || isSubjectTeacher();

  const formGrade = grade || "1";
  const qs = [];
  if (grade) qs.push("grade=" + grade);
  if (section) qs.push("section=" + encodeURIComponent(section));
  const [hwCur, list] = await Promise.all([api("/curriculum/" + formGrade).catch(() => null), api("/homework" + (qs.length ? "?" + qs.join("&") : ""))]);
  let subjectOptions = "";
  try { subjectOptions = hwCur.subjects.map(s => `<option>${esc(s.name)}</option>`).join(""); } catch {}

  const cards = list.map(h => {
    const overdue = h.due_date && h.due_date < localDay();
    const mineClass = isGradeTeacher() && (gtClasses() || []).some(c => Number(c.grade) === Number(h.grade) && (c.section || "") === (h.section || ""));
    const canDelete = isAdmin() || h.created_by === USER.id || mineClass;
    return `<div class="hw-card ${overdue ? "overdue" : ""}" data-id="${h.id}">
      <div class="hw-top">
        <div><span class="hw-class">Grade ${h.grade}${h.section ? " – " + esc(h.section) : ""}</span>${h.subject ? ` · <span class="hw-subj">${esc(h.subject)}</span>` : ""}</div>
        ${h.due_date ? `<span class="hw-due ${overdue ? "over" : ""}">Due ${esc(h.due_date)}</span>` : ""}
      </div>
      <div class="hw-title">${esc(h.title)}</div>
      ${h.details ? `<div class="hw-details">${esc(h.details)}</div>` : ""}
      <div class="hw-foot"><span>${h.author ? "by " + esc(h.author) : ""}</span>${canDelete ? `<button class="btn danger sm del-hw">Delete</button>` : ""}</div>
    </div>`;
  }).join("");

  $("#app").innerHTML = shell("homework", `
    <div class="page-head"><h1>Homework</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    ${canPost ? `<div class="card">
      <h2>Assign homework</h2>
      <div id="hw-msg"></div>
      <form id="add-hw">
        <div class="row">
          ${isSubjectTeacher() ? `<label class="field" style="min-width:240px"><span>Class &amp; subject</span>
            <select id="hw-st">${((CONTEXT && CONTEXT.subjects) || []).map(x => `<option value="${x.grade}|${esc(x.section || "")}|${esc(x.subject)}">Grade ${x.grade}${x.section ? " – " + esc(x.section) : ""} · ${esc(x.subject)}</option>`).join("")}</select></label>`
          : `${gtClasses() ? gtClassField("hw-class", grade, section) : `<label class="field shrink" style="width:120px"><span>Grade</span>
            <select name="grade" id="hw-grade" required>${gradeChoices().map(g => `<option value="${g}" ${String(g) === grade ? "selected" : ""}>Grade ${g}</option>`).join("")}</select></label>
          <label class="field shrink" style="width:110px"><span>Section</span><input name="section" value="${esc(section)}" placeholder="A"></label>`}
          <label class="field shrink" style="width:200px"><span>Subject</span><select name="subject" id="hw-subject"><option value="">— none —</option>${subjectOptions}</select></label>`}
          <label class="field shrink" style="width:160px"><span>Due date</span><input type="date" name="due_date"></label>
        </div>
        <div class="row">
          <label class="field"><span>Title</span><input name="title" placeholder="e.g. Chapter 5 exercises" required></label>
        </div>
        <label class="field"><span>Details (optional)</span><textarea name="details" placeholder="Questions, page numbers, instructions…"></textarea></label>
        <button class="btn gold" type="submit" style="margin-top:10px">Post homework</button>
      </form>
    </div>` : ""}
    <div class="card">
      ${gtClasses() && gtClasses().length === 1 ? "" : `<div class="row" style="margin-bottom:12px">
        ${gtClasses() ? `<label class="field shrink" style="width:200px"><span>Class</span>
          <select id="f-class"><option value="">All my classes</option>${gtClasses().map(c => `<option value="${c.grade}|${c.section || ""}" ${String(c.grade) === grade && (c.section || "") === section ? "selected" : ""}>Grade ${c.grade}${c.section ? " – " + esc(c.section) : ""}</option>`).join("")}</select></label>`
        : `<label class="field shrink" style="width:150px"><span>Filter grade</span>
          <select id="f-grade"><option value="">All grades</option>${gradeChoices().map(g => `<option value="${g}" ${String(g) === grade ? "selected" : ""}>Grade ${g}</option>`).join("")}</select></label>
        <label class="field shrink" style="width:120px"><span>Section</span><input id="f-section" value="${esc(section)}" placeholder="All"></label>`}
      </div>`}
      <h2>Assignments <span class="count">(${list.length})</span></h2>
      ${list.length ? `<div class="hw-grid">${cards}</div>` : `<p class="muted">No homework posted${grade ? " for this class" : ""} yet.</p>`}
    </div>`);
  mountShell();

  const applyF = () => {
    let g = "", sec = "";
    if ($("#f-class")) { const v = $("#f-class").value; if (v) { const parts = v.split("|"); g = parts[0]; sec = parts[1]; } }
    else if ($("#f-grade")) { g = $("#f-grade").value; sec = $("#f-section").value.trim(); }
    const p = [g && "grade=" + g, sec && "section=" + encodeURIComponent(sec)].filter(Boolean).join("&");
    location.hash = "#/homework" + (p ? "?" + p : ($("#f-class") ? "?all=1" : ""));
  };
  if ($("#f-grade")) $("#f-grade").onchange = applyF;
  if ($("#f-section")) $("#f-section").onchange = applyF;
  if ($("#f-class")) $("#f-class").onchange = applyF;

  if (canPost) {
    if ($("#hw-grade")) $("#hw-grade").onchange = async () => {
      const g = $("#hw-grade").value;
      try {
        const cur = await api("/curriculum/" + g);
        $("#hw-subject").innerHTML = `<option value="">— none —</option>` + cur.subjects.map(s => `<option>${esc(s.name)}</option>`).join("");
      } catch {}
    };
    $("#add-hw").onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      const body = Object.fromEntries(f);
      const gv = gtClassValue("hw-class");
      if (gv) { body.grade = gv.grade; body.section = gv.section; }
      if ($("#hw-st")) { const [g, sec, sub] = $("#hw-st").value.split("|"); body.grade = g; body.section = sec; body.subject = sub; }
      if (body.due_date && body.due_date < localDay() && !confirm("The due date is in the past. Post anyway?")) return;
      try {
        await api("/homework", { method: "POST", body });
        render();
      } catch (err) { $("#hw-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    };
  }
  $$(".del-hw").forEach(b => b.onclick = async () => {
    if (!confirm("Delete this homework?")) return;
    try { await api("/homework/" + b.closest(".hw-card").dataset.id, { method: "DELETE" }); render(); }
    catch (err) { if ($("#hw-msg")) $("#hw-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
  });
}

async function viewExams() {
  const exams = await api("/exams");
  const cards = exams.map(e => `
    <div class="report-card">
      <div class="rc-head"><span>${esc(e.name)}</span><span class="rc-count">${e.papers} paper${e.papers === 1 ? "" : "s"}</span></div>
      ${e.term ? `<p style="color:var(--muted);font-size:13px;margin:0 0 10px">${esc(e.term)}</p>` : ""}
      <div class="rc-actions">
        <a class="btn gold sm" href="#/exam?id=${e.id}">Open</a>
        <a class="btn ghost sm" href="#/exam?id=${e.id}&print=1">Print</a>
        ${isAdmin() ? `<button class="btn danger sm del-exam" data-id="${e.id}">Remove</button>` : ""}
      </div>
    </div>`).join("");
  $("#app").innerHTML = shell("exams", `
    <div class="page-head"><h1>Exam Routine</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    ${isAdmin() ? `<div class="card">
      <h2>Create an exam</h2>
      <div id="ex-msg"></div>
      <form id="add-exam"><div class="row">
        <label class="field"><span>Exam name</span><input name="name" placeholder="First Term Examination" required></label>
        <label class="field shrink" style="width:200px"><span>Term (optional)</span><select name="term"><option value="">—</option>${TERMS.map(t => `<option>${t}</option>`).join("")}</select></label>
        <div class="shrink"><button class="btn" type="submit" style="margin-bottom:13px">Create</button></div>
      </div></form>
    </div>` : ""}
    <div class="card">
      <h2>All exams <span class="count">(${exams.length})</span></h2>
      ${exams.length ? `<div class="report-grid">${cards}</div>` : `<p class="muted">No exams yet.${isAdmin() ? " Create one above." : ""}</p>`}
    </div>`);
  mountShell();
  if (isAdmin()) {
    $("#add-exam").onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      try { await api("/exams", { method: "POST", body: Object.fromEntries(f) }); render(); }
      catch (err) { $("#ex-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    };
    $$(".del-exam").forEach(b => b.onclick = async () => {
      if (!confirm("Remove this exam and its schedule?")) return;
      try { await api("/exams/" + b.dataset.id, { method: "DELETE" }); render(); }
      catch (err) { $("#ex-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    });
  }
}

async function viewExam() {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const id = params.get("id");
  if (!id) { location.hash = "#/exams"; return; }
  const printMode = params.get("print") === "1";
  const { exam, rows } = await api("/exams/" + id);

  if (printMode) {
    const byGrade = {};
    for (const r of rows) { (byGrade[r.grade || "—"] = byGrade[r.grade || "—"] || []).push(r); }
    const sections = Object.keys(byGrade).sort((a, b) => Number(a) - Number(b)).map(g => `
      <h3 class="ex-grade">Grade ${g}</h3>
      <table class="ex-print"><thead><tr><th>Date</th><th>Time</th><th>Subject</th></tr></thead><tbody>
      ${byGrade[g].map(r => `<tr><td>${esc(r.date || "")}</td><td>${esc(r.start_time || "")}${r.end_time ? " – " + esc(r.end_time) : ""}</td><td>${esc(r.subject || "")}</td></tr>`).join("")}
      </tbody></table>`).join("");
    setPrintMode(true);
    $("#app").innerHTML = `
      <div id="print-scale"><div class="sheet exam-sheet">
        <div class="dochead" style="text-align:center;margin-bottom:8px">
          <div class="schoolname" style="font-size:17pt;font-weight:700">${esc(SETTINGS.school_name || "John Dewey H.S. School")}</div>
          <div style="font-size:11pt">${esc(SETTINGS.address || "")}</div>
        </div>
        <div class="rptband" style="background:#570000;color:#fff;text-align:center;font-weight:700;padding:4px;margin:6px 0">${esc(exam.name)}${exam.term ? " — " + esc(exam.term) : ""}</div>
        ${sections || "<p>No papers scheduled.</p>"}
      </div></div>
      ${printBar("location.hash='#/exam?id=" + id + "'")}`;
    fitPrintScale();
    return;
  }

  const editable = isAdmin();
  const rowHtml = r => `<tr class="ex-row">
    <td><select class="ex-grade" ${editable ? "" : "disabled"}><option value="">Grade</option>${gradeChoices().map(g => `<option value="${g}" ${g === r.grade ? "selected" : ""}>Grade ${g}</option>`).join("")}</select></td>
    <td><input class="ex-subject" value="${esc(r.subject || "")}" placeholder="Subject" ${editable ? "" : "disabled"}></td>
    <td><input type="date" class="ex-date" value="${esc(r.date || "")}" ${editable ? "" : "disabled"}></td>
    <td><input type="time" class="ex-start" value="${esc(r.start_time || "")}" ${editable ? "" : "disabled"}></td>
    <td><input type="time" class="ex-end" value="${esc(r.end_time || "")}" ${editable ? "" : "disabled"}></td>
    ${editable ? `<td class="r"><button class="btn danger sm del-row">✕</button></td>` : "<td></td>"}
  </tr>`;

  $("#app").innerHTML = shell("exams", `
    <div class="page-head"><h1>${esc(exam.name)}</h1>
      <div class="actions"><a class="btn ghost" href="#/exams">Back</a>
        <a class="btn ghost" href="#/exam?id=${id}&print=1">Print</a>
        ${editable ? `<button class="btn gold" id="save-exam">Save routine</button>` : ""}</div>
    </div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div id="ex-msg2"></div>
    <div class="card">
      <table class="list ex-table"><thead><tr><th style="width:120px">Grade</th><th>Subject</th><th style="width:150px">Date</th><th style="width:110px">Start</th><th style="width:110px">End</th>${editable ? "<th></th>" : "<th></th>"}</tr></thead>
      <tbody id="ex-rows">${rows.map(rowHtml).join("") || (editable ? "" : `<tr><td colspan="6" class="muted">No papers scheduled.</td></tr>`)}</tbody></table>
      ${editable ? `<button class="btn ghost" id="add-row" style="margin-top:12px">+ Add paper</button>` : ""}
    </div>`);
  mountShell();

  if (editable) {
    const bind = () => $$(".del-row").forEach(b => b.onclick = () => { b.closest("tr").remove(); });
    bind();
    $("#add-row").onclick = () => {
      const tr = document.createElement("tbody");
      tr.innerHTML = rowHtml({});
      $("#ex-rows").appendChild(tr.firstElementChild);
      bind();
    };
    $("#save-exam").onclick = async () => {
      const rowsOut = $$("#ex-rows .ex-row").map(tr => ({
        grade: $(".ex-grade", tr).value,
        subject: $(".ex-subject", tr).value,
        date: $(".ex-date", tr).value,
        start_time: $(".ex-start", tr).value,
        end_time: $(".ex-end", tr).value
      })).filter(r => r.grade || r.subject || r.date);
      try {
        await api(`/exams/${id}/rows`, { method: "PUT", body: { rows: rowsOut } });
        $("#ex-msg2").innerHTML = `<div class="msg ok">Saved ${rowsOut.length} paper(s).</div>`;
      } catch (err) { $("#ex-msg2").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    };
  }
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

async function viewNotices() {
  const canPost = isAdmin() || isGradeTeacher();
  const list = await api("/notices");
  const cards = list.map(n => {
    const canDelete = isAdmin() || n.created_by === USER.id;
    const when = n.created_at ? new Date(n.created_at).toLocaleDateString() : "";
    return `<div class="notice-card ${n.pinned ? "pinned" : ""}" data-id="${n.id}">
      <div class="notice-top">
        <span class="notice-title">${n.pinned ? "📌 " : ""}${esc(n.title)}</span>
        <span class="notice-scope">${n.grade ? "Grade " + n.grade + (n.section ? " – " + esc(n.section) : "") : "Whole school"}</span>
      </div>
      ${n.body ? `<div class="notice-body">${esc(n.body)}</div>` : ""}
      <div class="notice-foot"><span>${esc(n.author || "")}${when ? " · " + when : ""}</span>${canDelete ? `<button class="btn danger sm del-notice">Delete</button>` : ""}</div>
    </div>`;
  }).join("");

  $("#app").innerHTML = shell("notices", `
    <div class="page-head"><h1>Notices</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    ${canPost ? `<div class="card">
      <h2>Post a notice</h2>
      <div id="notice-msg"></div>
      <form id="add-notice">
        <div class="row">
          <label class="field"><span>Title</span><input name="title" placeholder="e.g. Parents' Day on Friday" required></label>
          ${isGradeTeacher() ? `<label class="field shrink" style="width:200px"><span>For</span>
            <select name="cls">${((CONTEXT && CONTEXT.classes) || []).map(c => `<option value="${c.grade}|${esc(c.section || "")}">Grade ${c.grade}${c.section ? " – " + esc(c.section) : ""} (your class)</option>`).join("")}</select></label>`
          : `<label class="field shrink" style="width:180px"><span>For</span>
            <select name="grade"><option value="">Whole school</option>${gradeChoices().map(g => `<option value="${g}">Grade ${g}</option>`).join("")}</select></label>`}
        </div>
        <label class="field"><span>Details (optional)</span><textarea name="body" placeholder="Write the announcement…"></textarea></label>
        <label class="check" style="margin:8px 0"><input type="checkbox" name="pinned"> Pin to top</label>
        <div><button class="btn gold" type="submit">Post notice</button></div>
      </form>
    </div>` : ""}
    <div class="card">
      <h2>All notices <span class="count">(${list.length})</span></h2>
      ${list.length ? `<div class="notice-grid">${cards}</div>` : `<p class="muted">No notices yet.</p>`}
    </div>`);
  mountShell();

  if (canPost) {
    $("#add-notice").onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        const body = { title: f.get("title"), body: f.get("body"), pinned: f.get("pinned") ? 1 : 0 };
        if (isGradeTeacher()) { const [g, sec] = String(f.get("cls") || "|").split("|"); body.grade = g; body.section = sec; }
        else body.grade = f.get("grade");
        await api("/notices", { method: "POST", body });
        render();
      } catch (err) { $("#notice-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    };
  }
  $$(".del-notice").forEach(b => b.onclick = async () => {
    if (!confirm("Delete this notice?")) return;
    try { await api("/notices/" + b.closest(".notice-card").dataset.id, { method: "DELETE" }); render(); }
    catch (err) { $("#notice-msg") ? $("#notice-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>` : alert(err.message); }
  });
}

async function viewTimetable() {
  const periods = [1, 2, 3, 4, 5, 6, 7];
  if (isStudent()) {
    const tt = await api("/my/timetable");
    renderTimetableGrid(tt.rows, tt.grade, tt.section, false, periods);
    return;
  }

  if (isSubjectTeacher()) {
    return viewTimetableSubjectTeacher(periods);
  }

  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  { const d = gtDefault(params); if (d) { params.set("grade", d.grade); params.set("section", d.section); } }
  const grade = params.get("grade") || "";
  const section = params.get("section") || "";
  const canEdit = isAdmin() || isGradeTeacher();
  const secKey = section ? encodeURIComponent(section) : "-";

  let gridCard = "";
  if (grade) {
    const rows = await api(`/timetable/${grade}/${secKey}`);
    const cellMap = {};
    for (const r of rows) cellMap[r.day + "-" + r.period] = r;
    const sepRow = label => `<tr class="tt-seprow"><td colspan="${WEEKDAYS.length + 1}">${label}</td></tr>`;
    const bodyRows = periods.map(p => `
      <tr><td class="tt-period">Period ${p}</td>
      ${WEEKDAYS.map((d, di) => {
        const c = cellMap[di + "-" + p] || {};
        return canEdit
          ? `<td class="tt-cell" data-day="${di}" data-period="${p}">
              <input class="tt-subject" value="${esc(c.subject || "")}" placeholder="Subject">
              <input class="tt-teacher" value="${esc(c.teacher || "")}" placeholder="Teacher">
            </td>`
          : `<td class="tt-cell">${c.subject ? `<div class="tt-sub">${esc(c.subject)}</div>` : ""}${c.teacher ? `<div class="tt-tea">${esc(c.teacher)}</div>` : ""}</td>`;
      }).join("")}</tr>${p === 2 ? sepRow("FRUITS BREAK") : ""}${p === 4 ? sepRow("LUNCH") : ""}`).join("");
    gridCard = `<div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <h2 style="margin:0">Grade ${grade}${section ? " – " + esc(section) : ""} timetable</h2>
        ${canEdit ? `<button class="btn gold" id="save-tt">Save timetable</button>` : ""}
      </div>
      <p style="color:var(--muted);font-size:13px;margin:4px 0 0">As the class teacher you can fill every period, including the subjects you teach yourself.</p>
      <div id="tt-msg"></div>
      <div class="tt-scroll"><table class="timetable-grid"><thead><tr><th></th>${WEEKDAYS.map(d => `<th>${d}</th>`).join("")}</tr></thead>
      <tbody>${bodyRows}</tbody></table></div>
    </div>`;
  }

  $("#app").innerHTML = shell("timetable", `
    <div class="page-head"><h1>Class Timetable</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card"><div class="row">
      ${gtClasses() ? gtClassField("tt-class", grade, section) : `<label class="field"><span>Grade</span>
        <select id="tt-grade"><option value="">Choose grade</option>${gradeChoices().map(g => `<option value="${g}" ${String(g) === grade ? "selected" : ""}>Grade ${g}</option>`).join("")}</select></label>
      <label class="field"><span>Section</span><input id="tt-section" value="${esc(section)}" placeholder="A"></label>`}
      <div class="shrink"><button class="btn" id="tt-go" style="margin-bottom:13px">Open</button></div>
    </div></div>
    ${gridCard}`);
  mountShell();
  $("#tt-go").onclick = () => {
    const gv = gtClassValue("tt-class");
    const g = gv ? gv.grade : $("#tt-grade").value;
    const sec = gv ? gv.section : $("#tt-section").value.trim();
    if (!g) return;
    location.hash = `#/timetable?grade=${g}&section=${encodeURIComponent(sec)}`;
  };
  if (grade && canEdit && $("#save-tt")) {
    $("#save-tt").onclick = async () => {
      const cells = $$(".tt-cell").map(td => ({
        day: td.dataset.day, period: td.dataset.period,
        subject: $(".tt-subject", td).value, teacher: $(".tt-teacher", td).value
      }));
      try {
        const r = await api(`/timetable/${grade}/${secKey}`, { method: "PUT", body: { cells } });
        $("#tt-msg").innerHTML = `<div class="msg ok">Saved ${r.saved} period(s).</div>`;
      } catch (err) { $("#tt-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
    };
  }
}

const TT_LAYOUT = [
  { type: "period", n: 1 }, { type: "period", n: 2 },
  { type: "sep", label: "BREAK" },
  { type: "period", n: 3 }, { type: "period", n: 4 },
  { type: "sep", label: "LUNCH" },
  { type: "period", n: 5 }, { type: "period", n: 6 }, { type: "period", n: 7 }, { type: "period", n: 8 }
];

async function viewTimetableSubjectTeacher(periods) {
  let data;
  try {
    data = await api("/my-routine");
  } catch (err) {
    $("#app").innerHTML = shell("timetable", `<div class="page-head"><h1>My Timetable</h1></div>
      <div class="card"><p class="muted">Could not load your routine. If you just updated the app, please refresh the page (Ctrl+Shift+R) and try again.</p></div>`);
    mountShell(); return;
  }
  const classes = data.classes || [];
  if (!classes.length) {
    $("#app").innerHTML = shell("timetable", `<div class="page-head"><h1>My Timetable</h1></div><div class="card"><p class="muted">You have not been assigned to any class yet.</p></div>`);
    mountShell(); return;
  }

  const options = [];
  for (const c of classes) {
    for (const sub of c.subjects) {
      const code = `${c.grade}${c.section || ""}`;
      const label = c.subjects.length > 1 ? `${code} \u00b7 ${sub}` : code;
      options.push({ value: `${c.grade}|${c.section || ""}|${sub}`, code, label, title: `Grade ${c.grade}${c.section ? " " + c.section : ""} \u2014 ${sub}` });
    }
  }
  const current = {};
  for (const s of data.slots) current[s.day + "-" + s.period] = `${s.grade}|${s.section || ""}|${s.subject}`;

  const layout = [];
  for (const p of periods) {
    layout.push({ type: "period", period: p });
    if (p === 2) layout.push({ type: "break", label: "FRUITS BREAK" });
    if (p === 4) layout.push({ type: "lunch", label: "LUNCH" });
  }

  const headCols = layout.map(col =>
    col.type === "period" ? `<th>P${col.period}</th>` : `<th class="tt-divider"></th>`
  ).join("");

  const bodyRows = WEEKDAYS.map((day, di) => `
    <tr>
      <td class="tt-daylabel">${day}</td>
      ${layout.map(col => {
        if (col.type !== "period") return di === 0 ? `<td class="tt-divider" rowspan="${WEEKDAYS.length}"><span>${col.label}</span></td>` : "";
        const cur = current[di + "-" + col.period] || "";
        return `<td class="tt-cell" data-day="${di}" data-period="${col.period}">
          <select class="tt-classpick">
            <option value="">\u2014</option>
            ${options.map(o => `<option value="${o.value}" title="${esc(o.title)}" ${cur === o.value ? "selected" : ""}>${esc(o.code)}</option>`).join("")}
          </select>
        </td>`;
      }).join("")}
    </tr>`).join("");

  const legend = options.map(o => `<span class="tt-legend"><b>${esc(o.code)}</b> = ${esc(o.title)}</span>`).join("");

  $("#app").innerHTML = shell("timetable", `
    <div class="page-head"><h1>My Timetable</h1>
      <div class="actions"><button class="btn gold" id="save-routine">Save my routine</button></div>
    </div>
    <div class="stars">\u2605 \u2605 \u2605 \u2605 \u2605 \u2605</div>
    <div class="card">
      <p style="color:var(--muted);font-size:13px;margin:0">For each period, choose the class you teach. Pick "\u2014" for a free period. You can only be in one class per period, and slots already taken by another teacher will be rejected on save.</p>
      ${legend ? `<div class="tt-legend-row">${legend}</div>` : ""}
    </div>
    <div id="routine-msg"></div>
    <div class="card">
      <div class="tt-scroll"><table class="routine-grid">
        <colgroup><col class="c-day">${layout.map(col => col.type === "period" ? "<col>" : '<col class="c-sep">').join("")}</colgroup>
        <thead><tr><th></th>${headCols}</tr></thead>
        <tbody>${bodyRows}</tbody>
      </table></div>
    </div>`);
  mountShell();

  $("#save-routine").onclick = async () => {
    const cells = [];
    $$(".tt-cell[data-day]").forEach(td => {
      const v = $(".tt-classpick", td).value;
      if (!v) return;
      const [grade, section, subject] = v.split("|");
      cells.push({ day: td.dataset.day, period: td.dataset.period, grade, section, subject });
    });
    try {
      const r = await api("/timetable/mine-all", { method: "PUT", body: { cells } });
      $("#routine-msg").innerHTML = `<div class="msg ok">Saved ${r.saved} period(s). Your routine is set.</div>`;
      window.scrollTo({ top: 0, behavior: "smooth" });
      setTimeout(render, 900);
    } catch (err) {
      $("#routine-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`;
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
}

function renderTimetableGrid(rows, grade, section, canEdit, periods) {
  const cellMap = {};
  for (const r of rows) cellMap[r.day + "-" + r.period] = r;
  const sepRow = label => `<tr class="tt-seprow"><td colspan="${WEEKDAYS.length + 1}">${label}</td></tr>`;
  const bodyRows = periods.map(p => `
    <tr><td class="tt-period">Period ${p}</td>
    ${WEEKDAYS.map((d, di) => {
      const c = cellMap[di + "-" + p] || {};
      return `<td class="tt-cell">${c.subject ? `<div class="tt-sub">${esc(c.subject)}</div>` : ""}${c.teacher ? `<div class="tt-tea">${esc(c.teacher)}</div>` : ""}</td>`;
    }).join("")}</tr>${p === 2 ? sepRow("FRUITS BREAK") : ""}${p === 4 ? sepRow("LUNCH") : ""}`).join("");
  $("#app").innerHTML = shell("timetable", `
    <div class="page-head"><h1>My Timetable</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card">
      <h2>Grade ${grade || ""}${section ? " – " + esc(section) : ""}</h2>
      ${rows.length ? `<div class="tt-scroll"><table class="timetable-grid"><thead><tr><th></th>${WEEKDAYS.map(d => `<th>${d}</th>`).join("")}</tr></thead><tbody>${bodyRows}</tbody></table></div>`
        : `<p class="muted">Your timetable has not been set up yet.</p>`}
    </div>`);
  mountShell();
}

async function viewCurriculum() {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const grade = params.get("grade") || "1";
  const cur = await api("/curriculum/" + grade);
  const admin = USER.role === "admin";
  const editor = cur.type === "gpa"
    ? cur.subjects.map((s, i) => `
      <div class="row" data-i="${i}" style="align-items:center;margin-bottom:6px">
        <input type="text" class="c-name" value="${esc(s.name)}" ${admin ? "" : "disabled"}>
        <input type="number" class="c-credit shrink" style="width:90px" value="${s.credit}" ${admin ? "" : "disabled"}>
        ${admin ? `<button class="btn danger sm shrink c-del" style="margin-bottom:0">✕</button>` : ""}
      </div>`).join("")
    : cur.subjects.map((s, i) => `
      <div class="subject-block" data-i="${i}">
        <h3 style="display:flex;justify-content:space-between;align-items:center">
          <input type="text" class="c-name" value="${esc(s.name)}" style="background:none;border:none;color:#fff;font-weight:700;font-size:14px;width:70%" ${admin ? "" : "disabled"}>
          ${admin ? `<button class="btn sm c-del" style="background:rgba(255,255,255,0.15)">Remove subject</button>` : ""}
        </h3>
        <div style="border:1px solid var(--line);border-top:none;padding:10px 14px;background:#fff">
          <textarea class="c-outcomes" style="min-height:${Math.max(84, s.outcomes.length * 24)}px" ${admin ? "" : "disabled"}>${esc(s.outcomes.join("\n"))}</textarea>
        </div>
      </div>`).join("");
  $("#app").innerHTML = shell("curriculum", `
    <div class="page-head"><h1>Curriculum</h1>
      ${admin ? `<div class="actions"><button class="btn ghost" id="c-add">Add subject</button><button class="btn gold" id="c-save">Save changes</button></div>` : ""}
    </div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card"><div class="row">
      <label class="field shrink" style="width:180px"><span>Grade</span>
        <select id="c-grade">${gradeChoices().map(g => `<option value="${g}" ${String(g) === grade ? "selected" : ""}>Grade ${g}</option>`).join("")}</select></label>
      <div style="align-self:center;color:var(--muted);font-size:13px">
        ${cur.type === "gpa" ? "GPA marksheet — subjects with credit hours, TH/PR grading." : "Descriptive marksheet — learning outcomes graded per subject. One outcome per line in each box."}
        ${admin ? "" : " Editing is restricted to administrators."}
      </div>
    </div></div>
    <div id="cur-msg"></div>
    <div class="card">${editor}</div>`);
  mountShell();
  $("#c-grade").onchange = e => { location.hash = "#/curriculum?grade=" + e.target.value; };
  if (!admin) return;
  $$(".c-del").forEach(b => b.onclick = () => b.closest("[data-i]").remove());
  $("#c-add").onclick = () => {
    const container = $$(".card")[1];
    const div = document.createElement("div");
    if (cur.type === "gpa") {
      div.className = "row";
      div.dataset.i = "new";
      div.style.cssText = "align-items:center;margin-bottom:6px";
      div.innerHTML = `<input type="text" class="c-name" placeholder="New subject"><input type="number" class="c-credit shrink" style="width:90px" value="4"><button class="btn danger sm shrink c-del" style="margin-bottom:0">✕</button>`;
    } else {
      div.className = "subject-block";
      div.dataset.i = "new";
      div.innerHTML = `<h3 style="display:flex;justify-content:space-between;align-items:center">
        <input type="text" class="c-name" placeholder="NEW SUBJECT" style="background:none;border:none;color:#fff;font-weight:700;font-size:14px;width:70%">
        <button class="btn sm c-del" style="background:rgba(255,255,255,0.15)">Remove subject</button></h3>
        <div style="border:1px solid var(--line);border-top:none;padding:10px 14px;background:#fff"><textarea class="c-outcomes" placeholder="One outcome per line"></textarea></div>`;
    }
    container.appendChild(div);
    $(".c-del", div).onclick = () => div.remove();
  };
  $("#c-save").onclick = async () => {
    const subjects = $$("[data-i]").map(el => {
      const name = $(".c-name", el).value.trim();
      if (!name) return null;
      const orig = cur.subjects.find(x => x.name === name) || {};
      if (cur.type === "gpa") {
        const cv = $(".c-credit", el).value;
        return { name, credit: cv === "" ? "" : Number(cv) || 0 };
      }
      const out = { name, outcomes: $(".c-outcomes", el).value.split("\n").map(s => s.trim()).filter(Boolean) };
      if (orig.single) out.single = true;
      return out;
    }).filter(Boolean);
    const payload = { ...cur, subjects };
    try {
      await api("/curriculum/" + grade, { method: "PUT", body: payload });
      $("#cur-msg").innerHTML = `<div class="msg ok">Curriculum saved for Grade ${esc(grade)}.</div>`;
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      $("#cur-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`;
    }
  };
}

async function viewGuardianLeave() {
  const [kids, list] = await Promise.all([api("/guardian/children").catch(() => []), api("/leave").catch(() => [])]);
  const today = localDay();
  const badge = st => st === "approved" ? '<span class="badge done">Approved</span>' : st === "declined" ? '<span class="badge" style="background:#f7e5e2;color:#a03427">Declined</span>' : '<span class="badge empty">Pending</span>';
  $("#app").innerHTML = shell("gleave", `
    <div class="page-head"><h1>Leave requests</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div id="lv-msg"></div>
    <div class="card">
      <h2>Request leave</h2>
      ${kids.length ? `<div class="row">
        <label class="field"><span>Child</span><select id="lv-child">${kids.map(k => `<option value="${k.id}">${esc(k.name)} — Grade ${k.grade}${k.section ? " " + esc(k.section) : ""}</option>`).join("")}</select></label>
        <label class="field shrink" style="width:170px"><span>From</span><input type="date" id="lv-from" value="${today}" min="${today}"></label>
        <label class="field shrink" style="width:170px"><span>To</span><input type="date" id="lv-to" value="${today}" min="${today}"></label>
      </div>
      <label class="field"><span>Reason</span><input type="text" id="lv-reason" placeholder="e.g. family function, medical"></label>
      <div class="actions" style="margin-top:12px"><button class="btn gold" id="lv-send">Submit request</button></div>`
      : `<p class="muted">No children linked to your account yet.</p>`}
    </div>
    <div class="card">
      <h2>Your requests</h2>
      ${list.length ? `<table class="list"><thead><tr><th>Child</th><th>Dates</th><th>Reason</th><th>Status</th></tr></thead><tbody>
        ${list.map(l => `<tr><td>${esc(l.student_name || "")}</td><td>${l.from_date}${l.to_date !== l.from_date ? " → " + l.to_date : ""}</td><td>${esc(l.reason || "")}</td><td>${badge(l.status)}</td></tr>`).join("")}
      </tbody></table>` : `<p class="muted">No requests yet.</p>`}
    </div>`);
  mountShell();
  if ($("#lv-send")) $("#lv-send").onclick = async () => {
    const body = { studentId: Number($("#lv-child").value), from: $("#lv-from").value, to: $("#lv-to").value, reason: $("#lv-reason").value.trim() };
    if (!body.from || !body.to) { $("#lv-msg").innerHTML = `<div class="msg err">Choose the dates.</div>`; return; }
    try { await api("/leave", { method: "POST", body }); render(); }
    catch (err) { $("#lv-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
  };
}

async function viewLeave() {
  const list = await api("/leave").catch(() => []);
  const pending = list.filter(l => l.status === "pending");
  const decided = list.filter(l => l.status !== "pending");
  const badge = st => st === "approved" ? '<span class="badge done">Approved</span>' : st === "declined" ? '<span class="badge" style="background:#f7e5e2;color:#a03427">Declined</span>' : '<span class="badge empty">Pending</span>';
  const rowsHtml = (rows, withActions) => rows.length ? `<table class="list"><thead><tr><th>Student</th><th>Class</th><th>Dates</th><th>Reason</th><th>Requested by</th>${withActions ? "<th></th>" : "<th>Status</th>"}</tr></thead><tbody>
    ${rows.map(l => `<tr data-id="${l.id}"><td><b>${esc(l.student_name || "")}</b></td><td>Grade ${l.grade}${l.section ? " – " + esc(l.section) : ""}</td>
      <td>${l.from_date}${l.to_date !== l.from_date ? " → " + l.to_date : ""}</td><td>${esc(l.reason || "")}</td><td>${esc(l.requested_by_name || "")}</td>
      ${withActions ? `<td class="r nowrap"><button class="btn gold sm lv-ok">Approve</button> <button class="btn ghost sm lv-no">Decline</button></td>` : `<td>${badge(l.status)}</td>`}</tr>`).join("")}
  </tbody></table>` : `<p class="muted">None.</p>`;
  $("#app").innerHTML = shell("leave", `
    <div class="page-head"><h1>Leave requests</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div id="lv-msg"></div>
    <div class="card"><h2>Pending ${pending.length ? `<span class="count">(${pending.length})</span>` : ""}</h2>${rowsHtml(pending, true)}</div>
    <div class="card"><h2>Recent decisions</h2>${rowsHtml(decided.slice(0, 40), false)}</div>`);
  mountShell();
  const decide = async (id, decision) => {
    try { await api(`/leave/${id}/decide`, { method: "POST", body: { decision } });
      $("#lv-msg").innerHTML = `<div class="msg ok">Leave ${decision}. Guardian notified${decision === "approved" ? "; days marked as leave" : ""}.</div>`;
      setTimeout(render, 600);
    } catch (err) { $("#lv-msg").innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
  };
  $$(".lv-ok").forEach(b => b.onclick = () => decide(Number(b.closest("tr").dataset.id), "approved"));
  $$(".lv-no").forEach(b => b.onclick = () => decide(Number(b.closest("tr").dataset.id), "declined"));
}

async function viewInbox() {
  const data = await api("/notifications");
  const items = data.items || [];
  const fmt = iso => {
    const today = localDay();
    return iso.slice(0, 10) === today ? new Date(iso).toTimeString().slice(0, 5) : iso.slice(0, 10);
  };
  $("#app").innerHTML = shell("inbox", `
    <div class="page-head"><h1>Inbox</h1>
      ${items.some(i => !i.read) ? `<button class="btn ghost" id="read-all">Mark all read</button>` : ""}
    </div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card">
      ${items.length ? `<div class="inbox-list">
        ${items.map(i => `<a class="inbox-item ${i.read ? "" : "unread"}" href="${i.link || "#/dashboard"}" data-id="${i.id}">
          <span class="dot"></span>
          <span class="ibody"><b>${esc(i.title)}</b>${i.body ? `<span class="muted">${esc(i.body)}</span>` : ""}</span>
          <span class="when">${fmt(i.created_at)}</span>
        </a>`).join("")}
      </div>` : `<p class="muted" style="margin:6px 0">Nothing here yet. Notices, homework and attendance alerts will appear in this inbox.</p>`}
    </div>`);
  mountShell();
  if ($("#read-all")) $("#read-all").onclick = async () => {
    await api("/notifications/read", { method: "POST", body: { all: true } });
    render();
  };
  $$(".inbox-item").forEach(a => a.addEventListener("click", () => {
    const id = Number(a.dataset.id);
    if (a.classList.contains("unread")) {
      api("/notifications/read", { method: "POST", body: { ids: [id] } }).catch(() => {});
      a.classList.remove("unread");
    }
  }));
}

async function viewSettings() {
  const admin = USER.role === "admin";
  const roleFilter = new URLSearchParams(location.hash.split("?")[1] || "").get("role") || "";
  const users = admin ? await api("/users") : [];
  $("#app").innerHTML = shell("settings", `
    <div class="page-head"><h1>Settings</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div id="set-msg"></div>
    ${admin ? `
    <div class="card">
      <h2>School information</h2>
      <form id="school-form">
        <div class="row">
          <label class="field"><span>School name</span><input type="text" name="school_name" value="${esc(SETTINGS.school_name || "")}"></label>
          <label class="field"><span>Current term</span>
            <select name="current_term">${TERMS.map(t => `<option ${t === SETTINGS.current_term ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        </div>
        <label class="field"><span>Address</span><input type="text" name="school_address" value="${esc(SETTINGS.school_address || "")}"></label>
        <div class="row">
          <label class="field"><span>Phone</span><input type="text" name="school_phone" value="${esc(SETTINGS.school_phone || "")}"></label>
          <label class="field"><span>PO Box</span><input type="text" name="school_pobox" value="${esc(SETTINGS.school_pobox || "")}"></label>
        </div>
        <div class="row">
          <label class="field"><span>Email</span><input type="text" name="school_email" value="${esc(SETTINGS.school_email || "")}"></label>
          <label class="field"><span>Website</span><input type="text" name="school_web" value="${esc(SETTINGS.school_web || "")}"></label>
          <label class="field"><span>Principal</span><input type="text" name="principal" value="${esc(SETTINGS.principal || "")}"></label>
        </div>
        <button class="btn gold" type="submit">Save settings</button>
      </form>
    </div>
    <div class="card">
      <h2>SMS alerts to parents</h2>
      <p class="muted" style="font-size:13px;margin:0 0 10px">Send absence and leave alerts as text messages to the phone number on each student's record — for parents who don't use the app. Uses the student "Contact" number.</p>
      <form id="sms-form">
        <label class="field"><span>Enable SMS</span>
          <select name="sms_enabled"><option value="0" ${SETTINGS.sms_enabled !== "1" ? "selected" : ""}>Off</option><option value="1" ${SETTINGS.sms_enabled === "1" ? "selected" : ""}>On</option></select></label>
        <div class="row">
          <label class="field"><span>Provider</span>
            <select name="sms_provider">${["sparrow","twilio","webhook"].map(p => `<option value="${p}" ${SETTINGS.sms_provider === p ? "selected" : ""}>${p === "sparrow" ? "Sparrow SMS (Nepal)" : p === "twilio" ? "Twilio" : "Custom webhook"}</option>`).join("")}</select></label>
          <label class="field"><span>Country code</span><input type="text" name="sms_country_code" value="${esc(SETTINGS.sms_country_code || "977")}" placeholder="977"></label>
        </div>
        <div class="row">
          <label class="field"><span>API token / key</span><input type="text" name="sms_token" value="${esc(SETTINGS.sms_token || "")}" placeholder="from your SMS provider"></label>
          <label class="field"><span>Sender / From</span><input type="text" name="sms_from" value="${esc(SETTINGS.sms_from || "")}" placeholder="sender id or number"></label>
        </div>
        <button class="btn gold" type="submit">Save SMS settings</button>
      </form>
    </div>
    <div class="card">
      <h2>Staff accounts</h2>
      ${(() => {
        const PILLS = [["", "All"], ["admin", "Administrators"], ["grade_teacher", "Grade Teachers"], ["subject_teacher", "Subject Teachers"], ["eca_incharge", "ECA Incharge"], ["eca_instructor", "ECA Instructors"], ["guardian", "Guardians"]];
        return `<div class="role-pills">${PILLS.map(([v, l]) => {
          const c = v ? users.filter(u => u.role === v).length : users.length;
          return `<a class="${roleFilter === v ? "active" : ""}" href="#/settings${v ? "?role=" + v : ""}">${l}&nbsp;<span>${c}</span></a>`;
        }).join("")}</div>`;
      })()}
      ${(() => {
        const ROLE_LABELS = { admin: "Administrators", grade_teacher: "Grade Teachers", subject_teacher: "Subject Teachers", eca_incharge: "ECA Incharge", eca_instructor: "ECA Instructors" };
        const order = ["admin", "grade_teacher", "subject_teacher", "eca_incharge", "eca_instructor"].filter(r => !roleFilter || r === roleFilter);
        return order.map(role => {
          const group = users.filter(u => u.role === role);
          if (!group.length) return "";
          return `<h3 style="margin:14px 0 4px">${ROLE_LABELS[role]} <span class="count">(${group.length})</span></h3>
          <table class="list"><tbody>
          ${group.map(u => `<tr data-id="${u.id}"><td>${esc(u.name)}</td><td>${esc(u.email)}</td>
            <td class="r">${u.id === USER.id ? `<span class="muted" style="font-size:12px">you</span>` : `<button class="btn danger sm del-user">Remove</button>`}</td></tr>`).join("")}
          </tbody></table>`;
        }).join("");
      })()}
      ${users.some(u => u.role === "guardian") && (!roleFilter || roleFilter === "guardian") ? `
      <h3 style="margin:14px 0 4px">Guardians <span class="count">(${users.filter(u => u.role === "guardian").length})</span></h3>
      <p class="muted" style="font-size:12.5px;margin:0 0 6px">Guardian accounts are created and linked from each student's profile page — listed here for reference.</p>
      <table class="list"><tbody>
      ${users.filter(u => u.role === "guardian").map(u => `<tr data-id="${u.id}"><td>${esc(u.name)}</td><td>${esc(u.email)}</td>
        <td>${u.children ? `<span class="muted" style="font-size:12.5px">${esc(u.children)}</span>` : ""}</td>
        <td class="r"><button class="btn danger sm del-user">Remove</button></td></tr>`).join("")}
      </tbody></table>` : ""}
      <h3>Add account</h3>
      <form id="user-form"><div class="row">
        <label class="field"><span>Name</span><input type="text" name="name" required></label>
        <label class="field"><span>Email</span><input type="email" name="email" required></label>
        <label class="field"><span>Password</span><input type="text" name="password" required></label>
        <label class="field shrink" style="width:160px"><span>Role</span>
          <select name="role"><option value="grade_teacher">Grade Teacher</option><option value="eca_incharge">ECA Incharge</option><option value="admin">Admin</option></select></label>
        <div class="shrink"><button class="btn" type="submit" style="margin-bottom:13px">Add</button></div>
      </div></form>
    </div>` : ""}
    ${!isStudent() && !isGuardian() ? `<div class="card">
      <h2>My account</h2>
      <form id="me-form"><div class="row">
        <label class="field"><span>Name</span><input name="name" value="${esc(USER.name)}" required></label>
        <label class="field"><span>Login email</span><input name="email" type="email" value="${esc(USER.email)}" required></label>
        <div class="shrink"><button class="btn gold" type="submit" style="margin-bottom:13px">Save</button></div>
      </div></form>
    </div>` : ""}
    ${isGradeTeacher() && CONTEXT.classes && CONTEXT.classes.length ? `<div class="card">
      <h2>My class${CONTEXT.classes.length > 1 ? "es" : ""}</h2>
      <div class="gchild-links">${CONTEXT.classes.map(c => `<a class="btn ghost sm" href="#/students">Grade ${c.grade}${c.section ? " – " + esc(c.section) : ""}</a>`).join("")}</div>
      <p class="muted" style="font-size:12.5px;margin:8px 0 0">To change class assignments, ask an administrator.</p>
    </div>` : ""}
    <div class="card">
      <h2>Change my password</h2>
      <form id="pw-form"><div class="row">
        <label class="field"><span>Current password</span><input type="password" name="current" required autocomplete="current-password"></label>
        <label class="field"><span>New password</span><input type="password" name="next" required autocomplete="new-password"></label>
        <div class="shrink"><button class="btn" type="submit" style="margin-bottom:13px">Update</button></div>
      </div></form>
    </div>`);
  mountShell();
  const msg = (html) => { $("#set-msg").innerHTML = html; window.scrollTo({ top: 0, behavior: "smooth" }); };
  if ($("#sms-form")) $("#sms-form").onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target); const body = Object.fromEntries(f);
    try { await api("/settings", { method: "PUT", body }); Object.assign(SETTINGS, body); msg(`<div class="msg ok">SMS settings saved.</div>`); }
    catch (err) { msg(`<div class="msg err">${esc(err.message)}</div>`); }
  };
  if ($("#me-form")) $("#me-form").onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api("/me", { method: "PUT", body: { name: f.get("name"), email: f.get("email") } });
      USER.name = String(f.get("name")).trim(); USER.email = String(f.get("email")).trim().toLowerCase();
      msg(`<div class="msg ok">Account updated.</div>`);
      setTimeout(render, 700);
    } catch (err) { msg(`<div class="msg err">${esc(err.message)}</div>`); }
  };
  if (admin) {
    $("#school-form").onsubmit = async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target));
      await api("/settings", { method: "PUT", body });
      SETTINGS = await api("/settings");
      msg(`<div class="msg ok">Settings saved.</div>`);
    };
    $("#user-form").onsubmit = async e => {
      e.preventDefault();
      try {
        await api("/users", { method: "POST", body: Object.fromEntries(new FormData(e.target)) });
        render();
      } catch (err) { msg(`<div class="msg err">${esc(err.message)}</div>`); }
    };
    $$(".del-user").forEach(b => b.onclick = async () => {
      if (!confirm("Remove this account?")) return;
      await api("/users/" + b.closest("tr").dataset.id, { method: "DELETE" });
      render();
    });
  }
  $("#pw-form").onsubmit = async e => {
    e.preventDefault();
    try {
      await api("/password", { method: "PUT", body: Object.fromEntries(new FormData(e.target)) });
      e.target.reset();
      msg(`<div class="msg ok">Password updated.</div>`);
    } catch (err) { msg(`<div class="msg err">${esc(err.message)}</div>`); }
  };
}


async function gChildren() {
  return await api("/guardian/children");
}
function gPickChild(children) {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const id = Number(params.get("child"));
  return children.find(c => c.id === id) || children[0];
}
function gSwitcher(children, sel, route) {
  if (children.length <= 1) return `<p class="muted" style="margin:0">${esc(sel.name)} — Grade ${sel.grade}${sel.section ? " " + esc(sel.section) : ""}</p>`;
  return `<label class="field" style="max-width:320px"><span>Child</span>
    <select onchange="location.hash='#/${route}?child='+this.value">
      ${children.map(c => `<option value="${c.id}" ${c.id === sel.id ? "selected" : ""}>${esc(c.name)} — Grade ${c.grade}${c.section ? " " + esc(c.section) : ""}</option>`).join("")}
    </select></label>`;
}

async function viewGuardianHome() {
  const [children, allNotices] = await Promise.all([gChildren(), api("/notices").catch(() => [])]);
  const notices = (allNotices || []).slice(0, 4);
  const cards = children.map(c => {
    const att = c.attendanceToday;
    const badge = att === "present" ? `<span class="badge done">Present today</span>`
      : att === "late" ? `<span class="badge done">Late today</span>`
      : att === "absent" ? `<span class="badge" style="background:#f3d9d5;color:#a03427">Absent today</span>`
      : att === "leave" ? `<span class="badge" style="background:#e8eef7;color:#2f4f7f">On leave today</span>`
      : `<span class="badge empty">Attendance not marked yet</span>`;
    return `<div class="card gchild">
      <div class="gchild-top"><h2 style="margin:0">${esc(c.name)}</h2>${badge}</div>
      <p class="muted" style="margin:4px 0 10px">Grade ${c.grade}${c.section ? " – " + esc(c.section) : ""}${c.roll ? " · Roll " + c.roll : ""}${c.teacher ? " · Class teacher: " + esc(c.teacher) : ""}</p>
      <div class="gchild-links">
        <a class="btn ghost sm" href="#/gresults?child=${c.id}">Results</a>
        <a class="btn ghost sm" href="#/gatt?child=${c.id}">Attendance</a>
        <a class="btn ghost sm" href="#/ghw?child=${c.id}">Homework</a>
        <a class="btn ghost sm" href="#/gtt?child=${c.id}">Timetable</a>
      </div>
    </div>`;
  }).join("");
  $("#app").innerHTML = shell("dashboard", `
    <div class="page-head"><h1>Namaste, ${esc(USER.name)}</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    ${children.length ? cards : `<div class="card"><p class="muted">No children are linked to this account yet. Please contact the school.</p></div>`}
    ${notices.length ? `<div class="card"><h2>Latest notices</h2>${notices.map(n => `<div class="today-line">${n.pinned ? "📌 " : ""}${esc(n.title)}</div>`).join("")}<a class="btn ghost sm" href="#/notices" style="margin-top:8px">All notices</a></div>` : ""}`);
  mountShell();
}

async function viewGResults() {
  const children = await gChildren();
  if (!children.length) return viewGuardianHome();
  const sel = gPickChild(children);
  const [p, cur] = await Promise.all([api("/guardian/child/" + sel.id + "/report"), api("/curriculum/" + sel.grade).catch(() => null)]);
  const byTerm = {};
  for (const r of p.reports) byTerm[r.term] = r;
  const cards = TERMS.map(term => {
    const rep = byTerm[term];
    if (!rep) return `<div class="term-card empty"><div class="tc-head"><span>${esc(term)}</span><span class="badge empty">Not published</span></div></div>`;
    const data = rep.data || {};
    let summary = "";
    if (cur && cur.type === "gpa") {
      const { gpa } = computeGPA(cur, data.marks || {});
      summary = `<div class="tc-gpa">GPA <b>${gpa || "—"}</b></div>`;
    }
    let att = "";
    if (data.attendance && data.attendance.total) {
      const pr = Number(data.attendance.present), t = Number(data.attendance.total);
      if (t > 0) att = `<div class="tc-att">Attendance <b>${Math.round(pr / t * 100)}%</b> <span>(${pr}/${t})</span></div>`;
    }
    return `<div class="term-card">
      <div class="tc-head"><span>${esc(term)}</span><span class="badge done">Published</span></div>
      ${summary}${att}
      <div class="tc-actions"><a class="btn gold sm" href="#/myprint?term=${encodeURIComponent(term)}&child=${sel.id}">View / Print</a></div>
    </div>`;
  }).join("");
  $("#app").innerHTML = shell("gresults", `
    <div class="page-head"><h1>Results</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card">${gSwitcher(children, sel, "gresults")}
      <div class="term-grid" style="margin-top:12px">${cards}</div>
    </div>`);
  mountShell();
}

async function viewGAttendance() {
  const children = await gChildren();
  if (!children.length) return viewGuardianHome();
  const sel = gPickChild(children);
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const month = params.get("month") || localDay().slice(0, 7);
  const from = month + "-01", to = month + "-31";
  const a = await api(`/guardian/child/${sel.id}/attendance?from=${from}&to=${to}`);
  const statusBadge = st => st === "present" ? `<span class="badge done">Present</span>` : st === "late" ? `<span class="badge done">Late</span>` : st === "leave" ? `<span class="badge" style="background:#e8eef7;color:#2f4f7f">Leave</span>` : `<span class="badge" style="background:#f3d9d5;color:#a03427">Absent</span>`;
  $("#app").innerHTML = shell("gatt", `
    <div class="page-head"><h1>Attendance</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card"><div class="row">
      <div style="flex:1">${gSwitcher(children, sel, "gatt")}</div>
      <label class="field shrink" style="width:180px"><span>Month</span>
        <input type="month" value="${esc(month)}" onchange="location.hash='#/gatt?child=${sel.id}&month='+this.value"></label>
    </div>
    <div class="gatt-summary">
      <span class="tp"><b>${a.summary.present}</b> present</span>
      <span class="tp"><b>${a.summary.absent}</b> absent</span>
      <span class="tp"><b>${a.summary.late}</b> late</span>
      <span class="tp"><b>${a.summary.leave || 0}</b> leave</span>
    </div></div>
    <div class="card">
      ${a.rows.length ? a.rows.map(r => `<div class="today-line"><span>${esc(r.date)}</span>${statusBadge(r.status)}</div>`).join("") : `<p class="muted">No attendance records for this month.</p>`}
    </div>`);
  mountShell();
}

async function viewGHomework() {
  const children = await gChildren();
  if (!children.length) return viewGuardianHome();
  const sel = gPickChild(children);
  const hw = await api("/guardian/child/" + sel.id + "/homework");
  const today = localDay();
  const cards = hw.map(h => `
    <div class="hw-card ${h.due_date && h.due_date < today ? "overdue" : ""}">
      <div class="hw-top"><div>${h.subject ? esc(h.subject) : "General"}</div>${h.due_date ? `<span class="hw-due">Due ${esc(h.due_date)}</span>` : ""}</div>
      <div class="hw-title">${esc(h.title)}</div>
      ${h.details ? `<div class="hw-details">${esc(h.details)}</div>` : ""}
      <div class="hw-foot">${h.author ? "By " + esc(h.author) : ""}</div>
    </div>`).join("");
  $("#app").innerHTML = shell("ghw", `
    <div class="page-head"><h1>Homework</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card">${gSwitcher(children, sel, "ghw")}</div>
    <div class="card">${hw.length ? `<div class="hw-grid">${cards}</div>` : `<p class="muted">No homework posted for this class.</p>`}</div>`);
  mountShell();
}

async function viewGTimetable() {
  const children = await gChildren();
  if (!children.length) return viewGuardianHome();
  const sel = gPickChild(children);
  const tt = await api("/guardian/child/" + sel.id + "/timetable");
  const periods = [1, 2, 3, 4, 5, 6, 7];
  const cellMap = {};
  for (const r of tt.rows) cellMap[r.day + "-" + r.period] = r;
  const sepRow = label => `<tr class="tt-seprow"><td colspan="${WEEKDAYS.length + 1}">${label}</td></tr>`;
  const bodyRows = periods.map(p => `
    <tr><td class="tt-period">Period ${p}</td>
    ${WEEKDAYS.map((d, di) => {
      const c = cellMap[di + "-" + p] || {};
      return `<td class="tt-cell">${c.subject ? `<div class="tt-sub">${esc(c.subject)}</div>` : ""}${c.teacher ? `<div class="tt-tea">${esc(c.teacher)}</div>` : ""}</td>`;
    }).join("")}</tr>${p === 2 ? sepRow("FRUITS BREAK") : ""}${p === 4 ? sepRow("LUNCH") : ""}`).join("");
  $("#app").innerHTML = shell("gtt", `
    <div class="page-head"><h1>Timetable</h1></div>
    <div class="stars">★ ★ ★ ★ ★ ★</div>
    <div class="card">${gSwitcher(children, sel, "gtt")}</div>
    <div class="card">
      ${tt.rows.length ? `<div class="tt-scroll"><table class="timetable-grid"><thead><tr><th></th>${WEEKDAYS.map(d => `<th>${d}</th>`).join("")}</tr></thead><tbody>${bodyRows}</tbody></table></div>`
        : `<p class="muted">The timetable has not been set up yet.</p>`}
    </div>`);
  mountShell();
}

const ROUTES = {
  login: viewLogin,
  dashboard: viewDashboard,
  students: viewStudents,
  "add-student": viewAddStudent,
  student: viewStudentProfile,
  myresults: viewMyResults,
  myprint: viewMyPrint,
  gresults: viewGResults,
  gatt: viewGAttendance,
  ghw: viewGHomework,
  gtt: viewGTimetable,
  marks: viewMarks,
  attendance: viewAttendance,
  homework: viewHomework,
  exams: viewExams,
  exam: viewExam,
  notices: viewNotices,
  timetable: viewTimetable,
  entry: viewEntry,
  classes: viewClasses,
  teachers: viewTeachers,
  reports: viewReports,
  analytics: viewAnalytics,
  eca: viewEca,
  activity: viewEcaActivity,
  print: viewPrint,
  curriculum: viewCurriculum,
  settings: viewSettings,
  inbox: viewInbox,
  leave: viewLeave,
  gleave: viewGuardianLeave
};

async function render() {
  const route = (location.hash.slice(2).split("?")[0] || "").split("/")[0] || "dashboard";
  if (!TOKEN && route !== "login") { location.hash = "#/login"; return; }
  if (route !== "print") setPrintMode(false);
  if (TOKEN && !USER) {
    try {
      const [me, settings, scale] = await Promise.all([api("/me"), api("/settings"), api("/grade-scale")]);
      USER = me.user;
      CONTEXT = me.context || { role: USER.role };
      SETTINGS = settings;
      SCALE = scale;
    } catch {
      return;
    }
  }
  const view = ROUTES[route] || viewDashboard;
  const adminRoutes = ["curriculum", "settings"];
  const staffRoutes = ["students", "reports"];
  if (isSubjectTeacher() && (adminRoutes.includes(route) || staffRoutes.includes(route) || route === "classes" || route === "teachers" || route === "add-student" || route === "attendance")) {
    location.hash = "#/dashboard"; return;
  }
  if (isGuardian() && !["dashboard", "gresults", "gatt", "ghw", "gtt", "myprint", "exams", "exam", "notices", "inbox", "gleave"].includes(route)) {
    location.hash = "#/dashboard"; return;
  }
  if (isStudent() && !["dashboard", "myresults", "myprint", "homework", "exams", "exam", "notices", "timetable", "inbox"].includes(route)) {
    location.hash = "#/dashboard"; return;
  }
  if ((isEcaIncharge() || isEcaInstructor()) && !["dashboard", "eca", "activity", "inbox"].includes(route)) {
    location.hash = "#/dashboard"; return;
  }
  if (isGradeTeacher() && route === "curriculum") { location.hash = "#/dashboard"; return; }
  startRouteLoading();
  try {
    await view();
  } catch (err) {
    $("#app").innerHTML = shell(route, `<div class="msg err">${esc(err.message)}</div>`);
    mountShell();
  } finally {
    stopRouteLoading();
  }
}

function startRouteLoading() {
  let bar = document.getElementById("route-loading");
  if (!bar) { bar = document.createElement("div"); bar.id = "route-loading"; document.body.appendChild(bar); }
  bar.classList.remove("done");
  void bar.offsetWidth;
  bar.classList.add("active");
}
function stopRouteLoading() {
  const bar = document.getElementById("route-loading");
  if (!bar) return;
  bar.classList.remove("active");
  bar.classList.add("done");
  setTimeout(() => { bar.classList.remove("done"); bar.style.width = "0"; }, 250);
}

window.addEventListener("hashchange", render);
if (!location.hash) location.hash = TOKEN ? "#/dashboard" : "#/login";
render().finally(dismissSplash);

// Remove the opening splash once the first view is painted, but keep it on
// screen long enough for the welcome animation to play (min ~1.7s total).
function dismissSplash() {
  const splash = document.getElementById("jd-splash");
  if (!splash) return;
  const start = window.__jdStart || 0;
  const elapsed = Date.now() - start;
  const wait = Math.max(0, 1700 - elapsed);
  setTimeout(() => {
    splash.classList.add("jd-hide");
    setTimeout(() => splash.remove(), 600);
  }, wait);
}

if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("/sw.js").then(reg => {
    reg.addEventListener("updatefound", () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener("statechange", () => {
        if (nw.state === "installed" && navigator.serviceWorker.controller) {
          nw.postMessage("skip-waiting");
        }
      });
    });
  });
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded || !hadController) return;
    reloaded = true;
    location.reload();
  });
}

let deferredInstall = null;
window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  deferredInstall = e;
  showInstallButton();
});
window.addEventListener("appinstalled", () => {
  deferredInstall = null;
  const b = document.getElementById("install-fab");
  if (b) b.remove();
});

function showInstallButton() {
  if (document.getElementById("install-fab")) return;
  const b = document.createElement("button");
  b.id = "install-fab";
  b.className = "install-fab";
  b.textContent = "Install app";
  b.onclick = async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    b.remove();
  };
  document.body.appendChild(b);
}

// iOS doesn't fire beforeinstallprompt; show a one-time hint on how to install.
(function iosInstallHint() {
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.navigator.standalone || window.matchMedia("(display-mode: standalone)").matches;
  if (isIos && !standalone && !localStorage.getItem("jd_ios_hint")) {
    setTimeout(() => {
      const tip = document.createElement("div");
      tip.className = "ios-tip";
      tip.innerHTML = `To install: tap <b>Share</b> then <b>Add to Home Screen</b>.<button id="ios-tip-x">Got it</button>`;
      document.body.appendChild(tip);
      document.getElementById("ios-tip-x").onclick = () => { tip.remove(); localStorage.setItem("jd_ios_hint", "1"); };
    }, 1200);
  }
})();
