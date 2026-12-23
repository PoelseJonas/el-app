"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const INTERVAL_MS = 30_000;

/**
 * Renders the page again now and then, so old prices and CO2 show up when they arrive. The page
 * leaves it out when nothing is on its way. What the user has chosen on the page is kept.
 */
export function RefreshWhileLoading() {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => router.refresh(), INTERVAL_MS);
    return () => clearInterval(timer);
  }, [router]);

  return null;
}
