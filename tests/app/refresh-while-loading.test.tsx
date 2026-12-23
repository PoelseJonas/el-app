import { render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RefreshWhileLoading } from "@/app/refresh-while-loading";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it("asks for the page again every 30 seconds, until it is taken away", () => {
  // Arrange
  const { unmount } = render(<RefreshWhileLoading />);

  // Act
  vi.advanceTimersByTime(60_000);
  unmount();
  vi.advanceTimersByTime(60_000);

  // Assert
  expect(router.refresh).toHaveBeenCalledTimes(2);
});
