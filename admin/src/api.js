import axios from "axios";

// Backend address. Set VITE_API_URL (e.g. in admin/.env or in the hosting
// settings) when the backend runs somewhere other than this computer.
// Both "https://host" and "https://host/api" work.
const configured = (import.meta.env.VITE_API_URL || "http://localhost:5000")
  .trim()
  .replace(/\/+$/, "");

export const API = configured.endsWith("/api") ? configured : `${configured}/api`;

// ---- Admin login token ----
const TOKEN_KEY = "hkv-admin-token";

export const getAdminToken = () => localStorage.getItem(TOKEN_KEY) || "";
export const setAdminToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearAdminToken = () => localStorage.removeItem(TOKEN_KEY);

// Send the admin token with every request to our backend. Public form
// visitors have no token, so nothing is sent for them.
axios.interceptors.request.use((config) => {
  const token = getAdminToken();
  if (token && String(config.url || "").startsWith(API)) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// If the server says the login is missing or expired, go back to the
// login screen (admin pages only; the public form never gets a 401).
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && getAdminToken()) {
      clearAdminToken();
      window.dispatchEvent(new Event("hkv-admin-logout"));
    }
    return Promise.reject(error);
  }
);
