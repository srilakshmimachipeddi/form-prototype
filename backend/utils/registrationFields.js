// Which details a new devotee fills in when they register on a form.
// With a Google master sheet: all of its columns. Otherwise: the columns
// the admin picked from the imported master data (Master Data page).

const Setting = require("../models/Setting");
const Devotee = require("../models/Devotee");
const master = require("./masterSheet");
const { headerFromStorageKey, sameHeader } = require("./headers");

const SETTING_KEY = "registrationFields";

// Built-in profile details, stored on the devotee itself.
const CORE_FIELDS = [
  { header: "Name", core: "name" },
  { header: "City", core: "city" },
  { header: "District", core: "district" },
  { header: "Address", core: "address" }
];

// Every column in the database, with how many devotees have a value.
const availableColumns = async (sheet = null) => {
  const [counts, extra] = await Promise.all([
    Promise.all(
      CORE_FIELDS.map((field) =>
        Devotee.countDocuments({ [field.core]: { $nin: ["", null] } })
      )
    ),
    Devotee.aggregate([
      { $project: { pairs: { $objectToArray: { $ifNull: ["$masterData", {}] } } } },
      { $unwind: "$pairs" },
      { $match: { "pairs.v": { $nin: ["", null] } } },
      { $group: { _id: "$pairs.k", count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } }
    ])
  ]);

  const columns = CORE_FIELDS.map((field, index) => ({
    ...field,
    count: counts[index]
  }));

  for (const item of extra) {
    const header = headerFromStorageKey(item._id);
    if (columns.some((column) => sameHeader(column.header, header))) continue;
    columns.push({ header, count: item.count });
  }

  // Columns only in the master sheet (added after the CSV import).
  for (const header of sheet?.headers || []) {
    if (sameHeader(header, sheet.settings.phoneColumn)) continue;
    if (sameHeader(header, sheet.settings.nameColumn)) continue;
    if (columns.some((column) => sameHeader(column.header, header))) continue;
    const count = sheet.rows.filter((row) => String(row[header] || "").trim()).length;
    columns.push({ header, count, inSheetOnly: true });
  }
  return columns;
};

// The admin's choice: [{ header, core?, required }]. Name is always asked.
const getChosenFields = async () => {
  const doc = await Setting.findOne({ key: SETTING_KEY }).lean();
  return Array.isArray(doc?.value?.fields) ? doc.value.fields : [];
};

const saveChosenFields = async (fields) => {
  const clean = [];
  for (const field of fields || []) {
    const header = String(field?.header || "").replace(/\s+/g, " ").trim();
    if (!header || clean.some((item) => sameHeader(item.header, header))) continue;
    const core = CORE_FIELDS.find((item) => item.core === field.core)?.core;
    clean.push({
      header: core ? CORE_FIELDS.find((item) => item.core === core).header : header,
      ...(core ? { core } : {}),
      required: core === "name" ? true : Boolean(field.required)
    });
  }

  if (clean.length && !clean.some((field) => field.core === "name")) {
    clean.unshift({ header: "Name", core: "name", required: true });
  }

  await Setting.findOneAndUpdate(
    { key: SETTING_KEY },
    { value: { fields: clean } },
    { upsert: true }
  );
  return clean;
};

// The details a new devotee fills in: [{ header, required, core? }], or
// null for the short built-in registration. The admin's ticks are used
// when there are any; otherwise, with a master sheet, all its columns.
const registrationFieldList = async (sheet) => {
  const chosen = await getChosenFields();
  if (chosen.length) return chosen;
  if (!sheet) return null;
  return master.registrationFields(sheet).map((field) =>
    sameHeader(field.header, sheet.settings.nameColumn)
      ? { ...field, core: "name" }
      : field
  );
};

// What the public form shows.
const publicRegistration = async (sheet) => {
  const fields = await registrationFieldList(sheet);
  if (!fields) return null;
  return {
    source: sheet ? "sheet" : "database",
    fields: fields.map(({ header, required }) => ({ header, required }))
  };
};

module.exports = {
  CORE_FIELDS,
  availableColumns,
  getChosenFields,
  saveChosenFields,
  registrationFieldList,
  publicRegistration
};
