import { PlaylistError } from "./playlist-error.js";

const API_URL = "https://api.spotify.com/v1";
const TOKEN_URL = "https://accounts.spotify.com/api/token";
const PAGE_SIZE = 100;
// A free Cloudflare Worker may make 50 requests per visit. 40 pages leaves room
// for the embed page, the token and a few retries.
const MAXIMUM_PAGES = 40;
const MAXIMUM_ATTEMPTS = 3;
const LONGEST_WAIT_IN_SECONDS = 5;
const DEFAULT_BLOCK_IN_SECONDS = 60;
const TRACK_FIELDS = "name,type,uri,artists(name)";
// Spotify renamed "track" to "item" in 2026, its documentation shows both.
const PAGE_FIELDS = `total,items(item(${TRACK_FIELDS}),track(${TRACK_FIELDS}))`;

export class SpotifyLimitError extends PlaylistError {
  constructor() {
    super(
      "Ik zit aan mijn limiet bij Spotify, probeer het later nog eens.",
      503,
    );
  }
}

let accessToken = null;
let accessTokenExpiresAt = 0;
let blockedUntil = 0;

export function resetSpotifyApi() {
  accessToken = null;
  accessTokenExpiresAt = 0;
  blockedUntil = 0;
}

function wait(seconds) {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

async function request(url, options) {
  try {
    return await fetch(url, options);
  } catch {
    throw new PlaylistError("Ik kon Spotify niet bereiken.", 502);
  }
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    throw new PlaylistError("Ik kon het antwoord van Spotify niet lezen.", 502);
  }
}

async function getAccessToken({ clientId, clientSecret }) {
  if (accessToken && Date.now() < accessTokenExpiresAt) return accessToken;
  const response = await request(TOKEN_URL, {
    method: "POST",
    headers: {
      authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!response.ok) {
    throw new PlaylistError(
      `Spotify accepteert mijn app niet (HTTP ${response.status}).`,
      502,
    );
  }
  const token = await readJson(response);
  accessToken = token.access_token;
  accessTokenExpiresAt = Date.now() + (token.expires_in - 60) * 1000;
  return accessToken;
}

function readRetryAfter(response) {
  const seconds = Number(response.headers.get("retry-after") || NaN);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

async function callApi(path, credentials) {
  if (Date.now() < blockedUntil) throw new SpotifyLimitError();
  const token = await getAccessToken(credentials);

  for (let attempt = 1; ; attempt += 1) {
    const response = await request(`${API_URL}${path}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (response.ok) return readJson(response);
    if (response.status !== 429) {
      if (response.status === 401) accessToken = null;
      throw new PlaylistError(
        `Spotify gaf een fout terug (HTTP ${response.status}).`,
        response.status === 404 ? 404 : 502,
      );
    }

    const body = await response.json().catch(() => null);
    const isQuotaUsedUp = body?.error?.reason === "QUOTA_EXCEEDED";
    const retryAfter = readRetryAfter(response);
    const secondsToWait = retryAfter ?? 1;
    if (
      isQuotaUsedUp ||
      attempt === MAXIMUM_ATTEMPTS ||
      secondsToWait > LONGEST_WAIT_IN_SECONDS
    ) {
      blockedUntil =
        Date.now() + (retryAfter ?? DEFAULT_BLOCK_IN_SECONDS) * 1000;
      throw new SpotifyLimitError();
    }
    await wait(secondsToWait);
  }
}

export async function fetchApiTracks(playlistId, credentials) {
  const items = [];
  let total = 0;
  for (let page = 0; page < MAXIMUM_PAGES; page += 1) {
    const parameters = new URLSearchParams({
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
      fields: PAGE_FIELDS,
    });
    const result = await callApi(
      `/playlists/${playlistId}/items?${parameters}`,
      credentials,
    );
    if (!Array.isArray(result.items)) {
      throw new PlaylistError("Ik kon die playlist niet lezen.", 502);
    }
    items.push(...result.items);
    total = result.total ?? items.length;
    if (result.items.length === 0 || items.length >= total) break;
  }

  const tracks = items
    .map((playlistItem) => playlistItem.item ?? playlistItem.track)
    .filter((track) => track?.type === "track" && track.name)
    .map((track) => ({
      title: track.name,
      artists: (track.artists ?? [])
        .map((artist) => artist.name)
        .filter(Boolean),
      uri: track.uri,
    }));
  return { tracks, truncated: items.length < total };
}

export async function fetchApiDetails(playlistId, credentials) {
  const details = await callApi(
    `/playlists/${playlistId}?fields=name,owner(display_name),images`,
    credentials,
  );
  return {
    id: playlistId,
    name: details.name ?? "Playlist",
    owner: details.owner?.display_name ?? null,
    cover: details.images?.[0]?.url ?? null,
  };
}
