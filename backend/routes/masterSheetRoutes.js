const express = require("express");
const {
  syncRegistrations,
  getRegistrationFields,
  saveRegistrationFields,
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
router.get("/registration-fields", requireAdmin, getRegistrationFields);
router.put("/registration-fields", requireAdmin, saveRegistrationFields);
router.post("/registrations/sync", requireAdmin, syncRegistrations);

module.exports = router;
