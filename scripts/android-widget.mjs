#!/usr/bin/env node
// Add the home screen date widget to the generated Android project (run after `tauri android init`).
import { readFileSync, writeFileSync, mkdirSync, cpSync } from "node:fs";

const id = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")).identifier;
const main = "src-tauri/gen/android/app/src/main";
const dir = `${main}/java/${id.split(".").join("/")}`;

mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/DateWidget.kt`, readFileSync("scripts/android/DateWidget.kt", "utf8").replace("__PACKAGE__", id));
cpSync("scripts/android/res", `${main}/res`, { recursive: true });

const path = `${main}/AndroidManifest.xml`;
const xml = readFileSync(path, "utf8");
if (!xml.includes(".DateWidget")) {
  if (!xml.includes("</application>")) throw new Error("AndroidManifest.xml has no </application>");
  const receiver = `    <receiver android:name=".DateWidget" android:label="Today's date" android:exported="false">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/date_widget_info" />
        </receiver>
    </application>`;
  writeFileSync(path, xml.replace("</application>", receiver));
}
console.log("Android date widget added to", dir);
