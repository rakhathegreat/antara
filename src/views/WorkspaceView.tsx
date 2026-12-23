import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Lock,
  LockOpen,
  Plus,
  Power,
  RefreshCw,
} from "lucide-react";
import type { Account } from "../types";
import { TAURI_RUNTIME } from "../lib/api";
import type { StageBounds, WhatsappLoadStatus } from "../lib/api";
import { cn } from "../lib/utils";
import { Avatar } from "../components/Avatar";
import { ChatPreview } from "../components/ChatPreview";
import { Button } from "../components/ui";

type WorkspaceViewProps = {
  account: Account | null;
  accounts: Account[];
  isLocked: boolean;
  dialogOpen: boolean;
  loadStatus?: WhatsappLoadStatus;
  onStageBoundsChange: (bounds: StageBounds | null) => void;
  onAdd: () => void;
  onReload: (account: Account) => void;
  onToggleLock: () => void;
  onEnable: (account: Account) => void;
  onSelectAccount: (id: string) => void;
};

const EDGE_WRAP = "grid place-items-center h-full px-10 py-8 overflow-y-auto";
const EDGE_PANEL =
  "bg-paper border border-hairline rounded-cards w-[min(560px,100%)] flex flex-col items-start gap-4 p-8 max-820:p-6";
const STATE_ART =
  "grid place-items-center w-11 h-11 rounded-wash bg-bone text-ink";
const STATE_COPY = "flex flex-col gap-2";
const STATE_TITLE =
  "m-0 text-heading font-normal text-ink text-balance [overflow-wrap:anywhere]";
const STATE_TEXT = "m-0 max-w-[66ch] text-body leading-[1.55] text-ash";
const RECOVERY_BTN =
  "max-w-full whitespace-normal [overflow-wrap:anywhere] text-left py-2 min-h-[42px]";

export function WorkspaceView({
  account,
  accounts,
  isLocked,
  dialogOpen,
  loadStatus = "ready",
  onStageBoundsChange,
  onAdd,
  onReload,
  onToggleLock,
  onEnable,
  onSelectAccount,
}: WorkspaceViewProps) {
  const [offline, setOffline] = useState(
    () =>
      TAURI_RUNTIME &&
      typeof navigator !== "undefined" &&
      navigator.onLine === false,
  );
  const [retryIn, setRetryIn] = useState(5);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOffline() {
      setOffline(true);
      setRetryIn(5);
    }
    function handleOnline() {
      setOffline(false);
    }
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  useEffect(() => {
    if (!offline) return;
    const timer = window.setInterval(() => {
      setRetryIn((previous) => (previous <= 1 ? 5 : previous - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [offline]);

  const showLiveHost = Boolean(
    TAURI_RUNTIME && account?.enabled && !offline && !isLocked,
  );

  useLayoutEffect(() => {
    if (!showLiveHost || !hostRef.current) {
      onStageBoundsChange(null);
      return;
    }

    const node = hostRef.current;
    let frame = 0;
    let last: StageBounds | null = null;

    function measure() {
      frame = 0;
      const rect = node.getBoundingClientRect();
      if (rect.width <= 40 || rect.height <= 40) return;
      const next: StageBounds = {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      };
      if (
        last &&
        last.x === next.x &&
        last.y === next.y &&
        last.width === next.width &&
        last.height === next.height
      ) {
        return;
      }
      last = next;
      onStageBoundsChange(next);
    }

    function schedule() {
      if (frame) return;
      frame = window.requestAnimationFrame(measure);
    }

    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(node);
    window.addEventListener("resize", schedule);
    // Passive capture catches scrolls of nested containers; both paths coalesce
    // to one measurement per frame so resizing only sends one IPC sync per frame.
    document.addEventListener("scroll", schedule, { capture: true, passive: true });

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      document.removeEventListener("scroll", schedule, { capture: true });
      onStageBoundsChange(null);
    };
  }, [showLiveHost, account?.id, onStageBoundsChange]);

  if (!account) {
    return (
      <div className={EDGE_WRAP}>
        <section className={EDGE_PANEL} aria-label="No accounts yet">
          <span className={STATE_ART} aria-hidden="true">
            <Plus size={22} />
          </span>
          <div className={STATE_COPY}>
            <h1 className={STATE_TITLE}>One account to get started</h1>
            <p className={STATE_TEXT}>
              Each account gets a separate WhatsApp profile and session on this device.
              You can add more accounts anytime.
            </p>
          </div>
          <Button
            variant="primary"
            icon={<Plus size={16} aria-hidden="true" />}
            onClick={onAdd}
          >
            Add account
          </Button>
        </section>
      </div>
    );
  }

  const alternateAccount = accounts.find(
    (item) => item.id !== account.id && item.enabled,
  );

  if (!account.enabled) {
    return (
      <div className={EDGE_WRAP}>
        <section className={EDGE_PANEL} aria-label="Inactive account">
          <span className={STATE_ART} aria-hidden="true">
            <Power size={22} />
          </span>
          <div className={STATE_COPY}>
            <h1 className={STATE_TITLE}>Account is disabled</h1>
            <p className={STATE_TEXT}>
              Webview unloaded to save memory. Your local cookies and session stay saved
              until you enable it again.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 max-w-full min-w-0 pl-1.25 pr-3 py-1.25 border border-hairline rounded-inputs bg-paper text-ink text-[13px] leading-[1.3] [&>span:last-child]:wrap-anywhere">
            <Avatar
              icon={account.icon}
              size="sm"
              className="w-7 h-7 rounded-tags"
            />
            <span>{account.name}</span>
          </div>
          <Button variant="primary" onClick={() => onEnable(account)}>
            Enable account
          </Button>
        </section>
      </div>
    );
  }

  if (offline) {
    return (
      <div className={EDGE_WRAP}>
        <section
          className={EDGE_PANEL}
          aria-label="WhatsApp Web connection recovery"
        >
          <span className={STATE_ART} aria-hidden="true">
            <AlertTriangle size={22} />
          </span>
          <div className={STATE_COPY}>
            <h1 className={STATE_TITLE}>Unable to reach WhatsApp Web</h1>
            <p className={STATE_TEXT}>
              Automatic reconnect runs every {retryIn} seconds. Other active accounts
              remain unaffected in their isolated WebKitGTK profiles.
            </p>
          </div>
          <div className="flex items-center justify-start flex-wrap gap-2 max-w-full">
            <Button
              variant="primary"
              className={RECOVERY_BTN}
              icon={<RefreshCw size={15} aria-hidden="true" />}
              onClick={() => {
                setRetryIn(5);
                if (navigator.onLine) setOffline(false);
                onReload(account);
              }}
            >
              Retry connection now
            </Button>
            {alternateAccount && (
              <Button
                variant="secondary"
                className={RECOVERY_BTN}
                onClick={() => onSelectAccount(alternateAccount.id)}
              >
                Switch to {alternateAccount.name}
              </Button>
            )}
          </div>
        </section>
      </div>
    );
  }

  if (isLocked) {
    return (
      <div className={EDGE_WRAP}>
        <section
          className={EDGE_PANEL}
          aria-label="Locked WhatsApp Web session"
        >
          <span className={STATE_ART} aria-hidden="true">
            <Lock size={22} />
          </span>
          <div className={STATE_COPY}>
            <h1 className={STATE_TITLE}>{account.name} is locked</h1>
            <p className={STATE_TEXT}>
              WhatsApp Web stays active in its isolated WebKitGTK profile while the screen
              is hidden. Unlock or press Ctrl+Alt+L to resume.
            </p>
          </div>
          <Button
            variant="primary"
            icon={<LockOpen size={15} aria-hidden="true" />}
            onClick={onToggleLock}
          >
            Unlock workspace
          </Button>
        </section>
      </div>
    );
  }

  return (
    <section
      className="w-full h-full min-w-0 min-h-0 p-0"
      aria-label={`WhatsApp Web — ${account.name}`}
    >
      {TAURI_RUNTIME ? (
        <div
          ref={hostRef}
          className={cn(
            "flex-1 grid place-items-center min-h-[320px] border border-hairline rounded-wash bg-bone p-6",
            "w-full h-full border-0 rounded-cards overflow-hidden",
          )}
          aria-label={`Live WhatsApp Web container for ${account.name}`}
        >
          {dialogOpen ? (
            <p className="m-0 text-[13px] leading-[1.5] text-ash text-center">
              WhatsApp Web paused while dialog is open.
            </p>
          ) : loadStatus === "loading" ? (
            <div
              className="flex flex-col items-center gap-3"
              role="status"
              aria-live="polite"
            >
              <span
                className="relative grid place-items-center w-11 h-11"
                aria-hidden="true"
              >
                <span className="absolute inset-0 rounded-full border border-hairline" />
                <span className="absolute w-8 h-8 rounded-full border border-ink/70 opacity-0 motion-safe:animate-circle-pulse" />
                <span
                  className="absolute w-8 h-8 rounded-full border border-ink/70 opacity-0 motion-safe:animate-circle-pulse"
                  style={{ animationDelay: "-900ms" }}
                />
                <span className="relative w-2.5 h-2.5 rounded-full bg-yellow" />
              </span>
              <p className="m-0 text-[13px] leading-[1.5] text-ash text-center">
                Connecting
              </p>
            </div>
          ) : (
            <p className="m-0 text-[13px] leading-[1.5] text-ash text-center">
              WhatsApp Web active in isolated WebKitGTK profile #{account.sortOrder}.
            </p>
          )}
        </div>
      ) : (
        <ChatPreview full />
      )}
    </section>
  );
}
