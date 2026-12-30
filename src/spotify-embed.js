import { PlaylistError } from "./playlist-error.js";

export const EMBED_TRACK_LIMIT = 100;

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

// The embed page joins artists with a comma and a non-breaking space, which
// keeps a name like "Earth, Wind & Fire" in one piece.
const ARTIST_SEPARATOR = ",\u00a0";

function readEmbeddedPlaylist(html) {
  const pageData = html.match(
    /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s,
  );
  if (!pageData) return null;
  try {
    return (
      JSON.parse(pageData[1]).props?.pageProps?.state?.data?.entity ?? null
    );
  } catch {
    return null;
  }
}

export async function fetchEmbedPlaylist(playlistId) {
  let response;
  try {
    response = await fetch(
      `https://open.spotify.com/embed/playlist/${playlistId}`,
      { headers: { "user-agent": BROWSER_USER_AGENT } },
    );
  } catch {
    throw new PlaylistError("Ik kon Spotify niet bereiken.", 502);
  }
  if (response.status === 404) {
    throw new PlaylistError("Die playlist kan ik niet vinden.", 404);
  }
  if (!response.ok) {
    throw new PlaylistError(
      `Spotify gaf een fout terug (HTTP ${response.status}).`,
      502,
    );
  }

  const playlist = readEmbeddedPlaylist(await response.text());
  if (!Array.isArray(playlist?.trackList)) {
    throw new PlaylistError(
      "Die playlist kan ik niet lezen. Is hij openbaar?",
      502,
    );
  }

  const tracks = playlist.trackList
    .filter((track) => track.entityType === "track" && track.title)
    .map((track) => ({
      title: track.title,
      artists: (track.subtitle ?? "")
        .split(ARTIST_SEPARATOR)
        .map((artist) => artist.trim())
        .filter(Boolean),
      uri: track.uri,
    }));

  return {
    id: playlistId,
    name: playlist.name ?? "Playlist",
    owner: playlist.subtitle ?? null,
    cover: playlist.coverArt?.sources?.[0]?.url ?? null,
    tracks,
    // The embed page never says how long a playlist is, so a full page of 100
    // is the only sign that there may be more.
    truncated: playlist.trackList.length >= EMBED_TRACK_LIMIT,
  };
}
