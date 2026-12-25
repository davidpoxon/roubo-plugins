import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { ConfiguredSource } from "@roubo/plugin-sdk";
import { addBlockedBy } from "../methods/add-blocked-by.js";
import { applyTransition } from "../methods/apply-transition.js";
import { getAvailableTransitions } from "../methods/get-available-transitions.js";
import { getComments } from "../methods/get-comments.js";
import { getCurrentUser } from "../methods/get-current-user.js";
import { getIssue } from "../methods/get-issue.js";
import { listIssueTypes } from "../methods/list-issue-types.js";
import { listLabels } from "../methods/list-labels.js";
import { resetAlertsRuntime } from "../alerts-runtime.js";
import { installMocks, okResponse, teardownMocks } from "./helpers.js";

let mocks: ReturnType<typeof installMocks>;

beforeEach(() => {
  mocks = installMocks();
});

afterEach(() => {
  teardownMocks();
});

/** The REST answer for `foo/bar#42`, an open issue that this many open issues block. */
const issue42 = (blockedBy = 0) =>
  okResponse({
    node_id: "I_42",
    issue_dependencies_summary: {
      blocked_by: blockedBy,
      total_blocked_by: blockedBy,
      blocking: 0,
      total_blocking: 0,
    },
    number: 42,
    title: "the answer",
    body: "body",
    state: "open",
    labels: [{ name: "bug" }],
    created_at: "x",
    updated_at: "x",
    comments: 0,
    html_url: "https://github.com/foo/bar/issues/42",
  });

/** An issue as GitHub names it in a blocking relationship. */
const related = (number: number, { state = "OPEN", repo = "foo/bar" } = {}) => ({
  number,
  state,
  repository: { nameWithOwner: repo },
});

/**
 * The GraphQL answer with the relationships of `foo/bar#42`. `after` is the cursor of
 * a next page, `open` is how many open blockers GitHub counts, and `repo` is the name
 * that GitHub has for `foo/bar`.
 */
const relationships = ({
  blockedBy = [] as ReturnType<typeof related>[],
  blocking = [] as ReturnType<typeof related>[],
  after = null as string | null,
  open = blockedBy.filter((blocker) => blocker.state === "OPEN").length,
  repo = "foo/bar",
} = {}) => ({
  repository: { nameWithOwner: repo },
  node: {
    issueDependenciesSummary: { blockedBy: open },
    blockedBy: { nodes: blockedBy, pageInfo: { hasNextPage: after !== null, endCursor: after } },
    blocking: { nodes: blocking, pageInfo: { hasNextPage: false } },
  },
});

describe("getIssue", () => {
  beforeEach(() => {
    mocks.mockOctokit.request.mockImplementation(async () => issue42());
  });

  it("parses externalId, fetches detail, and formats blockedBy/blocks as fully-qualified IDs", async () => {
    mocks.mockOctokit.graphql.mockResolvedValueOnce(
      relationships({
        blockedBy: [related(7), related(8, { state: "CLOSED" })],
        blocking: [related(99)],
      }),
    );

    const issue = await getIssue({ externalId: "foo/bar#42" });
    expect(issue.externalId).toBe("foo/bar#42");
    expect(issue.title).toBe("the answer");
    expect(issue.currentState).toBe("open");
    expect(issue.allowedTransitions).toEqual(["close"]);
    expect(issue.blockedBy).toEqual(["foo/bar#7"]);
    expect(issue.blocks).toEqual(["foo/bar#99"]);
  });

  it("fails when the blockers cannot be read, and names no empty list (#184)", async () => {
    mocks.mockOctokit.graphql.mockRejectedValueOnce(new Error("API rate limit exceeded"));

    await expect(getIssue({ externalId: "foo/bar#42" })).rejects.toThrow("API rate limit exceeded");
  });

  it("fails when GitHub counts an open blocker that the token cannot read (#184)", async () => {
    mocks.mockOctokit.graphql.mockResolvedValueOnce(
      relationships({ blockedBy: [related(7), related(8, { state: "CLOSED" })], open: 2 }),
    );

    await expect(getIssue({ externalId: "foo/bar#42" })).rejects.toThrow(
      "GitHub counts 2 open blockers of foo/bar#42, and this token can read only 1 of them",
    );
  });

  it("names a blocker that was added at GitHub since the last read (#184)", async () => {
    mocks.mockOctokit.graphql
      .mockResolvedValueOnce(relationships())
      .mockResolvedValueOnce(relationships({ blockedBy: [related(7)] }));

    expect((await getIssue({ externalId: "foo/bar#42" })).blockedBy).toEqual([]);
    mocks.mockOctokit.request.mockImplementation(async () => issue42(1));
    expect((await getIssue({ externalId: "foo/bar#42" })).blockedBy).toEqual(["foo/bar#7"]);
  });

  it.each([
    {
      change: "addBlockedBy",
      make: () => addBlockedBy({ blockedRef: "foo/bar#42", blockerRef: "foo/bar#7" }),
    },
    {
      change: "applyTransition",
      make: () => applyTransition({ externalId: "foo/bar#7", transition: "reopen" }),
    },
  ])("names a blocker that $change made, also with the counts of before (#184)", async (given) => {
    let blockedBy: ReturnType<typeof related>[] = [];
    mocks.mockOctokit.graphql.mockImplementation(async (query: string) =>
      query.includes("node(id: $id)")
        ? relationships({ blockedBy })
        : { blocked: { issue: { id: "I_42" } }, blocker: { issue: { id: "I_7" } } },
    );
    expect((await getIssue({ externalId: "foo/bar#42" })).blockedBy).toEqual([]);

    await given.make();
    blockedBy = [related(7)];

    expect((await getIssue({ externalId: "foo/bar#42" })).blockedBy).toEqual(["foo/bar#7"]);
  });

  it("asks GitHub once for the blockers while their counts stay the same (#184)", async () => {
    mocks.mockOctokit.request.mockImplementation(async () => issue42(1));
    mocks.mockOctokit.graphql.mockResolvedValue(relationships({ blockedBy: [related(7)] }));

    for (let read = 0; read < 3; read += 1) {
      expect((await getIssue({ externalId: "foo/bar#42" })).blockedBy).toEqual(["foo/bar#7"]);
    }

    expect(mocks.mockOctokit.graphql).toHaveBeenCalledTimes(1);
  });

  it.each([
    { reason: "30 seconds later", answer: issue42, later: 30_000 },
    {
      reason: "when GitHub gives no counts",
      answer: () => {
        const { data, ...rest } = issue42();
        return { ...rest, data: { ...data, issue_dependencies_summary: undefined } };
      },
      later: 0,
    },
  ])("asks GitHub again $reason (#184)", async ({ answer, later }) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    mocks.mockOctokit.request.mockImplementation(async () => answer());
    mocks.mockOctokit.graphql
      .mockResolvedValueOnce(relationships())
      .mockResolvedValueOnce(relationships({ blockedBy: [related(7)] }));

    expect((await getIssue({ externalId: "foo/bar#42" })).blockedBy).toEqual([]);
    vi.setSystemTime(Date.now() + later);
    expect((await getIssue({ externalId: "foo/bar#42" })).blockedBy).toEqual(["foo/bar#7"]);
  });

  it("names an open blocker that is on a later page (#184)", async () => {
    mocks.mockOctokit.graphql
      .mockResolvedValueOnce(
        relationships({
          blockedBy: [related(7, { state: "CLOSED" })],
          blocking: [related(99)],
          open: 1,
          after: "page-2",
        }),
      )
      .mockResolvedValueOnce(relationships({ blockedBy: [related(8)], blocking: [related(99)] }));

    const issue = await getIssue({ externalId: "foo/bar#42" });

    expect(issue.blockedBy).toEqual(["foo/bar#8"]);
    expect(issue.blocks).toEqual(["foo/bar#99"]);
    expect(mocks.mockOctokit.graphql).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ id: "I_42", after: "page-2" }),
    );
  });

  it("names a related issue of another repository by that repository (#184)", async () => {
    mocks.mockOctokit.graphql.mockResolvedValueOnce(
      relationships({
        blockedBy: [related(7), related(7, { repo: "foo/other" })],
        blocking: [related(99, { repo: "foo/other" })],
      }),
    );

    const issue = await getIssue({ externalId: "foo/bar#42" });

    expect(issue.blockedBy).toEqual(["foo/bar#7", "foo/other#7"]);
    expect(issue.blocks).toEqual(["foo/other#99"]);
  });

  it("names a blocker as the issue itself when GitHub has another name for the repository (#184)", async () => {
    mocks.mockOctokit.graphql.mockResolvedValueOnce(
      relationships({ repo: "Foo/renamed", blockedBy: [related(7, { repo: "Foo/renamed" })] }),
    );

    expect((await getIssue({ externalId: "foo/bar#42" })).blockedBy).toEqual(["foo/bar#7"]);
  });

  // GitHub answers for foo/bar#42 with the issue that it is now, foo/new#3.
  describe("for a transferred issue (#184)", () => {
    const answer = (open: number) => {
      const { repository, node } = relationships({
        blockedBy: [related(7, { repo: "foo/new" })],
        open,
      });
      return { repository, node: { ...node, repository: { nameWithOwner: "foo/new" } } };
    };

    beforeEach(() => {
      const { data, ...rest } = issue42(1);
      mocks.mockOctokit.request.mockImplementation(async () => ({
        ...rest,
        data: { ...data, number: 3 },
      }));
    });

    it("names a blocker by the repository that it is in now", async () => {
      mocks.mockOctokit.graphql.mockResolvedValueOnce(answer(1));

      expect((await getIssue({ externalId: "foo/bar#42" })).blockedBy).toEqual(["foo/new#7"]);
      expect(mocks.mockOctokit.graphql).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ owner: "foo", repo: "bar", id: "I_42" }),
      );
    });

    it("fails with the id that was asked for when a blocker cannot be read", async () => {
      mocks.mockOctokit.graphql.mockResolvedValueOnce(answer(2));

      await expect(getIssue({ externalId: "foo/bar#42" })).rejects.toThrow("of foo/bar#42,");
    });
  });

  it("gives a pull request no blocker, because it has no such relationship (#184)", async () => {
    mocks.mockOctokit.graphql.mockResolvedValueOnce({
      repository: { nameWithOwner: "foo/bar" },
      node: {},
    });

    const issue = await getIssue({ externalId: "foo/bar#42" });

    expect([issue.blockedBy, issue.blocks]).toEqual([[], []]);
  });

  it("throws on a malformed externalId without contacting GitHub", async () => {
    await expect(getIssue({ externalId: "no-slash-no-hash" })).rejects.toThrow(/externalId/);
    expect(mocks.mockOctokit.request).not.toHaveBeenCalled();
  });
});

describe("getIssue (security alerts)", () => {
  beforeEach(() => {
    resetAlertsRuntime();
  });

  it("fetches a code-scanning alert as a redacted NormalizedIssue", async () => {
    mocks.mockHost.fetch.mockImplementation(async (url: string) => {
      expect(url).toBe("https://api.github.com/repos/foo/bar/code-scanning/alerts/117");
      return {
        status: 200,
        headers: {},
        body: JSON.stringify({
          number: 117,
          html_url: "https://github.com/foo/bar/security/code-scanning/117",
          state: "open",
          created_at: "t",
          rule: { id: "js/x", description: "Bad thing", security_severity_level: "high" },
        }),
      };
    });

    const issue = await getIssue({ externalId: "foo/bar#code-scanning-117" });
    expect(issue.externalId).toBe("foo/bar#code-scanning-117");
    expect(issue.issueType).toBe("security-code-scanning");
    expect(issue.title).toBe("Bad thing");
    expect(issue.allowedTransitions).toEqual([]);
    expect(mocks.mockOctokit.request).not.toHaveBeenCalled();
  });

  it("never exposes the literal secret for a secret-scanning alert", async () => {
    const literal = "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    mocks.mockHost.fetch.mockImplementation(async (url: string) => {
      expect(url).toBe("https://api.github.com/repos/foo/bar/secret-scanning/alerts/42");
      return {
        status: 200,
        headers: {},
        body: JSON.stringify({
          number: 42,
          html_url: "u",
          state: "open",
          created_at: "t",
          secret_type_display_name: "GitHub PAT",
          secret: literal,
        }),
      };
    });

    const issue = await getIssue({ externalId: "foo/bar#secret-scanning-42" });
    expect(issue.issueType).toBe("security-secret-scanning");
    expect(JSON.stringify(issue.raw)).not.toContain(literal);
  });

  it("propagates a status-bearing error when the alert fetch fails", async () => {
    mocks.mockHost.fetch.mockImplementation(async () => ({
      status: 403,
      headers: {},
      body: "",
    }));
    await expect(getIssue({ externalId: "foo/bar#dependabot-7" })).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe("getComments", () => {
  it("maps raw GitHub comments to NormalizedComment shape", async () => {
    mocks.mockOctokit.request.mockResolvedValueOnce(
      okResponse([
        {
          id: 1001,
          body: "hello",
          user: { login: "alice" },
          created_at: "2024-01-01T00:00:00Z",
          updated_at: "2024-01-02T00:00:00Z",
        },
        {
          id: 1002,
          body: null,
          user: null,
          created_at: "2024-01-03T00:00:00Z",
        },
      ]),
    );

    const comments = await getComments({ externalId: "foo/bar#10" });
    expect(comments).toHaveLength(2);
    expect(comments[0]).toEqual({
      externalId: "1001",
      author: { externalId: "alice", displayName: "alice" },
      body: "hello",
      createdAt: "2024-01-01T00:00:00Z",
      updatedAt: "2024-01-02T00:00:00Z",
    });
    // Missing user defaults to "unknown"; missing updated_at falls back to createdAt.
    expect(comments[1].author.externalId).toBe("unknown");
    expect(comments[1].body).toBe("");
    expect(comments[1].updatedAt).toBe("2024-01-03T00:00:00Z");
  });
});

describe("getAvailableTransitions", () => {
  function mockIssueDetailWithState(state: string): void {
    mocks.mockOctokit.request.mockResolvedValueOnce(
      okResponse({
        number: 1,
        title: "t",
        body: null,
        state,
        labels: [],
        created_at: "x",
        updated_at: "x",
        comments: 0,
        html_url: "u",
      }),
    );
  }

  it("returns ['close'] for an open issue", async () => {
    mockIssueDetailWithState("open");
    expect(await getAvailableTransitions({ externalId: "foo/bar#1" })).toEqual(["close"]);
  });

  it("returns ['reopen'] for a closed issue", async () => {
    mockIssueDetailWithState("closed");
    expect(await getAvailableTransitions({ externalId: "foo/bar#1" })).toEqual(["reopen"]);
  });

  it("defaults to ['close'] when GitHub omits the state field", async () => {
    mocks.mockOctokit.request.mockResolvedValueOnce(
      okResponse({
        number: 1,
        title: "t",
        body: null,
        labels: [],
        created_at: "x",
        updated_at: "x",
        comments: 0,
        html_url: "u",
      }),
    );
    expect(await getAvailableTransitions({ externalId: "foo/bar#1" })).toEqual(["close"]);
  });
});

describe("getCurrentUser", () => {
  it("uses GitHub `name` when present", async () => {
    mocks.mockOctokit.request.mockResolvedValueOnce(
      okResponse({ id: 1, login: "alice", name: "Alice Example" }),
    );
    expect(await getCurrentUser()).toEqual({
      externalId: "alice",
      displayName: "Alice Example",
    });
  });

  it("falls back to login when name is null", async () => {
    mocks.mockOctokit.request.mockResolvedValueOnce(
      okResponse({ id: 1, login: "alice", name: null }),
    );
    expect(await getCurrentUser()).toEqual({ externalId: "alice", displayName: "alice" });
  });

  it("falls back to login when name is the empty string", async () => {
    mocks.mockOctokit.request.mockResolvedValueOnce(
      okResponse({ id: 1, login: "alice", name: "" }),
    );
    expect(await getCurrentUser()).toEqual({ externalId: "alice", displayName: "alice" });
  });
});

const REPO_SOURCES: ConfiguredSource[] = [{ kind: "repo", externalId: "foo/bar" }];
const PROJECT_SOURCES: ConfiguredSource[] = [{ kind: "project", externalId: "foo/#1" }];

describe("listLabels", () => {
  it("returns label names for a repo source", async () => {
    mocks.mockOctokit.request.mockResolvedValueOnce(okResponse([{ name: "bug" }, { name: "p1" }]));

    expect(await listLabels({ sources: REPO_SOURCES })).toEqual(["bug", "p1"]);
  });

  it("returns [] for a project source without contacting GitHub", async () => {
    expect(await listLabels({ sources: PROJECT_SOURCES })).toEqual([]);
    expect(mocks.mockOctokit.request).not.toHaveBeenCalled();
  });
});

describe("listIssueTypes", () => {
  it("returns enabled issue types mapped to {id, name} for a repo source", async () => {
    mocks.mockOctokit.graphql.mockResolvedValueOnce({
      repository: {
        issueTypes: {
          nodes: [
            { id: "T_1", name: "Bug", isEnabled: true },
            { id: "T_2", name: "Feature", isEnabled: true },
            { id: "T_3", name: "Disabled", isEnabled: false },
          ],
          pageInfo: { hasNextPage: false },
        },
      },
    });

    expect(await listIssueTypes({ sources: REPO_SOURCES })).toEqual([
      { id: "T_1", name: "Bug" },
      { id: "T_2", name: "Feature" },
    ]);
  });

  it("returns [] when the repo has no configured issue types", async () => {
    mocks.mockOctokit.graphql.mockResolvedValueOnce({
      repository: {
        issueTypes: { nodes: [], pageInfo: { hasNextPage: false } },
      },
    });

    expect(await listIssueTypes({ sources: REPO_SOURCES })).toEqual([]);
  });

  it("returns [] for a project source without contacting GitHub", async () => {
    expect(await listIssueTypes({ sources: PROJECT_SOURCES })).toEqual([]);
    expect(mocks.mockOctokit.graphql).not.toHaveBeenCalled();
  });
});
