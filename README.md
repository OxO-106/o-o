# o-o

A personal, offline music player for iPhone. It runs as a Home Screen web app (PWA), with no App Store, no server and no account. Your music is stored on the phone, inside the app.

**App:** https://oxo-106.github.io/o-o/

## Install on iPhone
1. Open the link above in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open **o-o** from the Home Screen icon. Always use the icon, not the Safari tab: Home Screen apps get their own storage that iOS doesn't auto-clear.
4. Go to **Library → Import music** and pick songs, a .zip or a folder from the Files app.

After the first open, the app works fully offline. When a new version is published, a banner offers to reload.

**Important:** deleting the Home Screen icon deletes the imported music too. Export a backup (Settings) to keep playlists, likes and history.

## Features
- Songs, Albums, Artists, Playlists, Liked Songs, Recently Played
- Instant search
- Discover tab (needs internet): the Billboard Hot 100 with rank changes, week-by-week browsing, song and artist info
- Playlist Maker: pick a genre, then popular singers, then their best-known songs, and save the list. Singers and songs come from QQ Music first, then Deezer and Apple. Or search an album, show or game and pick from its soundtrack
- Queue: play next, add to queue, reorder
- Shuffle and repeat
- Background playback and lock-screen controls
- Import of MP3, M4A/AAC, ALAC, FLAC, WAV and AIFF, plus .zip archives; duplicates are skipped
- Backup and restore of playlists, likes and history as JSON

## Develop
```
npm install
npm run dev      # http://localhost:5173/o-o/
npm test
npm run build    # production build in dist/
npm run icons    # regenerate public/icons
```
Every push to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`.

See [SPEC.md](SPEC.md) for the design decisions.
