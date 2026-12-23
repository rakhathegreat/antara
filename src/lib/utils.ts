import { createCn } from "cn/engine"

import tables from "./cn-tables"

/**
 * cn() backed by merge tables generated from this project's sources and
 * Tailwind theme (see the cn Vite plugin in vite.config.ts), so the Ramp
 * radius, palette, type, and motion utilities merge like built-ins.
 */
export const cn = createCn(tables)
