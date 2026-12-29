# Android app

## 1. Test APK (ready now)
`Shughuli.apk` is a small app that opens your Shughuli site in its own window. On first launch it asks for the web address
(it must be `https://`). Location, camera, microphone and photo uploads work. Install it by opening the file on the phone and
allowing "install unknown apps".

**It does not have push notifications or fingerprint sign-in**: Android's embedded web view does not support them.

Rebuild with your address built in: `android/build-apk.sh https://your-site.com` (packages are listed in the script).
The script creates `android/release.keystore`; keep it, because updates must be signed with the same key.

## 2. Play Store app, with push and fingerprint (recommended once the site is live)
1. Put the site online with HTTPS.
2. Go to https://www.pwabuilder.com, enter the address and choose Android. It builds a signed APK/AAB that runs on Chrome,
   so push notifications and fingerprint sign-in work.
3. Upload the `assetlinks.json` it gives you to `public/.well-known/assetlinks.json` and redeploy.

Without any APK, Android users can also use Chrome > menu > "Add to Home screen", which already gives push and fingerprint.
