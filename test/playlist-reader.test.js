import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { answerPlaylistRequest } from "../src/playlist-reader.js";
import { resetSpotifyApi } from "../src/spotify-api.js";
import worker from "../worker.js";

const PLAYLIST_ID = "1DTzz7Nh2rJBnyFbjsH1Mh";
const credentials = { clientId: "id", clientSecret: "secret" };

let songCount;
let apiCalls;
let answerApiCall;
let answerEmbed;

function createEmbedPage() {
  const trackList = Array.from(
    { length: Math.min(songCount, 100) },
    (_, number) => ({
      entityType: "track",
      title: `Song ${number}`,
      subtitle: "Artist",
      uri: `spotify:track:${number}`,
    }),
  );
  const pageData = {
    props: {
      pageProps: { state: { data: { entity: { name: "Mix", trackList } } } },
    },
  };
  return new Response(
    `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(pageData)}</script>`,
  );
}

function createApiPage(url) {
  if (!url.pathname.endsWith("/items")) {
    return Response.json({ name: "Mix", owner: { display_name: "Jor" } });
  }
  const offset = Number(url.searchParams.get("offset"));
  const length = Math.max(0, Math.min(100, songCount - offset));
  return Response.json({
    total: songCount,
    items: Array.from({ length }, (_, number) => ({
      item: {
        type: "track",
        name: `Song ${offset + number}`,
        artists: [{ name: "Artist" }],
      },
    })),
  });
}

function createLimitResponse(reason, retryAfter) {
  return Response.json(
    { error: { status: 429, reason } },
    { status: 429, headers: { "retry-after": String(retryAfter) } },
  );
}

beforeEach(() => {
  resetSpotifyApi();
  songCount = 1234;
  apiCalls = 0;
  answerApiCall = createApiPage;
  answerEmbed = createEmbedPage;
  mock.method(console, "error", () => {});
  mock.method(globalThis, "fetch", async (address) => {
    const url = new URL(address);
    if (url.hostname === "open.spotify.com") return answerEmbed();
    if (url.hostname === "accounts.spotify.com") {
      return Response.json({ access_token: "token", expires_in: 3600 });
    }
    apiCalls += 1;
    return answerApiCall(url);
  });
});

afterEach(() => mock.restoreAll());

test("reads every song of a long playlist", async () => {
  const { httpStatus, body } = await answerPlaylistRequest(
    PLAYLIST_ID,
    credentials,
  );
  assert.equal(httpStatus, 200);
  assert.equal(body.tracks.length, 1234);
  assert.equal(body.tracks.at(-1).title, "Song 1233");
  assert.equal(body.truncated, false);
  assert.equal(apiCalls, 13);
});

test("a short playlist costs no API requests", async () => {
  songCount = 40;
  const { body } = await answerPlaylistRequest(PLAYLIST_ID, credentials);
  assert.equal(body.tracks.length, 40);
  assert.equal(apiCalls, 0);
});

test("without credentials only the first 100 songs are read", async () => {
  const { body } = await answerPlaylistRequest(PLAYLIST_ID, {});
  assert.equal(body.tracks.length, 100);
  assert.equal(body.truncated, true);
  assert.equal(apiCalls, 0);
});

test("a used up quota falls back to 100 songs and stops calling", async () => {
  answerApiCall = () => createLimitResponse("QUOTA_EXCEEDED", 3600);
  const { body } = await answerPlaylistRequest(PLAYLIST_ID, credentials);
  assert.equal(body.tracks.length, 100);
  assert.equal(body.limitReached, true);
  await answerPlaylistRequest(PLAYLIST_ID, credentials);
  assert.equal(apiCalls, 1);
});

test("a short rate limit is waited out", async () => {
  answerApiCall = (url) =>
    apiCalls === 1 ? createLimitResponse(undefined, 0) : createApiPage(url);
  const { body } = await answerPlaylistRequest(PLAYLIST_ID, credentials);
  assert.equal(body.tracks.length, 1234);
});

test("a playlist the API refuses falls back to 100 songs", async () => {
  answerApiCall = () => Response.json({}, { status: 404 });
  const { body } = await answerPlaylistRequest(PLAYLIST_ID, credentials);
  assert.equal(body.tracks.length, 100);
  assert.equal(body.truncated, true);
  assert.equal(body.limitReached, false);
});

test("the API takes over when the embed page is unreachable", async () => {
  answerEmbed = () => new Response("", { status: 403 });
  const { body } = await answerPlaylistRequest(PLAYLIST_ID, credentials);
  assert.equal(body.name, "Mix");
  assert.equal(body.tracks.length, 1234);
});

test("a playlist over 4000 songs is cut off and says so", async () => {
  songCount = 5000;
  const { body } = await answerPlaylistRequest(PLAYLIST_ID, credentials);
  assert.equal(body.tracks.length, 4000);
  assert.equal(body.truncated, true);
});

test("the worker caches long playlists and allows the site", async () => {
  const cache = new Map();
  const environment = {
    SITE_ORIGIN: "https://2000.jor.dev",
    SPOTIFY_CLIENT_ID: "id",
    SPOTIFY_CLIENT_SECRET: "secret",
    PLAYLISTS: {
      get: async (key) => JSON.parse(cache.get(key) ?? "null"),
      put: async (key, value) => cache.set(key, value),
    },
  };
  const visit = () =>
    worker.fetch(
      new Request(`https://worker.test/api/playlist?id=${PLAYLIST_ID}`),
      environment,
    );
  await visit();
  const response = await visit();
  assert.equal(apiCalls, 13);
  assert.equal((await response.json()).tracks.length, 1234);
  assert.equal(
    response.headers.get("access-control-allow-origin"),
    "https://2000.jor.dev",
  );
});

test("the worker rejects something that is not a playlist", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/api/playlist?id=nonsense"),
    { SITE_ORIGIN: "https://2000.jor.dev" },
  );
  assert.equal(response.status, 400);
});
