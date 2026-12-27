FACEIT Avatar Downloader 1.1.0

Install once in Google Chrome

1. If using the ZIP, extract it to a folder you will keep.
2. Open chrome://extensions and turn on Developer mode.
3. Click Load unpacked and select the extension folder containing manifest.json.
4. Pin FACEIT Avatar Downloader from Chrome's Extensions menu.

Use

Open a FACEIT CS2 match, choose Stats and wait for the player tables.
Click the avatar icon once. The badge counts completed downloads.
A green 10 means all ten files are saved.

Example scoreboard
https://www.faceit.com/en/cs2/room/1-94262435-7528-4624-899a-7fd822e29eb7/scoreboard

Look in your Chrome download folder under FACEIT\<lobby folder>\.
Each lobby gets its own readable folder name:
  team_Magnojezzz_vs_team_-Obvious-_94262435
If team headers aren't visible (e.g. one combined table), it falls back to:
  Magnojezzz_lobby_94262435
Files save in scoreboard order using each player's nickname and actual image
format, e.g. donk666.jpg. Re-clicking the same lobby overwrites cleanly instead
of creating "(1)" duplicate copies.

If something goes wrong

An orange badge shows the saved count or ! if the scoreboard could not be read.
A brief error lists failed players. Hover over the icon for the full message.
For a roster error, use General and Sort by team. Wait until all ten rows load.
Chrome's Downloads page (Ctrl+J) shows interrupted or pending downloads.

The extension tries the original FACEIT CDN image first and then available
variants. It keeps the returned bytes without resizing or converting them.
Missing custom avatars, unsupported sources and invalid files are skipped.
Supported images are JPEG, PNG, WebP, GIF and AVIF up to 16 MiB each.

The extension reads the active scoreboard only when clicked. It needs download
access to create the match folder and check completion, plus access to the
distribution.faceit-cdn.net and assets.faceit-cdn.net image servers. It does
not request credentials, keep an account database or change Chrome settings.
