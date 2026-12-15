
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import PublicForm from "./PublicForm.jsx";
import "./index.css";

// /form/<formId> is the public page devotees open from a shared link.
// Every other address shows the admin dashboard.
const publicFormMatch = window.location.pathname.match(/^\/form\/([^/]+)\/?$/);

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {publicFormMatch ? (
      <PublicForm formId={decodeURIComponent(publicFormMatch[1])} />
    ) : (
      <App />
    )}
  </React.StrictMode>
);
