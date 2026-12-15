import { describe, expect, it } from "vitest";
import { bodyUnsubscribeLink, parseUnsubscribe, postOneClick, unsubscribeDraft, unsubscribeFor } from "./unsubscribe";

describe("unsubscribe links", () => {
  it("reads a web link and a mailto from the header", () => {
    const o = parseUnsubscribe("<mailto:unsub@news.com?subject=Unsubscribe%20me>, <https://news.com/u/abc123>");
    expect(o?.web).toBe("https://news.com/u/abc123");
    expect(o?.mailto).toEqual({ to: "unsub@news.com", subject: "Unsubscribe me", body: "Please unsubscribe me from this mailing list." });
  });
  it("accepts http as a fallback, prefers https, and ignores nonsense", () => {
    expect(parseUnsubscribe("<http://news.com/u>")?.web).toBe("http://news.com/u");
    expect(parseUnsubscribe("<http://a.com/u>, <https://b.com/u>")?.web).toBe("https://b.com/u");
    expect(parseUnsubscribe("<https://localhost/u>")).toBeNull();
    expect(parseUnsubscribe("<javascript:alert(1)>")).toBeNull();
    expect(parseUnsubscribe("<mailto:not an address>")).toBeNull();
    expect(parseUnsubscribe("")).toBeNull();
    expect(parseUnsubscribe(undefined)).toBeNull();
  });
  it("finds it on a message, and builds a draft that isn't sent by itself", () => {
    const m = { headers: { "list-unsubscribe": "<mailto:stop@x.com>" } };
    const o = unsubscribeFor(m)!;
    const d = unsubscribeDraft(o, "acc")!;
    expect(d.to[0].address).toBe("stop@x.com");
    expect(d.subject).toBe("Unsubscribe");
    expect(unsubscribeDraft({ web: "https://x.com" }, "acc")).toBeNull();
    expect(unsubscribeFor({ headers: {} })).toBeNull();
  });
  it("cleans folded, entity-escaped and unbracketed links, and survives bad escapes", () => {
    expect(parseUnsubscribe("<https://n.com/u?a=1&amp;b=2\r\n  &c=3>")?.web).toBe("https://n.com/u?a=1&b=2&c=3");
    expect(parseUnsubscribe("https://n.com/u, mailto:x@n.com")?.web).toBe("https://n.com/u");
    expect(parseUnsubscribe("<mailto:a%ZZ@n.com>")?.mailto?.to).toBe("a%ZZ@n.com");
  });
  it("flags one-click senders, which need a POST not a page open", () => {
    expect(parseUnsubscribe("<https://n.com/u>", "List-Unsubscribe=One-Click")?.oneClick).toBe(true);
    expect(parseUnsubscribe("<http://n.com/u>", "List-Unsubscribe=One-Click")?.oneClick).toBeUndefined();
    expect(parseUnsubscribe("<https://n.com/u>")?.oneClick).toBeUndefined();
  });
  it("falls back to an Unsubscribe link in the body", () => {
    const html = '<a href="https://n.com/pref">Preferences</a> <a href="https://n.com/x?a=1&amp;b=2"><span>Unsubscribe</span></a>';
    expect(bodyUnsubscribeLink(html)).toBe("https://n.com/x?a=1&b=2");
    expect(bodyUnsubscribeLink(undefined, "To stop these emails, unsubscribe: https://n.com/stop.")).toBe("https://n.com/stop");
    expect(bodyUnsubscribeLink('<a href="mailto:a@b.c">Unsubscribe</a>')).toBeUndefined();
    const o = unsubscribeFor({ headers: { "list-unsubscribe": "<mailto:s@n.com>" }, html });
    expect(o?.web).toBe("https://n.com/x?a=1&b=2");
    expect(o?.from).toBe("body");
    expect(o?.mailto?.to).toBe("s@n.com");
  });
  it("posts the one-click body and reports failure without throwing", async () => {
    let seen: RequestInit | undefined;
    expect(await postOneClick("https://n.com/u", async (_u, i) => ((seen = i), new Response("", { status: 200 })))).toBe(true);
    expect(seen?.method).toBe("POST");
    expect(seen?.body).toBe("List-Unsubscribe=One-Click");
    expect(await postOneClick("https://n.com/u", async () => new Response("", { status: 404 }))).toBe(false);
    expect(await postOneClick("https://n.com/u", async () => Promise.reject(new Error("x")))).toBe(false);
  });
});
