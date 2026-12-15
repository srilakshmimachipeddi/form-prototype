const fs = require("fs");
const path = require("path");
const { parse } = require("csv-parse/sync");

const filePath = path.join(
  __dirname,
  "../import-data/sample-devotees.csv"
);

const content = fs.readFileSync(filePath, "utf8");

const rows = parse(content, {
  bom: true,
  columns: true,
  skip_empty_lines: true,
  trim: true,
  relax_column_count: true
});

console.log("CSV PREVIEW");
console.log("Columns:", Object.keys(rows[0] || {}));
console.log("Total records:", rows.length);
console.log("First 3 records:");
console.log(JSON.stringify(rows.slice(0, 3), null, 2));