export type Account = {
  id: string;
  name: string;
  icon: string | null;
  iconKind: string;
  enabled: boolean;
  dnd: boolean;
  userAgent: string | null;
  notificationSound: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  unread?: number;
};

export type AccountDraft = {
  name: string;
  icon: string;
  iconKind: string;
  userAgent: string;
};

export type AppInfo = {
  name: string;
  version: string;
  dataDir: string;
  schemaVersion: number;
  platform: string;
  webviewEngine: string;
};

export type SettingsMap = Record<string, unknown>;

export type View = "workspace" | "overview" | "settings";
