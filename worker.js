import { answerPlaylistRequest, isPlaylistId } from "./src/playlist-reader.js";

const CACHE_SECONDS = 3600;

function createResponse(httpStatus, body, environment) {
  return Response.json(body, {
    status: httpStatus,
    headers: {
      "access-control-allow-origin": environment.SITE_ORIGIN,
      "cache-control": "no-store",
    },
  });
}

async function readCache(playlistId, environment) {
  try {
    return await environment.PLAYLISTS.get(playlistId, "json");
  } catch (error) {
    console.error("Reading the cache failed:", error);
    return null;
  }
}

async function writeCache(playlistId, playlist, environment) {
  try {
    await environment.PLAYLISTS.put(playlistId, JSON.stringify(playlist), {
      expirationTtl: CACHE_SECONDS,
    });
  } catch (error) {
    console.error("Writing the cache failed:", error);
  }
}

export default {
  async fetch(request, environment) {
    const requestUrl = new URL(request.url);
    if (requestUrl.pathname !== "/api/playlist") {
      return createResponse(404, { error: "Niet gevonden." }, environment);
    }
    if (request.method !== "GET") {
      return createResponse(405, { error: "Alleen GET." }, environment);
    }

    const playlistId = requestUrl.searchParams.get("id") ?? "";
    if (isPlaylistId(playlistId)) {
      const cachedPlaylist = await readCache(playlistId, environment);
      if (cachedPlaylist)
        return createResponse(200, cachedPlaylist, environment);
    }

    const { httpStatus, body } = await answerPlaylistRequest(playlistId, {
      clientId: environment.SPOTIFY_CLIENT_ID,
      clientSecret: environment.SPOTIFY_CLIENT_SECRET,
    });
    // Only whole playlists over 100 songs cost API requests, the rest is not
    // worth one of the 1000 free cache writes per day.
    if (httpStatus === 200 && !body.truncated && body.tracks.length > 100) {
      await writeCache(playlistId, body, environment);
    }
    return createResponse(httpStatus, body, environment);
  },
};
