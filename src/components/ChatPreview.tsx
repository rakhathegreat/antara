import { useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  CheckCheck,
  FileText,
  MoreVertical,
  Paperclip,
  Phone,
  Search,
  Send,
  Smile,
  Video,
} from "lucide-react";
import { cn } from "../lib/utils";
import { Avatar } from "./Avatar";

type PreviewMessage = {
  id: string;
  direction: "in" | "out";
  text: string;
  time: string;
  file?: { name: string; meta: string };
};

type PreviewThread = {
  id: string;
  name: string;
  status: string;
  time: string;
  icon: string;
  unread?: number;
  messages: PreviewMessage[];
};

const INITIAL_THREADS: PreviewThread[] = [
  {
    id: "nadia",
    name: "Nadia Rahman",
    status: "Online · Synthetic preview",
    time: "19:28",
    icon: "heart",
    unread: 2,
    messages: [
      {
        id: "m1",
        direction: "in",
        text: "Did you compare idle RAM with three active WebKitGTK sessions?",
        time: "19:24",
      },
      {
        id: "m2",
        direction: "out",
        text: "Yes — each account runs isolated cookies, notifications, and custom CSS.",
        time: "19:26",
      },
      {
        id: "m3",
        direction: "in",
        text: "Release notes PDF uploaded.",
        time: "19:28",
        file: {
          name: "antara-1.0-release-notes.pdf",
          meta: "PDF · 1.2 MB · 19:28",
        },
      },
    ],
  },
  {
    id: "rizky",
    name: "Rizky Pratama",
    status: "Last seen today · Synthetic preview",
    time: "18:40",
    icon: "briefcase",
    messages: [
      {
        id: "r1",
        direction: "in",
        text: "Flatpak build looks light on Wayland too.",
        time: "18:40",
      },
    ],
  },
  {
    id: "family",
    name: "Family Group",
    status: "4 members · Synthetic preview",
    time: "Yesterday",
    icon: "home",
    messages: [
      {
        id: "f1",
        direction: "in",
        text: "Dinner at 7 PM tonight",
        time: "Yesterday",
      },
    ],
  },
];

const BUBBLE_BASE =
  "select-text flex flex-col gap-[3px] max-w-[82%] px-[11px] py-2 rounded-wash text-[13px] leading-[1.45] [&_span]:inline-flex [&_span]:items-center [&_span]:self-end [&_span]:gap-[3px] [&_span]:text-[10px] [&_span]:leading-[1.3] [&_span]:tabular-nums";

/**
 * Interactive synthetic preview for browser environments where cross-origin
 * framing prevents embedding web.whatsapp.com. In Tauri desktop runtime the
 * real WebKitGTK child webview overlays this surface directly.
 */
export function ChatPreview({
  full = false,
  className,
}: {
  full?: boolean;
  className?: string;
}) {
  const [threads, setThreads] = useState<PreviewThread[]>(INITIAL_THREADS);
  const [activeThreadId, setActiveThreadId] = useState("nadia");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const messagesRef = useRef<HTMLDivElement>(null);

  const filtered = threads.filter((thread) =>
    thread.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const activeThread =
    threads.find((thread) => thread.id === activeThreadId) ?? threads[0];

  const messageCount = activeThread?.messages.length ?? 0;

  // Layout effect so the jump to the newest message happens before paint.
  useLayoutEffect(() => {
    const node = messagesRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [activeThreadId, messageCount]);

  function selectThread(id: string) {
    setActiveThreadId(id);
    setThreads((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, unread: undefined } : item,
      ),
    );
  }

  function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const now = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    setThreads((previous) =>
      previous.map((item) =>
        item.id === activeThread.id
          ? {
              ...item,
              time: now,
              messages: [
                ...item.messages,
                {
                  id: `msg-${Date.now()}`,
                  direction: "out",
                  text,
                  time: now,
                },
              ],
            }
          : item,
      ),
    );
    setDraft("");
  }

  return (
    <div
      className={cn(
        "bg-paper border border-hairline rounded-wash overflow-hidden",
        full && "w-full h-full border-0 rounded-none",
        className,
      )}
      aria-label="WhatsApp Web interface preview"
    >
      <div
        className={cn(
          "grid min-h-[396px] max-h-[440px]",
          full
            ? "grid-cols-[300px_minmax(0,1fr)] h-full min-h-0 max-h-none"
            : "grid-cols-[208px_minmax(0,1fr)] max-1000:grid-cols-[176px_minmax(0,1fr)] max-820:grid-cols-[160px_minmax(0,1fr)]",
        )}
      >
        <aside className="flex flex-col gap-3 min-w-0 min-h-0 overflow-hidden px-3 py-4 bg-bone border-r border-hairline max-1000:px-2.5 max-1000:py-3">
          <div className="flex items-center gap-1.5 px-2.5 py-[7px] border border-hairline rounded-inputs bg-paper text-xs leading-[1.4] text-ash focus-within:border-ink focus-within:shadow-[0_0_0_1px_var(--ramp-ink)] [&_svg]:flex-none">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              className="flex-1 min-w-0 min-h-6 border-0 p-0 bg-transparent text-ink text-xs leading-[1.4] focus:outline-none placeholder:text-ash placeholder:opacity-100"
              aria-label="Search conversations"
              placeholder="Search conversations"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          {filtered.length === 0 ? (
            <p
              className="mt-1 mx-0 mb-0 p-2 text-xs leading-[1.5] text-ash [overflow-wrap:anywhere]"
              role="status"
            >
              No conversations match “{search.trim()}”.
            </p>
          ) : null}
          <ul className="list-none m-0 p-0 flex flex-col gap-0.5 flex-1 min-h-0 overflow-y-auto">
            {filtered.map((chat) => {
              const selected = chat.id === activeThread.id;
              const lastMsg = chat.messages[chat.messages.length - 1];
              return (
                <li key={chat.id}>
                  <button
                    type="button"
                    className={cn(
                      "flex items-center gap-2 w-full min-w-0 px-2 py-[7px] border-0 bg-transparent text-left rounded-inputs transition-[background-color] duration-[180ms] ease-ramp",
                      selected
                        ? "bg-paper"
                        : "hover:bg-paper hover:opacity-90",
                    )}
                    aria-current={selected ? "true" : undefined}
                    onClick={() => selectThread(chat.id)}
                  >
                    <Avatar
                      icon={chat.icon}
                      size="sm"
                      active={selected}
                      className="w-[30px] h-[30px] rounded-inputs"
                    />
                    <span className="flex flex-col flex-1 gap-0.5 min-w-0">
                      <span className="flex items-center justify-between gap-1.5 min-w-0">
                        <span className="text-[13px] leading-[1.3] text-ink whitespace-nowrap overflow-hidden text-ellipsis">
                          {chat.name}
                        </span>
                        <span className="flex-none text-[10px] leading-[1.4] text-ash tabular-nums">
                          {chat.time}
                        </span>
                      </span>
                      <span className="flex items-center justify-between gap-1.5 min-w-0">
                        <span className="text-xs leading-[1.4] text-ash whitespace-nowrap overflow-hidden text-ellipsis">
                          {lastMsg?.text ?? ""}
                        </span>
                        {chat.unread && !selected ? (
                          <span
                            className="flex-none grid place-items-center min-w-[18px] h-[18px] px-[5px] rounded-tags bg-yellow text-on-action text-[10px] leading-none tabular-nums"
                            aria-label={`${chat.unread} unread`}
                          >
                            {chat.unread}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <section className="flex flex-col min-w-0 min-h-0 overflow-hidden bg-paper">
          <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-hairline">
            <div className="flex items-center gap-2 min-w-0">
              <Avatar
                icon={activeThread.icon}
                size="sm"
                className="w-[30px] h-[30px] rounded-inputs"
              />
              <div className="flex flex-col leading-[1.25] min-w-0">
                <span className="text-sm leading-[1.25] text-ink">{activeThread.name}</span>
                <span className="text-[10px] leading-[1.5] text-ash tracking-[0.05em] uppercase">
                  {activeThread.status}
                </span>
              </div>
            </div>
            <div
              className="flex items-center gap-2.5 text-ash max-820:gap-1.5"
              aria-hidden="true"
            >
              <Phone size={15} />
              <Video size={15} />
              <MoreVertical size={15} />
            </div>
          </header>

          <div
            className="flex-1 flex flex-col gap-2 min-h-0 overflow-y-auto px-4 py-[14px] bg-paper"
            ref={messagesRef}
          >
            {activeThread.messages.map((message) =>
              message.file ? (
                <div
                  className={cn(
                    BUBBLE_BASE,
                    "self-start bg-bone text-ink rounded-bl-tags [&_span]:text-ash",
                    "px-3 py-2.5 [&_span:last-child]:self-start [&_span:last-child]:text-[11px] [&_span:last-child]:leading-[1.3]",
                  )}
                  key={message.id}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="grid place-items-center w-8 h-8 rounded-buttons bg-paper border border-hairline text-ink flex-none"
                      aria-hidden="true"
                    >
                      <FileText size={15} />
                    </span>
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="text-[13px] leading-[1.3] text-ink [overflow-wrap:anywhere]">
                        {message.file.name}
                      </span>
                      <span className="self-start text-[11px] text-ash">
                        {message.file.meta}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className={cn(
                    BUBBLE_BASE,
                    message.direction === "out"
                      ? "self-end bg-obsidian text-paper rounded-br-tags [&_span]:text-smoke"
                      : "self-start bg-bone text-ink rounded-bl-tags [&_span]:text-ash",
                  )}
                  key={message.id}
                >
                  {message.text}
                  <span>
                    {message.time}
                    {message.direction === "out" && <CheckCheck size={13} aria-hidden="true" />}
                  </span>
                </div>
              ),
            )}
          </div>

          <form
            className="flex items-center gap-2 mx-4 mb-4 py-[7px] pl-2.5 pr-2 border border-hairline rounded-inputs bg-paper text-ash focus-within:border-ink focus-within:shadow-[0_0_0_1px_var(--ramp-ink)] [&_svg]:flex-none"
            onSubmit={handleSend}
          >
            <Smile size={16} aria-hidden="true" />
            <Paperclip size={16} aria-hidden="true" />
            <input
              type="text"
              className="flex-1 min-w-0 min-h-6 border-0 p-0 bg-transparent text-xs leading-[1.4] text-ink focus:outline-none placeholder:text-ash placeholder:opacity-100"
              aria-label="Type a preview message"
              placeholder="Type a message"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <button
              type="submit"
              className="grid place-items-center flex-none w-[26px] h-[26px] p-0 border-0 rounded-buttons bg-yellow text-on-action"
              aria-label="Send preview message"
            >
              <Send size={14} aria-hidden="true" />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
