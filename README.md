# HKV Platform Prototype

A devotee management prototype with two parts:

- **backend/**: Node.js + Express API with MongoDB (devotees, dynamic forms, CSV import).
- **admin/**: React + Vite admin dashboard ("AIKYA VIDYA Management Portal").

## Requirements

- Node.js 20 or newer
- The MongoDB connection string (ask the project owner)

## Setup

```
git clone <repo-url>
cd hkv-platform-prototype

cd backend
npm install
cp .env.example .env      # on Windows PowerShell: copy .env.example .env
```

Open `backend/.env`. Paste the connection string into `MONGO_URI`, and set `ADMIN_PASSWORD`.

## Admin login

The admin dashboard asks for a password: the shared `ADMIN_PASSWORD` set on the backend.
- Locally, it's in `backend/.env`. On Render, it's under the service's **Environment** settings.
- If `ADMIN_PASSWORD` isn't set, admin pages and APIs stay locked.
- A login lasts 7 days on that device. **Log out** in the sidebar ends it.
- Changing the password logs everyone out.
- After 10 wrong attempts, logins from that device are blocked for 15 minutes.
- The public form pages (`/form/...`) never need a login.

```
cd ../admin
npm install
```

## Run

Use two terminals.

**Backend** (http://localhost:5000):
```
cd backend
npm run dev
```
You should see `MongoDB connected successfully!` and `Server running on http://localhost:5000`.

**Admin dashboard** (http://localhost:5173):
```
cd admin
npm run dev
```
Open the address Vite prints. The dashboard expects the backend at `http://localhost:5000`.

## Sharing a form with devotees

1. Create a form in the dashboard and click **Publish**.
2. Click **Copy link** next to the form. The link looks like `http://localhost:5173/form/FORM-...`.
3. A devotee who opens the link enters their phone number:
   - **Registered devotee:** goes straight to the form.
   - **New devotee:** registers (name required; city, district and address optional), then fills in the form.
   - **Already responded:** sees "You've already responded". Each devotee can respond to a form once.
4. Closing the form stops the link from accepting responses.

Links only work for other people once the app is hosted online. On `localhost` they open only on your own computer.
If the backend is hosted somewhere else, set `VITE_API_URL` (for example in `admin/.env`) to its `/api` address.

## Master sheet (Google Sheet of all devotees)

One Google Sheet can serve as the master list of devotees for every form. No Google key is needed.

1. In Google Sheets, click **Share → General access → Anyone with the link** (Viewer). Anyone who has the link can see the sheet, so share the link only with the admin team.
2. In the dashboard, go to **Master Data Import → Google master sheet**. Paste the link, click **Check sheet**, choose the **Mobile number** and **Name** columns, and click **Save**.

How forms use it:

- **Known devotee:** the number is in the master sheet, or already in the website. Questions that match a master-sheet column are filled in automatically, and the devotee answers only the new questions. In the form builder, each question has a **Fill from master sheet** choice:
  - **Automatic:** uses the column with the same name as the question.
  - **A specific column:** uses the column you pick.
  - **Don't fill:** the devotee always answers it.
- **New devotee:** they see "We couldn't find your mobile number … Register here", with one box per master-sheet column. After registering, they go back to the mobile-number step. When they continue, their details are filled in.
- **Already submitted this form:** "The registration is already done for mobile number …".

Without a key, new registrations and answers are saved only in the website's database, because a public link is read-only. Changes made in the sheet show up within a minute.

### Keeping the master sheet private, with registrations and answers in Google Sheets (recommended)

With a public link, anyone who gets the link can see every tab. With the Google key, the sheet stays private, and the website also *adds* rows to it:

- **New registrations** are added at the bottom of the master tab, **highlighted in yellow**, with `Website` in the **Source** column. The team can check them and clear the colour. Numbers already in the tab are never added twice.
- **Form answers** go to a tab for each form, named after the form (for example, "Vrindavan Trip Registration"). The tab is made in the master spreadsheet when the form is published. Forms published before the sheet was connected get their tab, with their earlier answers, when the sheet is saved or the server restarts.

On the Master Data page you can also choose the **City**, **District** and **Address** columns (optional). Then a new devotee's city, district and address go into those columns of the master tab.

The website only adds rows. It never changes or deletes anything already in the sheet. Everything is also kept in the website's own database, which handles one response per person and stays fast.

Setup:

1. Create the service account key: follow steps 1–4 of "One-time setup" under "Saving responses to a Google Sheet" below.
2. On Render, open hkv-backend → **Environment** (or go straight to `https://dashboard.render.com/web/<service-id>/env`), and add `GOOGLE_SERVICE_ACCOUNT_JSON` with the key file's contents. Then click **Manual Deploy**.
3. In Google Sheets, click **Share** and add the service account's email (shown on the Master Data page) as an **Editor**. Keep **General access** set to **Restricted**.
4. Open the master data tab, and copy the link from the address bar (it ends in `#gid=…`). Paste it on the Master Data page, click **Check sheet**, choose the columns, and save. Only that tab is read.

## New devotee registration (columns from imported master data)

Without a Google master sheet, go to **Master Data Import → New devotee registration** and tick the columns a new devotee should fill in when their mobile number isn't found. Name is always asked, and you can mark any ticked column as **Required**. The mobile number comes from what they typed.

What a devotee enters here also fills matching questions in every form. The same goes for the columns of devotees imported from the CSV. If nothing is ticked, new devotees get the short registration (name, city, district, address). When a Google master sheet is set, the ticks apply to its columns too. If nothing is ticked, a new devotee fills in all of its columns.

## Saving responses to a Google Sheet (optional, needs a Google key)

With the key and a master sheet, every published form has its own tab in the master spreadsheet. Then:

- Every response is added to the form's tab as a new row.
- When a devotee enters a mobile number that is already in the form's tab (or has already submitted the form), they see "The registration is already done for mobile number …". Otherwise they register and fill the form.

### One-time setup (Google service account)

1. Open https://console.cloud.google.com, and create a project (or pick one).
2. Go to **APIs & Services → Library**, search for **Google Sheets API**, and click **Enable**.
3. Go to **APIs & Services → Credentials → Create credentials → Service account**. Give it a name (e.g. `hkv-forms`), then click **Done**.
4. Open the service account, then go to **Keys → Add key → Create new key → JSON**. A `.json` file downloads.
5. Put the file's contents in the backend environment variable `GOOGLE_SERVICE_ACCOUNT_JSON`. Either paste the JSON on one line, or paste it base64-encoded:
   - **Render:** hkv-backend → **Environment** → add the variable, then redeploy.
   - **Local:** add it to `backend/.env`.

Keep this key private, like the database password. Never commit it.

### Where answers go

Each published form writes to its own tab in the master spreadsheet (see above). The service account needs **Editor** access to the spreadsheet. The **Submissions** page links to the form's tab.

An empty tab gets its headers with the first response. Columns already in the tab keep their place, and missing ones are added at the end.

If Google can't be reached, the response is still saved. **Submissions** then shows how many responses aren't in the sheet yet, with a **Send to sheet** button.

## Optional: load sample data

```
cd backend
node scripts/importSample.js
```
Or upload `backend/import-data/sample-devotees.csv` on the **Master Data Import** page.

## Troubleshooting

- **"MongoDB connection failed … IP that isn't whitelisted"**: your IP address isn't allowed in MongoDB Atlas (Security → Network Access). Ask the owner to add it.
- **Dashboard says "Unable to load forms"**: the backend isn't running on port 5000.
