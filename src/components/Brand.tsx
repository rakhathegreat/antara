import { Leaf } from "lucide-react";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className="grid place-items-center w-7 h-7 rounded-buttons bg-obsidian text-paper"
        aria-hidden="true"
      >
        <Leaf size={15} strokeWidth={1.75} />
      </span>
      {!compact && (
        <span className="text-heading-sm leading-none font-normal tracking-[0] text-ink">
          Antara
        </span>
      )}
    </div>
  );
}
