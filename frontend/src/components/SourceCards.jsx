export default function SourceCards({ sources }) {
  if (!sources || sources.length === 0) {
    return null;
  }

  return (
    <div className="source-cards" aria-label="Cited sources">
      {sources.map((src) => (
        <article key={`${src.document_id}-${src.page}-${src.n}`} className="source-card">
          <header className="source-card-header">
            <span className="source-number">[{src.n}]</span>
            <span className="source-file">{src.filename}</span>
            <span className="source-page">Page {src.page}</span>
          </header>
          <p className="source-snippet">{src.snippet}</p>
        </article>
      ))}
    </div>
  );
}
