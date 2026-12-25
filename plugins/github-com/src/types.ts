// Raw shapes returned by the GitHub REST/GraphQL APIs, carried over from the
// Roubo host's former GitHub client so the ported githubRequest helper and the
// mappers type-check unchanged.

export interface RawIssue {
  number: number;
  title: string;
  body?: string | null;
  state?: string;
  labels?: Array<{ name?: string } | string>;
  assignee?: { login: string } | null;
  assignees?: Array<{ login: string } | null> | null;
  milestone?: { title: string } | null;
  user?: { login: string } | null;
  type?: { name: string } | null;
  created_at: string;
  updated_at: string;
  comments?: number;
  html_url: string;
  pull_request?: unknown;
}

/**
 * One issue as `GET /issues/{number}` answers it: with its id for GraphQL, and with
 * how many issues block it and how many it blocks, the open ones and all.
 */
export type RawIssueDetail = RawIssue & {
  node_id: string;
  issue_dependencies_summary?: {
    blocked_by: number;
    total_blocked_by: number;
    blocking: number;
    total_blocking: number;
  };
};

export interface RawComment {
  id: number;
  body?: string | null;
  user?: { login: string } | null;
  created_at: string;
  updated_at?: string;
}

export interface RawRepo {
  name: string;
  full_name: string;
  description?: string | null;
  private?: boolean;
}

export interface RawUser {
  id: number;
  login: string;
  name?: string | null;
}

export interface SearchIssuesResult {
  total_count?: number;
  incomplete_results?: boolean;
  items: RawIssue[];
}

// ── GraphQL response shapes ──

export interface ProjectsResponse {
  organization?: { projectsV2: { nodes: Array<{ number: number; title: string }> } };
  user?: { projectsV2: { nodes: Array<{ number: number; title: string }> } };
}

/** An issue of a blocking relationship. It can be in another repository. */
export interface RelatedIssueNode {
  number: number;
  state: string;
  repository: { nameWithOwner: string };
}

export interface BlockedByNode extends RelatedIssueNode {
  blockedBy?: { nodes: BlockedByNode[] };
}

/** The blocking relationships of the issues of one repository, for a list. */
export interface BlockingRelationshipsResponse {
  repository: { nameWithOwner: string } & Record<
    `issue_${number}`,
    | {
        blockedBy: { nodes: BlockedByNode[] };
        blocking: { nodes: RelatedIssueNode[]; pageInfo: { hasNextPage: boolean } };
      }
    | null
    | undefined
  >;
}

/** For each issue number, the external ids of the open issues on each side. */
export interface BlockingRelationshipsResult {
  blockedBy: Record<number, string[]>;
  blocks: Record<number, string[]>;
}

/**
 * One page of the blocking relationships of one issue. `node` has no field for a
 * pull request, which has no such relationship, and is null for an unknown id.
 */
export interface IssueBlockingResponse {
  repository: { nameWithOwner: string };
  node: {
    issueDependenciesSummary?: { blockedBy: number };
    blockedBy?: {
      nodes: BlockedByNode[];
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    };
    blocking?: { nodes: RelatedIssueNode[] };
  } | null;
}

/** For one issue, the external ids of the open issues on each side. */
export interface IssueBlockingResult {
  blockedBy: string[];
  blocks: string[];
}

export interface IssueTypeNode {
  id: string;
  name: string;
  description?: string | null;
  color?: string | null;
  isEnabled: boolean;
}

export interface IssueTypesResponse {
  repository?: {
    issueTypes?: {
      nodes: IssueTypeNode[];
      pageInfo: { hasNextPage: boolean };
    } | null;
  } | null;
}

export interface ProjectV2Data {
  title: string;
  items: {
    nodes: Array<{
      content: {
        __typename?: string;
        number?: number;
        title?: string;
        body?: string | null;
        state?: string;
        labels?: { nodes: Array<{ name: string }> };
        assignees?: { nodes: Array<{ login: string }> };
        milestone?: { title: string } | null;
        issueType?: { name: string } | null;
        createdAt?: string;
        updatedAt?: string;
        comments?: { totalCount: number };
        url?: string;
        repository?: { nameWithOwner: string };
      } | null;
      fieldValueByName: { name: string } | null;
    }>;
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
  };
}

export interface ProjectItemsResponse {
  organization?: { projectV2: ProjectV2Data };
  user?: { projectV2: ProjectV2Data };
}

// ── Plugin config shape ──
//
// Source selection no longer lives in any plugin-local config object: it is
// supplied per-call via the `sources` field on each source-bound method's
// params (listIssues, listIssueTypes, listLabels). The github-com plugin has
// no plugin-wide config (no instance URL, no TLS toggle), so there is no
// PluginConfig type for it. The parseConfig helper accepts the host-supplied
// `{ sources }` payload only for validation purposes inside validateConfig.
