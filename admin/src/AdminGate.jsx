import { useEffect, useState } from "react";
import axios from "axios";
import { AlertCircle, Loader2, Lock } from "lucide-react";
import {
  API,
  clearAdminToken,
  getAdminToken,
  setAdminToken
} from "./api";

// Shows the admin dashboard only after a successful login.
export default function AdminGate({ children }) {
  const [state, setState] = useState(getAdminToken() ? "checking" : "login");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Check a saved login is still valid.
  useEffect(() => {
    if (state !== "checking") return;
    axios
      .get(`${API}/admin/session`)
      .then(() => setState("ready"))
      .catch((err) => {
        if (err.response?.status === 401) {
          clearAdminToken();
          setState("login");
        } else {
          setError(
            err.response?.data?.message ||
              "Could not reach the server. It may be waking up; try again in a minute."
          );
          setState("login");
        }
      });
  }, [state]);

  // Logged out (button, expiry or password change): show the login screen.
  useEffect(() => {
    const onLogout = () => {
      setPassword("");
      setState("login");
    };
    window.addEventListener("hkv-admin-logout", onLogout);
    return () => window.removeEventListener("hkv-admin-logout", onLogout);
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (!password) {
      setError("Enter the admin password.");
      return;
    }

    setBusy(true);
    try {
      const result = await axios.post(`${API}/admin/login`, { password });
      setAdminToken(result.data.token);
      setPassword("");
      setState("ready");
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Could not reach the server. It may be waking up; try again in a minute."
      );
    } finally {
      setBusy(false);
    }
  };

  if (state === "ready") return children;

  return (
    <div className="grid min-h-screen place-items-center bg-[#f5f7fb] px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"
      >
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#2457a7] text-lg font-bold text-white">
            A
          </div>
          <div className="leading-tight">
            <p className="text-sm font-bold tracking-wide text-slate-900">
              AIKYA VIDYA
            </p>
            <p className="text-xs text-slate-500">Management Portal</p>
          </div>
        </div>

        {state === "checking" ? (
          <div className="mt-8 flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="animate-spin" size={18} /> Checking your login…
          </div>
        ) : (
          <>
            <div className="mt-7 flex items-center gap-2">
              <Lock size={18} className="text-[#2457a7]" />
              <h2 className="text-lg font-semibold text-slate-900">Admin login</h2>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              Enter the admin password to open the dashboard.
            </p>

            <input
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Admin password"
              className="mt-5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-[#2457a7] focus:ring-2 focus:ring-blue-100"
            />

            {error && (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-red-600">
                <AlertCircle size={15} /> {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2457a7] px-5 py-2.5 font-semibold text-white hover:bg-[#194888] disabled:opacity-60"
            >
              {busy ? <Loader2 className="animate-spin" size={18} /> : "Log in"}
            </button>
          </>
        )}
      </form>
    </div>
  );
}
