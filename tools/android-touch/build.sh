#!/bin/sh
# Rebuild the Android 9 helper with a JDK and the R8 jar passed as argument.
set -eu
project_dir=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
r8_jar=${1:?Pass the path to r8.jar}
temporary_dir=$(mktemp -d)
trap 'rm -r "$temporary_dir"' EXIT
javac --release 8 -d "$temporary_dir" "$project_dir/tools/android-touch/StfTouch.java"
java -cp "$r8_jar" com.android.tools.r8.D8 --min-api 28 --output "$temporary_dir/stf-touch.jar" "$temporary_dir/StfTouch.class"
cp "$temporary_dir/stf-touch.jar" "$project_dir/res/common/android-touch/stf-touch.jar"
