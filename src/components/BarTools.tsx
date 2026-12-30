import { format } from "date-fns";
import { toast, useStore } from "../store";
import { isAndroid, isTauri } from "../lib/platform";
import { toggleFullscreen } from "../lib/fullscreen";
import { checkForUpdates, installUpdate, updatesSupported, useUpdates } from "../lib/updates";
import { CommandBar } from "./Assistant";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { IChat, IFullscreen, IIdea, IMail, IPlus, ISearch, ISync } from "./Icons";

/** Tools that can sit in the top row on this device. */
export function availableTools(): string[] {
  return [
    "tool:spacer",
    "tool:command",
    "tool:search",
    "tool:assistant",
    "tool:date",
    ...(updatesSupported() ? ["tool:updates"] : []),
    "tool:theme",
    "tool:import",
    ...(isTauri() && !isAndroid() ? ["tool:fullscreen"] : []),
    "tool:feedback",
    "tool:add",
  ];
}

/** Icon-only button that checks for an update and installs it when there is one. */
function UpdatesButton() {
  const state = useUpdates((u) => u.state);
  const busy = state.kind === "checking" || state.kind === "downloading";
  const run = async () => {
    if (await checkForUpdates(true)) return void (await installUpdate());
    const st = useUpdates.getState().state;
    toast(st.kind === "error" ? st.message : "You're on the latest version.");
  };
  const label =
    state.kind === "checking" ? "Checking for updates…" : state.kind === "downloading" ? "Downloading the update…" : "Check for updates";
  return (
    <button className="btn ghost icon" disabled={busy} onClick={() => void run()} title={label} aria-label={label}>
      <ISync className={busy ? "spin" : undefined} />
    </button>
  );
}

/** One tool by id. Returns null for ids this device doesn't have. */
export function BarTool({ id }: { id: string }) {
  const setUi = useStore((s) => s.setUi);
  const setPage = useStore((s) => s.setPage);
  const page = useStore((s) => s.page);
  const toggleAssistant = () => setUi({ assistantOpen: !useStore.getState().assistantOpen });
  switch (id) {
    case "tool:command":
      return <CommandBar />;
    case "tool:search":
      return (
        <button
          className="btn ghost icon"
          onClick={() => setUi({ searchOpen: true })}
          title="Search everything (press /)"
          aria-label="Search everything"
        >
          <ISearch />
        </button>
      );
    case "tool:assistant":
      return (
        <button className="btn ghost icon" onClick={() => toggleAssistant()} title="Assistant" aria-label="Assistant">
          <IChat />
        </button>
      );
    case "tool:spacer":
      return <span className="bar-spacer" aria-hidden="true" />;
    case "tool:date":
      return <span className="topbar-date mono">{format(new Date(), "EEE d MMM")}</span>;
    case "tool:updates":
      return <UpdatesButton />;
    case "tool:theme":
      return <ThemeSwitcher />;
    case "tool:import":
      return (
        <button
          className="btn ghost icon"
          onClick={() => setUi({ emailImportOpen: true })}
          title="Import events from email or Google Calendar"
          aria-label="Import events"
        >
          <IMail />
        </button>
      );
    case "tool:fullscreen":
      return (
        <button
          className="btn ghost icon"
          onClick={() => toggleFullscreen().catch(() => {})}
          title="Full screen (F11). Esc to leave."
          aria-label="Full screen"
        >
          <IFullscreen />
        </button>
      );
    case "tool:feedback":
      return (
        <button
          className="btn ghost icon"
          onClick={() => setUi({ feedbackOpen: true })}
          title="Suggestions & feedback"
          aria-label="Feedback"
        >
          <IIdea />
        </button>
      );
    case "tool:add":
      // these pages have their own add button
      if (page === "calendar" || page === "tasks" || page === "notes") return null;
      return (
        <button
          className="btn primary quick-add"
          aria-label="New event"
          title="New event"
          onClick={() => {
            setPage("calendar");
            setUi({ quickAdd: true });
          }}
        >
          <IPlus />
        </button>
      );
    default:
      return null;
  }
}
