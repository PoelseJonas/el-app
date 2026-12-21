// Opens the app to the other devices on the network, so it can be tried on a phone.
// Run with `npm run phone`. The app has no login, so anyone on the network can open it
// meanwhile. That is why it always runs without secrets and only shows demo data.

import { spawnSync } from "node:child_process";
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";

// Not 3000, so it never shares a port with `npm run dev`, which may use a real token.
const PORT = "3001";

/** Add every new secret here. Empty and not removed, so Next.js won't read it from .env.local. */
export function withoutSecrets(
  env: Partial<NodeJS.ProcessEnv>,
): Partial<NodeJS.ProcessEnv> {
  return { ...env, ELOVERBLIK_REFRESH_TOKEN: "" };
}

type Address = Pick<NetworkInterfaceInfo, "address" | "internal"> & {
  family: string;
};

/** The addresses other devices can use. Next.js only prints 0.0.0.0, which a phone can't open. */
export function networkUrls(
  interfaces: Record<string, Address[] | undefined>,
  port: string,
): string[] {
  return Object.values(interfaces)
    .flatMap((addresses) => addresses ?? [])
    .filter(({ family, internal }) => family === "IPv4" && !internal)
    .map(({ address }) => `http://${address}:${port}`);
}

function runNext(...args: string[]) {
  const { status } = spawnSync(
    process.execPath,
    ["node_modules/next/dist/bin/next", ...args],
    { stdio: "inherit", env: withoutSecrets(process.env) as NodeJS.ProcessEnv },
  );
  if (status !== 0) process.exit(status ?? 1);
}

// Only when run as a command, not when a test imports the file.
if (import.meta.main) {
  runNext("build");
  const urls = networkUrls(networkInterfaces(), PORT).join(" or ");
  console.log(
    `\nOn your phone, open ${urls || "(no network found)"}. Stop with Ctrl+C.\n`,
  );
  runNext("start", "--hostname", "0.0.0.0", "--port", PORT);
}
