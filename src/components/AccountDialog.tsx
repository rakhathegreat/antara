import { useState } from "react";
import type { FormEvent } from "react";
import { AlertCircle, ChevronDown } from "lucide-react";
import type { Account, AccountDraft } from "../types";
import { AVATAR_OPTIONS } from "../lib/presets";
import { cn } from "../lib/utils";
import { avatarIconFor } from "./Avatar";
import { Button, Field, Modal } from "./ui";

type AccountDialogProps = {
  mode: "add" | "edit";
  account?: Account;
  onClose: () => void;
  onSubmit: (draft: AccountDraft) => Promise<void>;
};

export function AccountDialog({ mode, account, onClose, onSubmit }: AccountDialogProps) {
  const [name, setName] = useState(account?.name ?? "");
  const [icon, setIcon] = useState(account?.icon ?? "sprout");
  const [userAgent, setUserAgent] = useState(account?.userAgent ?? "");
  const [showAdvanced, setShowAdvanced] = useState(Boolean(account?.userAgent));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Account name can't be empty.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        name: trimmed,
        icon,
        iconKind: "preset",
        userAgent: userAgent.trim(),
      });
    } catch (err) {
      setError(typeof err === "string" ? err : "Couldn't save the account. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={mode === "add" ? "Add account" : "Edit account"}
      description={
        mode === "add"
          ? "Create an isolated WebKitGTK profile for another WhatsApp Web session."
          : "Update the account label, badge, or custom User-Agent override."
      }
      fallbackFocusSelector="[data-account-active='true'], [data-focus-primary]"
      onClose={onClose}
    >
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
        <Field
          label="Account name"
          placeholder="e.g. Support, Personal"
          value={name}
          maxLength={80}
          autoFocus
          data-autofocus
          onChange={(event) => {
            setName(event.target.value);
            if (error) setError(null);
          }}
        />

        <fieldset className="flex flex-col gap-2 min-w-0 m-0 p-0 border-0">
          <legend className="text-[13px] leading-normal font-normal text-ink">
            Account icon
          </legend>
          <div className="flex flex-wrap gap-2">
            {AVATAR_OPTIONS.map((option) => {
              const Icon = avatarIconFor(option.id);
              const selected = icon === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  className={cn(
                    "grid place-items-center w-11 h-11 p-0 border border-hairline rounded-inputs bg-bone text-ink transition-[background-color,border-color] duration-[180ms] ease-ramp [&_svg]:size-5 [&_svg]:stroke-[1.75]",
                    selected
                      ? "bg-yellow border-yellow text-on-action hover:border-yellow"
                      : "hover:border-ink",
                  )}
                  aria-label={option.label}
                  aria-pressed={selected}
                  title={option.label}
                  onClick={() => setIcon(option.id)}
                >
                  <Icon aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </fieldset>

        {error && (
          <p
            className="flex items-center gap-2 m-0 px-3 py-2.5 border border-hairline rounded-inputs bg-bone text-ink text-[13px] leading-[1.45] [overflow-wrap:anywhere] [&_svg]:flex-none"
            role="alert"
          >
            <AlertCircle size={16} aria-hidden="true" />
            {error}
          </p>
        )}

        <div className="flex flex-col gap-3">
          <button
            type="button"
            className="inline-flex items-center self-start gap-1.5 min-h-6 p-0 border-0 bg-transparent text-ink text-[13px] leading-[1.4] underline underline-offset-[3px] decoration-smoke transition-[text-decoration-color] duration-[180ms] ease-ramp hover:decoration-ink"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((value) => !value)}
          >
            {showAdvanced ? "Hide advanced options" : "Advanced options"}
            <ChevronDown
              size={15}
              aria-hidden="true"
              className={cn(
                "transition-transform duration-[180ms] ease-ramp",
                showAdvanced && "rotate-180",
              )}
            />
          </button>
          {showAdvanced && (
            <Field
              label="Custom User-Agent (optional)"
              placeholder="Leave blank to use the default"
              value={userAgent}
              onChange={(event) => setUserAgent(event.target.value)}
            />
          )}
        </div>

        <div className="flex justify-end flex-wrap gap-2 mt-1">
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={submitting}>
            {submitting
              ? "Saving..."
              : mode === "add"
                ? "Create account"
                : "Save changes"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
