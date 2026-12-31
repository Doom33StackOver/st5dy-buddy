import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App.jsx";

function jsonResp(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/json" },
    json: async () => body,
  };
}

function mockBaseApi({ units = [], documents = [], chatImpl } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, opts) => {
    const path = String(url);
    if (path.endsWith("/api/health")) {
      return jsonResp({ ok: true, llm_configured: true });
    }
    if (path.endsWith("/api/documents") && (!opts?.method || opts.method === "GET")) {
      return jsonResp(documents);
    }
    if (path.endsWith("/api/units") && (!opts?.method || opts.method === "GET")) {
      return jsonResp(units);
    }
    if (path.endsWith("/api/chat") && opts?.method === "POST") {
      return chatImpl(JSON.parse(opts.body));
    }
    return jsonResp({}, 404);
  });
}

describe("App Phase 3 flow", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows backend health and uses saved unit numbers in the chat filter", async () => {
    mockBaseApi({
      units: [
        { id: "u2", number: 2, title: "SQL", topics: [] },
        { id: "u5", number: 5, title: "Indexing", topics: [] },
      ],
    });

    render(<App />);

    expect(await screen.findByText(/API: Connected/i)).toBeInTheDocument();
    expect(screen.getByText(/LLM: Ready/i)).toBeInTheDocument();

    const filter = screen.getByLabelText("Filter unit");
    const values = Array.from(filter.querySelectorAll("option")).map((o) => o.value);
    expect(values).toEqual(["", "0", "2", "5"]);
  });

  it("tests 'Explain atomicity for 2 marks' and 'for 5 marks' with history and source cards", async () => {
    const chatPayloads = [];
    mockBaseApi({
      units: [{ id: "u4", number: 4, title: "Transactions and Indexing", topics: ["ACID"] }],
      chatImpl: async (payload) => {
        chatPayloads.push(payload);
        if (payload.question.includes("2 marks")) {
          return jsonResp({
            answer: "Atomicity means all operations happen or none do [1].",
            found: true,
            sources: [
              {
                n: 1,
                document_id: "doc1",
                filename: "dbms_notes.pdf",
                page: 7,
                snippet: "Atomicity means all operations happen or none do.",
              },
            ],
          });
        }
        return jsonResp({
          answer:
            "Atomicity means all operations happen or none do [1]. Your notes do not contain more detail for a 5-mark answer.",
          found: true,
          sources: [
            {
              n: 1,
              document_id: "doc1",
              filename: "dbms_notes.pdf",
              page: 7,
              snippet: "Atomicity means all operations happen or none do.",
            },
          ],
        });
      },
    });

    render(<App />);
    await screen.findByText(/API: Connected/i);

    const input = screen.getByLabelText("Ask a question");
    fireEvent.change(input, { target: { value: "Explain atomicity for 2 marks" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(
      await screen.findByText("Atomicity means all operations happen or none do [1].")
    ).toBeInTheDocument();
    expect(screen.getByText("Page 7")).toBeInTheDocument();
    expect(chatPayloads[0].history).toEqual([]);

    fireEvent.change(input, { target: { value: "Explain atomicity for 5 marks" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(
      await screen.findByText(/notes do not contain more detail for a 5-mark answer/i)
    ).toBeInTheDocument();
    expect(chatPayloads[1].history).toEqual([
      { role: "user", content: "Explain atomicity for 2 marks" },
      {
        role: "assistant",
        content: "Atomicity means all operations happen or none do [1].",
      },
    ]);
  });

  it("disables Send while pending and excludes failed requests from chat history", async () => {
    let callCount = 0;
    let resolveFirst;
    const chatPayloads = [];

    mockBaseApi({
      chatImpl: async (payload) => {
        chatPayloads.push(payload);
        callCount += 1;
        if (callCount === 1) {
          return new Promise((resolve) => {
            resolveFirst = () =>
              resolve(jsonResp({ detail: "LLM request failed" }, 502));
          });
        }
        return jsonResp({
          answer: "Not found in your notes",
          found: false,
          sources: [],
        });
      },
    });

    render(<App />);
    await screen.findByText(/API: Connected/i);

    const input = screen.getByLabelText("Ask a question");
    fireEvent.change(input, { target: { value: "Will fail" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByRole("button", { name: "Sending…" })).toBeDisabled();
    resolveFirst();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /ai service failed/i
    );

    fireEvent.change(input, { target: { value: "Second try" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(screen.getByText("Not found in your notes")).toBeInTheDocument();
    });
    // Failed first request must NOT appear in history.
    expect(chatPayloads[1].history).toEqual([]);
  });
});
