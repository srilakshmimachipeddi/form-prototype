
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
  String(value || "").trim().toLowerCase().replace(/[\s_\-.:?()]+/g, "");

// Column names we recognise, in English and Telugu. "exact" must match the
// whole header (ignoring spaces/punctuation); "contains" may appear anywhere,
// and the shortest matching header wins (so "మీ పేరు" beats a long question
// that happens to contain "పేరు").
const FIELD_RULES = {
  name: {
    exact: ["name", "fullname", "devoteename", "మీపేరు", "పేరు", "పూర్తిపేరు"],
    contains: ["name", "పేరు"]
  },
  phone: {
    exact: [
      "phone", "mobile", "mobilenumber", "phonenumber", "mobileno", "phoneno",
      "contact", "contactnumber", "whatsapp", "whatsappnumber",
      "మొబైల్నెంబరు", "మొబైల్నంబర్", "మొబైల్నంబరు", "ఫోన్నెంబరు", "ఫోన్నంబర్"
    ],
    contains: ["mobile", "phone", "whatsapp", "మొబైల్", "ఫోన్"]
  },
  city: {
    exact: ["city", "town", "village", "place", "location", "ఊరు", "గ్రామం", "పట్టణం"],
    contains: ["city", "village", "ఊరు", "గ్రామం"]
  },
  district: {
    exact: ["district", "జిల్లా"],
    contains: ["district", "జిల్లా"]
  },
  address: {
    exact: ["address", "చిరునామా"],
    contains: ["address", "చిరునామా"]
  }
};

const detectColumn = (columns, field, taken) => {
  const rules = FIELD_RULES[field];
  const free = columns.filter(column => !taken.has(column));

  const exact = free.find(column =>
    rules.exact.includes(normalizeHeader(column))
  );
  if (exact) return exact;

  const partial = free
    .filter(column => {
      const header = normalizeHeader(column);
      return rules.contains.some(word => header.includes(word));
    })
    .sort((a, b) => a.length - b.length);

  return partial[0] || "";
};

const suggestMapping = (columns) => {
  const taken = new Set();
  const mapping = {};

  // Phone first: its keywords are the most specific.
  for (const field of ["phone", "name", "district", "city", "address"]) {
    mapping[field] = detectColumn(columns, field, taken);
    if (mapping[field]) taken.add(mapping[field]);
  }

  return mapping;
};

// Use the admin's chosen mapping when given; ignore columns that don't exist.
const resolveMapping = (columns, requested) => {
  if (!requested) return suggestMapping(columns);

  const mapping = {};
  for (const field of Object.keys(FIELD_RULES)) {
    const column = requested[field];
    mapping[field] = column && columns.includes(column) ? column : "";
  }
  return mapping;
};

const parseMapping = (raw) => {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
};

// MongoDB field names may not contain "." or start with "$". Keep the
// header readable: collapse line breaks/spaces and use a look-alike dot.
const storageKey = (header) =>
  String(header)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\./g, "․")
    .replace(/^\$/, "＄") || "column";

// Work out what would happen to every row, without writing anything.
const analyzeRows = async (rows, mapping) => {
  const phones = rows
    .map(row => normalizePhone(mapping.phone ? row[mapping.phone] : ""))
    .filter(phone => phone.length >= 10 && phone.length <= 15);

  const existingPhones = new Set(
    await Devotee.distinct("normalizedPhone", {
      normalizedPhone: { $in: phones }
    })
  );

  const seen = new Set();

  return rows.map((row, index) => {
    const name = String(mapping.name ? row[mapping.name] || "" : "").trim();
    const originalPhone = String(mapping.phone ? row[mapping.phone] || "" : "").trim();
    const phone = normalizePhone(originalPhone);

    let status = "ready";
    let reason = "";

    if (!mapping.name || !mapping.phone) {
      status = "invalid";
      reason = "Choose the Name and Phone columns";
    } else if (!name) {
      status = "invalid";
      reason = "Name is empty";
    } else if (phone.length < 10 || phone.length > 15) {
      status = "invalid";
      reason = phone ? "Phone number is not valid" : "Phone number is empty";
    } else if (seen.has(phone)) {
      status = "duplicate";
      reason = "Phone repeated in uploaded CSV";
    } else if (existingPhones.has(phone)) {
      seen.add(phone);
      status = "existing";
      reason = "Phone already exists in the database";
    } else {
      seen.add(phone);
    }

    return { row: index + 2, name, originalPhone, phone, status, reason, data: row };
  });
};

const summarize = (analyzed) => ({
  total: analyzed.length,
  ready: analyzed.filter(r => r.status === "ready").length,
  invalid: analyzed.filter(r => r.status === "invalid").length,
  duplicateInFile: analyzed.filter(r => r.status === "duplicate").length,
  alreadyInDatabase: analyzed.filter(r => r.status === "existing").length
});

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
    const suggestedMapping = suggestMapping(columns);
    const mapping = resolveMapping(columns, parseMapping(req.body?.mapping));
    const analyzed = await analyzeRows(rows, mapping);

    return res.json({
      success: true,
      summary: summarize(analyzed),
      columns,
      suggestedMapping,
      mapping,
      previewRows: analyzed.slice(0, 10).map(r => ({
        row: r.row,
        name: r.name,
        phone: r.phone,
        status: r.status,
        reason: r.reason
      }))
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
    const columns = Object.keys(rows[0] || {});
    const mapping = resolveMapping(columns, parseMapping(req.body?.mapping) || {});

    if (!mapping.name || !mapping.phone) {
      return res.status(400).json({
        success: false,
        message: "Select valid Name and Phone columns."
      });
    }

    const profileColumns = new Set(Object.values(mapping).filter(Boolean));
    const analyzed = await analyzeRows(rows, mapping);

    const result = {
      total: rows.length,
      imported: 0,
      skipped: 0,
      errors: []
    };

    for (const item of analyzed) {
      if (item.status !== "ready") {
        result.skipped++;
        result.errors.push({ row: item.row, reason: item.reason });
        continue;
      }

      try {
        // Keep every other non-empty column as extra profile data.
        const masterData = {};
        for (const column of columns) {
          const value = item.data[column];
          if (!profileColumns.has(column) && value !== undefined && value !== "") {
            masterData[storageKey(column)] = value;
          }
        }

        const pick = (field) =>
          mapping[field] ? String(item.data[mapping[field]] || "").trim() : "";

        await Devotee.create({
          name: item.name,
          phone: item.originalPhone,
          normalizedPhone: item.phone,
          city: pick("city"),
          district: pick("district"),
          address: pick("address"),
          masterData
        });

        result.imported++;
      } catch (error) {
        result.skipped++;
        result.errors.push({ row: item.row, reason: error.message });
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
