// A small job board: a JSON API and one page. Run with `npm start`.
import "./lib/load-env.js";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadJobs, searchJobs, findJob } from "./lib/jobs.js";
import { SavedJobsStore } from "./lib/saved-jobs.js";

const PORT = Number(process.env.PORT ?? 3000);
const DEFAULT_SAVED_JOBS_FILE = fileURLToPath(new URL("./.data/saved-jobs.json", import.meta.url));
const MAX_BODY_BYTES = 16 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) throw new HttpError(413, "Request body is too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Request body must be valid JSON");
  }
}

export function createApp({ savedJobsFile = process.env.SAVED_JOBS_FILE || DEFAULT_SAVED_JOBS_FILE } = {}) {
  const savedJobs = new SavedJobsStore(savedJobsFile);

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");

      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs();
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")));
      }

      if (req.method === "GET" && url.pathname === "/api/saved") {
        const [jobs, ids] = await Promise.all([loadJobs(), savedJobs.getIds()]);
        const savedIds = new Set(ids);
        return sendJson(res, 200, jobs.filter((job) => savedIds.has(job.id)));
      }

      if (req.method === "POST" && url.pathname === "/api/saved") {
        const body = await readJsonBody(req);
        if (!body || typeof body.jobId !== "string" || !body.jobId.trim()) {
          throw new HttpError(400, 'A non-empty "jobId" string is required');
        }
        const jobId = body.jobId.trim();
        const job = findJob(await loadJobs(), jobId);
        if (!job) throw new HttpError(404, `Job not found: ${jobId}`);
        const { alreadySaved } = await savedJobs.add(jobId);
        return sendJson(res, alreadySaved ? 200 : 201, { job, alreadySaved });
      }

      const savedJobMatch = url.pathname.match(/^\/api\/saved\/([^/]+)$/);
      if (req.method === "DELETE" && savedJobMatch) {
        let jobId;
        try {
          jobId = decodeURIComponent(savedJobMatch[1]);
        } catch {
          throw new HttpError(400, "Job ID is not valid URL encoding");
        }
        if (!findJob(await loadJobs(), jobId)) throw new HttpError(404, `Job not found: ${jobId}`);
        const { removed } = await savedJobs.remove(jobId);
        if (!removed) throw new HttpError(404, `Job is not saved: ${jobId}`);
        return sendJson(res, 200, { removed: true, jobId });
      }

      if (req.method === "GET" && ["/", "/app.js", "/styles.css"].includes(url.pathname)) {
        const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
        const types = { "index.html": "text/html", "app.js": "text/javascript", "styles.css": "text/css" };
        const type = types[file];
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }
      return sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message });
      console.error(err);
      return sendJson(res, 500, { error: "Something went wrong" });
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
