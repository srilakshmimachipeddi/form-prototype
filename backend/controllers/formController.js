
const DynamicForm = require("../models/DynamicForm");
const FormResponse = require("../models/FormResponse");
const Devotee = require("../models/Devotee");

// Admin: Create a new form
const createForm = async (req, res) => {
  try {
    const { title, description, fields } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: "Form title is required"
      });
    }

    if (!Array.isArray(fields) || fields.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one form field is required"
      });
    }

    const fieldIds = fields.map(field => field.fieldId);

    if (
      fieldIds.some(id => !id) ||
      new Set(fieldIds).size !== fieldIds.length
    ) {
      return res.status(400).json({
        success: false,
        message: "Every field must have a unique fieldId"
      });
    }

    const form = await DynamicForm.create({
      title,
      description,
      fields
    });

    return res.status(201).json({
      success: true,
      message: "Form created successfully",
      data: form
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to create form",
      error: error.message
    });
  }
};

// Admin: Get all forms
const getAllForms = async (req, res) => {
  try {
    const forms = await DynamicForm.find().sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      data: forms
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to fetch forms"
    });
  }
};

// Admin: Publish or close a form
const updateFormStatus = async (req, res) => {
  try {
    const { status } = req.body;

    if (!["draft", "published", "closed"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid form status"
      });
    }

    const form = await DynamicForm.findOneAndUpdate(
      { formId: req.params.formId },
      { status },
      { new: true, runValidators: true }
    );

    if (!form) {
      return res.status(404).json({
        success: false,
        message: "Form not found"
      });
    }

    return res.status(200).json({
      success: true,
      message: "Form status updated",
      data: form
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to update form status"
    });
  }
};



const updateForm = async (req, res) => {
  try {
    const { title, description, fields } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: "Form title is required"
      });
    }

    if (!Array.isArray(fields) || fields.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one question is required"
      });
    }

    const fieldIds = fields.map(field => field.fieldId);

    if (
      fieldIds.some(id => !id) ||
      new Set(fieldIds).size !== fieldIds.length
    ) {
      return res.status(400).json({
        success: false,
        message: "Every question must have a unique field ID"
      });
    }

    const form = await DynamicForm.findOne({
      formId: req.params.formId
    });

    if (!form) {
      return res.status(404).json({
        success: false,
        message: "Form not found"
      });
    }

    // Any form can be edited, including published ones. Removing a question
    // that already has answers needs confirmation; the old answers are kept
    // in the stored responses either way.
    const keptIds = new Set(fieldIds);
    const removedWithAnswers = [];

    for (const field of form.fields) {
      if (keptIds.has(field.fieldId)) continue;

      const answered = await FormResponse.countDocuments({
        formId: form.formId,
        [`responses.${field.fieldId}`]: { $exists: true }
      });

      if (answered > 0) {
        removedWithAnswers.push({ label: field.label, answers: answered });
      }
    }

    if (removedWithAnswers.length > 0 && req.body.confirmRemove !== true) {
      return res.status(409).json({
        success: false,
        needsConfirmation: true,
        removedWithAnswers,
        message: "Some removed questions already have answers"
      });
    }

    form.title = title.trim();
    form.description = description || "";
    form.fields = fields;

    await form.save();

    return res.status(200).json({
      success: true,
      message: "Form updated successfully",
      data: form
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to update form",
      error: error.message
    });
  }
};


// Public: Get published forms
const getPublishedForms = async (req, res) => {
  try {
    const forms = await DynamicForm.find({
      status: "published"
    }).select("formId title description fields");

    return res.status(200).json({
      success: true,
      data: forms
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to fetch published forms"
    });
  }
};

// Public: Get one form for its shareable page
const getPublicForm = async (req, res) => {
  try {
    const form = await DynamicForm.findOne({ formId: req.params.formId })
      .select("formId title description fields status");

    if (!form || form.status === "draft") {
      return res.status(404).json({
        success: false,
        message: "This form does not exist or is not available yet"
      });
    }

    if (form.status === "closed") {
      return res.status(410).json({
        success: false,
        closed: true,
        title: form.title,
        message: "This form is no longer accepting responses"
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        formId: form.formId,
        title: form.title,
        description: form.description,
        fields: form.fields
      }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to load form"
    });
  }
};

// Public: Has this devotee already submitted this form?
const getSubmissionStatus = async (req, res) => {
  try {
    const { devoteeId } = req.query;

    if (!devoteeId) {
      return res.status(400).json({
        success: false,
        message: "Devotee ID is required"
      });
    }

    const existing = await FormResponse.findOne({
      formId: req.params.formId,
      devoteeId: String(devoteeId)
    }).select("createdAt");

    return res.status(200).json({
      success: true,
      submitted: Boolean(existing),
      submittedAt: existing ? existing.createdAt : null
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to check submission status"
    });
  }
};

// Public: Submit a form response
const submitFormResponse = async (req, res) => {
  try {
    const { devoteeId, responses } = req.body;
    const { formId } = req.params;

    if (!devoteeId || !responses || typeof responses !== "object" ||
        Array.isArray(responses)) {
      return res.status(400).json({
        success: false,
        message: "Devotee ID and response data are required"
      });
    }

    const [form, devotee] = await Promise.all([
      DynamicForm.findOne({ formId, status: "published" }),
      Devotee.findOne({ devoteeId, isActive: true })
    ]);

    if (!form) {
      return res.status(404).json({
        success: false,
        message: "Published form not found"
      });
    }

    if (!devotee) {
      return res.status(404).json({
        success: false,
        message: "Devotee not found"
      });
    }

    const existingResponse = await FormResponse.findOne({ formId, devoteeId })
      .select("responseId createdAt");

    if (existingResponse) {
      return res.status(409).json({
        success: false,
        alreadySubmitted: true,
        message: "You have already submitted this form",
        responseId: existingResponse.responseId,
        submittedAt: existingResponse.createdAt
      });
    }

    const allowedIds = new Set(form.fields.map(field => field.fieldId));

    const choiceTypes = ["select", "radio", "checkbox"];

    for (const field of form.fields) {
      const value = responses[field.fieldId];
      const hasOptions = choiceTypes.includes(field.type) &&
        field.options.length > 0;

      // A checkbox without options is a single tick box (e.g. "I agree"),
      // so an unticked box counts as unanswered.
      const isEmpty =
        value === undefined || value === null || value === "" ||
        (Array.isArray(value) && value.length === 0) ||
        (field.type === "checkbox" && !hasOptions && value === false);

      if (field.required && isEmpty) {
        return res.status(400).json({
          success: false,
          message: `${field.label} is required`
        });
      }

      if (isEmpty || !hasOptions) continue;

      // Checkboxes with options allow several answers; the rest allow one.
      const values = field.type === "checkbox" && Array.isArray(value)
        ? value
        : [value];

      if (values.some(item => !field.options.includes(item))) {
        return res.status(400).json({
          success: false,
          message: `Invalid option for ${field.label}`
        });
      }
    }

    const unknownFields = Object.keys(responses).filter(
      key => !allowedIds.has(key)
    );

    if (unknownFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Response contains unknown fields"
      });
    }

    const savedResponse = await FormResponse.create({
      formId,
      devoteeId,
      responses
    });

    return res.status(201).json({
      success: true,
      message: "Form response submitted successfully",
      data: savedResponse
    });

  } catch (error) {
    // Duplicate key: a second submission slipped past the check above
    // at the same moment as the first one.
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        alreadySubmitted: true,
        message: "You have already submitted this form"
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to submit form response",
      error: error.message
    });
  }
};

// Admin: View responses for a form
const getFormResponses = async (req, res) => {
  try {
    const responses = await FormResponse.find({
      formId: req.params.formId
    }).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      data: responses
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to fetch form responses"
    });
  }
};

module.exports = {
  createForm,
  updateForm,
  getAllForms,
  updateFormStatus,
  getPublishedForms,
  getPublicForm,
  getSubmissionStatus,
  submitFormResponse,
  getFormResponses
};