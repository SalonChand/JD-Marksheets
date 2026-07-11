# John Dewey Marksheet System

Web app / PWA for entering marks and printing report cards for Grades 1-10, built to match the school's existing marksheet formats.

## Easiest way to start (Windows)

Double-click **start-windows.bat**. The first time it will install what it needs, open the firewall for you, and start the server. Keep that window open while teachers use the app. When you're done, close the window.

The window will show the address to use, for example:

    On THIS computer:      http://localhost:4100
    On phones / tablets / other laptops (same WiFi):
        http://192.168.1.20:4100

## Manual start (PowerShell)

    cd marksheet-app; npm install; node server.js

Open http://localhost:4100 on the same computer.

## Using it on phones and other devices (same WiFi)

When you start the server, the window shows a **QR code** and a **stable address** like `http://YOUR-PC-NAME.local:4100`.

The easiest way, so you never type an IP again:

1. Make sure the phone is on the **same WiFi** as the computer.
2. Open the phone camera and **scan the QR code** shown in the server window (it points at the stable `.local` address).
3. When it opens, **Add to Home Screen**. From then on, just tap the app icon — it keeps working even when the computer's WiFi address changes, because the `.local` name always points to your PC.

If a particular phone can't open the `.local` address, the window also shows a second QR code with the current WiFi IP that always works right now.

Only the very first time, if other devices can't connect, allow port 4100 through Windows Firewall (the launcher does this automatically):

    netsh advfirewall firewall add rule name="JD Marksheets" dir=in action=allow protocol=TCP localport=4100

## Installing it as an app (Add to Home Screen)

The app is a PWA, so it installs like a real app with its own icon and a fullscreen, no-browser-bar look.

- **Android / Chrome:** open the address, then tap the **Install app** button that appears (or the browser menu → *Install app* / *Add to Home screen*).
- **iPhone / iPad (Safari):** open the address, tap the **Share** button, then **Add to Home Screen**.
- **Windows / desktop Chrome or Edge:** open the address, then use the install icon in the address bar (or the **Install app** button).

Once installed, teachers just tap the icon on their home screen — no need to type the address each time (as long as they're on the school WiFi and the server is running).

## Requirements

Node.js 22.5 or newer (uses the built-in SQLite module, no build tools needed). Check with:

    node --version

## Default login

    Email:    johndewey06@gmail.com
    Password: johndewey2026@

Change the password in Settings after first login. Add teacher accounts from Settings (admin only).

## How it works

Grades 1-3 use the descriptive format: each subject has learning outcomes graded A+ to NG, plus attendance, remarks and signatures. Grades 4-10 use the GPA format: subjects with credit hours, TH and PR grades, auto-computed final grade and GPA, learning skills and work habits, curricular activities, academic and non-academic remarks.

Final grade rule: the TH and PR grade points are averaged and floored to the nearest grade tier (B + A -> 3.2 avg -> B+). GPA is credit-weighted across all graded subjects. Subjects left blank are excluded.

Grade scale: A+ 4.0, A 3.6, B+ 3.2, B 2.8, C+ 2.4, C 2.0, D 1.6, NG 0, NA excluded.

## Roles and permissions

The app has three roles:

- **Administrator** — full access. Creates classes, assigns a grade teacher to each class, manages school settings, edits the curriculum, and can do everything a grade teacher can.
- **Grade Teacher** — the homeroom teacher of one or more classes (a class is a grade + section). For their own classes they add students, create subject-teacher logins and assign which subjects each can mark, enter or edit full reports (all subjects, attendance, remarks), print, and view analytics.
- **Subject Teacher** — created by a grade teacher. Logs in with their own credentials and can only enter marks for the specific subjects they were assigned, in their assigned class. They cannot see other subjects, attendance, remarks, students lists, analytics, or settings.

### Setting it up

1. Admin logs in and opens **Settings → Teacher accounts** to create a Grade Teacher account (name, email, password).
2. Admin opens **Classes**, creates a class (grade + section) and assigns that grade teacher.
3. The grade teacher logs in, opens **Classes → Manage subject teachers**, and adds each subject teacher: name, login email, password, and the subjects they teach. This creates the teacher's login instantly.
4. Subject teachers log in with the credentials the grade teacher gave them and enter marks for only their subjects. When several subject teachers and the grade teacher all contribute to the same student, their entries are merged — nobody overwrites anyone else's subjects.

## Student profiles

On the Students page, click a student's name (or Profile) to open their full record on its own page: personal details, class, grade teacher, guardian and contact info, plus a report-history panel with one card per term showing GPA, attendance, and quick Print/Edit actions.

## Workflow

1. Students: add students per grade/section with guardian, contact, date of birth and admission number. Bulk paste is supported (roll numbers auto-assigned). Filter by grade, section, or search by name. Edit any student in a popup form. Admins can select multiple students and promote them to the next grade or move them to a new section in one action.
2. Marks Entry: pick grade, section, term, load the class, enter marks per student. GPA updates live. Speed helpers: quick-fill chips set every subject (or every outcome) to a grade at once, a TH -> PR button mirrors theory grades to practical, and Copy grades from another term pulls a student's marks from a previous term so you only adjust what changed. Admins can also copy a whole class's grades from one term into another (fill empty only, or overwrite) from the class list.
3. Analytics: pick a grade and term to see reports-entered count, class average / top / lowest GPA, a full class ranking with medals for the top three, per-subject grade-point averages, and attendance percentages. Grades 1-3 (descriptive) show completion and attendance instead of GPA rankings.
4. Reports: a printing hub with one card per grade. Print all reports for a grade, print entered-only, or jump to that grade's analytics. Per student or whole class, use the browser print dialog to print or save as PDF. Each report is exactly two US Letter pages, matching the original school documents.
5. Curriculum: admins can edit subjects, outcomes and credit hours per grade. The seeded curriculum was extracted from the school's existing marksheet documents, including the Nepali outcomes converted to proper Unicode (the originals used legacy Preeti-style encoding). Review the Nepali text in Curriculum > Grades 1-3 and correct any wording before printing real reports.
6. Settings: school info, current term, principal name, teacher accounts, passwords.

## Data

Everything is stored in data/marksheet.db (SQLite). Back it up by copying that file. Delete it to reset the app to first-run state (it reseeds automatically).

## Structure

    server.js       Express API + static hosting + auth
    curriculum.js   Seed curriculum for all grades
    public/         SPA frontend, print stylesheets, PWA manifest and service worker
    data/           SQLite database, created on first run

## PWA

Visiting the site on a phone offers Add to Home Screen. The app shell is cached for fast loads; marks entry still requires the server to be reachable.
