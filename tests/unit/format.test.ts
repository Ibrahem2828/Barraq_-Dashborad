import { describe, expect, it } from "vitest";
import { formatBytes } from "@/lib/ui/format";

describe("formatBytes", () => {
  it("formats bytes, kilobytes and megabytes with one decimal above 1024", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(1024 * 1024)).toBe("1.0 MB");
    expect(formatBytes(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });

  it("returns the default dash placeholder for missing, invalid or negative sizes", () => {
    expect(formatBytes(undefined)).toBe("—");
    expect(formatBytes(null)).toBe("—");
    expect(formatBytes("1024")).toBe("—");
    expect(formatBytes(-1)).toBe("—");
    expect(formatBytes(Number.NaN)).toBe("—");
  });

  it("lets a caller keep its own empty placeholder", () => {
    expect(formatBytes(undefined, "")).toBe("");
    expect(formatBytes(-5, "")).toBe("");
    expect(formatBytes(0, "")).toBe("0 B");
  });
});
