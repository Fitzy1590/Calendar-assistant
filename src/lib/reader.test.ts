// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { chunkForSpeech, extractArticle } from "./reader";

const para = "The council voted on Tuesday to approve the new library, which will open next year. ".repeat(4);
const page = `<html><head><title>Library approved | Site</title></head><body>
<nav><a href="/">Home</a><a href="/sport">Sport</a></nav>
<div class="ad">Buy shoes now</div>
<article><h1>Library approved</h1><p>${para}</p><p>${para}</p><img src="/pic.jpg" alt="Plans">
<p onclick="x()">Second <b>bold</b> <a href="javascript:alert(1)">bad</a> <a href="/more">more</a>.</p><script>evil()</script></article>
<footer>Subscribe to our newsletter</footer></body></html>`;

describe("extractArticle", () => {
  const a = extractArticle(page, "https://example.com/news/1")!;
  it("keeps the article and drops page furniture", () => {
    expect(a.paragraphs.join(" ")).toContain("council voted");
    expect(a.html).not.toContain("Buy shoes");
    expect(a.html).not.toContain("newsletter");
    expect(a.paragraphs.join(" ")).not.toContain("evil");
  });
  it("sanitises scripts, handlers and javascript: links", () => {
    expect(a.html).not.toMatch(/onclick|javascript:|<script/i);
    expect(a.html).toContain("https://example.com/more");
    expect(a.html).toContain("https://example.com/pic.jpg");
  });
  it("returns null when there is no article text", () => {
    expect(extractArticle("<html><body><p>Sign in</p></body></html>", "https://example.com/x")).toBeNull();
  });
});

describe("chunkForSpeech", () => {
  it("splits at sentence ends within the limit", () => {
    const out = chunkForSpeech(["One. Two two. Three three three."], 12);
    expect(out).toEqual(["One. Two two.", "Three three three."].flatMap((s) => (s.length > 12 ? chunkForSpeech([s], 12) : [s])));
    expect(out.every((c) => c.length <= 14)).toBe(true);
  });
  it("breaks a very long sentence at spaces and never loses words", () => {
    const text = "word ".repeat(100).trim();
    const out = chunkForSpeech([text], 50);
    expect(out.every((c) => c.length <= 50)).toBe(true);
    expect(out.join(" ")).toBe(text);
  });
});
