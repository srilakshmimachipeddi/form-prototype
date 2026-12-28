// Copies devotees who register on a form into the master spreadsheet's
// "New Registrations" tab, so the team sees them in Google Sheets.
// Needs the Google key and Editor access to the spreadsheet. Only adds
// rows; never changes or deletes anything in the sheet.

const Devotee = require("../models/Devotee");
const googleSheets = require("./googleSheets");
const master = require("./masterSheet");
const { registrationFieldList } = require("./registrationFields");
const { storageKey, sameHeader } = require("./headers");

const TAB_TITLE = "New Registrations";

// The master spreadsheet and its "New Registrations" tab, or null when
// copying is not possible (no master sheet or no Google key).
let tabCache = null;
const registrationsTab = async () => {
  const settings = await master.getSettings();
  const parsed = googleSheets.parseSheetUrl(settings.url);
  if (!parsed || !googleSheets.isConfigured()) return null;

  if (tabCache?.spreadsheetId === parsed.spreadsheetId && tabCache.expiresAt > Date.now()) {
    return tabCache.value;
  }
  const tab = await googleSheets.ensureTab(parsed.spreadsheetId, TAB_TITLE);
  const value = { ...tab, settings };
  tabCache = { spreadsheetId: parsed.spreadsheetId, value, expiresAt: Date.now() + 10 * 60 * 1000 };
  return value;
};

// One row, using the master tab's own column names where they exist, so
// the row can be copied into the master tab as it is.
const buildRecord = (devotee, fields, settings) => {
  const record = {
    Timestamp: new Date(devotee.createdAt || Date.now()).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata"
    }),
    [settings.phoneColumn || "Mobile Number"]: devotee.normalizedPhone,
    [settings.nameColumn || "Name"]: devotee.name
  };

  for (const field of fields || []) {
    if (field.core === "name") continue;
    if (sameHeader(field.header, settings.phoneColumn)) continue;
    if (sameHeader(field.header, settings.nameColumn)) continue;
    record[field.header] = field.core
      ? devotee[field.core] || ""
      : devotee.masterData?.[storageKey(field.header)] || "";
  }

  record["Devotee ID"] = devotee.devoteeId;
  return record;
};

const markAll = (devotees, status, error = "") =>
  Devotee.updateMany(
    { _id: { $in: devotees.map((item) => item._id) } },
    { sheetSync: { status, error } }
  );

// Adds the given devotees as rows. Returns how many were added.
const copyRegistrations = async (devotees) => {
  if (devotees.length === 0) return 0;
  const tab = await registrationsTab();
  if (!tab) return 0;

  try {
    let sheet = null;
    try {
      sheet = await master.getMasterSheet();
    } catch {
      // Master tab unreadable: still copy, with the chosen columns only.
    }
    const fields = await registrationFieldList(sheet);
    const opened = await googleSheets.openSheet(tab.url);

    // Never add someone who is already in the tab.
    const already = googleSheets.phonesInSheet(opened, tab.settings.phoneColumn || "Mobile Number");
    const toAdd = devotees.filter((item) => !already.has(item.normalizedPhone));

    await googleSheets.appendRecords(
      opened,
      toAdd.map((item) => buildRecord(item, fields, tab.settings))
    );
    await markAll(devotees, "sent");
    return toAdd.length;
  } catch (error) {
    await markAll(devotees, "failed", error.message);
    throw error;
  }
};

// Right after a devotee registers. Never fails the registration.
const copyNewRegistration = async (devotee) => {
  try {
    await copyRegistrations([devotee]);
  } catch (error) {
    console.error("Copy to New Registrations failed:", error.message);
  }
};

const pendingRegistrations = () =>
  Devotee.find({ source: "website", "sheetSync.status": { $ne: "sent" } }).sort({ createdAt: 1 });

module.exports = {
  TAB_TITLE,
  registrationsTab,
  copyRegistrations,
  copyNewRegistration,
  pendingRegistrations
};
