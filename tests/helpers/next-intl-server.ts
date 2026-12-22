// Stand-in for "next-intl/server", which only works inside a Next.js request. Always Danish.
// Use as: vi.mock("next-intl/server", () => import("@tests/helpers/next-intl-server"));

import {
  createFormatter,
  createTranslator,
  type NamespaceKeys,
  type NestedKeyOf,
} from "next-intl";
import da from "@/i18n/messages/da.json";

type Namespace = NamespaceKeys<typeof da, NestedKeyOf<typeof da>>;

export async function getLocale() {
  return "da";
}

export async function getFormatter() {
  return createFormatter({ locale: "da", timeZone: "Europe/Copenhagen" });
}

export async function getTranslations(namespace: Namespace) {
  return createTranslator({ locale: "da", messages: da, namespace });
}
