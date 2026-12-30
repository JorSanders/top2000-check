import { PLAYLIST_API_URL, TOP2000_YEAR } from "../config.js";
import { checkPlaylist } from "./match.js";

const playlistForm = document.getElementById("playlist-form");
const playlistInput = document.getElementById("playlist-link");
const checkButton = document.getElementById("check-button");
const statusMessage = document.getElementById("status");
const resultSection = document.getElementById("result");
const playlistCover = document.getElementById("playlist-cover");
const playlistName = document.getElementById("playlist-name");
const playlistOwner = document.getElementById("playlist-owner");
const scoreCount = document.getElementById("score-count");
const scoreText = document.getElementById("score-text");
const scoreBarFill = document.getElementById("score-bar-fill");
const scoreNote = document.getElementById("score-note");
const truncatedNotice = document.getElementById("truncated-notice");
const statistics = document.getElementById("statistics");
const matchesSection = document.getElementById("matches-section");
const matchesList = document.getElementById("matches");

const broadcastTimeFormat = new Intl.DateTimeFormat("nl-NL", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Amsterdam",
});

const PLAYLIST_PARAMETER = "playlist";
const isLocal = ["127.0.0.1", "localhost"].includes(window.location.hostname);
const playlistApiUrl =
  isLocal || !PLAYLIST_API_URL ? "./api/playlist" : PLAYLIST_API_URL;

let top2000Entries = null;

function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function pluralize(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function showStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("status-error", isError);
}

function parsePlaylistId(text) {
  const trimmedText = text.trim();
  const match =
    trimmedText.match(/playlist[/:]([A-Za-z0-9]{22})/) ??
    trimmedText.match(/^([A-Za-z0-9]{22})$/);
  return match ? match[1] : null;
}

function broadcastTime(entry) {
  if (!entry.broadcast) return null;
  const time = new Date(entry.broadcast);
  return Number.isNaN(time.getTime()) ? null : time;
}

async function loadTop2000Entries() {
  if (top2000Entries) return top2000Entries;
  let response;
  try {
    response = await fetch(`./data/top2000-${TOP2000_YEAR}.json`);
  } catch {
    throw new Error("Ik kon de Top 2000 niet laden. Ben je online?");
  }
  if (!response.ok) {
    throw new Error(`Ik heb geen Top 2000 van ${TOP2000_YEAR}.`);
  }
  let list;
  try {
    list = await response.json();
  } catch {
    throw new Error("Mijn kopie van de Top 2000 is beschadigd.");
  }
  if (!Array.isArray(list.entries)) {
    throw new Error("Mijn kopie van de Top 2000 is beschadigd.");
  }
  top2000Entries = list.entries;
  return top2000Entries;
}

async function loadPlaylist(playlistId) {
  let response;
  try {
    response = await fetch(`${playlistApiUrl}?id=${playlistId}`);
  } catch {
    throw new Error("Ik kon de playlist niet ophalen. Ben je online?");
  }
  let playlist;
  try {
    playlist = await response.json();
  } catch {
    throw new Error(
      "Ik kan nu geen playlists ophalen, probeer het later nog eens.",
    );
  }
  if (!response.ok) {
    throw new Error(playlist.error ?? "Ik kon die playlist niet laden.");
  }
  if (!Array.isArray(playlist.tracks)) {
    throw new Error("Ik kreeg een playlist terug die ik niet kon lezen.");
  }
  return playlist;
}

function createMovement(entry) {
  if (!entry.previous) return createElement("span", "badge", "Nieuw");

  const placesGained = entry.previous - entry.position;
  let symbol = "=";
  let description = "Zelfde plek als vorig jaar";
  if (placesGained > 0) {
    symbol = `▲ ${placesGained}`;
    description = `${pluralize(placesGained, "plek", "plekken")} gestegen`;
  } else if (placesGained < 0) {
    symbol = `▼ ${-placesGained}`;
    description = `${pluralize(-placesGained, "plek", "plekken")} gezakt`;
  }
  const movement = createElement("span", "movement");
  const symbolElement = createElement("span", null, symbol);
  symbolElement.setAttribute("aria-hidden", "true");
  movement.append(
    symbolElement,
    createElement("span", "visually-hidden", description),
  );
  return movement;
}

function createSong(title, artist) {
  const song = createElement("div", "song");
  song.append(
    createElement("span", "song-title", title),
    createElement("span", "song-artist", artist),
  );
  return song;
}

function createMatchRow({ track, entry, confidence }, now) {
  const row = createElement("li");
  row.append(createElement("span", "position", String(entry.position)));

  const song = createSong(entry.title, entry.artist);
  if (confidence === "fuzzy") {
    song.append(
      createElement(
        "span",
        "song-note",
        `Waarschijnlijk dit nummer. In je playlist heet het "${track.title}".`,
      ),
    );
  }
  row.append(song);

  const details = createElement("div", "song-details");
  details.append(createMovement(entry));
  const time = broadcastTime(entry);
  if (time) {
    const isUpcoming = time > now;
    details.append(
      createElement(
        "span",
        isUpcoming ? "broadcast broadcast-upcoming" : "broadcast",
        `${isUpcoming ? "Te horen" : "Gedraaid"} ${broadcastTimeFormat.format(time)}`,
      ),
    );
  }
  row.append(details);
  return row;
}

function createStatistic(label, value, detail) {
  const statistic = createElement("div", "statistic");
  statistic.append(
    createElement("dt", null, label),
    createElement("dd", "statistic-value", value),
  );
  if (detail) statistic.append(createElement("dd", "statistic-detail", detail));
  return statistic;
}

function countEntries(matches) {
  return new Set(matches.map((match) => match.entry.position)).size;
}

function renderStatistics(matched, now) {
  statistics.replaceChildren();
  statistics.hidden = matched.length === 0;
  if (matched.length === 0) return;

  const [highestMatch] = matched;
  statistics.append(
    createStatistic(
      "Hoogste",
      `#${highestMatch.entry.position}`,
      `${highestMatch.entry.title} van ${highestMatch.entry.artist}`,
    ),
  );

  const upcomingMatches = matched
    .filter((match) => broadcastTime(match.entry) > now)
    .sort(
      (firstMatch, secondMatch) =>
        broadcastTime(firstMatch.entry) - broadcastTime(secondMatch.entry),
    );
  if (upcomingMatches.length > 0) {
    const [nextMatch] = upcomingMatches;
    statistics.append(
      createStatistic(
        "Nog te horen",
        String(countEntries(upcomingMatches)),
        `Eerstvolgende: ${nextMatch.entry.title}, ${broadcastTimeFormat.format(broadcastTime(nextMatch.entry))}`,
      ),
    );
  }

  statistics.append(
    createStatistic(
      "Nieuw in de lijst dit jaar",
      String(countEntries(matched.filter((match) => !match.entry.previous))),
    ),
  );
}

function renderResult(playlist, result) {
  const now = new Date();
  const { total, matched, uniqueEntries } = result;

  playlistName.textContent = playlist.name;
  playlistOwner.textContent = playlist.owner ? `van ${playlist.owner}` : "";
  playlistCover.hidden = !playlist.cover;
  if (playlist.cover) playlistCover.src = playlist.cover;

  const matchedShare = matched.length / total;
  scoreCount.textContent = `${matched.length} van ${total}`;
  scoreText.textContent = `${total === 1 ? "nummer staat" : "nummers staan"} in de Top 2000 van ${TOP2000_YEAR}`;
  scoreBarFill.style.width = `${matchedShare * 100}%`;
  const scoreNotes = [
    `Dat is ${Math.round(matchedShare * 100)}% van ${playlist.truncated ? "de nummers die ik heb bekeken" : "je playlist"}.`,
  ];
  if (uniqueEntries !== matched.length) {
    scoreNotes.push(
      `Sommige nummers staan vaker in je playlist, samen zijn het ${pluralize(uniqueEntries, "plek", "plekken")} in de lijst.`,
    );
  }
  scoreNote.textContent = scoreNotes.join(" ");

  truncatedNotice.hidden = !playlist.truncated;
  truncatedNotice.textContent = `Ik heb alleen de eerste ${total} nummers bekeken. ${
    playlist.limitReached
      ? "Ik zit aan mijn limiet bij Spotify, probeer het later nog eens voor de rest."
      : "De rest kon ik niet ophalen."
  }`;

  renderStatistics(matched, now);

  matchesSection.hidden = matched.length === 0;
  matchesList.replaceChildren(
    ...matched.map((match) => createMatchRow(match, now)),
  );

  resultSection.hidden = false;
}

async function check(playlistId) {
  checkButton.disabled = true;
  resultSection.hidden = true;
  showStatus("Playlist laden…");
  try {
    const [playlist, entries] = await Promise.all([
      loadPlaylist(playlistId),
      loadTop2000Entries(),
    ]);
    if (playlist.tracks.length === 0) {
      throw new Error("In die playlist staan geen nummers.");
    }
    renderResult(playlist, checkPlaylist(playlist.tracks, entries));
    showStatus("");
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    checkButton.disabled = false;
  }
}

function showUnknownLink() {
  showStatus(
    "Die link herken ik niet. Hij hoort eruit te zien als https://open.spotify.com/playlist/…",
    true,
  );
}

function rememberPlaylistInAddress(playlistId) {
  const address = new URL(window.location.href);
  address.searchParams.set(PLAYLIST_PARAMETER, playlistId);
  window.history.replaceState(null, "", address);
}

function checkPlaylistFromAddress() {
  const sharedPlaylist = new URLSearchParams(window.location.search).get(
    PLAYLIST_PARAMETER,
  );
  if (!sharedPlaylist) return;
  const playlistId = parsePlaylistId(sharedPlaylist);
  if (!playlistId) {
    showUnknownLink();
    return;
  }
  playlistInput.value = `https://open.spotify.com/playlist/${playlistId}`;
  check(playlistId);
}

playlistForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const playlistId = parsePlaylistId(playlistInput.value);
  if (!playlistId) {
    showUnknownLink();
    return;
  }
  rememberPlaylistInAddress(playlistId);
  check(playlistId);
});

checkPlaylistFromAddress();
