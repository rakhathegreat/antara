import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  Bell,
  Code2,
  Download,
  Gauge,
  Info,
  Keyboard,
  Languages,
  Palette,
  Play,
  ShieldCheck,
} from "lucide-react";
import type { Account, AppInfo, SettingsMap } from "../types";
import { DEFAULT_SETTINGS, SHORTCUTS } from "../lib/presets";
import {
  clearLegacyData,
  clearWebviewCache,
  fetchStorageUsage,
} from "../lib/api";
import type { StorageUsage } from "../lib/api";
import {
  NOTIFICATION_SOUND_OPTIONS,
  isNotificationSoundId,
  playNotificationSound,
} from "../lib/sounds";
import { cn } from "../lib/utils";
import { Brand } from "../components/Brand";
import { inputClassName } from "../components/primitives/input";
import { Button, Kbd, Pill, Segmented, Select, Toggle } from "../components/ui";
import type { SelectOption } from "../components/ui";

const SECTIONS = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "downloads", label: "Downloads", icon: Download },
  { id: "language", label: "Language & dictionary", icon: Languages },
  { id: "performance", label: "Performance", icon: Gauge },
  { id: "privacy", label: "Privacy & network", icon: ShieldCheck },
  { id: "custom", label: "Custom CSS / JS", icon: Code2 },
  { id: "shortcuts", label: "Shortcuts", icon: Keyboard },
  { id: "about", label: "About", icon: Info },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

const SECTION_HEAD: Record<SectionId, { title: string; description: string }> = {
  appearance: {
    title: "Appearance",
    description: "Tune the app theme, WhatsApp Web theme, zoom, and tray behavior.",
  },
  notifications: {
    title: "Notifications",
    description: "Native D-Bus notifications and sender privacy masking.",
  },
  downloads: {
    title: "Downloads",
    description: "Choose where and how files from WhatsApp Web are saved.",
  },
  language: {
    title: "Language & dictionary",
    description: "Interface language and spell checking for the message box.",
  },
  performance: {
    title: "Performance",
    description: "Balance hardware acceleration, cache model, and session storage.",
  },
  privacy: {
    title: "Privacy & network",
    description: "Global proxy routing, WebRTC shield, and system webview compatibility settings.",
  },
  custom: {
    title: "Custom CSS / JS",
    description: "Inject styling or helper rules across active WhatsApp Web profiles.",
  },
  shortcuts: {
    title: "Shortcuts",
    description: "Default keyboard combinations for switching accounts and locking sessions.",
  },
  about: {
    title: "About",
    description: "Version, system webview runtime, license, and local SQLite storage details.",
  },
};

type SettingsViewProps = {
  settings: SettingsMap;
  accounts: Account[];
  onChange: (key: string, value: unknown) => void;
  onAccountSoundChange: (account: Account, sound: string | null) => Promise<void>;
  onNotify: (message: string) => void;
  appInfo: AppInfo | null;
};

const SETTING_ROW =
  "flex items-center justify-between gap-6 py-[14px] border-b border-hairline last:border-b-0 last:pb-0 max-900:flex-col max-900:items-start max-900:gap-3";

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className={SETTING_ROW}>
      <div className="min-w-0">
        <p className="m-0 text-sm leading-[1.4] font-normal text-ink">{title}</p>
        {description && (
          <p className="mt-1 mb-0 max-w-[52ch] text-[13px] leading-normal text-ash">
            {description}
          </p>
        )}
      </div>
      <div className="flex items-center justify-end flex-none max-900:justify-start max-900:w-full">
        {children}
      </div>
    </div>
  );
}

type SettingTextFieldProps = {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  narrow?: boolean;
  numeric?: boolean;
  className?: string;
};

function SettingTextField({
  label,
  value,
  onCommit,
  placeholder,
  disabled,
  narrow = false,
  numeric = false,
  className,
}: SettingTextFieldProps) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  function commit() {
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(value);
      return;
    }
    if (trimmed !== value) onCommit(trimmed);
  }

  return (
    <input
      className={cn(
        inputClassName,
        narrow
          ? "w-24"
          : "w-[min(240px,44vw)] max-900:w-full max-900:max-w-70",
        className,
      )}
      aria-label={label}
      value={draft}
      placeholder={placeholder}
      disabled={disabled}
      maxLength={narrow ? 5 : 160}
      inputMode={numeric ? "numeric" : undefined}
      onChange={(event) => {
        const next = numeric
          ? event.target.value.replace(/[^0-9]/g, "")
          : event.target.value;
        setDraft(next);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setDraft(value);
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function hasBalancedBraces(code: string): boolean {
  let braces = 0;
  let parens = 0;
  for (const ch of code) {
    if (ch === "{") braces += 1;
    else if (ch === "}") braces -= 1;
    else if (ch === "(") parens += 1;
    else if (ch === ")") parens -= 1;
    if (braces < 0 || parens < 0) return false;
  }
  return braces === 0 && parens === 0;
}

const ZOOM_OPTIONS: SelectOption[] = [
  { value: "90", label: "90%" },
  { value: "100", label: "100%" },
  { value: "110", label: "110%" },
  { value: "125", label: "125%" },
];

const PROTOCOL_OPTIONS: SelectOption[] = [
  { value: "socks5", label: "SOCKS5" },
  { value: "http", label: "HTTP" },
];

const CACHE_OPTIONS: SelectOption[] = [
  { value: "browser", label: "Browser (standard)" },
  { value: "document", label: "Documents only" },
];

const UI_LANGUAGE_OPTIONS: SelectOption[] = [{ value: "en", label: "English" }];

const DICT_OPTIONS: SelectOption[] = [
  { value: "en", label: "English" },
  { value: "id", label: "Indonesian" },
];

const PANEL_NOTE =
  "flex items-start gap-2 mt-4 mx-0 mb-0 px-3.5 py-3 rounded-wash bg-bone text-[13px] leading-[1.5] text-ink [&_svg]:flex-none [&_svg]:mt-0.5";

/** Format a byte count into a compact, human-readable string. */
function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const exponent = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  const value = bytes / 1024 ** exponent;
  return `${value >= 10 || exponent === 0 ? Math.round(value) : value.toFixed(1)} ${units[exponent]}`;
}

export function SettingsView({
  settings,
  accounts,
  onChange,
  onAccountSoundChange,
  onNotify,
  appInfo,
}: SettingsViewProps) {
  const [section, setSection] = useState<SectionId>("appearance");
  const [codeTab, setCodeTab] = useState<"css" | "js">("css");
  const [storage, setStorage] = useState<StorageUsage | null>(null);
  const [storageBusy, setStorageBusy] = useState<"cache" | "legacy" | null>(null);

  useEffect(() => {
    if (section !== "about") return;
    let active = true;
    fetchStorageUsage()
      .then((usage) => {
        if (active) setStorage(usage);
      })
      .catch(() => {
        if (active) setStorage(null);
      });
    return () => {
      active = false;
    };
  }, [section]);

  async function handleClear(
    kind: "cache" | "legacy",
    action: () => Promise<number>,
    doneMessage: string,
  ): Promise<void> {
    setStorageBusy(kind);
    try {
      await action();
      onNotify(doneMessage);
      const usage = await fetchStorageUsage();
      setStorage(usage);
    } catch (error) {
      console.error("Storage cleanup failed", error);
      onNotify("Could not clear storage");
    } finally {
      setStorageBusy(null);
    }
  }

  const raw = (key: string): unknown =>
    key in settings ? settings[key] : DEFAULT_SETTINGS[key];
  const str = (key: string): string => String(raw(key) ?? "");
  const bool = (key: string): boolean => Boolean(raw(key));

  const [codeDraft, setCodeDraft] = useState(() => str("custom.css"));

  useEffect(() => {
    setCodeDraft(str(codeTab === "css" ? "custom.css" : "custom.js"));
    // Only re-read when switching editors so a failed save keeps the draft.
  }, [codeTab]);

  const head = SECTION_HEAD[section];

  function resetAppearanceDefaults() {
    onChange("appearance.theme", DEFAULT_SETTINGS["appearance.theme"]);
    onChange("appearance.whatsappTheme", DEFAULT_SETTINGS["appearance.whatsappTheme"]);
    onChange(
      "appearance.sidebarAlwaysVisible",
      DEFAULT_SETTINGS["appearance.sidebarAlwaysVisible"],
    );
    onChange("appearance.closeToTray", DEFAULT_SETTINGS["appearance.closeToTray"]);
    onChange("appearance.startMinimized", DEFAULT_SETTINGS["appearance.startMinimized"]);
    onChange("appearance.zoom", DEFAULT_SETTINGS["appearance.zoom"]);
    onNotify("Appearance settings reset to defaults");
  }

  function renderSection() {
    switch (section) {
      case "appearance":
        return (
          <>
            <SettingRow
              title="App theme"
              description="Applied immediately to the Antara shell without restarting."
            >
              <Segmented
                label="App theme"
                value={str("appearance.theme")}
                onChange={(value) => onChange("appearance.theme", value)}
                options={[
                  { value: "light", label: "Light" },
                  { value: "dark", label: "Dark" },
                  { value: "system", label: "System" },
                ]}
              />
            </SettingRow>
            <SettingRow
              title="WhatsApp Web theme"
              description="Synced to active account webviews via CSS color-scheme."
            >
              <Segmented
                label="WhatsApp Web theme"
                value={str("appearance.whatsappTheme")}
                onChange={(value) => onChange("appearance.whatsappTheme", value)}
                options={[
                  { value: "light", label: "Light" },
                  { value: "dark", label: "Dark" },
                  { value: "system", label: "System" },
                ]}
              />
            </SettingRow>
            <SettingRow
              title="Always show sidebar"
              description="Keep the account rail visible beside conversations."
            >
              <Toggle
                label="Always show sidebar"
                checked={bool("appearance.sidebarAlwaysVisible")}
                onChange={(value) => onChange("appearance.sidebarAlwaysVisible", value)}
              />
            </SettingRow>
            <SettingRow
              title="Keep running in system tray"
              description="Closing the window hides it to the tray so notifications stay live."
            >
              <Toggle
                label="Keep running in system tray"
                checked={bool("appearance.closeToTray")}
                onChange={(value) => onChange("appearance.closeToTray", value)}
              />
            </SettingRow>
            <SettingRow
              title="Default page zoom"
              description="Display scale applied to WhatsApp Web across accounts."
            >
              <Select
                label="Default page zoom"
                value={str("appearance.zoom")}
                onChange={(value) => onChange("appearance.zoom", value)}
                options={ZOOM_OPTIONS}
              />
            </SettingRow>
            <SettingRow
              title="Launch minimized to tray"
              description="Start silently in the background when logging into your desktop."
            >
              <Toggle
                label="Launch minimized to tray"
                checked={bool("appearance.startMinimized")}
                disabled={!bool("appearance.closeToTray")}
                onChange={(value) => onChange("appearance.startMinimized", value)}
              />
            </SettingRow>

            <div className="flex items-center justify-between flex-wrap gap-3 mt-4 pt-4 border-t border-hairline text-[13px] text-ash">
              <span>Changes persist locally in SQLite (accounts.db).</span>
              <Button variant="secondary" size="sm" onClick={resetAppearanceDefaults}>
                Reset section to defaults
              </Button>
            </div>
          </>
        );

      case "notifications":
        return (
          <>
            <SettingRow
              title="Desktop notifications (D-Bus)"
              description="Forward WhatsApp alerts via XDG Desktop Portal or freedesktop.org."
            >
              <Toggle
                label="Desktop notifications (D-Bus)"
                checked={bool("notifications.enabled")}
                onChange={(value) => onChange("notifications.enabled", value)}
              />
            </SettingRow>
            <SettingRow
              title="Hide sender name and message preview"
              description="Show only the account label on desktop notifications."
            >
              <Toggle
                label="Hide sender name and message preview"
                checked={bool("notifications.hideNames")}
                disabled={!bool("notifications.enabled")}
                onChange={(value) => onChange("notifications.hideNames", value)}
              />
            </SettingRow>
            <div className="py-[14px] border-b border-hairline">
              <p className="m-0 text-sm leading-[1.4] font-normal text-ink">
                Sound per account
              </p>
              <p className="mt-1 mb-0 max-w-[52ch] text-[13px] leading-normal text-ash">
                Antara plays the chosen tone when a WhatsApp notification arrives. Turn
                off notification sounds inside WhatsApp Web for that account to avoid
                hearing two tones.
              </p>
              <div className="flex flex-col gap-2 mt-3">
                {accounts.length === 0 && (
                  <p className="m-0 text-[13px] leading-normal text-ash">
                    Add an account to assign a notification tone.
                  </p>
                )}
                {accounts.map((account) => {
                  const selected = isNotificationSoundId(account.notificationSound)
                    ? account.notificationSound
                    : "default";
                  const notificationsEnabled = bool("notifications.enabled");
                  return (
                    <div
                      key={account.id}
                      className="flex items-center gap-2 flex-wrap"
                    >
                      <span className="min-w-0 max-w-[180px] truncate text-[13px] leading-normal text-ink">
                        {account.name}
                        {account.dnd && (
                          <span className="ml-1.5 text-ash">· DND</span>
                        )}
                      </span>
                      <Select
                        label={`Notification sound for ${account.name}`}
                        value={selected}
                        disabled={!notificationsEnabled}
                        onChange={(value) => {
                          const next = value === "default" ? null : value;
                          void onAccountSoundChange(account, next);
                        }}
                        options={[
                          { value: "default", label: "WhatsApp default" },
                          ...NOTIFICATION_SOUND_OPTIONS.map((option) => ({
                            value: option.id,
                            label: option.label,
                          })),
                        ]}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Play size={14} aria-hidden="true" />}
                        aria-label={`Preview sound for ${account.name}`}
                        disabled={!notificationsEnabled || selected === "default"}
                        onClick={() => playNotificationSound(selected)}
                      >
                        Preview
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
            <p className={PANEL_NOTE}>
              <Bell size={16} aria-hidden="true" />
              <span>
                Accounts in Do Not Disturb mode won&apos;t show notifications or play a
                tone. Without a tone override, sounds follow settings inside WhatsApp
                Web.
              </span>
            </p>
          </>
        );

      case "downloads":
        return (
          <>
            <SettingRow
              title="When saving files"
              description="Save automatically to default folder or open a native Save As dialog."
            >
              <Segmented
                label="When saving files"
                value={str("downloads.mode")}
                onChange={(value) => onChange("downloads.mode", value)}
                options={[
                  { value: "auto", label: "Auto save" },
                  { value: "ask", label: "Ask every time" },
                ]}
              />
            </SettingRow>
            <SettingRow
              title="Default download directory"
              description="Filenames are sanitized automatically before writing to disk."
            >
              <SettingTextField
                label="Default download directory"
                value={str("downloads.directory")}
                placeholder="~/Downloads/Antara"
                onCommit={(value) => onChange("downloads.directory", value)}
              />
            </SettingRow>
            <SettingRow
              title="Remember last Save As folder per account"
              description="Used when Ask every time is selected. Kept in memory only during this session."
            >
              <Toggle
                label="Remember last Save As folder per account"
                checked={bool("downloads.rememberSaveAsDirectory")}
                disabled={str("downloads.mode") !== "ask"}
                onChange={(value) =>
                  onChange("downloads.rememberSaveAsDirectory", value)
                }
              />
            </SettingRow>
          </>
        );

      case "language":
        return (
          <>
            <SettingRow
              title="Interface language"
              description="Language of Antara menus, buttons, and settings panels."
            >
              <Select
                label="Interface language"
                value="en"
                onChange={(value) => onChange("language.ui", value)}
                options={UI_LANGUAGE_OPTIONS}
              />
            </SettingRow>
            <SettingRow
              title="Spell check"
              description="Mark typos inside the WhatsApp Web message composer."
            >
              <Toggle
                label="Spell check"
                checked={bool("spellcheck.enabled")}
                onChange={(value) => onChange("spellcheck.enabled", value)}
              />
            </SettingRow>
            <SettingRow
              title="Dictionary language"
              description="System Hunspell dictionary used for spell checking."
            >
              <Select
                label="Dictionary language"
                value={str("spellcheck.language")}
                disabled={!bool("spellcheck.enabled")}
                onChange={(value) => onChange("spellcheck.language", value)}
                options={DICT_OPTIONS}
              />
            </SettingRow>
          </>
        );

      case "performance":
        return (
          <>
            <SettingRow
              title="Rendering preset"
              description="Switch to Compatibility if GPU rendering glitches on Wayland or NVIDIA."
            >
              <Segmented
                label="Rendering preset"
                value={str("performance.preset")}
                onChange={(value) => {
                  onChange("performance.preset", value);
                  onChange("performance.hardwareAcceleration", value === "default");
                }}
                options={[
                  { value: "default", label: "Default" },
                  { value: "compatibility", label: "Compatibility" },
                ]}
              />
            </SettingRow>
            <SettingRow
              title="Hardware acceleration"
              description="Use GPU compositing for system webview surfaces."
            >
              <Toggle
                label="Hardware acceleration"
                checked={bool("performance.hardwareAcceleration")}
                onChange={(value) => {
                  onChange("performance.hardwareAcceleration", value);
                  onChange("performance.preset", value ? "default" : "compatibility");
                }}
              />
            </SettingRow>
            <SettingRow
              title="Cache model"
              description="How much asset data the system webview keeps cached locally."
            >
              <Select
                label="Cache model"
                value={str("performance.cacheModel")}
                onChange={(value) => onChange("performance.cacheModel", value)}
                options={CACHE_OPTIONS}
              />
            </SettingRow>
            <SettingRow
              title="Persistent cookies"
              description="Keep WhatsApp Web sessions signed in across restarts. Turning this off reloads accounts with ephemeral webview storage."
            >
              <Toggle
                label="Persistent cookies"
                checked={bool("performance.persistentCookies")}
                onChange={(value) => onChange("performance.persistentCookies", value)}
              />
            </SettingRow>
            <SettingRow
              title="Keep inactive accounts loaded"
              description="Fast account switching and background message alerts. Turning this off unloads hidden accounts to save RAM (~0.6–1 GB each) and reloads them from their saved session on switch."
            >
              <Toggle
                label="Keep inactive accounts loaded"
                checked={bool("performance.keepAccountsLoaded")}
                onChange={(value) => onChange("performance.keepAccountsLoaded", value)}
              />
            </SettingRow>
          </>
        );

      case "privacy": {
        const proxyOn = bool("privacy.proxyEnabled");
        return (
          <>
            <SettingRow
              title="Use global proxy"
              description="Route HTTP/SOCKS5 traffic for all account webviews."
            >
              <Toggle
                label="Use global proxy"
                checked={proxyOn}
                onChange={(value) => onChange("privacy.proxyEnabled", value)}
              />
            </SettingRow>
            <div className="grid grid-cols-[140px_minmax(0,1fr)_110px] gap-3 py-4 border-b border-hairline max-900:grid-cols-1">
              <label className="flex flex-col gap-2 min-w-0">
                <span className="text-[13px] leading-normal font-normal text-ink">
                  Protocol
                </span>
                <Select
                  label="Protocol"
                  value={str("privacy.proxyProtocol")}
                  disabled={!proxyOn}
                  onChange={(value) => onChange("privacy.proxyProtocol", value)}
                  options={PROTOCOL_OPTIONS}
                />
              </label>
              <label className="flex flex-col gap-2 min-w-0">
                <span className="text-[13px] leading-normal font-normal text-ink">
                  Host
                </span>
                <SettingTextField
                  label="Proxy host"
                  value={str("privacy.proxyHost")}
                  placeholder="127.0.0.1"
                  disabled={!proxyOn}
                  className="w-full max-w-none"
                  onCommit={(value) => onChange("privacy.proxyHost", value)}
                />
              </label>
              <label className="flex flex-col gap-2 min-w-0">
                <span className="text-[13px] leading-normal font-normal text-ink">
                  Port
                </span>
                <SettingTextField
                  label="Proxy port"
                  value={str("privacy.proxyPort")}
                  placeholder="1080"
                  disabled={!proxyOn}
                  narrow
                  numeric
                  className="w-full max-w-none"
                  onCommit={(value) => onChange("privacy.proxyPort", value)}
                />
              </label>
            </div>
            <SettingRow
              title="Strict proxy"
              description="Prevent direct connections outside the proxy: applies the proxy to HTTP/HTTPS/WebSocket schemes and forces WebRTC relay-only where the system webview supports it."
            >
              <Toggle
                label="Strict proxy"
                checked={bool("privacy.strictProxy")}
                disabled={!proxyOn}
                onChange={(value) => onChange("privacy.strictProxy", value)}
              />
            </SettingRow>
            <SettingRow
              title="WebRTC leak shield (best-effort)"
              description="When a proxy is active, disables native WebRTC on Linux and forces relay-only ICE elsewhere to reduce non-proxied UDP exposure."
            >
              <Toggle
                label="WebRTC leak shield"
                checked={bool("privacy.webrtcShield")}
                onChange={(value) => onChange("privacy.webrtcShield", value)}
              />
            </SettingRow>
            <SettingRow
              title="Custom CSS & JavaScript injection"
              description="Apply global or per-account scripts without restarting Antara."
            >
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSection("custom")}
              >
                Open editor
              </Button>
            </SettingRow>
            <p className={PANEL_NOTE}>
              <ShieldCheck size={16} aria-hidden="true" />
              <span>
                All settings stay local in SQLite. Strict UDP blocking and Chromium cache
                MiB limits are not exposed by the system webview; Antara applies best-effort controls
                and documents limits transparently in PRD §11.
              </span>
            </p>
          </>
        );
      }

      case "custom": {
        const syntaxValid = hasBalancedBraces(codeDraft);
        return (
          <>
            <div className="flex items-center justify-between flex-wrap gap-3 pt-4 pb-3">
              <Segmented
                label="Injection language"
                value={codeTab}
                onChange={(value) => setCodeTab(value)}
                options={[
                  { value: "css", label: "Global CSS" },
                  { value: "js", label: "Global JS" },
                ]}
              />
              <label className="inline-flex items-center gap-2.5 text-[13px] text-ink">
                <span>Injection active</span>
                <Toggle
                  label="Injection active"
                  checked={bool("custom.enabled")}
                  onChange={(value) => onChange("custom.enabled", value)}
                />
              </label>
            </div>

            <textarea
              className="w-full min-h-45 px-4 py-3.5 border border-hairline rounded-inputs bg-bone text-ink font-mono text-[13px] leading-[1.55] resize-y transition-[border-color] duration-180 ease-ramp focus:outline-none focus:shadow-[0_0_0_1px_var(--ramp-ink)]"
              aria-label={codeTab === "css" ? "Global CSS rules" : "Global JavaScript snippet"}
              spellCheck={false}
              value={codeDraft}
              onChange={(event) => setCodeDraft(event.target.value)}
            />

            <div className="flex items-center justify-between flex-wrap gap-3 mt-3">
              <Pill tone={syntaxValid ? "default" : "ink"}>
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    syntaxValid
                      ? "bg-yellow border border-[color-mix(in_srgb,var(--ramp-on-action)_25%,transparent)]"
                      : "bg-smoke",
                  )}
                  aria-hidden="true"
                />
                {syntaxValid ? "Syntax valid · Ready for active profiles" : "Unmatched brackets"}
              </Pill>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const key = codeTab === "css" ? "custom.css" : "custom.js";
                  onChange(key, codeDraft);
                  onNotify(
                    codeTab === "css" ? "Custom CSS saved" : "Custom JavaScript saved",
                  );
                }}
              >
                Save rules
              </Button>
            </div>
          </>
        );
      }

      case "shortcuts":
        return (
          <div className="flex flex-col">
            {SHORTCUTS.map((shortcut) => (
              <div className={SETTING_ROW} key={shortcut.label}>
                <div className="min-w-0">
                  <p className="m-0 text-sm leading-[1.4] font-normal text-ink">
                    {shortcut.label}
                  </p>
                </div>
                <div className="flex items-center justify-end flex-none max-900:justify-start max-900:w-full gap-1 flex-wrap">
                  {shortcut.keys.map((keyName, index) => (
                    <span className="inline-flex items-center gap-1" key={keyName}>
                      {index > 0 && (
                        <span className="text-[13px] text-ash" aria-hidden="true">
                          +
                        </span>
                      )}
                      <Kbd>{keyName}</Kbd>
                    </span>
                  ))}
                </div>
              </div>
            ))}
            <p className={PANEL_NOTE}>
              <Keyboard size={16} aria-hidden="true" />
              <span>
                Global shortcuts work anywhere inside the Antara window outside of text
                fields.
              </span>
            </p>
          </div>
        );

      case "about": {
        const version = appInfo?.version ?? "0.2.0-beta.1";

        return (
          <>
            <div className="flex items-center justify-between flex-wrap gap-3 pt-5">
              <Brand />
              <Pill tone="default">Version {version}</Pill>
            </div>
            <p className="mt-3 mb-0 text-sm leading-normal text-ash max-w-[66ch] wrap-anywhere">
              A lightweight WhatsApp Web client for {appInfo?.platform ?? "your desktop"} built
              with Tauri 2, Rust, and React on the system webview. Inspired by ZapZap.
            </p>
            <div className="mt-3">
              <SettingRow title="App version">
                <span className="text-[13px] leading-normal text-ink text-right max-900:text-left">
                  {version}
                </span>
              </SettingRow>
              <SettingRow title="Platform">
                <span className="text-[13px] leading-normal text-ink text-right max-900:text-left">
                  {appInfo?.platform ?? "-"}
                </span>
              </SettingRow>
              <SettingRow title="Rendering engine">
                <span className="text-[13px] leading-normal text-ink text-right max-900:text-left">
                  {appInfo?.webviewEngine ?? "System webview"}
                </span>
              </SettingRow>
              <SettingRow title="Database schema">
                <span className="text-[13px] leading-normal text-ink text-right max-900:text-left">
                  SQLite · v{appInfo?.schemaVersion ?? "1"}
                </span>
              </SettingRow>
              <SettingRow title="License">
                <span className="text-[13px] leading-normal text-ink text-right max-900:text-left">
                  GPL-3.0-or-later
                </span>
              </SettingRow>
              <SettingRow title="Data directory">
                <span className="max-w-[36ch] font-mono text-xs leading-normal text-ink text-right max-900:text-left wrap-anywhere select-text">
                  {appInfo?.dataDir ?? "-"}
                </span>
              </SettingRow>
              <SettingRow title="Disk usage">
                <span className="text-[13px] leading-normal text-ink text-right max-900:text-left">
                  {storage ? formatBytes(storage.totalBytes) : "—"}
                </span>
              </SettingRow>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-3 mt-5 pt-4 border-t border-hairline">
              <div className="min-w-0">
                <p className="m-0 text-sm leading-[1.4] font-normal text-ink">
                  Reclaim disk space
                </p>
                <p className="mt-1 mb-0 max-w-[52ch] text-[13px] leading-normal text-ash">
                  WebView cache holds re-downloadable assets. Clearing it reloads open
                  accounts but keeps everyone signed in.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap max-900:w-full">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={storageBusy !== null}
                  onClick={() =>
                    void handleClear(
                      "cache",
                      clearWebviewCache,
                      "WebView cache cleared",
                    )
                  }
                >
                  {storageBusy === "cache" ? "Clearing…" : "Clear cache"}
                </Button>
                {storage && storage.legacyBytes > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={storageBusy !== null}
                    onClick={() =>
                      void handleClear(
                        "legacy",
                        clearLegacyData,
                        "Old app data removed",
                      )
                    }
                  >
                    {storageBusy === "legacy"
                      ? "Removing…"
                      : `Remove old data (${formatBytes(storage.legacyBytes)})`}
                  </Button>
                )}
              </div>
            </div>
            <p className={PANEL_NOTE}>
              <Info size={16} aria-hidden="true" />
              <span>
                Zero telemetry build. This beta does not check for updates or send usage
                data.
              </span>
            </p>
          </>
        );
      }
    }
  }

  return (
    <div className="max-w-300 mx-auto">
      <header className="flex items-end justify-between gap-6 mb-6 max-900:flex-wrap max-900:items-start">
        <div className="min-w-0">
          <h1 className="m-0 text-heading-lg font-normal tracking-normal text-ink text-balance wrap-anywhere max-820:text-[32px] max-820:leading-[1.08]">
            Settings
          </h1>
          <p className="mt-3 mb-0 max-w-[66ch] text-body text-ash">
            Manage appearance, notifications, downloads, and privacy for Antara. Changes
            are stored locally on this device.
          </p>
        </div>
      </header>

      <div className="grid grid-cols-[196px_minmax(0,1fr)] gap-6 items-start max-1100:grid-cols-[176px_minmax(0,1fr)] max-1000:grid-cols-1">
        <nav
          className="flex flex-col gap-0.5 max-1000:flex-row max-1000:flex-wrap"
          aria-label="Settings sections"
        >
          {SECTIONS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={cn(
                  "flex items-center gap-2 w-full px-2.5 py-2 border-0 rounded-buttons bg-transparent text-left text-sm leading-[1.4] text-ink transition-[background-color] duration-180 ease-ramp [&_svg]:flex-none max-1000:w-auto max-1000:whitespace-nowrap",
                  active
                    ? "bg-yellow text-on-action hover:bg-yellow"
                    : "hover:bg-paper",
                )}
                aria-current={active ? "true" : undefined}
                onClick={() => setSection(item.id)}
              >
                <Icon size={16} aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <section
          className="bg-paper border border-hairline rounded-cards p-6 min-w-0 max-820:p-5"
          aria-label={head.title}
        >
          <header className="flex items-start justify-between gap-4 pb-4 border-b border-hairline max-820:flex-col max-820:gap-1.5">
            <div>
              <h2 className="m-0 text-heading font-normal text-ink text-balance wrap-anywhere">
                {head.title}
              </h2>
              <p className="mt-1.5 mb-0 text-sm leading-normal text-ash max-w-[66ch] wrap-anywhere">
                {head.description}
              </p>
            </div>
          </header>
          <div>{renderSection()}</div>
        </section>
      </div>
    </div>
  );
}
