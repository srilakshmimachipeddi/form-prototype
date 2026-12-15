require("dotenv").config();

const path = require("path");
const connectDB = require("../config/db");
const importDevotees = require("../utils/importDevotees");

async function runImport() {
  try {
    await connectDB();

    const filePath = path.join(
      __dirname,
      "../import-data/sample-devotees.csv"
    );

    const result = await importDevotees(filePath);

    console.log("IMPORT RESULTS:");
    console.log(JSON.stringify(result, null, 2));

    process.exit(0);
  } catch (error) {
    console.error("Import failed:", error.message);
    process.exit(1);
  }
}

runImport();