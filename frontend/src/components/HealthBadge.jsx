export default function HealthBadge({ status, health, error }) {
  if (status === "loading") {
    return (
      <div className="health-badge health-loading" aria-live="polite">
        Checking backend…
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="health-badge health-error" role="alert">
        Backend unreachable: {error}
      </div>
    );
  }

  return (
    <div className="health-badge health-ok" aria-live="polite">
      <span>API: {health?.ok ? "Connected" : "Unhealthy"}</span>
      <span className="health-sep">•</span>
      <span>LLM: {health?.llm_configured ? "Ready" : "Not configured"}</span>
    </div>
  );
}
