// The master sheet: one Google Sheet listing all devotees, used by every
// form. Two ways to read it:
//  - private (safer): with a Google service account key
//    (GOOGLE_SERVICE_ACCOUNT_JSON), the sheet is shared only with the
//    service account's email as a Viewer;
//  - public link: "Anyone with the link can view", no key needed.
// The tab is the one in the link (#gid=…), so other tabs are never read.

const { parse } = require("csv-parse/sync");
const Setting = require("../models/Setting");
const normalizePhone = require("./normalizePhone");
const googleSheets = require("./googleSheets");
const { sameHeader, headerKey, headerFromStorageKey } = require("./headers");

const SETTING_KEY = "masterSheet";
const CACHE_MS = 60 * 1000;

class MasterSheetError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// --- Settings ---------------------------------------------------------------

const getSettings = async () => {
  const doc = await Setting.findOne({ key: SETTING_KEY }).lean();
  const value = doc?.value || {};
  return {
    url: value.url || "",
    phoneColumn: value.phoneColumn || "",
    nameColumn: value.nameColumn || "",
    // Optional: master columns for the devotee's city, district, address.
    cityColumn: value.cityColumn || "",
    districtColumn: value.districtColumn || "",
    addressColumn: value.addressColumn || ""
  };
};

const saveSettings = async (settings) => {
  await Setting.findOneAndUpdate(
    { key: SETTING_KEY },
    { value: settings },
    { upsert: true }
  );
  cache = null;
};

// --- Reading the sheet ------------------------------------------------------

const exportUrl = ({ spreadsheetId, gid }) =>
  `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv` +
  (gid !== null ? `&gid=${gid}` : "");

const readPublicCsv = async (parsed) => {
  let response;
  try {
    response = await fetch(exportUrl(parsed), { redirect: "follow" });
  } catch {
    throw new MasterSheetError("Could not reach Google Sheets. Try again.", 503);
  }

  const type = response.headers.get("content-type") || "";
  if (response.status === 404) {
    throw new MasterSheetError("Google Sheet not found. Check the link.");
  }
  // A sheet that is not shared publicly answers with Google's sign-in page.
  if (!response.ok || !type.includes("text/csv")) {
    throw new MasterSheetError(
      'Cannot open this sheet. In Google Sheets click Share → General access → ' +
        '"Anyone with the link" (Viewer), then try again.'
    );
  }

  const text = await response.text();
  return parse(text, { relax_column_count: true, skip_empty_lines: false, bom: true });
};

const readWithServiceAccount = async (url) => {
  const sheet = await googleSheets.openSheet(url, { formatted: true });
  return [sheet.headers, ...sheet.dataRows];
};

// Returns { headers, rows: [{ header: value }], byPhone: Map }.
const loadSheet = async (url, phoneColumn) => {
  const parsed = googleSheets.parseSheetUrl(url);
  if (!parsed) throw new MasterSheetError("This is not a valid Google Sheet link.");

  // With a key: read privately. Without: through the public link.
  let table;
  if (googleSheets.isConfigured()) {
    try {
      table = await readWithServiceAccount(url);
    } catch (error) {
      if (/No access/.test(error.message)) {
        throw new MasterSheetError(
          `No access to this sheet. In Google Sheets click Share and add ` +
            `${googleSheets.serviceAccountEmail()} as a Viewer.`
        );
      }
      throw error;
    }
  } else {
    table = await readPublicCsv(parsed);
  }

  const headers = (table[0] || []).map((cell) => String(cell ?? "").trim());
  const rows = [];
  for (const line of table.slice(1)) {
    if (!line.some((cell) => String(cell ?? "").trim())) continue;
    const row = {};
    headers.forEach((header, index) => {
      if (header) row[header] = String(line[index] ?? "").trim();
    });
    rows.push(row);
  }

  const phoneHeader = headers.find((header) => sameHeader(header, phoneColumn));
  const byPhone = new Map();
  if (phoneHeader) {
    for (const row of rows) {
      const phone = normalizePhone(row[phoneHeader]);
      // Several rows can share a number (e.g. a family): use the first.
      if (phone.length >= 10 && !byPhone.has(phone)) byPhone.set(phone, row);
    }
  }

  return { headers: headers.filter(Boolean), rows, byPhone };
};

let cache = null;

// The configured master sheet, cached for a minute. null if none is set.
const getMasterSheet = async () => {
  const settings = await getSettings();
  if (!settings.url) return null;

  const cacheKey = JSON.stringify(settings);
  if (cache && cache.key === cacheKey && cache.expiresAt > Date.now()) {
    return cache.promise;
  }

  const promise = loadSheet(settings.url, settings.phoneColumn).then((sheet) => ({
    ...sheet,
    settings
  }));
  cache = { key: cacheKey, promise, expiresAt: Date.now() + CACHE_MS };
  promise.catch(() => {
    if (cache?.promise === promise) cache = null;
  });
  return promise;
};

// --- Using the data ---------------------------------------------------------

const valueByHeader = (values, header) => {
  const key = headerKey(header);
  for (const [name, value] of Object.entries(values || {})) {
    if (headerKey(name) === key) return value;
  }
  return undefined;
};

// A devotee's known details as { header: value }: what is stored with
// them (imported or registered on a form), with their master sheet row on
// top, so the sheet's current values win.
const knownValues = (sheet, devotee, phone) => {
  const values = {};
  const put = (header, value) => {
    if (value === undefined || value === null || String(value).trim() === "") return;
    for (const name of Object.keys(values)) {
      if (headerKey(name) === headerKey(header)) delete values[name];
    }
    values[header] = value;
  };

  if (devotee) {
    for (const [key, value] of Object.entries(devotee.masterData || {})) {
      put(headerFromStorageKey(key), value);
    }
    put("Name", devotee.name);
    put("City", devotee.city);
    put("District", devotee.district);
    put("Address", devotee.address);
    put("Mobile Number", devotee.normalizedPhone);
  }

  const row = sheet?.byPhone.get(phone);
  if (row) {
    for (const [header, value] of Object.entries(row)) put(header, value);
    // "Name", "City", … also work for the sheet's own columns for them.
    put("Name", valueByHeader(row, sheet.settings.nameColumn));
    put("City", valueByHeader(row, sheet.settings.cityColumn || "City"));
    put("District", valueByHeader(row, sheet.settings.districtColumn || "District"));
    put("Address", valueByHeader(row, sheet.settings.addressColumn || "Address"));
  }
  return values;
};

// Turns a stored text value into an answer the question accepts.
const toAnswer = (field, raw) => {
  const text = String(raw ?? "").trim();
  if (!text) return undefined;

  const options = field.options || [];
  const pick = (value) =>
    options.find((option) => headerKey(option) === headerKey(value));

  switch (field.type) {
    case "select":
    case "radio":
      return options.length ? pick(text) : text;
    case "checkbox": {
      if (!options.length) {
        return /^(yes|y|true|1|✓|✔)$/i.test(text) ? true : undefined;
      }
      const picked = text.split(/\s*[,;]\s*/).map(pick).filter(Boolean);
      return picked.length ? picked : undefined;
    }
    case "number": {
      const number = Number(text.replace(/,/g, ""));
      return Number.isFinite(number) ? number : undefined;
    }
    case "email":
      return /^\S+@\S+\.\S+$/.test(text) ? text : undefined;
    case "date": {
      let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
      m = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); // dd/mm/yyyy
      if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
      return undefined;
    }
    default:
      return text;
  }
};

// Which master column fills a question: the one chosen in the form
// builder, else a column with the same name as the question.
const columnForField = (field, headers) => {
  if (field.masterColumn === "__none__") return null;
  if (field.masterColumn) return field.masterColumn;
  return headers.find((header) => sameHeader(header, field.label)) || null;
};

// { fieldId: answer } for the questions the known details can answer.
const prefillAnswers = (form, headers, values) => {
  const answers = {};
  for (const field of form.fields) {
    const column = columnForField(field, headers);
    if (!column) continue;
    const answer = toAnswer(field, valueByHeader(values, column));
    if (answer !== undefined) answers[field.fieldId] = answer;
  }
  return answers;
};

// The questions a new devotee answers to register: every master column
// except the mobile number (they typed it already).
const registrationFields = (sheet) =>
  sheet.headers
    .filter((header) => !sameHeader(header, sheet.settings.phoneColumn))
    .map((header) => ({
      header,
      required: sameHeader(header, sheet.settings.nameColumn)
    }));

// Forget the cached copy (e.g. after the website added rows).
const clearCache = () => {
  cache = null;
};

module.exports = {
  MasterSheetError,
  clearCache,
  getSettings,
  saveSettings,
  loadSheet,
  getMasterSheet,
  knownValues,
  valueByHeader,
  prefillAnswers,
  registrationFields
};
