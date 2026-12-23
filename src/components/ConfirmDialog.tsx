import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Database,
  Folder,
  Link2,
  LoaderCircle,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type { Account } from "../types";
import { cn } from "../lib/utils";
import { Button, Modal } from "./ui";

const HOLD_DURATION_MS = 1500;
const HOLD_SECONDS = HOLD_DURATION_MS / 1000;

type ConfirmDialogProps = {
  account: Account;
  onClose: () => void;
  onConfirm: () => Promise<void>;
};

export function ConfirmDialog({ account, onClose, onConfirm }: ConfirmDialogProps) {
  const [submitting, setSubmitting] = useState(false);
  const [holding, setHolding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopHold = useCallback(() => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    setHolding(false);
  }, []);

  useEffect(() => {
    return () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
    };
  }, []);

  async function handleConfirm() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(typeof err === "string" ? err : "Couldn't delete the account. Please try again.");
      setSubmitting(false);
    }
  }

  function startHold() {
    if (submitting || holdTimer.current) return;
    setError(null);
    setHolding(true);
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      setHolding(false);
      void handleConfirm();
    }, HOLD_DURATION_MS);
  }

  return (
    <Modal
      title={`Delete ${account.name} account?`}
      icon={
        <span className="grid place-items-center w-9 h-9 rounded-inputs bg-destructive/10 text-destructive">
          <TriangleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
        </span>
      }
      describedBy="confirm-dialog-description"
      fallbackFocusSelector="[data-focus-primary]"
      onClose={onClose}
    >
      <p
        id="confirm-dialog-description"
        className="m-0 mb-4 text-body leading-[1.55] text-ink text-balance"
      >
        This permanently removes the account from this device.
      </p>

      <div className="rounded-card bg-bone p-4">
        <p className="m-0 text-caption leading-[1.4] tracking-[0.05em] uppercase text-ash">
          What gets removed
        </p>
        <ul className="flex flex-col gap-2.5 m-0 mt-3 p-0 list-none">
          <li className="flex items-start gap-2.5 text-[13px] leading-[1.45] text-ink">
            <Database
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className="flex-none mt-px text-ash"
            />
            <span>Account record in the local SQLite database</span>
          </li>
          <li className="flex items-start gap-2.5 text-[13px] leading-[1.45] text-ink">
            <Folder
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className="flex-none mt-px text-ash"
            />
            <span>Local profile directory and session data</span>
          </li>
        </ul>
      </div>

      <p className="flex items-start gap-2 m-0 mt-3 text-[13px] leading-[1.45] text-ash">
        <Link2
          size={15}
          strokeWidth={1.75}
          aria-hidden="true"
          className="flex-none mt-px"
        />
        <span>You'll need to link your phone again to add it back.</span>
      </p>

      {error && (
        <p
          className="flex items-center gap-2 m-0 mt-3 px-3 py-2.5 border border-destructive/25 rounded-inputs bg-destructive/[0.06] text-ink text-[13px] leading-[1.45] [overflow-wrap:anywhere] [&_svg]:flex-none [&_svg]:text-destructive"
          role="alert"
        >
          <AlertCircle size={16} aria-hidden="true" />
          {error}
        </p>
      )}

      <div className="pt-4">
        <div className="flex justify-end flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={submitting}
            autoFocus
            data-autofocus
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={submitting}
            aria-describedby="confirm-hold-hint"
            aria-busy={submitting}
            className={cn(
              "relative min-w-[156px] overflow-hidden touch-none select-none",
              holding && "ring-2 ring-destructive/25 ring-offset-1 ring-offset-paper",
            )}
            title={`Press and hold for ${HOLD_SECONDS} seconds to delete`}
            onPointerDown={(event) => {
              if (event.button !== 0 || submitting) return;
              startHold();
            }}
            onPointerUp={stopHold}
            onPointerCancel={stopHold}
            onPointerLeave={stopHold}
            onKeyDown={(event) => {
              if (event.key !== " " && event.key !== "Enter") return;
              event.preventDefault();
              if (event.repeat) return;
              startHold();
            }}
            onKeyUp={(event) => {
              if (event.key !== " " && event.key !== "Enter") return;
              event.preventDefault();
              stopHold();
            }}
            onBlur={stopHold}
            onContextMenu={(event) => event.preventDefault()}
          >
            <span
              aria-hidden="true"
              className="absolute inset-0 origin-left bg-white/25 pointer-events-none"
              style={{
                transform: holding ? "scaleX(1)" : "scaleX(0)",
                transition: holding ? `transform ${HOLD_DURATION_MS}ms linear` : "none",
              }}
            />
            <span className="relative inline-flex items-center gap-1.5">
              {submitting ? (
                <LoaderCircle size={14} aria-hidden="true" className="animate-spin" />
              ) : (
                <Trash2 size={14} aria-hidden="true" />
              )}
              {submitting ? "Deleting..." : holding ? "Keep holding..." : "Hold to delete"}
            </span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
