
const mongoose = require("mongoose");

const fieldSchema = new mongoose.Schema(
  {
    fieldId: {
      type: String,
      required: true
    },
    label: {
      type: String,
      required: true,
      trim: true
    },
    type: {
      type: String,
      enum: [
        "text",
        "email",
        "number",
        "textarea",
        "select",
        "radio",
        "checkbox",
        "date"
      ],
      required: true
    },
    required: {
      type: Boolean,
      default: false
    },
    placeholder: {
      type: String,
      default: ""
    },
    options: {
      type: [String],
      default: []
    },
    // Master sheet column that fills this question for a known devotee:
    // "" = the column with the same name as the question, "__none__" = none.
    masterColumn: {
      type: String,
      default: ""
    }
  },
  { _id: false }
);

const dynamicFormSchema = new mongoose.Schema(
  {
    formId: {
      type: String,
      default: () => `FORM-${new mongoose.Types.ObjectId()}`,
      unique: true,
      immutable: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    description: {
      type: String,
      default: ""
    },
    fields: {
      type: [fieldSchema],
      default: []
    },
    status: {
      type: String,
      enum: ["draft", "published", "closed"],
      default: "draft"
    },
    // Optional Google Sheet: responses are added to it, and a mobile number
    // already in its mobile number column counts as registered.
    googleSheetUrl: {
      type: String,
      trim: true,
      default: ""
    },
    sheetPhoneColumn: {
      type: String,
      trim: true,
      default: "Mobile Number"
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("DynamicForm", dynamicFormSchema);
