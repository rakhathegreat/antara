import { useRef } from "react";
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
} from "react";
import { X } from "lucide-react";

import {
  Button as ButtonPrimitive,
  IconButton as IconButtonPrimitive,
} from "@/components/primitives/button";
import { Badge } from "@/components/primitives/badge";
import { Input } from "@/components/primitives/input";
import { Label } from "@/components/primitives/label";
import { Switch } from "@/components/primitives/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/primitives/toggle-group";
import {
  Select as SelectPrimitive,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/primitives/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/primitives/dialog";

/* ------------------------------------------------------------------ */
/* Button                                                              */
/* ------------------------------------------------------------------ */

type ButtonVariant = "primary" | "secondary" | "ghost" | "quiet" | "danger" | "destructive";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: "sm" | "md";
  icon?: ReactNode;
  trailingIcon?: ReactNode;
  block?: boolean;
};

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  trailingIcon,
  block = false,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <ButtonPrimitive
      type={type}
      variant={variant}
      size={size}
      block={block}
      className={className}
      {...rest}
    >
      {icon}
      {children !== undefined && <span>{children}</span>}
      {trailingIcon}
    </ButtonPrimitive>
  );
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  size?: "sm" | "md";
};

export function IconButton({
  label,
  size = "md",
  className,
  children,
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <IconButtonPrimitive
      type={type}
      aria-label={label}
      title={label}
      size={size}
      className={className}
      {...rest}
    >
      {children}
    </IconButtonPrimitive>
  );
}

/* ------------------------------------------------------------------ */
/* Tags                                                                */
/* ------------------------------------------------------------------ */

type PillTone = "default" | "wash" | "ink" | "action";

type PillProps = {
  tone?: PillTone;
  children: ReactNode;
  className?: string;
};

export function Pill({ tone = "default", children, className }: PillProps) {
  return (
    <Badge variant={tone} className={className}>
      {children}
    </Badge>
  );
}

/* ------------------------------------------------------------------ */
/* Toggle                                                              */
/* ------------------------------------------------------------------ */

type ToggleProps = {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
};

export function Toggle({ checked, onChange, label, disabled = false }: ToggleProps) {
  return (
    <Switch
      checked={checked}
      onCheckedChange={onChange}
      aria-label={label}
      disabled={disabled}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Segmented control                                                   */
/* ------------------------------------------------------------------ */

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
};

type SegmentedProps<T extends string> = {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  label: string;
};

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: SegmentedProps<T>) {
  return (
    <ToggleGroup
      type="single"
      value={value}
      aria-label={label}
      onValueChange={(next) => {
        if (next) onChange(next as T);
      }}
    >
      {options.map((option) => (
        <ToggleGroupItem key={option.value} value={option.value}>
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/* ------------------------------------------------------------------ */
/* Select                                                              */
/* ------------------------------------------------------------------ */

export type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type SelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  label: string;
  disabled?: boolean;
};

export function Select({ value, onChange, options, label, disabled }: SelectProps) {
  return (
    <SelectPrimitive value={value} onValueChange={onChange} disabled={disabled}>
      <span className="relative inline-flex items-center max-w-full">
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
      </span>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </SelectPrimitive>
  );
}

/* ------------------------------------------------------------------ */
/* Text field with label                                               */
/* ------------------------------------------------------------------ */

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
};

export function Field({ label, hint, id, ...rest }: FieldProps) {
  const inputId = id ?? `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <Label
      className="flex min-w-0 flex-col gap-2 text-base leading-normal"
      htmlFor={inputId}
    >
      <span className="text-[13px] leading-[1.45] text-ash">{label}</span>
      <Input id={inputId} {...rest} />
      {hint && (
        <span className="text-[13px] leading-[1.45] text-ash">{hint}</span>
      )}
    </Label>
  );
}

/* ------------------------------------------------------------------ */
/* Modal                                                               */
/* ------------------------------------------------------------------ */

type ModalProps = {
  title: string;
  description?: string;
  /** Optional leading mark shown beside the title, such as a destructive glyph. */
  icon?: ReactNode;
  /** Explicit description element id when the body copy carries the description. */
  describedBy?: string;
  /** Where to land if the opener was removed while the dialog was open. */
  fallbackFocusSelector?: string;
  onClose: () => void;
  children: ReactNode;
};

export function Modal({
  title,
  description,
  icon,
  describedBy,
  fallbackFocusSelector,
  onClose,
  children,
}: ModalProps) {
  // Capture the trigger on first render, before React's autoFocus moves focus
  // into the dialog, so closing returns keyboard users to where they started.
  const openerRef = useRef<HTMLElement | null>(
    typeof document !== "undefined" &&
      document.activeElement instanceof HTMLElement &&
      !document.activeElement.closest('[role="dialog"]')
      ? document.activeElement
      : null,
  );

  function restoreOpener() {
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener?.isConnected) {
      opener.focus();
      if (fallbackFocusSelector) {
        // The trigger may be removed by the same commit that closes the dialog
        // (for example, deleting the row that owns it). Recover after paint.
        window.requestAnimationFrame(() => {
          if (opener.isConnected) return;
          const active = document.activeElement;
          if (!active || active === document.body) {
            document.querySelector<HTMLElement>(fallbackFocusSelector)?.focus();
          }
        });
      }
      return;
    }
    if (fallbackFocusSelector) {
      document.querySelector<HTMLElement>(fallbackFocusSelector)?.focus();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-describedby={description ? undefined : describedBy}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // Ignore FocusScope's simulated unmount during StrictMode remounts;
          // only restore once the dialog DOM has actually left the document.
          const container = event.currentTarget;
          if (container instanceof HTMLElement && !container.isConnected) restoreOpener();
        }}
        onOpenAutoFocus={(event) => {
          const preferred = (event.currentTarget as HTMLElement).querySelector<HTMLElement>(
            "[data-autofocus], [autofocus]",
          );
          if (preferred) {
            event.preventDefault();
            preferred.focus();
          }
        }}
      >
        <div className="p-6">
          <DialogHeader>
            <div className="flex items-start gap-3 min-w-0">
              {icon && <div className="flex-none mt-0.5">{icon}</div>}
              <div className="min-w-0">
                <DialogTitle>{title}</DialogTitle>
                {description && <DialogDescription>{description}</DialogDescription>}
              </div>
            </div>
            <IconButton label="Close" onClick={onClose}>
              <X size={18} aria-hidden="true" />
            </IconButton>
          </DialogHeader>
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Toast                                                               */
/* ------------------------------------------------------------------ */

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      className="fixed right-6 bottom-6 z-[60] max-w-[min(360px,calc(100vw-48px))] px-4 py-3 rounded-wash bg-obsidian text-paper text-[13px] leading-[1.4] [overflow-wrap:anywhere] animate-rise-in"
      role="status"
      aria-live="polite"
    >
      {message}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Keyboard keycap                                                     */
/* ------------------------------------------------------------------ */

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex items-center justify-center min-w-[26px] px-2 py-1 border border-hairline rounded-tags bg-paper text-ink font-sans text-[13px] font-normal leading-[1.2] tabular-nums whitespace-nowrap">
      {children}
    </kbd>
  );
}
