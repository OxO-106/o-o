# o-o — spec

A personal, offline-first music player for one user's iPhone. No backend, no payment, no App Store.

## Delivery
- PWA, installed from Safari via "Add to Home Screen".
- Static files hosted on GitHub Pages: public repo `OxO-106/o-o`, served at `https://oxo-106.github.io/o-o/`.
- Hosting is only used to install and update. After install the app runs fully offline; it never depends on a server at runtime.
- GitHub Actions builds and deploys on every push to `main`.
- When a new version is deployed, the app shows an "Update available, tap to reload" banner. It never updates silently mid-song.
- Fallback if iOS web-app audio proves unreliable: a native build on free GitHub Actions macOS runners, sideloaded with a free Apple ID (7-day re-sign). Keep app logic reusable for that.

## Target
- iPhone on iOS 27.3, Safari Home Screen web app. Single user.
- The PC is only used for development and building. Music never touches the PC.

## Music library
- Imported on the phone from the iOS Files app (iCloud Drive, On My iPhone, Downloads):
  - multi-select files (the guaranteed path)
  - .zip archives (unpacked on the phone)
  - folder picking, where iOS allows it
- Audio files stored in OPFS; metadata stored in IndexedDB (via Dexie). Request persistent storage.
- Tags and embedded cover art read on the phone with `music-metadata`.
- Formats: whatever Safari plays (MP3, AAC/M4A, ALAC, WAV, FLAC). Anything else is rejected at import with a clear message.
- Duplicates (same title + artist + album + file size) are skipped on import.
- Songs and albums can be deleted. The app shows how much storage it uses.

## Features (v1)
- Library views: Songs, Albums, Artists, Playlists, Liked Songs, Recently Played.
- Instant search across title, artist and album.
- Player:
  - mini-player plus full-screen Now Playing (swipe up), with cover art and a scrubber
  - queue: reorder, play next, add to queue
  - shuffle and repeat
  - background audio; lock-screen and Control Center controls via the Media Session API
- Playlists: create, rename, reorder, delete.
- Backup: export and import playlists, likes and play history as a JSON file (e.g. saved to iCloud Drive). Audio is re-imported from the original files.

## Online search and download
- Search shows an "Online" section under library results, from one pluggable source (`src/online/sources/`).
- Download only, never stream. A finished download goes through the normal importer (tags first, the site's title/artist/cover as fallback, duplicates skipped).
- Download queue: two downloads at a time, with progress, cancel and retry. The Downloads screen is reachable from Search and Library.
- The source is someone else's site. If it doesn't allow cross-origin requests, a CORS proxy URL can be set in Settings (convention: `{proxy}?url={encoded target}`).
- A demo source exists in dev builds only. The real site's adapter is still to be written once its URL is known.

## UI
- Dark theme with a green-ish accent (changeable later).
- Bottom tab bar: Home / Search / Library, with the mini-player above it.
- Home shows Recently Played, Liked Songs and recently added albums.
- Simple generated Home Screen icon.

## Stack
Vite + React + TypeScript, Dexie, vite-plugin-pwa, music-metadata.

## Out of scope
Streaming from online sources, recommendations, lyrics, social features, equalizer, crossfade and gapless playback.
