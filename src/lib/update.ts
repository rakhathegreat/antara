export type UpdateInfo = {
  latestVersion: string;
  releaseUrl: string;
  releaseName: string | null;
  publishedAt: string | null;
};

export type UpdateStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "up-to-date"; checkedAt: string }
  | { state: "available"; info: UpdateInfo; checkedAt: string }
  | { state: "error"; message: string; checkedAt: string };

// Disabled for 0.2.0-beta.1; kept for a future release once the repository is configured.
// Override at build time with VITE_ANTARA_UPDATE_REPO="owner/repo".
const UPDATE_REPO = (
  (import.meta.env.VITE_ANTARA_UPDATE_REPO as string | undefined) ?? "antara-app/antara"
).trim();

type GitHubRelease = {
  tag_name?: unknown;
  name?: unknown;
  html_url?: unknown;
  published_at?: unknown;
};

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, "");
}

function parseVersion(raw: string): { parts: number[]; prerelease: string | null } | null {
  const match = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?/.exec(
    normalizeVersion(raw),
  );
  if (!match) return null;
  const parts = [match[1], match[2] ?? "0", match[3] ?? "0"].map((part) =>
    Number.parseInt(part, 10),
  );
  if (parts.some((part) => !Number.isFinite(part))) return null;
  return { parts, prerelease: match[4] ?? null };
}

/** Returns >0 when a is newer than b, <0 when older, 0 when equal. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;
  for (let index = 0; index < 3; index += 1) {
    if (left.parts[index] !== right.parts[index]) {
      return left.parts[index] > right.parts[index] ? 1 : -1;
    }
  }
  if (left.prerelease === right.prerelease) return 0;
  if (left.prerelease === null) return 1;
  if (right.prerelease === null) return -1;
  return left.prerelease > right.prerelease ? 1 : -1;
}

export async function checkForUpdate(
  currentVersion: string,
  signal?: AbortSignal,
): Promise<UpdateInfo | null> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(UPDATE_REPO)) {
    throw new Error("Update repository is not configured");
  }
  const response = await fetch(
    `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`,
    {
      method: "GET",
      headers: { Accept: "application/vnd.github+json" },
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal,
    },
  );
  if (!response.ok) {
    throw new Error(
      response.status === 404
        ? "No published releases were found yet."
        : `GitHub returned HTTP ${response.status}.`,
    );
  }
  const data = (await response.json()) as GitHubRelease;
  const rawTag =
    typeof data.tag_name === "string"
      ? data.tag_name
      : typeof data.name === "string"
        ? data.name
        : "";
  const latestVersion = normalizeVersion(rawTag);
  if (!parseVersion(latestVersion)) {
    throw new Error("The latest release has no valid version tag.");
  }
  if (compareVersions(latestVersion, currentVersion) <= 0) {
    return null;
  }

  let releaseUrl = `https://github.com/${UPDATE_REPO}/releases/latest`;
  if (typeof data.html_url === "string") {
    try {
      const parsed = new URL(data.html_url);
      if (parsed.protocol === "https:") releaseUrl = parsed.toString();
    } catch {
      // Keep the canonical releases page when the API returns something odd.
    }
  }

  return {
    latestVersion,
    releaseUrl,
    releaseName: typeof data.name === "string" && data.name.trim() ? data.name : null,
    publishedAt:
      typeof data.published_at === "string" && data.published_at
        ? data.published_at
        : null,
  };
}
