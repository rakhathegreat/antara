import type { Account, SettingsMap } from "../types";

export const AVATAR_OPTIONS = [
  { id: "sprout", label: "Sprout" },
  { id: "leaf", label: "Leaf" },
  { id: "briefcase", label: "Work" },
  { id: "home", label: "Home" },
  { id: "heart", label: "Family" },
  { id: "users", label: "Community" },
] as const;

export const DEFAULT_SETTINGS: SettingsMap = {
  "appearance.theme": "system",
  "appearance.whatsappTheme": "system",
  "appearance.sidebarAlwaysVisible": true,
  "appearance.closeToTray": true,
  "appearance.startMinimized": false,
  "appearance.zoom": "100",
  "notifications.enabled": true,
  "notifications.hideNames": false,
  "downloads.mode": "auto",
  "downloads.directory": "~/Downloads/Antara",
  "downloads.rememberSaveAsDirectory": true,
  "language.ui": "en",
  "spellcheck.enabled": true,
  "spellcheck.language": "en",
  "performance.preset": "default",
  "performance.hardwareAcceleration": true,
  "performance.cacheModel": "browser",
  "performance.persistentCookies": true,
  "privacy.proxyEnabled": false,
  "privacy.proxyProtocol": "socks5",
  "privacy.proxyHost": "127.0.0.1",
  "privacy.proxyPort": "1080",
  "privacy.strictProxy": false,
  "privacy.webrtcShield": true,
  "custom.enabled": true,
  "custom.css":
    "/* Compact sidebar chat list (CST-05) */\n#pane-side { min-width: 85px; max-width: 360px; }\n[data-testid=\"chat-list\"] { font-size: 14px; }",
  "custom.js": "// Optional scripts run inside each active WebKitGTK profile",
  "onboarding.completed": false,
};

const seedTime = "2026-12-17T08:00:00.000Z";

export const DEMO_ACCOUNTS: Account[] = [
  {
    id: "1",
    name: "Personal",
    icon: "sprout",
    iconKind: "preset",
    enabled: true,
    dnd: false,
    userAgent: null,
    sortOrder: 1,
    createdAt: seedTime,
    updatedAt: seedTime,
    unread: 3,
  },
  {
    id: "2",
    name: "Work",
    icon: "briefcase",
    iconKind: "preset",
    enabled: true,
    dnd: false,
    userAgent: null,
    sortOrder: 2,
    createdAt: seedTime,
    updatedAt: seedTime,
    unread: 1,
  },
  {
    id: "3",
    name: "Garden Club",
    icon: "leaf",
    iconKind: "preset",
    enabled: true,
    dnd: true,
    userAgent: null,
    sortOrder: 3,
    createdAt: seedTime,
    updatedAt: seedTime,
    unread: 0,
  },
];

export const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["Ctrl", "1..9"], label: "Switch account 1–9" },
  { keys: ["Ctrl", "B"], label: "Toggle sidebar rail" },
  { keys: ["Ctrl", "Alt", "L"], label: "Lock WhatsApp Web" },
  { keys: ["Ctrl", "N"], label: "Add new account" },
  { keys: ["Ctrl", "Shift", "N"], label: "New conversation by number" },
  { keys: ["Ctrl", ","], label: "Open settings" },
  { keys: ["Ctrl", "R"], label: "Reload active account" },
  { keys: ["Ctrl", "Shift", "M"], label: "Toggle Do Not Disturb" },
  { keys: ["Ctrl", "0"], label: "Reset zoom to 100%" },
  { keys: ["Ctrl", "Shift", "H"], label: "Hide window to tray" },
];
