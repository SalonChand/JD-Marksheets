CREATE TABLE IF NOT EXISTS settings (`key` VARCHAR(190) PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(40) NOT NULL DEFAULT 'teacher',
  student_id INT DEFAULT NULL
);
CREATE TABLE IF NOT EXISTS students (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  grade INT NOT NULL,
  section VARCHAR(40) NOT NULL DEFAULT '',
  roll INT,
  dob VARCHAR(40) DEFAULT '',
  guardian VARCHAR(255) DEFAULT '',
  contact VARCHAR(80) DEFAULT '',
  admission VARCHAR(80) DEFAULT '',
  batch VARCHAR(80) DEFAULT '',
  status VARCHAR(40) DEFAULT 'current',
  active TINYINT NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS curriculum (
  grade INT PRIMARY KEY,
  data LONGTEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  term VARCHAR(80) NOT NULL,
  data LONGTEXT NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uq_report (student_id, term)
);
CREATE TABLE IF NOT EXISTS classes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  grade INT NOT NULL,
  section VARCHAR(40) NOT NULL DEFAULT '',
  grade_teacher_id INT,
  UNIQUE KEY uq_class (grade, section)
);
CREATE TABLE IF NOT EXISTS teacher_subjects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  grade INT NOT NULL,
  section VARCHAR(40) NOT NULL DEFAULT '',
  subject VARCHAR(120) NOT NULL
);
CREATE TABLE IF NOT EXISTS leave_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  from_date VARCHAR(40) NOT NULL,
  to_date VARCHAR(40) NOT NULL,
  reason TEXT,
  status VARCHAR(40) NOT NULL DEFAULT 'pending',
  requested_by INT NOT NULL,
  reviewed_by INT,
  decided_at VARCHAR(40),
  created_at VARCHAR(40),
  INDEX idx_leave_student (student_id, status)
);
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  type VARCHAR(40) NOT NULL,
  title VARCHAR(255) NOT NULL,
  body TEXT,
  link VARCHAR(255) DEFAULT '',
  created_at VARCHAR(40),
  `read` TINYINT DEFAULT 0,
  INDEX idx_notif_user (user_id, `read`, id)
);
CREATE TABLE IF NOT EXISTS attendance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  date VARCHAR(40) NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'present',
  UNIQUE KEY uq_att (student_id, date)
);
CREATE TABLE IF NOT EXISTS school_days (
  date VARCHAR(40) PRIMARY KEY,
  grade INT,
  section VARCHAR(40)
);
CREATE TABLE IF NOT EXISTS eca_activities (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  created_at VARCHAR(40)
);
CREATE TABLE IF NOT EXISTS eca_instructors (
  id INT AUTO_INCREMENT PRIMARY KEY,
  activity_id INT NOT NULL,
  user_id INT NOT NULL,
  UNIQUE KEY uq_eca_inst (activity_id, user_id)
);
CREATE TABLE IF NOT EXISTS eca_enrollment (
  id INT AUTO_INCREMENT PRIMARY KEY,
  activity_id INT NOT NULL,
  student_id INT NOT NULL,
  grade_val VARCHAR(80) DEFAULT '',
  remarks TEXT,
  UNIQUE KEY uq_eca_enr (activity_id, student_id)
);
CREATE TABLE IF NOT EXISTS eca_attendance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  activity_id INT NOT NULL,
  student_id INT NOT NULL,
  date VARCHAR(40) NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'present',
  UNIQUE KEY uq_eca_att (activity_id, student_id, date)
);
CREATE TABLE IF NOT EXISTS exams (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  term VARCHAR(80) DEFAULT '',
  created_at VARCHAR(40)
);
CREATE TABLE IF NOT EXISTS exam_rows (
  id INT AUTO_INCREMENT PRIMARY KEY,
  exam_id INT NOT NULL,
  grade INT,
  subject VARCHAR(120) DEFAULT '',
  date VARCHAR(40) DEFAULT '',
  start_time VARCHAR(40) DEFAULT '',
  end_time VARCHAR(40) DEFAULT '',
  sort INT DEFAULT 0
);
CREATE TABLE IF NOT EXISTS homework (
  id INT AUTO_INCREMENT PRIMARY KEY,
  grade INT NOT NULL,
  section VARCHAR(40) DEFAULT '',
  subject VARCHAR(120) DEFAULT '',
  title VARCHAR(255) NOT NULL,
  details TEXT,
  due_date VARCHAR(40) DEFAULT '',
  created_by INT,
  created_at VARCHAR(40)
);
CREATE TABLE IF NOT EXISTS notices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  body TEXT,
  grade INT,
  section VARCHAR(10) DEFAULT NULL,
  pinned TINYINT DEFAULT 0,
  created_by INT,
  created_at VARCHAR(40)
);
CREATE TABLE IF NOT EXISTS guardian_students (
  id INT AUTO_INCREMENT PRIMARY KEY,
  guardian_id INT NOT NULL,
  student_id INT NOT NULL,
  UNIQUE KEY uq_guardian (guardian_id, student_id)
);
CREATE TABLE IF NOT EXISTS timetable (
  id INT AUTO_INCREMENT PRIMARY KEY,
  grade INT NOT NULL,
  section VARCHAR(40) DEFAULT '',
  day INT NOT NULL,
  period INT NOT NULL,
  subject VARCHAR(120) DEFAULT '',
  teacher VARCHAR(255) DEFAULT '',
  UNIQUE KEY uq_tt (grade, section, day, period)
);

-- Performance indexes (added v68). CREATE INDEX IF NOT EXISTS isn't supported on
-- older MySQL, so these are applied idempotently by the server's ensureIndexes().
