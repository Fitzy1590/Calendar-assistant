import { useEffect, useState } from "react";
import { IX, IMaximize, IMinimize, IRestore } from "./Icons";
import { isAndroid, isTauri } from "../lib/platform";

/**
 * Minimise, maximise and close for the Windows app. The window has no system title bar, so these sit in the app
 * above the page, and the empty part of the strip drags the window.
 */
export function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isTauri() || isAndroid()) return;
    let off: (() => void) | undefined;
    let alive = true;
    (async () => {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const w = getCurrentWindow();
      const sync = () => w.isMaximized().then((m) => alive && setMaximized(m));
      await sync();
      off = await w.onResized(() => void sync());
      if (!alive) off(); // closed while we were still subscribing
    })().catch(() => {});
    return () => {
      alive = false;
      off?.();
    };
  }, []);

  if (!isTauri() || isAndroid()) return null;

  const run = async (act: (w: import("@tauri-apps/api/window").Window) => Promise<void>) => {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await act(getCurrentWindow());
  };

  return (
    <div className="winbar" data-tauri-drag-region>
      <span className="winbar-drag" data-tauri-drag-region />
      <button className="winbtn" aria-label="Minimise window" title="Minimise" onClick={() => void run((w) => w.minimize())}>
        <IMinimize size={16} />
      </button>
      <button
        className="winbtn"
        aria-label={maximized ? "Restore window" : "Maximise window"}
        title={maximized ? "Restore" : "Maximise"}
        onClick={() => void run((w) => w.toggleMaximize())}
      >
        {maximized ? <IRestore size={16} /> : <IMaximize size={16} />}
      </button>
      <button className="winbtn close" aria-label="Close window" title="Close" onClick={() => void run((w) => w.close())}>
        <IX size={16} />
      </button>
    </div>
  );
}
