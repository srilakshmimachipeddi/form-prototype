// Google Sheets access through a Google Cloud "service account".
//
// Setup (once): put the service account's JSON key in the
// GOOGLE_SERVICE_ACCOUNT_JSON environment variable (the JSON itself, or the
// same text base64-encoded). Then share each Google Sheet with the service
// account's email address as an Editor.

const crypto = require("crypto");
const normalizePhone = require("./normalizePhone");

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

class SheetError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

let cachedCredentials;

const getCredentials = () => {
  if (cachedCredentials !== undefined) return cachedCredentials;

  const raw = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "").trim();
  cachedCredentials = null;
  if (!raw) return null;

  try {
    const text = raw.startsWith("{")
      ? raw
      : Buffer.from(raw, "base64").toString("utf8");
    const json = JSON.parse(text);

    if (json.client_email && json.private_key) {
      cachedCredentials = {
        email: json.client_email,
        // Keys pasted into some dashboards keep "\n" as two characters.
        privateKey: json.private_key.replace(/\\n/g, "\n")
      };
    } else {
      console.error("GOOGLE_SERVICE_ACCOUNT_JSON has no client_email/private_key");
    }
  } catch (error) {
    console.error("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON:", error.message);
  }

  return cachedCredentials;
};

const isConfigured = () => Boolean(getCredentials());
const serviceAccountEmail = () => getCredentials()?.email || null;

const requireCredentials = () => {
  const credentials = getCredentials();
  if (!credentials) {
    throw new SheetError(
      "Google Sheets is not set up on the server " +
        "(GOOGLE_SERVICE_ACCOUNT_JSON is missing).",
      503
    );
  }
  return credentials;
};

// --- Access token (signed JWT exchanged for a 1-hour token) ---------------

let cachedToken = null;

const base64url = (value) =>
  Buffer.from(value)
    .toString("base64")
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

const getAccessToken = async () => {
  const credentials = requireCredentials();

  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: credentials.email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600
    })
  );

  let signature;
  try {
    signature = crypto
      .createSign("RSA-SHA256")
      .update(`${header}.${claims}`)
      .sign(credentials.privateKey, "base64")
      .replace(/=+$/, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  } catch (error) {
    throw new SheetError("The Google service account key is not valid.", 503);
  }

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    console.error("Google token error:", response.status, data.error, data.error_description);
    throw new SheetError(
      "Google rejected the service account key. Check GOOGLE_SERVICE_ACCOUNT_JSON.",
      503
    );
  }

  cachedToken = {
    value: data.access_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000
  };
  return cachedToken.value;
};

const sheetsRequest = async (path, options = {}) => {
  const token = await getAccessToken();
  const send = () =>
    fetch(`${SHEETS_API}/${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });

  let response = await send();
  if (response.status === 429) {
    // Per-minute quota: wait a moment and try once more.
    await new Promise((resolve) => setTimeout(resolve, 2000));
    response = await send();
  }

  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;

  if (response.status === 403) {
    throw new SheetError(
      `No access to this Google Sheet. Share it with ${serviceAccountEmail()} as an Editor.`
    );
  }
  if (response.status === 404) {
    throw new SheetError("Google Sheet not found. Check the link.");
  }
  if (response.status === 429) {
    throw new SheetError("Google Sheets is busy. Please try again in a minute.", 503);
  }

  console.error("Google Sheets error:", response.status, data.error?.message);
  throw new SheetError(
    data.error?.message || "Google Sheets request failed.",
    response.status >= 500 ? 503 : 400
  );
};

// --- Sheets -----------------------------------------------------------------

// Accepts a full link (…/spreadsheets/d/<id>/edit#gid=<tab>) or a bare id.
const parseSheetUrl = (url) => {
  const text = String(url || "").trim();
  if (!text) return null;

  const idMatch = text.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  const spreadsheetId = idMatch
    ? idMatch[1]
    : /^[a-zA-Z0-9-_]{20,}$/.test(text)
      ? text
      : null;

  if (!spreadsheetId) return null;

  const gidMatch = text.match(/[#&?]gid=(\d+)/);
  return { spreadsheetId, gid: gidMatch ? Number(gidMatch[1]) : null };
};

const quoteTab = (title) => `'${String(title).replace(/'/g, "''")}'`;

// The tab named by the link's gid, or the first tab. Cached for a few
// minutes: every check and submission needs it.
const tabCache = new Map();
const TAB_CACHE_MS = 10 * 60 * 1000;

const resolveTab = async (spreadsheetId, gid) => {
  const key = `${spreadsheetId}:${gid}`;
  const cached = tabCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const data = await sheetsRequest(
    `${spreadsheetId}?fields=properties.title,sheets.properties(sheetId,title)`
  );

  const tabs = (data.sheets || []).map((sheet) => sheet.properties);
  const tab =
    (gid !== null && tabs.find((item) => item.sheetId === gid)) || tabs[0];

  if (!tab) throw new SheetError("This Google Sheet has no tabs.");

  const value = {
    spreadsheetTitle: data.properties?.title || "",
    tabTitle: tab.title,
    sheetId: tab.sheetId
  };
  tabCache.set(key, { value, expiresAt: Date.now() + TAB_CACHE_MS });
  return value;
};

// Link to one tab of a spreadsheet.
const tabUrl = (spreadsheetId, gid) =>
  `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit#gid=${gid}`;

// Tab names may not contain [ ] * ? : / \ and are at most 100 characters.
const cleanTabTitle = (title) =>
  String(title || "")
    .replace(/[[\]*?:/\\]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90) || "Sheet";

const listTabs = async (spreadsheetId) => {
  const data = await sheetsRequest(
    `${spreadsheetId}?fields=sheets.properties(sheetId,title)`
  );
  return (data.sheets || []).map((sheet) => sheet.properties);
};

const addTab = async (spreadsheetId, title) => {
  const data = await sheetsRequest(`${spreadsheetId}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] })
  });
  return data.replies?.[0]?.addSheet?.properties?.sheetId;
};

// The tab with this name (created if missing). Returns { gid, url, title }.
const ensureTab = async (spreadsheetId, title) => {
  const clean = cleanTabTitle(title);
  const tabs = await listTabs(spreadsheetId);
  const found = tabs.find(
    (tab) => tab.title.trim().toLowerCase() === clean.toLowerCase()
  );
  const gid = found ? found.sheetId : await addTab(spreadsheetId, clean);
  return { gid, title: found ? found.title : clean, url: tabUrl(spreadsheetId, gid) };
};

// A new tab whose name is not taken yet: "Name", "Name (2)", …
const createUniqueTab = async (spreadsheetId, title) => {
  const clean = cleanTabTitle(title);
  const taken = new Set(
    (await listTabs(spreadsheetId)).map((tab) => tab.title.trim().toLowerCase())
  );
  let name = clean;
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${clean} (${n})`;
  const gid = await addTab(spreadsheetId, name);
  return { gid, title: name, url: tabUrl(spreadsheetId, gid) };
};

const sameHeader = (a, b) =>
  String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

// Reads the form's sheet once: tab, header row (row 1) and data rows.
// `formatted`: cells as shown in the sheet (dates as text) instead of
// raw values (dates as day numbers).
const openSheet = async (sheetUrl, { formatted = false } = {}) => {
  const parsed = parseSheetUrl(sheetUrl);
  if (!parsed) throw new SheetError("This is not a valid Google Sheet link.");

  const { spreadsheetTitle, tabTitle, sheetId } = await resolveTab(
    parsed.spreadsheetId,
    parsed.gid
  );

  let data;
  try {
    data = await sheetsRequest(
      `${parsed.spreadsheetId}/values/${encodeURIComponent(quoteTab(tabTitle))}` +
        `?valueRenderOption=${formatted ? "FORMATTED_VALUE" : "UNFORMATTED_VALUE"}`
    );
  } catch (error) {
    // The tab may have been renamed since it was cached.
    tabCache.delete(`${parsed.spreadsheetId}:${parsed.gid}`);
    throw error;
  }

  const rows = data.values || [];
  return {
    spreadsheetId: parsed.spreadsheetId,
    spreadsheetTitle,
    tabTitle,
    sheetId,
    headers: (rows[0] || []).map((cell) => String(cell ?? "").trim()),
    dataRows: rows.slice(1)
  };
};

const columnIndex = (sheet, header) =>
  sheet.headers.findIndex((item) => sameHeader(item, header));

// Summary for the admin "Check sheet" button and for saving a form.
const describeSheet = (sheet, phoneColumn) => ({
  spreadsheetTitle: sheet.spreadsheetTitle,
  tabTitle: sheet.tabTitle,
  headers: sheet.headers.filter(Boolean),
  dataRows: sheet.dataRows.length,
  phoneColumnFound: columnIndex(sheet, phoneColumn) !== -1
});

// Normalised phone numbers in the sheet's mobile number column. A sheet
// without that column (e.g. a new, empty one) has none yet.
const phonesInSheet = (sheet, phoneColumn) => {
  const index = columnIndex(sheet, phoneColumn);
  const phones = new Set();
  if (index === -1) return phones;

  for (const row of sheet.dataRows) {
    const phone = normalizePhone(row[index]);
    if (phone) phones.add(phone);
  }
  return phones;
};

// Adds rows to an opened sheet. Each record maps header → value. Headers
// the sheet lacks are added after its last column, so existing columns
// keep their place (e.g. a sheet that came from a Google Form).
const appendRecords = async (sheet, records) => {
  if (records.length === 0) return;

  const headers = [...sheet.headers];
  const headerCount = headers.length;

  const rows = records.map((record) => {
    const row = [];
    for (const [header, value] of Object.entries(record)) {
      let index = headers.findIndex((item) => sameHeader(item, header));
      if (index === -1) {
        headers.push(header);
        index = headers.length - 1;
      }
      row[index] = value;
    }
    return row;
  });

  const range = (suffix) =>
    encodeURIComponent(`${quoteTab(sheet.tabTitle)}!${suffix}`);

  if (headers.length !== headerCount) {
    await sheetsRequest(
      `${sheet.spreadsheetId}/values/${range("1:1")}?valueInputOption=RAW`,
      { method: "PUT", body: JSON.stringify({ values: [headers] }) }
    );
    sheet.headers = headers;
  }

  const result = await sheetsRequest(
    `${sheet.spreadsheetId}/values/${range("A1")}:append` +
      "?valueInputOption=RAW&insertDataOption=INSERT_ROWS",
    {
      method: "POST",
      body: JSON.stringify({
        values: rows.map((row) =>
          Array.from({ length: headers.length }, (_, i) => row[i] ?? "")
        )
      })
    }
  );

  // Which rows were written, e.g. "'Master Data'!A409:BA410" → 409–410.
  const match = String(result.updates?.updatedRange || "").match(
    /!\$?[A-Z]+\$?(\d+)(?::\$?[A-Z]+\$?(\d+))?$/
  );
  return match
    ? { firstRow: Number(match[1]), lastRow: Number(match[2] || match[1]) }
    : null;
};

// Colours whole rows (1-based, inclusive), e.g. to mark new registrations.
const highlightRows = async (sheet, firstRow, lastRow, color) => {
  if (sheet.sheetId === undefined || !firstRow) return;
  await sheetsRequest(`${sheet.spreadsheetId}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      requests: [
        {
          repeatCell: {
            range: {
              sheetId: sheet.sheetId,
              startRowIndex: firstRow - 1,
              endRowIndex: lastRow
            },
            cell: { userEnteredFormat: { backgroundColor: color } },
            fields: "userEnteredFormat.backgroundColor"
          }
        }
      ]
    })
  });
};

module.exports = {
  SheetError,
  isConfigured,
  serviceAccountEmail,
  parseSheetUrl,
  openSheet,
  describeSheet,
  phonesInSheet,
  appendRecords,
  highlightRows,
  cleanTabTitle,
  tabUrl,
  ensureTab,
  createUniqueTab
};
