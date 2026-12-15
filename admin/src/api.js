// Backend address. Set VITE_API_URL (e.g. in admin/.env or in the hosting
// settings) when the backend runs somewhere other than this computer.
// Both "https://host" and "https://host/api" work.
const configured = (import.meta.env.VITE_API_URL || "http://localhost:5000")
  .trim()
  .replace(/\/+$/, "");

export const API = configured.endsWith("/api") ? configured : `${configured}/api`;
