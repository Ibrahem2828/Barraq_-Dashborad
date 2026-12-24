import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const tokensCss = readFileSync(new URL("../../app/styles/tokens.css", import.meta.url), "utf8");

function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6});`).exec(tokensCss);
  if (!match) throw new Error(`missing hex token --${name}`);
  return match[1];
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const linear = channels.map((value) =>
    value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function mix(a: string, b: string, t: number): string {
  const channels = [1, 3, 5].map((index) => {
    const from = parseInt(a.slice(index, index + 2), 16);
    const to = parseInt(b.slice(index, index + 2), 16);
    return Math.round(from + (to - from) * t)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

/**
 * `.avatar` renders 12px white initials on a purple -> blue gradient, so its
 * blue end alone has to clear 4.5:1. The shared --blue (#1977e9) only reaches
 * ~4.3:1, which is why the avatar gradient ends in its own darker --blue-avatar.
 */
describe("avatar gradient contrast", () => {
  const purple = token("purple");
  const avatarBlue = token("blue-avatar");

  it("ends the avatar gradient in the darker avatar blue, not the shared --blue", () => {
    expect(tokensCss).toMatch(/--gradient-avatar:\s*linear-gradient\([^;]*var\(--purple\)[^;]*var\(--blue-avatar\)\)/);
    expect(tokensCss).not.toMatch(/--gradient-avatar:[^;]*var\(--blue\)\s*\)/);
  });

  it("keeps white avatar initials at or above 4.5:1 across the whole gradient", () => {
    const stops = [0, 0.25, 0.5, 0.75, 1].map((t) => mix(purple, avatarBlue, t));
    for (const stop of stops) {
      expect(contrast("#ffffff", stop), stop).toBeGreaterThanOrEqual(4.5);
    }
  });
});
