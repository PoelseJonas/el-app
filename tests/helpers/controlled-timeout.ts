import { vi } from "vitest";

/**
 * Puts the timeout under the test's control, so nothing waits in real time. The two answers
 * below let it run out at the exact moment they describe.
 */
export function controlledTimeout() {
  const controller = new AbortController();
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockReturnValue(controller.signal);
  const expire = () =>
    controller.abort(new DOMException("timed out", "TimeoutError"));

  /** The server never answers. Like real fetch, only the signal can end the wait. */
  const neverAnswers = (init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      signal?.addEventListener("abort", () => reject(signal.reason));
      expire();
    });

  /** Status 200 arrives, but the body stops halfway. */
  const neverFinishes = (init?: RequestInit) => {
    const body = new ReadableStream(
      {
        pull(stream) {
          const signal = init?.signal;
          signal?.addEventListener("abort", () => stream.error(signal.reason));
          expire();
        },
      },
      // Nothing is read ahead, so pull() runs when the client starts reading the body.
      { highWaterMark: 0 },
    );
    return new Response(body);
  };

  return { timeout, neverAnswers, neverFinishes };
}
