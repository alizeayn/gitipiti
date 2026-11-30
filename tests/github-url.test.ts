import { describe, expect, it } from "vitest";
import { parseGitHubRepositoryUrl } from "../lib/github-url";

describe("parseGitHubRepositoryUrl", () => {
  it.each([
    "https://github.com/acme/rocket",
    "http://github.com/acme/rocket/",
    "github.com/acme/rocket",
    "https://www.github.com/acme/rocket.git",
    " https://github.com/acme/rocket?tab=readme ",
  ])("accepts %s", (input) => {
    expect(parseGitHubRepositoryUrl(input)).toMatchObject({
      owner: "acme",
      name: "rocket",
      fullName: "acme/rocket",
      htmlUrl: "https://github.com/acme/rocket",
    });
  });

  it.each([
    "",
    "https://gitlab.com/acme/rocket",
    "https://github.com/acme",
    "https://github.com/acme/rocket/issues",
    "https://github.com/acme/../rocket",
    "not a repository",
  ])("rejects %s", (input) => {
    expect(parseGitHubRepositoryUrl(input)).toBeNull();
  });
});
