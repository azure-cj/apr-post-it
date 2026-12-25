// After `tauri build --target universal-apple-darwin` (.github/workflows/mac.yml): the Mac files
// to attach to a release, in upload/. The .dmg goes under a name with no spaces, beside the
// Windows installer's. When the build was signed with the updater key and the release's
// latest.json is here, the Mac's update is added to it, and the Windows entry stays as it was.

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = 'azure-cj/apr-post-it';

const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
const { productName, version } = conf;
const bundle = 'src-tauri/target/universal-apple-darwin/release/bundle';
const upload = 'upload';
mkdirSync(upload, { recursive: true });

copyFileSync(
  join(bundle, 'dmg', `${productName}_${version}_universal.dmg`),
  join(upload, `APG-Post-It_${version}_universal.dmg`),
);

const update = join(bundle, 'macos', `${productName}.app.tar.gz`);
if (existsSync(`${update}.sig`) && existsSync('latest.json')) {
  const latest = JSON.parse(readFileSync('latest.json', 'utf8'));
  if (latest.version !== version) {
    console.error(`latest.json is for ${latest.version}, but this build is ${version}.`);
    process.exit(1);
  }
  const name = `APG-Post-It_${version}_universal.app.tar.gz`;
  copyFileSync(update, join(upload, name));
  const mac = {
    signature: readFileSync(`${update}.sig`, 'utf8').trim(),
    url: `https://github.com/${REPO}/releases/download/v${version}/${name}`,
  };
  latest.platforms['darwin-aarch64'] = mac;
  latest.platforms['darwin-x86_64'] = mac;
  writeFileSync(join(upload, 'latest.json'), `${JSON.stringify(latest, null, 2)}\n`);
} else {
  console.log('No updater key here, so installed Macs are not offered this version by themselves.');
}
