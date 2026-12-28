const express = require("express");
const {
  getMasterSheetSettings,
  checkMasterSheet,
  saveMasterSheetSettings
} = require("../controllers/masterSheetController");
const { requireAdmin } = require("../middleware/adminAuth");

const router = express.Router();

// Admin only.
router.get("/", requireAdmin, getMasterSheetSettings);
router.post("/check", requireAdmin, checkMasterSheet);
router.put("/", requireAdmin, saveMasterSheetSettings);

module.exports = router;
