import {
  BellOff,
  LayoutGrid,
  MessageSquarePlus,
  Plus,
  Settings2,
} from "lucide-react";
import type { Account, View } from "../types";
import { cn } from "../lib/utils";
import { Avatar } from "./Avatar";

type SidebarProps = {
  accounts: Account[];
  activeId: string | null;
  view: View;
  version: string;
  onSelectAccount: (id: string) => void;
  onNavigate: (view: "overview" | "settings") => void;
  onAddAccount: () => void;
  onCompose: () => void;
  canCompose: boolean;
};

function statusLabel(account: Account): string {
  if (!account.enabled) return "Inactive";
  if (account.dnd) return "Do Not Disturb";
  return "Active";
}

function accountLabel(account: Account): string {
  const parts = [account.name, statusLabel(account)];
  if (account.enabled && !account.dnd && account.unread && account.unread > 0) {
    parts.push(`${account.unread} unread`);
  }
  return parts.join(" · ");
}

const RAIL_BTN =
  "relative inline-grid place-items-center flex-none w-10 h-10 p-0 rounded-wash bg-transparent text-ink transition-[background-color,border-color,color] duration-[180ms] ease-ramp [&_svg]:flex-none";

export function Sidebar({
  accounts,
  activeId,
  view,
  onSelectAccount,
  onNavigate,
  onAddAccount,
  onCompose,
  canCompose,
}: SidebarProps) {
  return (
    <aside
      className="flex flex-col items-center gap-2.5 w-14 h-full py-2.5 bg-paper overflow-y-auto overflow-x-hidden scrollbar-none"
      aria-label="Primary navigation"
    >
      <section className={cn("flex flex-col h-full justify-between items-center gap-2", accounts.length > 0 ? "" : "hidden")} aria-label="Accounts">
        <div className="flex flex-col justify-start gap-2">
          <ul className="list-none m-0 p-0 flex flex-col items-center gap-2">
            {accounts.map((account) => {
              const selected = view === "workspace" && activeId === account.id;
              return (
                <li key={account.id}>
                  <button
                    type="button"
                    className={cn(
                      RAIL_BTN,
                      "bg-bone border-hairline",
                      selected &&
                      "bg-yellow border-transparent text-on-action hover:bg-yellow-hover hover:border-transparent",
                    )}
                    onClick={() => onSelectAccount(account.id)}
                    aria-label={accountLabel(account)}
                    aria-current={selected ? "page" : undefined}
                    data-account-active={selected ? "true" : undefined}
                    title={accountLabel(account)}
                  >
                    <Avatar
                      icon={account.icon}
                      size="sm"
                      active={selected}
                      className={cn(
                        "w-7.5 h-7.5 rounded-buttons bg-transparent",
                        !account.enabled && !selected && "opacity-45",
                      )}
                    />
                    {account.enabled && !account.dnd && account.unread && account.unread > 0 ? (
                      <span
                        className="absolute -top-1.25 -right-1.25 grid place-items-center min-w-4.5 h-4.5 px-1 border-2 border-paper rounded-tags bg-yellow text-on-action text-[10px] leading-none tabular-nums"
                        aria-hidden="true"
                      >
                        {account.unread > 99 ? "99+" : account.unread}
                      </span>
                    ) : account.enabled && account.dnd ? (
                      <BellOff
                        size={11}
                        className="absolute -right-1.25 -bottom-1.25 w-4.5 h-4.5 p-0.5 border border-hairline rounded-tags bg-paper text-ink"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>

          <button
            type="button"
            className={cn(
              RAIL_BTN,
              "border-hairline bg-paper text-ink hover:bg-ash/10 hover:border-ash/10",
            )}
            onClick={onAddAccount}
            aria-label="Add account"
            title="Add account (Ctrl+N)"
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>
        <div>
          <button
            type="button"
            className={cn(
              RAIL_BTN,
              "border-hairline bg-paper text-ink enabled:hover:bg-ash/10 enabled:hover:border-ash/10 disabled:opacity-45 disabled:cursor-not-allowed",
            )}
            onClick={onCompose}
            disabled={!canCompose}
            aria-label="New conversation by phone number"
            title={
              canCompose
                ? "New conversation by phone number (Ctrl+Shift+N)"
                : "Add or enable an account to start a conversation"
            }
          >
            <MessageSquarePlus size={18} aria-hidden="true" />
          </button>
        </div>
      </section>

      <div className="flex flex-col items-center gap-3 w-full mt-auto">
        <div className="flex-none w-7 h-px bg-hairline" aria-hidden="true" />

        <nav className="flex flex-col items-center gap-2 flex-none" aria-label="Workspace">
          <button
            type="button"
            className={cn(
              RAIL_BTN,
              view === "overview"
                ? "bg-yellow text-on-action hover:bg-yellow-hover hover:text-on-action"
                : "hover:bg-ash/10 hover:border-ash/10",
            )}
            onClick={() => onNavigate("overview")}
            aria-label="Overview"
            title="Overview"
            aria-current={view === "overview" ? "page" : undefined}
          >
            <LayoutGrid size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={cn(
              RAIL_BTN,
              view === "settings"
                ? "bg-yellow text-on-action hover:bg-yellow-hover hover:text-on-action"
                : "hover:bg-ash/10 hover:border-ash/10",
            )}
            onClick={() => onNavigate("settings")}
            aria-label="Settings"
            title="Settings (Ctrl+,)"
            aria-current={view === "settings" ? "page" : undefined}
          >
            <Settings2 size={18} aria-hidden="true" />
          </button>
        </nav>
      </div>
    </aside>
  );
}
