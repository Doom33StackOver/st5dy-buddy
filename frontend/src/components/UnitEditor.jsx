import { useEffect, useState } from "react";

function toDraft(units) {
  return units.map((u) => ({
    id: u.id || undefined,
    number: String(u.number),
    title: u.title,
    topicsText: (u.topics || []).join("\n"),
  }));
}

export default function UnitEditor({ units, saving, saveError, saveSuccess, onSave }) {
  const [draft, setDraft] = useState(() => toDraft(units));
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    setDraft(toDraft(units));
  }, [units]);

  function updateRow(index, field, value) {
    setLocalError("");
    setDraft((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  }

  function addUnit() {
    setLocalError("");
    const existingNums = draft
      .map((u) => Number(u.number))
      .filter((n) => Number.isInteger(n) && n >= 1);
    const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;
    setDraft((prev) => [
      ...prev,
      { id: undefined, number: String(nextNum), title: "", topicsText: "" },
    ]);
  }

  function removeUnit(index) {
    const target = draft[index];
    const label = target.number ? `Unit ${target.number}` : "this unit";
    const confirmed = window.confirm(
      `Remove ${label}? When you click Save units, this unit will be removed and any notes manually assigned to it will return to automatic tagging.`
    );
    if (!confirmed) return;
    setLocalError("");
    setDraft((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSave(event) {
    event.preventDefault();
    if (saving) return;

    setLocalError("");
    const seenNumbers = new Set();
    const payload = [];

    for (const row of draft) {
      const num = Number(row.number);
      if (!Number.isInteger(num) || num < 1) {
        setLocalError("Unit numbers must be whole numbers starting at 1 (0 is reserved for Unassigned).");
        return;
      }
      if (seenNumbers.has(num)) {
        setLocalError(`Duplicate unit number ${num}. Each unit must have a unique number.`);
        return;
      }
      const title = row.title.trim();
      if (!title) {
        setLocalError(`Unit ${num} needs a title.`);
        return;
      }
      seenNumbers.add(num);
      const topics = row.topicsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      payload.push({
        ...(row.id ? { id: row.id } : {}),
        number: num,
        title,
        topics,
      });
    }

    await onSave(payload);
  }

  const displayError = localError || saveError;

  return (
    <section className="panel" aria-labelledby="units-heading">
      <div className="panel-header">
        <h2 id="units-heading">Syllabus Units</h2>
        <button type="button" className="btn-secondary" onClick={addUnit} disabled={saving}>
          Add unit
        </button>
      </div>

      <form onSubmit={handleSave} className="units-form">
        {draft.length === 0 && (
          <p className="muted">No units yet. Upload a syllabus or add a unit manually.</p>
        )}

        {draft.map((row, idx) => (
          <div key={row.id || `new-${idx}`} className="unit-row">
            <div className="unit-row-top">
              <label className="field field-small">
                <span>Number</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  aria-label={`Unit number ${idx + 1}`}
                  value={row.number}
                  onChange={(e) => updateRow(idx, "number", e.target.value)}
                  disabled={saving}
                />
              </label>
              <button
                type="button"
                className="btn-danger btn-inline"
                onClick={() => removeUnit(idx)}
                disabled={saving}
              >
                Remove
              </button>
            </div>
            <label className="field">
              <span>Title</span>
              <input
                type="text"
                aria-label={`Unit title ${idx + 1}`}
                value={row.title}
                onChange={(e) => updateRow(idx, "title", e.target.value)}
                disabled={saving}
              />
            </label>
            <label className="field">
              <span>Topics (one per line)</span>
              <textarea
                rows={2}
                aria-label={`Unit topics ${idx + 1}`}
                value={row.topicsText}
                onChange={(e) => updateRow(idx, "topicsText", e.target.value)}
                disabled={saving}
              />
            </label>
          </div>
        ))}

        {displayError && (
          <p className="banner banner-error" role="alert">
            {displayError}
          </p>
        )}
        {saveSuccess && (
          <p className="banner banner-success" role="status">
            {saveSuccess}
          </p>
        )}

        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Saving…" : "Save units"}
        </button>
      </form>
    </section>
  );
}
