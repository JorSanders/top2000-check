import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const EXPECTED_ENTRIES = 2000;

const projectFolder = join(dirname(fileURLToPath(import.meta.url)), "..");
const year = Number(process.argv[2] ?? new Date().getFullYear());

function stop(message) {
  console.error(message);
  process.exit(1);
}

if (!Number.isInteger(year) || year < 1999) {
  stop("Give the year of the list, for example: npm run top2000 -- 2026");
}

const chartUrl = `https://www.nporadio2.nl/api/charts/npo-radio-2-top-2000-van-${year}-12-25`;

async function downloadChart() {
  let response;
  try {
    response = await fetch(chartUrl, {
      headers: { "user-agent": "top2000-check" },
    });
  } catch (error) {
    stop(`I could not reach nporadio2.nl: ${error.message}`);
  }
  if (!response.ok) {
    stop(
      `nporadio2.nl has no list for ${year} at ${chartUrl} (HTTP ${response.status}).`,
    );
  }
  try {
    return await response.json();
  } catch {
    stop(`nporadio2.nl did not answer with JSON at ${chartUrl}.`);
  }
}

const chart = await downloadChart();
if (!Array.isArray(chart.positions) || chart.positions.length === 0) {
  stop(
    "The list from nporadio2.nl has no positions, its format may have changed.",
  );
}

const entries = chart.positions
  .map((chartPosition) => ({
    position: chartPosition.position?.current,
    // NPO writes 0 for a song that was not in last year's list.
    previous: chartPosition.position?.previous || null,
    artist: chartPosition.track?.artist?.trim(),
    title: chartPosition.track?.title?.trim(),
    broadcast: chartPosition.broadcastTime ?? null,
  }))
  .sort(
    (firstEntry, secondEntry) => firstEntry.position - secondEntry.position,
  );

const incompleteEntry = entries.find(
  (entry) => !Number.isInteger(entry.position) || !entry.artist || !entry.title,
);
if (incompleteEntry) {
  stop(
    `An entry misses its position, artist or title: ${JSON.stringify(incompleteEntry)}`,
  );
}
if (entries.length !== EXPECTED_ENTRIES) {
  console.warn(
    `Expected ${EXPECTED_ENTRIES} entries but got ${entries.length}.`,
  );
}

const outputPath = join(projectFolder, "data", `top2000-${year}.json`);
try {
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(
    outputPath,
    `${JSON.stringify({ year, source: chartUrl, entries })}\n`,
  );
} catch (error) {
  stop(`I could not write ${outputPath}: ${error.message}`);
}
console.log(`Wrote ${entries.length} entries to ${outputPath}`);
