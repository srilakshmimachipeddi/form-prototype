import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { AlertCircle, CheckCircle2, UserPlus } from "lucide-react";
import { API } from "./api";

// Pick which master data columns a new devotee fills in when they register.
export default function RegistrationFieldsSettings() {
  const [available, setAvailable] = useState([]);
  const [usingSheet, setUsingSheet] = useState(false);
  const [chosen, setChosen] = useState({}); // header -> { required }
  const [savedKey, setSavedKey] = useState("");
  const [filter, setFilter] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const toMap = (fields) =>
    Object.fromEntries(fields.map((field) => [field.header, { required: field.required }]));

  useEffect(() => {
    axios
      .get(`${API}/master-sheet/registration-fields`)
      .then((result) => {
        setAvailable(result.data.available);
        setUsingSheet(result.data.usingSheet);
        const map = toMap(result.data.chosen.filter((field) => field.core !== "name"));
        setChosen(map);
        setSavedKey(JSON.stringify(map));
      })
      .catch(() => setMessage({ error: "Could not load the master data columns." }))
      .finally(() => setLoaded(true));
  }, []);

  const asked = (header) => header === "Name" || Boolean(chosen[header]);

  const toggle = (column) => {
    setMessage(null);
    setChosen((current) => {
      const next = { ...current };
      if (next[column.header]) delete next[column.header];
      else next[column.header] = { required: false };
      return next;
    });
  };

  const toggleRequired = (column) => {
    setMessage(null);
    setChosen((current) => ({
      ...current,
      [column.header]: { required: !current[column.header]?.required }
    }));
  };

  const fieldsToSave = () =>
    available
      .filter((column) => column.core !== "name" && chosen[column.header])
      .map((column) => ({
        header: column.header,
        core: column.core,
        required: chosen[column.header].required
      }));

  const save = async (clear = false) => {
    setBusy(true);
    setMessage(null);
    try {
      const fields = clear ? [] : fieldsToSave();
      const body = fields.length
        ? [{ header: "Name", core: "name", required: true }, ...fields]
        : [];
      const result = await axios.put(`${API}/master-sheet/registration-fields`, {
        fields: body
      });
      const map = toMap(result.data.chosen.filter((field) => field.core !== "name"));
      setChosen(map);
      setSavedKey(JSON.stringify(map));
      setMessage({
        ok: result.data.chosen.length
          ? `Saved. New devotees fill in ${result.data.chosen.length} details.`
          : "Saved. New devotees get the short registration (name, city, district, address)."
      });
    } catch (err) {
      setMessage({ error: err.response?.data?.message || "Could not save." });
    } finally {
      setBusy(false);
    }
  };

  const shown = useMemo(() => {
    const text = filter.trim().toLowerCase();
    return text
      ? available.filter((column) => column.header.toLowerCase().includes(text))
      : available;
  }, [available, filter]);

  const changed = JSON.stringify(chosen) !== savedKey;
  const count = Object.keys(chosen).length + 1;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center gap-3">
        <UserPlus className="text-blue-600" size={25} />
        <div>
          <h2 className="font-semibold text-slate-900">New devotee registration</h2>
          <p className="text-sm text-slate-500">
            Tick the master data details a new devotee fills in when their
            mobile number isn't found. Their answers also fill matching
            questions in every form.
          </p>
        </div>
      </div>

      {usingSheet && (
        <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          The Google master sheet is connected. Your ticks apply to it too;
          if nothing is ticked, new devotees fill in all of its columns.
        </p>
      )}

      {!loaded ? (
        <p className="mt-4 text-sm text-slate-500">Loading columns…</p>
      ) : available.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No master data imported yet.</p>
      ) : (
        <>
          <input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Search columns"
            className="mt-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="mt-3 max-h-96 overflow-y-auto rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="w-14 px-3 py-2">Ask</th>
                  <th className="px-3 py-2">Column</th>
                  <th className="w-24 px-3 py-2">Filled for</th>
                  <th className="w-20 px-3 py-2">Required</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((column) => {
                  const isName = column.core === "name";
                  return (
                    <tr key={column.header} className="border-t border-slate-100">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label={`Ask ${column.header}`}
                          checked={asked(column.header)}
                          disabled={isName}
                          onChange={() => toggle(column)}
                          className="h-4 w-4 accent-blue-600"
                        />
                      </td>
                      <td className="px-3 py-2 text-slate-800">
                        <span className="line-clamp-2" title={column.header}>
                          {column.header}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-500">{column.count}</td>
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label={`${column.header} required`}
                          checked={isName || Boolean(chosen[column.header]?.required)}
                          disabled={isName || !chosen[column.header]}
                          onChange={() => toggleRequired(column)}
                          className="h-4 w-4 accent-blue-600"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Name is always asked. Mobile number comes from the number they
            typed. {count > 1 ? `${count} details ticked.` : ""}
          </p>

          {message?.error && (
            <p className="mt-3 flex items-start gap-1.5 text-sm text-red-600">
              <AlertCircle size={16} className="mt-0.5 shrink-0" /> {message.error}
            </p>
          )}
          {message?.ok && (
            <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
              <CheckCircle2 size={16} /> {message.ok}
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => save(false)}
              disabled={busy || !changed}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Save registration details
            </button>
            {savedKey !== "{}" && (
              <button
                type="button"
                onClick={() => save(true)}
                disabled={busy}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Use the short registration
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
