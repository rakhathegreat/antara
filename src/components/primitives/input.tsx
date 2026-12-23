import * as React from "react"
import { cn } from "@/lib/utils"

const inputClassName =
  "min-h-10 w-full px-3 py-[9px] border border-hairline rounded-inputs bg-paper text-ink text-sm leading-[1.4] placeholder:text-ash placeholder:opacity-90 transition-[border-color,box-shadow] duration-[180ms] ease-ramp focus:outline-none focus-visible:outline-none focus:border-ash focus:ring-3 focus:ring-ash/25 disabled:bg-bone disabled:text-ash disabled:cursor-not-allowed"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(inputClassName, className)}
      {...props}
    />
  )
}

export { Input, inputClassName }
