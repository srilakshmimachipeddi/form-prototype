const master = require("../utils/masterSheet");
const registration = require("../utils/registrationFields");
const googleSheets = require("../utils/googleSheets");
const copies = require("../utils/registrationCopies");

// Where new registrations are copied, and how many are not there yet.
const registrationsStatus = async () => {
  if (!googleSheets.isConfigured()) return null;
  const pending = await copies.pendingRegistrations().countDocuments();
  try {
    const tab = await copies.registrationsTab();
    return tab ? { tabUrl: tab.url, tabTitle: tab.title, pending } : null;
  } catch (error) {
    return { pending, error: error.message };
  }
};

// How the sheet is read: privately with the Google key, or by public link.
const access = () => ({
  privateAccess: googleSheets.isConfigured(),
  serviceAccountEmail: googleSheets.serviceAccountEmail()
});
const { sameHeader } = require("../utils/headers");

const errorResponse = (res, error, fallback) => {
  if (error instanceof master.MasterSheetError || error.status) {
    return res.status(error.status || 400).json({
      success: false,
      message: error.message
    });
  }
  console.error(fallback, error);
  return res.status(500).json({ success: false, message: fallback });
};

const summary = (sheet) => ({
  headers: sheet.headers,
  rows: sheet.rows.length,
  numbers: sheet.byPhone.size
});

// Admin: current master sheet and what it contains.
const getMasterSheetSettings = async (req, res) => {
  try {
    const settings = await master.getSettings();
    if (!settings.url) {
      return res.status(200).json({ success: true, settings, sheet: null, ...access() });
    }

    try {
      const sheet = await master.getMasterSheet();
      return res.status(200).json({
        success: true,
        settings,
        sheet: summary(sheet),
        registrations: await registrationsStatus(),
        ...access()
      });
    } catch (error) {
      return res.status(200).json({
        success: true,
        settings,
        sheet: null,
        error: error.message,
        ...access()
      });
    }
  } catch (error) {
    return errorResponse(res, error, "Unable to load the master sheet settings");
  }
};

// Admin: open a sheet link and list its columns (before saving).
const checkMasterSheet = async (req, res) => {
  try {
    const sheet = await master.loadSheet(String(req.body.url || "").trim(), "");
    return res.status(200).json({ success: true, sheet: summary(sheet) });
  } catch (error) {
    return errorResponse(res, error, "Unable to check the sheet");
  }
};

// Admin: save (or clear, with an empty link) the master sheet.
const saveMasterSheetSettings = async (req, res) => {
  try {
    const url = String(req.body.url || "").trim();
    const phoneColumn = String(req.body.phoneColumn || "").trim();
    const nameColumn = String(req.body.nameColumn || "").trim();

    if (!url) {
      await master.saveSettings({ url: "", phoneColumn: "", nameColumn: "" });
      return res.status(200).json({ success: true, sheet: null });
    }

    if (!phoneColumn || !nameColumn) {
      return res.status(400).json({
        success: false,
        message: "Choose the mobile number column and the name column"
      });
    }

    const sheet = await master.loadSheet(url, phoneColumn);
    for (const column of [phoneColumn, nameColumn]) {
      if (!sheet.headers.some((header) => sameHeader(header, column))) {
        return res.status(400).json({
          success: false,
          message: `The sheet has no "${column}" column`
        });
      }
    }

    await master.saveSettings({ url, phoneColumn, nameColumn });
    return res.status(200).json({ success: true, sheet: summary(sheet) });
  } catch (error) {
    return errorResponse(res, error, "Unable to save the master sheet");
  }
};

// Admin: columns new devotees can be asked for, and the current choice.
const getRegistrationFields = async (req, res) => {
  try {
    let sheet = null;
    try {
      sheet = await master.getMasterSheet();
    } catch {
      // Without the sheet, list the database columns only.
    }
    const [available, chosen, settings] = await Promise.all([
      registration.availableColumns(sheet),
      registration.getChosenFields(),
      master.getSettings()
    ]);
    return res.status(200).json({
      success: true,
      available,
      chosen,
      usingSheet: Boolean(settings.url)
    });
  } catch (error) {
    return errorResponse(res, error, "Unable to load the registration columns");
  }
};

// Admin: save which columns new devotees fill in.
const saveRegistrationFields = async (req, res) => {
  try {
    if (!Array.isArray(req.body.fields)) {
      return res.status(400).json({ success: false, message: "fields must be a list" });
    }
    const chosen = await registration.saveChosenFields(req.body.fields);
    return res.status(200).json({ success: true, chosen });
  } catch (error) {
    return errorResponse(res, error, "Unable to save the registration columns");
  }
};

// Admin: copy registrations that are not in the sheet yet.
const syncRegistrations = async (req, res) => {
  try {
    const pending = await copies.pendingRegistrations();
    const sent = await copies.copyRegistrations(pending);
    return res.status(200).json({ success: true, sent, checked: pending.length });
  } catch (error) {
    return errorResponse(res, error, "Unable to copy the registrations");
  }
};

module.exports = {
  syncRegistrations,
  getRegistrationFields,
  saveRegistrationFields,
  getMasterSheetSettings,
  checkMasterSheet,
  saveMasterSheetSettings
};
