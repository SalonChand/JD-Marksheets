# JD Marksheets - Cloud Deployment (Aiven MySQL + Render + Vercel)

The app is now a MySQL app. It runs anywhere with a MySQL database.
This guide puts the database on Aiven, the server on Render, and the
website on Vercel. Total time ~30-40 min. Free tiers are enough.

Order matters: Aiven first (need its credentials), then Render, then Vercel.

--------------------------------------------------------------------
## 1. Aiven - MySQL database
--------------------------------------------------------------------
1. Sign up at https://aiven.io  ->  Create service  ->  MySQL.
2. Pick the Free plan, any cloud/region near Nepal (e.g. Google - Mumbai),
   name it (e.g. jd-marksheets-db), Create.
3. Wait until status is "Running".
4. Open the service. Under "Connection information" copy these:
      Host        -> DB_HOST
      Port        -> DB_PORT
      User        -> DB_USER      (usually avnadmin)
      Password    -> DB_PASSWORD
      Database    -> DB_NAME      (usually defaultdb)
   Aiven requires SSL, so DB_SSL = 1.
5. Nothing else to do here - the app creates its own tables on first run.

--------------------------------------------------------------------
## 2. Render - the server (API + it also serves the site)
--------------------------------------------------------------------
1. Push this repo to GitHub (already done: SalonChand/JD-Marksheets).
2. Render.com -> New -> Web Service -> connect the repo.
3. Settings:
      Runtime:        Node
      Build command:  npm install
      Start command:  node server.js
      Instance type:  Free
4. Add Environment Variables (from Aiven, step 1.4):
      DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME
      DB_SSL = 1
      CORS_ORIGIN = *          (tighten later to your Vercel URL)
   (Render sets PORT automatically - do not override it.)
5. Create Web Service. Watch the log; you want:
      "John Dewey Marksheets is running"
6. Test: open  https://YOUR-SERVICE.onrender.com  - the login page loads.
   Log in with  johndewey06@gmail.com / johndewey2026@  and CHANGE the password.

   NOTE: Render's free tier sleeps after 15 min idle; the first request
   after that takes ~30-50s to wake. Fine for a school; paid tier removes it.

At this point you already have a working public app on the Render URL.
Vercel (step 3) is optional and only adds a nicer domain + faster static
files. If you want to keep it simple, STOP HERE and give people the
Render URL.

--------------------------------------------------------------------
## 3. Vercel - the website (optional, nicer/faster frontend)
--------------------------------------------------------------------
This serves the static files from /public and forwards /api calls to
Render, so the browser still sees one address (service worker + install
keep working, no CORS issues).

1. Edit vercel.json in this repo: change the destination URL to your
   real Render URL:
      "destination": "https://YOUR-SERVICE.onrender.com/api/$1"
   Commit and push.
2. Vercel.com -> Add New -> Project -> import the repo.
3. Settings:
      Framework Preset: Other
      Build command:    (leave empty)
      Output directory: public
4. Deploy. Open the Vercel URL - login page loads, and it talks to
   Render under the hood.
5. (Recommended) Back in Render, set CORS_ORIGIN to your Vercel URL
   for tidiness (the rewrite makes it same-origin anyway).

--------------------------------------------------------------------
## 4. Point the Android app at the cloud
--------------------------------------------------------------------
No rebuild needed. Open the app -> on the connect screen enter the new
address (the Render URL, or your Vercel URL), without http:// is fine.
Notifications keep working (the app polls /api/notifications there).

--------------------------------------------------------------------
## 5. Everyday
--------------------------------------------------------------------
- Data lives in Aiven and persists across deploys (unlike the old laptop DB).
- To update the app: push to GitHub; Render and Vercel redeploy automatically.
- The old laptop/Windows auto-start is no longer needed once you are on cloud,
  but it still works if you ever want a local copy.

--------------------------------------------------------------------
## Environment variables reference
--------------------------------------------------------------------
DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME  - from Aiven
DB_SSL=1                                          - required by Aiven
CORS_ORIGIN                                       - your frontend URL, or *
PORT                                              - set by Render automatically
