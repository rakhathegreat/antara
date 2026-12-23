"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"

/**
 * Ramp segmented control built on Radix ToggleGroup (single-select).
 * Radix provides roving focus and arrow-key navigation.
 */
function ToggleGroup({
  className,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root>) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      className={cn(
        "inline-flex items-center flex-wrap gap-0.5 max-w-full p-[3px] border border-hairline rounded-inputs bg-bone",
        className,
      )}
      {...props}
    />
  )
}

function ToggleGroupItem({
  className,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      className={cn(
        "border-0 rounded-buttons px-3 py-1.5 bg-transparent text-[13px] leading-[1.3] font-normal text-ink whitespace-nowrap transition-[background-color,color] duration-[180ms] ease-ramp hover:bg-paper data-[state=on]:bg-yellow data-[state=on]:text-on-action data-[state=on]:hover:bg-yellow",
        className,
      )}
      {...props}
    />
  )
}

export { ToggleGroup, ToggleGroupItem }
