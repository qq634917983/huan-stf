#!/bin/sh
set -eu
source_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
output_dir=${1:-"$PWD"}
package_dir=$(mktemp -d)
trap 'rm -r "$package_dir"' EXIT
mkdir -p "$output_dir"
output_dir=$(CDPATH='' cd -- "$output_dir" && pwd)
cp -R "$source_dir/package/." "$package_dir/"
docker image inspect local/huan-stf:1.0.0 rethinkdb:2.4.2 >/dev/null
docker save -o "$package_dir/images.tar" local/huan-stf:1.0.0 rethinkdb:2.4.2
gzip -1 < "$package_dir/images.tar" > "$package_dir/app/docker/images.tar.gz"
unlink "$package_dir/images.tar"
cd "$output_dir"
fnpack build -d "$package_dir"
