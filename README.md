# csrift.xyz

The website for **voltheme by csrift**: glass themes for Discord and Spotify on Windows.

Static site, no build step: `index.html` and `assets/`. The download button serves `download/voltheme-setup.exe`, a small web installer. It reads `download/app/manifest.txt` (version, then number of parts), downloads `download/app/part1.bin`… from www.csrift.xyz, joins them into a 7z archive and installs voltheme to `%LOCALAPPDATA%\Programs\voltheme`.

To publish an update, replace the parts and the manifest. The installer itself does not need to change.
