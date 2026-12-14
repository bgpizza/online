#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$RUNNER_TEMP"
key=bg-rider-android-signing-v1
if ! gcloud secrets versions access latest --secret="$key" --project=bake-grill --out-file=key.tar 2>key-error; then
  if ! grep -q 'NOT_FOUND' key-error; then grep -oE 'PERMISSION_DENIED|SERVICE_DISABLED|NOT_FOUND' key-error || true; exit 1; fi
  openssl rand -hex 32 > password
  keytool -genkeypair -keystore rider.p12 -storepass:file password -storetype PKCS12 -alias rider -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=Bake and Grill Rider,O=Bake and Grill,C=IN"
  tar cf key.tar rider.p12 password
  gcloud secrets create "$key" --data-file=key.tar --replication-policy=automatic --project=bake-grill
else
  tar xf key.tar rider.p12 password
fi
keytool -list -v -keystore rider.p12 -alias rider -storepass:file password | grep 'SHA256:'
