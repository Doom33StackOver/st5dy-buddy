import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SourceCards from "./SourceCards.jsx";

describe("SourceCards", () => {
  it("renders source cards keeping exact citation numbers with file, page, and snippet", () => {
    render(
      <SourceCards
        sources={[
          {
            n: 2,
            document_id: "doc-1",
            filename: "dbms_notes.pdf",
            page: 7,
            snippet: "ACID stands for Atomicity, Consistency, Isolation and Durability.",
          },
        ]}
      />
    );

    expect(screen.getByText("[2]")).toBeInTheDocument();
    expect(screen.queryByText("[1]")).not.toBeInTheDocument();
    expect(screen.getByText("dbms_notes.pdf")).toBeInTheDocument();
    expect(screen.getByText("Page 7")).toBeInTheDocument();
    expect(screen.getByText(/ACID stands for Atomicity/)).toBeInTheDocument();
  });
});
