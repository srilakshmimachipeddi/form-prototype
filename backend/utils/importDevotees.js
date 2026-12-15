
const fs = require("fs");
const { parse } = require("csv-parse/sync");
const Devotee = require("../models/Devotee");
const normalizePhone = require("./normalizePhone");

const normalizeHeader = (header) =>
  String(header || "").trim().toLowerCase().replace(/[\s_-]+/g, "");

const findColumn = (headers, aliases) =>
  headers.find(header =>
    aliases.includes(normalizeHeader(header))
  );

const importDevotees = async (filePath) => {
  const csvContent = fs.readFileSync(filePath, "utf8");

  const rows = parse(csvContent, {
    bom: true,
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true
  });

  if (!rows.length) {
    throw new Error("CSV contains no data rows.");
  }

  const headers = Object.keys(rows[0]);

  const nameColumn = findColumn(headers, ["name", "fullname", "devoteename"]);
  const phoneColumn = findColumn(headers, ["phone", "mobile", "mobilenumber", "phonenumber"]);
  const cityColumn = findColumn(headers, ["city"]);
  const districtColumn = findColumn(headers, ["district"]);
  const addressColumn = findColumn(headers, ["address"]);

  if (!nameColumn || !phoneColumn) {
    throw new Error("Could not identify Name and Phone columns.");
  }

  const knownColumns = new Set([
    nameColumn,
    phoneColumn,
    cityColumn,
    districtColumn,
    addressColumn
  ].filter(Boolean));

  const results = {
    total: rows.length,
    imported: 0,
    skipped: 0,
    errors: []
  };

  const seenPhones = new Set();

  for (const [index, row] of rows.entries()) {
    try {
      const name = String(row[nameColumn] || "").trim();
      const phone = String(row[phoneColumn] || "").trim();
      const normalizedPhone = normalizePhone(phone);

      if (!name || normalizedPhone.length < 10 ||
          normalizedPhone.length > 15) {
        results.skipped++;
        results.errors.push({
          row: index + 2,
          reason: "Missing name or invalid phone"
        });
        continue;
      }

      if (seenPhones.has(normalizedPhone)) {
        results.skipped++;
        results.errors.push({
          row: index + 2,
          reason: "Duplicate phone in CSV"
        });
        continue;
      }

      seenPhones.add(normalizedPhone);

      const existing = await Devotee.findOne({ normalizedPhone });

      if (existing) {
        results.skipped++;
        results.errors.push({
          row: index + 2,
          reason: "Phone already exists in prototype database"
        });
        continue;
      }

      const masterData = {};

      for (const header of headers) {
        if (!knownColumns.has(header)) {
          masterData[header] = row[header] ?? "";
        }
      }

      await Devotee.create({
        name,
        phone,
        normalizedPhone,
        city: cityColumn ? row[cityColumn] || "" : "",
        district: districtColumn ? row[districtColumn] || "" : "",
        address: addressColumn ? row[addressColumn] || "" : "",
        masterData
      });

      results.imported++;
    } catch (error) {
      results.skipped++;
      results.errors.push({
        row: index + 2,
        reason: error.message
      });
    }
  }

  return results;
};

module.exports = importDevotees;
