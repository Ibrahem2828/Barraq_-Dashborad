import { describe, expect, it, vi } from "vitest";
import {
  actionBusyKey,
  buildAskedBody,
  canDeleteRow,
  canEditRow,
  composeInput,
  createPayload,
  detailFields,
  editPayload,
  isFilteredQuery,
  nextActionStep,
  visibleRowActions
} from "@/lib/ui/resource-actions";
import type { MutateConfig, RowAction } from "@/components/data/resource/types";
import type { AnyRecord } from "@/types/api";

const baseAction: RowAction = {
  label: "Close",
  endpoint: () => "admin/things/1/close/"
};

describe("actionBusyKey", () => {
  it("uses the record key with the public_id > id precedence", () => {
    expect(actionBusyKey(baseAction, { id: 14 })).toBe("Close-14");
    expect(actionBusyKey(baseAction, { id: 14, public_id: "org-1" })).toBe("Close-org-1");
  });

  it("falls back to the generic record token when the row has no key", () => {
    expect(actionBusyKey(baseAction, { title: "no id" })).toBe("Close-record");
  });
});

describe("visibleRowActions / canEditRow / canDeleteRow", () => {
  const actions: RowAction[] = [
    { ...baseAction, label: "Always" },
    { ...baseAction, label: "Pending only", visible: (row) => row.status === "open" }
  ];

  it("returns no actions without a selected record", () => {
    expect(visibleRowActions(actions, null)).toEqual([]);
  });

  it("filters actions by their visible predicate", () => {
    expect(visibleRowActions(actions, { status: "open" }).map((a) => a.label)).toEqual(["Always", "Pending only"]);
    expect(visibleRowActions(actions, { status: "closed" }).map((a) => a.label)).toEqual(["Always"]);
  });

  it("checks edit allow() and delete allow/function", () => {
    const config: MutateConfig = {
      title: "Edit",
      fields: [],
      allow: (row) => row.editable === true
    };
    expect(canEditRow(null, config)).toBe(false);
    expect(canEditRow({ editable: false }, config)).toBe(false);
    expect(canEditRow({ editable: true }, config)).toBe(true);
    expect(canEditRow({}, { title: "Edit", fields: [] })).toBe(true);
    expect(canEditRow({}, undefined)).toBe(false);

    expect(canDeleteRow(null, true)).toBe(false);
    expect(canDeleteRow({}, true)).toBe(true);
    expect(canDeleteRow({}, false)).toBe(false);
    expect(canDeleteRow({}, undefined)).toBe(false);
    expect(canDeleteRow({ can: true }, (row) => Boolean(row.can))).toBe(true);
    expect(canDeleteRow({ can: false }, (row) => Boolean(row.can))).toBe(false);
  });
});

describe("nextActionStep", () => {
  it("orders confirm -> prompt -> compose -> form -> run", () => {
    const full: RowAction = {
      ...baseAction,
      confirm: "Sure?",
      ask: { message: "Reason", buildBody: (input) => ({ input }) },
      compose: { title: "Compose", label: "Message", buildBody: (input) => ({ input }) },
      form: { title: "Form", fields: [], buildBody: (values) => values }
    };
    expect(nextActionStep(full)).toBe("confirm");
    expect(nextActionStep(full, ["confirm"])).toBe("prompt");
    expect(nextActionStep(full, ["confirm", "prompt"])).toBe("compose");
    expect(nextActionStep(full, ["confirm", "prompt", "compose"])).toBe("form");
    expect(nextActionStep(full, ["confirm", "prompt", "compose", "form"])).toBe("run");
    expect(nextActionStep(baseAction)).toBe("run");
  });

  it("skips absent steps", () => {
    expect(nextActionStep({ ...baseAction, ask: { message: "m", buildBody: () => ({}) } })).toBe("prompt");
    expect(nextActionStep({ ...baseAction, compose: { title: "t", label: "l", buildBody: () => ({}) } })).toBe("compose");
    expect(nextActionStep({ ...baseAction, form: { title: "t", fields: [], buildBody: () => ({}) } })).toBe("form");
  });
});

describe("buildAskedBody", () => {
  const messages = { required: "required!", failed: "failed!" };
  const ask = { message: "Reason", buildBody: (input: string, row: AnyRecord) => ({ reason: input, id: row.id }) };

  it("rejects empty and whitespace-only input with the required message", () => {
    expect(buildAskedBody("", { id: 1 }, ask, messages)).toEqual({ ok: false, error: "required!" });
    expect(buildAskedBody("   ", { id: 1 }, ask, messages)).toEqual({ ok: false, error: "required!" });
  });

  it("trims the input before building the body", () => {
    expect(buildAskedBody("  spam  ", { id: 9 }, ask, messages)).toEqual({
      ok: true,
      body: { reason: "spam", id: 9 }
    });
  });

  it("turns a throwing buildBody into an error result", () => {
    const throwing = {
      message: "Reason",
      buildBody: () => {
        throw new RangeError("too short");
      }
    };
    expect(buildAskedBody("x", { id: 1 }, throwing, messages)).toEqual({ ok: false, error: "too short" });

    const nonError = {
      message: "Reason",
      buildBody: () => {
        throw "nope";
      }
    };
    expect(buildAskedBody("x", { id: 1 }, nonError, messages)).toEqual({ ok: false, error: "failed!" });
  });
});

describe("detailFields", () => {
  it("omits named keys and the raw messages list", () => {
    const row = { id: 1, title: "T", messages: [1, 2], password: "hidden" };
    expect(detailFields(row, ["password"])).toEqual([
      ["id", 1],
      ["title", "T"]
    ]);
  });
});

describe("createPayload / editPayload", () => {
  const fields = [
    { key: "name", label: "Name", required: true },
    { key: "seats", label: "Seats", type: "number" as const },
    { key: "active", label: "Active", type: "checkbox" as const }
  ];

  it("uses toBody when supplied, for create and edit", () => {
    const config: MutateConfig = {
      title: "Thing",
      fields,
      toBody: (values, row) => ({ ...values, rowId: row?.id ?? null })
    };
    expect(createPayload(config, { name: " A ", seats: "3", active: true })).toEqual({
      name: " A ",
      seats: "3",
      active: true,
      rowId: null
    });
    expect(editPayload(config, { name: "B", seats: "", active: false }, { id: 5 })).toEqual({
      name: "B",
      seats: "",
      active: false,
      rowId: 5
    });
  });

  it("falls back to the typed form payload when toBody is absent", () => {
    const config: MutateConfig = { title: "Thing", fields };
    expect(createPayload(config, { name: " A ", seats: "3", active: 1 })).toEqual({
      name: "A",
      seats: 3,
      active: true
    });
    expect(editPayload(config, { name: "B", seats: "", active: false }, { id: 5 })).toEqual({
      name: "B",
      active: false
    });
  });
});

describe("composeInput / isFilteredQuery", () => {
  it("trims the compose textarea value", () => {
    expect(composeInput({ message: "  hello  " })).toBe("hello");
    expect(composeInput({})).toBe("");
    expect(composeInput({ message: null })).toBe("");
  });

  it("detects an active search or any non-empty filter value", () => {
    expect(isFilteredQuery("", {})).toBe(false);
    expect(isFilteredQuery("", { status: "" })).toBe(false);
    expect(isFilteredQuery("ali", {})).toBe(true);
    expect(isFilteredQuery("", { status: "open" })).toBe(true);
  });
});

describe("helpers stay pure", () => {
  it("never touch window or fetch", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    createPayload({ fields: [{ key: "name", label: "Name" }] }, { name: "x" });
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
