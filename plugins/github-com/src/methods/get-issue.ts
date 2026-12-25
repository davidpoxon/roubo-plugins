import type { NormalizedIssue } from "@roubo/plugin-sdk";
import { formatIssueExternalId, parseGithubExternalId } from "../shared/index.js";
import { fetchSingleAlertAsIssue } from "../alerts-runtime.js";
import { fetchIssueBlocking, fetchIssueDetail } from "../github-fetchers.js";
import { rawToNormalizedIssue } from "../normalize.js";

export async function getIssue(params: { externalId: string }): Promise<NormalizedIssue> {
  const parsed = parseGithubExternalId(params.externalId);

  // Security alerts (code-scanning, secret-scanning, dependabot) are fetched and
  // redacted inside the plugin; the host only ever sees the redacted clone.
  if (parsed.kind === "alert") {
    return fetchSingleAlertAsIssue(parsed.repoFullName, parsed.category, parsed.alertNumber);
  }

  const { repoFullName, issueNumber } = parsed;
  const raw = await fetchIssueDetail(repoFullName, issueNumber);
  const issue = rawToNormalizedIssue(raw, await fetchIssueBlocking(repoFullName, issueNumber, raw));
  issue.externalId = formatIssueExternalId(repoFullName, issueNumber);
  return issue;
}
