export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function defaultMessageForStatus(status) {
  switch (status) {
    case 400:
      return "The request could not be processed. Please check your input and try again.";
    case 404:
      return "The requested item was not found.";
    case 413:
      return "That file is too large. Please upload a smaller PDF.";
    case 415:
      return "Only valid PDF files are supported.";
    case 422:
      return "Some input was invalid or the PDF could not be read.";
    case 502:
      return "The AI service failed to respond. Please try again in a moment.";
    case 503:
      return "The AI service is not configured on the backend yet.";
    default:
      return "Something went wrong talking to the backend. Please try again.";
  }
}

function formatDetail(detail) {
  if (typeof detail === "string" && detail.trim()) {
    return detail.trim();
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (first && typeof first.msg === "string") {
      return first.msg;
    }
  }
  return "";
}

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, options);
  } catch {
    throw new ApiError(
      "Could not reach the backend server. Make sure it is running and try again.",
      0
    );
  }

  if (response.status === 204) {
    return null;
  }

  let data = null;
  const contentType = response.headers?.get?.("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const detail = formatDetail(data?.detail);
    const fallback = defaultMessageForStatus(response.status);
    // Keep 502/503 messages plain and safe even if backend adds detail.
    const message =
      response.status >= 500 ? fallback : detail || fallback;
    throw new ApiError(message, response.status);
  }

  return data;
}

export function getHealth() {
  return request("/api/health");
}

export function listDocuments() {
  return request("/api/documents");
}

export function uploadDocument({ file, docType, unit }) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("doc_type", docType);
  // Automatic sends no unit field at all.
  if (docType === "notes" && unit !== null && unit !== undefined && unit !== "") {
    formData.append("unit", String(unit));
  }
  return request("/api/documents", {
    method: "POST",
    body: formData,
  });
}

export function deleteDocument(docId) {
  return request(`/api/documents/${encodeURIComponent(docId)}`, {
    method: "DELETE",
  });
}

export function getUnits() {
  return request("/api/units");
}

export function saveUnits(units) {
  return request("/api/units", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(units),
  });
}

export function sendChat({ question, unit = null, history = [] }) {
  return request("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      unit: unit === null || unit === undefined || unit === "" ? null : Number(unit),
      history,
    }),
  });
}
