# Development guide

## Setup

Use Node.js 22.12 or newer (the `.nvmrc` selects Node 22), npm, Java 21, Android Studio with an Android SDK, and the Firebase CLI for emulator or hosting work. Run commands from the repository root unless stated otherwise.

```sh
nvm use  # Optional, if you use nvm
npm ci
cp config/.env.example .env.local
```

Fill in your Firebase web app values in `.env.local`. Android Google sign-in also needs the correct OAuth configuration for the package name and signing certificate. Keep credentials, local configuration, keystores, and personal ledger data out of Git.

## Repository map

| Path                      | Responsibility                                                                    |
| ------------------------- | --------------------------------------------------------------------------------- |
| `app/`                    | React Android interface, components, and tests                                    |
| `app/src/lib/`            | Ledger calculations, notification helpers, monthly workbooks, and cache utilities |
| `app/src/services/`       | Firebase reads, writes, and queued operations                                     |
| `app/src/contexts/`       | Account state, cached data, and optimistic updates                                |
| `website/`                | Public landing page and grouped screenshot galleries                              |
| `android/`                | Capacitor project, Java notification listener, widgets, and native tests          |
| `firebase/`               | Firestore access rules, indexes, and emulator tests                               |
| `config/`                 | Vite, lint, formatting, and environment templates                                 |
| `releases/HisabKitab.apk` | Copy of the latest published signed APK                                           |

## Architecture

```mermaid
flowchart LR
  Screens[React screens] --> State[Account state]
  State --> Cache[Device ledger cache]
  State --> Service[Data service and queued writes]
  Service <--> Firestore[Authenticated Firestore]
  Alerts[Android bank notifications] --> Listener[Java notification listener]
  Listener --> Queue[Private device review queue]
  Queue --> Review[Review screen]
  Review --> State
```

Notification capture can run while the app is closed. Captured entries reach the ledger only after review. The public website is built separately and links to the signed APK on GitHub Releases.

## Run and build

```sh
npm run dev                         # Public website
npm run dev:app                     # Ledger UI
npm run build                       # Website → dist/
npm run build:android               # Android UI → dist/
npx cap sync android                # Copy Android UI into the native project
```

Both builds write to `dist/`. Always build the Android UI immediately before Capacitor sync; build the website immediately before hosting deployment. Do not run sync while Gradle is building.

For a debug APK, run `./gradlew assembleDebug` inside `android/` with Java 21 and the Android SDK configured. Signed releases require the original signing key and `~/.config/hisabkitab/signing.properties`. A differently signed APK cannot update the installed app.

## Checks

```sh
npm run lint
npm run format:check
npm run check:repo
npm test
npm run test:rules
npm run build:android
npx cap sync android
(cd android && ./gradlew testDebugUnitTest assembleDebug)
npm run build
```

`npm run check` runs lint, formatting, repository checks, app tests, and the website build. `check:repo` verifies version alignment, the archived APK checksum, download URLs, and local documentation links.

Firestore tests use a local emulator and Java, without production data. GitHub Actions checks formatting, release consistency, app and native unit tests, rules, platform contracts, and both builds. Action versions are pinned to reviewed commit SHAs with version comments. Check changed phone flows on a real device, including keyboard behavior and both themes.

For startup measurements, run `bash scripts/benchmark-android.sh 10` with a connected device. Record device, build, and median; activity launch time is different from the complete ledger load measured by `hk-ledger-startup`.

## Data behavior to preserve

- Transfers have linked records; split income has separate fund allocations. Preserve their relationships in calculations, edits, and deletion.
- A monthly book separates opening balance, new income, spending, and adjustments. Excel exports include Summary and Ledger sheets, typed dates and amounts, and running-balance formulas.
- Safe to Spend is `min(available balance, max(0, monthly income × plan percentage − monthly spending))`. Carry-forward is not new income. Turning the card off hides the estimate, without changing the ledger or saved percentage.
- Bank notifications use native app matching and configurable spent/received patterns. Two distinct matching words can identify a pattern. Captured payments wait for review; unknown currency notifications can be kept as new patterns or ignored. Permission to read notifications and the capture toggle are separate states.
- Offline changes may be queued. Surface synchronization failures and do not claim a queued write has reached the server. Backups are account-specific and designed for restoring into an empty ledger.
- Firestore rules and indexes must stay aligned with app changes. Test rules before deploying them to the intended project.

## Publish a release

1. Update the version in `package.json`, the root entries in `package-lock.json`, and `android/app/build.gradle`; increment Android `versionCode`. Update the README status, changelog, and website version label.
2. Run the checks above, then build a signed APK:

   ```sh
   npm run build:android
   npx cap sync android
   (cd android && ./gradlew testDebugUnitTest assembleRelease)
   cp android/app/build/outputs/apk/release/HisabKitab-release.apk releases/HisabKitab.apk
   (cd releases && sha256sum HisabKitab.apk > HisabKitab.apk.sha256)
   npm run check:repo
   ```

3. Verify the signature and version, test the build, and commit the source and archived APK. Push the commit and tag a versioned GitHub release at that commit.
4. Upload the signed APK with the exact asset name **`HisabKitab.apk`**. Mark the stable release as Latest. Both the README and website use `https://github.com/muneeb-anjum0/hisabKitab/releases/latest/download/HisabKitab.apk` so they follow the latest stable build.
5. Run `npm run build`, then `npx firebase-tools deploy --only hosting --project hisabkitab-a0c26` with the authorized hosting account. Hosting deployment does not require changing production Firestore rules.
6. Check the live landing page, release download redirect, and APK checksum. Confirm the repository copy and release asset are the same build.

The planned project scope is complete as of v1.3.0. Keep maintenance changes focused and document behavior changes in release notes.
