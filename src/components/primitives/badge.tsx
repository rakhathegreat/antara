import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

/**
 * Ramp tag/chip: uppercase caption, 6px radius, hairline border.
 */
const badgeVariants = cva(
  "inline-flex items-center gap-[5px] px-2 py-[5px] border rounded-tags text-caption leading-[1.3] font-normal tracking-[0.05em] uppercase whitespace-nowrap [&_svg]:flex-none",
  {
    variants: {
      variant: {
        default: "bg-paper text-ink border-hairline",
        outline: "bg-paper text-ink border-hairline",
        secondary: "bg-bone text-ink border-transparent",
        wash: "bg-bone text-ink border-transparent",
        muted: "bg-bone text-ink border-transparent",
        ink: "bg-obsidian text-paper border-obsidian",
        action: "bg-yellow text-on-action border-transparent",
        destructive: "bg-obsidian text-paper border-obsidian",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
