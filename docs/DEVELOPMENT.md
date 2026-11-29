# Development guide

## Requirements

Use Node.js 22, npm, Java 21, Android Studio with an Android SDK, and Firebase CLI for emulator or deployment work. Run commands from the repository root. Install dependencies with `npm ci`.

Copy `config/.env.example` to `.env.local` and fill in the Firebase web app values for the project you are authorized to use. Keep local configuration, keystores, credentials, and personal data out of Git. Google sign-in on Android also requires the correct Firebase/Google OAuth configuration for the app's package name and signing certificate.

## Repository map

- `app/`: React ledger application, screens, shared components, local assets, and tests.
- `website/`: public landing page and download link.
- `android/`: Capacitor Android project and native integration.
- `firebase/`: Firestore security rules, indexes, and emulator tests.
- `config/`: Vite, ESLint, formatting, and environment templates.
- `releases/`: archived release artifacts; GitHub Releases supplies published downloads.

## Running and building

- `npm run dev` serves the public website locally.
- `npm run build` builds the website into `dist/`.
- `npm run build:android` builds the ledger application into `dist/`.
- After the Android build, run `npx cap sync android`, then open `android/` in Android Studio or run `cd android && ./gradlew assembleDebug` with Java 21 and the Android SDK configured.
- A signed release build needs the original release signing key and local signing configuration. Never commit the key or passwords. A differently signed APK cannot update an installed version.

The two Vite builds both write to `dist/`. Run the Android build immediately before Capacitor sync so the APK receives the app rather than the landing page.

## Verification

Run `npm run lint`, `npm run format:check`, `npm test`, `npm run test:rules`, `npm run build`, and `npm run build:android` for a full check. Rules tests use the local Firestore emulator and Java; they do not use production data. Native changes also need an Android Gradle build and device checks. GitHub Actions runs these gates on pushes and pull requests.

For startup measurements on an attached device, run `bash scripts/benchmark-android.sh 10`. Record the device, build, and median. Android activity launch time and complete ledger loading are different measurements.

## Data and operations

`app/src/services/` writes Firestore data, `app/src/contexts/` manages account state and cached updates, and `app/src/lib/` contains ledger calculations. A transfer has two linked records. Income can be split across funds; preserve these relationships when changing ledger or deletion code. Firestore rules in `firebase/firestore.rules` and indexes in `firebase/firestore.indexes.json` must match application changes. Run emulator tests before deploying rules, and deploy only to the intended Firebase project.

Native writes may be queued while offline. Surface synchronization failures and avoid claiming a queued write has reached the server. Backups are account-specific; restore validates the file and is designed for an empty account. Review backup compatibility when changing stored fields.
