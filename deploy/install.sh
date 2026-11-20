#!/usr/bin/env bash
# Installs or updates a private, single-server Werker from this
# repository: checks Docker, installs gVisor if it is missing, then
# builds and starts everything. Safe to run again.
#
#   deploy/install.sh                          private, reached over SSH
#   deploy/install.sh --domain werker.example.com   public HTTPS
#
# No secrets or .env file to write: they are generated on first start.
# --domain needs a DNS record pointing at this server and free ports
# 80 and 443; it is remembered in deploy/.env (not a secret).
set -euo pipefail

cd "$(dirname "$0")/.."

fail() {
	echo "error: $*" >&2
	exit 1
}

domain=''

while [ $# -gt 0 ]; do
	case "$1" in
	--domain)
		[ $# -ge 2 ] || fail '--domain needs a value, such as werker.example.com'
		domain="$2"
		shift 2
		;;
	--help | -h)
		sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'
		exit 0
		;;
	*) fail "unknown option $1 (see --help)" ;;
	esac
done

if [ -n "$domain" ] &&
	! printf '%s' "$domain" | grep -Eq '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$'; then
	fail "$domain is not a domain name (lowercase, no https:// or path)"
fi

[ "$(uname -s)" = Linux ] || fail 'the installer runs on a Linux server'
command -v docker >/dev/null ||
	fail 'Docker is not installed: https://docs.docker.com/engine/install/'
docker compose version >/dev/null 2>&1 ||
	fail 'Docker Compose v2 is missing: https://docs.docker.com/compose/install/linux/'
docker info >/dev/null 2>&1 ||
	fail 'cannot reach Docker; start it, or run this as a user in the docker group'

# Agent code runs in gVisor sandboxes; without it runs cannot execute code.
if ! docker info --format '{{json .Runtimes}}' | grep -q '"runsc"'; then
	if command -v apt-get >/dev/null; then
		echo 'gVisor is not registered with Docker; installing it (uses sudo).'
		bash scripts/install-gvisor.sh
	else
		fail 'gVisor (runsc) is not registered with Docker; install it: https://gvisor.dev/docs/user_guide/install/'
	fi
fi

compose() {
	docker compose -f deploy/compose.yaml "$@"
}

if [ -n "$domain" ]; then
	printf 'WERKER_DOMAIN=%s\nWERKER_ORIGIN=https://%s\nCOMPOSE_PROFILES=domain\n' \
		"$domain" "$domain" >deploy/.env
fi

origin='http://localhost:5231'

if [ -f deploy/.env ] && grep -q '^WERKER_ORIGIN=' deploy/.env; then
	origin="$(grep '^WERKER_ORIGIN=' deploy/.env | cut -d= -f2-)"
fi

compose up -d --build

echo 'Waiting for the web app…'
ready=''

for _ in $(seq 1 60); do
	if compose exec -T web node -e \
		"fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))" \
		>/dev/null 2>&1; then
		ready=yes
		break
	fi
	sleep 2
done

[ -n "$ready" ] || {
	compose ps
	fail 'the web app did not start; see: docker compose -f deploy/compose.yaml logs web migrate'
}

echo
echo 'Werker is running.'
echo

if [ "$origin" = 'http://localhost:5231' ]; then
	echo 'It listens only on this server. From your own computer, run:'
	echo
	echo "  ssh -N -L 127.0.0.1:5231:127.0.0.1:5231 <this-server>"
	echo
	echo "then open $origin"
else
	echo "Open $origin (the first certificate can take a minute)."
fi

echo
echo 'First visit: create the administrator with this setup code:'
echo
echo "  $(compose exec -T web node deploy/start.ts setup-code)"
echo
echo 'The code stops working once the first account exists.'
echo 'Then add a provider key under Admin → Connections.'
