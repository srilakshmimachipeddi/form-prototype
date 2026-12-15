
const { parse } = require("csv-parse/sync");
const Devotee = require("../models/Devotee");
const normalizePhone = require("../utils/normalizePhone");

const readCsv = (buffer) => {
  return parse(buffer, {
    bom: true,
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true
  });
};

const normalizeHeader = (value) =>
  String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");

const previewImport = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload a CSV file."
      });
    }

    const rows = readCsv(req.file.buffer);

    if (!rows.length) {
      return res.status(400).json({
        success: false,
        message: "The CSV has no data rows."
      });
    }

    const columns = Object.keys(rows[0]);
    const phoneColumn = columns.find(column =>
      ["phone", "mobile", "mobilenumber", "phonenumber"]
        .includes(normalizeHeader(column))
    );

    const nameColumn = columns.find(column =>
      ["name", "fullname", "devoteename"]
        .includes(normalizeHeader(column))
    );

    const seen = new Set();
    let duplicateInFile = 0;
    let alreadyInDatabase = 0;
    let invalid = 0;

    const previewRows = [];

    for (const [index, row] of rows.entries()) {
      const phone = normalizePhone(phoneColumn ? row[phoneColumn] : "");
      const name = String(nameColumn ? row[nameColumn] : "").trim();

      let status = "ready";
      let reason = "";

      if (!nameColumn || !phoneColumn || !name ||
          phone.length < 10 || phone.length > 15) {
        status = "invalid";
        reason = "Missing name or valid phone column/value";
        invalid++;
      } else if (seen.has(phone)) {
        status = "duplicate";
        reason = "Phone repeated in uploaded CSV";
        duplicateInFile++;
      } else {
        seen.add(phone);

        const existing = await Devotee.exists({
          normalizedPhone: phone
        });

        if (existing) {
          status = "existing";
          reason = "Phone already exists in prototype database";
          alreadyInDatabase++;
        }
      }

      if (index < 10) {
        previewRows.push({
          row: index + 2,
          name,
          phone,
          status,
          reason
        });
      }
    }

    return res.json({
      success: true,
      summary: {
        total: rows.length,
        ready: rows.length - invalid - duplicateInFile - alreadyInDatabase,
        invalid,
        duplicateInFile,
        alreadyInDatabase
      },
      columns,
      suggestedMapping: {
        name: nameColumn || "",
        phone: phoneColumn || "",
        city: columns.find(c => normalizeHeader(c) === "city") || "",
        district: columns.find(c => normalizeHeader(c) === "district") || "",
        address: columns.find(c => normalizeHeader(c) === "address") || ""
      },
      previewRows
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: "Unable to preview CSV.",
      error: error.message
    });
  }
};

const commitImport = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload the CSV again before importing."
      });
    }

    const rows = readCsv(req.file.buffer);
    const mapping = JSON.parse(req.body.mapping || "{}");

    const { name, phone, city, district, address } = mapping;

    const headers = Object.keys(rows[0] || []);

    if (!name || !phone || !headers.includes(name) ||
        !headers.includes(phone)) {
      return res.status(400).json({
        success: false,
        message: "Select valid Name and Phone columns."
      });
    }

    const seen = new Set();
    const result = {
      total: rows.length,
      imported: 0,
      skipped: 0,
      errors: []
    };

    for (const [index, row] of rows.entries()) {
      try {
        const devoteeName = String(row[name] || "").trim();
        const originalPhone = String(row[phone] || "").trim();
        const normalizedPhone = normalizePhone(originalPhone);

        if (!devoteeName || normalizedPhone.length < 10 ||
            normalizedPhone.length > 15) {
          throw new Error("Missing name or invalid phone");
        }

        if (seen.has(normalizedPhone)) {
          throw new Error("Duplicate phone in uploaded CSV");
        }

        seen.add(normalizedPhone);

        const existing = await Devotee.exists({ normalizedPhone });

        if (existing) {
          throw new Error("Phone already exists in prototype database");
        }

        const masterData = {};

        for (const header of headers) {
          if (![name, phone, city, district, address].includes(header)) {
            masterData[header] = row[header] ?? "";
          }
        }

        await Devotee.create({
          name: devoteeName,
          phone: originalPhone,
          normalizedPhone,
          city: city ? row[city] || "" : "",
          district: district ? row[district] || "" : "",
          address: address ? row[address] || "" : "",
          masterData
        });

        result.imported++;
      } catch (error) {
        result.skipped++;
        result.errors.push({
          row: index + 2,
          reason: error.message
        });
      }
    }

    return res.json({
      success: true,
      message: "CSV import completed.",
      result
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: "CSV import failed.",
      error: error.message
    });
  }
};

module.exports = { previewImport, commitImport };
