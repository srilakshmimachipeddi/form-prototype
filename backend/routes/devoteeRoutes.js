const express = require("express");
const router = express.Router();

const {
  lookupDevotee,
  lookupDevoteePublic,
  registerDevotee,
  suggestDevotees
} = require("../controllers/devoteeController");
const { requireAdmin } = require("../middleware/adminAuth");

// Admin routes (login required): full profile details
router.get("/admin/lookup", requireAdmin, lookupDevotee);
router.get("/suggestions", requireAdmin, suggestDevotees);

// Public form routes: only what the form needs (ID and name)
router.get("/lookup", lookupDevoteePublic);
router.post("/register", registerDevotee);

module.exports = router;
