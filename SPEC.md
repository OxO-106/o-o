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

## Lyrics
- Read from the song file's tags at import (plain or time-synced), or from a matching .lrc file imported with the song or later (same file name, original file name, [ti]/[ar] tags, or "Artist - Title").
- Now Playing has a lyrics view: synced lyrics highlight and follow the song (tap a line to jump there); plain lyrics scroll.
- Missing or poor lyrics can be searched online on demand (LRCLIB, lrclib.net). The chosen lyrics are saved to the song and work offline.
- Settings → Lyrics scans songs imported before lyrics support.

## Pronunciation helper (ported from the uwu project)
- Japanese lyrics (detected from the kana in the whole lyrics, like uwu) show readings above the lines; the kana and the romaji can each be hidden, everywhere.
- Chinese lyrics show no readings by default, since many are Mandarin. Cantonese readings are turned on per song from the lyrics view, and that choice is kept in the backup.
- Cantonese: uwu's toneless pinyin-style Jyutping spelling, using the to-jyutping library (ships with the app, works offline).
- Japanese: furigana over kanji plus a romaji line, using uwu's okurigana, romaji and sung-reading rules on top of kuromoji. Its ~12 MB dictionary downloads the first time Japanese lyrics are shown and is then cached for offline use. The build copies it from node_modules into the site; it isn't committed.

## Discover (online)
- A fourth tab, Discover / 发现. It needs a connection; the rest of the app stays offline. Nothing here plays audio: it is song facts only.
- Billboard Hot 100 from the open weekly archive github.com/mhollingshead/billboard-hot-100 (via jsDelivr). Shows rank, movement (▲/▼, NEW, RE), peak and weeks on chart; filters (Top 10, Climbing, Falling, New & back); week highlights (No. 1, biggest jump/drop, top debut, longest run); previous and next weeks. The latest chart is kept in localStorage for offline viewing.
- Song page: this week / last week / peak / weeks, a rank line over the last 16 weeks, album, length, release date, label and genre (Deezer), and a Wikipedia summary. Each credited artist links to an artist page: picture, fans and albums (Deezer), Wikipedia bio, their songs on this week's chart, and most popular songs.
- Playlist Maker: type a genre (English or Chinese, with aliases like k-pop, rnb, 说唱) or tap one to get its most popular singers. The buttons are a fixed set of 21 (GENRE_BUTTONS), with the Chinese genres labelled in Chinese; any other genre can still be typed. Mandopop, Cantopop, Chinese hip-hop, folk, rock and R&B, Gufeng, Taiwanese, J-pop and K-pop come from QQ Music: its singer lists, or for Cantopop, Gufeng and Taiwanese the singers who appear in the most of its playlists. A genre typed in Chinese that is one of these (说唱, 民谣, 摇滚, 流行) means the Chinese one. So do the Western Pop, Rap/Hip Hop, Rock, R&B, Electro, Folk, Jazz, Country, Classical and Blues. The rest of the buttons (Dance, Alternative, Films/Games, Metal) and any other genre typed in (shoegaze, city pop…) are answered with the singers who appear in the most of the top matching Deezer playlists, since Deezer's own artist list is the same for every genre. Any singer can also be typed in; QQ Music and Deezer are searched together, QQ Music's answer first. A singer's songs come most popular first, with QQ Music's songs and order for every singer it has, including ones found on Deezer: Chinese singers are matched by name, others only if the two services share a song title, so namesakes aren't mixed up. Singers QQ Music lacks, and everyone when it can't be reached, are ranked by Apple (Apple's iTunes Search ranking, asked in the store that fits the singer's script: Japan for kana, Korea for Hangul, Taiwan for Chinese, otherwise the US; each song matched to Deezer for cover and length, or shown with Apple's details if Deezer has no match; Deezer's own ranking fills in after and is the fallback), one version each, five at a time; once all five shown are added, five more appear. The list being built and saved lists are stored in localStorage; a saved list can be copied as text or turned into a real playlist. That playlist stays linked to the list: songs already in the library go in, the rest are shown under Missing, and each is put in its place in the playlist when a matching song is imported (checked after every import, after a restore and at start). A song deleted from the library goes back to Missing; one the user takes out of the playlist doesn't come back. Songs are matched by title and lead artist, ignoring brackets and featured artists, with Traditional and Simplified Chinese treated as the same (OpenCC's character table) and under every name the singer goes by (Jay Chou / 周杰倫, from Apple).
- Playlist Maker album search: type an album, show or game (塞尔达传说, Attack on Titan, 甄嬛传) and pick tracks from an album, or add all of them. QQ Music, Deezer and Apple are asked together; official soundtracks come first, covers, remixes, singles and audio dramas last. When none of them has a soundtrack or the very album typed (games, mostly), or on request, MusicBrainz is searched for soundtracks in its own section, so its slowness never holds up the rest. MusicBrainz gets one request at a time, over a second apart, and is retried when it says it's busy. Covers for its albums come from the Cover Art Archive.
- Deezer and QQ Music are called over JSONP (no CORS); QQ Music's is its web player's own undocumented API, so everything that uses it falls back to Deezer and Apple; Wikipedia's REST summary and iTunes Search allow fetch. Only names the user types or taps are sent.

## UI
Two looks, switchable any time in Settings (remembered on the phone):
- **Paper** (default, v4): English interface, 京华老宋体, and a choice of three low-saturation palettes in Settings (Paper only): Graphite (pure greys), Slate (grey-blue accent), Sage (grey-green accent, the default). The accent marks what's active: progress, the liked heart, ▸ on the playing song, links. One shared system — six text sizes (32/22/17/15/13/11), 24px margins, 48px rows, one header, one row style (number or icon · title · details, no dotted leaders), three button kinds (solid ink, outline, icon). Home: Liked Songs and Shuffle, Recently Played as a three-across cover shelf, Most Played (by play count), Recently Added albums. Search: two-line results that say where a song matched. Library: Browse with icons, then playlists with covers. Albums are a printed track list (number, title, time, ⋯ per song, total). The receipt is kept for Now Playing and Lyrics.
- Now Playing (Paper): a square cover that opens the lyrics when tapped, the title with a like heart, artist · album · year · play count, the line being sung, the progress bar, Up Next, then the controls. Its ⋯ menu: Play on… (the AirPlay picker, Safari only), Remove from Liked Songs (when liked), Add to playlist…, Remove from [playlist] (when playing from that playlist), Go to album, Go to artist, Delete from library.
- Lyrics (Paper): the current line is tinted with a mark in the margin, every line the same size; Japanese readings have separate Kana and Romaji switches, Cantonese a Jyutping switch. Other deeper screens reuse the Classic layouts in Paper colours.
- **Classic**: English UI, the original dark theme with a changeable accent colour, the same column readings as Paper with one switch, tab bar Home / Discover / Search / Library.
- The font is cut into ~250 KB pieces by unicode-range (scripts/make-font.py → public/fonts/kinghwa, committed); pages fetch only the pieces they use, and the rest are fetched once in the background and cached for offline use.
- Simple generated Home Screen icon.

## Stack
Vite + React + TypeScript, Dexie, vite-plugin-pwa, music-metadata.
