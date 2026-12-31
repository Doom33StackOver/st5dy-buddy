import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import MarkdownAnswer from "./MarkdownAnswer.jsx";

describe("MarkdownAnswer", () => {
  it("renders GFM Markdown tables safely", () => {
    const md = [
      "| Clause | Purpose |",
      "| --- | --- |",
      "| WHERE | Filters rows before grouping [1] |",
      "| HAVING | Filters groups after GROUP BY [1] |",
    ].join("\n");

    render(<MarkdownAnswer text={md} />);

    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("Clause")).toBeInTheDocument();
    expect(screen.getByText(/Filters rows before grouping/)).toBeInTheDocument();
    expect(screen.getByText(/Filters groups after GROUP BY/)).toBeInTheDocument();
  });

  it("escapes raw HTML by default instead of rendering live HTML elements", () => {
    const unsafe =
      'Safe text <script>window.__xss=1</script> <img src="x" onerror="window.__xss=2" />';
    const { container } = render(<MarkdownAnswer text={unsafe} />);

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("<script>window.__xss=1</script>");
    expect(container.textContent).toContain('<img src="x"');
  });
});
