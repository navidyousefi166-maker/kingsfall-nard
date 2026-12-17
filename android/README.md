# Android 1.0.17 candidate — NOT FOR RELEASE

This branch reconstructs the native wrapper from android-release-1.0.5, the current main Nard web assets, and the 1.0.11 APK metadata (versionCode 12). The previous candidate used versionCode 13. This candidate uses versionCode 20 (above previously issued 1.0.16; installed-device versionCode must still be confirmed). No private signing material is stored here.

Build with JDK 17, Gradle 8.9, SDK platform 35 and build tools 35.0.0. AndroidX, Google Maven, Maven Central, and JitPack must be reachable. For an unsigned local compile run `gradle -p android assembleDebug`. For signed builds, supply NARD_KEYSTORE (existing Nard PKCS12), NARD_PASSWORD_FILE (file containing only the password), and ANDROID_HOME outside the checkout; run `bash android/build.sh /path/to/candidate.apk`. The build refuses to deliver a signed APK with a different certificate.

Both native build flag and server gate must be explicitly enabled before a purchase can start. Native flag defaults to false. Do not enable the production server or release until real provider verification and all tests pass. The JSON config has a public RSA key and no OAuth credentials. API credentials must be stored as Supabase Secrets NARD_BAZAAR_CLIENT_ID, NARD_BAZAAR_CLIENT_SECRET, NARD_BAZAAR_REFRESH_TOKEN.

## Required release gates (not yet executed)
- Compile and verify with apksigner, compare old/new package, version and certificate. Install as update over 1.0.11.
- Test app launch, offline/AI, online, tournament, rooms, microphone, avatar, leaderboard, recovery link on Android.
- Confirm Bazaar OAuth scope and current validate endpoint/state semantics from official Developer API. Confirm both SKUs and displayed prices in the Bazaar dashboard.
- In an approved test environment, test registered/guest, both SKUs, cancel, fake token, mismatch, replay, lost settle response, network loss and process death before and after settle/consume, account switch, and web wallet sync. Never consume a rejected receipt.
- Only release after the whole matrix passes. No changes to the Chess project.

Database rollback test passed for credit, repeat, replay, wrong SKU, both prices, invalid account and direct RPC access. No real purchase was made. SDK build/device tests remain pending.

Candidate Edge Function accepts the documented two consumption states only when purchaseState is paid and the provider's payload matches a server order; unique receipt and account/order checks remain mandatory. This avoids dependence on conflicting legacy examples for the consumption-state mapping. This server change is staged only, not deployed. The signed receipt and API must be tested before deployment. CI compiles an unsigned, billing-disabled candidate; it must never be published as a release.

## Web synchronization
Updated to main commit 2eae5bec8c324fce94783ac9b1c4919c750a9839; preserved native billing integration and disabled flags. Packaged Three.js modules, local fonts and images; native WebView serves these only from the trusted asset origin. CI checks the APK includes required assets. Device testing and release signing remain pending.
