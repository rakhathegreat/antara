export const NOTIFICATION_SOUND_OPTIONS = [
  { id: "chime", label: "Chime" },
  { id: "ping", label: "Ping" },
  { id: "drop", label: "Drop" },
] as const;

export type NotificationSoundId = (typeof NOTIFICATION_SOUND_OPTIONS)[number]["id"];

const SOUND_IDS = new Set<string>(NOTIFICATION_SOUND_OPTIONS.map((option) => option.id));

export function isNotificationSoundId(value: unknown): value is NotificationSoundId {
  return typeof value === "string" && SOUND_IDS.has(value);
}

export function notificationSoundLabel(id: NotificationSoundId): string {
  return NOTIFICATION_SOUND_OPTIONS.find((option) => option.id === id)?.label ?? id;
}

const audioCache = new Map<NotificationSoundId, HTMLAudioElement>();

function audioFor(id: NotificationSoundId): HTMLAudioElement {
  let audio = audioCache.get(id);
  if (!audio) {
    audio = new Audio(`/sounds/${id}.ogg`);
    audio.preload = "auto";
    audioCache.set(id, audio);
  }
  return audio;
}

export function primeNotificationSounds(): void {
  for (const option of NOTIFICATION_SOUND_OPTIONS) {
    try {
      audioFor(option.id);
    } catch {
      // Audio may be unavailable; playback is best-effort.
    }
  }
}

export function playNotificationSound(sound: string | null | undefined): void {
  if (!isNotificationSoundId(sound)) return;
  try {
    const audio = audioFor(sound);
    audio.currentTime = 0;
    void audio.play().catch((error) => {
      console.warn("Failed to play notification sound", error);
    });
  } catch (error) {
    console.warn("Failed to play notification sound", error);
  }
}
