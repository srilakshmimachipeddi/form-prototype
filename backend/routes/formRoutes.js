
const express = require("express");
const router = express.Router();

const {
  createForm,
  updateForm,
  getAllForms,
  updateFormStatus,
  getPublishedForms,
  submitFormResponse,
  getFormResponses
} = require("../controllers/formController");


// Admin prototype routes
router.post("/", createForm);
router.put("/:formId", updateForm);
router.get("/admin/all", getAllForms);
router.patch("/:formId/status", updateFormStatus);
router.get("/:formId/responses", getFormResponses);

// Public website routes
router.get("/published", getPublishedForms);
router.post("/:formId/submit", submitFormResponse);

module.exports = router;

