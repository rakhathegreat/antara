import logoIcon from "../../logo icon.svg";

export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <img
      src={logoIcon}
      alt=""
      className={className}
      aria-hidden="true"
      draggable={false}
    />
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark className="w-7 h-7 shrink-0" />
      {!compact && (
        <span className="text-heading-sm leading-none font-normal tracking-[0] text-ink">
          Antara
        </span>
      )}
    </div>
  );
}
