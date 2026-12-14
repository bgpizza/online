#!/usr/bin/env bash
set -euo pipefail
umask 077
sdk=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
root="$PWD"
cd "$RUNNER_TEMP"
if [[ -n "${RIDER_STORE:-}" ]]; then
  printf '%s' "$RIDER_STORE" | base64 -d > rider.p12
  printf '%s' "$RIDER_PASSWORD" > password
else
  if grep -q 'in.bakeandgrill.rider.twa' "$root/.well-known/assetlinks.json"; then echo "Restore original signing key before update"; exit 1; fi
  openssl rand -hex 32 > password
  keytool -genkeypair -keystore rider.p12 -storepass:file password -storetype PKCS12 -alias rider -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=Bake and Grill Rider,O=Bake and Grill,C=IN"
fi
tar cf - rider.p12 password | openssl cms -encrypt -binary -aes256 -outform DER -out "$root/BG-Rider-Keys.cms" "$root/android-rider/recovery.crt"
"$sdk/apksigner" sign --ks rider.p12 --ks-key-alias rider --ks-pass file:password --out "$root/BG-Rider.apk" "$root/unsigned.apk"
"$sdk/apksigner" verify --verbose --print-certs "$root/BG-Rider.apk"
rm -f rider.p12 password
cd "$root"
sha256sum BG-Rider.apk > BG-Rider.apk.sha256
cat BG-Rider.apk.sha256
