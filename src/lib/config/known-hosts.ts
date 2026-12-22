// Which host names the app answers to. See src/proxy.ts for why.

export const THIS_COMPUTER = ["localhost", "127.0.0.1", "[::1]"];

/** `host` is the request's Host header, e.g. "localhost:3000". Anything unknown is refused. */
export function isKnownHost(
  host: string | null,
  extraHosts: string[],
): boolean {
  // Parsed as an address, so "localhost@evil.example" does not pass as local.
  const hostname = URL.parse(`http://${host ?? ""}`)?.hostname;
  if (!hostname) return false;
  return THIS_COMPUTER.includes(hostname) || extraHosts.includes(hostname);
}
