
import { getBlob, getJson } from '../fetcher';
import type { OnlineResult, OnlineSource } from '../source';

const BASE = 'https://tracks.monochrome.st';
const SEARCH_LIMIT = 25;
const SEARCH_API = 'https://search-api.monochrome.st';

type MonochromeArtist = {
  name?: string;
  displayName?: string;
  artistId?: string | number;
  id?: string | number;
};

type MonochromeTrack = {
  id?: string | number;
  trackId?: string | number;
  title?: string;
  artistNames?: string[];
  artists?: MonochromeArtist[];
  albumTitle?: string;
  releaseTitle?: string;
  releaseId?: string | number;
  artwork?: string;
  cover?: string;
  duration?: number | string;
  playable?: boolean;
};

type MonochromeSearchResponse = {
  tracks?: MonochromeTrack[];
  error?: boolean;
  message?: string;
};

function requiredTrackId(track: MonochromeTrack): string {
  const id = track.trackId ?? track.id;

  if (id == null || !/^\d{1,24}$/.test(String(id))) {
    throw new Error(
      'Monochrome returned a track without a valid catalogue ID.'
    );
  }

  return String(id);
}

function artistsOf(track: MonochromeTrack): string[] {
  if (Array.isArray(track.artistNames) && track.artistNames.length) {
    return track.artistNames.filter(Boolean);
  }

  return (track.artists ?? [])
    .map((artist) => artist.name ?? artist.displayName)
    .filter((name): name is string => Boolean(name));
}

export function parseSearch(
  response: MonochromeSearchResponse
): OnlineResult[] {
  if (!Array.isArray(response?.tracks)) {
    throw new Error(
      response?.message ||
      'Monochrome returned an invalid search response.'
    );
  }

  return response.tracks
    .filter((track) => track && track.playable !== false)
    .map((track) => {
      const rawDuration = Number(track.duration);

      const duration =
        Number.isFinite(rawDuration) && rawDuration > 0
          ? Math.round(rawDuration / 1000)
          : undefined;

      const artwork = track.artwork || track.cover;

      return {
        id: requiredTrackId(track),
        title: track.title?.trim() || 'Unknown Track',
        artist: artistsOf(track).join(', ') || 'Unknown Artist',
        album: track.albumTitle || track.releaseTitle || undefined,
        duration,
        coverUrl: artwork
          ? new URL(artwork, BASE).href
          : undefined,
        data: {
          trackId: requiredTrackId(track),
        },
      };
    });
}

export const monochrome: OnlineSource = {
  id: 'monochrome',
  name: 'Monochrome',

  async search(query, signal) {
    const q = query.trim();
    if (!q) return [];

    const url =
      `${SEARCH_API}/search/tracks?q=${encodeURIComponent(q)}` +
      `&limit=${SEARCH_LIMIT}`;

    const response = (
      await getJson(url, signal)
    ) as MonochromeSearchResponse;

    return parseSearch(response);
  },

  async download(result, onProgress, signal) {
    const { trackId } = result.data as {
      trackId: string;
    };

    if (!/^\d{1,24}$/.test(trackId)) {
      throw new Error(
        'Monochrome download is missing a valid track ID.'
      );
    }

    const url =
      `${BASE}/track/${encodeURIComponent(trackId)}`;

    const blob = await getBlob(
      url,
      onProgress,
      signal
    );

    return {
      blob,
      ext: 'flac',
    };
  },
};
