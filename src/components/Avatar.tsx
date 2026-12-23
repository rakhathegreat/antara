import {
  Briefcase,
  Heart,
  Home,
  Leaf,
  MessageCircle,
  Sprout,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";

const ICONS: Record<string, LucideIcon> = {
  sprout: Sprout,
  leaf: Leaf,
  briefcase: Briefcase,
  home: Home,
  heart: Heart,
  users: Users,
};

export function avatarIconFor(icon: string | null | undefined): LucideIcon {
  if (icon && ICONS[icon]) return ICONS[icon];
  return MessageCircle;
}

type AvatarProps = {
  icon: string | null | undefined;
  size?: "sm" | "md" | "lg";
  active?: boolean;
  className?: string;
};

const SIZE_CLASSES = {
  sm: "w-[34px] h-[34px] rounded-inputs",
  md: "w-10 h-10 rounded-card",
  lg: "w-12 h-12 rounded-card",
} as const;

export function Avatar({ icon, size = "md", active = false, className }: AvatarProps) {
  const Icon = avatarIconFor(icon);
  return (
    <span
      className={cn(
        "inline-grid place-items-center flex-none rounded-card bg-bone text-ink transition-[background-color] duration-[180ms] ease-ramp [&_svg]:size-1/2 [&_svg]:stroke-[1.75]",
        SIZE_CLASSES[size],
        active && "bg-yellow text-on-action",
        className,
      )}
      aria-hidden="true"
    >
      <Icon />
    </span>
  );
}
