# How to Build the FLEDX Rider Android `.apk`

Because Android `.apk` compilation requires Flutter SDK + Android SDK + Java JDK (~3 GB of Android build tools), `.apk` binaries are compiled either on your computer or automatically in the cloud via GitHub Actions.

---

## Option 1: Build `.apk` in the Cloud (Free, No Android Studio Required)

1. Download the Flutter Rider App ZIP from the FLEDX Admin Panel (`/admin` -> **Apps Script & Flutter Code** tab -> **Download Flutter App ZIP**).
2. Create a free GitHub repository and upload the extracted contents of `flutter_rider_app/` (make sure `.github/workflows/build_apk.yml` is included).
3. Open your GitHub repository -> click **Actions** -> select **Build FLEDX Rider APK** -> click **Run workflow**.
4. Enter your deployed Google Apps Script Web App URL (or your hosted server `/api/fledx` URL) in `fledx_api_url`.
5. Wait ~3 minutes -> download **FLEDX-Rider-App-APK** (`app-release.apk`) and share it with your riders on WhatsApp or your website!

---

## Option 2: Build `.apk` Locally on Windows / Mac / Linux

1. Install **Flutter SDK** (`https://docs.flutter.dev/get-started/install`) and **Android Studio** (with Android SDK).
2. Extract `flutter_rider_app/` and open a terminal inside it:
   ```bash
   flutter create . --platforms=android --org com.fledx.rider --project-name fledx_rider_app
   flutter pub get
   flutter build apk --release --dart-define=FLEDX_API_URL=https://YOUR_WEB_APP_URL/api/fledx
   ```
3. Your installable APK will be generated at:
   ```
   build/app/outputs/flutter-apk/app-release.apk
   ```

---

## Option 3: Instant Install Without `.apk` (Already Live Now!)

Riders do **not** have to wait for an `.apk`! The web Rider App at `/` is now a full **Installable Mobile Web App (PWA)**:
- **Android (Chrome):** Open the Rider App link -> tap **Install App** (or Chrome `⋮` -> **Install app**).
- **iPhone (Safari):** Open the Rider App link -> tap **Share** -> **Add to Home Screen**.
