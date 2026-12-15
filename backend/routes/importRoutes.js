
const express = require("express");
const multer = require("multer");

const {
  previewImport,
  commitImport
} = require("../controllers/importController");
const { requireAdmin } = require("../middleware/adminAuth");

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024
  },
  fileFilter: (req, file, callback) => {
    if (file.originalname.toLowerCase().endsWith(".csv")) {
      callback(null, true);
    } else {
      callback(new Error("Only CSV files are allowed."));
    }
  }
});

// Admin only. The login check runs before the file is read.
router.post("/preview", requireAdmin, upload.single("file"), previewImport);
router.post("/commit", requireAdmin, upload.single("file"), commitImport);

module.exports = router;
