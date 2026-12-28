
const DynamicForm = require("../models/DynamicForm");
const FormResponse = require("../models/FormResponse");
const Devotee = require("../models/Devotee");
const normalizePhone = require("../utils/normalizePhone");
const sheets = require("../utils/googleSheets");
const master = require("../utils/masterSheet");
const { publicRegistration } = require("../utils/registrationFields");
const { storageKey } = require("../utils/headers");

const DEFAULT_PHONE_COLUMN = "Mobile Number";

const alreadyRegisteredMessage = (phone) =>
  `The registration is already done for mobile number ${phone}.`;

// Reads and checks the optional Google Sheet settings sent with a form.
// Returns { googleSheetUrl, sheetPhoneColumn } or throws a SheetError.
const readSheetSettings = async (body) => {
  const googleSheetUrl = String(body.googleSheetUrl || "").trim();
  const sheetPhoneColumn =
    String(body.sheetPhoneColumn || "").trim() || DEFAULT_PHONE_COLUMN;

  if (!googleSheetUrl) {
    return { googleSheetUrl: "", sheetPhoneColumn };
  }

  if (!sheets.parseSheetUrl(googleSheetUrl)) {
    throw new sheets.SheetError("This is not a valid Google Sheet link.");
  }

  const sheet = await sheets.openSheet(googleSheetUrl);
  const info = sheets.describeSheet(sheet, sheetPhoneColumn);

  if (info.dataRows > 0 && !info.phoneColumnFound) {
    throw new sheets.SheetError(
      `The sheet has no "${sheetPhoneColumn}" column. ` +
        `Its columns are: ${info.headers.join(", ") || "(none)"}.`
    );
  }

  return { googleSheetUrl, sheetPhoneColumn };
};

const sheetErrorResponse = (res, error) =>
  res.status(error.status || 400).json({
    success: false,
    sheetError: true,
    message: error.message
  });

const formatSheetValue = (value) => {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) return value.join(", ");
  if (value === true) return "Yes";
  if (value === false) return "No";
  return value;
};

// One sheet row: who, when, then each question by its label.
const buildSheetRecord = (form, devotee, response) => {
  const record = {
    Timestamp: new Date(response.createdAt || Date.now()).toLocaleString(
      "en-IN",
      { timeZone: "Asia/Kolkata" }
    ),
    [form.sheetPhoneColumn || DEFAULT_PHONE_COLUMN]:
      devotee?.normalizedPhone || "",
    Name: devotee?.name || "",
    City: devotee?.city || "",
    District: devotee?.district || ""
  };

  for (const field of form.fields) {
    let header = field.label;
    for (let n = 2; header in record; n += 1) header = `${field.label} (${n})`;
    record[header] = formatSheetValue(response.responses?.[field.fieldId]);
  }

  record["Devotee ID"] = response.devoteeId;
  record["Response ID"] = response.responseId;
  return record;
};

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

    let sheetSettings;
    try {
      sheetSettings = await readSheetSettings(req.body);
    } catch (error) {
      if (error instanceof sheets.SheetError) return sheetErrorResponse(res, error);
      throw error;
    }

    const form = await DynamicForm.create({
      title,
      description,
      fields,
      ...sheetSettings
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

    let sheetSettings;
    try {
      sheetSettings = await readSheetSettings(req.body);
    } catch (error) {
      if (error instanceof sheets.SheetError) return sheetErrorResponse(res, error);
      throw error;
    }

    form.title = title.trim();
    form.description = description || "";
    form.fields = fields;
    form.googleSheetUrl = sheetSettings.googleSheetUrl;
    form.sheetPhoneColumn = sheetSettings.sheetPhoneColumn;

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

    // New devotees register with the master sheet's columns, or with the
    // master data columns chosen on the Master Data page.
    let sheet = null;
    try {
      sheet = await master.getMasterSheet();
    } catch (error) {
      console.error("Master sheet unavailable:", error.message);
    }
    const registration = await publicRegistration(sheet);

    return res.status(200).json({
      success: true,
      data: {
        formId: form.formId,
        title: form.title,
        description: form.description,
        fields: form.fields.map(field => ({
          fieldId: field.fieldId,
          label: field.label,
          type: field.type,
          required: field.required,
          placeholder: field.placeholder,
          options: field.options
        })),
        registration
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
        phone: devotee.normalizedPhone,
        message: alreadyRegisteredMessage(devotee.normalizedPhone),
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

    // Linked Google Sheet: read it once, both to catch a registration made
    // there and to add this response as a new row.
    let sheet = null;
    if (form.googleSheetUrl) {
      try {
        sheet = await sheets.openSheet(form.googleSheetUrl);
        const phones = sheets.phonesInSheet(sheet, form.sheetPhoneColumn);
        if (phones.has(devotee.normalizedPhone)) {
          return res.status(409).json({
            success: false,
            alreadySubmitted: true,
            phone: devotee.normalizedPhone,
            message: alreadyRegisteredMessage(devotee.normalizedPhone)
          });
        }
      } catch (error) {
        // Never lose a response because Google is unreachable: save it and
        // let the admin resend it to the sheet later.
        console.error("Sheet read failed for", formId, "-", error.message);
      }
    }

    const savedResponse = await FormResponse.create({
      formId,
      devoteeId,
      responses,
      sheetSync: { status: form.googleSheetUrl ? "failed" : "none" }
    });

    if (form.googleSheetUrl) {
      try {
        if (!sheet) sheet = await sheets.openSheet(form.googleSheetUrl);
        await sheets.appendRecords(sheet, [
          buildSheetRecord(form, devotee, savedResponse)
        ]);
        savedResponse.sheetSync = { status: "sent", error: "" };
      } catch (error) {
        console.error("Sheet write failed for", formId, "-", error.message);
        savedResponse.sheetSync = { status: "failed", error: error.message };
      }
      await savedResponse.save();
    }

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

// Public: Is this mobile number already registered for this form?
// Checks the form's responses and, if linked, its Google Sheet.
const checkPhoneRegistration = async (req, res) => {
  try {
    const phone = normalizePhone(req.query.phone);

    if (phone.length < 10 || phone.length > 15) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid phone number"
      });
    }

    const form = await DynamicForm.findOne({
      formId: req.params.formId,
      status: "published"
    }).select("formId googleSheetUrl sheetPhoneColumn");

    if (!form) {
      return res.status(404).json({
        success: false,
        message: "Published form not found"
      });
    }

    const devotees = await Devotee.find({ normalizedPhone: phone })
      .select("devoteeId");
    const existing = devotees.length
      ? await FormResponse.findOne({
          formId: form.formId,
          devoteeId: { $in: devotees.map(item => item.devoteeId) }
        }).select("createdAt")
      : null;

    let registered = Boolean(existing);

    if (!registered && form.googleSheetUrl) {
      try {
        const sheet = await sheets.openSheet(form.googleSheetUrl);
        registered = sheets.phonesInSheet(sheet, form.sheetPhoneColumn).has(phone);
      } catch (error) {
        // The submit step checks the sheet again, so carry on.
        console.error("Sheet check failed for", form.formId, "-", error.message);
      }
    }

    return res.status(200).json({
      success: true,
      registered,
      phone,
      submittedAt: existing ? existing.createdAt : null,
      message: registered ? alreadyRegisteredMessage(phone) : ""
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to check this mobile number"
    });
  }
};

// Public: Who is this mobile number? Answers one of:
//   already – registered for this form already (responses or form sheet)
//   found   – a known devotee; `prefill` holds answers from their details
//   new     – unknown; they register first
const identifyDevotee = async (req, res) => {
  try {
    const phone = normalizePhone(req.body.phone);

    if (phone.length < 10 || phone.length > 15) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid phone number"
      });
    }

    const form = await DynamicForm.findOne({
      formId: req.params.formId,
      status: "published"
    });

    if (!form) {
      return res.status(404).json({
        success: false,
        message: "Published form not found"
      });
    }

    const already = () => res.status(200).json({
      success: true,
      status: "already",
      phone,
      message: alreadyRegisteredMessage(phone)
    });

    const devotees = await Devotee.find({ normalizedPhone: phone, isActive: true });
    if (devotees.length) {
      const existing = await FormResponse.exists({
        formId: form.formId,
        devoteeId: { $in: devotees.map(item => item.devoteeId) }
      });
      if (existing) return already();
    }

    if (form.googleSheetUrl) {
      try {
        const formSheet = await sheets.openSheet(form.googleSheetUrl);
        if (sheets.phonesInSheet(formSheet, form.sheetPhoneColumn).has(phone)) {
          return already();
        }
      } catch (error) {
        console.error("Sheet check failed for", form.formId, "-", error.message);
      }
    }

    let sheet = null;
    try {
      sheet = await master.getMasterSheet();
    } catch (error) {
      console.error("Master sheet unavailable:", error.message);
    }

    let devotee = devotees[0] || null;
    const row = sheet?.byPhone.get(phone);

    // In the master sheet but not in the database yet: add them, so their
    // responses are linked to one devotee.
    if (!devotee && row) {
      const masterData = {};
      for (const [header, value] of Object.entries(row)) {
        if (value) masterData[storageKey(header)] = value;
      }
      devotee = await Devotee.findOneAndUpdate(
        { normalizedPhone: phone },
        {
          $setOnInsert: {
            name: master.valueByHeader(row, sheet.settings.nameColumn) || "Devotee",
            phone: master.valueByHeader(row, sheet.settings.phoneColumn) || phone,
            normalizedPhone: phone,
            city: master.valueByHeader(row, "City") || "",
            district: master.valueByHeader(row, "District") || "",
            masterData
          }
        },
        { upsert: true, new: true }
      );
    }

    if (!devotee) {
      return res.status(200).json({ success: true, status: "new", phone });
    }

    const values = master.knownValues(sheet, devotee, phone);
    const headers = Object.keys(values);

    return res.status(200).json({
      success: true,
      status: "found",
      phone,
      devotee: {
        devoteeId: devotee.devoteeId,
        name: devotee.name,
        city: devotee.city || "",
        district: devotee.district || ""
      },
      prefill: master.prefillAnswers(form, headers, values)
    });
  } catch (error) {
    console.error("identify failed:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to check this mobile number"
    });
  }
};

// Admin: Is Google Sheets set up, and which email must sheets be shared with?
const getGoogleSheetsStatus = (req, res) => {
  res.status(200).json({
    success: true,
    configured: sheets.isConfigured(),
    serviceAccountEmail: sheets.serviceAccountEmail()
  });
};

// Admin: Make a new tab for a form's responses in the master spreadsheet
// and return its link (like Google Forms' "Link to Sheets").
const createResponsesTab = async (req, res) => {
  try {
    const settings = await master.getSettings();
    const parsed = sheets.parseSheetUrl(settings.url);
    if (!parsed) {
      return res.status(400).json({
        success: false,
        message: "Connect the Google master sheet first (Master Data page)"
      });
    }
    if (!sheets.isConfigured()) {
      return res.status(400).json({
        success: false,
        message: "The Google key is not set up on the server"
      });
    }

    const title = String(req.body.title || "").trim() || "Form";
    const tab = await sheets.createUniqueTab(parsed.spreadsheetId, `Form - ${title}`);
    return res.status(201).json({ success: true, data: tab });
  } catch (error) {
    if (error instanceof sheets.SheetError) return sheetErrorResponse(res, error);
    return res.status(500).json({
      success: false,
      message: "Unable to create the responses tab"
    });
  }
};

// Admin: Test a sheet link before saving the form.
const checkGoogleSheet = async (req, res) => {
  try {
    const url = String(req.body.url || "").trim();
    const phoneColumn =
      String(req.body.phoneColumn || "").trim() || DEFAULT_PHONE_COLUMN;

    if (!sheets.parseSheetUrl(url)) {
      throw new sheets.SheetError("This is not a valid Google Sheet link.");
    }

    const sheet = await sheets.openSheet(url);
    return res.status(200).json({
      success: true,
      data: sheets.describeSheet(sheet, phoneColumn)
    });
  } catch (error) {
    if (error instanceof sheets.SheetError) return sheetErrorResponse(res, error);
    return res.status(500).json({
      success: false,
      message: "Unable to check the Google Sheet"
    });
  }
};

// Admin: Send responses that are not in the sheet yet (failed earlier, or
// received before the sheet was linked). Numbers already in the sheet are
// skipped, so nothing is added twice.
const syncResponsesToSheet = async (req, res) => {
  try {
    const form = await DynamicForm.findOne({ formId: req.params.formId });

    if (!form) {
      return res.status(404).json({ success: false, message: "Form not found" });
    }
    if (!form.googleSheetUrl) {
      return res.status(400).json({
        success: false,
        message: "This form has no Google Sheet linked"
      });
    }

    const pending = await FormResponse.find({
      formId: form.formId,
      "sheetSync.status": { $ne: "sent" }
    }).sort({ createdAt: 1 });

    if (pending.length === 0) {
      return res.status(200).json({ success: true, sent: 0, skipped: 0 });
    }

    const sheet = await sheets.openSheet(form.googleSheetUrl);
    const phones = sheets.phonesInSheet(sheet, form.sheetPhoneColumn);

    const devotees = await Devotee.find({
      devoteeId: { $in: pending.map(item => item.devoteeId) }
    });
    const byId = new Map(devotees.map(item => [item.devoteeId, item]));

    const toSend = [];
    const skipped = [];
    for (const response of pending) {
      const devotee = byId.get(response.devoteeId);
      if (devotee && phones.has(devotee.normalizedPhone)) {
        skipped.push(response);
      } else {
        toSend.push({ response, record: buildSheetRecord(form, devotee, response) });
        if (devotee) phones.add(devotee.normalizedPhone);
      }
    }

    await sheets.appendRecords(sheet, toSend.map(item => item.record));

    const done = [...toSend.map(item => item.response), ...skipped];
    await FormResponse.updateMany(
      { _id: { $in: done.map(item => item._id) } },
      { sheetSync: { status: "sent", error: "" } }
    );

    return res.status(200).json({
      success: true,
      sent: toSend.length,
      skipped: skipped.length
    });
  } catch (error) {
    if (error instanceof sheets.SheetError) return sheetErrorResponse(res, error);
    return res.status(500).json({
      success: false,
      message: "Unable to send responses to the sheet"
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
  getFormResponses,
  checkPhoneRegistration,
  identifyDevotee,
  createResponsesTab,
  getGoogleSheetsStatus,
  checkGoogleSheet,
  syncResponsesToSheet
};