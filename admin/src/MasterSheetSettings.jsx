import { useEffect, useState } from "react";
import axios from "axios";
import { AlertCircle, CheckCircle2, ExternalLink, Sheet } from "lucide-react";
import { API } from "./api";

// The master sheet: one Google Sheet of all devotees, used by every form.
export default function MasterSheetSettings() {
  const [saved, setSaved] = useState(null);
  const [url, setUrl] = useState("");
  const [headers, setHeaders] = useState([]);
  const [phoneColumn, setPhoneColumn] = useState("");
  const [nameColumn, setNameColumn] = useState("");
  const [extraColumns, setExtraColumns] = useState({
    cityColumn: "",
    districtColumn: "",
    addressColumn: ""
  });
  const [status, setStatus] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [registrations, setRegistrations] = useState(null);
  const [copying, setCopying] = useState(false);

  const show = (data) => {
    setRegistrations(data.registrations || null);
    setSaved(data.settings);
    setUrl(data.settings.url);
    setPhoneColumn(data.settings.phoneColumn);
    setNameColumn(data.settings.nameColumn);
    // A column renamed or removed in the sheet shows as "None", so clear it.
    const sheetHeaders = data.sheet?.headers || [];
    const inSheet = (column) =>
      column && (!sheetHeaders.length || sheetHeaders.includes(column)) ? column : "";
    setExtraColumns({
      cityColumn: inSheet(data.settings.cityColumn),
      districtColumn: inSheet(data.settings.districtColumn),
      addressColumn: inSheet(data.settings.addressColumn)
    });
    setHeaders(sheetHeaders);
    setStatus(data.sheet);
    setError(data.error || "");
  };

  useEffect(() => {
    axios
      .get(`${API}/master-sheet`)
      .then((result) => show(result.data))
      .catch(() => setError("Could not load the master sheet settings."))
      .finally(() => setLoaded(true));
  }, []);

  const check = async () => {
    setBusy(true);
    setError("");
    setStatus(null);
    try {
      const result = await axios.post(`${API}/master-sheet/check`, { url });
      setHeaders(result.data.sheet.headers);
      if (!result.data.sheet.headers.includes(phoneColumn)) setPhoneColumn("");
      if (!result.data.sheet.headers.includes(nameColumn)) setNameColumn("");
      setExtraColumns((current) =>
        Object.fromEntries(
          Object.entries(current).map(([key, value]) => [
            key,
            result.data.sheet.headers.includes(value) ? value : ""
          ])
        )
      );
    } catch (err) {
      setHeaders([]);
      setError(err.response?.data?.message || "Could not open the sheet.");
    } finally {
      setBusy(false);
    }
  };

  const save = async (clear = false) => {
    setBusy(true);
    setError("");
    try {
      const body = clear
        ? { url: "" }
        : { url, phoneColumn, nameColumn, ...extraColumns };
      await axios.put(`${API}/master-sheet`, body);
      const result = await axios.get(`${API}/master-sheet`);
      show(result.data);
    } catch (err) {
      setError(err.response?.data?.message || "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  const copyPending = async () => {
    setCopying(true);
    try {
      await axios.post(`${API}/master-sheet/registrations/sync`);
      const result = await axios.get(`${API}/master-sheet`);
      show(result.data);
    } catch (err) {
      setRegistrations((current) => ({
        ...current,
        error: err.response?.data?.message || "Could not copy."
      }));
    } finally {
      setCopying(false);
    }
  };

  const changed =
    !saved ||
    url !== saved.url ||
    phoneColumn !== saved.phoneColumn ||
    nameColumn !== saved.nameColumn ||
    Object.entries(extraColumns).some(([key, value]) => value !== (saved[key] || ""));

  const select = (value, onChange, empty = "Choose a column") => (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
    >
      <option value="">{empty}</option>
      {headers.map((header) => (
        <option key={header} value={header}>
          {header}
        </option>
      ))}
    </select>
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center gap-3">
        <Sheet className="text-green-600" size={25} />
        <div>
          <h2 className="font-semibold text-slate-900">Google master sheet</h2>
          <p className="text-sm text-slate-500">
            The sheet of all devotees, used by every form.
          </p>
        </div>
      </div>

      <label className="mb-1.5 mt-4 block text-sm font-medium text-slate-700">
        Sheet link
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
            setHeaders([]);
            setStatus(null);
          }}
          placeholder={loaded ? "https://docs.google.com/spreadsheets/d/..." : "Loading…"}
          disabled={!loaded}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
        />
        <button
          type="button"
          onClick={check}
          disabled={!url.trim() || busy}
          className="shrink-0 whitespace-nowrap rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {busy ? "Checking…" : "Check sheet"}
        </button>
      </div>

      {headers.length > 0 && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Mobile number column *
            </label>
            {select(phoneColumn, setPhoneColumn)}
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Name column *
            </label>
            {select(nameColumn, setNameColumn)}
          </div>
          {[
            ["cityColumn", "City column"],
            ["districtColumn", "District column"],
            ["addressColumn", "Address column"]
          ].map(([key, label]) => (
            <div key={key}>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                {label} <span className="font-normal text-slate-400">(optional)</span>
              </label>
              {select(
                extraColumns[key],
                (value) => setExtraColumns((current) => ({ ...current, [key]: value })),
                "None"
              )}
            </div>
          ))}
        </div>
      )}

      {error && (
        <p className="mt-3 flex items-start gap-1.5 text-sm text-red-600">
          <AlertCircle size={16} className="mt-0.5 shrink-0" /> {error}
        </p>
      )}

      {status && !changed && (
        <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          <CheckCircle2 size={16} /> Connected: {status.rows} devotees,{" "}
          {status.numbers} mobile numbers, {status.headers.length} columns.
          {saved?.url && (
            <a
              href={saved.url}
              target="_blank"
              rel="noreferrer"
              className="ml-1 inline-flex items-center gap-1 underline"
            >
              Open <ExternalLink size={13} />
            </a>
          )}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {headers.length > 0 && changed && (
          <button
            type="button"
            onClick={() => save(false)}
            disabled={busy || !phoneColumn || !nameColumn}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Save master sheet
          </button>
        )}
        {saved?.url && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Stop using this master sheet?")) save(true);
            }}
            disabled={busy}
            className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
          >
            Remove
          </button>
        )}
      </div>

      {saved?.url && (registrations?.pending > 0 || registrations?.error) && (
        <div className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {registrations.pending > 0 && (
            <p className="flex flex-wrap items-center gap-2">
              {registrations.pending} new registration{registrations.pending === 1 ? " is" : "s are"} not
              in the sheet yet.
              <button type="button" onClick={copyPending} disabled={copying}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-sm font-medium hover:bg-amber-100 disabled:opacity-50">
                {copying ? "Copying…" : "Copy now"}
              </button>
            </p>
          )}
          {registrations.error && (
            <p className="mt-1 flex items-start gap-1.5 text-red-600">
              <AlertCircle size={16} className="mt-0.5 shrink-0" /> {registrations.error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
