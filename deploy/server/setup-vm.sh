#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 server for the hosted demo (ADR-022).
#   ssh -i <key> <user>@<host> 'bash -s' < deploy/server/setup-vm.sh
# Installs Docker from Ubuntu's own packages, adds a 4 GB swap file (the server has 4 GB RAM),
# and creates /opt/lotl. It opens no ports: those are set in the cloud's network security group.
set -euo pipefail

sudo apt-get update -q
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -q docker.io docker-compose-v2
sudo usermod -aG docker "$USER"

if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 4G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo "/swapfile none swap sw 0 0" | sudo tee -a /etc/fstab > /dev/null
fi
# Prefer RAM, use swap only under pressure.
echo "vm.swappiness=10" | sudo tee /etc/sysctl.d/90-lotl.conf > /dev/null
sudo sysctl -q --system

sudo mkdir -p /opt/lotl
sudo chown "$USER":"$USER" /opt/lotl
if [ ! -f /opt/lotl/.env ]; then
  echo "Next: create /opt/lotl/.env from deploy/server/env.template (nano /opt/lotl/.env)."
fi
docker --version || true
free -h
echo "Setup done. Log out and back in once so the docker group applies."
