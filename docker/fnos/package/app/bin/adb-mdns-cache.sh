#!/bin/sh
# Run on the NAS so LAN multicast stays outside Docker's bridge.
set -eu
cache_dir=${1:?Pass the cache directory}
mkdir -p "$cache_dir"
while :; do
    pairing=$(timeout 4 avahi-browse -rtp _adb-tls-pairing._tcp) || pairing=
    connect=$(timeout 4 avahi-browse -rtp _adb-tls-connect._tcp) || connect=
    printf '%s\n' "$pairing" "$connect" |
        awk -F ';' '$1 == "=" && $3 == "IPv4" {print $4 "\t" $5 "\t" $8 ":" $9}' > "$cache_dir/services.tmp"
    mv "$cache_dir/services.tmp" "$cache_dir/services"
    sleep 1
done
