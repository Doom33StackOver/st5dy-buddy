import { useState } from "react";

export default function DocumentPanel({
  documents,
  units,
  uploading,
  deletingId,
  uploadError,
  uploadWarning,
  uploadSuccess,
  onUpload,
  onDelete,
}) {
  const [file, setFile] = useState(null);
  const [docType, setDocType] = useState("notes");
  const [selectedUnit, setSelectedUnit] = useState("");
  const [localError, setLocalError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    if (uploading) return;

    setLocalError("");
    if (!file) {
      setLocalError("Please choose a PDF file to upload.");
      return;
    }

    if (docType === "syllabus") {
      const confirmed = window.confirm(
        "Uploading a new syllabus will replace your saved units (if Unit/Module headings are found) and re-tag automatically tagged notes. Any notes manually assigned to a removed unit will return to automatic tagging. If no headings are found, your existing units will be kept. Continue?"
      );
      if (!confirmed) return;
    }

    const ok = await onUpload({
      file,
      docType,
      // Automatic sends no unit field; never offer or send "0".
      unit: docType === "notes" && selectedUnit !== "" ? Number(selectedUnit) : null,
    });

    if (ok) {
      setFile(null);
      setSelectedUnit("");
      event.target.reset();
    }
  }

  function handleDeleteClick(doc) {
    const message =
      doc.doc_type === "syllabus"
        ? `Delete syllabus "${doc.filename}"? This removes the file and its record, while keeping your saved units.`
        : `Delete notes "${doc.filename}"? This removes the file, its record, and all indexed chunks used for answers.`;
    if (window.confirm(message)) {
      onDelete(doc.id);
    }
  }

  const displayError = localError || uploadError;

  return (
    <section className="panel" aria-labelledby="documents-heading">
      <h2 id="documents-heading">Documents</h2>

      <form className="upload-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Document type</span>
          <select
            value={docType}
            onChange={(e) => {
              setDocType(e.target.value);
              if (e.target.value !== "notes") {
                setSelectedUnit("");
              }
            }}
            disabled={uploading}
          >
            <option value="notes">Notes (PDF)</option>
            <option value="syllabus">Syllabus (PDF)</option>
          </select>
        </label>

        {docType === "notes" && (
          <label className="field">
            <span>Unit tagging</span>
            <select
              value={selectedUnit}
              onChange={(e) => setSelectedUnit(e.target.value)}
              disabled={uploading}
            >
              <option value="">Automatic (match from syllabus)</option>
              {units.map((u) => (
                <option key={u.number} value={String(u.number)}>
                  Unit {u.number}: {u.title}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="field">
          <span>PDF file</span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={(e) => {
              setLocalError("");
              setFile(e.target.files?.[0] || null);
            }}
            disabled={uploading}
          />
        </label>

        <button type="submit" className="btn-primary" disabled={uploading}>
          {uploading ? "Uploading…" : "Upload"}
        </button>
      </form>

      {displayError && (
        <p className="banner banner-error" role="alert">
          {displayError}
        </p>
      )}
      {uploadWarning && (
        <p className="banner banner-warning" role="status">
          {uploadWarning}
        </p>
      )}
      {uploadSuccess && (
        <p className="banner banner-success" role="status">
          {uploadSuccess}
        </p>
      )}

      <ul className="doc-list">
        {documents.length === 0 && (
          <li className="muted">No documents uploaded yet.</li>
        )}
        {documents.map((doc) => (
          <li key={doc.id} className="doc-item">
            <div className="doc-meta">
              <strong>{doc.filename}</strong>
              <span className="muted">
                {doc.doc_type} • {doc.pages} {doc.pages === 1 ? "page" : "pages"}
                {doc.doc_type === "notes" && ` • ${doc.chunks} chunks`}
                {doc.doc_type === "notes" && doc.unit !== null && doc.unit !== undefined
                  ? ` • Manual Unit ${doc.unit}`
                  : ""}
              </span>
            </div>
            <button
              type="button"
              className="btn-danger"
              onClick={() => handleDeleteClick(doc)}
              disabled={deletingId === doc.id || uploading}
            >
              {deletingId === doc.id ? "Deleting…" : "Delete"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
