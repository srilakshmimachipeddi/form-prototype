
const express = require("express");
const cors = require("cors");
require("dotenv").config();
const importRoutes = require("./routes/importRoutes");
const devoteeRoutes = require("./routes/devoteeRoutes");
const formRoutes = require("./routes/formRoutes");
const masterSheetRoutes = require("./routes/masterSheetRoutes");
const connectDB = require("./config/db");
const { linkPublishedForms } = require("./utils/responseCopies");

const { login, requireAdmin } = require("./middleware/adminAuth");

const app = express();

// Behind Render's proxy: use the visitor's real IP (for login rate limits).
app.set("trust proxy", 1);

app.use(cors());
app.use(express.json());

app.post("/api/admin/login", login);
app.get("/api/admin/session", requireAdmin, (req, res) => {
  res.json({ success: true });
});

app.use("/api/import", importRoutes);
app.use("/api/devotees", devoteeRoutes);
app.use("/api/forms", formRoutes);
app.use("/api/master-sheet", masterSheetRoutes);
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "HKV Devotee Management API is running"
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    status: "healthy",
    database: "connected"
  });
});

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Published forms without a tab in the master spreadsheet get one.
  linkPublishedForms({ retryClaimed: true })
    .then((linked) => linked && console.log(`Linked ${linked} form(s) to the master sheet`))
    .catch((error) => console.error("Linking forms failed:", error.message));
};

startServer();
