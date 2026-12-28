// Form answers in Google Sheets: each form gets its own tab in the master
// spreadsheet, named after the form, and every answer is added as a row.

const DynamicForm = require("../models/DynamicForm");
const FormResponse = require("../models/FormResponse");
const Devotee = require("../models/Devotee");
const sheets = require("./googleSheets");
const master = require("./masterSheet");

const DEFAULT_PHONE_COLUMN = "Mobile Number";

const formatSheetValue = (value) => {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) return value.join(", ");
  if (value === true) return "Yes";
  if (value === false) return "No";
  return value;
};

// One sheet row: who, when, then each question by its label.
const buildSheetRecord = (form, devotee, response) => {
  const record = {
    Timestamp: new Date(response.createdAt || Date.now()).toLocaleString(
      "en-IN",
      { timeZone: "Asia/Kolkata" }
    ),
    [form.sheetPhoneColumn || DEFAULT_PHONE_COLUMN]:
      devotee?.normalizedPhone || "",
    Name: devotee?.name || "",
    City: devotee?.city || "",
    District: devotee?.district || ""
  };

  for (const field of form.fields) {
    let header = field.label;
    for (let n = 2; header in record; n += 1) header = `${field.label} (${n})`;
    record[header] = formatSheetValue(response.responses?.[field.fieldId]);
  }

  record["Devotee ID"] = response.devoteeId;
  record["Response ID"] = response.responseId;
  return record;
};

// Sends answers that are not in the form's sheet yet. Numbers already in
// the sheet are skipped, so nothing is added twice.
const sendPendingResponses = async (form) => {
  const pending = await FormResponse.find({
    formId: form.formId,
    "sheetSync.status": { $ne: "sent" }
  }).sort({ createdAt: 1 });

  if (pending.length === 0) return { sent: 0, skipped: 0 };

  const sheet = await sheets.openSheet(form.googleSheetUrl);
  const phones = sheets.phonesInSheet(sheet, form.sheetPhoneColumn);

  const devotees = await Devotee.find({
    devoteeId: { $in: pending.map(item => item.devoteeId) }
  });
  const byId = new Map(devotees.map(item => [item.devoteeId, item]));

  const toSend = [];
  const skipped = [];
  for (const response of pending) {
    const devotee = byId.get(response.devoteeId);
    if (devotee && phones.has(devotee.normalizedPhone)) {
      skipped.push(response);
    } else {
      toSend.push({ response, record: buildSheetRecord(form, devotee, response) });
      if (devotee) phones.add(devotee.normalizedPhone);
    }
  }

  await sheets.appendRecords(sheet, toSend.map(item => item.record));

  const done = [...toSend.map(item => item.response), ...skipped];
  await FormResponse.updateMany(
    { _id: { $in: done.map(item => item._id) } },
    { sheetSync: { status: "sent", error: "" } }
  );

  return { sent: toSend.length, skipped: skipped.length };
};

// Gives a published form its own tab in the master spreadsheet (named
// after the form) if it has none yet, and sends its earlier answers there.
// Does nothing without a master sheet or the Google key.
const linkFormToMasterTab = async (form) => {
  if (form.googleSheetUrl || form.status !== "published") return form;
  if (!sheets.isConfigured()) return form;

  const settings = await master.getSettings();
  const parsed = sheets.parseSheetUrl(settings.url);
  if (!parsed) return form;

  // Claim the form first, so two requests never make two tabs.
  const claimed = await DynamicForm.findOneAndUpdate(
    // null also matches forms made before this setting existed.
    { formId: form.formId, googleSheetUrl: { $in: ["", null] } },
    { googleSheetUrl: "pending" },
    { returnDocument: "after" }
  );
  if (!claimed) return DynamicForm.findOne({ formId: form.formId });

  try {
    const tab = await sheets.createUniqueTab(parsed.spreadsheetId, form.title);
    claimed.googleSheetUrl = tab.url;
    claimed.sheetPhoneColumn = DEFAULT_PHONE_COLUMN;
    await claimed.save();
  } catch (error) {
    await DynamicForm.updateOne({ formId: form.formId }, { googleSheetUrl: "" });
    throw error;
  }

  try {
    await sendPendingResponses(claimed);
  } catch (error) {
    console.error("Sending earlier answers failed for", form.formId, "-", error.message);
  }
  return claimed;
};

// All published forms without a tab yet (e.g. after connecting the sheet).
// At start-up, also retries forms left half-linked by a restart.
const linkPublishedForms = async ({ retryClaimed = false } = {}) => {
  if (!sheets.isConfigured()) return 0;
  if (retryClaimed) {
    await DynamicForm.updateMany({ googleSheetUrl: "pending" }, { googleSheetUrl: "" });
  }
  const forms = await DynamicForm.find({
    status: "published",
    googleSheetUrl: { $in: ["", null] }
  });
  let linked = 0;
  for (const form of forms) {
    try {
      const result = await linkFormToMasterTab(form);
      if (result?.googleSheetUrl?.startsWith("https://")) linked += 1;
    } catch (error) {
      console.error("Could not make a tab for", form.formId, "-", error.message);
    }
  }
  return linked;
};

module.exports = {
  buildSheetRecord,
  sendPendingResponses,
  linkFormToMasterTab,
  linkPublishedForms
};
