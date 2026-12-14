import { describe, expect, it } from "vitest";
import { apkState, chooseDownload, newer } from "./updates";

describe("version compare", () => {
  it("compares x.y.z numerically", () => {
    expect(newer("0.2.0", "0.1.9")).toBe(true);
    expect(newer("v0.10.0", "0.9.0")).toBe(true);
    expect(newer("0.1.0", "0.1.0")).toBe(false);
    expect(newer("0.1.0", "0.2.0")).toBe(false);
  });
});

describe("choosing how to install a release", () => {
  const sha = "sha256:" + "a".repeat(64);
  const rel = {
    html_url: "https://github.com/x/y/releases/tag/v1",
    assets: [
      { name: "App_1_x64_en-US.msi", browser_download_url: "https://example/msi", digest: sha },
      { name: "App_1_x64-setup.exe", browser_download_url: "https://example/exe", digest: sha },
      { name: "App-test-signed.apk", browser_download_url: "https://example/apk" },
    ],
  };
  it("Windows downloads the installer itself, with GitHub's checksum", () => {
    expect(chooseDownload(rel, false)).toEqual({ via: "installer", url: "https://example/exe", sha256: sha });
  });
  it("Windows won't install a file GitHub published no checksum for", () => {
    const noSum = { ...rel, assets: [{ name: "App-setup.exe", browser_download_url: "https://example/exe" }] };
    expect(chooseDownload(noSum, false)).toEqual({ via: "page", url: rel.html_url });
    const bad = { ...rel, assets: [{ name: "App-setup.exe", browser_download_url: "https://example/exe", digest: "sha256:zz" }] };
    expect(chooseDownload(bad, false).via).toBe("page");
  });
  it("Android gets the APK, and a release without one opens the page", () => {
    expect(chooseDownload(rel, true)).toEqual({ via: "apk", url: "https://example/apk" });
    const withSum = { ...rel, assets: [{ name: "App.apk", browser_download_url: "https://example/apk", digest: sha }] };
    expect(chooseDownload(withSum, true)).toEqual({ via: "apk", url: "https://example/apk", sha256: sha });
    expect(chooseDownload({ html_url: rel.html_url, assets: [] }, true).via).toBe("page");
  });
});

describe("Android installer events", () => {
  const avail = { kind: "available", version: "2", notes: "", via: "apk" } as const;
  it("shows progress, then goes back to offering the update", () => {
    expect(apkState("2", { kind: "progress", received: 5, total: 10 }, avail)).toEqual({
      kind: "downloading",
      version: "2",
      received: 5,
      total: 10,
    });
    expect(apkState("2", { kind: "progress", received: 5, total: -1 }, avail)).toMatchObject({ total: undefined });
    expect(apkState("2", { kind: "installing" }, avail)).toBe(avail);
  });
  it("explains the install permission and passes errors on", () => {
    expect(apkState("2", { kind: "permission" }, avail)).toMatchObject({ kind: "error", message: expect.stringContaining("install apps") });
    expect(apkState("2", { kind: "error", message: "bad" }, avail)).toEqual({ kind: "error", message: "bad" });
  });
});
