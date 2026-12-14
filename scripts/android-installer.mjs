#!/usr/bin/env node
// Add the in-app APK installer to the generated Android project (run after `tauri android init`, with android-permissions.mjs).
// Copies scripts/android/ApkInstaller.kt, hooks it into MainActivity as the page's `CAApkInstaller`, keeps it through R8.
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from "node:fs";

const id = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")).identifier;
const app = "src-tauri/gen/android/app";
const dir = `${app}/src/main/java/${id.split(".").join("/")}`;

mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/ApkInstaller.kt`, readFileSync("scripts/android/ApkInstaller.kt", "utf8").replace("__PACKAGE__", id));

const mainPath = `${dir}/MainActivity.kt`;
let main = readFileSync(mainPath, "utf8");
if (!main.includes("CAApkInstaller")) {
  const hook = `override fun onWebViewCreate(webView: android.webkit.WebView) {
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(ApkInstaller(this, webView), "CAApkInstaller")
  }`;
  const m = main.match(/class MainActivity\s*:\s*TauriActivity\(\)(\s*\{)?/);
  if (!m) throw new Error("MainActivity.kt has an unexpected shape; update scripts/android-installer.mjs");
  main = m[1]
    ? main.replace(m[0], `${m[0]}\n  ${hook}\n`)
    : main.replace(m[0], `${m[0]} {\n  ${hook}\n}`);
  writeFileSync(mainPath, main);
}

const rules = `${app}/proguard-rules.pro`;
const keep = `-keep class ${id}.ApkInstaller { *; }\n`;
if (!existsSync(rules) || !readFileSync(rules, "utf8").includes(keep)) appendFileSync(rules, `\n${keep}`);
console.log("Android in-app installer added to", dir);
