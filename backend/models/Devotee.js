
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
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model("Devotee", devoteeSchema);
