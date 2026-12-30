import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  buildIndex,
  checkPlaylist,
  matchTrack,
  normalize,
  titleKeys,
} from "../src/match.js";

const { entries } = JSON.parse(
  readFileSync(new URL("../data/top2000-2026.json", import.meta.url), "utf8"),
);
const index = buildIndex(entries);

const position = (title, ...artists) =>
  matchTrack({ title, artists }, index)?.entry.position ?? null;

test("normalize strips accents, punctuation and case", () => {
  assert.equal(normalize("Sinéad O'Connor"), "sinead oconnor");
  assert.equal(normalize("BLØF"), "blof");
  assert.equal(normalize("P!nk"), "pink");
  assert.equal(normalize("Florence + The Machine"), "florence and the machine");
});

test("titleKeys drops version info but keeps real subtitles", () => {
  assert.deepEqual([...titleKeys("Heroes - 2017 Remaster")], ["heroes"]);
  assert.deepEqual(
    [...titleKeys("Purple Rain (Albumversie)")],
    ["purple rain"],
  );
  assert.deepEqual([...titleKeys("Don't You (Forget About Me)")].sort(), [
    "dont you",
    "dont you forget about me",
  ]);
});

test("Spotify remaster suffixes match the plain entry", () => {
  assert.equal(position("Bohemian Rhapsody - Remastered 2011", "Queen"), 1);
  assert.equal(position("Heroes - 2017 Remaster", "David Bowie"), 28);
  assert.equal(position("Fix You", "Coldplay"), 4);
});

test("artist lists match combined Top 2000 credits", () => {
  assert.equal(
    position("Under Pressure - Remastered 2011", "Queen", "David Bowie"),
    132,
  );
  assert.equal(position("Wake Me Up", "Avicii"), 454);
  assert.equal(position("Purple Rain", "Prince"), 13);
  assert.equal(
    position("Zoutelande (feat. Geike)", "BLØF", "Geike Arnaert"),
    166,
  );
  assert.equal(position("September", "Earth, Wind & Fire"), 304);
});

test("accents and brackets do not matter", () => {
  assert.equal(position("Avond", "Boudewijn de Groot"), 6);
  assert.equal(position("Don't You (Forget About Me)", "Simple Minds"), 198);
  assert.equal(position("Don't You Forget About Me", "Simple Minds"), 198);
});

test("studio and live recordings are told apart", () => {
  assert.equal(position("Somebody To Love - Remastered 2011", "Queen"), 89);
  assert.equal(
    position("Somebody to Love - Live", "George Michael", "Queen"),
    85,
  );
});

test("a live recording that Spotify does not call live is found by its line-up", () => {
  assert.equal(position("Somebody to Love", "George Michael", "Queen"), 85);
});

test("same title by another artist is not a match", () => {
  assert.equal(position("Bohemian Rhapsody", "Panic! At The Disco"), null);
  assert.equal(position("Zombie", "Bad Wolves"), null);
  assert.equal(position("Zombie", "The Cranberries"), 51);
});

test("same title by two listed artists resolves to the right one", () => {
  assert.equal(position("Memories", "Maroon 5"), 853);
  assert.equal(position("Memories", "Earth & Fire"), 1040);
});

test("songs outside the list do not match", () => {
  assert.equal(position("Definitely Not A Real Song Title", "Queen"), null);
  assert.equal(position("Wake Me Up When September Ends", "Avicii"), null);
});

test("slightly different spellings match as fuzzy", () => {
  const match = matchTrack(
    { title: "Another Brick in the Wall, Pt. 2", artists: ["Pink Floyd"] },
    index,
  );
  assert.equal(match.entry.position, 114);
  assert.equal(match.confidence, "fuzzy");
});

test("songs that NPO's own playlist showed as missed or misplaced", () => {
  assert.equal(position("SOS", "ABBA"), 1357);
  assert.equal(position("★", "David Bowie"), 1995);
  assert.equal(
    position("The Memory Remains", "Metallica", "Marianne Faithfull"),
    1612,
  );
  assert.equal(
    position("Killing Me Softly With His Song", "Fugees", "Ms. Lauryn Hill"),
    1410,
  );
  assert.equal(
    position("Empire State of Mind (Part II) Broken Down", "Alicia Keys"),
    1385,
  );
});

test("another part is another song, unless NPO left the part out", () => {
  assert.equal(
    position("Love The Way You Lie (Part II) - Pt. 2", "Rihanna", "Eminem"),
    null,
  );
  assert.equal(position("Love The Way You Lie", "Eminem", "Rihanna"), 1255);
  assert.equal(position("Oxygène, Pt. 2", "Jean-Michel Jarre"), null);
  assert.equal(
    position("Another Brick in the Wall, Pt. 1", "Pink Floyd"),
    null,
  );
  assert.equal(position("Oh Well (Pt. 2)", "Fleetwood Mac"), 1217);
});

test("checkPlaylist summarises and sorts by position", () => {
  const result = checkPlaylist(
    [
      { title: "Zombie", artists: ["The Cranberries"] },
      { title: "Some Unknown Song", artists: ["Nobody"] },
      { title: "Bohemian Rhapsody - Remastered 2011", artists: ["Queen"] },
      { title: "Bohemian Rhapsody", artists: ["Queen"] },
    ],
    entries,
  );
  assert.equal(result.total, 4);
  assert.deepEqual(
    result.matched.map((match) => match.entry.position),
    [1, 51],
  );
  assert.equal(result.unmatched.length, 1);
});
