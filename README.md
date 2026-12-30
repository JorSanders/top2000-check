# Top 2000 checker

Every December I wonder how much of what I listen to made the NPO Radio 2 Top 2000, and scrolling through 2000 songs to find out got old. So I made a page where you paste a Spotify playlist and it tells you. The page itself is in Dutch, like the list.

It lives at **https://2000.jor.dev/**

## Features

1. Paste a link to a public playlist and get the count and percentage of its songs that are in this year's list.
2. Every hit shows:
   - its position
   - how far it moved since last year, or that it is new
   - when it is on air, with songs that still have to be played standing out
3. The highest one, how many are still to come and how many are new this year.
4. The playlist ends up in the address as `?playlist=<id>`, so you can share a result. Opening such a link runs the check right away.
5. Tested on NPO's own Top 2000 playlist and one other public playlist.

## Reading a playlist

Only public playlists work, there is no login. A browser may not read them from Spotify by itself, so a small server does it: `server.js` locally, a Cloudflare Worker (`worker.js`) for the published site. Both use the same code.

1. First I read Spotify's public embed page. It is free, but stops at 100 songs.
2. Only when a playlist has 100 songs or more I ask the Spotify API for all of it, one request per 100 songs, up to 4000 songs.
3. If the API refuses or my request limit is used up, you get the first 100 songs and the page says so. Playlists made by Spotify itself always end up here.

Spotify does not publish its request limit. The Worker remembers long playlists for an hour to stay under it.

Tested with my own Spotify app on NPO's 2000 song playlist.

## Setting up the Spotify app

1. Create an app at https://developer.spotify.com/dashboard and pick "Web API". This needs a Premium account. It asks for a redirect URI, `http://127.0.0.1:6709/` will do, I don't use it.
2. Copy `.env.example` to `.env` and fill in the client ID and secret. Git ignores that file, never commit the secret.
3. Restart `npm run dev`. Without `.env` everything still works, but only for the first 100 songs.

## Putting the Worker online

Needs a free Cloudflare account and Node 22 or newer. The DNS can stay where it is.

```sh
npx wrangler@4 login
npm run deploy
npx wrangler@4 secret bulk .env
```

The last line sends the Spotify keys. The storage for the cache is in `wrangler.jsonc`, for your own copy remove its `id` and the deploy makes a new one. The deploy prints the Worker's address. Put that address in `config.js` as `PLAYLIST_API_URL`, with `/api/playlist` behind it.

## The matching

Spotify and NPO write the same song differently: "Heroes - 2017 Remaster" against "Heroes (Albumversie)", or two artists against "Avicii ft. Aloe Blacc". So `src/match.js` compares cleaned up titles and artists instead of IDs. A cover by somebody else does not count. When a song is listed twice, like Somebody To Love by Queen and the live one with George Michael, the line-up decides. A "Part II" is another song, and two versions of the same song count once. A title that is close but not equal shows as "waarschijnlijk dit nummer".

NPO's own playlist matches 1988 of its 2000 songs, all at the right position. The other 12 are mostly covers and typos in that playlist. It is the only big check I have, so odd titles will still slip through. The tests run against the real list:

```sh
npm test
```

## Run locally

Needs Node 22 or newer, nothing to install.

```sh
npm run dev
```

Then open http://127.0.0.1:6709.

## Files

```
index.html             the page
style.css              styles on top of the brand tokens
config.js              the year of the list and the address of the Worker
src/main.js            entry module: the form, the address parameter and the result
src/match.js           matching Spotify songs to list entries
src/playlist-reader.js   picks between the embed page and the API, used by both servers
src/spotify-embed.js   reading the first 100 songs of a public playlist
src/spotify-api.js     reading whole playlists with my Spotify app
src/playlist-error.js   an error with a message for the visitor
server.js              the local server: the page plus ./api/playlist
worker.js, wrangler.jsonc   the Cloudflare Worker: only /api/playlist
.env.example           the Spotify keys the local server needs
scripts/build-top2000.js   downloads a year's list into data/
data/                  the list per year
test/                  matching tests against the real list, reader tests against a fake Spotify
brand/                 jor.dev tokens, base styles, theme picker, fonts and logos
og-image.png           social preview
CNAME, .nojekyll, robots.txt, sitemap.xml   GitHub Pages hosting
```

## Regenerating generated things

`data/top2000-<year>.json` comes from nporadio2.nl. For a new year:

```sh
npm run top2000 -- 2027
```

Then set `TOP2000_YEAR` in `config.js` and commit both.

`brand/` and the favicons come from the brand's `install.sh`. `og-image.png` is its `og-image.sh` template, rendered by hand because that script does not encode the title right on macOS.

## Privacy

The server fetches your playlist from Spotify and hands it to your browser, which compares it there. Nothing is tracked. The Worker keeps the songs of playlists over 100 songs for an hour, then they are gone. The playlist ID is in the address, so anyone you send the link to sees which playlist it is.

## Any issues?

This is a hobby project I have spent quite some hours on. If you have any issues, feel free to open a GitHub issue or contact me. Otherwise, this code is unlicensed, so do whatever you want with it: https://unlicense.org/

## Buy me a coffee

Don't. If you let me know you used or enjoyed this, you have already made the best donation.
