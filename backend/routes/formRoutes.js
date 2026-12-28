
const express = require("express");
const router = express.Router();

const {
  createForm,
  updateForm,
  getAllForms,
  updateFormStatus,
  getPublishedForms,
  getPublicForm,
  getSubmissionStatus,
  submitFormResponse,
  getFormResponses,
  checkPhoneRegistration,
  identifyDevotee,
  createResponsesTab,
  getGoogleSheetsStatus,
  checkGoogleSheet,
  syncResponsesToSheet
} = require("../controllers/formController");
const { requireAdmin } = require("../middleware/adminAuth");


// Admin routes (login required)
router.post("/", requireAdmin, createForm);
router.put("/:formId", requireAdmin, updateForm);
router.get("/admin/all", requireAdmin, getAllForms);
router.patch("/:formId/status", requireAdmin, updateFormStatus);
router.get("/:formId/responses", requireAdmin, getFormResponses);
router.get("/admin/google-sheets", requireAdmin, getGoogleSheetsStatus);
router.post("/admin/check-sheet", requireAdmin, checkGoogleSheet);
router.post("/admin/create-sheet-tab", requireAdmin, createResponsesTab);
router.post("/:formId/sheet-sync", requireAdmin, syncResponsesToSheet);

// Public website routes
router.get("/published", getPublishedForms);
router.get("/:formId/public", getPublicForm);
router.get("/:formId/submission", getSubmissionStatus);
router.get("/:formId/check-phone", checkPhoneRegistration);
router.post("/:formId/identify", identifyDevotee);
router.post("/:formId/submit", submitFormResponse);

module.exports = router;

