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
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, detail: "Method not allowed" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }

  if (!body || typeof body !== "object") {
    return res.status(400).json({ ok: false, detail: "Invalid JSON body" });
  }

  const type = body.type === "new_code" ? "new_code" : body.type === "expired" ? "expired" : "";
  const code = String(body.code || "").trim().slice(0, 64);
  const note = String(body.note || "").trim().slice(0, 300);

  if (!type || !code) {
    return res.status(400).json({ ok: false, detail: "Missing type or code" });
  }

  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) {
    return res.status(200).json({ ok: false, mode: "unconfigured" });
  }

  const isNew = type === "new_code";
  const embed = {
    title: isNew ? "🎁 Góp Giftcode Mới" : "⚠️ Báo Code Hỏng / Hết Hạn",
    color: isNew ? 0x34d399 : 0xfbbf24,
    fields: [
      { name: "Mã Code", value: `\`${code}\``, inline: true },
      { name: "Loại", value: isNew ? "Code mới" : "Báo hết hạn / lỗi", inline: true },
      ...(note ? [{ name: "Ghi chú", value: note, inline: false }] : []),
    ],
    timestamp: new Date().toISOString(),
    footer: { text: "BladeCode3Q Community Report" },
  };

  try {
    const discordRes = await fetch(webhookUrl, {
      method: "POST",
      signal: AbortSignal.timeout(6000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ embeds: [embed] }),
    });

    if (!discordRes.ok) {
      return res.status(502).json({ ok: false, detail: `Webhook error (${discordRes.status})` });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(504).json({ ok: false, detail: "Webhook timeout" });
  }
};
