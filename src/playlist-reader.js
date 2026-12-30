import { PlaylistError } from "./playlist-error.js";
import {
  fetchApiDetails,
  fetchApiTracks,
  SpotifyLimitError,
} from "./spotify-api.js";
import { fetchEmbedPlaylist } from "./spotify-embed.js";

async function readWithoutEmbed(playlistId, credentials, embedError) {
  try {
    const details = await fetchApiDetails(playlistId, credentials);
    const result = await fetchApiTracks(playlistId, credentials);
    return { ...details, ...result };
  } catch (error) {
    if (!(error instanceof PlaylistError)) throw error;
    console.error("Spotify API:", error.message);
    throw error instanceof SpotifyLimitError ? error : embedError;
  }
}

// The embed page costs no API requests and is complete below 100 songs, so the
// API is only used for what the embed page leaves out.
export async function readPlaylist(playlistId, credentials) {
  const hasCredentials = Boolean(
    credentials.clientId && credentials.clientSecret,
  );
  let embedPlaylist;
  try {
    embedPlaylist = await fetchEmbedPlaylist(playlistId);
  } catch (error) {
    if (
      !(error instanceof PlaylistError) ||
      error.httpStatus === 404 ||
      !hasCredentials
    ) {
      throw error;
    }
    return readWithoutEmbed(playlistId, credentials, error);
  }
  if (!embedPlaylist.truncated || !hasCredentials) return embedPlaylist;

  try {
    const result = await fetchApiTracks(playlistId, credentials);
    return { ...embedPlaylist, ...result };
  } catch (error) {
    if (!(error instanceof PlaylistError)) throw error;
    console.error("Spotify API:", error.message);
    return {
      ...embedPlaylist,
      limitReached: error instanceof SpotifyLimitError,
    };
  }
}

export function isPlaylistId(text) {
  return /^[A-Za-z0-9]{22}$/.test(text);
}

export async function answerPlaylistRequest(playlistId, credentials) {
  if (!isPlaylistId(playlistId)) {
    return {
      httpStatus: 400,
      body: { error: "Dat lijkt niet op een Spotify playlist." },
    };
  }
  try {
    return {
      httpStatus: 200,
      body: await readPlaylist(playlistId, credentials),
    };
  } catch (error) {
    if (error instanceof PlaylistError) {
      return { httpStatus: error.httpStatus, body: { error: error.message } };
    }
    console.error(error);
    return {
      httpStatus: 500,
      body: { error: "Er ging iets mis bij het lezen van de playlist." },
    };
  }
}
