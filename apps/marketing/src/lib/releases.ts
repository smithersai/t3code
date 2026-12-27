const REPO = "pingdotgg/t3code";

export const RELEASES_URL = `https://github.com/${REPO}/releases`;
export const NIGHTLY_RELEASES_URL = `${RELEASES_URL}?q=nightly&expanded=true`;

const LATEST_API_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
// GitHub's latest endpoint excludes prereleases; the newest nightly comes from the ordered release list.
const LIST_API_URL = `https://api.github.com/repos/${REPO}/releases?per_page=10`;

export type ReleaseChannel = "stable" | "nightly";

export interface ReleaseAsset {
  name: string;
  browser_download_url: string;
}

export interface Release {
  tag_name: string;
  html_url: string;
  published_at: string;
  assets: ReleaseAsset[];
}

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isAsset(value: unknown): value is ReleaseAsset {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    hasText(value.name) &&
    "browser_download_url" in value &&
    hasText(value.browser_download_url)
  );
}

function isRelease(value: unknown): value is Release {
  return (
    typeof value === "object" &&
    value !== null &&
    "tag_name" in value &&
    hasText(value.tag_name) &&
    "html_url" in value &&
    hasText(value.html_url) &&
    "published_at" in value &&
    hasText(value.published_at) &&
    Number.isFinite(Date.parse(value.published_at)) &&
    "assets" in value &&
    Array.isArray(value.assets) &&
    value.assets.every(isAsset)
  );
}

function readCache(key: string): Release | undefined {
  try {
    const cached = sessionStorage.getItem(key);
    const release: unknown = cached && JSON.parse(cached);
    return isRelease(release) ? release : undefined;
  } catch {
    return undefined;
  }
}

function latestNightly(list: unknown): unknown {
  const nightly = Array.isArray(list)
    ? list.find((release) => hasText(release?.tag_name) && release.tag_name.includes("-nightly."))
    : undefined;
  if (!nightly) throw new Error("No nightly release in the latest page");
  return nightly;
}

export async function fetchLatestRelease(channel: ReleaseChannel = "stable"): Promise<Release> {
  const key = `t3code-${channel}-release`;
  const cached = readCache(key);
  if (cached) return cached;

  const response = await fetch(channel === "nightly" ? LIST_API_URL : LATEST_API_URL);
  if (!response.ok)
    throw new Error(`GitHub releases request failed with status ${response.status}`);
  const data: unknown = await response.json();
  const release = channel === "nightly" ? latestNightly(data) : data;
  if (!isRelease(release)) throw new Error("Invalid GitHub release");

  try {
    sessionStorage.setItem(key, JSON.stringify(release));
  } catch {
    // Storage may be unavailable or full even after a successful read.
  }
  return release;
}
