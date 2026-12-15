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

Open `backend/.env` and paste the connection string into `MONGO_URI`.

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

## Optional: load sample data

```
cd backend
node scripts/importSample.js
```
Or upload `backend/import-data/sample-devotees.csv` on the **Master Data Import** page.

## Troubleshooting

- **"MongoDB connection failed … IP that isn't whitelisted"**: your IP address isn't allowed in MongoDB Atlas (Security → Network Access). Ask the owner to add it.
- **Dashboard says "Unable to load forms"**: the backend isn't running on port 5000.
