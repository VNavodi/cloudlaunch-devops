#!/bin/bash
set -euxo pipefail

export DEBIAN_FRONTEND=noninteractive

# Docker Engine and the Docker Compose v2 plugin
apt-get update -y
apt-get install -y docker.io docker-compose-v2 curl unzip
systemctl enable --now docker
usermod -aG docker ubuntu

# Ubuntu 24.04 does not package awscli, so use the official installer
curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o /tmp/awscliv2.zip
unzip -q /tmp/awscliv2.zip -d /tmp
/tmp/aws/install --update
rm -rf /tmp/aws /tmp/awscliv2.zip

# Deployment state: release files plus the current and previous image tags
install -d -m 750 /opt/cloudlaunch

echo "CloudLaunch EC2 bootstrap completed" > /var/log/cloudlaunch-bootstrap.log
