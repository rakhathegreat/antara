#!/usr/bin/env node
// Generate a sha256sum-compatible checksum file for release bundles.
// Usage: node scripts/checksums.mjs <artifact-dir> [output-file]
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

const ARTIFACT_EXTENSIONS = new Set([".deb", ".rpm", ".appimage", ".exe", ".msi"]);

function walk(directory, files) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, files);
    } else if (entry.isFile() && ARTIFACT_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
      files.push(fullPath);
    }
  }
}

function sha256(file) {
  return new Promise((resolveHash, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(file);
    stream.on("error", reject);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolveHash(hash.digest("hex")));
  });
}

const input = resolve(process.argv[2] ?? "src-tauri/target/release/bundle");
if (!existsSync(input) || !statSync(input).isDirectory()) {
  console.error(`Artifact directory not found: ${input}`);
  process.exit(1);
}

const output = resolve(process.argv[3] ?? join(input, "SHA256SUMS"));
const files = [];
walk(input, files);
files.sort((left, right) => left.localeCompare(right));

if (files.length === 0) {
  console.error(`No release artifacts found in ${input}`);
  process.exit(1);
}

const lines = [];
for (const file of files) {
  const relativePath = relative(input, file).split(sep).join("/");
  lines.push(`${await sha256(file)}  ${relativePath}`);
}
writeFileSync(output, `${lines.join("\n")}\n`);
console.log(`Wrote ${files.length} checksum(s) to ${output}`);
