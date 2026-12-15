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

## Optional: load sample data

```
cd backend
node scripts/importSample.js
```
Or upload `backend/import-data/sample-devotees.csv` on the **Master Data Import** page.

## Troubleshooting

- **"MongoDB connection failed … IP that isn't whitelisted"**: your IP address isn't allowed in MongoDB Atlas (Security → Network Access). Ask the owner to add it.
- **Dashboard says "Unable to load forms"**: the backend isn't running on port 5000.
