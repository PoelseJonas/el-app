import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { inspect } from "node:util";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  createEloverblikConsumptionSource,
  type Fetch,
} from "@/lib/sources/eloverblik/client";
import { dayRange } from "@/lib/utils/time";
// CONSTRUCTED from the Swagger file, not saved from the real API (see mapper.test.ts).
import meteringPointsFixture from "@tests/fixtures/eloverblik/metering-points.json";
import timeSeriesFixture from "@tests/fixtures/eloverblik/time-series.json";
import { controlledTimeout } from "@tests/helpers/controlled-timeout";

// #region Test data

const BASE_URL = "https://eloverblik.test/api";
const REFRESH_TOKEN = "fake-refresh-token";
const ACCESS_TOKEN = "fake-access-token";
const METER_ID = "000000000000000001";
const BODY_TEXT = "text-from-the-response-body";

const day = dayRange(new Date("2026-12-01T12:00:00Z"));
const NOW = Date.parse("2026-12-21T12:00:00Z");
const now = () => new Date(NOW);

type Answer = (init?: RequestInit) => Response | Promise<Response>;

const json =
  (body: unknown): Answer =>
  () =>
    Response.json(body);
const status =
  (code: number, headers?: HeadersInit): Answer =>
  () =>
    new Response(BODY_TEXT, { status: code, headers });

const tokenOk = json({ result: ACCESS_TOKEN });
const seriesOk = json(timeSeriesFixture);

/** The last answer in a list repeats, so "always 401" is a list of one. */
function setup({
  token = [tokenOk],
  data = [seriesOk],
}: { token?: Answer[]; data?: Answer[] } = {}) {
  let time = NOW;
  const calls: { path: string; init?: RequestInit }[] = [];
  const answerFrom = (answers: Answer[]) =>
    answers.length > 1 ? answers.shift()! : answers[0];
  const tokenAnswers = [...token];
  const dataAnswers = [...data];

  const fetchFn = vi.fn(async (input: string | URL | Request, init) => {
    const path = String(input).replace(BASE_URL, "");
    calls.push({ path, init });
    return answerFrom(path === "/token" ? tokenAnswers : dataAnswers)(init);
  }) as Fetch;

  const source = createEloverblikConsumptionSource({
    refreshToken: REFRESH_TOKEN,
    baseUrl: BASE_URL,
    fetch: fetchFn,
    now: () => new Date(time),
  });
  const advance = (ms: number) => {
    time += ms;
  };
  const tokenCalls = () => calls.filter((call) => call.path === "/token");
  const dataCalls = () => calls.filter((call) => call.path !== "/token");
  return { source, tokenCalls, dataCalls, advance };
}

const authorization = (call: { init?: RequestInit }) =>
  new Headers(call.init?.headers).get("Authorization");

const errorFrom = (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => undefined,
    (error: unknown) => error,
  );

// #endregion

describe("requests", () => {
  it("trades the refresh token for an access token and uses that for data", async () => {
    // Arrange
    const { source, tokenCalls, dataCalls } = setup();

    // Act
    await source.getConsumption(day, METER_ID);

    // Assert
    expect(tokenCalls().map(authorization)).toEqual([
      `Bearer ${REFRESH_TOKEN}`,
    ]);
    expect(dataCalls().map(authorization)).toEqual([`Bearer ${ACCESS_TOKEN}`]);
  });

  it("asks for hourly data for one meter, with the ID only in the body", async () => {
    // Arrange
    const { source, dataCalls } = setup();

    // Act
    const points = await source.getConsumption(day, METER_ID);

    // Assert
    const [{ path, init }] = dataCalls();
    expect(points).toHaveLength(23);
    expect(path).toBe("/meterdata/gettimeseries/2026-12-01/2026-12-02/Hour");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      meteringPoints: { meteringPoint: [METER_ID] },
    });
  });

  it.each([
    [
      "summer midnight is 22 UTC",
      "2026-06-30T22:00Z",
      "2026-07-01T22:00Z",
      "2026-07-01/2026-07-02",
    ],
    [
      "part of a day asks for the whole day",
      "2026-12-01T10:00Z",
      "2026-12-01T12:00Z",
      "2026-12-01/2026-12-02",
    ],
    [
      "23:30 UTC is the next Danish day",
      "2026-12-01T23:30Z",
      "2026-12-01T23:45Z",
      "2026-12-02/2026-12-03",
    ],
    [
      "the 25-hour day",
      "2026-10-24T22:00Z",
      "2026-10-25T23:00Z",
      "2026-10-25/2026-10-26",
    ],
    [
      "the 23-hour day",
      "2026-03-28T23:00Z",
      "2026-03-29T22:00Z",
      "2026-03-29/2026-03-30",
    ],
    [
      "never later than tomorrow (error 30003)",
      "2026-12-20T23:00Z",
      "2026-12-27T23:00Z",
      "2026-12-21/2026-12-22",
    ],
  ])("uses Danish dates: %s", async (_name, start, end, dates) => {
    // Arrange
    const { source, dataCalls } = setup();
    const range = { start: new Date(start), end: new Date(end) };

    // Act
    await source.getConsumption(range, METER_ID);

    // Assert
    expect(dataCalls()[0].path).toBe(`/meterdata/gettimeseries/${dates}/Hour`);
  });

  it.each([
    ["the future", dayRange(now(), 1)],
    ["an empty range", { start: day.start, end: day.start }],
  ])(
    "returns an empty list without calling the API for %s",
    async (_n, range) => {
      // Arrange
      const { source, tokenCalls, dataCalls } = setup();

      // Act
      const points = await source.getConsumption(range, METER_ID);

      // Assert
      expect(points).toEqual([]);
      expect([...tokenCalls(), ...dataCalls()]).toEqual([]);
    },
  );

  it("says that the body is JSON", async () => {
    // Arrange
    const { source, dataCalls } = setup();

    // Act
    await source.getConsumption(day, METER_ID);

    // Assert
    const headers = new Headers(dataCalls()[0].init?.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("keeps tokens and consumption out of the fetch cache", async () => {
    // Arrange
    const { source, tokenCalls, dataCalls } = setup();

    // Act
    await source.getConsumption(day, METER_ID);

    // Assert
    const calls = [...tokenCalls(), ...dataCalls()];
    expect(calls.map((call) => call.init?.cache)).toEqual([
      "no-store",
      "no-store",
    ]);
  });

  it("lists the consumption meters linked to the user", async () => {
    // Arrange
    const { source, dataCalls } = setup({
      data: [json(meteringPointsFixture)],
    });

    // Act
    const meteringPoints = await source.getMeteringPoints();

    // Assert
    expect(source.id).toBe("eloverblik");
    expect(meteringPoints).toHaveLength(2);
    expect(dataCalls()[0].path).toBe(
      "/meteringpoints/meteringpoints?includeAll=false",
    );
  });

  it("shares one token call between simultaneous requests", async () => {
    // Arrange
    const { source, tokenCalls } = setup();
    const request = () => source.getConsumption(day, METER_ID);

    // Act
    await Promise.all([request(), request(), request()]);

    // Assert
    expect(tokenCalls()).toHaveLength(1);
  });
});

describe("a period that starts too early", () => {
  /** Data from `firstDay`, like a meter that is new, or that the customer has just moved in to. */
  function setupFrom(
    firstDay: string,
    errorCode: number,
    /** The day after the newest one that has arrived. */
    missingFrom = "9999-01-01",
  ) {
    const paths: string[] = [];
    const source = createEloverblikConsumptionSource({
      refreshToken: REFRESH_TOKEN,
      baseUrl: BASE_URL,
      now,
      fetch: (async (input: string | URL | Request) => {
        const path = String(input).replace(BASE_URL, "");
        if (path === "/token") return Response.json({ result: ACCESS_TOKEN });
        paths.push(path);
        const [, from, to] = /gettimeseries\/([\d-]+)\/([\d-]+)/.exec(path)!;
        return Response.json(
          from < firstDay || from >= missingFrom
            ? { result: [{ id: METER_ID, success: false, errorCode }] }
            : seriesFor(from, to),
        );
      }) as Fetch,
    });
    return { source, paths };
  }

  /** 1 kWh in the first hour of each day. */
  function seriesFor(from: string, to: string) {
    const Period = [];
    let day = dayRange(new Date(`${from}T12:00:00Z`));
    const end = dayRange(new Date(`${to}T12:00:00Z`)).start;
    for (; day.start < end; day = dayRange(day.end)) {
      Period.push({
        resolution: "PT1H",
        timeInterval: {
          start: day.start.toISOString(),
          end: day.end.toISOString(),
        },
        Point: [
          {
            position: "1",
            "out_Quantity.quantity": "1",
            "out_Quantity.quality": "A04",
          },
        ],
      });
    }
    const series = { businessType: "A04", "measurement_Unit.name": "KWH" };
    return {
      result: [
        {
          id: METER_ID,
          success: true,
          MyEnergyData_MarketDocument: { TimeSeries: [{ ...series, Period }] },
        },
      ],
    };
  }

  const year = {
    start: new Date("2025-11-30T23:00:00Z"),
    end: new Date("2026-12-20T23:00:00Z"),
  };

  it.each([
    ["the meter was registered (30018)", 30018],
    ["the customer got access (30010)", 30010],
  ])("still gives every day since %s", async (_name, errorCode) => {
    // Arrange
    const { source, paths } = setupFrom("2026-06-01", errorCode);

    // Act
    const points = await source.getConsumption(year, METER_ID);

    // Assert: 1 June to 20 December is 203 days.
    expect(points).toHaveLength(203);
    expect(points[0].start).toEqual(new Date("2026-05-31T22:00:00Z"));
    expect(points.at(-1)?.start).toEqual(new Date("2026-12-19T23:00:00Z"));
    // 120 calls a minute are allowed.
    expect(paths.length).toBeLessThanOrEqual(11);
  });

  it("still gives the days before when yesterday has not arrived yet", async () => {
    // Arrange: a question about only 19 December is refused.
    const { source } = setupFrom("2026-06-01", 30018, "2026-12-19");

    // Act
    const points = await source.getConsumption(year, METER_ID);

    // Assert
    expect(points[0]?.start).toEqual(new Date("2026-05-31T22:00:00Z"));
  });

  it("gives every day of a meter that is 3 days old", async () => {
    // Arrange
    const { source } = setupFrom("2026-12-18", 30018);

    // Act
    const points = await source.getConsumption(year, METER_ID);

    // Assert
    expect(points.map((point) => point.start)).toEqual([
      new Date("2026-12-17T23:00:00Z"),
      new Date("2026-12-18T23:00:00Z"),
      new Date("2026-12-19T23:00:00Z"),
    ]);
  });

  it("stops after a few calls when the newest days are refused too", async () => {
    // Arrange
    const { source, paths } = setupFrom("2027-01-01", 30010);

    // Act
    const error = await errorFrom(source.getConsumption(year, METER_ID));

    // Assert
    expect(error).toMatchObject({ name: "MeterAccessError" });
    expect(paths).toHaveLength(5);
  });
});

describe("expired tokens", () => {
  it.each([
    ["401", status(401)],
    ["403 (documented: not a refresh token)", status(403)],
    ["200 with error 50000", json({ success: false, errorCode: 50000 })],
    ["200 with error 50001", json({ success: false, errorCode: 50001 })],
    ["200 with error 50005", json({ success: false, errorCode: 50005 })],
  ])(
    "throws AuthExpiredError when the token call gives %s",
    async (_n, answer) => {
      // Arrange
      const { source, tokenCalls, dataCalls } = setup({ token: [answer] });

      // Act
      const error = await errorFrom(source.getConsumption(day, METER_ID));

      // Assert
      expect(error).toMatchObject({ name: "AuthExpiredError" });
      expect(tokenCalls()).toHaveLength(1);
      expect(dataCalls()).toHaveLength(0);
    },
  );

  it("remembers a refused refresh token, so page views do not hit the rate limit", async () => {
    // Arrange: Eloverblik allows 2 token calls per minute; the third gives 429.
    const { source, tokenCalls } = setup({
      token: [status(401), status(401), status(429)],
    });
    await errorFrom(source.getMeteringPoints());
    await errorFrom(source.getMeteringPoints());

    // Act
    const error = await errorFrom(source.getMeteringPoints());

    // Assert
    expect(error).toMatchObject({ name: "AuthExpiredError" });
    expect(tokenCalls()).toHaveLength(1);
  });

  it("gets a new access token and retries when a data call gives 401", async () => {
    // Arrange
    const { source, dataCalls } = setup({
      token: [json({ result: "old" }), json({ result: "new" })],
      data: [status(401), seriesOk],
    });

    // Act
    const points = await source.getConsumption(day, METER_ID);

    // Assert
    expect(points).toHaveLength(23);
    expect(dataCalls().map(authorization)).toEqual([
      "Bearer old",
      "Bearer new",
    ]);
  });

  it("gives up with AuthExpiredError after exactly one retry", async () => {
    // Arrange
    const { source, tokenCalls, dataCalls } = setup({ data: [status(401)] });

    // Act
    const error = await errorFrom(source.getConsumption(day, METER_ID));

    // Assert
    expect(error).toMatchObject({ name: "AuthExpiredError" });
    expect(tokenCalls()).toHaveLength(2);
    expect(dataCalls()).toHaveLength(2);
  });

  it("remembers refused data calls for a minute, without any new calls", async () => {
    // Arrange: the refresh token is fine, but a third token call would give 429. The tokens
    // differ, like real ones: it is the second, retried token that must be remembered.
    const { source, tokenCalls, dataCalls, advance } = setup({
      token: [
        json({ result: "token-1" }),
        json({ result: "token-2" }),
        status(429),
      ],
      data: [status(401)],
    });
    await errorFrom(source.getMeteringPoints());
    advance(59_999);

    // Act: another kind of call, since the same token is used for all of them.
    const error = await errorFrom(source.getConsumption(day, METER_ID));

    // Assert
    expect(error).toMatchObject({ name: "AuthExpiredError" });
    expect(tokenCalls()).toHaveLength(2);
    expect(dataCalls()).toHaveLength(2);
  });

  it("tries again a minute after refused data calls", async () => {
    // Arrange
    const { source, advance } = setup({
      data: [status(401), status(401), seriesOk],
    });
    await errorFrom(source.getConsumption(day, METER_ID));
    advance(60_000);

    // Act
    const points = await source.getConsumption(day, METER_ID);

    // Assert
    expect(points).toHaveLength(23);
  });

  it("does not remember a 401 when the retry works", async () => {
    // Arrange
    const { source, tokenCalls } = setup({ data: [status(401), seriesOk] });
    await source.getConsumption(day, METER_ID);

    // Act
    const points = await source.getConsumption(day, METER_ID);

    // Assert
    expect(points).toHaveLength(23);
    expect(tokenCalls()).toHaveLength(2);
  });

  it("keeps a newer, working token when an older 401 arrives late", async () => {
    // Arrange: the list of meters is refused twice, but the second 401 is slow. Meanwhile
    // consumption is also refused with token 2 and gets token 3, which works.
    const slowAnswer = Promise.withResolvers<Response>();
    const slowCallStarted = Promise.withResolvers<void>();
    const { source, tokenCalls } = setup({
      token: [1, 2, 3].map((number) => json({ result: `token-${number}` })),
      data: [
        status(401),
        () => {
          slowCallStarted.resolve();
          return slowAnswer.promise;
        },
        status(401),
        seriesOk,
      ],
    });
    const meteringPoints = errorFrom(source.getMeteringPoints());
    await slowCallStarted.promise;
    await source.getConsumption(day, METER_ID);
    slowAnswer.resolve(new Response(null, { status: 401 }));
    await meteringPoints;

    // Act
    const points = await source.getConsumption(day, METER_ID);

    // Assert
    expect(points).toHaveLength(23);
    expect(tokenCalls()).toHaveLength(3);
  });
});

describe("other errors", () => {
  it.each([
    ["seconds", "60", 60],
    ["an HTTP date", "Mon, 21 Dec 2026 12:01:30 GMT", 90],
    ["a date in the past", "Mon, 21 Dec 2026 11:00:00 GMT", 0],
    ["something unreadable", "soon", undefined],
  ])(
    "reads Retry-After as %s on 429, without retrying",
    async (_n, value, seconds) => {
      // Arrange
      const { source, dataCalls } = setup({
        data: [status(429, { "Retry-After": value })],
      });

      // Act
      const error = await errorFrom(source.getConsumption(day, METER_ID));

      // Assert
      expect(error).toMatchObject({ name: "RateLimitedError" });
      expect(error).toHaveProperty("retryAfterSeconds", seconds);
      expect(dataCalls()).toHaveLength(1);
    },
  );

  it("throws RateLimitedError when the token call is rate limited", async () => {
    // Arrange
    const { source, tokenCalls } = setup({ token: [status(429)] });

    // Act
    const error = await errorFrom(source.getMeteringPoints());

    // Assert
    expect(error).toMatchObject({ name: "RateLimitedError" });
    expect(tokenCalls()).toHaveLength(1);
  });

  it.each([503, 400, 403])(
    "throws SourceUnavailableError on %i from a data call, without retrying",
    async (code) => {
      // Arrange
      const { source, dataCalls } = setup({ data: [status(code)] });

      // Act
      const error = await errorFrom(source.getConsumption(day, METER_ID));

      // Assert
      expect(error).toMatchObject({
        name: "SourceUnavailableError",
        reason: "http",
        status: code,
      });
      expect(dataCalls()).toHaveLength(1);
    },
  );

  it.each([
    ["no token", { result: null }],
    ["an empty token", { result: "" }],
    [
      "success: false with text where the token should be",
      { success: false, errorCode: 50002, result: "error text" },
    ],
    [
      "an error that is not about the token",
      { success: false, errorCode: 50002 },
    ],
  ])(
    "throws SourceUnavailableError when the token answer has %s",
    async (_n, body) => {
      // Arrange
      const { source, dataCalls } = setup({ token: [json(body)] });

      // Act
      const error = await errorFrom(source.getMeteringPoints());

      // Assert
      expect(error).toMatchObject({
        name: "SourceUnavailableError",
        reason: "invalid-response",
      });
      expect(dataCalls()).toHaveLength(0);
    },
  );
});

describe("waiting when Eloverblik is busy", () => {
  const busy = [
    ["429 from the token call", "token", 429, { name: "RateLimitedError" }],
    ["429 from a data call", "data", 429, { name: "RateLimitedError" }],
    [
      "503 from the token call",
      "token",
      503,
      { name: "SourceUnavailableError", reason: "http", status: 503 },
    ],
    [
      "503 from a data call",
      "data",
      503,
      { name: "SourceUnavailableError", reason: "http", status: 503 },
    ],
  ] as const;

  it.each(busy)(
    "repeats the error for a minute without new calls after %s",
    async (_n, call, code, expected) => {
      // Arrange
      const { source, tokenCalls, dataCalls, advance } = setup({
        [call]: [status(code), call === "token" ? tokenOk : seriesOk],
      });
      await errorFrom(source.getMeteringPoints());
      const callsBefore = tokenCalls().length + dataCalls().length;
      advance(59_999);

      // Act: another kind of call, since the limit is for the whole IP address.
      const error = await errorFrom(source.getConsumption(day, METER_ID));

      // Assert
      expect(error).toMatchObject(expected);
      expect(tokenCalls().length + dataCalls().length).toBe(callsBefore);
    },
  );

  it.each(busy)("tries again a minute after %s", async (_n, call, code) => {
    // Arrange
    const { source, advance } = setup({
      [call]: [status(code), call === "token" ? tokenOk : seriesOk],
    });
    await errorFrom(source.getConsumption(day, METER_ID));
    advance(60_000);

    // Act
    const points = await source.getConsumption(day, METER_ID);

    // Assert
    expect(points).toHaveLength(23);
  });

  it.each([429, 503])(
    "still waits after a minute when Retry-After on %i is longer",
    async (code) => {
      // Arrange
      const { source, dataCalls, advance } = setup({
        data: [status(code, { "Retry-After": "120" }), seriesOk],
      });
      await errorFrom(source.getConsumption(day, METER_ID));
      advance(119_999);

      // Act
      const error = await errorFrom(source.getConsumption(day, METER_ID));

      // Assert
      expect(error).toBeInstanceOf(Error);
      expect(dataCalls()).toHaveLength(1);
    },
  );

  it("tries again before a minute when Retry-After is shorter", async () => {
    // Arrange
    const { source, advance } = setup({
      data: [status(429, { "Retry-After": "10" }), seriesOk],
    });
    await errorFrom(source.getConsumption(day, METER_ID));
    advance(10_000);

    // Act
    const points = await source.getConsumption(day, METER_ID);

    // Assert
    expect(points).toHaveLength(23);
  });

  it.each([
    ["0", "0"],
    ["negative", "-60"],
    ["a date in the past", "Mon, 21 Dec 2026 11:00:00 GMT"],
  ])("waits 10 seconds when Retry-After is %s", async (_n, value) => {
    // Arrange
    const { source, dataCalls, advance } = setup({
      data: [status(429, { "Retry-After": value }), seriesOk],
    });
    await errorFrom(source.getConsumption(day, METER_ID));
    advance(9_999);

    // Act
    const error = await errorFrom(source.getConsumption(day, METER_ID));

    // Assert
    expect(error).toMatchObject({
      name: "RateLimitedError",
      retryAfterSeconds: 1,
    });
    expect(dataCalls()).toHaveLength(1);
  });

  it.each([500, 400])("does not wait after %i", async (code) => {
    // Arrange
    const { source } = setup({ data: [status(code), seriesOk] });
    await errorFrom(source.getConsumption(day, METER_ID));

    // Act
    const points = await source.getConsumption(day, METER_ID);

    // Assert
    expect(points).toHaveLength(23);
  });

  it("still says that the token is refused when Eloverblik is also busy", async () => {
    // Arrange: a slow call ends with 503 after the token has been refused twice elsewhere.
    const slowAnswer = Promise.withResolvers<Response>();
    const { source } = setup({
      token: [json({ result: "token-1" }), json({ result: "token-2" })],
      data: [() => slowAnswer.promise, status(401)],
    });
    const meteringPoints = errorFrom(source.getMeteringPoints());
    await errorFrom(source.getConsumption(day, METER_ID));
    slowAnswer.resolve(new Response(null, { status: 503 }));
    await meteringPoints;

    // Act
    const error = await errorFrom(source.getConsumption(day, METER_ID));

    // Assert
    expect(error).toMatchObject({ name: "AuthExpiredError" });
  });
});

describe("redirects", () => {
  /** A real server on this machine, on any free port. It closes when the test ends. */
  async function startServer(answer: RequestListener): Promise<string> {
    const server = createServer(answer);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    onTestFinished(() => {
      server.closeAllConnections();
      server.close();
    });
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  it.each([
    ["/token", "eloverblik/token"],
    ["/meterdata/", "eloverblik/gettimeseries"],
  ])("are never followed to another server (%s)", async (redirected, call) => {
    // Arrange: real servers and the real fetch, since following a redirect happens inside fetch.
    // 307 is the worst kind: it sends the body, with the metering point ID, once more.
    const otherServerCalls: string[] = [];
    const otherServer = await startServer((request, response) => {
      otherServerCalls.push(String(request.url));
      response.end(JSON.stringify({ result: ACCESS_TOKEN }));
    });
    const eloverblik = await startServer((request, response) => {
      if (request.url?.startsWith(redirected)) {
        const Location = `${otherServer}/${METER_ID}`;
        response.writeHead(307, { Location }).end();
      } else {
        response.end(JSON.stringify({ result: ACCESS_TOKEN }));
      }
    });
    const source = createEloverblikConsumptionSource({
      refreshToken: REFRESH_TOKEN,
      baseUrl: eloverblik,
      now,
    });

    // Act
    const error = await errorFrom(source.getConsumption(day, METER_ID));

    // Assert
    const everything = inspect(error, { depth: Infinity, showHidden: true });
    expect(otherServerCalls).toEqual([]);
    expect(error).toMatchObject({
      name: "SourceUnavailableError",
      source: call,
      reason: "network",
    });
    for (const secret of [otherServer, METER_ID, ACCESS_TOKEN, REFRESH_TOKEN]) {
      expect(everything).not.toContain(secret);
    }
  });
});

describe("timeout", () => {
  it.each([
    ["the token call never answers", "token", "neverAnswers"],
    ["the token answer never finishes", "token", "neverFinishes"],
    ["the data call never answers", "data", "neverAnswers"],
    ["the data answer never finishes", "data", "neverFinishes"],
  ] as const)("gives a network error when %s", async (_n, call, problem) => {
    // Arrange
    const answers = controlledTimeout();
    const { source } = setup({ [call]: [answers[problem]] });

    // Act
    const error = await errorFrom(source.getConsumption(day, METER_ID));

    // Assert
    expect(error).toMatchObject({
      name: "SourceUnavailableError",
      reason: "network",
    });
  });

  it("allows 10 seconds for each call", async () => {
    // Arrange
    const { timeout } = controlledTimeout();
    const { source } = setup();

    // Act
    await source.getConsumption(day, METER_ID);

    // Assert: one for the token call and one for the data call.
    expect(timeout.mock.calls).toEqual([[10_000], [10_000]]);
  });
});

describe("secrets in errors", () => {
  const SECRETS = [REFRESH_TOKEN, ACCESS_TOKEN, METER_ID, BODY_TEXT];

  /** Real fetch errors can quote the header: a token with a line break is "an invalid header value". */
  const networkError: Answer = async () => {
    throw new TypeError(`invalid header value ${SECRETS.join(" ")}`, {
      cause: new Error(SECRETS.join(" ")),
    });
  };
  /** JSON.parse quotes the text it could not read, in full when it is short. */
  const notJson =
    (secret: string): Answer =>
    () =>
      new Response(secret);
  const unknownShape = json({
    result: [{ [ACCESS_TOKEN]: METER_ID, id: METER_ID, success: BODY_TEXT }],
  });
  const rejectedMeter = (errorCode: number) =>
    json({
      result: [
        {
          success: false,
          errorCode,
          errorText: SECRETS.join(" "),
          stackTrace: SECRETS.join(" "),
          id: METER_ID,
        },
      ],
    });

  it.each<[string, string, { token?: Answer[]; data?: Answer[] }]>([
    ["token: 401", "AuthExpiredError", { token: [status(401)] }],
    ["token: 429", "RateLimitedError", { token: [status(429)] }],
    ["token: 503", "SourceUnavailableError", { token: [status(503)] }],
    ["token: network", "SourceUnavailableError", { token: [networkError] }],
    [
      "token: not JSON",
      "SourceUnavailableError",
      { token: [notJson(ACCESS_TOKEN)] },
    ],
    [
      "token: unknown shape",
      "SourceUnavailableError",
      { token: [unknownShape] },
    ],
    ["data: 401", "AuthExpiredError", { data: [status(401)] }],
    ["data: 429", "RateLimitedError", { data: [status(429)] }],
    ["data: 503", "SourceUnavailableError", { data: [status(503)] }],
    ["data: network", "SourceUnavailableError", { data: [networkError] }],
    [
      "data: not JSON",
      "SourceUnavailableError",
      { data: [notJson(ACCESS_TOKEN)] },
    ],
    ["data: unknown shape", "SourceUnavailableError", { data: [unknownShape] }],
    [
      "data: rejected meter",
      "SourceUnavailableError",
      { data: [rejectedMeter(20011)] },
    ],
    [
      "data: no access to the meter",
      "MeterAccessError",
      { data: [rejectedMeter(20010)] },
    ],
  ])(
    "never contain tokens, IDs or response text (%s)",
    async (_n, name, answers) => {
      // Arrange
      const { source } = setup(answers);

      // Act
      const error = await errorFrom(source.getConsumption(day, METER_ID));

      // Assert: inspect() follows message, stack, own fields and every nested cause.
      const everything = inspect(error, { depth: Infinity, showHidden: true });
      expect(error).toMatchObject({ name });
      for (const secret of SECRETS) expect(everything).not.toContain(secret);
    },
  );

  // The private values sit in the very fields that fail validation, where an error message
  // would be most tempted to quote them.
  type Source = ReturnType<typeof setup>["source"];
  const getMeters = (source: Source) => source.getMeteringPoints();
  const getConsumption = (source: Source) =>
    source.getConsumption(day, METER_ID);

  it("say that a position is out of range, not which position", async () => {
    // Arrange
    const oddPosition = "987654";
    const body = JSON.stringify(timeSeriesFixture).replace(
      '"position":"1"',
      `"position":"${oddPosition}"`,
    );
    const { source } = setup({ data: [json(JSON.parse(body))] });

    // Act
    const error = await errorFrom(source.getConsumption(day, METER_ID));

    // Assert
    const everything = inspect(error, { depth: Infinity, showHidden: true });
    expect(everything).not.toContain(oddPosition);
    expect(error).toMatchObject({
      reason: "invalid-response",
      cause: { message: expect.stringContaining("Point.0.position: too_big") },
    });
  });

  it.each<
    [
      string,
      { token?: Answer[]; data?: Answer[] },
      (source: Source) => Promise<unknown>,
      string,
    ]
  >([
    [
      "token",
      { token: [json({ result: [ACCESS_TOKEN], errorCode: BODY_TEXT })] },
      getMeters,
      "result: invalid_type",
    ],
    [
      "metering points",
      {
        data: [
          json({
            result: [{ meteringPointId: [METER_ID], typeOfMP: [BODY_TEXT] }],
          }),
        ],
      },
      getMeters,
      "result.0.meteringPointId: invalid_type",
    ],
    [
      "time series",
      {
        data: [json({ result: [{ success: BODY_TEXT, id: [METER_ID] }] })],
      },
      getConsumption,
      "result.0.success: invalid_type",
    ],
  ])(
    "say which field was wrong, not what it held (%s)",
    async (_n, answers, request, wrongField) => {
      // Arrange
      const { source } = setup(answers);

      // Act
      const error = await errorFrom(request(source));

      // Assert
      const everything = inspect(error, { depth: Infinity, showHidden: true });
      for (const secret of SECRETS) expect(everything).not.toContain(secret);
      expect(error).toMatchObject({
        reason: "invalid-response",
        cause: { message: expect.stringContaining(wrongField) },
      });
    },
  );
});
