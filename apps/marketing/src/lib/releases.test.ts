import { afterEach, expect, it, vi } from "vite-plus/test";

import { fetchLatestRelease, type Release } from "./releases";

const stable: Release = {
  tag_name: "v1.2.3",
  html_url: "https://example.com/v1.2.3",
  published_at: "2026-01-01T00:00:00Z",
  assets: [{ name: "app-arm64.dmg", browser_download_url: "https://example.com/app-arm64.dmg" }],
};
const nightly = { ...stable, tag_name: "v1.2.4-nightly.1" };

function setup(body: unknown, status = 200) {
  const cache = new Map<string, string>();
  const getItem = vi.fn((key: string) => cache.get(key) ?? null);
  const setItem = vi.fn((key: string, value: string) => {
    cache.set(key, value);
  });
  const request = vi.fn<(url: string) => Promise<Response>>(async () =>
    Response.json(body, { status }),
  );
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("sessionStorage", { getItem, setItem });
  return { cache, getItem, setItem, request };
}

afterEach(() => vi.unstubAllGlobals());

it.each(["stable", "nightly"] as const)(
  "rejects %s HTTP errors without caching",
  async (channel) => {
    const { cache } = setup({ message: "API rate limit exceeded" }, 403);
    await expect(fetchLatestRelease(channel)).rejects.toThrow("403");
    expect(cache.size).toBe(0);
  },
);

it.each([
  { assets: [] },
  { ...stable, tag_name: " \t" },
  { ...stable, html_url: "\n" },
  { ...stable, assets: {} },
  { ...stable, assets: [{ name: "app-arm64.dmg" }] },
  { ...stable, assets: [null] },
  { ...stable, assets: [...stable.assets, { name: "app-x64.exe", browser_download_url: " " }] },
  { ...stable, assets: [{ name: "", browser_download_url: "https://example.com/app" }] },
])("rejects a malformed release before it reaches download links %#", async (body) => {
  const { cache } = setup(body);
  await expect(fetchLatestRelease()).rejects.toThrow();
  expect(cache.size).toBe(0);
});

it("rejects a nightly without a usable build date", async () => {
  const { cache } = setup([{ ...nightly, published_at: "unknown" }]);
  await expect(fetchLatestRelease("nightly")).rejects.toThrow();
  expect(cache.size).toBe(0);
});

it("uses the first nightly even when a later entry is newer or better formed", async () => {
  const other = {
    ...nightly,
    tag_name: "v2.0.0-nightly.2",
    published_at: "2026-02-01T00:00:00Z",
    assets: [],
  };
  const broken = { ...nightly, assets: [null] };
  const entries = [
    null,
    { tag_name: 42 },
    stable,
    { ...stable, tag_name: "v2.0.0-nightly" },
    nightly,
    other,
    broken,
  ];
  function* pages(prefix: unknown[] = []): Generator<unknown[]> {
    yield prefix;
    if (prefix.length < 3) {
      for (const entry of entries) yield* pages([...prefix, entry]);
    }
  }

  const { cache, request } = setup([]);
  for (const page of pages()) {
    cache.clear();
    request.mockResolvedValueOnce(Response.json(page));
    const expected = page.find((item) => item === nightly || item === other || item === broken);
    const result = fetchLatestRelease("nightly");
    const context = JSON.stringify(page);
    if (expected === undefined || expected === broken) {
      await expect(result, context).rejects.toThrow(
        expected === undefined ? /no nightly/i : /invalid github release/i,
      );
      expect(cache.size, context).toBe(0);
    } else {
      await expect(result, context).resolves.toEqual(expected);
      expect(cache, context).toEqual(
        new Map([["t3code-nightly-release", JSON.stringify(expected)]]),
      );
    }
  }
});

it("retries a non-list response alongside a stable lookup and finds the tenth entry", async () => {
  const { cache, request } = setup(nightly);
  await expect(fetchLatestRelease("nightly")).rejects.toThrow(/no nightly/i);
  expect(cache.size).toBe(0);

  const page = [...Array.from({ length: 9 }, () => stable), nightly];
  request.mockImplementation(async (url) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith("/releases/latest")) return Response.json(stable);
    if (pathname.endsWith("/releases")) {
      return Response.json(page.slice(0, Number(searchParams.get("per_page") ?? page.length)));
    }
    throw new Error(`Unexpected release endpoint ${url}`);
  });
  await expect(Promise.all([fetchLatestRelease(), fetchLatestRelease("nightly")])).resolves.toEqual(
    [stable, nightly],
  );
});

it.each(["{", '{"assets":[]}'])(
  "replaces invalid cached JSON or release data %s",
  async (cached) => {
    const { cache } = setup(stable);
    cache.set("t3code-stable-release", cached);
    await expect(fetchLatestRelease()).resolves.toEqual(stable);
    expect(cache.get("t3code-stable-release")).toBe(JSON.stringify(stable));
  },
);

it("returns a release when reading storage is blocked", async () => {
  const { getItem } = setup(stable);
  getItem.mockImplementation(() => {
    throw new Error("Storage unavailable");
  });
  await expect(fetchLatestRelease()).resolves.toEqual(stable);
});

it("returns a release even when the cache is full", async () => {
  const { setItem } = setup(stable);
  setItem.mockImplementation(() => {
    throw new Error("Storage full");
  });
  await expect(fetchLatestRelease()).resolves.toEqual(stable);
});

it("keeps the newest nightly and the stable release in separate cache entries", async () => {
  const older = { ...nightly, tag_name: "v1.2.3-nightly.1" };
  const { cache, request } = setup([stable, nightly, older]);
  cache.set("t3code-stable-release", JSON.stringify(stable));
  await expect(fetchLatestRelease("nightly")).resolves.toEqual(nightly);
  await expect(fetchLatestRelease()).resolves.toEqual(stable);
  await expect(fetchLatestRelease("nightly")).resolves.toEqual(nightly);
  expect(request).toHaveBeenCalledOnce();
});
