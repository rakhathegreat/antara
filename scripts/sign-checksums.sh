#!/usr/bin/env bash
# Optionally create a detached ASCII-armored GPG signature for a release checksum file.
# Set GPG_PRIVATE_KEY to an armoured private key block or base64-encoded key block.
set -euo pipefail

checksum_file="${1:?usage: sign-checksums.sh <checksum-file>}"

if [[ -z "${GPG_PRIVATE_KEY:-}" ]]; then
  echo "GPG_PRIVATE_KEY is not set; skipping artifact signing."
  exit 0
fi

workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT
export GNUPGHOME="$workdir/gnupg"
mkdir -p "$GNUPGHOME"
chmod 700 "$GNUPGHOME"

if [[ "$GPG_PRIVATE_KEY" == *"BEGIN PGP PRIVATE KEY BLOCK"* ]]; then
  printf '%s\n' "$GPG_PRIVATE_KEY" | gpg --batch --import
else
  printf '%s' "$GPG_PRIVATE_KEY" | base64 --decode | gpg --batch --import
fi

if [[ -n "${GPG_PASSPHRASE:-}" ]]; then
  printf '%s' "$GPG_PASSPHRASE" | gpg --batch --yes --pinentry-mode loopback \
    --passphrase-fd 0 --armor --detach-sign --output "${checksum_file}.asc" "$checksum_file"
else
  gpg --batch --yes --armor --detach-sign --output "${checksum_file}.asc" "$checksum_file"
fi

echo "Signed ${checksum_file} -> ${checksum_file}.asc"
