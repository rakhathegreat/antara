import {
  ArrowUpRight,
  Bell,
  BellOff,
  MessageSquarePlus,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type { Account } from "../types";
import { cn } from "../lib/utils";
import { Avatar } from "../components/Avatar";
import { IconButton, Kbd, Pill, Toggle } from "../components/ui";
import { Button } from "../components/primitives/button";

type OverviewViewProps = {
  accounts: Account[];
  onOpen: (id: string) => void;
  onEdit: (account: Account) => void;
  onDelete: (account: Account) => void;
  onToggleDnd: (account: Account) => void;
  onToggleEnabled: (account: Account) => void;
  onAdd: () => void;
  onCompose: () => void;
  canCompose: boolean;
};

export function OverviewView({
  accounts,
  onOpen,
  onEdit,
  onDelete,
  onToggleDnd,
  onToggleEnabled,
  onAdd,
  onCompose,
  canCompose,
}: OverviewViewProps) {
  const enabledCount = accounts.filter((account) => account.enabled).length;

  return (
    <div className="max-w-300 mx-auto">
      <header className="flex items-end justify-between gap-6 mb-6 max-900:flex-wrap max-900:items-start">
        <div className="min-w-0">
          <h1 className="m-0 text-heading-lg font-normal tracking-normal text-ink text-balance wrap-anywhere max-820:text-[32px] max-820:leading-[1.08]">
            Accounts
          </h1>
          <p className="mt-3 mb-0 max-w-[66ch] text-body text-ash">
            Manage isolated WhatsApp Web profiles and switch quickly.
          </p>
        </div>
      </header>

      <div className="flex items-end justify-between flex-wrap gap-4 mb-4">
        <div className="min-w-0">
          <h2 className="m-0 text-lg leading-[1.3] font-normal text-ink">Account list</h2>
          <p className="mt-0.5 mb-0 text-[13px] leading-[1.45] text-ash">
            Each account can have independent settings. · {enabledCount} of{" "}
            {accounts.length} active
          </p>
        </div>
        <div className="flex items-center flex-wrap gap-2">
          <Button
            size="sm"
            onClick={onAdd}
          >
            <Plus size={15} aria-hidden="true" />
            Add account
          </Button>
        </div>
      </div>

      {accounts.length === 0 ? (
        <section
          className="bg-paper border border-hairline rounded-cards flex flex-col items-start gap-8 p-8 max-820:p-6 mt-12"
          aria-label="No accounts yet"
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <h2 className="m-0 text-heading font-normal text-ink text-balance wrap-anywhere">
                No accounts configured yet
              </h2>
              <p className="m-0 max-w-[66ch] text-body leading-[1.55] text-ash">
                Connect your WhatsApp account. Enjoy an isolated experience with seamless desktop notifications.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={onAdd}
          >
            <Plus size={15} aria-hidden="true" />
            Add account
          </Button>
        </section>
      ) : (
        <div className="grid grid-cols-2 gap-4 max-900:grid-cols-1">
          {accounts.map((account, index) => {
            const shortcut = index < 9 ? `Ctrl+${index + 1}` : null;
            const statusText = !account.enabled
              ? "Unloaded · Profile saved"
              : account.dnd
                ? `Do Not Disturb${shortcut ? ` · ${shortcut}` : ""}`
                : `Active${shortcut ? ` · ${shortcut}` : ""}`;

            return (
              <article
                key={account.id}
                onClick={
                  account.enabled
                    ? (event) => {
                      if (
                        event.target instanceof Element &&
                        event.target.closest("button, [role='switch']")
                      ) {
                        return;
                      }
                      onOpen(account.id);
                    }
                    : undefined
                }
                className={cn(
                  "group/card flex flex-col justify-between gap-4 min-w-0 min-h-33 p-5 border border-hairline rounded-cards bg-paper text-ink text-left transition-[border-color] duration-[180ms] ease-ramp",
                  account.enabled
                    ? "cursor-pointer hover:border-ash focus-within:border-ash"
                    : "bg-transparent border-dashed border-smoke",
                )}
              >
                <div className="flex items-start justify-between gap-3 min-w-0">
                  <div
                    className={cn(
                      "flex items-center gap-3 min-w-0",
                      !account.enabled && "opacity-60",
                    )}
                  >
                    <Avatar icon={account.icon} size="md" />
                    <div className="min-w-0">
                      <h3 className="m-0 text-lg leading-[1.3] font-normal text-ink wrap-anywhere">
                        {account.name}
                      </h3>
                      <p className="mt-0.5 mb-0 text-[13px] leading-[1.4] text-ash">
                        {statusText}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-none">
                    {account.enabled &&
                      !account.dnd &&
                      account.unread &&
                      account.unread > 0 ? (
                      <Pill tone="action">
                        {account.unread > 99 ? "99+" : account.unread} unread
                      </Pill>
                    ) : null}
                    {account.enabled && (
                      <IconButton
                        label={`Open ${account.name}`}
                        size="sm"
                        className="bg-transparent group-hover/card:bg-transparent focus-visible:ring-3 focus-visible:ring-ash/25"
                        onClick={() => onOpen(account.id)}
                      >
                        <ArrowUpRight
                          size={15}
                          aria-hidden="true"
                          className="transition-[translate] duration-180 ease-ramp group-hover/card:translate-x-0.5 group-hover/card:-translate-y-0.5 motion-reduce:transition-none motion-reduce:group-hover/card:translate-x-0 motion-reduce:group-hover/card:translate-y-0"
                        />
                      </IconButton>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {account.enabled && (
                      <IconButton
                        label={
                          account.dnd
                            ? `Enable notifications for ${account.name}`
                            : `Mute notifications for ${account.name}`
                        }
                        size="sm"
                        className={cn(
                          account.dnd &&
                            account.dnd ? "bg-obsidian text-paper enabled:hover:bg-obsidian/85" : "",
                        )}
                        aria-pressed={account.dnd}
                        onClick={() => onToggleDnd(account)}
                      >
                        {account.dnd ? (
                          <BellOff size={15} aria-hidden="true" />
                        ) : (
                          <Bell size={15} aria-hidden="true" />
                        )}
                      </IconButton>
                    )}
                    <IconButton
                      label={`Edit ${account.name}`}
                      size="sm"
                      onClick={() => onEdit(account)}
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={`Delete ${account.name}`}
                      size="sm"
                      onClick={() => onDelete(account)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </IconButton>
                  </div>

                  <Toggle
                    label={`Enable ${account.name}`}
                    checked={account.enabled}
                    onChange={() => onToggleEnabled(account)}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
