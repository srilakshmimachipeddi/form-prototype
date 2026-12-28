// Copies devotees who register on a form into the master tab itself: a
// new row at the bottom, highlighted, with "Website" in the Source column,
// so the team can see and check them. Needs the Google key and Editor
// access. Only adds rows; never changes or deletes existing ones.

const Devotee = require("../models/Devotee");
const googleSheets = require("./googleSheets");
const master = require("./masterSheet");
const { registrationFieldList } = require("./registrationFields");
const { storageKey, sameHeader } = require("./headers");

// Light yellow, so new rows stand out until the team clears the colour.
const HIGHLIGHT = { red: 1, green: 0.95, blue: 0.6 };
const SOURCE_VALUE = "Website";

// The master tab, or null when copying is not possible.
const registrationsTab = async () => {
  const settings = await master.getSettings();
  if (!googleSheets.parseSheetUrl(settings.url) || !googleSheets.isConfigured()) {
    return null;
  }
  return { url: settings.url, settings };
};

// One row in the master tab's own columns.
const buildRecord = (devotee, fields, settings, headers = []) => {
  const record = {
    [settings.phoneColumn || "Mobile Number"]: devotee.normalizedPhone,
    [settings.nameColumn || "Name"]: devotee.name,
    Timestamp: new Date(devotee.createdAt || Date.now()).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata"
    }),
    Source: SOURCE_VALUE
  };

  for (const field of fields || []) {
    if (field.core === "name") continue;
    if (sameHeader(field.header, settings.phoneColumn)) continue;
    if (sameHeader(field.header, settings.nameColumn)) continue;
    const value = field.core
      ? devotee[field.core]
      : devotee.masterData?.[storageKey(field.header)];
    if (!value) continue;
    // City, District, Address go into the master columns chosen for them.
    const column = field.core && settings[`${field.core}Column`];
    record[column || field.header] = value;
  }

  // Profile details from any registration form, when the column is chosen.
  for (const core of ["city", "district", "address"]) {
    const column = settings[`${core}Column`];
    if (!column || !devotee[core]) continue;
    if (!headers.some((header) => sameHeader(header, column))) continue;
    if (!Object.keys(record).some((header) => sameHeader(header, column))) {
      record[column] = devotee[core];
    }
  }
  return record;
};

const markAll = (devotees, status, error = "") =>
  Devotee.updateMany(
    { _id: { $in: devotees.map((item) => item._id) } },
    { sheetSync: { status, error } }
  );

// Adds the given devotees to the master tab. Returns how many were added.
const copyRegistrations = async (devotees) => {
  if (devotees.length === 0) return 0;
  const tab = await registrationsTab();
  if (!tab) return 0;

  try {
    const sheet = await googleSheets.openSheet(tab.url, { formatted: true });
    const fields = await registrationFieldList({
      headers: sheet.headers.filter(Boolean),
      settings: tab.settings
    });

    // Never add a number that is already in the master tab.
    const already = googleSheets.phonesInSheet(sheet, tab.settings.phoneColumn);
    const toAdd = devotees.filter((item) => !already.has(item.normalizedPhone));

    const written = await googleSheets.appendRecords(
      sheet,
      toAdd.map((item) => buildRecord(item, fields, tab.settings, sheet.headers))
    );
    await markAll(devotees, "sent");
    master.clearCache();

    if (written) {
      try {
        await googleSheets.highlightRows(sheet, written.firstRow, written.lastRow, HIGHLIGHT);
      } catch (error) {
        console.error("Highlighting new registrations failed:", error.message);
      }
    }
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
    console.error("Copy to the master tab failed:", error.message);
  }
};

const pendingRegistrations = () =>
  Devotee.find({ source: "website", "sheetSync.status": { $ne: "sent" } }).sort({ createdAt: 1 });

module.exports = {
  registrationsTab,
  copyRegistrations,
  copyNewRegistration,
  pendingRegistrations
};
