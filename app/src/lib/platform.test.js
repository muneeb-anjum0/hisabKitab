import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import capacitor from '../../../capacitor.config.json';
import firebase from '../../../firebase.json';

const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const manifest = JSON.parse(read('app/public/manifest.webmanifest'));

describe('application contracts', () => {
  it('keeps the web manifest branded and installable', () => {
    expect(manifest).toMatchObject({
      name: 'HisabKitab',
      short_name: 'HisabKitab',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait-primary',
    });
  });

  it('provides regular and maskable PWA artwork', () => {
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: '192x192', purpose: 'any' }),
        expect.objectContaining({ sizes: '512x512', purpose: 'any' }),
        expect.objectContaining({ sizes: '512x512', purpose: 'maskable' }),
      ]),
    );
    manifest.icons.forEach((icon) =>
      expect(existsSync(new URL(`../../../app/public${icon.src}`, import.meta.url))).toBe(true),
    );
  });

  it('keeps the HTML viewport safe-area aware', () => {
    const html = read('app/index.html');
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('manifest.webmanifest');
    expect(html).toContain('<title>HisabKitab</title>');
  });

  it('keeps Capacitor identity and output aligned with Android', () => {
    expect(capacitor).toMatchObject({
      appId: 'com.muneebanjum.hisabkitab',
      appName: 'HisabKitab',
      webDir: 'dist',
    });
    const gradle = read('android/app/build.gradle');
    expect(gradle).toContain('applicationId "com.muneebanjum.hisabkitab"');
    expect(gradle).toContain('outputFileName = "HisabKitab-${variant.name}.apk"');
  });

  it('keeps native authentication and system-bar safety enabled', () => {
    expect(capacitor.plugins.FirebaseAuthentication).toMatchObject({
      skipNativeAuth: true,
      providers: ['google.com'],
    });
    expect(capacitor.plugins.SystemBars).toMatchObject({ insetsHandling: 'css', style: 'light' });
  });

  it('registers native back navigation and both Android quick-action widgets', () => {
    const androidManifest = read('android/app/src/main/AndroidManifest.xml');
    expect(androidManifest).toContain('android:enableOnBackInvokedCallback="true"');
    expect(androidManifest).toContain('.HisabSquareWidget');
    expect(androidManifest).toContain('.HisabWideWidget');
    [
      'android/app/src/main/res/xml/widget_square_info.xml',
      'android/app/src/main/res/xml/widget_wide_info.xml',
    ].forEach((path) => {
      expect(existsSync(new URL(`../../../${path}`, import.meta.url))).toBe(true);
    });
  });

  it('uses native file storage and sharing for Android XLSX exports', () => {
    const exporter = read('app/src/lib/fileExport.js');
    expect(exporter).toContain("import('@capacitor/filesystem')");
    expect(exporter).toContain("import('@capacitor/share')");
    expect(exporter).toContain('Filesystem.writeFile');
    expect(exporter).toContain('files: [saved.uri]');
  });

  it('hardens release signing, WebView storage, transport, and shared files', () => {
    const gradle = read('android/app/build.gradle');
    const androidManifest = read('android/app/src/main/AndroidManifest.xml');
    const activity = read('android/app/src/main/java/com/muneebanjum/hisabkitab/MainActivity.java');
    const filePaths = read('android/app/src/main/res/xml/file_paths.xml');
    expect(gradle).toContain('signingConfig signingConfigs.release');
    expect(gradle).not.toContain('signingConfig signingConfigs.debug');
    expect(gradle).toContain('releaseBuildRequested && !signingPropertiesFile.exists()');
    expect(androidManifest).toContain('android:allowBackup="false"');
    expect(androidManifest).toContain('android:usesCleartextTraffic="false"');
    expect(activity).toContain('ApplicationInfo.FLAG_DEBUGGABLE');
    expect(activity).toContain('WebView.setWebContentsDebuggingEnabled(debuggable)');
    expect(activity).toContain('WebSettings.MIXED_CONTENT_NEVER_ALLOW');
    expect(filePaths).toContain('<cache-path');
    expect(filePaths).not.toContain('<external-path');
  });

  it('uses a thin black native scrollbar in the Android WebView', () => {
    const activity = read('android/app/src/main/java/com/muneebanjum/hisabkitab/MainActivity.java');
    const styles = read('android/app/src/main/res/values/styles.xml');
    const scrollbarThumb = read('android/app/src/main/res/drawable/webview_scrollbar_thumb.xml');
    expect(activity).toContain('View.SCROLLBARS_INSIDE_OVERLAY');
    expect(activity).toContain('setVerticalScrollBarEnabled(true)');
    expect(styles).toContain('<item name="android:scrollbarSize">2dp</item>');
    expect(styles).toContain('@drawable/webview_scrollbar_thumb');
    expect(scrollbarThumb).toContain('<solid android:color="#111111" />');
  });

  it('uses a thin black page scrollbar on the desktop website', () => {
    const styles = read('app/src/styles/global.css');
    expect(styles).toContain('html::-webkit-scrollbar');
    expect(styles).toContain('width: 3px');
    expect(styles).toContain('scrollbar-color: var(--ink) transparent');
    expect(styles).toContain('scrollbar-width: thin');
  });

  it('keeps an offline-first shell and optimistic queued ledger writes', () => {
    const worker = read('app/public/sw.js');
    const service = read('app/src/services/dataService.js');
    expect(worker).toContain("caches.match('/index.html')");
    expect(worker).toContain('fetch(event.request)');
    expect(worker).toContain(".catch(() => caches.match('/index.html'))");
    expect(service).toContain('waitForPendingWrites(db)');
    expect(service).toContain('pendingSync: true');
  });

  it('reverses transfers as protected atomic pairs', () => {
    const service = read('app/src/services/dataService.js');
    const rules = read('firebase/firestore.rules');
    expect(service).toContain('export function removeTransfer(transaction)');
    expect(service).toMatch(
      /batch\.delete\(doc\(db, ["']transactions["'], transaction\.counterpartyId\)\)/,
    );
    expect(rules).toContain('function validTransferDeletion(data, transactionId)');
    expect(rules).toContain('!existsAfter(pairPath)');
  });

  it('keeps Firebase Hosting configured as a single-page application', () => {
    expect(firebase.hosting.public).toBe('dist');
    expect(firebase.hosting.rewrites).toContainEqual({ source: '**', destination: '/index.html' });
    expect(firebase.firestore).toEqual({
      rules: 'firebase/firestore.rules',
      indexes: 'firebase/firestore.indexes.json',
    });
  });

  it('documents every required public Firebase environment key', () => {
    const keys = [...read('config/.env.example').matchAll(/^VITE_FIREBASE_[A-Z_]+(?==)/gm)].map(
      ([key]) => key,
    );
    expect(keys).toEqual([
      'VITE_FIREBASE_API_KEY',
      'VITE_FIREBASE_AUTH_DOMAIN',
      'VITE_FIREBASE_PROJECT_ID',
      'VITE_FIREBASE_STORAGE_BUCKET',
      'VITE_FIREBASE_MESSAGING_SENDER_ID',
      'VITE_FIREBASE_APP_ID',
    ]);
  });

  it('keeps Firebase policy files and the stable APK present', () => {
    [
      'firebase/firestore.rules',
      'firebase/firestore.indexes.json',
      'releases/HisabKitab.apk',
    ].forEach((path) =>
      expect(existsSync(new URL(`../../../${path}`, import.meta.url))).toBe(true),
    );
  });
});
