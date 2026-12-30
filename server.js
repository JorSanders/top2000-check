import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { answerPlaylistRequest } from "./src/playlist-reader.js";

const projectFolder = dirname(fileURLToPath(import.meta.url));

try {
  process.loadEnvFile(join(projectFolder, ".env"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  console.log("No .env file, so I only read the first 100 songs.");
}

const port = Number(process.env.PORT ?? 6709);

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

function sendJson(response, httpStatus, body) {
  response.writeHead(httpStatus, {
    "content-type": CONTENT_TYPES[".json"],
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(body));
}

function sendNotFound(response) {
  response.writeHead(404, { "content-type": CONTENT_TYPES[".txt"] });
  response.end("Not found");
}

async function servePlaylist(requestUrl, response) {
  const { httpStatus, body } = await answerPlaylistRequest(
    requestUrl.searchParams.get("id") ?? "",
    {
      clientId: process.env.SPOTIFY_CLIENT_ID,
      clientSecret: process.env.SPOTIFY_CLIENT_SECRET,
    },
  );
  sendJson(response, httpStatus, body);
}

async function serveFile(requestPath, response) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(requestPath);
  } catch {
    sendNotFound(response);
    return;
  }
  const filePath = join(
    projectFolder,
    decodedPath.endsWith("/") ? `${decodedPath}index.html` : decodedPath,
  );
  const contentType = CONTENT_TYPES[extname(filePath)];
  const isHidden = decodedPath.split("/").some((part) => part.startsWith("."));
  if (
    !contentType ||
    isHidden ||
    !filePath.startsWith(projectFolder + sep) ||
    filePath.includes(`${sep}node_modules${sep}`)
  ) {
    sendNotFound(response);
    return;
  }
  try {
    const fileContent = await readFile(filePath);
    response.writeHead(200, {
      "content-type": contentType,
      "cache-control": "no-cache",
    });
    response.end(fileContent);
  } catch {
    sendNotFound(response);
  }
}

async function handleRequest(request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { allow: "GET, HEAD" });
    response.end();
    return;
  }
  const requestUrl = new URL(request.url, `http://127.0.0.1:${port}`);
  if (requestUrl.pathname === "/api/playlist") {
    await servePlaylist(requestUrl, response);
    return;
  }
  await serveFile(requestUrl.pathname, response);
}

const server = createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    console.error(error);
    if (!response.headersSent) {
      response.writeHead(500, { "content-type": CONTENT_TYPES[".txt"] });
    }
    response.end("Something went wrong");
  });
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(
      `Port ${port} is already in use. Stop the other program or pick another port with PORT=6710 npm run dev.`,
    );
  } else {
    console.error(error);
  }
  process.exit(1);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Top 2000 checker runs at http://127.0.0.1:${port}/`);
});
