
const Devotee = require("../models/Devotee");
const normalizePhone = require("../utils/normalizePhone");
const master = require("../utils/masterSheet");
const { getChosenFields } = require("../utils/registrationFields");
const { storageKey, sameHeader } = require("../utils/headers");

// Find an existing devotee using their phone number
const lookupDevotee = async (req, res) => {
  try {
    const phone = normalizePhone(req.query.phone);

    if (phone.length < 10 || phone.length > 15) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid phone number"
      });
    }

    const devotee = await Devotee.findOne({
      normalizedPhone: phone,
      isActive: true
    }).select("devoteeId name phone city district address");

    if (!devotee) {
      return res.status(404).json({
        success: false,
        exists: false,
        message: "No existing devotee found"
      });
    }

    return res.status(200).json({
      success: true,
      exists: true,
      data: devotee
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to look up devotee"
    });
  }
};

// Public form: find a devotee by phone. Returns only what the profile card
// shows (ID, name, city, district), never the address or masterData, so
// typing someone's number reveals as little as possible.
const lookupDevoteePublic = async (req, res) => {
  try {
    const phone = normalizePhone(req.query.phone);

    if (phone.length < 10 || phone.length > 15) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid phone number"
      });
    }

    const devotee = await Devotee.findOne({
      normalizedPhone: phone,
      isActive: true
    }).select("devoteeId name city district -_id");

    if (!devotee) {
      return res.status(404).json({
        success: false,
        exists: false,
        message: "No existing devotee found"
      });
    }

    return res.status(200).json({
      success: true,
      exists: true,
      data: {
        devoteeId: devotee.devoteeId,
        name: devotee.name,
        city: devotee.city || "",
        district: devotee.district || ""
      }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to look up devotee"
    });
  }
};

// Register a new devotee
// Public: register a new devotee. With a master sheet set up, the form
// sends `details`: an answer for each master sheet column.
const registerDevotee = async (req, res) => {
  try {
    const { phone } = req.body;
    const normalizedPhone = normalizePhone(phone);

    if (normalizedPhone.length < 10 || normalizedPhone.length > 15) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid phone number"
      });
    }

    let sheet = null;
    try {
      sheet = await master.getMasterSheet();
    } catch (error) {
      console.error("Master sheet unavailable:", error.message);
    }

    const details = req.body.details && typeof req.body.details === "object"
      ? req.body.details
      : null;

    let { name, city, district, address } = req.body;
    const masterData = {};

    if (sheet && details) {
      for (const header of sheet.headers) {
        if (sameHeader(header, sheet.settings.phoneColumn)) continue;
        const value = String(master.valueByHeader(details, header) ?? "")
          .trim()
          .slice(0, 1000);
        if (value) masterData[storageKey(header)] = value;
      }
      name = master.valueByHeader(details, sheet.settings.nameColumn);
      city = master.valueByHeader(details, "City") || city;
      district = master.valueByHeader(details, "District") || district;
      address = master.valueByHeader(details, "Address") || address;
      masterData[storageKey(sheet.settings.phoneColumn)] = normalizedPhone;
    } else if (details) {
      // Columns chosen from the imported master data.
      const chosen = await getChosenFields();
      const profile = { name, city, district, address };
      for (const field of chosen) {
        const value = String(master.valueByHeader(details, field.header) ?? "")
          .trim()
          .slice(0, 1000);
        if (field.required && !value) {
          return res.status(400).json({
            success: false,
            message: `${field.header} is required`
          });
        }
        if (!value) continue;
        if (field.core) {
          profile[field.core] = value;
        } else {
          masterData[storageKey(field.header)] = value;
        }
      }
      ({ name, city, district, address } = profile);
    }

    name = String(name || "").trim();
    if (!name) {
      return res.status(400).json({
        success: false,
        message: sheet && details
          ? `${sheet.settings.nameColumn} is required`
          : "Name is required"
      });
    }

    const existing = await Devotee.findOne({ normalizedPhone });

    if (existing || sheet?.byPhone.has(normalizedPhone)) {
      return res.status(409).json({
        success: false,
        message: "This mobile number is already registered",
        devoteeId: existing?.devoteeId
      });
    }

    const devotee = await Devotee.create({
      name,
      phone: String(phone).trim(),
      normalizedPhone,
      city: String(city || "").trim(),
      district: String(district || "").trim(),
      address: String(address || "").trim(),
      masterData
    });

    return res.status(201).json({
      success: true,
      message: "Devotee registered successfully",
      data: {
        devoteeId: devotee.devoteeId,
        name: devotee.name,
        phone: devotee.phone
      }
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to register devotee"
    });
  }
};


const suggestDevotees = async (req, res) => {
  try {
    const phone = normalizePhone(req.query.phone);

    if (phone.length < 4 || phone.length >= 10) {
      return res.status(400).json({
        success: false,
        message: "Enter between 4 and 9 digits."
      });
    }

    const devotees = await Devotee.find({
      normalizedPhone: { $regex: `^${phone}` },
      isActive: true
    })
      .select("devoteeId name phone city district")
      .limit(8)
      .lean();

    return res.status(200).json({
      success: true,
      results: devotees.map((devotee, index) => ({
        id: devotee.devoteeId || index,
        name: devotee.name,
        phone: devotee.phone,
        lookupPhone: devotee.phone,
        city: devotee.city || "",
        district: devotee.district || ""
      }))
    });
  } catch (error) {
    console.error("Devotee suggestions error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load suggestions."
    });
  }
};


module.exports = {
  lookupDevotee,
  lookupDevoteePublic,
  registerDevotee,
  suggestDevotees
};
