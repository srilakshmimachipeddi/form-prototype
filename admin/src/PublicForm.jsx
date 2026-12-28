import { useEffect, useState } from "react";
import axios from "axios";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  Phone,
  UserPlus
} from "lucide-react";
import { API } from "./api";

// Steps: loading → (unavailable) | phone → fill → done
//   phone → register → phone again (now known) → fill, for a new devotee
//   "already" when this mobile number has already registered for the form.
// A known devotee's answers are filled in from the master data.

const digitsOnly = (value) => String(value || "").replace(/\D/g, "");

const isChoiceWithOptions = (field) =>
  ["select", "radio", "checkbox"].includes(field.type) &&
  field.options?.length > 0;

const isEmptyAnswer = (field, value) =>
  value === undefined ||
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0) ||
  (field.type === "checkbox" && !isChoiceWithOptions(field) && value !== true);

export default function PublicForm({ formId }) {
  const [step, setStep] = useState("loading");
  const [form, setForm] = useState(null);
  const [unavailable, setUnavailable] = useState(null);

  const [phone, setPhone] = useState("");
  const [devotee, setDevotee] = useState(null);
  const [registration, setRegistration] = useState({
    name: "",
    city: "",
    district: "",
    address: ""
  });

  // New devotee's answers to the master sheet columns: { header: value }
  const [details, setDetails] = useState({});
  const [notice, setNotice] = useState("");

  const [answers, setAnswers] = useState({});
  const [prefilled, setPrefilled] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const [registeredPhone, setRegisteredPhone] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const loadForm = async () => {
      try {
        const result = await axios.get(`${API}/forms/${formId}/public`);
        setForm(result.data.data);
        document.title = result.data.data.title;
        setStep("phone");
      } catch (err) {
        const data = err.response?.data;
        setUnavailable({
          title: data?.closed ? data.title : "Form not available",
          message: err.response
            ? data?.message || "This form could not be found."
            : "We could not reach the server. Please try again later."
        });
        setStep("unavailable");
      }
    };

    loadForm();
  }, [formId]);

  const continueAs = (person, prefill = {}) => {
    setDevotee(person);
    setAnswers(prefill);
    setPrefilled(prefill);
    setFieldErrors({});
    setNotice("");
    setStep("fill");
  };

  const showAlreadyRegistered = (number) => {
    setRegisteredPhone(number);
    setStep("already");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // For a backend that has no /identify yet.
  const findDevoteeOldWay = async (digits) => {
    const check = await axios
      .get(`${API}/forms/${formId}/check-phone`, { params: { phone: digits } })
      .catch(() => null);
    if (check?.data?.registered) return showAlreadyRegistered(check.data.phone);

    try {
      const result = await axios.get(`${API}/devotees/lookup`, {
        params: { phone: digits }
      });
      continueAs(result.data.data);
    } catch (err) {
      if (err.response?.status !== 404) throw err;
      setStep("register");
    }
  };

  const findDevotee = async (event) => {
    event.preventDefault();
    setError("");

    const digits = digitsOnly(phone);
    if (digits.length < 10 || digits.length > 15) {
      setError("Please enter a valid phone number (at least 10 digits).");
      return;
    }

    setBusy(true);
    try {
      let result;
      try {
        result = await axios.post(`${API}/forms/${formId}/identify`, {
          phone: digits
        });
      } catch (err) {
        if (err.response?.status === 404 && typeof err.response.data !== "object") {
          await findDevoteeOldWay(digits);
          return;
        }
        throw err;
      }

      const { status } = result.data;
      if (status === "already") {
        showAlreadyRegistered(result.data.phone);
      } else if (status === "found") {
        continueAs(result.data.devotee, result.data.prefill || {});
      } else {
        setNotice("");
        setStep("register");
      }
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Something went wrong. Please try again."
      );
    } finally {
      setBusy(false);
    }
  };

  const masterFields = form?.registration?.fields || null;

  // After registering, the devotee goes back to the mobile number step;
  // continuing from there fills the form with what they just entered.
  const backToPhoneAfterRegistering = () => {
    setDetails({});
    setRegistration({ name: "", city: "", district: "", address: "" });
    setNotice(
      `Registration done for ${digitsOnly(phone)}. Tap Continue to fill the form.`
    );
    setStep("phone");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const register = async (event) => {
    event.preventDefault();
    setError("");

    let body;
    if (masterFields) {
      const missing = masterFields.find(
        (field) => field.required && !String(details[field.header] || "").trim()
      );
      if (missing) {
        setError(`Please enter ${missing.header}.`);
        return;
      }
      body = { phone: digitsOnly(phone), details };
    } else {
      if (!registration.name.trim()) {
        setError("Please enter your name.");
        return;
      }
      body = {
        ...registration,
        name: registration.name.trim(),
        phone: digitsOnly(phone)
      };
    }

    setBusy(true);
    try {
      await axios.post(`${API}/devotees/register`, body);
      backToPhoneAfterRegistering();
    } catch (err) {
      // Registered a moment ago (e.g. in another tab): carry on the same way.
      if (err.response?.status === 409) {
        backToPhoneAfterRegistering();
      } else {
        setError(
          err.response?.data?.message ||
            "Could not register. Please try again."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const setAnswer = (fieldId, value) => {
    setAnswers((current) => ({ ...current, [fieldId]: value }));
    setFieldErrors((current) => ({ ...current, [fieldId]: "" }));
    setError("");
  };

  const toggleOption = (fieldId, option) => {
    const selected = Array.isArray(answers[fieldId]) ? answers[fieldId] : [];
    setAnswer(
      fieldId,
      selected.includes(option)
        ? selected.filter((item) => item !== option)
        : [...selected, option]
    );
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");

    const errors = {};
    for (const field of form.fields) {
      const value = answers[field.fieldId];
      if (field.required && isEmptyAnswer(field, value)) {
        errors[field.fieldId] = "This question is required.";
      } else if (
        field.type === "email" &&
        value &&
        !/^\S+@\S+\.\S+$/.test(value)
      ) {
        errors[field.fieldId] = "Please enter a valid email address.";
      }
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setError("Please answer the highlighted questions.");
      return;
    }

    // Send only answered questions, with numbers as numbers.
    const responses = {};
    for (const field of form.fields) {
      const value = answers[field.fieldId];
      if (isEmptyAnswer(field, value)) continue;
      responses[field.fieldId] =
        field.type === "number" ? Number(value) : value;
    }

    setBusy(true);
    try {
      await axios.post(`${API}/forms/${formId}/submit`, {
        devoteeId: devotee.devoteeId,
        responses
      });
      setStep("done");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      const data = err.response?.data;
      if (err.response?.status === 409) {
        showAlreadyRegistered(data?.phone || digitsOnly(phone));
      } else if (err.response?.status === 404 && !data?.message?.includes("Devotee")) {
        setUnavailable({
          title: form.title,
          message: "This form is no longer accepting responses."
        });
        setStep("unavailable");
      } else {
        setError(data?.message || "Could not submit. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  const startOver = () => {
    setDevotee(null);
    setRegisteredPhone("");
    setPhone("");
    setNotice("");
    setDetails({});
    setPrefilled({});
    setAnswers({});
    setFieldErrors({});
    setError("");
    setStep("phone");
  };

  return (
    <div className="min-h-screen bg-[#f5f7fb] px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-xl">
        <header className="mb-6 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#2457a7] text-lg font-bold text-white">
            A
          </div>
          <div className="leading-tight">
            <p className="text-sm font-bold tracking-wide text-slate-900">
              AIKYA VIDYA
            </p>
            <p className="text-xs text-slate-500">Community forms</p>
          </div>
        </header>

        {step === "loading" && (
          <Card>
            <div className="flex items-center gap-3 text-slate-500">
              <Loader2 className="animate-spin" size={20} /> Loading form…
            </div>
          </Card>
        )}

        {step === "unavailable" && (
          <Card>
            <div className="flex flex-col items-center py-6 text-center">
              <Lock className="text-slate-400" size={34} />
              <h1 className="mt-4 text-xl font-bold text-slate-900">
                {unavailable.title}
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                {unavailable.message}
              </p>
            </div>
          </Card>
        )}

        {form && !["loading", "unavailable"].includes(step) && (
          <>
            <Card>
              <p className="text-xs font-bold tracking-widest text-[#2457a7]">
                FORM
              </p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">
                {form.title}
              </h1>
              {form.description && (
                <p className="mt-2 whitespace-pre-line text-sm text-slate-600">
                  {form.description}
                </p>
              )}
              {["phone", "register", "fill"].includes(step) && (
                <Steps current={step === "fill" ? 2 : 1} />
              )}
            </Card>

            {step === "phone" && (
              <Card>
                <form onSubmit={findDevotee} noValidate>
                  <div className="flex items-center gap-2">
                    <Phone className="text-[#2457a7]" size={19} />
                    <h2 className="font-semibold text-slate-900">
                      Enter your phone number
                    </h2>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    We use it to find your registration. If you are new,
                    you can register in the next step.
                  </p>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    autoFocus
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="e.g. 98765 43210"
                    className={inputClass(false) + " mt-4 text-lg"}
                  />
                  {notice && (
                    <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                      {notice}
                    </p>
                  )}
                  <ErrorText message={error} />
                  <PrimaryButton busy={busy}>
                    Continue <ArrowRight size={18} />
                  </PrimaryButton>
                </form>
              </Card>
            )}

            {step === "register" && (
              <Card>
                <form onSubmit={register} noValidate>
                  <div className="flex items-center gap-2">
                    <UserPlus className="text-[#2457a7]" size={19} />
                    <h2 className="font-semibold text-slate-900">
                      Register to continue
                    </h2>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    We couldn't find your mobile number {digitsOnly(phone)}.
                    Register here.{" "}
                    <button
                      type="button"
                      onClick={startOver}
                      className="font-medium text-[#2457a7] underline"
                    >
                      Use a different number
                    </button>
                  </p>

                  {masterFields ? (
                    <>
                      <Label text="Mobile number" />
                      <input
                        value={digitsOnly(phone)}
                        readOnly
                        className={inputClass(false) + " bg-slate-50 text-slate-500"}
                      />
                      {masterFields.map((field, index) => (
                        <div key={field.header}>
                          <Label text={field.header} required={field.required} />
                          <input
                            autoFocus={index === 0}
                            value={details[field.header] || ""}
                            onChange={(event) => {
                              setDetails({ ...details, [field.header]: event.target.value });
                              setError("");
                            }}
                            className={inputClass(false)}
                          />
                        </div>
                      ))}
                    </>
                  ) : (
                    <>
                      <Label text="Full name" required />
                      <input
                        autoFocus
                        autoComplete="name"
                        value={registration.name}
                        onChange={(event) =>
                          setRegistration({ ...registration, name: event.target.value })
                        }
                        className={inputClass(false)}
                      />

                      <div className="grid gap-x-4 sm:grid-cols-2">
                        <div>
                          <Label text="City" />
                          <input
                            value={registration.city}
                            onChange={(event) =>
                              setRegistration({ ...registration, city: event.target.value })
                            }
                            className={inputClass(false)}
                          />
                        </div>
                        <div>
                          <Label text="District" />
                          <input
                            value={registration.district}
                            onChange={(event) =>
                              setRegistration({ ...registration, district: event.target.value })
                            }
                            className={inputClass(false)}
                          />
                        </div>
                      </div>

                      <Label text="Address" />
                      <textarea
                        rows={2}
                        value={registration.address}
                        onChange={(event) =>
                          setRegistration({ ...registration, address: event.target.value })
                        }
                        className={inputClass(false)}
                      />
                    </>
                  )}

                  <ErrorText message={error} />
                  <PrimaryButton busy={busy}>
                    Register <ArrowRight size={18} />
                  </PrimaryButton>
                </form>
              </Card>
            )}

            {step === "fill" && (
              <form onSubmit={submit} noValidate>
                <ProfileCard
                  devotee={devotee}
                  phone={digitsOnly(phone)}
                  onNotYou={startOver}
                />

                {form.fields.map((field, index) => (
                  <Card key={field.fieldId}>
                    <Question
                      field={field}
                      number={index + 1}
                      value={answers[field.fieldId]}
                      prefilled={field.fieldId in prefilled}
                      error={fieldErrors[field.fieldId]}
                      onChange={(value) => setAnswer(field.fieldId, value)}
                      onToggle={(option) => toggleOption(field.fieldId, option)}
                    />
                  </Card>
                ))}

                <ErrorText message={error} />
                <PrimaryButton busy={busy}>Submit</PrimaryButton>
              </form>
            )}

            {step === "done" && (
              <Card>
                <div className="flex flex-col items-center py-6 text-center">
                  <CheckCircle2 className="text-green-600" size={40} />
                  <h2 className="mt-4 text-xl font-bold text-slate-900">
                    Thank you, {devotee.name}!
                  </h2>
                  <p className="mt-2 text-sm text-slate-500">
                    Your response has been submitted.
                  </p>
                </div>
              </Card>
            )}

            {step === "already" && (
              <Card>
                <div className="flex flex-col items-center py-6 text-center">
                  <CheckCircle2 className="text-[#2457a7]" size={40} />
                  <h2 className="mt-4 text-xl font-bold text-slate-900">
                    Already registered
                  </h2>
                  <p className="mt-2 text-slate-700">
                    The registration is already done for mobile number{" "}
                    <span className="font-semibold">{registeredPhone}</span>.
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Each mobile number can register once.
                  </p>
                  <button
                    type="button"
                    onClick={startOver}
                    className="mt-5 text-sm font-medium text-[#2457a7] underline"
                  >
                    Use a different phone number
                  </button>
                </div>
              </Card>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Question({ field, number, value, prefilled, error, onChange, onToggle }) {
  const hasOptions = isChoiceWithOptions(field);
  const invalid = Boolean(error);
  const filledNote = prefilled && (
    <p className="mt-2 text-xs text-green-700">
      Filled from your saved details. You can change it.
    </p>
  );

  // Single tick box (checkbox with no options): the label is the question.
  if (field.type === "checkbox" && !hasOptions) {
    return (
      <>
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={value === true}
            onChange={(event) => onChange(event.target.checked)}
            className="mt-1 h-5 w-5 accent-[#2457a7]"
          />
          <span className="font-medium text-slate-900">
            {field.label}
            {field.required && <span className="text-red-600"> *</span>}
          </span>
        </label>
        {filledNote}
        <ErrorText message={error} />
      </>
    );
  }

  return (
    <>
      <p className="font-medium text-slate-900">
        {number}. {field.label}
        {field.required && <span className="text-red-600"> *</span>}
      </p>
      {field.type === "checkbox" && (
        <p className="mt-0.5 text-xs text-slate-500">Select all that apply</p>
      )}

      <div className="mt-3">
        {field.type === "textarea" && (
          <textarea
            rows={4}
            value={value || ""}
            placeholder={field.placeholder}
            onChange={(event) => onChange(event.target.value)}
            className={inputClass(invalid)}
          />
        )}

        {["text", "email", "number", "date"].includes(field.type) && (
          <input
            type={field.type}
            inputMode={field.type === "number" ? "decimal" : undefined}
            value={value || ""}
            placeholder={field.placeholder}
            onChange={(event) => onChange(event.target.value)}
            className={inputClass(invalid)}
          />
        )}

        {field.type === "select" && (
          <select
            value={value || ""}
            onChange={(event) => onChange(event.target.value)}
            className={inputClass(invalid) + " bg-white"}
          >
            <option value="">Select an option</option>
            {field.options.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        )}

        {(field.type === "radio" || field.type === "checkbox") && hasOptions && (
          <div className="space-y-2">
            {field.options.map((option) => {
              const checked =
                field.type === "radio"
                  ? value === option
                  : Array.isArray(value) && value.includes(option);

              return (
                <label
                  key={option}
                  className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm transition ${
                    checked
                      ? "border-[#2457a7] bg-blue-50 text-slate-900"
                      : "border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type={field.type}
                    name={field.fieldId}
                    checked={checked}
                    onChange={() =>
                      field.type === "radio" ? onChange(option) : onToggle(option)
                    }
                    className="h-4 w-4 accent-[#2457a7]"
                  />
                  {option}
                </label>
              );
            })}
          </div>
        )}
      </div>
      {filledNote}
      <ErrorText message={error} />
    </>
  );
}

// The devotee's saved details, shown read-only above the questions.
function ProfileCard({ devotee, phone, onNotYou }) {
  const details = [
    ["Phone", phone],
    ["City", devotee.city],
    ["District", devotee.district]
  ].filter(([, value]) => value);

  return (
    <section className="mb-4 rounded-xl border border-blue-100 bg-blue-50 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#2457a7] text-lg font-bold text-white">
          {(devotee.name || "?").trim().charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
            Your details
          </p>
          <p className="mt-0.5 truncate text-lg font-semibold text-slate-900">
            {devotee.name}
          </p>
          <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
            {details.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="truncate text-slate-800">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <button
          type="button"
          onClick={onNotYou}
          className="shrink-0 text-sm font-medium text-[#2457a7] underline"
        >
          Not you?
        </button>
      </div>
    </section>
  );
}

function Steps({ current }) {
  const items = ["Your details", "Fill the form"];
  return (
    <ol className="mt-5 flex gap-2 text-xs font-medium">
      {items.map((label, index) => {
        const active = index + 1 <= current;
        return (
          <li
            key={label}
            className={`flex flex-1 items-center gap-2 border-t-4 pt-2 ${
              active ? "border-[#2457a7] text-[#2457a7]" : "border-slate-200 text-slate-400"
            }`}
          >
            {index + 1}. {label}
          </li>
        );
      })}
    </ol>
  );
}

function Card({ children }) {
  return (
    <section className="mb-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      {children}
    </section>
  );
}

function Label({ text, required }) {
  return (
    <label className="mb-1.5 mt-4 block text-sm font-medium text-slate-700">
      {text}
      {required && <span className="text-red-600"> *</span>}
    </label>
  );
}

function ErrorText({ message }) {
  if (!message) return null;
  return (
    <p className="mt-2 flex items-center gap-1.5 text-sm text-red-600">
      <AlertCircle size={15} /> {message}
    </p>
  );
}

function PrimaryButton({ busy, children }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2457a7] px-5 py-3 font-semibold text-white hover:bg-[#194888] disabled:opacity-60"
    >
      {busy ? <Loader2 className="animate-spin" size={18} /> : children}
    </button>
  );
}

function inputClass(invalid) {
  return `w-full rounded-lg border px-3 py-2.5 text-slate-900 outline-none focus:border-[#2457a7] focus:ring-2 focus:ring-blue-100 ${
    invalid ? "border-red-400" : "border-slate-300"
  }`;
}
