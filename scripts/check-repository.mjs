import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const errors = [];
const check = (condition, message) => {
  if (!condition) errors.push(message);
};

try {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const gradle = read('android/app/build.gradle');
  const site = read('website/index.html');
  const readme = read('README.md');
  const download =
    'https://github.com/muneeb-anjum0/hisabKitab/releases/latest/download/HisabKitab.apk';

  check(
    lock.version === pkg.version && lock.packages[''].version === pkg.version,
    'Align package.json and package-lock.json versions.',
  );
  check(
    gradle.match(/versionName\s+"([^"]+)"/)?.[1] === pkg.version,
    'Align the Android versionName with package.json.',
  );
  check(site.includes(`v${pkg.version}`), 'Update the website release label.');
  check(readme.includes(`v${pkg.version}`), 'Update the README release label.');
  check(site.includes(`href="${download}"`), 'Point the website download to the latest APK.');
  check(readme.includes(`](${download})`), 'Point the README download to the latest APK.');

  const checksum = read('releases/HisabKitab.apk.sha256').trim();
  const digest = createHash('sha256')
    .update(readFileSync(resolve(root, 'releases/HisabKitab.apk')))
    .digest('hex');
  check(
    checksum === `${digest}  HisabKitab.apk`,
    'Regenerate releases/HisabKitab.apk.sha256 from the archived APK.',
  );

  const documents = new Set(
    execFileSync(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '*.md'],
      {
        cwd: root,
        encoding: 'utf8',
      },
    )
      .split('\0')
      .filter(Boolean),
  );
  for (const document of documents) {
    const text = read(document);
    // Check local Markdown links, reference definitions, and screenshot sources.
    const targets = [
      ...text.matchAll(/\]\(([^)]+)\)/g),
      ...text.matchAll(/^\[[^\]]+\]:\s*(\S+)/gm),
      ...text.matchAll(/src="([^"]+)"/g),
    ];
    for (const [, target] of targets) {
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target)) continue;
      const path = decodeURIComponent(target.split('#')[0]);
      if (path)
        check(
          existsSync(resolve(root, dirname(document), path)),
          `${document}: missing local link target ${target}`,
        );
    }
  }
  check(documents.size > 0, 'No repository Markdown documentation was found.');
} catch (error) {
  errors.push(error.message);
}

if (errors.length) {
  console.error(`Repository checks failed:\n${errors.map((error) => `- ${error}`).join('\n')}`);
  process.exitCode = 1;
} else {
  console.log('Repository checks passed: versions, APK checksum, download URLs, and local docs.');
}
