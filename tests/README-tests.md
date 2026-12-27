# Chrome integration test

Tested with Node 24.19, playwright-core 1.66.1 and Chrome for Testing 159.0.8154.112 on Windows. No test dependency is required for the extension.

Use a scratch folder and a local installation of playwright-core. If necessary set the PLAYWRIGHT_CORE environment variable to the absolute package directory. Download these two public FACEIT CDN samples to the scratch folder with their original filenames.

- https://distribution.faceit-cdn.net/images/4c0783eb-4e1c-4548-8ded-9067e13e9e81.jpeg
- https://distribution.faceit-cdn.net/images/af16c75c-407e-4b43-96e6-badf2646c806.jpeg

Run from tests with a Chrome for Testing executable, not your regular browser profile.

    node chrome.cjs "path\to\chrome.exe" "path\to\scratch"

Set LIVE=1 to fetch the two sample avatars from the real CDN in the full-roster case. Otherwise all images come from local fixtures. Each run creates a fresh trial directory with its own test profile and download folder.

## Verified

The open match in Chrome exposed two tables containing five player cells each, with the ten names used by the test. The isolated browser received an HTTP 403 verification challenge on that match. Tests therefore use representative scoreboard HTML and replacement images. They do not claim a live download of those ten players' own avatars.

Chrome's extension toolbar action passed the two-team and combined fixtures. All ten named JPEG files matched the live sample response bytes. A second test checked ten distinct PNG and WebP files byte for byte. It covered both FACEIT image proxy hostnames, legacy users_avatars paths, possessive labels, and a 404 with a largest-variant fallback. The fixtures include unrelated profiles, rank icons, frames, team avatars and a kicked player.

Double-click protection and repeat downloads passed. The partial case saved seven files and reported the other three. Nine-player and duplicate rosters and an incorrect route made zero worker image requests.
