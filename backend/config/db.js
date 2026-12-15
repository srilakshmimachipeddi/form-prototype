const mongoose = require("mongoose");
const dns = require("dns");

const dnsServers = process.env.DNS_SERVERS
  ?.split(",")
  .map(server => server.trim())
  .filter(Boolean);

if (dnsServers?.length) {
  dns.setServers(dnsServers);
}

const connectDB = async () => {
  try {
    const connection = await mongoose.connect(
      process.env.MONGO_URI,
      { serverSelectionTimeoutMS: 15000 }
    );

    console.log("MongoDB connected successfully!");
    console.log("Database:", connection.connection.name);
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  }
};

module.exports = connectDB;