import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Account, AccountDraft, AppInfo, SettingsMap, View } from "./types";
import {
  applyWhatsappCustomization,
  createAccount,
  deleteAccount,
  fetchAccounts,
  fetchAppInfo,
  fetchProfileUsage,
  fetchSettings,
  hideToTray,
  listenWhatsappEvents,
  openWhatsappChat,
  reloadWhatsappAccount,
  resetAccountProfile,
  saveSetting,
  syncWhatsappViews,
  updateAccount,
} from "./lib/api";
import type { StageBounds, WhatsappLoadStatus } from "./lib/api";
import { DEFAULT_SETTINGS } from "./lib/presets";
import { playNotificationSound, primeNotificationSounds } from "./lib/sounds";
import { cn } from "./lib/utils";
import { AccountDialog } from "./components/AccountDialog";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { ResetProfileDialog } from "./components/ResetProfileDialog";
import { SendToNumberDialog } from "./components/SendToNumberDialog";
import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { Button, Toast } from "./components/ui";
import { Onboarding } from "./views/Onboarding";
import { OverviewView } from "./views/OverviewView";
import { SettingsView } from "./views/SettingsView";
import { WorkspaceView } from "./views/WorkspaceView";

type DialogState =
  | { type: "add" }
  | { type: "edit"; account: Account }
  | { type: "delete"; account: Account }
  | { type: "reset"; account: Account }
  | { type: "sendToNumber"; account: Account }
  | null;

function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

type ThemeSetting = "light" | "dark" | "system";

// Only these settings change the script evaluated inside WhatsApp webviews.
// Other settings are read when a webview is created or reloaded, so toggling
// them should not re-run customization across every account.
const WHATSAPP_RUNTIME_SETTING_KEYS = new Set([
  "appearance.whatsappTheme",
  "appearance.zoom",
  "custom.enabled",
  "custom.css",
  "custom.js",
  "downloads.rememberSaveAsDirectory",
  "notifications.enabled",
  "notifications.hideNames",
  "performance.hardwareAcceleration",
  "performance.preset",
  "performance.cacheModel",
  "spellcheck.enabled",
  "spellcheck.language",
  "privacy.proxyEnabled",
  "privacy.proxyProtocol",
  "privacy.proxyHost",
  "privacy.proxyPort",
  "privacy.strictProxy",
  "privacy.webrtcShield",
]);

function resolveThemeSetting(value: unknown): ThemeSetting {
  return value === "light" || value === "dark" ? value : "system";
}

function useAppTheme(setting: unknown) {
  useEffect(() => {
    const preference = resolveThemeSetting(setting);
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    function applyTheme() {
      const resolved =
        preference === "system" ? (media.matches ? "dark" : "light") : preference;
      const root = document.documentElement;
      root.dataset.theme = resolved;
      root.style.colorScheme = resolved;
      const canvas = getComputedStyle(root).getPropertyValue("--ramp-bone").trim();
      if (canvas) {
        document.querySelector('meta[name="theme-color"]')?.setAttribute("content", canvas);
      }
    }

    applyTheme();
    if (preference !== "system") return;
    media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [setting]);
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function ShellFrame({
  children,
  canvas = false,
  context,
  showRestoreRail = false,
  onRestoreRail,
}: {
  children: ReactNode;
  canvas?: boolean;
  context?: string;
  showRestoreRail?: boolean;
  onRestoreRail?: () => void;
}) {
  return (
    <div className="grid grid-rows-[38px_minmax(0,1fr)] h-screen overflow-hidden bg-paper">
      <TitleBar
        context={context}
        showRestoreRail={showRestoreRail}
        onRestoreRail={onRestoreRail}
      />
      {canvas ? (
        <div className="flex flex-col min-w-0 min-h-0 mr-2 mb-2 rounded-cards bg-bone overflow-y-auto [&>*]:flex-1 [&>*]:min-h-0">
          {children}
        </div>
      ) : (
        children
      )}
    </div>
  );
}

export default function App() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [settings, setSettings] = useState<SettingsMap>(DEFAULT_SETTINGS);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useAppTheme(settings["appearance.theme"]);

  const [view, setView] = useState<View>("workspace");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [lockedIds, setLockedIds] = useState<Record<string, boolean>>({});
  const [loadStates, setLoadStates] = useState<Record<string, WhatsappLoadStatus>>({});
  const [profileUsage, setProfileUsage] = useState<Record<string, number>>({});
  const [stageBounds, setStageBounds] = useState<StageBounds | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const [viewSyncEpoch, setViewSyncEpoch] = useState(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingChatRef = useRef<{
    account: Account;
    phone: string;
    message: string | null;
  } | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const refreshProfileUsage = useCallback(async () => {
    try {
      const usage = await fetchProfileUsage();
      setProfileUsage(
        Object.fromEntries(usage.map((item) => [item.id, item.bytes])),
      );
    } catch (error) {
      console.error("Failed to read profile usage", error);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [loadedAccounts, loadedSettings, info] = await Promise.all([
        fetchAccounts(),
        fetchSettings(),
        fetchAppInfo(),
      ]);
      const normalized = loadedAccounts.map((account) => ({
        ...account,
        unread: account.unread ?? 0,
      }));
      setAccounts(normalized);
      setSettings(loadedSettings);
      setAppInfo(info);
      setActiveId((previous) => {
        if (previous && normalized.some((account) => account.id === previous)) {
          return previous;
        }
        return normalized[0]?.id ?? null;
      });
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    primeNotificationSounds();
  }, []);

  useEffect(() => {
    if (loading || view !== "overview" || accounts.length === 0) return;
    void refreshProfileUsage();
  }, [loading, view, accounts.length, refreshProfileUsage]);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    void listenWhatsappEvents({
      onUnread: (id, unread) => {
        setAccounts((previous) =>
          previous.map((item) => (item.id === id ? { ...item, unread } : item)),
        );
      },
      onLoad: (id, status) => {
        setLoadStates((previous) => ({ ...previous, [id]: status }));
      },
      onDownload: (info) => {
        if (info.status === "started") {
          showToast(`Downloading ${info.filename}…`);
        } else if (info.status === "finished") {
          showToast(
            info.success === false
              ? `Download failed: ${info.filename}`
              : `Downloaded ${info.filename}`,
          );
        }
      },
      onOpenSettings: () => {
        setView("settings");
      },
      onNotificationSound: ({ sound }) => {
        playNotificationSound(sound);
      },
    }).then((unsub) => {
      dispose = unsub;
    });
    return () => {
      dispose?.();
    };
  }, [showToast]);

  const handleSettingChange = useCallback(
    (key: string, value: unknown) => {
      const previousValue = settingsRef.current[key];
      setSettings((previous) => ({ ...previous, [key]: value }));
      saveSetting(key, value)
        .then(() => {
          if (
            key === "performance.persistentCookies" ||
            key === "performance.keepAccountsLoaded"
          ) {
            // Both change how account webviews are materialized (fresh web
            // context vs eviction), so ask the view sync effect to re-evaluate.
            setViewSyncEpoch((value) => value + 1);
          }
          return WHATSAPP_RUNTIME_SETTING_KEYS.has(key)
            ? applyWhatsappCustomization()
            : undefined;
        })
        .catch((error) => {
          console.error("Failed to save setting", key, error);
          setSettings((previous) => ({ ...previous, [key]: previousValue }));
          showToast("Failed to save setting");
        });
    },
    [showToast],
  );

  async function handleCreate(draft: AccountDraft): Promise<void> {
    const completesOnboarding =
      accounts.length === 0 && settings["onboarding.completed"] !== true;
    const created = await createAccount(draft);
    const withUnread: Account = { ...created, unread: created.unread ?? 0 };
    setAccounts((previous) => [...previous, withUnread]);
    setActiveId(created.id);
    setView("workspace");
    if (completesOnboarding) {
      handleSettingChange("onboarding.completed", true);
      setPendingFocus("[data-account-active='true']");
    }
    showToast("Account added");
  }

  async function handleEditSubmit(draft: AccountDraft): Promise<void> {
    if (dialog?.type !== "edit") return;
    const target = dialog.account;
    const saved = await updateAccount({
      ...target,
      name: draft.name,
      icon: draft.icon,
      iconKind: draft.iconKind,
      userAgent: draft.userAgent || null,
    });
    setAccounts((previous) =>
      previous.map((account) =>
        account.id === saved.id
          ? { ...saved, unread: account.unread ?? 0 }
          : account,
      ),
    );
    setDialog(null);
    showToast("Account updated");
  }

  const quickUpdate = useCallback(
    async (account: Account, patch: Partial<Account>): Promise<void> => {
      const optimistic: Account = { ...account, ...patch };
      setAccounts((previous) =>
        previous.map((item) => (item.id === optimistic.id ? optimistic : item)),
      );
      try {
        const saved = await updateAccount(optimistic);
        setAccounts((previous) =>
          previous.map((item) =>
            item.id === saved.id ? { ...saved, unread: item.unread ?? 0 } : item,
          ),
        );
        if (patch.dnd !== undefined) {
          // DND lives in the webview runtime patch; re-apply it now that view
          // sync no longer evaluates every account on each state change.
          void applyWhatsappCustomization().catch((error) => {
            console.error("Failed to apply Do Not Disturb state", error);
          });
          showToast(saved.dnd ? "Do Not Disturb on" : "Notifications enabled");
        } else if (patch.enabled !== undefined) {
          showToast(saved.enabled ? "Account enabled" : "Account disabled");
        } else {
          showToast("Changes saved");
        }
      } catch (error) {
        console.error("Failed to update account", error);
        setAccounts((previous) =>
          previous.map((item) => (item.id === account.id ? account : item)),
        );
        showToast("Failed to save account changes");
      }
    },
    [showToast],
  );

  async function handleDelete(account: Account): Promise<void> {
    await deleteAccount(account.id);
    const remaining = accounts.filter((item) => item.id !== account.id);
    setAccounts(remaining);
    if (activeId === account.id) {
      setActiveId(remaining[0]?.id ?? null);
      if (remaining.length === 0) setView("overview");
    }
    setDialog(null);
    showToast("Account deleted");
  }

  async function handleResetProfile(account: Account): Promise<void> {
    try {
      await resetAccountProfile(account.id);
      setDialog(null);
      showToast(`Local data for ${account.name} cleared`);
      await refreshProfileUsage();
      // The next view sync rebuilds a fresh webview for the active account.
      setViewSyncEpoch((value) => value + 1);
    } catch (error) {
      console.error("Failed to reset account profile", error);
      showToast("Failed to reset account data");
    }
  }

  function handleSelectAccount(id: string) {
    setActiveId(id);
    setView("workspace");
  }

  function handleSkipOnboarding() {
    handleSettingChange("onboarding.completed", true);
    setOnboardingDismissed(true);
    setView("overview");
    setPendingFocus("[data-focus-primary]");
    showToast("You can add an account anytime from Overview");
  }

  const activeAccount = accounts.find((account) => account.id === activeId) ?? null;
  const activeLocked = Boolean(activeAccount && lockedIds[activeAccount.id]);
  // Prefer the account the user is looking at, but fall back to any enabled
  // account so the compose action still works from the Overview page.
  const composeAccount =
    activeAccount?.enabled === true
      ? activeAccount
      : (accounts.find((account) => account.enabled) ?? null);
  // Changes only when an account is added/removed/enabled/disabled, so unread
  // counter updates never re-trigger the webview sync IPC.
  const enabledSignature = accounts
    .filter((account) => account.enabled)
    .map((account) => account.id)
    .join("|");

  const showOnboarding =
    accounts.length === 0 &&
    settings["onboarding.completed"] !== true &&
    !onboardingDismissed;

  // Onboarding actions unmount their own triggers; hand focus to a stable
  // control in the destination view once it has rendered.
  useEffect(() => {
    if (!pendingFocus || loading || loadError || showOnboarding) return;
    const frame = window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(pendingFocus)?.focus();
      setPendingFocus(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pendingFocus, loading, loadError, showOnboarding, view, accounts]);

  const openCompose = useCallback(() => {
    if (!composeAccount) {
      showToast("Add or enable an account to start a conversation");
      return;
    }
    if (activeAccount?.id !== composeAccount.id) {
      setActiveId(composeAccount.id);
      setView("workspace");
    }
    setDialog({ type: "sendToNumber", account: composeAccount });
  }, [activeAccount?.id, composeAccount, showToast]);

  useEffect(() => {
    if (loading || loadError || showOnboarding) return;
    const isWorkspaceVisible =
      view === "workspace" &&
      dialog === null &&
      Boolean(activeAccount?.enabled) &&
      !activeLocked &&
      stageBounds !== null;

    const openPendingChat = () => {
      const pending = pendingChatRef.current;
      if (!pending) return;
      pendingChatRef.current = null;
      void openWhatsappChat(pending.account.id, pending.phone, pending.message)
        .then(() => {
          showToast(`Opening chat ${pending.phone} on ${pending.account.name}`);
        })
        .catch((error) => {
          showToast(errorMessage(error));
        });
    };

    void syncWhatsappViews({
      activeId: activeAccount?.id ?? null,
      visible: isWorkspaceVisible,
      bounds: stageBounds,
    })
      .then(openPendingChat, (error) => {
        console.error("Failed to sync WhatsApp views", error);
        openPendingChat();
      });
  }, [
    loading,
    loadError,
    showOnboarding,
    view,
    dialog,
    activeAccount?.id,
    activeAccount?.enabled,
    activeLocked,
    enabledSignature,
    viewSyncEpoch,
    stageBounds,
    showToast,
  ]);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (dialog !== null) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      if (isEditableElement(event.target)) return;

      const key = event.key.toLowerCase();

      if (key >= "1" && key <= "9" && !event.shiftKey && !event.altKey) {
        const idx = Number.parseInt(key, 10) - 1;
        const target = accounts[idx];
        if (target) {
          event.preventDefault();
          setActiveId(target.id);
          setView("workspace");
        }
        return;
      }

      if (key === "n" && event.shiftKey && !event.altKey) {
        event.preventDefault();
        openCompose();
        return;
      }

      if (key === "n" && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        setDialog({ type: "add" });
        return;
      }

      if (event.key === "," && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        setView("settings");
        return;
      }

      if (key === "b" && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        const next = !(settings["appearance.sidebarAlwaysVisible"] !== false);
        handleSettingChange("appearance.sidebarAlwaysVisible", next);
        return;
      }

      if (key === "0" && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        handleSettingChange("appearance.zoom", "100");
        showToast("Zoom reset to 100%");
        return;
      }

      if (key === "m" && event.shiftKey && !event.altKey && activeAccount) {
        event.preventDefault();
        void quickUpdate(activeAccount, { dnd: !activeAccount.dnd });
        return;
      }

      if (key === "l" && event.altKey && !event.shiftKey && activeAccount?.enabled) {
        event.preventDefault();
        setLockedIds((previous) => ({
          ...previous,
          [activeAccount.id]: !previous[activeAccount.id],
        }));
        return;
      }

      if (key === "r" && !event.shiftKey && !event.altKey && activeAccount?.enabled) {
        event.preventDefault();
        void reloadWhatsappAccount(activeAccount.id);
        showToast(`Reloading ${activeAccount.name}`);
        return;
      }

      if (key === "h" && event.shiftKey && !event.altKey) {
        event.preventDefault();
        void hideToTray();
      }
    }

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [accounts, activeAccount, dialog, handleSettingChange, openCompose, quickUpdate, settings, showToast]);

  if (loading) {
    return (
      <ShellFrame canvas>
        <div className="grid place-items-center p-6 bg-bone" role="status" aria-live="polite">
          <div className="flex flex-col items-center gap-2">
            <p className="text-heading-lg text-ink">Antara</p>
            <p className="text-sm text-ash">Preparing your chat space...</p>
          </div>
        </div>
      </ShellFrame>
    );
  }

  if (loadError) {
    return (
      <ShellFrame canvas>
        <div className="grid place-items-center p-6 bg-bone" role="alert">
          <div className="w-[min(480px,100%)] p-8 flex flex-col items-start gap-4 bg-paper border border-hairline rounded-cards [&>p]:m-0">
            <h1 className="m-0 text-heading font-normal text-ink text-balance [overflow-wrap:anywhere]">
              Antara data couldn&apos;t be loaded
            </h1>
            <p className="mt-1.5 mb-0 text-sm leading-[1.5] text-ash max-w-[66ch] [overflow-wrap:anywhere]">
              {loadError}
            </p>
            <Button variant="primary" onClick={() => void loadAll()}>
              Try again
            </Button>
          </div>
        </div>
      </ShellFrame>
    );
  }

  if (showOnboarding) {
    return (
      <ShellFrame canvas>
        <Onboarding
          onCreate={handleCreate}
          onSkip={handleSkipOnboarding}
          theme={String(settings["appearance.theme"] ?? "system")}
          onThemeChange={(next) => handleSettingChange("appearance.theme", next)}
        />
      </ShellFrame>
    );
  }

  const hideSidebar =
    view === "workspace" && settings["appearance.sidebarAlwaysVisible"] === false;
  const titleContext =
    view === "workspace"
      ? (activeAccount?.name ?? "Workspace")
      : view === "overview"
        ? "Overview"
        : "Settings";

  return (
    <ShellFrame
      context={titleContext}
      showRestoreRail={hideSidebar}
      onRestoreRail={() =>
        handleSettingChange("appearance.sidebarAlwaysVisible", true)
      }
    >
      <div
        className={cn(
          "grid grid-cols-[56px_minmax(0,1fr)] h-full min-h-0 pr-2 pb-2 overflow-hidden bg-paper",
          hideSidebar && "grid-cols-[minmax(0,1fr)] pl-2",
        )}
      >
        {!hideSidebar && (
          <Sidebar
          accounts={accounts}
          activeId={activeId}
          view={view}
          version={appInfo?.version ?? "0.2.0-beta.1"}
          onSelectAccount={handleSelectAccount}
          onNavigate={(target) => setView(target)}
          onAddAccount={() => setDialog({ type: "add" })}
          onCompose={openCompose}
          canCompose={composeAccount !== null}
        />
      )}

      <main
        className={cn(
          "min-w-0 min-h-0 h-full overflow-y-auto rounded-cards bg-bone",
          view === "workspace"
            ? "relative p-0 overflow-hidden"
            : "pt-8 px-10 pb-12 max-1100:pt-7 max-1100:px-7 max-1100:pb-10 max-820:pt-6 max-820:px-5 max-820:pb-8",
        )}
      >
        {view === "workspace" && (
          <WorkspaceView
            account={activeAccount}
            accounts={accounts}
            isLocked={activeLocked}
            dialogOpen={dialog !== null}
            loadStatus={activeAccount ? loadStates[activeAccount.id] : undefined}
            onStageBoundsChange={setStageBounds}
            onAdd={() => setDialog({ type: "add" })}
            onReload={(account) => {
              void reloadWhatsappAccount(account.id);
              showToast(`Reloading ${account.name}`);
            }}
            onToggleLock={() => {
              if (!activeAccount) return;
              setLockedIds((previous) => ({
                ...previous,
                [activeAccount.id]: !previous[activeAccount.id],
              }));
            }}
            onEnable={(account) => void quickUpdate(account, { enabled: true })}
            onSelectAccount={handleSelectAccount}
          />
        )}
        {view === "overview" && (
          <OverviewView
            accounts={accounts}
            profileUsage={profileUsage}
            onOpen={handleSelectAccount}
            onEdit={(account) => setDialog({ type: "edit", account })}
            onDelete={(account) => setDialog({ type: "delete", account })}
            onResetProfile={(account) => setDialog({ type: "reset", account })}
            onToggleDnd={(account) => void quickUpdate(account, { dnd: !account.dnd })}
            onToggleEnabled={(account) =>
              void quickUpdate(account, { enabled: !account.enabled })
            }
            onAdd={() => setDialog({ type: "add" })}
          />
        )}
        {view === "settings" && (
          <SettingsView
            settings={settings}
            accounts={accounts}
            onChange={handleSettingChange}
            onAccountSoundChange={(account, sound) =>
              quickUpdate(account, { notificationSound: sound })
            }
            onNotify={showToast}
            appInfo={appInfo}
          />
        )}
      </main>

      {dialog?.type === "add" && (
        <AccountDialog
          mode="add"
          onClose={() => setDialog(null)}
          onSubmit={async (draft) => {
            await handleCreate(draft);
            setDialog(null);
          }}
        />
      )}
      {dialog?.type === "edit" && (
        <AccountDialog
          mode="edit"
          account={dialog.account}
          onClose={() => setDialog(null)}
          onSubmit={handleEditSubmit}
        />
      )}
      {dialog?.type === "delete" && (
        <ConfirmDialog
          account={dialog.account}
          onClose={() => setDialog(null)}
          onConfirm={() => handleDelete(dialog.account)}
        />
      )}
      {dialog?.type === "reset" && (
        <ResetProfileDialog
          account={dialog.account}
          profileBytes={profileUsage[dialog.account.id] ?? null}
          onClose={() => setDialog(null)}
          onConfirm={() => handleResetProfile(dialog.account)}
        />
      )}
      {dialog?.type === "sendToNumber" && (
        <SendToNumberDialog
          accountName={dialog.account.name}
          onClose={() => setDialog(null)}
          onSend={(normalizedNumber, message) => {
            pendingChatRef.current = {
              account: dialog.account,
              phone: normalizedNumber,
              message,
            };
            setDialog(null);
          }}
        />
      )}

      <Toast message={toast} />
      </div>
    </ShellFrame>
  );
}
