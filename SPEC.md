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

## Playback
- Two audio elements take turns: the next song waits, already loaded, in the standby one.
- Between songs (Settings → Playback): **Gapless** (default; the next song starts the moment one ends), **Crossfade** (3, 6 or 10 s, equal-power; skipped for songs under 30 s) or **Off** (the original one-element behaviour). If iOS refuses to start the standby element, the song plays in the element that was playing instead.
- **Even out volume** (off by default): every song is brought to about -16 LUFS (BS.1770 integrated loudness), never boosted into clipping. Uses ReplayGain track tags read at import; songs without them are measured the first time they play or are queued next (songs over 15 minutes are skipped), and the result is saved on the track.
- Crossfade and Even out volume route sound through Web Audio (iOS has no other way to change volume). The graph is created only when one of them is turned on; Settings warns to turn them off if playback stops on the lock screen.
- Sleep timer in Now Playing: 15–90 minutes (fades out over 6 s when Web Audio is on) or at the end of the current song.
- Songs of 20 minutes or more (mixes, live sets) remember where you stopped and resume there.

## Listening stats
- Library → Listening stats: 7 days, this month, this year or all time.
- Time listened (estimated from song lengths) with the change from the same span before; plays, songs, artists, first listens, days listening, day streak; top 5 songs, artists and albums; plays by hour of day and by weekday; lyrics languages (Japanese, Chinese, other, none).
- Computed on the phone from the play history (a play counts after 30 s), so it is also restored with a backup.
- Backup: export and import playlists, likes and play history as a JSON file (e.g. saved to iCloud Drive). Audio is re-imported from the original files.

## Lyrics
- Read from the song file's tags at import (plain or time-synced), or from a matching .lrc file imported with the song or later (same file name, original file name, [ti]/[ar] tags, or "Artist - Title").
- Now Playing has a lyrics view: synced lyrics highlight and follow the song (tap a line to jump there); plain lyrics scroll.
- Missing or poor lyrics can be searched online on demand (LRCLIB, lrclib.net). This is the app's only network feature; the chosen lyrics are saved to the song and work offline.
- Settings → Lyrics scans songs imported before lyrics support.

## Pronunciation helper (ported from the uwu project)
- Japanese lyrics (detected from the kana in the whole lyrics, like uwu) show readings above the lines; one switch hides them everywhere.
- Chinese lyrics show no readings by default, since many are Mandarin. Cantonese readings are turned on per song from the lyrics view, and that choice is kept in the backup.
- Cantonese: uwu's toneless pinyin-style Jyutping spelling, using the to-jyutping library (ships with the app, works offline).
- Japanese: furigana over kanji plus a romaji line, using uwu's okurigana, romaji and sung-reading rules on top of kuromoji. Its ~12 MB dictionary downloads the first time Japanese lyrics are shown and is then cached for offline use. The build copies it from node_modules into the site; it isn't committed.

## UI
Two looks, switchable any time in Settings (remembered on the phone):
- **Paper** (default, v3): Simplified Chinese, 京华老宋体, palette 象牙白 + 霜地, one shared system on every page — six text sizes (32/22/17/15/13/11), 24px margins, 48px rows, one header, one row style (number · title · dotted leader · details), three button kinds (solid ink, outline, icon). Home, Search and Library share the header, mini player and underline tab bar; the receipt is kept for Now Playing and Lyrics. Lyric readings are in columns (reading / word / romaji by syllable). Deeper screens reuse the Classic layouts in Paper colours, with all text in Simplified Chinese.
- **Classic**: English UI, except the lyrics view, which uses Simplified Chinese labels and the same column readings as Paper. The original dark theme with a changeable accent colour, tab bar Home / Search / Library, Home with Recently Played and recently added albums.
- The font is cut into ~250 KB pieces by unicode-range (scripts/make-font.py → public/fonts/kinghwa, committed); pages fetch only the pieces they use, and the rest are fetched once in the background and cached for offline use.
- Simple generated Home Screen icon.

## Stack
Vite + React + TypeScript, Dexie, vite-plugin-pwa, music-metadata.
