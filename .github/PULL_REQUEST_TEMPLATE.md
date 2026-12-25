## Summary

<!-- Describe what this PR changes and why. -->

## Related Issues

<!-- e.g. Fixes #123 -->

## Area Affected

- [ ] Desktop UI (`src/`)
- [ ] Electron Main / Preload (`electron/`)
- [ ] Rust Core (`rust/crates/`)
- [ ] Android App (`android/`)
- [ ] Docs / CI / Build scripts

## Verification

<!-- Check the commands you ran and passed. -->

- [ ] `npm run build` (or `npx vite build` / `npm run build:preload` as applicable)
- [ ] `cargo test --workspace --release --manifest-path rust/Cargo.toml`
- [ ] `node tests/verify_rust_parity.cjs`
- [ ] `node test_linux_updater.cjs`
- [ ] `./android/gradlew -p android testDebugUnitTest assembleDebug --no-daemon`

## UI / UX Checklist (if applicable)

- [ ] Uses QBrowse Liquid Glass surfaces (no flat opaque popups or native `alert`/`confirm`)
- [ ] Works in both Light and Dark themes (and respects dynamic `--accent` / `SurfaceMode`)
- [ ] User-facing desktop strings routed through `useTranslation()` (`src/i18n/`)

## Screenshots / Recordings

<!-- Optional: attach before/after screenshots for UI changes. -->
