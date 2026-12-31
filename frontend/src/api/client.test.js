import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  deleteDocument,
  getHealth,
  getUnits,
  listDocuments,
  saveUnits,
  sendChat,
  uploadDocument,
} from "./client.js";

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/json" },
    json: async () => body,
  };
}

describe("API client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("omits unit field on automatic notes upload and includes it when set", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse({ id: "1", filename: "a.pdf", pages: 1, chunks: 1 }, 201));

    const file = new File(["%PDF-1.4"], "a.pdf", { type: "application/pdf" });

    await uploadDocument({ file, docType: "notes", unit: null });
    const autoBody = fetchMock.mock.calls[0][1].body;
    expect(autoBody.has("unit")).toBe(false);
    expect(autoBody.get("doc_type")).toBe("notes");

    await uploadDocument({ file, docType: "notes", unit: 5 });
    const manualBody = fetchMock.mock.calls[1][1].body;
    expect(manualBody.get("unit")).toBe("5");
  });

  it("sends correct methods for health, docs, units, and chat", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, opts) => {
      if (opts?.method === "DELETE") {
        return { ok: true, status: 204, headers: { get: () => "" } };
      }
      return jsonResponse({});
    });

    await getHealth();
    await listDocuments();
    await deleteDocument("abc/123");
    await getUnits();
    await saveUnits([{ number: 2, title: "SQL", topics: [] }]);
    await sendChat({ question: "Hi?", unit: 0, history: [{ role: "user", content: "Hey" }] });

    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/health$/);
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/api\/documents$/);
    expect(fetchMock.mock.calls[2][0]).toMatch(/\/api\/documents\/abc%2F123$/);
    expect(fetchMock.mock.calls[3][0]).toMatch(/\/api\/units$/);
    expect(fetchMock.mock.calls[4][1].method).toBe("PUT");
    const chatPayload = JSON.parse(fetchMock.mock.calls[5][1].body);
    expect(chatPayload).toEqual({
      question: "Hi?",
      unit: 0,
      history: [{ role: "user", content: "Hey" }],
    });
  });

  it.each([
    [400, { detail: "" }, /could not be processed/i],
    [404, { detail: "" }, /not found/i],
    [413, { detail: "" }, /too large/i],
    [415, { detail: "" }, /only valid pdf/i],
    [422, { detail: "Scanned PDF not supported" }, /scanned pdf not supported/i],
    [502, { detail: "SECRET RAW PROVIDER MSG" }, /ai service failed/i],
    [503, { detail: "SECRET CONFIG MSG" }, /not configured/i],
  ])("maps HTTP %i to plain-language ApiError", async (status, body, pattern) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(body, status));

    await expect(getHealth()).rejects.toMatchObject({
      name: "ApiError",
      status,
      message: expect.stringMatching(pattern),
    });
  });

  it("maps network failures to a plain-language ApiError", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(getHealth()).rejects.toBeInstanceOf(ApiError);
    await expect(getHealth()).rejects.toThrow(/could not reach the backend/i);
  });
});
