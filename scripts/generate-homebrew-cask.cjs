'use strict';

const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--version' && argv[i + 1]) out.version = argv[++i].replace(/^v/, '');
    else if (argv[i] === '--sha256' && argv[i + 1]) out.sha256 = argv[++i];
    else if (argv[i] === '--out' && argv[i + 1]) out.out = argv[++i];
  }
  return out;
}

function main() {
  const root = path.resolve(__dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const args = parseArgs(process.argv.slice(2));
  const version = args.version || pkg.version;
  const sha256Line = args.sha256 && args.sha256 !== 'no_check'
    ? `sha256 "${args.sha256}"`
    : 'sha256 :no_check';

  const cask = `cask "qbrowse" do
  arch arm: "arm64"

  version "${version}"
  ${sha256Line}

  url "https://github.com/Qu-Bi/QBrowse/releases/download/v#{version}/QBrowse-#{version}-#{arch}.dmg"
  name "QBrowse"
  desc "Privacy-first desktop browser powered by an in-process Rust core"
  homepage "https://github.com/Qu-Bi/QBrowse"

  depends_on macos: ">= :monterey"
  depends_on arch: :arm64

  app "QBrowse.app"

  caveats <<~EOS
    QBrowse macOS builds are currently ad-hoc signed. If installed without
    --no-quarantine and macOS Gatekeeper blocks launch, run:
      xattr -cr /Applications/QBrowse.app
  EOS

  zap trash: [
    "~/Library/Application Support/QBrowse",
    "~/Library/Caches/com.qbrowse.app",
    "~/Library/Preferences/com.qbrowse.app.plist",
    "~/Library/Preferences/QBrowse",
    "~/Library/Saved Application State/com.qbrowse.app.savedState",
  ]
end
`;

  const outPath = args.out
    ? path.resolve(args.out)
    : path.join(root, 'packaging', 'homebrew', 'qbrowse.rb');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, cask, 'utf8');
  console.log(`[generate-homebrew-cask] Wrote ${outPath} (v${version})`);
}

main();
