import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Account, AccountDraft, AppInfo, SettingsMap } from "../types";
import { DEFAULT_SETTINGS, DEMO_ACCOUNTS } from "./presets";
import { isNotificationSoundId } from "./sounds";

export type StageBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type SyncViewsInput = {
  activeId: string | null;
  visible: boolean;
  bounds: StageBounds | null;
};

export type WhatsappLoadStatus = "loading" | "ready";

export type WhatsappDownloadInfo = {
  id: string;
  status: "started" | "finished";
  filename: string;
  path: string | null;
  success: boolean | null;
};

const LS_ACCOUNTS = "antara.accounts";
const LS_SETTINGS = "antara.settings";
const LEGACY_LS_ACCOUNTS = "ditto.accounts";
const LEGACY_LS_SETTINGS = "ditto.settings";

export const TAURI_RUNTIME = isTauri();

function readLocalRaw(key: string, legacyKey?: string): string | null {
  try {
    const current = localStorage.getItem(key);
    if (current !== null) return current;
    if (!legacyKey) return null;
    const legacy = localStorage.getItem(legacyKey);
    if (legacy !== null) {
      localStorage.setItem(key, legacy);
    }
    return legacy;
  } catch {
    return null;
  }
}

function readLocal<T>(key: string, fallback: T, legacyKey?: string): T {
  try {
    const raw = readLocalRaw(key, legacyKey);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be unavailable (private mode/quota); the UI keeps in-memory state.
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function normalizeStoredAccount(raw: unknown): Account | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const rawId = value.id;
  const id =
    typeof rawId === "string" && rawId.trim()
      ? rawId.trim()
      : typeof rawId === "number" && Number.isFinite(rawId)
        ? String(rawId)
        : null;
  const name = typeof value.name === "string" ? value.name.trim() : "";
  if (!id || !name) return null;
  const ts = nowIso();
  const unread = value.unread;
  return {
    id,
    // Match the backend's 80-character limit without splitting surrogate pairs.
    name: Array.from(name).slice(0, 80).join(""),
    icon: typeof value.icon === "string" ? value.icon : null,
    iconKind:
      typeof value.iconKind === "string" && value.iconKind.trim()
        ? value.iconKind.trim()
        : "preset",
    enabled: value.enabled !== false,
    dnd: value.dnd === true,
    userAgent:
      typeof value.userAgent === "string" && value.userAgent ? value.userAgent : null,
    notificationSound: isNotificationSoundId(value.notificationSound)
      ? value.notificationSound
      : null,
    sortOrder:
      typeof value.sortOrder === "number" && Number.isFinite(value.sortOrder)
        ? value.sortOrder
        : 0,
    createdAt: typeof value.createdAt === "string" ? value.createdAt : ts,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : ts,
    unread:
      typeof unread === "number" && Number.isFinite(unread) && unread > 0
        ? Math.floor(unread)
        : 0,
  };
}

function readLocalAccounts(): Account[] {
  const raw = readLocalRaw(LS_ACCOUNTS, LEGACY_LS_ACCOUNTS);
  if (raw === null) {
    // Browser preview only: seed synthetic accounts on first load.
    writeLocal(LS_ACCOUNTS, DEMO_ACCOUNTS);
    return DEMO_ACCOUNTS;
  }
  const parsed: unknown = readLocal<unknown>(LS_ACCOUNTS, [], LEGACY_LS_ACCOUNTS);
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const accounts: Account[] = [];
  for (const entry of parsed) {
    const account = normalizeStoredAccount(entry);
    if (!account || seen.has(account.id)) continue;
    seen.add(account.id);
    accounts.push(account);
  }
  return accounts;
}

export async function fetchAppInfo(): Promise<AppInfo> {
  if (TAURI_RUNTIME) {
    return invoke<AppInfo>("get_app_info");
  }
  return {
    name: "Antara",
    version: "0.2.0-beta.1",
    dataDir: "Browser preview mode (localStorage)",
    schemaVersion: 2,
    platform: "Browser preview",
    webviewEngine: "Browser preview",
  };
}

export async function fetchAccounts(): Promise<Account[]> {
  if (TAURI_RUNTIME) {
    return invoke<Account[]>("list_accounts");
  }
  return readLocalAccounts();
}

export async function createAccount(draft: AccountDraft): Promise<Account> {
  if (TAURI_RUNTIME) {
    return invoke<Account>("create_account", {
      input: {
        name: draft.name,
        icon: draft.icon,
        iconKind: draft.iconKind,
        userAgent: draft.userAgent || null,
      },
    });
  }

  const accounts = readLocalAccounts();
  const nextId = String(
    Math.max(0, ...accounts.map((a) => Number.parseInt(a.id, 10) || 0)) + 1,
  );
  const ts = nowIso();
  const account: Account = {
    id: nextId,
    name: draft.name.trim(),
    icon: draft.icon,
    iconKind: draft.iconKind || "preset",
    enabled: true,
    dnd: false,
    userAgent: draft.userAgent || null,
    notificationSound: null,
    sortOrder: Math.max(0, ...accounts.map((a) => a.sortOrder), 0) + 1,
    createdAt: ts,
    updatedAt: ts,
    unread: 0,
  };
  writeLocal(LS_ACCOUNTS, [...accounts, account]);
  return account;
}

export async function updateAccount(account: Account): Promise<Account> {
  if (TAURI_RUNTIME) {
    return invoke<Account>("update_account", {
      input: {
        id: account.id,
        name: account.name,
        icon: account.icon,
        iconKind: account.iconKind,
        enabled: account.enabled,
        dnd: account.dnd,
        userAgent: account.userAgent,
        notificationSound: account.notificationSound,
      },
    });
  }

  const accounts = readLocalAccounts();
  const saved: Account = { ...account, updatedAt: nowIso() };
  writeLocal(
    LS_ACCOUNTS,
    accounts.map((a) => (a.id === account.id ? saved : a)),
  );
  return saved;
}

export async function deleteAccount(id: string): Promise<void> {
  if (TAURI_RUNTIME) {
    await invoke("delete_account", { id });
    return;
  }
  const accounts = readLocalAccounts();
  writeLocal(
    LS_ACCOUNTS,
    accounts.filter((a) => a.id !== id),
  );
}

export async function fetchSettings(): Promise<SettingsMap> {
  if (TAURI_RUNTIME) {
    const raw = await invoke<Record<string, string>>("get_settings");
    const parsed: SettingsMap = { ...DEFAULT_SETTINGS };
    for (const [key, value] of Object.entries(raw)) {
      try {
        parsed[key] = JSON.parse(value);
      } catch {
        parsed[key] = value;
      }
    }
    return parsed;
  }

  const stored = readLocal<SettingsMap>(LS_SETTINGS, {}, LEGACY_LS_SETTINGS);
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
    return { ...DEFAULT_SETTINGS };
  }
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function saveSetting(key: string, value: unknown): Promise<void> {
  if (TAURI_RUNTIME) {
    await invoke("set_setting", { key, value: JSON.stringify(value) });
    return;
  }
  const stored = readLocal<SettingsMap>(LS_SETTINGS, {}, LEGACY_LS_SETTINGS);
  stored[key] = value;
  writeLocal(LS_SETTINGS, stored);
}

export async function syncWhatsappViews(input: SyncViewsInput): Promise<void> {
  if (!TAURI_RUNTIME) return;
  await invoke("sync_whatsapp_views", { input });
}

export async function reloadWhatsappAccount(id: string): Promise<void> {
  if (!TAURI_RUNTIME) return;
  await invoke("reload_whatsapp_account", { id });
}

export async function openWhatsappChat(
  id: string,
  phone: string,
  message?: string | null,
): Promise<void> {
  const text = message?.trim() ? message.trim() : null;
  if (TAURI_RUNTIME) {
    await invoke("open_whatsapp_chat", { id, phone, message: text });
    return;
  }
  const digits = phone.replace(/\D/g, "");
  if (digits.length >= 7) {
    const query = text ? `?text=${encodeURIComponent(text)}` : "";
    window.open(
      `https://wa.me/${digits}${query}`,
      "_blank",
      "noopener,noreferrer",
    );
  }
}

export async function applyWhatsappCustomization(): Promise<void> {
  if (!TAURI_RUNTIME) return;
  await invoke("apply_whatsapp_customization");
}

export async function hideToTray(): Promise<void> {
  if (!TAURI_RUNTIME) return;
  await invoke("hide_main_window");
}

export type ProfileUsage = { id: string; bytes: number };

export type StorageUsage = {
  dataDir: string;
  totalBytes: number;
  cacheBytes: number;
  logBytes: number;
  legacyBytes: number;
  profiles: ProfileUsage[];
};

export async function fetchStorageUsage(): Promise<StorageUsage> {
  if (!TAURI_RUNTIME) {
    return {
      dataDir: "Browser preview mode (localStorage)",
      totalBytes: 0,
      cacheBytes: 0,
      logBytes: 0,
      legacyBytes: 0,
      profiles: [],
    };
  }
  return invoke<StorageUsage>("get_storage_usage");
}

export async function clearLegacyData(): Promise<number> {
  if (!TAURI_RUNTIME) return 0;
  return invoke<number>("clear_legacy_data");
}

export async function clearWebviewCache(): Promise<number> {
  if (!TAURI_RUNTIME) return 0;
  return invoke<number>("clear_webview_cache");
}

export async function fetchProfileUsage(): Promise<ProfileUsage[]> {
  if (!TAURI_RUNTIME) return [];
  return invoke<ProfileUsage[]>("get_profile_usage");
}

export async function resetAccountProfile(id: string): Promise<number> {
  if (!TAURI_RUNTIME) return 0;
  return invoke<number>("reset_account_profile", { id });
}

export async function openExternalUrl(url: string): Promise<void> {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") {
    throw new Error("Only HTTPS links can be opened");
  }
  if (TAURI_RUNTIME) {
    await invoke("open_external_url", { url: parsed.toString() });
    return;
  }
  window.open(parsed.toString(), "_blank", "noopener,noreferrer");
}

export type NotificationSoundEvent = {
  accountId: string;
  sound: string;
};

export async function listenWhatsappEvents(handlers: {
  onUnread?: (id: string, unread: number) => void;
  onLoad?: (id: string, status: WhatsappLoadStatus, url: string) => void;
  onDownload?: (info: WhatsappDownloadInfo) => void;
  onOpenSettings?: () => void;
  onNotificationSound?: (event: NotificationSoundEvent) => void;
}): Promise<() => void> {
  if (!TAURI_RUNTIME) return () => {};

  const unsubs = await Promise.all([
    listen<{ id: string; unread: number }>("wa://unread", (event) => {
      handlers.onUnread?.(event.payload.id, event.payload.unread);
    }),
    listen<{ id: string; status: WhatsappLoadStatus; url: string }>("wa://load", (event) => {
      handlers.onLoad?.(event.payload.id, event.payload.status, event.payload.url);
    }),
    listen<WhatsappDownloadInfo>("wa://download", (event) => {
      handlers.onDownload?.(event.payload);
    }),
    listen("antara://open-settings", () => {
      handlers.onOpenSettings?.();
    }),
    listen<NotificationSoundEvent>("antara://notification-sound", (event) => {
      handlers.onNotificationSound?.(event.payload);
    }),
  ]);

  return () => {
    for (const unsub of unsubs) unsub();
  };
}
