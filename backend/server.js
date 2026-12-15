
const express = require("express");
const cors = require("cors");
require("dotenv").config();
const importRoutes = require("./routes/importRoutes");
const devoteeRoutes = require("./routes/devoteeRoutes");
const formRoutes = require("./routes/formRoutes");
const connectDB = require("./config/db");

const app = express();


app.use(cors());
app.use(express.json());
app.use("/api/import", importRoutes);
app.use("/api/devotees", devoteeRoutes);
app.use("/api/forms", formRoutes);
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
};

startServer();
