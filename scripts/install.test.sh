#!/bin/sh
set -eu
CDPATH=''
case "$1" in curl|wget) tool="$1" ;; *) exit 2 ;; esac
installer="$(cd "$(dirname "$0")" && pwd)/install.sh"
root="$(mktemp -d)"
root="$(cd "$root" && pwd)"
trap 'rm -rf "$root"' EXIT
cd "$root"
mkdir tools tmp

# Only expose the chosen stub and the utilities needed for these paths.
for cmd in cat grep ln mkdir mktemp rm; do
  ln -s "$(command -v "$cmd")" "tools/$cmd"
done
cat > tools/uname <<'STUB'
#!/bin/sh
case "$1" in -s) echo Linux ;; -m) echo x86_64 ;; esac
STUB
cat > "tools/$tool" <<'STUB'
#!/bin/sh
while [ "$#" -gt 3 ]; do shift; done
case "$1" in
  */SHA256SUMS)
    echo '0000  t3-1.2.3-linux-x64.tar.gz' > "$3"
    case "$0" in */curl) printf 200 ;; esac
    ;;
  *)
    case "$0" in
      */curl) printf 404 ;;
      */wget) echo 'HTTP/1.1 404 Not Found' >&2; exit 1 ;;
    esac
    ;;
esac
STUB
chmod +x tools/uname "tools/$tool"
ln -s /bin/false tools/tar
ln -s /bin/false tools/sha256sum

install_fixture() {
  env -i PATH="$root/tools" HOME="$root" TMPDIR="$root/tmp" T3CODE_HOME="./cache dir" \
    T3CODE_INSTALL_BIN_DIR="$root/bin" T3CODE_VERSION="$1" T3CODE_CHANNEL="$2" \
    /bin/sh "$installer" 2>output
}

failed=0
expect_failure() {
  status=0
  install_fixture "$1" "$2" || status=$?
  if [ "$status" != 1 ] || ! grep -Fq "$3" output; then
    cat output >&2
    echo "$tool: expected '$3' and exit 1, got exit $status" >&2
    failed=1
  fi
}

expect_failure 1.2.3 stable 'could not download t3-1.2.3-linux-x64.tar.gz'
for channel in stable nightly preview; do
  expect_failure "" "$channel" "could not look up the latest $channel release"
done
if [ -n "$(ls -A tmp)" ]; then
  echo "$tool: leftover release index" >&2
  failed=1
fi

# A cached install needs only the marker. The launcher must point to the inert file.
target="cache dir/runtime/versions/1.2.3"
mkdir -p "$target"
echo 1.2.3 > "$target/.install-complete"
: > "$target/t3"
install_fixture 1.2.3 stable || { cat output >&2; exit 1; }
if ! [ -L bin/t3 ] || ! [ bin/t3 -ef "$target/t3" ]; then
  echo "$tool: broken launcher for relative T3CODE_HOME" >&2
  failed=1
fi
exit "$failed"
