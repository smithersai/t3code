import type {
  PullRequestCheck,
  PullRequestChecks,
  PullRequestCheckStatus,
  PullRequestChecksState,
  PullRequestDetail,
} from "@t3tools/contracts";

const CHECK_OUTCOME = {
  failure: "failed",
  cancelled: "failed",
  pending: "pending",
  "action-required": "actionRequired",
  success: "passed",
  skipped: "skipped",
  neutral: "neutral",
} as const satisfies Record<PullRequestCheckStatus, string>;

export function isFailingPullRequestCheck(check: PullRequestCheck) {
  return CHECK_OUTCOME[check.status] === "failed";
}

export function rollupPullRequestChecks(checks: ReadonlyArray<PullRequestCheck>) {
  const counts = { failed: 0, pending: 0, actionRequired: 0, passed: 0, skipped: 0, neutral: 0 };
  for (const check of checks) counts[CHECK_OUTCOME[check.status]]++;

  let state: PullRequestChecksState | null = null;
  if (counts.failed > 0) state = "failing";
  else if (counts.pending > 0 || counts.actionRequired > 0) state = "pending";
  else if (counts.passed > 0) state = "passing";
  return { checks, state, ...counts };
}

export type PullRequestChecksRollup = ReturnType<typeof rollupPullRequestChecks>;

export function resolvePullRequestDetailChecks(
  detail: PullRequestDetail | null,
  checks: PullRequestChecks | null,
  checksAreNewer: boolean,
): PullRequestDetail | null {
  if (detail === null || checks === null) return detail;
  const newer =
    detail.observedAt !== undefined && checks.observedAt !== undefined
      ? checks.observedAt >= detail.observedAt
      : checksAreNewer;
  return newer
    ? {
        ...detail,
        state: detail.state === "merged" ? "merged" : checks.state,
        checks: checks.checks,
      }
    : detail;
}

/** Checks still running are worth a tighter poll than a settled head. */
export function pullRequestChecksRefreshIntervalMs(
  checks: ReadonlyArray<PullRequestCheck>,
): number {
  return checks.length === 0 ||
    checks.some((check) => check.status === "pending" || check.status === "action-required")
    ? 45_000
    : 60_000;
}
