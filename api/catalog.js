const repository = process.env.GITHUB_REPOSITORY || "surya3665/D2D";
const branch = process.env.GITHUB_BRANCH || "main";
const catalogPath = "public/catalog.json";

function reply(res, status, body) {
  res.status(status).json(body);
}

function githubHeaders(token) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

async function getCatalogFile(token) {
  const url = `https://api.github.com/repos/${repository}/contents/${catalogPath}?ref=${encodeURIComponent(branch)}`;
  const response = await fetch(url, { headers: githubHeaders(token), cache: "no-store" });
  if (!response.ok) throw new Error(`GitHub catalogue read failed (${response.status}).`);
  const file = await response.json();
  if (file.encoding !== "base64" || typeof file.content !== "string") throw new Error("GitHub returned an unsupported catalogue format.");
  return { catalog: JSON.parse(Buffer.from(file.content, "base64").toString("utf8")), sha: file.sha };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (req.method !== "GET" && req.method !== "PUT") {
    res.setHeader("Allow", "GET, PUT");
    return reply(res, 405, { error: "Method not allowed." });
  }

  const token = process.env.GITHUB_TOKEN;
  if (!token) return reply(res, 503, { error: "Shared catalogue sync is not configured. Add GITHUB_TOKEN to the Vercel project environment." });

  try {
    if (req.method === "GET") {
      const { catalog } = await getCatalogFile(token);
      return reply(res, 200, catalog);
    }

    const expectedPassword = process.env.ADMIN_PASSWORD || "D2D";
    if (req.headers["x-admin-password"] !== expectedPassword) return reply(res, 401, { error: "Admin authorization failed." });

    const catalog = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    if (!catalog || typeof catalog !== "object" || !catalog.business || !Array.isArray(catalog.services) || !Array.isArray(catalog.items) || !Array.isArray(catalog.prices)) {
      return reply(res, 400, { error: "Invalid catalogue data." });
    }

    const { sha } = await getCatalogFile(token);
    const updatedAt = new Date().toISOString();
    const content = Buffer.from(`${JSON.stringify({ ...catalog, updatedAt }, null, 2)}\n`, "utf8").toString("base64");
    const url = `https://api.github.com/repos/${repository}/contents/${catalogPath}`;
    const response = await fetch(url, {
      method: "PUT",
      headers: { ...githubHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Publish updated DAY TO DAY price catalogue",
        content,
        sha,
        branch,
      }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || `GitHub catalogue publish failed (${response.status}).`);
    return reply(res, 200, { ok: true, updatedAt, commit: result.commit?.sha });
  } catch (error) {
    return reply(res, 502, { error: error instanceof Error ? error.message : "Could not sync catalogue." });
  }
}
