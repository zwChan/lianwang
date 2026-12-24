#!/usr/bin/env bash
# Maps one chapter address to the app. Run once per new chapter address.
#   REGION=<your region> infra/map-domain.sh med.example.org [service]
# DNS needs no change: *.example.org already points at Google (see docs/runbook.md).
set -euo pipefail
domain="${1:?usage: map-domain.sh <domain> [service]}"
service="${2:-lianwang}"
region="${REGION:?set REGION to the region of your Cloud Run service}"
gcloud beta run domain-mappings create --service "$service" --domain "$domain" --region "$region"
echo "Mapped $domain -> $service. Google issues the certificate within about an hour."
