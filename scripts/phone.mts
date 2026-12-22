// Opens the app to the other devices on the network, so it can be tried on a phone.
// The app has no login, so anyone on the network can open it meanwhile.
// - `npm run phone` runs without secrets, so it only shows demo data.
// - `npm run phone:own-data` shows the owner's usage to everyone on the network. Only for home.

import { spawnSync } from "node:child_process";
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";

// Not 3000, so it never shares a port with `npm run dev`, which may use a real token.
const PORT = "3001";

const showsOwnData = (args: string[]) => args.includes("--own-data");

/**
 * Leaves out all secrets unless the owner asked for own data. Add every new secret here.
 * Empty and not removed, so Next.js won't read it from .env.local.
 */
export function phoneEnvironment(
  env: Partial<NodeJS.ProcessEnv>,
  args: string[],
): Partial<NodeJS.ProcessEnv> {
  if (showsOwnData(args)) return env;
  return { ...env, ELOVERBLIK_REFRESH_TOKEN: "" };
}

type Address = Pick<NetworkInterfaceInfo, "address" | "internal"> & {
  family: string;
};
type Interfaces = Record<string, Address[] | undefined>;

/** The addresses other devices can use. Next.js only prints 0.0.0.0, which a phone can't open. */
export function networkAddresses(interfaces: Interfaces): string[] {
  return Object.values(interfaces)
    .flatMap((addresses) => addresses ?? [])
    .filter(({ family, internal }) => family === "IPv4" && !internal)
    .map(({ address }) => address);
}

interface PhoneOptions {
  args: string[];
  env: Partial<NodeJS.ProcessEnv>;
  interfaces: Interfaces;
}

/** `runNext` is passed in, so a test can see exactly what the server is started with. */
export function openForPhone(
  { args, env, interfaces }: PhoneOptions,
  runNext: (args: string[], env: Partial<NodeJS.ProcessEnv>) => void,
): void {
  const addresses = networkAddresses(interfaces);
  const phoneEnv = {
    ...phoneEnvironment(env, args),
    // The app refuses all other host names (src/proxy.ts).
    ALLOWED_HOSTS: addresses.join(","),
  };
  runNext(["build"], phoneEnv);

  const urls = addresses.map((address) => `http://${address}:${PORT}`);
  console.log(
    `\nOn your phone, open ${urls.join(" or ") || "(no network found)"}. Stop with Ctrl+C.\n`,
  );
  if (showsOwnData(args)) {
    console.log(
      "WARNING: everyone on this network can see your electricity usage until you stop.\n",
    );
  }
  runNext(["start", "--hostname", "0.0.0.0", "--port", PORT], phoneEnv);
}

// Only when run as a command, not when a test imports the file.
if (import.meta.main) {
  openForPhone(
    { args: process.argv, env: process.env, interfaces: networkInterfaces() },
    (args, env) => {
      const { status } = spawnSync(
        process.execPath,
        ["node_modules/next/dist/bin/next", ...args],
        { stdio: "inherit", env: env as NodeJS.ProcessEnv },
      );
      if (status !== 0) process.exit(status ?? 1);
    },
  );
}
