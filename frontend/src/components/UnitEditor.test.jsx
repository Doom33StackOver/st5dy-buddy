import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import UnitEditor from "./UnitEditor.jsx";

describe("UnitEditor", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("confirms before removing a unit and explains manual docs return to automatic tagging", () => {
    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    render(
      <UnitEditor
        units={[{ id: "u2", number: 2, title: "SQL", topics: ["joins"] }]}
        saving={false}
        saveError=""
        saveSuccess=""
        onSave={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy.mock.calls[0][0]).toMatch(/automatic tagging/i);
    expect(screen.getByDisplayValue("SQL")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByDisplayValue("SQL")).not.toBeInTheDocument();
  });

  it("validates positive unique numbers and saves topics array", () => {
    const onSave = vi.fn();
    render(
      <UnitEditor
        units={[
          { id: "u2", number: 2, title: "SQL", topics: ["joins"] },
          { id: "u5", number: 5, title: "Indexing", topics: ["B+ tree"] },
        ]}
        saving={false}
        saveError=""
        saveSuccess=""
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText("Unit number 2"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save units" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/duplicate unit number/i);
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Unit number 2"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Unit topics 1"), { target: { value: "joins\ngroup by\n" } });
    fireEvent.click(screen.getByRole("button", { name: "Save units" }));
    expect(onSave).toHaveBeenCalledWith([
      { id: "u2", number: 2, title: "SQL", topics: ["joins", "group by"] },
      { id: "u5", number: 5, title: "Indexing", topics: ["B+ tree"] },
    ]);
  });
});
