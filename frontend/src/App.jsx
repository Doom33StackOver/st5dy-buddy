import { useEffect, useState } from "react";
import {
  deleteDocument,
  getHealth,
  getUnits,
  listDocuments,
  saveUnits,
  sendChat,
  uploadDocument,
} from "./api/client.js";
import ChatPanel from "./components/ChatPanel.jsx";
import DocumentPanel from "./components/DocumentPanel.jsx";
import FocusPanel from "./components/FocusPanel.jsx";
import HealthBadge from "./components/HealthBadge.jsx";
import UnitEditor from "./components/UnitEditor.jsx";

const MAX_HISTORY_MESSAGES = 6; // Last 3 completed user/assistant turns.

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const [healthStatus, setHealthStatus] = useState("loading");
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState("");

  const [documents, setDocuments] = useState([]);
  const [units, setUnits] = useState([]);
  const [selectedUnit, setSelectedUnit] = useState(null);

  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [uploadError, setUploadError] = useState("");
  const [uploadWarning, setUploadWarning] = useState("");
  const [uploadSuccess, setUploadSuccess] = useState("");

  const [savingUnits, setSavingUnits] = useState(false);
  const [unitsError, setUnitsError] = useState("");
  const [unitsSuccess, setUnitsSuccess] = useState("");

  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState("");

  function reconcileSelectedUnit(nextUnits) {
    setSelectedUnit((prev) => {
      if (prev === null || prev === 0) return prev;
      return nextUnits.some((u) => u.number === prev) ? prev : null;
    });
  }

  useEffect(() => {
    let active = true;

    async function loadInitial() {
      try {
        const healthData = await getHealth();
        if (!active) return;
        setHealth(healthData);
        setHealthStatus("ok");
      } catch (err) {
        if (!active) return;
        setHealthError(err.message);
        setHealthStatus("error");
        return;
      }

      try {
        const [docsData, unitsData] = await Promise.all([
          listDocuments(),
          getUnits(),
        ]);
        if (!active) return;
        setDocuments(docsData || []);
        setUnits(unitsData || []);
      } catch (err) {
        if (!active) return;
        setUploadError(err.message);
      }
    }

    loadInitial();
    return () => {
      active = false;
    };
  }, []);

  async function refreshDocsAndUnits() {
    const [docsData, unitsData] = await Promise.all([
      listDocuments(),
      getUnits(),
    ]);
    const nextUnits = unitsData || [];
    setDocuments(docsData || []);
    setUnits(nextUnits);
    reconcileSelectedUnit(nextUnits);
  }

  async function handleUpload({ file, docType, unit }) {
    setUploading(true);
    setUploadError("");
    setUploadWarning("");
    setUploadSuccess("");
    try {
      const result = await uploadDocument({ file, docType, unit });
      await refreshDocsAndUnits();
      if (result?.warning) {
        setUploadWarning(result.warning);
      } else {
        setUploadSuccess(
          docType === "syllabus"
            ? `Uploaded syllabus "${result.filename}".`
            : `Uploaded "${result.filename}" (${result.pages} pages, ${result.chunks} chunks).`
        );
      }
      return true;
    } catch (err) {
      setUploadError(err.message);
      return false;
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(docId) {
    setDeletingId(docId);
    setUploadError("");
    setUploadWarning("");
    setUploadSuccess("");
    try {
      await deleteDocument(docId);
      await refreshDocsAndUnits();
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSaveUnits(nextUnits) {
    setSavingUnits(true);
    setUnitsError("");
    setUnitsSuccess("");
    try {
      const saved = await saveUnits(nextUnits);
      const updatedUnits = saved || [];
      setUnits(updatedUnits);
      reconcileSelectedUnit(updatedUnits);
      const docsData = await listDocuments();
      setDocuments(docsData || []);
      setUnitsSuccess("Units saved and notes re-tagged.");
    } catch (err) {
      setUnitsError(err.message);
    } finally {
      setSavingUnits(false);
    }
  }

  async function handleSend(question) {
    setSending(true);
    setChatError("");

    // Only successful prior turns belong in history; failed requests are never added.
    const history = messages
      .slice(-MAX_HISTORY_MESSAGES)
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const data = await sendChat({
        question,
        unit: selectedUnit,
        history,
      });

      setMessages((prev) => [
        ...prev,
        { id: makeId("u"), role: "user", content: question },
        {
          id: makeId("a"),
          role: "assistant",
          content: data.answer,
          found: Boolean(data.found),
          sources: data.sources || [],
        },
      ]);
      return true;
    } catch (err) {
      setChatError(err.message);
      return false;
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>AI Study Assistant</h1>
        <HealthBadge
          status={healthStatus}
          health={health}
          error={healthError}
        />
      </header>

      <main className="layout">
        <aside className="sidebar">
          <FocusPanel />
          <DocumentPanel
            documents={documents}
            units={units}
            uploading={uploading}
            deletingId={deletingId}
            uploadError={uploadError}
            uploadWarning={uploadWarning}
            uploadSuccess={uploadSuccess}
            onUpload={handleUpload}
            onDelete={handleDelete}
          />
          <UnitEditor
            units={units}
            saving={savingUnits}
            saveError={unitsError}
            saveSuccess={unitsSuccess}
            onSave={handleSaveUnits}
          />
        </aside>

        <section className="main-content">
          <ChatPanel
            units={units}
            selectedUnit={selectedUnit}
            onUnitChange={setSelectedUnit}
            messages={messages}
            sending={sending}
            chatError={chatError}
            onSend={handleSend}
          />
        </section>
      </main>
    </div>
  );
}
