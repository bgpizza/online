#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$RUNNER_TEMP"
endpoint='https://firestore.googleapis.com/v1/projects/bake-grill/databases/(default)/documents/androidReleaseKeys'
auth="Authorization: Bearer $(gcloud auth print-access-token)"
readkey(){
  curl -sS -H "$auth" -o result.json -w '%{http_code}' "$endpoint/rider-v1"
}
code=$(readkey)
if [[ $code == 404 ]]; then
  openssl rand -hex 32 > password
  keytool -genkeypair -keystore rider.p12 -storepass:file password -storetype PKCS12 -alias rider -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=Bake and Grill Rider,O=Bake and Grill,C=IN"
  python3 - <<'PY'
import json,base64
with open("new.json","w") as f:
 json.dump({"fields":{k:{"bytesValue":base64.b64encode(open(k,"rb").read()).decode()} for k in ["rider.p12","password"]}},f)
PY
  curl -fsS -X POST -H "$auth" -H 'Content-Type: application/json' --data-binary @new.json -o /dev/null "$endpoint?documentId=rider-v1"
  code=$(readkey)
fi
if [[ $code != 200 ]]; then echo "Key store response $code"; exit 1; fi
python3 - <<'PY'
import json,base64
d=json.load(open('result.json'))['fields']
for key in ['rider.p12','password']:
 open(key,'wb').write(base64.b64decode(d[key]['bytesValue']))
PY
rm -f result.json new.json
keytool -list -v -keystore rider.p12 -alias rider -storepass:file password | grep 'SHA256:'
