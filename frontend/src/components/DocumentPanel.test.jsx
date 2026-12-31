import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DocumentPanel from "./DocumentPanel.jsx";

describe("DocumentPanel", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses actual saved unit numbers and offers no 0 option on upload", () => {
    render(
      <DocumentPanel
        documents={[]}
        units={[
          { id: "u2", number: 2, title: "SQL", topics: [] },
          { id: "u5", number: 5, title: "Indexing", topics: [] },
        ]}
        uploading={false}
        deletingId={null}
        uploadError=""
        uploadWarning=""
        uploadSuccess=""
        onUpload={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const select = screen.getByLabelText("Unit tagging");
    const values = Array.from(select.querySelectorAll("option")).map((o) => o.value);
    expect(values).toEqual(["", "2", "5"]);
    expect(values).not.toContain("0");
    expect(values).not.toContain("1");
  });

  it("confirms before uploading a syllabus and before deleting a document", async () => {
    const onUpload = vi.fn().mockResolvedValue(true);
    const onDelete = vi.fn();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true).mockReturnValueOnce(false).mockReturnValueOnce(true);

    render(
      <DocumentPanel
        documents={[
          { id: "d1", filename: "notes.pdf", doc_type: "notes", pages: 9, chunks: 9, unit: null },
        ]}
        units={[]}
        uploading={false}
        deletingId={null}
        uploadError=""
        uploadWarning="No Unit or Module headings found; existing units were kept."
        uploadSuccess=""
        onUpload={onUpload}
        onDelete={onDelete}
      />
    );

    expect(
      screen.getByText(/No Unit or Module headings found/i)
    ).toBeInTheDocument();

    // Syllabus upload cancelled -> onUpload not called.
    fireEvent.change(screen.getByLabelText("Document type"), { target: { value: "syllabus" } });
    const file = new File(["%PDF-1.4"], "syl.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("PDF file"), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy.mock.calls[0][0]).toMatch(/replace your saved units/i);
    expect(onUpload).not.toHaveBeenCalled();

    // Syllabus upload confirmed -> called.
    fireEvent.click(screen.getByRole("button", { name: "Upload" }));
    await waitFor(() => {
      expect(onUpload).toHaveBeenCalledWith({ file, docType: "syllabus", unit: null });
    });

    // Delete cancelled -> not called; confirmed -> called.
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(confirmSpy.mock.calls[2][0]).toMatch(/indexed chunks/i);

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledWith("d1");
  });

  it("disables Upload button while uploading", () => {
    render(
      <DocumentPanel
        documents={[]}
        units={[]}
        uploading={true}
        deletingId={null}
        uploadError=""
        uploadWarning=""
        uploadSuccess=""
        onUpload={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: "Uploading…" })).toBeDisabled();
  });
});
