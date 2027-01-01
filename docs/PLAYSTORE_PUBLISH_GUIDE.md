# Kashmir Rally — Google Play Store Publishing Guide

Package ID: `com.kashmirrally.game`  
Firebase Project: `gen-lang-client-0967962015`

---

## 1. Create Your Release Upload Keystore (Keep It Private!)
Never commit a `.jks` keystore or its passwords to GitHub. Generate it locally on your computer:

```bash
bash scripts/generate-playstore-keystore.sh
```

This creates `kashmir-rally-upload.jks` and prints:
- Your **SHA-1** and **SHA-256** fingerprints
- Your **Facebook Android Key Hash**
- `kashmir-rally-upload.jks.base64.txt` for GitHub Secrets

Back up `kashmir-rally-upload.jks` and its passwords somewhere safe (if you lose it, Play App Signing lets Google reset your upload key). **Delete** `kashmir-rally-upload.jks.base64.txt` after Step 2.

---

## 2. Add GitHub Secrets & Build Your Signed `.aab`
In your GitHub repository go to **Settings → Secrets and variables → Actions → New repository secret**, and add:

| Secret Name | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Contents of `kashmir-rally-upload.jks.base64.txt` |
| `ANDROID_KEYSTORE_PASSWORD` | Password you chose when creating the keystore |
| `ANDROID_KEY_ALIAS` | `kashmir-rally-upload` (or your custom alias) |
| `ANDROID_KEY_PASSWORD` | Key password you chose when creating the keystore |
| `GOOGLE_SERVICES_JSON_BASE64` *(optional)* | Base64 of `google-services.json` from Firebase Console if adding native Android SDKs later |

Then open the **Actions** tab → **Build Play Store AAB (Signed Release)** → **Run workflow**.  
Download `kashmir-rally-release.aab` from the run artifacts!

---

## 3. Finish Enabling Google (Gmail) & Facebook Login
Google Sign-In is already provisioned in Firebase. To complete both providers for web + Android:

### Google Sign-In
1. Open [Firebase Console](https://console.firebase.google.com/project/gen-lang-client-0967962015/authentication/providers).
2. Confirm **Google** is enabled.
3. Under **Project Settings → Your apps → Add Android app**, register `com.kashmirrally.game` and paste the **SHA-1** and **SHA-256** printed by Step 1 (and after uploading to Play Console, also add Play App Signing's SHA-1/SHA-256).
4. Under **Authentication → Settings → Authorized domains**, make sure your deployed web domain is listed.

### Facebook Login
1. Go to [Meta for Developers](https://developers.facebook.com/) → Create an App (**Consumer / Gaming**).
2. Add **Facebook Login** and paste this **Valid OAuth Redirect URI**:
   ```
   https://gen-lang-client-0967962015.firebaseapp.com/__/auth/handler
   ```
3. Under **Settings → Basic → Android**, add package `com.kashmirrally.game` and paste the **Facebook Android Key Hash** from Step 1.
4. Copy your **App ID** and **App Secret** into **Firebase Console → Authentication → Sign-in method → Facebook → Enable**.
5. Switch your Meta app mode from **Development** to **Live** when ready for public players.

---

## 4. Upload to Google Play Console
1. Create a new app in [Google Play Console](https://play.google.com/console):
   - Name: **Kashmir Rally**
   - Type: **Game** (Category: **Racing**)
   - Package: `com.kashmirrally.game`
2. Enable **Play App Signing** (recommended default).
3. Upload `kashmir-rally-release.aab` to **Internal testing** first (verify login, cloud save, graphics, 60/90/120 FPS, audio, and Account Deletion).
4. Complete the required Play Console forms using the pages built into your app:
   - **Privacy Policy URL**: `https://<your-hosted-domain>/privacy-policy.html`
   - **Account Deletion URL**: `https://<your-hosted-domain>/delete-account.html`
   - **Terms URL**: `https://<your-hosted-domain>/terms.html`
   - **Data Safety**:
     - Select **Contains ads: Yes** (Google AdMob).
     - Declare *Personal info (Name, Email)* and *App info/Game progress* collected **optionally** for Account Management & Cloud Save.
     - Declare *Device or other IDs (Advertising ID)* and *App interactions / Diagnostics* collected by Google AdMob for Advertising & Fraud Prevention.
     - Confirm data is encrypted in transit, account data is deletable in-app & via URL, and data is **not** sold.
   - **AdMob Verification (`app-ads.txt`)**: Host `/app-ads.txt` (included in `public/`) at the root of the developer website listed on your Play Store page so AdMob verifies `pub-7725369429955827`.
   - **Important**: Add your own phone as a **Test Device** in AdMob Console (Settings → Test devices) before tapping ads on your device to protect your AdMob account from invalid-traffic flags.
   - **Content Rating**: Complete the IARC questionnaire (racing/off-road game, mild cartoon vehicle crashes).
5. Promote from **Internal testing** → **Closed testing** (12 testers for 14 days if using a new personal developer account) → **Production**!
