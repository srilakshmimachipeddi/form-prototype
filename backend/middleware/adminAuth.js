
const crypto = require("crypto");

// One shared admin password, set as ADMIN_PASSWORD on the server.
// Logging in returns a signed token that is valid for TOKEN_DAYS days.
// Changing ADMIN_PASSWORD (or AUTH_SECRET) logs everyone out.

const TOKEN_DAYS = 7;

const getPassword = () => process.env.ADMIN_PASSWORD || "";

const signingKey = () =>
  crypto
    .createHash("sha256")
    .update(`${process.env.AUTH_SECRET || ""}:${getPassword()}`)
    .digest();

const sign = (payload) =>
  crypto.createHmac("sha256", signingKey()).update(payload).digest("base64url");

const safeEqual = (a, b) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

const createToken = () => {
  const payload = Buffer.from(
    JSON.stringify({ exp: Date.now() + TOKEN_DAYS * 24 * 60 * 60 * 1000 })
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
};

const verifyToken = (token) => {
  const [payload, signature] = String(token || "").split(".");
  if (!payload || !signature || !safeEqual(signature, sign(payload))) {
    return false;
  }

  try {
    const { exp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof exp === "number" && exp > Date.now();
  } catch {
    return false;
  }
};

// Slow down password guessing: 10 failed attempts per IP per 15 minutes.
const failedAttempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

const tooManyAttempts = (ip) => {
  const entry = failedAttempts.get(ip);
  if (!entry || entry.resetAt < Date.now()) return false;
  return entry.count >= MAX_FAILURES;
};

const recordFailure = (ip) => {
  const entry = failedAttempts.get(ip);
  if (!entry || entry.resetAt < Date.now()) {
    failedAttempts.set(ip, { count: 1, resetAt: Date.now() + WINDOW_MS });
  } else {
    entry.count++;
  }
};

const login = (req, res) => {
  if (!getPassword()) {
    return res.status(503).json({
      success: false,
      message: "Admin password is not set on the server (ADMIN_PASSWORD)."
    });
  }

  if (tooManyAttempts(req.ip)) {
    return res.status(429).json({
      success: false,
      message: "Too many wrong attempts. Try again in 15 minutes."
    });
  }

  if (!safeEqual(req.body?.password || "", getPassword())) {
    recordFailure(req.ip);
    return res.status(401).json({
      success: false,
      message: "Wrong password."
    });
  }

  failedAttempts.delete(req.ip);
  return res.json({ success: true, token: createToken() });
};

// Middleware for every admin-only route.
const requireAdmin = (req, res, next) => {
  if (!getPassword()) {
    return res.status(503).json({
      success: false,
      message: "Admin password is not set on the server (ADMIN_PASSWORD)."
    });
  }

  const header = req.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";

  if (!verifyToken(token)) {
    return res.status(401).json({
      success: false,
      message: "Please log in as admin."
    });
  }

  return next();
};

module.exports = { login, requireAdmin };
