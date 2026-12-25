// Guard on the defaults that the manifest of the github.com plugin ships.
//
// A user who adds the plugin and changes nothing gets these values, so a change
// of one is a change of what each such user sees. The guard makes it a decision:
// change the list here in the same commit.
//
// - IP-TC-124: the statuses that the cut list leaves out.
// - IP-TC-135: the three kinds of security alert are off for each source.
//
// It reads the manifest only. Run it with `npm run lint:manifest-defaults`.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const MANIFEST = "plugins/github-com/roubo-plugin.yaml";

const EXCLUDED_STATUSES = [
  "Closed",
  "Done",
  "Resolved",
  "In review",
  "PR open",
  "Waiting on reviewer",
];

const ALERTS_OFF_BY_DEFAULT = [
  "includeCodeQLAlerts",
  "includeSecretScanningAlerts",
  "includeDependabotAlerts",
];

const manifest = parse(
  readFileSync(fileURLToPath(new URL(`../${MANIFEST}`, import.meta.url)), "utf8"),
);
const problems = [];

const shipped = manifest.defaultIntegrationConfig?.excludedStatuses ?? [];
for (const status of EXCLUDED_STATUSES) {
  if (!shipped.includes(status)) {
    problems.push(`defaultIntegrationConfig.excludedStatuses has no "${status}" (IP-TC-124).`);
  }
}
for (const [index, status] of shipped.entries()) {
  if (!EXCLUDED_STATUSES.includes(status)) {
    problems.push(
      `defaultIntegrationConfig.excludedStatuses has "${status}", which is not a decided default (IP-TC-124).`,
    );
  } else if (shipped.indexOf(status) !== index) {
    problems.push(
      `defaultIntegrationConfig.excludedStatuses has "${status}" more than once (IP-TC-124).`,
    );
  }
}

const source = manifest.configSchema?.properties?.sources?.items?.properties ?? {};
for (const name of ALERTS_OFF_BY_DEFAULT) {
  const value = source[name]?.default;
  if (value !== false) {
    problems.push(
      `configSchema: "${name}" of a source has the default ${JSON.stringify(value) ?? "of nothing"}, and it must be false (IP-TC-135).`,
    );
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`${MANIFEST}: ${problem}`);
  console.error(
    `A changed default reaches each user who set nothing. When the change is meant, change the list in scripts/manifest-defaults-guard.mjs with it.`,
  );
  process.exitCode = 1;
} else {
  console.log(`${MANIFEST} ships the decided defaults.`);
}
