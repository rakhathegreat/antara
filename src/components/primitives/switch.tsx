"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Switch as SwitchPrimitive } from "radix-ui"

/**
 * Ramp switch: 44×24 track (12px concentric pill radius), 16px thumb,
 * clean linear-feeling deceleration without bounce.
 */
function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "inline-flex items-center flex-none w-11 h-6 p-0.75 border border-hairline rounded-card bg-bone transition-[background-color,border-color,box-shadow] duration-180 ease-ramp focus:outline-none focus-visible:ring-3 focus-visible:ring-ash/25 disabled:opacity-45 data-[state=checked]:bg-yellow data-[state=checked]:border-none disabled:cursor-not-allowed motion-reduce:transition-colors motion-reduce:duration-150",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block w-4 h-4 rounded-full bg-ash transition-[translate,background-color] duration-180 ease-ramp will-change-[translate] data-[state=checked]:bg-on-action data-[state=checked]:translate-x-5 motion-reduce:transition-colors motion-reduce:duration-150"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
