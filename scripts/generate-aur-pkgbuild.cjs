'use strict';

const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--version' && argv[i + 1]) out.version = argv[++i].replace(/^v/, '');
    else if (argv[i] === '--pkgrel' && argv[i + 1]) out.pkgrel = argv[++i];
    else if (argv[i] === '--sha256' && argv[i + 1]) out.sha256 = argv[++i];
    else if (argv[i] === '--outdir' && argv[i + 1]) out.outdir = argv[++i];
  }
  return out;
}

function main() {
  const root = path.resolve(__dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const args = parseArgs(process.argv.slice(2));
  const version = args.version || pkg.version;
  const parsedPkgrel = Number.parseInt(args.pkgrel || '1', 10);
  const pkgrel = Number.isFinite(parsedPkgrel) && parsedPkgrel > 0 ? parsedPkgrel : 1;
  const sha256 = args.sha256 || 'SKIP';

  const pkgbuild = `# Maintainer: QuBI <qu@qubirpi3b.tk>
pkgname=qbrowse-bin
pkgver=${version}
pkgrel=${pkgrel}
pkgdesc="Privacy-first desktop browser powered by an in-process Rust core"
arch=('x86_64')
url="https://github.com/Qu-Bi/QBrowse"
license=('MIT')
depends=('gtk3' 'nss' 'alsa-lib' 'libxss' 'libxtst' 'libnotify' 'libsecret')
optdepends=('tor: system Tor daemon fallback')
provides=('qbrowse')
conflicts=('qbrowse')
options=('!strip')
source=("qbrowse_\${pkgver}_amd64.deb::https://github.com/Qu-Bi/QBrowse/releases/download/v\${pkgver}/qbrowse_\${pkgver}_amd64.deb")
sha256sums=('${sha256}')

package() {
  bsdtar -xf "\${srcdir}/qbrowse_\${pkgver}_amd64.deb" data.tar.*
  bsdtar -xf data.tar.* -C "\${pkgdir}"
  chmod 4755 "\${pkgdir}/opt/QBrowse/chrome-sandbox" 2>/dev/null || true
  install -dm755 "\${pkgdir}/usr/bin"
  ln -sf /opt/QBrowse/QBrowse "\${pkgdir}/usr/bin/qbrowse"
}
`;

  const srcinfo = `pkgbase = qbrowse-bin
\tpkgdesc = Privacy-first desktop browser powered by an in-process Rust core
\tpkgver = ${version}
\tpkgrel = ${pkgrel}
\turl = https://github.com/Qu-Bi/QBrowse
\tarch = x86_64
\tlicense = MIT
\tdepends = gtk3
\tdepends = nss
\tdepends = alsa-lib
\tdepends = libxss
\tdepends = libxtst
\tdepends = libnotify
\tdepends = libsecret
\toptdepends = tor: system Tor daemon fallback
\tprovides = qbrowse
\tconflicts = qbrowse
\toptions = !strip
\tsource = qbrowse_${version}_amd64.deb::https://github.com/Qu-Bi/QBrowse/releases/download/v${version}/qbrowse_${version}_amd64.deb
\tsha256sums = ${sha256}

pkgname = qbrowse-bin
`;

  const outDir = args.outdir
    ? path.resolve(args.outdir)
    : path.join(root, 'packaging', 'aur');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'PKGBUILD'), pkgbuild, 'utf8');
  fs.writeFileSync(path.join(outDir, '.SRCINFO'), srcinfo, 'utf8');
  console.log(`[generate-aur-pkgbuild] Wrote PKGBUILD and .SRCINFO to ${outDir} (v${version})`);
}

main();
