#!/usr/bin/env bash
set -euo pipefail

KEYSTORE_FILE="${1:-kashmir-rally-upload.jks}"
KEY_ALIAS="${2:-kashmir-rally-upload}"

if ! command -v keytool >/dev/null 2>&1; then
  echo "ERROR: 'keytool' not found. Run this inside GitHub Codespaces or install JDK 17+." >&2
  exit 1
fi

if [ -f "$KEYSTORE_FILE" ]; then
  echo "NOTE: $KEYSTORE_FILE already exists — reusing it (rename/delete only if you want a brand-new key)."
  read -r -s -p "Enter password for $KEYSTORE_FILE: " KR_KS_PASS
  echo ""
  export KR_KS_PASS
else
  echo "=== Step 1/3: Create Kashmir Rally Play Store Keystore ==="
  read -r -s -p "Type a STRONG keystore password (min 6 chars, save it!): " KR_KS_PASS
  echo ""
  read -r -s -p "Confirm password: " KR_KS_PASS_2
  echo ""
  if [ "$KR_KS_PASS" != "$KR_KS_PASS_2" ] || [ "${#KR_KS_PASS}" -lt 6 ]; then
    echo "ERROR: Passwords must match and be at least 6 characters." >&2
    exit 1
  fi
  unset KR_KS_PASS_2
  export KR_KS_PASS

  read -r -p "Your name / studio name [Kashmir Rally]: " DNAME_CN
  DNAME_CN="${DNAME_CN:-Kashmir Rally}"

  keytool -genkeypair \
    -storetype PKCS12 \
    -keystore "$KEYSTORE_FILE" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass:env KR_KS_PASS \
    -keypass:env KR_KS_PASS \
    -dname "CN=${DNAME_CN}, O=Kashmir Rally, C=IN"
  echo "Created $KEYSTORE_FILE successfully!"
fi

trap 'unset KR_KS_PASS' EXIT

echo ""
echo "=== Step 2/3: Copy These Fingerprints ==="
echo "--- Firebase Android App (SHA-1 & SHA-256) ---"
keytool -list -v -keystore "$KEYSTORE_FILE" -alias "$KEY_ALIAS" -storepass:env KR_KS_PASS | grep -E "SHA1:|SHA256:" || true

if command -v openssl >/dev/null 2>&1; then
  echo "--- Facebook Android Key Hash ---"
  keytool -exportcert -alias "$KEY_ALIAS" -keystore "$KEYSTORE_FILE" -storepass:env KR_KS_PASS 2>/dev/null | openssl sha1 -binary | openssl base64
fi

B64_FILE="${KEYSTORE_FILE}.base64.txt"
if base64 -w 0 "$KEYSTORE_FILE" >/dev/null 2>&1; then
  base64 -w 0 "$KEYSTORE_FILE" > "$B64_FILE"
else
  base64 "$KEYSTORE_FILE" | tr -d '\n' > "$B64_FILE"
fi

echo ""
echo "=== Step 3/3: Upload 4 Signing Secrets to GitHub Actions ==="
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  echo "GitHub CLI detected! Uploading all 4 secrets automatically..."
  gh secret set ANDROID_KEYSTORE_BASE64 < "$B64_FILE"
  printf '%s' "$KR_KS_PASS" | gh secret set ANDROID_KEYSTORE_PASSWORD
  printf '%s' "$KEY_ALIAS" | gh secret set ANDROID_KEY_ALIAS
  printf '%s' "$KR_KS_PASS" | gh secret set ANDROID_KEY_PASSWORD
  rm -f "$B64_FILE"
  echo "DONE! All 4 GitHub Secrets uploaded and temp base64 file deleted."
else
  echo "Run 'gh auth login' and re-run this script for automatic upload,"
  echo "OR copy these 4 secrets in GitHub -> Settings -> Secrets -> Actions:"
  echo "  ANDROID_KEYSTORE_BASE64   = contents of $B64_FILE (delete file after)"
  echo "  ANDROID_KEYSTORE_PASSWORD = (the password you entered)"
  echo "  ANDROID_KEY_ALIAS         = $KEY_ALIAS"
  echo "  ANDROID_KEY_PASSWORD      = (the password you entered)"
fi

echo ""
echo "BACKUP (Important!): In Codespaces Explorer, long-press '$KEYSTORE_FILE' -> Download"
echo "and save it + your password in Google Drive or a password manager!"
