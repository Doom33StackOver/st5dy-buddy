import { useEffect, useState } from "react";

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export default function App() {
  const [status, setStatus] = useState("loading");
  const [health, setHealth] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function checkHealth() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/health`);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        if (active) {
          setHealth(data);
          setStatus("ok");
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Request failed");
          setStatus("error");
        }
      }
    }

    checkHealth();
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="container">
      <h1>AI Study Assistant</h1>
      <section className="card" aria-live="polite">
        <h2>Backend Status</h2>
        {status === "loading" && <p>Checking backend health...</p>}
        {status === "ok" && health && (
          <dl>
            <dt>API</dt>
            <dd>{health.ok ? "Connected" : "Unhealthy"}</dd>
            <dt>LLM configured</dt>
            <dd>{health.llm_configured ? "Yes" : "No"}</dd>
          </dl>
        )}
        {status === "error" && (
          <p className="error">Could not reach backend ({error}).</p>
        )}
      </section>
    </main>
  );
}
