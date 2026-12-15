const express = require("express");
const router = express.Router();

const {
  lookupDevotee,
  registerDevotee,
  suggestDevotees
} = require("../controllers/devoteeController");

router.get("/suggestions", suggestDevotees);
router.get("/lookup", lookupDevotee);
router.post("/register", registerDevotee);

module.exports = router;