import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

/**
 * Ramp button + icon button primitives aligned with DESIGN.md tokens while
 * supporting standard shadcn variants/sizes.
 */
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 min-h-[42px] px-5 border border-transparent rounded-buttons bg-transparent text-sm leading-none font-normal whitespace-nowrap transition-colors duration-180 ease-ramp outline-none select-none disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-yellow text-on-action enabled:hover:bg-yellow-hover",
        primary: "bg-yellow text-on-action enabled:hover:bg-yellow-hover",
        secondary: "bg-ash/10 text-ink px-3.5 enabled:hover:bg-bone",
        outline: "bg-transparent text-ink border-ink px-3.5 enabled:hover:bg-bone",
        ghost: "bg-transparent text-ink px-3 enabled:hover:bg-bone",
        quiet: "bg-transparent text-ink px-3 enabled:hover:bg-bone",
        danger: "bg-destructive text-white enabled:hover:bg-destructive/85",
        destructive: "bg-destructive text-white enabled:hover:bg-destructive/85",
        link: "bg-transparent text-ink px-3 enabled:hover:bg-bone underline-offset-4 hover:underline",
      },
      size: {
        default: "",
        md: "",
        xs: "min-h-6 px-2 text-xs gap-1",
        sm: "min-h-9 px-3.5 text-[13px] leading-none gap-1.5",
        lg: "min-h-11 px-6 text-sm gap-2",
        icon: "size-10 p-0 rounded-wash",
        "icon-xs": "size-6 p-0 rounded-buttons",
        "icon-sm": "size-8 p-0 rounded-buttons",
        "icon-lg": "size-10 p-0 rounded-wash",
      },
      block: {
        true: "w-full",
      },
    },
    compoundVariants: [
      { variant: ["secondary", "outline"], size: "sm", className: "px-3" },
      { variant: ["ghost", "quiet", "link"], size: "sm", className: "px-2.5" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
)

const iconButtonVariants = cva(
  "inline-grid place-items-center flex-none w-10 h-10 p-0 rounded-wash bg-ash/5 text-ink transition-colors duration-180 ease-ramp outline-none select-none enabled:hover:bg-ash/10 disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      size: {
        default: "",
        md: "",
        sm: "w-8 h-8 rounded-buttons",
        "icon-sm": "w-8 h-8 rounded-buttons",
      },
    },
    defaultVariants: {
      size: "default",
    },
  },
)

function Button({
  className,
  variant = "default",
  size = "default",
  block = false,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, block }), className)}
      {...props}
    />
  )
}

function IconButton({
  className,
  size = "default",
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof iconButtonVariants>) {
  return (
    <button
      data-slot="icon-button"
      className={cn(iconButtonVariants({ size }), className)}
      {...props}
    />
  )
}

export { Button, buttonVariants, IconButton, iconButtonVariants }
