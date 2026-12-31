const ALLOWED_ORIGINS = new Set([
  "https://hothuann.github.io",
  "https://bladecode3q.vercel.app",
]);

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

module.exports = async function handler(req, res) {
  const origin = req.headers.origin;
  if (isAllowedOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "GET") {
    return res.status(405).json({ code: 405, detail: "Method not allowed" });
  }

  const userId = String(req.query.user_id || "").trim();
  const code = String(req.query.code || "").trim();
  const region = String(req.query.region || "global").trim();
  const cloudId = String(req.query.cloud_id || "167").trim();

  if (!/^\d{5,25}$/.test(userId) || !code || code.length > 64) {
    return res.status(400).json({ code: 400, detail: "Invalid user_id or code" });
  }

  const targetUrl =
    `https://bof-server.tuyooglobal.com/api/reserve-server/redeem/v1/redeemCodeExchange` +
    `?user_id=${encodeURIComponent(userId)}` +
    `&code=${encodeURIComponent(code)}` +
    `&region=${encodeURIComponent(region)}` +
    `&cloud_id=${encodeURIComponent(cloudId)}`;

  try {
    const upstreamRes = await fetch(targetUrl, {
      method: "GET",
      signal: AbortSignal.timeout(8000),
      headers: {
        Origin: "https://bladewar.evistagame.com",
        Referer: "https://bladewar.evistagame.com/",
        "User-Agent":
          req.headers["user-agent"] ||
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });

    const text = await upstreamRes.text();
    try {
      const parsed = JSON.parse(text);
      return res.status(upstreamRes.status).json(parsed);
    } catch {
      return res
        .status(502)
        .json({ code: -1, detail: `Upstream non-JSON (${upstreamRes.status})` });
    }
  } catch (err) {
    const isTimeout = err && err.name === "TimeoutError";
    return res.status(504).json({
      code: -1,
      detail: isTimeout ? "Upstream timeout" : "Upstream connection error",
    });
  }
};
