import { describe, expect, it } from "vitest";
import {
  applyClientIpHeader,
  CLIENT_IP_HEADER,
  clientIpFromHeaders,
  parseClientIp,
} from "./client-ip";

describe("parseClientIp", () => {
  it.each([
    "203.0.113.7",
    "0.0.0.0",
    "255.255.255.255",
    "10.0.0.1",
    "2001:db8::1",
    "::1",
    "::",
    "fe80::1ff:fe23:4567:890a",
    "::ffff:198.51.100.4",
    "2001:0db8:0000:0000:0000:ff00:0042:8329",
  ])("accepts the address %s", (value) => {
    expect(parseClientIp(value)).toBe(value);
  });

  it("trims surrounding whitespace", () => {
    expect(parseClientIp("  203.0.113.7 ")).toBe("203.0.113.7");
  });

  it.each([
    null,
    undefined,
    "",
    "unknown",
    "203.0.113.7, 10.0.0.1",
    "203.0.113.256",
    "203.0.113",
    "203.0.113.07",
    "1.2.3.4.5",
    "0x7f.0.0.1",
    "2001:db8::1::2",
    "2001:db8:::1",
    "12345::1",
    "::ffff:1.2.3.999",
    "[2001:db8::1]",
    "fe80::1%eth0",
    "203.0.113.7:443",
    "evil.example",
    "1.2.3.4\r\nX-Injected: 1",
    "a".repeat(64),
  ])("rejects %j", (value) => {
    expect(parseClientIp(value)).toBeNull();
  });
});

describe("clientIpFromHeaders", () => {
  it("reads only the gateway header, never X-Forwarded-For or X-Real-IP", () => {
    expect(
      clientIpFromHeaders(
        new Headers({ "X-Forwarded-For": "198.51.100.9", "X-Real-IP": "198.51.100.10" }),
      ),
    ).toBeNull();
    expect(
      clientIpFromHeaders(
        new Headers({ "X-Baraq-Client-IP": "203.0.113.7", "X-Forwarded-For": "198.51.100.9" }),
      ),
    ).toBe("203.0.113.7");
  });

  it("returns null without headers", () => {
    expect(clientIpFromHeaders(null)).toBeNull();
  });
});

describe("applyClientIpHeader", () => {
  it("sets the canonical header and removes any caller-supplied casing", () => {
    const out = applyClientIpHeader({ "x-baraq-client-ip": "1.1.1.1", Accept: "a" }, "203.0.113.7");
    expect(out).toEqual({ Accept: "a", [CLIENT_IP_HEADER]: "203.0.113.7" });
  });

  it("strips the header entirely when there is no valid incoming address", () => {
    const out = applyClientIpHeader({ "X-BARAQ-CLIENT-IP": "1.1.1.1" }, null);
    expect(out).toEqual({});
  });
});
