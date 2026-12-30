import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { useStore } from "../store";
import { barItems } from "../lib/topBar";
import { hiddenPages } from "../lib/platform";
import { BarTool, availableTools } from "./BarTools";
import { META } from "./Sidebar";
import { IMore } from "./Icons";

const IN_BAR = ["tool:command", "tool:add"];

/** The one header on phone widths: page name, search, add, and the other tools under "More". */
export function PhoneBar() {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const tools = barItems(s.settings.barOrder, s.settings.sidebar, availableTools(), hiddenPages()).filter(
    (id) => id.startsWith("tool:") && id !== "tool:spacer" && id !== "tool:date",
  );
  useEffect(() => setOpen(false), [s.page, s.feedbackOpen, s.emailImportOpen, s.assistantOpen, s.searchOpen]);
  useEffect(() => {
    if (!open) return () => {};
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div className="topbar" ref={ref}>
      <span className="topbar-title" aria-hidden="true">
        {s.page === "home" ? format(new Date(), "EEE d MMM") : META[s.page].label}
      </span>
      {tools
        .filter((id) => IN_BAR.includes(id))
        .map((id) => (
          <BarTool key={id} id={id} />
        ))}
      <button className="btn ghost icon" aria-expanded={open} aria-label="More tools" onClick={() => setOpen(!open)}>
        <IMore />
      </button>
      {open && (
        <div className="phone-tools">
          {tools
            .filter((id) => !IN_BAR.includes(id))
            .map((id) => (
              <BarTool key={id} id={id} />
            ))}
        </div>
      )}
    </div>
  );
}
