import { useEffect, useState } from "react";
import { AlertCircle, Database, LoaderCircle, LogOut, RotateCcw } from "lucide-react";
import type { Account } from "../types";
import { Button, Modal } from "./ui";

type ResetProfileDialogProps = {
  account: Account;
  profileBytes: number | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
};

function formatBytes(bytes: number | null): string | null {
  if (bytes === null || !Number.isFinite(bytes) || bytes <= 0) return null;
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** exponent;
  return `${value >= 10 || exponent === 0 ? Math.round(value) : value.toFixed(1)} ${units[exponent]}`;
}

/**
 * Confirms a destructive per-account data reset. Uses a plain confirm (not the
 * hold-to-delete dialog) because this keeps the account but signs the phone out,
 * which the user can recover by re-linking.
 */
export function ResetProfileDialog({
  account,
  profileBytes,
  onClose,
  onConfirm,
}: ResetProfileDialogProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const size = formatBytes(profileBytes);

  useEffect(() => {
    return () => {
      /* nothing to clean up; keeps focus behavior consistent with Modal */
    };
  }, []);

  async function handleConfirm() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(
        typeof err === "string"
          ? err
          : "Couldn't reset the account data. Please try again.",
      );
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={`Reset ${account.name} local data?`}
      icon={
        <span className="grid place-items-center w-9 h-9 rounded-inputs bg-destructive/10 text-destructive">
          <RotateCcw size={18} strokeWidth={1.75} aria-hidden="true" />
        </span>
      }
      describedBy="reset-dialog-description"
      fallbackFocusSelector="[data-focus-primary]"
      onClose={onClose}
    >
      <p
        id="reset-dialog-description"
        className="m-0 mb-4 text-body leading-[1.55] text-ink text-balance"
      >
        This clears the on-device session for this account. It is useful when an
        account uses a lot of disk or stops loading.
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
            <span>
              Cached messages, media and cookies for this account
              {size ? ` (${size} on disk)` : ""}
            </span>
          </li>
          <li className="flex items-start gap-2.5 text-[13px] leading-[1.45] text-ink">
            <LogOut
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className="flex-none mt-px text-ash"
            />
            <span>You'll be signed out of WhatsApp Web and must scan the QR again</span>
          </li>
        </ul>
      </div>

      <p className="flex items-start gap-2 m-0 mt-3 text-[13px] leading-[1.45] text-ash">
        <AlertCircle size={15} strokeWidth={1.75} aria-hidden="true" className="flex-none mt-px" />
        <span>The account stays in Antara; your messages remain on your phone.</span>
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
            aria-busy={submitting}
            data-focus-primary
            onClick={() => void handleConfirm()}
          >
            <span className="inline-flex items-center gap-1.5">
              {submitting ? (
                <LoaderCircle size={14} aria-hidden="true" className="animate-spin" />
              ) : (
                <RotateCcw size={14} aria-hidden="true" />
              )}
              {submitting ? "Resetting..." : "Reset data"}
            </span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
