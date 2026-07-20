JD Marksheets - Android companion with real notifications
=========================================================

What it does
------------
Wraps the school web app in a native shell and checks the school server
every 15 minutes in the background. When a new notice, homework, or
attendance alert arrives for the signed-in account, a real Android
notification appears even if the app is closed. Tapping it opens the Inbox.

How it works
------------
1. Open the app and sign in once. The web app hands its login token to
   the shell (AndroidBridge), which stores it.
2. A background job (WorkManager, every 15 min, survives reboot) calls
   GET /api/notifications with that token and compares the newest id
   against the last one it notified about.
3. New items -> system notification with the newest title and a count.
   Signing out in the app clears the stored token and stops alerts.

Requirements
------------
- Phone on the same WiFi as the school server (default http://salon.local:4100;
  the shell remembers whatever address you sign in from).
- Server running jd-marksheet v63 or newer (contains the AndroidBridge hooks).

Build
-----
Open this folder in Android Studio -> let Gradle sync -> Build > Build APK.
To update the previously installed wrapper, sign with the same keystore
you used before (same applicationId com.johndewey.marksheets).

Notes
-----
- Android limits background jobs to a 15-minute minimum interval.
- Notifications need the permission prompt accepted on Android 13+.
- iPhones cannot get closed-app notifications from a local-WiFi web app;
  that requires HTTPS hosting (web push) or a native iOS app.
