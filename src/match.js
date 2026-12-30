const SPECIAL_CHARACTERS = {
  ø: "o",
  Ø: "o",
  ß: "ss",
  æ: "ae",
  Æ: "ae",
  œ: "oe",
  Œ: "oe",
  đ: "d",
  Đ: "d",
  ł: "l",
  Ł: "l",
  ı: "i",
};

export function normalize(text) {
  return text
    .replace(/[øØßæÆœŒđĐłŁı]/g, (character) => SPECIAL_CHARACTERS[character])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/p!nk/g, "pink")
    .replace(/\b(\p{L})\.(?=\p{L}\b)/gu, "$1")
    .replace(/[&+]/g, " and ")
    .replace(/['\u2018\u2019`\u00b4]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const VERSION_INFO =
  /\b(remaster(ed)?|version|versie|albumversie|edit|mix|remix|mono|stereo|single|album|radio|deluxe|bonus|live|acoustic|akoestisch|unplugged|original|anniversary|soundtrack|feat|ft|featuring|with|demo|explicit|session|sessions|recorded|edition|(19|20)\d\d)\b/i;

// Songs Spotify and NPO really call something else.
const TITLE_ALIASES = {
  "killing me softly with his song": "killing me softly",
  "★": "blackstar",
};

const BRACKETED_PARTS = /\s*[([][^)\]]*[)\]]/g;

const DASH_SEPARATOR = /\s[-\u2013\u2014]\s/;

export function titleKeys(title) {
  const keys = new Set();
  const alias = TITLE_ALIASES[title.trim().toLowerCase()];
  if (alias) keys.add(alias);

  const addKeys = (text) => {
    const withoutVersionInfo = text.replace(BRACKETED_PARTS, (part) =>
      VERSION_INFO.test(part) ? "" : part,
    );
    const withoutBrackets = text.replace(BRACKETED_PARTS, "");
    // Brackets can be part of the title, like "Don't You (Forget About Me)",
    // and both sides write those differently, so a title gets a key with and without them.
    for (const key of [
      normalize(withoutVersionInfo),
      normalize(withoutBrackets),
    ]) {
      if (!key) continue;
      keys.add(key);
      keys.add(key.replace(/^the (?=.)/, ""));
    }
  };

  const dashIndex = title.search(DASH_SEPARATOR);
  if (dashIndex > 0) {
    addKeys(title.slice(0, dashIndex));
    if (!VERSION_INFO.test(title.slice(dashIndex))) addKeys(title);
  } else {
    addKeys(title);
  }
  return keys;
}

const PART_NUMBER =
  /\b(?:parts?|pts?|deel)\b\.?\s*(\d+|iii|ii|iv|i|v|one|two|three)\b/i;

const WRITTEN_NUMBERS = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  one: 1,
  two: 2,
  three: 3,
};

// NPO leaves the part out of these titles, while Spotify has it.
const PARTS_OF_LISTED_TITLES = {
  "another brick in the wall": [2],
  "oh well": [1, 2],
};

function partNumber(title) {
  const match = title.match(PART_NUMBER);
  if (!match) return null;
  return WRITTEN_NUMBERS[match[1].toLowerCase()] ?? Number(match[1]);
}

function listedParts(title, keys) {
  for (const key of keys) {
    if (PARTS_OF_LISTED_TITLES[key]) return PARTS_OF_LISTED_TITLES[key];
  }
  return [partNumber(title) ?? 1];
}

const isLiveRecording = (title) => /\blive\b/i.test(title);

const ARTIST_SEPARATORS =
  /\s+(?:&|ft\.?|feat\.?|featuring|en|and|x|vs\.?|met|with)\s+|\s*[,/+]\s*/i;

const artistKey = (name) => normalize(name).replace(/^the /, "");

const containsWords = (text, words) =>
  words.length > 1 && ` ${text} `.includes(` ${words} `);

const isSameArtist = (firstArtist, secondArtist) =>
  firstArtist === secondArtist ||
  containsWords(firstArtist, secondArtist) ||
  containsWords(secondArtist, firstArtist);

export function buildIndex(entries) {
  const itemsByTitleKey = new Map();
  const items = entries.map((entry) => {
    const keys = titleKeys(entry.title);
    const item = {
      entry,
      titleKeys: keys,
      parts: listedParts(entry.title, keys),
      artist: artistKey(entry.artist),
      artistParts: entry.artist
        .split(ARTIST_SEPARATORS)
        .map(artistKey)
        .filter(Boolean),
      isLive: isLiveRecording(entry.title),
    };
    for (const key of item.titleKeys) {
      if (!itemsByTitleKey.has(key)) itemsByTitleKey.set(key, []);
      itemsByTitleKey.get(key).push(item);
    }
    return item;
  });
  return { items, itemsByTitleKey };
}

// 0 is no match, 2 is the same line-up. The score is needed because one song
// can be listed twice: "Queen" alone has to pick "Queen" over "George Michael & Queen".
function artistScore(item, trackArtists) {
  if (trackArtists.length === 0) return 0;
  if (trackArtists.join(" and ") === item.artist) return 2;

  const matchingTrackArtists = trackArtists.filter(
    (trackArtist) =>
      isSameArtist(trackArtist, item.artist) ||
      item.artistParts.includes(trackArtist),
  );
  if (matchingTrackArtists.length === 0) return 0;

  const matchingEntryArtists = item.artistParts.filter((entryArtist) =>
    trackArtists.some((trackArtist) => isSameArtist(trackArtist, entryArtist)),
  );
  return (
    matchingTrackArtists.length / trackArtists.length +
    matchingEntryArtists.length / item.artistParts.length
  );
}

function editDistance(firstText, secondText) {
  let previousRow = Array.from(
    { length: secondText.length + 1 },
    (_, index) => index,
  );
  for (let firstIndex = 1; firstIndex <= firstText.length; firstIndex += 1) {
    const currentRow = [firstIndex];
    for (
      let secondIndex = 1;
      secondIndex <= secondText.length;
      secondIndex += 1
    ) {
      const substitutionCost =
        firstText[firstIndex - 1] === secondText[secondIndex - 1] ? 0 : 1;
      currentRow[secondIndex] = Math.min(
        previousRow[secondIndex] + 1,
        currentRow[secondIndex - 1] + 1,
        previousRow[secondIndex - 1] + substitutionCost,
      );
    }
    previousRow = currentRow;
  }
  return previousRow[secondText.length];
}

const FUZZY_THRESHOLD = 0.85;
const PART_SUFFIX_SIMILARITY = 0.9;
const LONGEST_PART_SUFFIX_IN_WORDS = 2;
const SHORTEST_TITLE_FOR_PART_SUFFIX = 8;

function titleSimilarity(firstKey, secondKey) {
  const [shortKey, longKey] =
    firstKey.length <= secondKey.length
      ? [firstKey, secondKey]
      : [secondKey, firstKey];
  // "Another Brick In The Wall" against "Another Brick In The Wall Pt 2": a
  // short tail is a part number, a long tail is a different song.
  if (
    shortKey.length >= SHORTEST_TITLE_FOR_PART_SUFFIX &&
    longKey.startsWith(`${shortKey} `)
  ) {
    const suffixWords = longKey.slice(shortKey.length + 1).split(" ");
    if (suffixWords.length <= LONGEST_PART_SUFFIX_IN_WORDS) {
      return PART_SUFFIX_SIMILARITY;
    }
  }
  if (longKey.length === 0) return 0;
  return 1 - editDistance(firstKey, secondKey) / longKey.length;
}

// "Love The Way You Lie (Part II)" is another song than the original.
function isSamePart(item, track) {
  const part = partNumber(track.title);
  return part === null || item.parts.includes(part);
}

function findExactMatch(track, trackArtists, trackTitleKeys, index) {
  const scoreByItem = new Map();
  for (const key of trackTitleKeys) {
    for (const item of index.itemsByTitleKey.get(key) ?? []) {
      if (!isSamePart(item, track)) continue;
      const score = artistScore(item, trackArtists);
      if (score > 0) scoreByItem.set(item, score);
    }
  }
  if (scoreByItem.size === 0) return null;

  const trackIsLive = isLiveRecording(track.title);
  const [[bestItem]] = [...scoreByItem].sort(
    ([firstItem, firstScore], [secondItem, secondScore]) =>
      secondScore - firstScore ||
      Number(firstItem.isLive !== trackIsLive) -
        Number(secondItem.isLive !== trackIsLive) ||
      firstItem.entry.position - secondItem.entry.position,
  );
  return bestItem;
}

function findFuzzyMatch(track, trackArtists, trackTitleKeys, index) {
  let bestItem = null;
  let bestSimilarity = FUZZY_THRESHOLD;
  let bestArtistScore = 0;
  for (const item of index.items) {
    if (!isSamePart(item, track)) continue;
    const score = artistScore(item, trackArtists);
    if (score === 0) continue;
    for (const trackKey of trackTitleKeys) {
      for (const entryKey of item.titleKeys) {
        const similarity = titleSimilarity(trackKey, entryKey);
        if (
          similarity > bestSimilarity ||
          (similarity === bestSimilarity && score > bestArtistScore)
        ) {
          bestItem = item;
          bestSimilarity = similarity;
          bestArtistScore = score;
        }
      }
    }
  }
  return bestItem;
}

export function matchTrack(track, index) {
  const trackArtists = track.artists.map(artistKey).filter(Boolean);
  const trackTitleKeys = titleKeys(track.title);

  const exactItem = findExactMatch(track, trackArtists, trackTitleKeys, index);
  if (exactItem) return { entry: exactItem.entry, confidence: "exact" };

  const fuzzyItem = findFuzzyMatch(track, trackArtists, trackTitleKeys, index);
  if (fuzzyItem) return { entry: fuzzyItem.entry, confidence: "fuzzy" };

  return null;
}

export function checkPlaylist(tracks, entries) {
  const index = buildIndex(entries);
  const matchByPosition = new Map();
  const unmatched = [];
  for (const track of tracks) {
    const match = matchTrack(track, index);
    if (!match) {
      unmatched.push(track);
      continue;
    }
    const { position } = match.entry;
    const earlierMatch = matchByPosition.get(position);
    if (
      !earlierMatch ||
      (earlierMatch.confidence === "fuzzy" && match.confidence === "exact")
    ) {
      matchByPosition.set(position, { track, ...match });
    }
  }
  const matched = [...matchByPosition.values()].sort(
    (firstMatch, secondMatch) =>
      firstMatch.entry.position - secondMatch.entry.position,
  );
  return { total: tracks.length, matched, unmatched };
}
