/**
 * The real client address, as the gateway saw it.
 *
 * Every call the dashboard makes to Django leaves from the dashboard
 * container, so without help Django sees one address for every admin and its
 * per-IP throttles (login, password reset) put them all in a single bucket.
 * Caddy stamps the peer address into this header on every request to the
 * dashboard (overwriting anything the client sent); Django believes it only
 * from a private hop (`CLIENT_IP_HEADER` + `apps/common/client_ip.py` in the
 * backend).
 *
 * Only this header is read. `X-Forwarded-For` is never used: a client sets it.
 *
 * Deliberately free of `node:` imports and `next/headers` so middleware (Edge
 * runtime) and route handlers (Node runtime) share the same validation.
 */
export const CLIENT_IP_HEADER = "X-Baraq-Client-IP";

const IPV4_OCTET = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const IPV4_RE = new RegExp(`^${IPV4_OCTET}(?:\\.${IPV4_OCTET}){3}$`, "u");
const IPV6_CHARS_RE = /^[0-9A-Fa-f:.]+$/u;

function isIPv6(candidate: string): boolean {
  if (!candidate.includes(":") || !IPV6_CHARS_RE.test(candidate)) return false;
  // An embedded dotted quad (::ffff:1.2.3.4) must itself be strict IPv4; the
  // WHATWG parser below would otherwise accept what Python rejects.
  const lastColon = candidate.lastIndexOf(":");
  const tail = candidate.slice(lastColon + 1);
  if (tail.includes(".") && !IPV4_RE.test(tail)) return false;
  try {
    // The WHATWG URL parser implements the full RFC 4291 grammar (one "::",
    // at most eight groups, groups of <= 4 hex digits) and throws otherwise.
    new URL(`http://[${candidate}]/`);
    return true;
  } catch {
    return false;
  }
}

/** The value as a bare IPv4/IPv6 address, or null when it is anything else. */
export function parseClientIp(value: string | null | undefined): string | null {
  const candidate = value?.trim();
  if (!candidate || candidate.length > 45) return null;
  if (IPV4_RE.test(candidate) || isIPv6(candidate)) return candidate;
  return null;
}

/** The gateway-set client IP carried by these incoming request headers, if valid. */
export function clientIpFromHeaders(
  headers: Pick<Headers, "get"> | null | undefined,
): string | null {
  if (!headers) return null;
  return parseClientIp(headers.get(CLIENT_IP_HEADER));
}

/**
 * Applies the forwarded client IP to an outgoing header record: set when the
 * incoming value is valid, and any caller-supplied value under any casing is
 * removed otherwise, so the header can only ever carry what Caddy stamped.
 */
export function applyClientIpHeader(
  outgoing: Record<string, string>,
  clientIp: string | null,
): Record<string, string> {
  const lower = CLIENT_IP_HEADER.toLowerCase();
  for (const key of Object.keys(outgoing)) {
    if (key.toLowerCase() === lower) delete outgoing[key];
  }
  if (clientIp) outgoing[CLIENT_IP_HEADER] = clientIp;
  return outgoing;
}
