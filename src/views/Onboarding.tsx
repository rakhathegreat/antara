import { useState } from "react";
import type { FormEvent } from "react";
import { AlertCircle, ArrowRight, Moon, Plus, ShieldCheck, Sun } from "lucide-react";
import type { AccountDraft } from "../types";
import { AVATAR_OPTIONS } from "../lib/presets";
import { cn } from "../lib/utils";
import { avatarIconFor } from "../components/Avatar";
import { Brand } from "../components/Brand";
import { ChatPreview } from "../components/ChatPreview";
import { Button, Field, Pill } from "../components/ui";

type OnboardingProps = {
  onCreate: (draft: AccountDraft) => Promise<void>;
  onSkip: () => void;
  theme: string;
  onThemeChange: (next: "light" | "dark") => void;
};

const PANEL = "bg-paper border border-hairline rounded-cards p-6";
const TITLE_BASE =
  "m-0 max-w-[12ch] text-display font-normal tracking-[0] text-ink text-balance max-900:max-w-[14ch] max-900:text-[48px] max-900:leading-[1.04] max-560:text-[40px]";

function QrMatrixGraphic() {
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 44 44"
      fill="none"
      aria-hidden="true"
    >
      <rect x="4" y="4" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="1.75" />
      <rect x="26" y="4" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="1.75" />
      <rect x="4" y="26" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="1.75" />
      <rect x="26" y="26" width="6" height="6" rx="1" stroke="currentColor" strokeWidth="1.75" />
      <rect x="34" y="26" width="6" height="6" rx="1" stroke="currentColor" strokeWidth="1.75" />
      <rect x="26" y="34" width="6" height="6" rx="1" stroke="currentColor" strokeWidth="1.75" />
      <rect x="34" y="34" width="6" height="6" rx="1" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  );
}

export function Onboarding({
  onCreate,
  onSkip,
  theme,
  onThemeChange,
}: OnboardingProps) {
  const [step, setStep] = useState<"welcome" | "create">("welcome");
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("sprout");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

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
      await onCreate({ name: trimmed, icon, iconKind: "preset", userAgent: "" });
    } catch (err) {
      setError(
        typeof err === "string" ? err : "Couldn't create the account. Please try again.",
      );
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col min-h-0 bg-bone text-ink">
      <div className="flex flex-1 flex-col gap-6 min-h-0 w-full max-w-[1280px] mx-auto px-12 pt-6 pb-8 max-1100:pt-5 max-1100:pb-7 max-900:px-8 max-820:px-5 max-820:pt-4 max-820:pb-6">
        <header className="flex items-center justify-between gap-4">
          <Brand />
          <div className="flex items-center gap-2">
            {step === "create" ? (
              <Pill tone="default">
                <span
                  className="size-1.5 rounded-full bg-yellow border border-[color-mix(in_srgb,var(--ramp-on-action)_25%,transparent)]"
                  aria-hidden="true"
                />
                Step 2 of 2 · New profile
              </Pill>
            ) : (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-hairline rounded-tags bg-paper text-ink text-[13px] leading-[1.3] transition-[background-color,border-color] duration-[180ms] ease-ramp hover:bg-bone hover:border-ink"
                onClick={() => onThemeChange(isDark ? "light" : "dark")}
                aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
              >
                {isDark ? (
                  <Sun size={14} aria-hidden="true" />
                ) : (
                  <Moon size={14} aria-hidden="true" />
                )}
                <span>{isDark ? "Light theme" : "Dark theme"}</span>
              </button>
            )}
          </div>
        </header>

        <div className="grid grid-cols-2 items-center gap-14 flex-1 px-0 pt-6 pb-10 max-1100:gap-9 max-900:grid-cols-1 max-900:items-start max-900:gap-8 max-900:px-0 max-900:pt-2 max-900:pb-6">
          <section className="flex flex-col gap-6 min-w-0">
            {step === "welcome" ? (
              <>
                <div className="flex flex-col gap-4">
                  <h1 className={TITLE_BASE}>
                    Your messages, calm at home.
                  </h1>
                  <p className="m-0 max-w-[66ch] text-lg leading-[1.55] text-ash">
                    Antara wraps WhatsApp Web in a lightweight desktop app using the system
                    webview. Each account keeps its own isolated profile, notifications,
                    and shortcuts.
                  </p>
                </div>

                <div className="flex items-center flex-wrap gap-2 mt-2">
                  <Button
                    variant="primary"
                    onClick={() => setStep("create")}
                    trailingIcon={<ArrowRight size={16} aria-hidden="true" />}
                  >
                    Set up your first account
                  </Button>
                  <Button variant="ghost" onClick={onSkip}>
                    Just look around
                  </Button>
                </div>

                <p className="m-0 flex items-center gap-2 text-[13px] leading-[1.5] text-ash [&_svg]:flex-none [&_svg]:text-ink">
                  <ShieldCheck size={15} aria-hidden="true" />
                  Data stays local on this device. Zero telemetry. GPL-3.0.
                </p>
              </>
            ) : (
              <>
                <div className="flex flex-col gap-4">
                  <h1
                    className={cn(
                      TITLE_BASE,
                      "max-w-[14ch] text-[48px] leading-[1.04] max-900:text-[40px]",
                    )}
                  >
                    Start with one account.
                  </h1>
                  <p className="m-0 max-w-[66ch] text-lg leading-[1.55] text-ash">
                    Give it a name you will recognize. You can add more isolated accounts
                    anytime from the rail.
                  </p>
                </div>

                <form
                  className={cn(PANEL, "flex flex-col gap-4")}
                  onSubmit={handleSubmit}
                  noValidate
                >
                  <Field
                    label="Account name"
                    placeholder="Personal"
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
                      Account badge & icon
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

                  <div className="flex items-center flex-wrap gap-2 mt-1">
                    <Button
                      variant="primary"
                      type="submit"
                      disabled={submitting}
                      icon={<Plus size={15} aria-hidden="true" />}
                    >
                      {submitting ? "Setting up account..." : "Create account"}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setError(null);
                        setStep("welcome");
                      }}
                      disabled={submitting}
                    >
                      Back
                    </Button>
                  </div>
                </form>
              </>
            )}
          </section>

          <section
            className="flex flex-col gap-4 min-w-0"
            aria-label={
              step === "welcome" ? "Application preview" : "WhatsApp Web QR setup preview"
            }
          >
            {step === "welcome" ? (
              <>
                <div className="overflow-hidden border border-hairline rounded-cards bg-paper">
                  <div
                    className="flex items-center gap-3 px-3.5 py-[11px] border-b border-hairline bg-paper"
                    aria-hidden="true"
                  >
                    <span className="inline-flex items-center gap-[5px] [&_i]:block [&_i]:size-2 [&_i]:rounded-full [&_i]:bg-ink [&_i:nth-child(2)]:bg-ash [&_i:nth-child(3)]:bg-smoke">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span className="text-caption leading-[1.4] tracking-[0.05em] uppercase text-ash">
                      Interface preview · web.whatsapp.com
                    </span>
                  </div>
                  <ChatPreview className="border-0 rounded-none" />
                </div>
                <p className="m-0 flex items-center gap-2 text-[13px] leading-[1.5] text-ash [&_svg]:flex-none [&_svg]:text-ink">
                  <ShieldCheck size={15} aria-hidden="true" />
                  Synthetic preview · Each account loads in its own isolated webview profile.
                </p>
              </>
            ) : (
              <div
                className={cn(
                  PANEL,
                  "flex flex-col items-center justify-center text-center gap-5 px-7 py-10",
                )}
              >
                <Pill tone="ink">Next step · WhatsApp Web QR</Pill>
                <div className="grid place-items-center w-[104px] h-[104px] rounded-wash bg-bone text-ink">
                  <QrMatrixGraphic />
                </div>
                <div className="flex flex-col items-center gap-2 min-w-0 max-w-full">
                  <h2 className="m-0 text-lg leading-[1.3] font-normal text-ink">
                    Isolated webview session ready on create
                  </h2>
                  <p className="m-0 max-w-[38ch] text-[13px] leading-[1.5] text-ash [overflow-wrap:anywhere]">
                    After creating {name.trim() || "Personal"}, Antara launches an isolated
                    webview profile ready for your WhatsApp Web QR scan.
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
