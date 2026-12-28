// Column headers (from a CSV or a Google Sheet) used as field names.

// MongoDB field names may not contain "." or start with "$". Keep the
// header readable: collapse line breaks/spaces and use a look-alike dot.
const storageKey = (header) =>
  String(header)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\./g, "\u2024")
    .replace(/^\$/, "\uFF04") || "column";

// Back from a stored field name to the header text.
const headerFromStorageKey = (key) =>
  String(key).replace(/\u2024/g, ".").replace(/^\uFF04/, "$");

// Compare headers ignoring case, spaces and line breaks.
const headerKey = (header) =>
  String(header ?? "").replace(/\s+/g, " ").trim().toLowerCase();

const sameHeader = (a, b) => headerKey(a) === headerKey(b);

module.exports = { storageKey, headerFromStorageKey, headerKey, sameHeader };
