#!/usr/bin/env bash
# Installs gVisor (runsc) and registers it as a Docker runtime, for
# Werker's Docker + gVisor sandbox adapter. Debian/Ubuntu, amd64 or
# arm64; no /dev/kvm needed. Run on the sandbox host as a user with
# sudo.
#
# Docker is reloaded, not restarted, so running containers keep
# running. The previous /etc/docker/daemon.json is kept as
# daemon.json.before-gvisor.
set -euo pipefail

if command -v runsc >/dev/null; then
	echo "runsc already installed: $(runsc --version | head -1)"
else
	if [ -f /etc/docker/daemon.json ]; then
		sudo cp /etc/docker/daemon.json /etc/docker/daemon.json.before-gvisor
	fi
	sudo apt-get update -qq
	sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq \
		apt-transport-https ca-certificates curl gnupg
	curl -fsSL https://gvisor.dev/archive.key |
		sudo gpg --batch --yes --dearmor \
			-o /usr/share/keyrings/gvisor-archive-keyring.gpg
	echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/gvisor-archive-keyring.gpg] https://storage.googleapis.com/gvisor/releases release main" |
		sudo tee /etc/apt/sources.list.d/gvisor.list >/dev/null
	sudo apt-get update -qq
	sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq runsc
fi

# Adds "runsc" to daemon.json's runtimes, keeping the other settings.
sudo runsc install
# A reload picks up new runtimes without stopping containers.
sudo systemctl reload docker

if docker run --rm --runtime=runsc alpine:3.20 uname -r | grep -q gvisor; then
	echo "gVisor works: $(runsc --version | head -1)"
else
	echo "runsc is installed but a test container did not run under gVisor" >&2
	exit 1
fi
