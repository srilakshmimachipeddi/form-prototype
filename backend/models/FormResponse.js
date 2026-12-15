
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
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("FormResponse", formResponseSchema);
