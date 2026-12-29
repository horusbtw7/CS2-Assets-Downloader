# Isolated Chrome integration tests

The test launches Chrome for Testing in a new scratch profile. It never connects to a personal profile. It uses the real MV3 toolbar action, popup target, service worker, scripting and downloads against local scoreboard fixtures. No npm dependency is shipped with the extension.

Run with Node 22+ and playwright-core. Verified on Windows with Node 26.15.1, playwright-core 1.66.1 and Chrome for Testing 159.0.8154.112.

```powershell
npm install --no-save --package-lock=false playwright-core@1.66.1
New-Item -ItemType Directory -Force .local
node tests/chrome.cjs "path\to\chrome.exe" .local
```

Set PLAYWRIGHT_CORE to an absolute package directory if installed elsewhere. An optional third argument after the scratch directory selects a different unpacked extension directory, such as a freshly extracted release ZIP. Each trial records screenshots, a disposable profile and files under a unique trial-* directory.

## Fixtures

The default test generates local JPEG samples. To use different JPEGs, put these filenames in the scratch directory. Only LIVE=1 enables real CDN requests for the two sample URLs in the FACEIT Save all case.

- https://distribution.faceit-cdn.net/images/4c0783eb-4e1c-4548-8ded-9067e13e9e81.jpeg
- https://distribution.faceit-cdn.net/images/af16c75c-407e-4b43-96e6-badf2646c806.jpeg

For a varied visual test, set PORTRAITS to a directory with JPEGs named 0.jpg through 9.jpg. The FACEIT preview uses [Random User test portraits](https://randomuser.me/photos) and invented scoreboard data. No portraits or demo players are bundled with the extension.

The HLTV tests default to unique transparent PNG portrait samples. Set LINEUP_SAMPLE to the supplied 829 × 527 lineup screenshot for the illustrative run. The test harness samples the ten pictured tiles in the screenshot's order, which is different from the stats order. The production extension only uses the active match's lineup images. To reproduce the illustrated preview, set HLTV_MEDIA to a directory containing furia.svg, spirit.svg and six PNG flags named kz, br, lv, ru, by and ua. The preview uses representative HTML and the [match roster](https://www.hltv.org/matches/2400792/furia-vs-spirit-pgl-major-singapore-2026), with [FURIA artwork](https://upload.wikimedia.org/wikipedia/en/a/ad/FURIA_Esports_logo.svg), [Spirit's white logo](https://teamspirit.gg/assets/logo-a2f0a3a5.svg) and [FlagCDN samples](https://flagcdn.com/). The real match, image URLs and dimensions can differ. No sample files are shipped with the extension.

## Coverage

- Chrome opens the chooser before site access. Back works on errors and while a background download runs.
- HLTV tests select the All maps totals while a map-specific table is open. They include duplicate side rows, a hidden alternate logo, unrelated flags, missing data and wrong pages. Two logo files, ten nickname flags and ten lineup portraits are compared byte for byte, including repeated countries. The fixture puts portraits in a separate table row from nicknames and mixes CSS backgrounds with lazy-loaded images. It checks ID matches with a changed name, nickname fallback with a missing ID, rejection of unrelated images and missing-source handling.
- A second match verifies separate portrait, logo and flag downloads with transparent 300 × 280 PNGs and 30 × 20 GIFs. Other tests cover selection by player and team, larger previews, individual downloads and progress after popup closure.
- FACEIT tests check score labels, both team and combined layouts, mixed PNG/WebP originals, invalid players and routes, proxies, legacy URLs, a largest-variant fallback after a 404 and retries of failed names only. The partial case checks the finished 7/10 badge title and the Retry 3 failed action.
- Folder assertions count the immediate children of the scratch Downloads directory and check readable team prefixes, dates, times and unique suffixes. Repeated saves must create distinct new directories. Retries for both sites must add files to the existing batch.
- Popup size checks compare Chrome’s viewport to the content bounds and the 380 × 370 maximum for the test rosters. The 4.0 reference screenshots show a 340 × 177 chooser, a 380 × 355 FACEIT view and a 380 × 361 HLTV view.
- Both modes run from the same Chrome toolbar action. Tests intercept requests for fixtures and never use a personal Chrome profile.

The browser tests use representative HTML. HLTV returned an HTTP 403 verification page to the clean browser during development. A real signed-in FACEIT or live HLTV download was not verified.
