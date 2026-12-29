Match Downloader 4.0.0 • FACEIT & HLTV

Install or update in Chrome

1. Keep extension/ in a permanent folder. For a ZIP install, extract the
   archive first. Select the folder containing manifest.json.
2. Open chrome://extensions and enable Developer mode.
3. Choose Load unpacked and select that folder. Pin Match Downloader.
   If updating in place, replace the files in the same folder and click
   Reload on the extension card. Disable any old copy loaded elsewhere.

Every click starts with a choice

Select FACEIT or HLTV. The back arrow returns to the chooser, including
during a download. The v2 one-click setting has been removed. Save all in
the header downloads everything after you choose a site. The orange button
downloads only your selection. Nothing downloads just by opening the popup.

Where files go

Each new save creates one folder directly in Chrome’s configured download
location. Its name includes the teams, local date and time, and a short
random suffix to distinguish repeated saves, even in the same second.

    FURIA vs Spirit - 2026-12-29 09-15-00 eacc42

There is no extra site folder. Retry puts failed files into the same batch.
Another press of Download, Save all or the individual preview's Download
starts a new batch. Existing downloads stay untouched. A folder appears
when Chrome saves the first successful file. Chrome's own save prompts
or other download managers can affect where the browser puts files.

HLTV • Lineup portraits, logos and flags

Open the HLTV match, allow the Lineups and Match stats sections to load,
then choose HLTV. All 22 selects ten portraits, two logos and ten flags
for a full five-on-five match. Click a filter to select just that category,
a team control to toggle a team, or a portrait, flag or logo to toggle one.
The portrait and flag are independent. Hover over either for its magnifier.
The top Save all button always saves the complete match.

The extension reads team logos and flags from the All maps totals, skipping
individual maps and side breakdowns. It matches the Lineups photographs by
player ID, falling back to nickname when an ID is absent. Lineup order can
differ from the stats. Missing or unmatched photos are marked No photo.
Try scrolling to Lineups and refreshing the roster if images are still loading.
If stats are unavailable, choose All maps and Both once the match has results.

In the FURIA vs Spirit match folder, a complete save includes

    logos\       FURIA and Spirit, in the site's visible theme
    portraits\   One image per nickname, such as donk.png
    flags\       One flag per nickname, even for repeated countries

Only selected categories appear. For portraits the extension tries the
original HLTV image without its thumbnail crop, background or size parameters,
then the available page variants. It keeps source bytes and transparency
when supplied. It never fabricates a portrait or removes a background.
Original logos are preferred over resized versions. Flags retain their
proportions. If the source request fails, a loaded same-origin flag can
be saved as PNG at its intrinsic dimensions. Site verification, missing
files or unsupported SVG elements can prevent individual downloads.

FACEIT • Player avatars

Open a FACEIT CS2 match, choose FACEIT and wait for Stats. On the match
overview, choose Open scoreboard, then reopen the extension and select
FACEIT. Both five-player teams start selected. A combined table stays in
one group. Scores appear only if the page labels both teams' scores.

FACEIT saves nickname files directly inside the new match folder.
If team names are unavailable, the folder uses the first nickname and
short match ID. The extension tries the original avatar, then available
CDN variants. Missing custom avatars and invalid images are skipped.
If roster detection fails, choose General and Sort by team in Stats,
wait for all ten rows and refresh.

Preview and download

Hover or use Tab to reveal the magnifier. The larger view shows the format
and dimensions when available. Download in that view saves one file.
Downloads
support JPEG, PNG, GIF, WebP, AVIF and static HLTV SVGs up to 16 MiB each.

You can close the popup while downloads run. Reopen it and select the site
for current progress, or check chrome://downloads. The toolbar badge counts
completed files. Show in folder reveals the last saved file. Review failures
lists unsaved files and Retry tries just those names against the current match.

Privacy and permissions

activeTab and scripting read the selected match in the current tab after
you choose the site. downloads saves files and checks completion. Permanent
image permissions cover only img-cdn.hltv.org, distribution.faceit-cdn.net
and assets.faceit-cdn.net. The active HLTV tab grants temporary access to
its flags. Requests omit credentials and referrers. No tracking, remote
code, stored mode or persistent roster database. Chrome keeps download history.

See tests/README-tests.md for browser tests and preview sources. The ZIP
contains only the runtime files.

Local interface assets

The chooser uses Valve’s CS2 icon. The FACEIT mark comes from Simple Icons
and the HLTV site icon from Google's favicon cache. The three files ship
inside extension/ and do not require network access to render.

https://cdn.fastly.steamstatic.com/apps/csgo/images/csgo_react/global/cs2_icon_color_512x512.png
https://cdn.simpleicons.org/faceit/ff5500
https://www.google.com/s2/favicons?domain=hltv.org&sz=128
