
const mongoose = require("mongoose");
const { randomUUID } = require("crypto");

const devoteeSchema = new mongoose.Schema(
  {
    devoteeId: {
      type: String,
      default: () => `HKV-${randomUUID()}`,
      unique: true,
      immutable: true
    },

    name: {
      type: String,
      required: true,
      trim: true
    },

    phone: {
      type: String,
      required: true,
      trim: true,
      index: true
    },

    normalizedPhone: {
        type: String,
        required: true,
        index: true
    },

    city: {
      type: String,
      trim: true,
      default: ""
    },

    district: {
      type: String,
      trim: true,
      default: ""
    },

    address: {
      type: String,
      trim: true,
      default: ""
    },
    masterData: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },

    isActive: {
      type: Boolean,
      default: true
    },

    // "website" for devotees who registered on a form.
    source: {
      type: String,
      default: ""
    },

    // Copy in the master spreadsheet's "New Registrations" tab:
    // "none", "sent" or "failed".
    sheetSync: {
      status: { type: String, default: "none" },
      error: { type: String, default: "" }
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model("Devotee", devoteeSchema);
