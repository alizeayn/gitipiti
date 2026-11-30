import { describe, expect, it } from "vitest";
import { parseTrendingHtml } from "../lib/github";

const fixture = `
<html><body>
<article class="Box-row">
  <h2><a href="/acme/rocket">acme / rocket</a></h2>
  <p>A fast rocket builder for teams.</p>
  <span itemprop="programmingLanguage">TypeScript</span>
  <a href="/acme/rocket/stargazers">1,234</a>
  <a href="/acme/rocket/forks">56</a>
  <span>Built by 78 stars today</span>
</article>
<article class="Box-row">
  <h2><a href="/labs/parser">labs / parser</a></h2>
  <p>Parser toolkit.</p>
  <span itemprop="programmingLanguage">Rust</span>
  <a href="/labs/parser/stargazers">9,001</a>
  <a href="/labs/parser/forks">800</a>
  <span>Built by 201 stars today</span>
</article>
</body></html>
`;

describe("parseTrendingHtml", () => {
  it("parses repositories, ranks, languages and star gains", () => {
    const result = parseTrendingHtml(fixture);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      fullName: "acme/rocket",
      owner: "acme",
      name: "rocket",
      language: "TypeScript",
      stars: 1234,
      forks: 56,
      starsGained: 78,
      rank: 1,
      source: "trending",
    });
    expect(result[1].fullName).toBe("labs/parser");
    expect(result[1].starsGained).toBe(201);
  });

  it("ignores malformed rows instead of inventing repositories", () => {
    const result = parseTrendingHtml(`<article class="Box-row"><h2>broken</h2></article>`);
    expect(result).toEqual([]);
  });
});
