
const Devotee = require("../models/Devotee");
const normalizePhone = require("../utils/normalizePhone");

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
const registerDevotee = async (req, res) => {
  try {
    const { name, phone, city, district, address } = req.body;
    const normalizedPhone = normalizePhone(phone);

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: "Name is required"
      });
    }

    if (normalizedPhone.length < 10 || normalizedPhone.length > 15) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid phone number"
      });
    }

    const existing = await Devotee.findOne({ normalizedPhone });

    if (existing) {
      return res.status(409).json({
        success: false,
        message: "A devotee with this phone number already exists",
        devoteeId: existing.devoteeId
      });
    }

    const devotee = await Devotee.create({
      name: name.trim(),
      phone: String(phone).trim(),
      normalizedPhone,
      city,
      district,
      address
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
