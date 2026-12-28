
import { useState } from "react";
import axios from "axios";
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2
} from "lucide-react";
import { API } from "./api";
import MasterSheetSettings from "./MasterSheetSettings";
import RegistrationFieldsSettings from "./RegistrationFieldsSettings";

export default function MasterDataImport() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [mapping, setMapping] = useState({
    name: "",
    phone: "",
    city: "",
    district: "",
    address: ""
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [importResult, setImportResult] = useState(null);

  // Without a mapping the server suggests one; with a mapping it re-checks
  // every row using the admin's chosen columns.
  const uploadPreview = async (chosenMapping) => {
    if (!file) {
      setMessage("Please select a CSV file first.");
      return;
    }

    setLoading(true);
    setMessage("");
    setImportResult(null);
    if (!chosenMapping) setPreview(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      if (chosenMapping) {
        formData.append("mapping", JSON.stringify(chosenMapping));
      }

      const response = await axios.post(
        `${API}/import/preview`,
        formData
      );

      setPreview(response.data);
      setMapping(response.data.mapping);
    } catch (error) {
      setMessage(
        error.response?.data?.message || "Unable to preview CSV."
      );
    } finally {
      setLoading(false);
    }
  };

  const updateMapping = (field, value) => {
    const next = { ...mapping, [field]: value };
    setMapping(next);
    uploadPreview(next);
  };

  const commitImport = async () => {
    if (!file || !preview) return;

    if (!mapping.name || !mapping.phone) {
      setMessage("Name and Phone column mapping are required.");
      return;
    }

    const confirmed = window.confirm(
      "Import eligible records into the prototype database?"
    );

    if (!confirmed) return;

    setLoading(true);
    setMessage("");

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mapping", JSON.stringify(mapping));

      const response = await axios.post(
        `${API}/import/commit`,
        formData
      );

      setImportResult(response.data.result);
      setMessage(response.data.message);
    } catch (error) {
      setMessage(
        error.response?.data?.message || "Import failed."
      );
    } finally {
      setLoading(false);
    }
  };

  const isMapped = Boolean(mapping.name && mapping.phone);

  const mappingFields = [
    { key: "name", label: "Name", required: true },
    { key: "phone", label: "Phone", required: true },
    { key: "city", label: "City" },
    { key: "district", label: "District" },
    { key: "address", label: "Address" }
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold tracking-widest text-blue-600">
          DATA MANAGEMENT
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          Master Data Import
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Upload, preview and import devotee records into the
          prototype database.
        </p>
      </div>

      <MasterSheetSettings />

      <RegistrationFieldsSettings />

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <FileSpreadsheet className="text-green-600" size={25} />
          <div>
            <h2 className="font-semibold text-slate-900">
              Upload CSV file
            </h2>
            <p className="text-sm text-slate-500">
              CSV files only · Maximum size 5 MB
            </p>
          </div>
        </div>

        <input
          type="file"
          accept=".csv,text/csv"
          className="mt-5 block w-full rounded-lg border border-slate-300 p-3 text-sm"
          onChange={event => {
            setFile(event.target.files?.[0] || null);
            setPreview(null);
            setImportResult(null);
            setMessage("");
          }}
        />

        {file && (
          <p className="mt-2 text-sm text-slate-600">
            Selected: {file.name}
          </p>
        )}

        <button
          type="button"
          onClick={() => uploadPreview()}
          disabled={!file || loading}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
        >
          <Upload size={17} />
          {loading ? "Please wait..." : "Preview CSV"}
        </button>
      </div>

      {message && (
        <div className="rounded-lg bg-blue-50 p-4 text-sm text-blue-800">
          {message}
        </div>
      )}

      {preview && (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-semibold text-slate-900">
              Map CSV Columns
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              The file has {preview.summary.total} rows and{" "}
              {preview.columns.length} columns. Choose which column holds
              each profile field. Other columns will be saved in masterData.
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {mappingFields.map(field => (
                <label key={field.key} className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-700">
                    {field.label}
                    {field.required ? " *" : ""}
                  </span>

                  <select
                    value={mapping[field.key]}
                    onChange={event =>
                      updateMapping(field.key, event.target.value)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm"
                  >
                    <option value="">Not mapped</option>
                    {preview.columns.map(column => (
                      <option key={column} value={column}>
                        {column}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </div>

          {!isMapped ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
              Choose the <strong>Name</strong> and <strong>Phone</strong>{" "}
              columns above to check the records.
            </div>
          ) : (
          <>
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-semibold text-slate-900">
              Import Summary
            </h2>

            <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
              {[
                ["Total rows", preview.summary.total],
                ["Ready to import", preview.summary.ready],
                ["Already in database", preview.summary.alreadyInDatabase],
                ["Repeated in file", preview.summary.duplicateInFile],
                ["Invalid", preview.summary.invalid]
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-slate-50 p-4">
                  <p className="text-sm text-slate-500">{label}</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {value}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-semibold text-slate-900">
              Record Preview
            </h2>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="p-3">Row</th>
                    <th className="p-3">Name</th>
                    <th className="p-3">Phone</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.previewRows.map(row => (
                    <tr key={row.row} className="border-t">
                      <td className="p-3">{row.row}</td>
                      <td className="p-3">{row.name || "—"}</td>
                      <td className="p-3">{row.phone || "—"}</td>
                      <td className="p-3">
                        <span className={
                          row.status === "ready"
                            ? "text-green-700"
                            : "text-amber-700"
                        }>
                          {row.status}
                        </span>
                        {row.reason && (
                          <p className="text-xs text-slate-500">
                            {row.reason}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Showing up to 10 records. The import summary covers all records.
            </p>
          </div>

          <button
            type="button"
            onClick={commitImport}
            disabled={loading || preview.summary.ready === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-green-700 px-5 py-3 font-semibold text-white hover:bg-green-800 disabled:opacity-50"
          >
            <CheckCircle2 size={18} />
            {loading
              ? "Please wait..."
              : `Import ${preview.summary.ready} Eligible Records`}
          </button>
          </>
          )}
        </>
      )}

      {importResult && (
        <div className="rounded-xl border border-green-200 bg-green-50 p-6">
          <h2 className="font-semibold text-green-900">
            Import completed
          </h2>
          <p className="mt-2 text-sm text-green-800">
            Imported: {importResult.imported} · Skipped: {importResult.skipped}
          </p>
        </div>
      )}
    </div>
  );
}
