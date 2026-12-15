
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
  getFormResponses
} = require("../controllers/formController");
const { requireAdmin } = require("../middleware/adminAuth");


// Admin routes (login required)
router.post("/", requireAdmin, createForm);
router.put("/:formId", requireAdmin, updateForm);
router.get("/admin/all", requireAdmin, getAllForms);
router.patch("/:formId/status", requireAdmin, updateFormStatus);
router.get("/:formId/responses", requireAdmin, getFormResponses);

// Public website routes
router.get("/published", getPublishedForms);
router.get("/:formId/public", getPublicForm);
router.get("/:formId/submission", getSubmissionStatus);
router.post("/:formId/submit", submitFormResponse);

module.exports = router;

