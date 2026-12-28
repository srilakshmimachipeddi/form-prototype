
const mongoose = require("mongoose");

const formResponseSchema = new mongoose.Schema(
  {
    responseId: {
      type: String,
      default: () => `RESP-${new mongoose.Types.ObjectId()}`,
      unique: true,
      immutable: true
    },
    formId: {
      type: String,
      required: true,
      index: true
    },
    devoteeId: {
      type: String,
      required: true,
      index: true
    },
    responses: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },
    // Copy in the form's Google Sheet: "none" (no sheet), "sent" or "failed".
    sheetSync: {
      status: {
        type: String,
        enum: ["none", "sent", "failed"],
        default: "none"
      },
      error: {
        type: String,
        default: ""
      }
    }
  },
  { timestamps: true }
);

// One response per devotee per form. The database enforces this, so it
// also holds when two submissions arrive at the same moment.
formResponseSchema.index({ formId: 1, devoteeId: 1 }, { unique: true });

module.exports = mongoose.model("FormResponse", formResponseSchema);
