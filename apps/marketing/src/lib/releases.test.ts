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
  const request = vi.fn(async () => Response.json(body, { status }));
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
  { ...stable, assets: {} },
  { ...stable, assets: [{ name: "app-arm64.dmg" }] },
  { ...stable, assets: [null] },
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
