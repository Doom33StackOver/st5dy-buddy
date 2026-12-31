import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// Raw HTML is intentionally NOT enabled (no rehype-raw); default escaping keeps
// tags like <script> or <img> as harmless literal text.
export default function MarkdownAnswer({ text }) {
  return (
    <div className="markdown-answer">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
    </div>
  );
}
