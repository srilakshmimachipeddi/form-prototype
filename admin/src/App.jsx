
import MasterDataImport from "./MasterDataImport";
import { useEffect, useState } from "react";
import axios from "axios";
import {
  LayoutDashboard, Users, FileText, ClipboardList,
  Plus, Search, Bell, Menu, X, Eye, Trash2,
  Send, ChevronRight, CalendarDays, CheckCircle2,
  Clock, Settings, LogOut, ArrowLeft, Upload, Link2, Sheet,
  ExternalLink, AlertCircle
} from "lucide-react";
import { API, clearAdminToken } from "./api";
import "./index.css";

function App() {
  const [page, setPage] = useState("dashboard");
  const [forms, setForms] = useState([]);
  const [responses, setResponses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedForm, setSelectedForm] = useState(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notice, setNotice] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [fields, setFields] = useState([]);
  const [editingFormId, setEditingFormId] = useState(null);
  const [editingStatus, setEditingStatus] = useState("draft");
  const [showPreview, setShowPreview] = useState(false);

  const [googleSheetUrl, setGoogleSheetUrl] = useState("");
  const [sheetPhoneColumn, setSheetPhoneColumn] = useState("Mobile Number");
  const [sheetCheck, setSheetCheck] = useState(null);
  const [googleStatus, setGoogleStatus] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [masterHeaders, setMasterHeaders] = useState([]);
  const [masterConnected, setMasterConnected] = useState(false);
  const [creatingTab, setCreatingTab] = useState(false);

  const [searchPhone, setSearchPhone] = useState("");
  const [devotee, setDevotee] = useState(null);

  const emptyField = () => ({
    fieldId: `field_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    label: "",
    type: "text",
    required: false,
    placeholder: "",
    options: [],
    masterColumn: ""
  });

  const loadForms = async () => {
    try {
      setLoading(true);
      const result = await axios.get(`${API}/forms/admin/all`);
      setForms(result.data.data || []);
    } catch (error) {
      setNotice("Unable to load forms. Check that the backend is running.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadForms();
    axios.get(`${API}/forms/admin/google-sheets`)
      .then(result => setGoogleStatus(result.data))
      .catch(() => setGoogleStatus(null));
    // Columns a question can be filled from: the Google master sheet's,
    // else those of the imported master data.
    axios.get(`${API}/master-sheet`)
      .then(async result => {
        setMasterConnected(Boolean(result.data.settings?.url));
        if (result.data.sheet?.headers?.length) return result.data.sheet.headers;
        const columns = await axios.get(`${API}/master-sheet/registration-fields`);
        return columns.data.available.map(column => column.header);
      })
      .then(headers => setMasterHeaders(headers))
      .catch(() => setMasterHeaders([]));
  }, []);

  const startNewForm = () => {
    setFields([]);
    setTitle("");
    setDescription("");
    setGoogleSheetUrl("");
    setSheetPhoneColumn("Mobile Number");
    setSheetCheck(null);
    setEditingFormId(null);
    setEditingStatus("draft");
    setPage("builder");
  };

  const checkSheet = async () => {
    setSheetCheck({ loading: true });
    try {
      const result = await axios.post(`${API}/forms/admin/check-sheet`, {
        url: googleSheetUrl,
        phoneColumn: sheetPhoneColumn
      });
      setSheetCheck({ data: result.data.data });
    } catch (error) {
      setSheetCheck({
        error: error.response?.data?.message || "Could not check the sheet."
      });
    }
  };

  // A new tab for this form's responses in the master spreadsheet.
  const createResponsesTab = async () => {
    setCreatingTab(true);
    try {
      const result = await axios.post(`${API}/forms/admin/create-sheet-tab`, {
        title: title || "Untitled form"
      });
      setGoogleSheetUrl(result.data.data.url);
      setSheetPhoneColumn("Mobile Number");
      setSheetCheck({ created: result.data.data });
    } catch (error) {
      setSheetCheck({
        error: error.response?.data?.message || "Could not create the tab."
      });
    } finally {
      setCreatingTab(false);
    }
  };

  const syncToSheet = async () => {
    setSyncing(true);
    try {
      const result = await axios.post(
        `${API}/forms/${selectedForm.formId}/sheet-sync`
      );
      const { sent, skipped } = result.data;
      notify(
        `Sent ${sent} response${sent === 1 ? "" : "s"} to the Google Sheet` +
        (skipped ? ` (${skipped} already there).` : ".")
      );
      await viewResponses(selectedForm);
    } catch (error) {
      notify(error.response?.data?.message || "Could not send to the sheet.");
    } finally {
      setSyncing(false);
    }
  };

  const notify = (message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3500);
  };

  
const createForm = async (event) => {
  event.preventDefault();

  if (!title.trim() || fields.length === 0) {
    notify("Add a form title and at least one question.");
    return;
  }

  if (fields.some(field => !field.label.trim())) {
    notify("Please enter a label for every question.");
    return;
  }

  const formData = {
    title,
    description,
    fields,
    googleSheetUrl,
    sheetPhoneColumn
  };

  try {
    if (editingFormId) {
      try {
        await axios.put(`${API}/forms/${editingFormId}`, formData);
      } catch (error) {
        const data = error.response?.data;
        if (!data?.needsConfirmation) throw error;

        // Removing questions that already have answers: ask first.
        const list = data.removedWithAnswers
          .map(item => `• ${item.label} (${item.answers} answers)`)
          .join("\n");
        const ok = window.confirm(
          "These removed questions already have answers:\n\n" + list +
          "\n\nRemove them from the form anyway? Existing answers are kept " +
          "in past submissions."
        );
        if (!ok) return;
        await axios.put(`${API}/forms/${editingFormId}`, {
          ...formData,
          confirmRemove: true
        });
      }
      notify("Form updated successfully!");
    } else {
      await axios.post(`${API}/forms`, formData);
      notify("Form created successfully!");
    }

    setTitle("");
    setDescription("");
    setFields([]);
    setGoogleSheetUrl("");
    setSheetPhoneColumn("Mobile Number");
    setSheetCheck(null);
    setEditingFormId(null);

    await loadForms();
    setPage("forms");

  } catch (error) {
    notify(error.response?.data?.message || "Could not save form.");
  }
};


  const updateStatus = async (form, status) => {
    try {
      await axios.patch(`${API}/forms/${form.formId}/status`, { status });
      notify(`Form ${status} successfully.`);
      await loadForms();
      if (selectedForm?.formId === form.formId) {
        setSelectedForm({ ...form, status });
      }
    } catch (error) {
      notify(error.response?.data?.message || "Could not update form.");
    }
  };

  const copyFormLink = async (form) => {
    const link = `${window.location.origin}/form/${form.formId}`;

    try {
      await navigator.clipboard.writeText(link);
      notify(`Link copied: ${link}`);
    } catch (error) {
      // Clipboard can be blocked (e.g. non-HTTPS); let the admin copy by hand.
      window.prompt("Copy this form link:", link);
    }
  };

  const viewResponses = async (form) => {
    try {
      setLoading(true);
      const result = await axios.get(
        `${API}/forms/${form.formId}/responses`
      );
      setResponses(result.data.data || []);
      setSelectedForm(form);
      setPage("submissions");
    } catch (error) {
      notify("Could not load submissions.");
    } finally {
      setLoading(false);
    }
  };

  const lookupDevotee = async (event) => {
    event.preventDefault();
    setDevotee(null);

    try {
      const result = await axios.get(
        `${API}/devotees/admin/lookup`,
        { params: { phone: searchPhone } }
      );
      setDevotee(result.data.data);
    } catch (error) {
      notify(error.response?.data?.message || "Devotee not found.");
    }
  };

  const editForm = (form) => {
    setEditingStatus(form.status);
    setEditingFormId(form.formId);
    setTitle(form.title);
    setDescription(form.description || "");
    setGoogleSheetUrl(form.googleSheetUrl || "");
    setSheetPhoneColumn(form.sheetPhoneColumn || "Mobile Number");
    setSheetCheck(null);

    setFields(
      form.fields.map(field => ({
        ...field,
        options: field.options || [],
        masterColumn: field.masterColumn || ""
      }))
    );

    setPage("builder");
  };

  const addField = () => setFields(current => [...current, emptyField()]);

  const updateField = (index, key, value) => {
    setFields(current =>
      current.map((field, i) =>
        i === index ? { ...field, [key]: value } : field
      )
    );
  };

  const removeField = (index) => {
    setFields(current => current.filter((_, i) => i !== index));
  };

  const navigation = [
    { id: "dashboard", label: "Overview", icon: LayoutDashboard },
    { id: "devotees", label: "Devotees", icon: Users },
    { id: "forms", label: "Dynamic Forms", icon: FileText },
    { id: "import", label: "Master Data Import", icon: Upload },
    { id: "submissions", label: "Submissions", icon: ClipboardList }
  ];

  const stats = [
    {
      label: "Total Forms",
      value: forms.length,
      icon: FileText,
      color: "blue"
    },
    {
      label: "Published Forms",
      value: forms.filter(form => form.status === "published").length,
      icon: CheckCircle2,
      color: "green"
    },
    {
      label: "Draft Forms",
      value: forms.filter(form => form.status === "draft").length,
      icon: Clock,
      color: "orange"
    },
    {
      label: "Total Submissions",
      value: "—",
      icon: ClipboardList,
      color: "purple"
    }
  ];

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">A</div>
          <div>
            <strong>AIKYA VIDYA</strong>
            <span>Management Portal</span>
          </div>
          <button className="mobile-close" onClick={() => setMobileMenu(false)}>
            <X size={19} />
          </button>
        </div>

        <div className="nav-caption">WORKSPACE</div>
        <nav className="side-nav">
          {navigation.map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`nav-link ${page === item.id ? "active" : ""}`}
                onClick={() => {
                  setPage(item.id);
                  setMobileMenu(false);
                }}
              >
                <Icon size={19} />
                <span>{item.label}</span>
                {page === item.id && <ChevronRight size={16} />}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="nav-caption">SYSTEM</div>
          <button className="nav-link" onClick={() => notify("Settings will be added later.")}>
            <Settings size={19} />
            <span>Settings</span>
          </button>
          <div className="admin-profile">
            <div className="avatar">A</div>
            <div>
              <strong>Prototype Admin</strong>
              <span>Administrator</span>
            </div>
          </div>
          <button
            className="nav-link"
            onClick={() => {
              clearAdminToken();
              window.dispatchEvent(new Event("hkv-admin-logout"));
            }}
          >
            <LogOut size={19} />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      {mobileMenu && (
        <div className="mobile-overlay" onClick={() => setMobileMenu(false)} />
      )}

      <main className="main-area">
        <header className="topbar">
          <button className="menu-button" onClick={() => setMobileMenu(true)}>
            <Menu size={22} />
          </button>
          <div className="breadcrumb">
            <span>Workspace</span>
            <ChevronRight size={15} />
            <strong>{navigation.find(item => item.id === page)?.label || "Create Form"}</strong>
          </div>
          <div className="topbar-right">
            <span className="environment"><span /> Prototype Environment</span>
            <button className="icon-button" onClick={() => notify("No new notifications.")}>
              <Bell size={19} />
            </button>
          </div>
        </header>

        <div className="page-content">
          {notice && <div className="notice">{notice}</div>}

          {page === "dashboard" && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">OVERVIEW</p>
                  <h1>Welcome to AIKYA Vidya</h1>
                  <p className="subheading">Manage devotees, forms and registrations from one place.</p>
                </div>
                <button className="primary-button" onClick={startNewForm}>
                  <Plus size={18} /> Create New Form
                </button>
              </div>

              <section className="stats-grid">
                {stats.map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <div className="stat-card" key={stat.label}>
                      <div className={`stat-icon ${stat.color}`}><Icon size={21} /></div>
                      <span>{stat.label}</span>
                      <strong>{stat.value}</strong>
                    </div>
                  );
                })}
              </section>

              <section className="content-card">
                <div className="section-heading">
                  <div>
                    <h2>Recent Forms</h2>
                    <p>Forms created in your workspace</p>
                  </div>
                  <button className="text-button" onClick={() => setPage("forms")}>
                    View all <ChevronRight size={16} />
                  </button>
                </div>
                <FormTable forms={forms.slice(0, 5)}
                  onPublish={updateStatus}
                  onResponses={viewResponses}
                  onEdit={editForm}
                  onCopyLink={copyFormLink}
                />
              </section>
            </>
          )}

          {page === "forms" && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">FORM MANAGEMENT</p>
                  <h1>Dynamic Forms</h1>
                  <p className="subheading">Create and manage forms for your community.</p>
                </div>
                <button className="primary-button" onClick={startNewForm}>
                  <Plus size={18} /> Create Form
                </button>
              </div>
              <section className="content-card">
                <div className="section-heading">
                  <div><h2>All Forms</h2><p>{forms.length} forms in total</p></div>
                  <button className="secondary-button" onClick={loadForms}>Refresh</button>
                </div>
                <FormTable
                  forms={forms}
                  onPublish={updateStatus}
                  onResponses={viewResponses}
                  onEdit={editForm}
                  onCopyLink={copyFormLink}
                />
              </section>
            </>
          )}

          {page === "builder" && (
            <>
              <div className="page-heading builder-heading">
                <div>
                  <button className="back-button" onClick={() => setPage("forms")}>
                    <ArrowLeft size={16} /> Back to forms
                  </button>
                  <p className="eyebrow">FORM BUILDER</p>
                  <h1>{editingFormId ? "Edit Form" : "Create a New Form"}</h1>
                  <p className="subheading">
                    Add your questions and customise the form.
                  </p>
                  {editingFormId && editingStatus === "published" && (
                    <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                      This form is live. Saved changes appear on its link right away.
                    </p>
                  )}
                </div>

                <div className="builder-top-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => setShowPreview(true)}
                  >
                    <Eye size={17} /> Preview
                  </button>

                  <button
                    className="primary-button"
                    type="submit"
                    form="form-builder"
                  >
                    <CheckCircle2 size={17} />
                    {editingFormId ? "Update Form" : "Save Form"}
                  </button>
                </div>
              </div>
              <form
                id="form-builder"
                onSubmit={createForm}
                className="builder-layout"
              >
              
                <div className="builder-main">
                  <section className="content-card">
                    <h2>Form details</h2>
                    <label className="form-label">Form title *</label>
                    <input className="text-input" value={title}
                      onChange={e => setTitle(e.target.value)}
                      placeholder="e.g. Education Programme Registration" required />
                    <label className="form-label">Description</label>
                    <textarea className="text-input textarea"
                      value={description}
                      onChange={e => setDescription(e.target.value)}
                      placeholder="Explain the purpose of this form..." />
                  </section>

                  {/* Writing responses to a sheet needs the Google key. */}
                  {(googleStatus?.configured || googleSheetUrl) && (
                  <section className="content-card">
                    <div className="section-heading">
                      <div>
                        <h2>Save responses to a Google Sheet (optional)</h2>
                        <p>
                          Every response is added as a row, like Google Forms'
                          linked sheet. Use a new tab in the master sheet, or
                          paste the link of a separate Google Sheet.
                        </p>
                      </div>
                      <Sheet className="text-green-600" size={22} />
                    </div>

                    {googleStatus && !googleStatus.configured && (
                      <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                        Google Sheets is not set up on the server yet
                        (GOOGLE_SERVICE_ACCOUNT_JSON). Forms still work
                        without a sheet.
                      </p>
                    )}

                    {googleStatus?.configured && (
                      <p className="mb-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-slate-700">
                        First share your sheet with{" "}
                        <strong className="break-all">{googleStatus.serviceAccountEmail}</strong>{" "}
                        as an <strong>Editor</strong>.{" "}
                        <button
                          type="button"
                          className="font-medium text-[#2457a7] underline"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(googleStatus.serviceAccountEmail);
                              notify("Email copied.");
                            } catch {
                              window.prompt("Copy this email:", googleStatus.serviceAccountEmail);
                            }
                          }}
                        >
                          Copy email
                        </button>
                      </p>
                    )}

                    {googleStatus?.configured && masterConnected && !googleSheetUrl && (
                      <button type="button" className="primary-button mb-2"
                        disabled={creatingTab} onClick={createResponsesTab}>
                        <Sheet size={17} />
                        {creatingTab ? "Creating…" : "Create a responses tab in the master sheet"}
                      </button>
                    )}

                    {sheetCheck?.created && (
                      <p className="mb-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
                        Created the tab “{sheetCheck.created.title}”.{" "}
                        <a className="underline" href={sheetCheck.created.url}
                          target="_blank" rel="noreferrer">Open it</a>. Save the form
                        to start adding responses there.
                      </p>
                    )}

                    <label className="form-label">
                      Google Sheet link {googleStatus?.configured && masterConnected ? "(or paste a separate sheet)" : ""}
                    </label>
                    <input className="text-input" value={googleSheetUrl}
                      onChange={e => { setGoogleSheetUrl(e.target.value); setSheetCheck(null); }}
                      placeholder="https://docs.google.com/spreadsheets/d/..." />
                    {googleSheetUrl.startsWith("https://docs.google.com/") && (
                      <a className="mt-1 inline-flex items-center gap-1 text-sm text-[#2457a7] underline"
                        href={googleSheetUrl} target="_blank" rel="noreferrer">
                        Open this sheet <ExternalLink size={13} />
                      </a>
                    )}

                    <label className="form-label">Mobile number column (in the sheet)</label>
                    <input className="text-input" list="sheet-headers"
                      value={sheetPhoneColumn}
                      onChange={e => { setSheetPhoneColumn(e.target.value); setSheetCheck(null); }}
                      placeholder="Mobile Number" />
                    <datalist id="sheet-headers">
                      {(sheetCheck?.data?.headers || []).map(header => (
                        <option key={header} value={header} />
                      ))}
                    </datalist>

                    <button type="button" className="secondary-button mt-4"
                      disabled={!googleSheetUrl.trim() || sheetCheck?.loading}
                      onClick={checkSheet}>
                      {sheetCheck?.loading ? "Checking…" : "Check sheet"}
                    </button>

                    {sheetCheck?.error && (
                      <p className="mt-3 flex items-start gap-1.5 text-sm text-red-600">
                        <AlertCircle size={16} className="mt-0.5 shrink-0" />
                        {sheetCheck.error}
                      </p>
                    )}

                    {sheetCheck?.data && (
                      <div className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
                        <p className="flex items-center gap-1.5 font-medium">
                          <CheckCircle2 size={16} /> Connected to
                          “{sheetCheck.data.spreadsheetTitle}” › {sheetCheck.data.tabTitle}
                          {" "}({sheetCheck.data.dataRows} rows)
                        </p>
                        {sheetCheck.data.phoneColumnFound ? (
                          <p className="mt-1">“{sheetPhoneColumn}” column found. Numbers in it count as registered.</p>
                        ) : sheetCheck.data.dataRows === 0 ? (
                          <p className="mt-1">The sheet is empty. Its columns are added with the first response.</p>
                        ) : (
                          <p className="mt-1 text-red-700">
                            No “{sheetPhoneColumn}” column. Choose one of:{" "}
                            {sheetCheck.data.headers.join(", ") || "(no headers in row 1)"}
                          </p>
                        )}
                      </div>
                    )}
                  </section>
                  )}

                  <section className="content-card">
                    <div className="section-heading">
                      <div>
                        <h2>Questions</h2>
                        <p>Add and customise the fields your form needs.</p>
                      </div>
                      <span className="question-count">{fields.length} questions</span>
                    </div>

                    {fields.map((field, index) => (
                      <div className="field-editor" key={field.fieldId}>
                        <div className="field-topline">
                          <strong>Question {index + 1}</strong>
                          <button type="button" className="delete-button"
                            onClick={() => removeField(index)}>
                            <Trash2 size={16} /> Remove
                          </button>
                        </div>

                        <label className="form-label">Question label *</label>
                        <input className="text-input" value={field.label}
                          onChange={e => updateField(index, "label", e.target.value)}
                          placeholder="Enter your question" required />

                        <div className="field-two-columns">
                          <div>
                            <label className="form-label">Answer type</label>
                            <select className="text-input" value={field.type}
                              onChange={e => updateField(index, "type", e.target.value)}>
                              <option value="text">Short text</option>
                              <option value="textarea">Long text</option>
                              <option value="number">Number</option>
                              <option value="email">Email</option>
                              <option value="date">Date</option>
                              <option value="select">Dropdown</option>
                              <option value="radio">Multiple choice</option>
                              <option value="checkbox">Checkbox</option>
                            </select>
                          </div>
                          <div>
                            <label className="form-label">Placeholder</label>
                            <input className="text-input" value={field.placeholder}
                              onChange={e => updateField(index, "placeholder", e.target.value)}
                              placeholder="Optional hint" />
                          </div>
                        </div>

                        {["select", "radio", "checkbox"].includes(field.type) && (
                          <div>
                            <label className="form-label">Options (one per line)</label>
                            <textarea className="text-input textarea"
                              value={field.options.join("\n")}
                              onChange={e => updateField(index, "options",
                                e.target.value.split("\n").map(v => v.trim()).filter(Boolean))}
                              placeholder={"Option 1\nOption 2\nOption 3"} />
                          </div>
                        )}

                        {masterHeaders.length > 0 && (() => {
                          const sameName = masterHeaders.find(header =>
                            header.trim().toLowerCase() === field.label.trim().toLowerCase());
                          return (
                            <div>
                              <label className="form-label">Fill from master data</label>
                              <select className="text-input" value={field.masterColumn || ""}
                                onChange={e => updateField(index, "masterColumn", e.target.value)}>
                                <option value="">
                                  {sameName
                                    ? `Automatic: “${sameName}” column`
                                    : "Automatic: no column with this name"}
                                </option>
                                {masterHeaders.map(header => (
                                  <option key={header} value={header}>“{header}” column</option>
                                ))}
                                <option value="__none__">Don’t fill (devotee answers)</option>
                              </select>
                            </div>
                          );
                        })()}

                        <label className="required-toggle">
                          <input type="checkbox" checked={field.required}
                            onChange={e => updateField(index, "required", e.target.checked)} />
                          This question is required
                        </label>
                      </div>
                    ))}

                    <button type="button" className="add-question-button" onClick={addField}>
                      <Plus size={18} /> Add a question
                    </button>
                  </section>
                </div>

                
              </form>
            </>
          )}

          {page === "devotees" && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">PEOPLE</p>
                  <h1>Devotee Lookup</h1>
                  <p className="subheading">Find a devotee using their registered phone number.</p>
                </div>
              </div>
              <section className="content-card lookup-card">
                <form className="lookup-form" onSubmit={lookupDevotee}>
                  <div>
                    <label className="form-label">Phone number</label>
                    <input className="text-input" value={searchPhone}
                      onChange={e => setSearchPhone(e.target.value)}
                      placeholder="Enter registered phone number" required />
                  </div>
                  <button className="primary-button" type="submit">
                    <Search size={18} /> Search
                  </button>
                </form>
                {devotee && (
                  <div className="devotee-result">
                    <div className="avatar large">{devotee.name?.[0] || "D"}</div>
                    <div>
                      <h3>{devotee.name}</h3>
                      <p>{devotee.phone}</p>
                      <p>{[devotee.city, devotee.district].filter(Boolean).join(", ")}</p>
                      <small>Devotee ID: {devotee.devoteeId}</small>
                    </div>
                  </div>
                )}
              </section>
              <p className="helper-text">This prototype currently supports individual phone lookup. A protected, searchable devotee directory will be added after authentication is implemented.</p>
            </>
          )}

          {page === "submissions" && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">RESPONSES</p>
                  <h1>Form Submissions</h1>
                  <p className="subheading">
                    {selectedForm ? `Responses for ${selectedForm.title}` : "Select a form to view its responses."}
                  </p>
                </div>
                <button className="secondary-button" onClick={() => setPage("forms")}>
                  View forms
                </button>
              </div>
              {selectedForm?.googleSheetUrl && (() => {
                const notInSheet = responses.filter(
                  response => response.sheetSync?.status !== "sent"
                ).length;
                return (
                  <section className="content-card mb-4 flex flex-wrap items-center gap-3 text-sm">
                    <Sheet className="text-green-600" size={20} />
                    <a className="inline-flex items-center gap-1 font-medium text-[#2457a7] underline"
                      href={selectedForm.googleSheetUrl} target="_blank" rel="noreferrer">
                      Open Google Sheet <ExternalLink size={14} />
                    </a>
                    <span className="text-slate-600">
                      {notInSheet === 0
                        ? "All responses are in the sheet."
                        : `${notInSheet} response${notInSheet === 1 ? " is" : "s are"} not in the sheet yet.`}
                    </span>
                    {notInSheet > 0 && (
                      <button className="secondary-button" disabled={syncing} onClick={syncToSheet}>
                        {syncing ? "Sending…" : "Send to sheet"}
                      </button>
                    )}
                  </section>
                );
              })()}
              <section className="content-card">
                {selectedForm ? (
                  responses.length === 0 ? (
                    <EmptyState message="No submissions received for this form yet." />
                  ) : (
                    <div className="response-list">
                      {responses.map(response => (
                        <article className="response-card" key={response.responseId}>
                          <div className="response-heading">
                            <strong>{response.responseId}</strong>
                            <span>{new Date(response.createdAt).toLocaleString()}</span>
                          </div>
                          <p className="helper-text">Devotee ID: {response.devoteeId}</p>
                          {selectedForm.googleSheetUrl && response.sheetSync?.status === "failed" && (
                            <p className="mt-1 text-sm text-red-600">
                              Not in the Google Sheet{response.sheetSync.error ? `: ${response.sheetSync.error}` : ""}
                            </p>
                          )}
                          {Object.entries(response.responses || {}).map(([key, value]) => (
                            <div className="response-answer" key={key}>
                              <span>{key}</span>
                              <strong>{Array.isArray(value) ? value.join(", ") : String(value)}</strong>
                            </div>
                          ))}
                        </article>
                      ))}
                    </div>
                  )
                ) : (
                  <EmptyState message="Open Dynamic Forms and select View Responses." />
                )}
              </section>
            </>
          )}
        </div>
        {page === "import" && <MasterDataImport />}
      </main>

      {showPreview && (
        <div className="preview-overlay">
          <div className="preview-modal">

            <div className="preview-header">
              <div>
                <span className="eyebrow">FORM PREVIEW</span>
                <h2>{title || "Untitled Form"}</h2>
              </div>

              <button
                className="icon-button"
                type="button"
                onClick={() => setShowPreview(false)}
              >
                <X size={20} />
              </button>
            </div>

            <p className="subheading">{description}</p>

            <div className="preview-fields">
              {fields.map((field, index) => (
                <div key={field.fieldId}>
                  <label className="form-label">
                    {index + 1}. {field.label || "Untitled question"}
                    {field.required && " *"}
                  </label>

                  {field.type === "textarea" ? (
                    <textarea
                      className="text-input textarea"
                      placeholder={field.placeholder}
                      disabled
                    />
                  ) : ["select", "radio", "checkbox"].includes(field.type) ? (
                    <div className="preview-options">
                      {field.type === "select" ? (
                        <select className="text-input" disabled>
                          <option>Select an option</option>
                          {field.options.map(option => (
                            <option key={option}>{option}</option>
                          ))}
                        </select>
                      ) : (
                        field.options.map(option => (
                          <label key={option}>
                            <input
                              type={field.type === "radio" ? "radio" : "checkbox"}
                              disabled
                            />
                            {option}
                          </label>
                        ))
                      )}
                    </div>
                  ) : (
                    <input
                      className="text-input"
                      type={field.type}
                      placeholder={field.placeholder}
                      disabled
                    />
                  )}
                </div>
              ))}
            </div>

            <button
              className="primary-button full-button"
              type="button"
              onClick={() => setShowPreview(false)}
            >
              Close Preview
            </button>

          </div>
        </div>
      )}

    </div>
  );
}

function FormTable({ forms, onPublish, onResponses, onEdit, onCopyLink }) {
  if (!forms.length) {
    return <EmptyState message="No forms created yet. Create your first dynamic form." />;
  }

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Form name</th>
            <th>Questions</th>
            <th>Status</th>
            <th>Created</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {forms.map(form => (
            <tr key={form.formId}>
              <td>
                <strong>{form.title}</strong>
                <small>{form.formId}</small>
                {form.googleSheetUrl && (
                  <small className="inline-flex items-center gap-1 text-green-700">
                    <Sheet size={12} /> Google Sheet linked
                  </small>
                )}
              </td>
              <td>{form.fields?.length || 0} fields</td>
              <td>
                <span className={`status-badge ${form.status}`}>
                  {form.status}
                </span>
              </td>
              <td>{new Date(form.createdAt).toLocaleDateString()}</td>
              <td>
                <div className="table-actions">
                  {form.status === "draft" && (
                    <button className="small-action publish-action"
                      onClick={() => onPublish(form, "published")}>
                      <Send size={14} /> Publish
                    </button>
                  )}
                  <button
                    className="small-action view-action"
                    title={form.status === "published"
                      ? "Changes appear on the live form right away"
                      : "Edit this form"}
                    onClick={() => onEdit(form)}>
                    <FileText size={14} /> Edit
                  </button>
                  {form.status === "published" && (
                    <button className="small-action publish-action"
                      title="Copy the link devotees use to fill this form"
                      onClick={() => onCopyLink(form)}>
                      <Link2 size={14} /> Copy link
                    </button>
                  )}
                  {form.status === "published" && (
                    <button className="small-action close-action"
                      onClick={() => onPublish(form, "closed")}>
                      Close
                    </button>
                  )}
                  {form.status === "closed" && (
                    <button className="small-action publish-action"
                      onClick={() => onPublish(form, "published")}>
                      Reopen
                    </button>
                  )}
                  <button className="small-action view-action"
                    onClick={() => onResponses(form)}>
                    <Eye size={14} /> Responses
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EmptyState({ message }) {
  return (
    <div className="empty-state">
      <FileText size={30} />
      <p>{message}</p>
    </div>
  );
}

export default App;
