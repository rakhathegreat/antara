import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, PanelLeft, Square, X } from "lucide-react";
import { TAURI_RUNTIME } from "../lib/api";
import { cn } from "../lib/utils";

type TitleBarProps = {
  context?: string;
  showRestoreRail?: boolean;
  onRestoreRail?: () => void;
};

/**
 * Custom window chrome for the undecorated Tauri window. The wordmark sits at
 * the true center of the bar over the drag field; window controls sit in a
 * borderless wash dock at the trailing edge.
 */
export function TitleBar({
  context,
  showRestoreRail = false,
  onRestoreRail,
}: TitleBarProps) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!TAURI_RUNTIME) return;

    const appWindow = getCurrentWindow();
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    function refreshMaximized() {
      void appWindow
        .isMaximized()
        .then((value) => {
          if (!cancelled) setMaximized(value);
        })
        .catch(() => { });
    }

    refreshMaximized();
    void appWindow
      .onResized(refreshMaximized)
      .then((off) => {
        if (cancelled) off();
        else unlisten = off;
      })
      .catch(() => { });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  function handleMinimize() {
    if (!TAURI_RUNTIME) return;
    void getCurrentWindow().minimize().catch(() => { });
  }

  function handleToggleMaximize() {
    if (!TAURI_RUNTIME) return;
    void getCurrentWindow().toggleMaximize().catch(() => { });
  }

  function handleClose() {
    if (!TAURI_RUNTIME) return;
    void getCurrentWindow().close().catch(() => { });
  }

  const controlClass =
    "grid place-items-center p-0 border-0 bg-transparent text-ash transition-[background-color,color] duration-[180ms] ease-ramp w-[30px] h-full rounded-[5px] hover:bg-ash/10 hover:text-white active:bg-smoke active:text-ash focus-visible:outline-offset-[-2px]";

  return (
    <header
      className={cn(
        "relative grid grid-cols-[56px_minmax(0,1fr)_auto] items-center min-w-0 h-9.5 pr-2 bg-paper text-ink select-none",
        showRestoreRail && "grid-cols-[40px_minmax(0,1fr)_auto]",
      )}
      data-tauri-drag-region
    >
      <div className="grid place-items-center h-full" data-tauri-drag-region>
        {showRestoreRail ? (
          <button
            type="button"
            className="grid place-items-center p-0 border-0 bg-transparent w-6.5 h-6.5 rounded-buttons text-ink transition-[background-color,color] duration-180 ease-ramp hover:bg-backdrop focus-visible:-outline-offset-2"
            onClick={onRestoreRail}
            aria-label="Show sidebar rail (Ctrl+B)"
            title="Show sidebar rail (Ctrl+B)"
          >
            <PanelLeft size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="h-full min-w-0" data-tauri-drag-region />

      {context ? (
        <div
          className="pointer-events-none absolute inset-0 grid place-items-center"
          data-tauri-drag-region
        >
          <span className="text-[13px] leading-none text-ink font-normal">Antara</span>
        </div>
      ) : null}

      <div
        className="flex items-stretch gap-1.25 h-7 p-px rounded-buttons"
        role="group"
        aria-label="Window controls"
      >
        <button
          type="button"
          className={controlClass}
          aria-label="Minimize"
          onClick={handleMinimize}
        >
          <Minus size={14} strokeWidth={1.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={controlClass}
          aria-label={maximized ? "Restore" : "Maximize"}
          onClick={handleToggleMaximize}
        >
          {maximized ? (
            <Copy size={13} strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <Square size={13} strokeWidth={1.5} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          className={cn(
            controlClass,
            "hover:bg-red-500 hover:text-white active:bg-ash active:text-paper",
          )}
          aria-label="Close"
          onClick={handleClose}
        >
          <X size={14} strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
