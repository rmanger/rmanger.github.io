# Blood Tests (Android + iOS)

Starts with **no data**. Import a pathology PDF to chart results against reference ranges; everything is stored on the device only (nothing is uploaded).

## Publishing the web app (GitHub Pages)
Source lives here in `blood-tests-app/`; the site that GitHub Pages serves is the sibling folder `../blood-tests-pwa/`.
```
npm install        # once
npm run release    # builds www/ and copies it into ../blood-tests-pwa
```
Then commit and push the repo. Do not commit personal results or PDFs.

## One-time setup (any computer)
1. Install Node.js 20+.
2. `npm install`
3. `npm run build && npx cap sync`

## Android
Requires Android Studio. The `android/` and `ios/` folders are not stored in git; create them once with `npx cap add android` / `npx cap add ios`.
1. `npx cap open android`, let Gradle sync.
2. Plug in your phone (USB debugging on) and press Run, or Build > Build Bundle(s)/APK(s) > Build APK(s).
3. For the Play Store: Build > Generate Signed Bundle.

## iOS (needs a Mac with Xcode and CocoaPods)
1. `npx cap add ios` (first time only), then `npx cap sync ios` (runs `pod install`)
2. `npx cap open ios`
3. In Xcode, select the App target > Signing & Capabilities > choose your Team, then Run on your iPhone.
4. A free Apple ID installs for 7 days; TestFlight/App Store needs the paid Developer Program.

## Before publishing
- Change the app id `com.example.bloodtests` in `capacitor.config.json` (and re-run `npx cap sync`; for an already-generated project also update `android/app/build.gradle` and the iOS bundle identifier).
- Icons/splash: replace files in `assets/` and run `npx capacitor-assets generate`.

## Try it in a desktop browser
`npm run build && npm run web` then open http://localhost:5173

## Notes
- Reference ranges come from `src/catalog.js`. Edit then `npm run build && npx cap sync`.
- Data is stored in app storage on the device; uninstalling the app deletes it. There is no export/backup yet.
