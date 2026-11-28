# Android Publishing Guide: Google Play Store & Amazon Appstore

Levelwise is configured and optimized to build production-grade, installable artifacts for both the **Google Play Store** (Android App Bundle `.aab`) and the **Amazon Appstore** (Universal `.apk`).

---

## 1. App Configuration Overview

| Property | Value | Notes |
|---|---|---|
| **Application ID / Package** | `com.levelwise.app` | Defined in `artifacts/levelwise/app.json` |
| **Version Name** | `1.0.0` | Semantic version string |
| **Version Code** | `1` | Increment with each store upload |
| **Target SDK** | API 35 (Android 15) | Compliant with Google Play 2024/2025/2026 mandates |
| **Minimum SDK** | API 24 (Android 7.0) | Covers >96% of active Android devices worldwide |
| **Architecture** | 64-bit & 32-bit (`arm64-v8a`, `armeabi-v7a`, `x86_64`) | Full Google Play 64-bit compliance |
| **Permissions** | `INTERNET` only (Network access) | Zero invasive permissions; SAF file picker used for CSVs |

---

## 2. Google Play Store Submission (AAB)

Google Play mandates **Android App Bundle (.aab)** format for all new app releases.

### 2.1 Automated GitHub Actions Build
1. In your GitHub repository, navigate to the **Actions** tab.
2. Select the **Build Android Artifacts** workflow.
3. Click **Run workflow** (or push a git tag `v1.0.0`).
4. Once completed, download the `levelwise-google-play-aab` artifact.
5. Extract the downloaded archive to find `levelwise-google-play.aab`.

### 2.2 Google Play Console Steps
1. **Create App**:
   - Go to [Google Play Console](https://play.google.com/console).
   - Click **Create app**.
   - App name: `Levelwise - Stock Price Levels & Support Resistance`
   - Default language: English (United States)
   - App or game: **App**
   - Free or paid: **Free**
2. **App Content Declarations**:
   - **Privacy Policy**: Provide URL to your privacy policy (e.g. `https://levelwise.pages.dev` or your privacy page). Levelwise stores all holdings and watchlists locally on the device; no personal data or telemetry is collected.
   - **Financial Features**: Select "Stock market / technical analysis educational tool". State that Levelwise calculates technical support and resistance levels from Yahoo Finance public daily data and is not an investment advisor or brokerage.
   - **Data Safety**:
     - Data collected: None.
     - Data shared: None.
     - Account creation: Not required.
   - **Target Audience**: 18+ (finance).
3. **Store Listing Assets**:
   - **App Icon**: 512 × 512 PNG, 32-bit color (available at `artifacts/levelwise/assets/images/icon.png`).
   - **Feature Graphic**: 1024 × 500 PNG (generate using `docs/marketing/thumbnails/exports/01-overview-landscape.png`).
   - **Phone Screenshots**: Minimum 2 screenshots (available in `docs/marketing/thumbnails/exports/`).
4. **Release Track**:
   - Navigate to **Testing** > **Internal testing** (or **Production**).
   - Create a new release and upload `levelwise-google-play.aab`.
   - Review and rollout!

---

## 3. Amazon Appstore Submission (APK)

Amazon Appstore (used on Amazon Fire tablets and Android devices) accepts **Universal APKs (.apk)** and does not require Google Play Services.

### 3.1 Automated GitHub Actions Build
1. The **Build Android Artifacts** workflow automatically generates `levelwise-amazon-appstore.apk`.
2. Download the `levelwise-amazon-appstore-apk` artifact.
3. This APK can be installed directly on any Android device or Amazon Fire tablet via `adb install` or browser download.

### 3.2 Amazon Developer Console Steps
1. Log in to [Amazon Developer Console](https://developer.amazon.com/dashboard).
2. Go to **Apps & Services** > **Add a New App** > **Android**.
3. **App Title**: `Levelwise`
4. **App Category**: Finance / Educational.
5. **Upload APK**:
   - Upload `levelwise-amazon-appstore.apk`.
   - Amazon will verify that the app does not depend on Google Mobile Services (GMS). Levelwise has zero GMS dependencies and passes automatically.
6. **Device Support**:
   - Select all Amazon Fire tablets (Fire 7, Fire HD 8, Fire HD 10, Fire Max 11) and Non-Amazon Android devices.
7. **Target Audience & Content Rating**:
   - Mature / General audience; no ads; no in-app purchases.
8. **Submit App** for review.

---

## 4. Production Keystore Setup (Optional for GitHub Actions)

The GitHub Actions workflow includes an automated release key generator for testing and immediate artifact installation. For official store release builds, supply your private signing credentials as GitHub Secrets:

1. Generate your production release keystore:
   ```bash
   keytool -genkeypair -v -storetype PKCS12 -keystore levelwise-release.keystore \
     -alias levelwise-release -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Convert the keystore file to Base64:
   ```bash
   base64 -w 0 levelwise-release.keystore > keystore-base64.txt
   ```
3. In your GitHub repository settings, go to **Secrets and variables** > **Actions** > **New repository secret**:
   - `ANDROID_KEYSTORE_BASE64`: Contents of `keystore-base64.txt`
   - `ANDROID_KEYSTORE_PASSWORD`: Keystore password
   - `ANDROID_KEY_ALIAS`: `levelwise-release`
   - `ANDROID_KEY_PASSWORD`: Key password

When these secrets exist, the GitHub Actions workflow automatically signs your AAB and APK with your official release key!
