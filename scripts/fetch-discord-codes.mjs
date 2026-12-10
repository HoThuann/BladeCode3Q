import fs from "node:fs/promises";
import path from "node:path";

const CODES_FILE = path.resolve(process.cwd(), "data/codes.json");
const DISCORD_API_BASE = "https://discord.com/api/v10";
const GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_CHANNEL_IDS = "1508761547697160193,1554103025256112149,1507214223804207184";

const FALSE_POSITIVES = new Set([
  "UPDATE",
  "EVENT",
  "SERVER",
  "SEASON",
  "MAINTENANCE",
  "NOTICE",
  "DISCORD",
  "OFFICIAL",
  "REWARD",
  "REWARDS",
  "GIFTCODE",
  "GIFTCODES",
  "BLADEWAR",
  "KINGDOMS",
  "ANDROID",
  "GOOGLE",
  "CHANNEL",
  "WELCOME",
  "SUPPORT",
  "VERSION",
]);

const LOCALES = ["vi", "en", "zh-CN", "zh-TW", "ko", "ja"];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url, options, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const res = await fetch(url, options);
    if (res.status === 429) {
      const retryAfterHeader = res.headers.get("retry-after");
      const body = await res.json().catch(() => ({}));
      const waitSec = Number(body.retry_after || retryAfterHeader || 5);
      console.warn(`Rate limited (429). Waiting ${waitSec}s before retry ${attempt}/${maxRetries}...`);
      await sleep(Math.ceil(waitSec * 1000) + 250);
      continue;
    }
    return res;
  }
  throw new Error(`Exhausted retries for ${url}`);
}

function extractCandidateTokens(text) {
  if (!text) return [];
  const matches = text.match(/\b[A-Za-z0-9_-]{6,24}\b/g) || [];
  return [...new Set(matches)].filter((token) => {
    if (FALSE_POSITIVES.has(token.toUpperCase())) return false;
    if (/^\d+$/.test(token)) return false;
    return true;
  });
}

async function fetchDiscordMessages(token, channelId) {
  const url = `${DISCORD_API_BASE}/channels/${channelId}/messages?limit=50`;
  const res = await fetchWithRetry(url, {
    headers: {
      Authorization: `Bot ${token}`,
      "User-Agent": "BladeWarGiftCodeBot/1.0",
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Discord API error ${res.status} on channel ${channelId}: ${errText}`);
  }

  return res.json();
}

async function parseWithGemini(apiKey, candidates) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;

  const prompt = [
    "You are a precise game announcement parser for 'Blade War: Three Kingdoms'.",
    "Analyze the following Discord messages and extract ONLY genuine gift codes (both active and expired).",
    "Ignore normal uppercase words (e.g., UPDATE, EVENT, SERVER, SEASON, DISCORD, REWARD, MAINTENANCE) or URLs.",
    "Never translate the gift code string itself.",
    "Set status to 'expired' if the message states the code has expired or its expiryDate is in the past; otherwise 'active'.",
    "For each valid gift code, preserve sourceChannelId and sourceMessageId from the input, and provide concise reward descriptions translated into all 6 languages: vi, en, zh-CN, zh-TW, ko, ja.",
    "If no expiry date is mentioned, set expiryDate to null. Otherwise format as YYYY-MM-DD.",
    "",
    "Messages:",
    JSON.stringify(candidates, null, 2),
  ].join("\n");

  const payload = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          extracted: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                code: { type: "STRING" },
                status: { type: "STRING", enum: ["active", "expired"] },
                expiryDate: { type: "STRING", nullable: true },
                sourceChannelId: { type: "STRING" },
                sourceMessageId: { type: "STRING" },
                releaseDate: { type: "STRING" },
                rewards: {
                  type: "OBJECT",
                  properties: {
                    vi: { type: "STRING" },
                    en: { type: "STRING" },
                    "zh-CN": { type: "STRING" },
                    "zh-TW": { type: "STRING" },
                    ko: { type: "STRING" },
                    ja: { type: "STRING" },
                  },
                  required: LOCALES,
                },
              },
              required: ["code", "sourceChannelId", "sourceMessageId", "releaseDate", "rewards"],
            },
          },
        },
        required: ["extracted"],
      },
    },
  };

  const res = await fetchWithRetry(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error ${res.status}: ${errText}`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) return [];

  const parsed = JSON.parse(rawText);
  return Array.isArray(parsed.extracted) ? parsed.extracted : [];
}

function isValidEntry(entry) {
  if (!entry || typeof entry.code !== "string" || entry.code.trim().length < 4) return false;
  if (!entry.sourceChannelId || typeof entry.sourceChannelId !== "string") return false;
  if (!entry.sourceMessageId || typeof entry.sourceMessageId !== "string") return false;
  if (!entry.rewards || typeof entry.rewards !== "object") return false;
  return LOCALES.every((loc) => typeof entry.rewards[loc] === "string" && entry.rewards[loc].trim().length > 0);
}

async function main() {
  const discordToken = process.env.DISCORD_BOT_TOKEN;
  const geminiKey = process.env.GEMINI_API_KEY;
  const rawChannelIds = process.env.DISCORD_CHANNEL_IDS || DEFAULT_CHANNEL_IDS;
  const channelIds = rawChannelIds
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  if (!discordToken || !geminiKey || channelIds.length === 0) {
    throw new Error("Missing required environment variables: DISCORD_BOT_TOKEN, GEMINI_API_KEY, or DISCORD_CHANNEL_IDS");
  }

  const rawFile = await fs.readFile(CODES_FILE, "utf8");
  const store = JSON.parse(rawFile);
  const existingCodes = Array.isArray(store.codes) ? store.codes : [];

  const today = new Date().toISOString().slice(0, 10);
  let hasChanges = false;

  for (const existing of existingCodes) {
    if (existing.status === "active" && existing.expiryDate && existing.expiryDate < today) {
      existing.status = "expired";
      hasChanges = true;
    }
  }

  const seenCodes = new Map(existingCodes.map((c) => [c.code.trim().toUpperCase(), c]));
  const seenMessageIds = new Set(existingCodes.map((c) => c.sourceMessageId).filter(Boolean));

  const candidates = [];

  for (let i = 0; i < channelIds.length; i++) {
    const channelId = channelIds[i];
    try {
      const messages = await fetchDiscordMessages(discordToken, channelId);
      for (const msg of messages) {
        if (!msg?.id || seenMessageIds.has(msg.id)) continue;
        const text = [
          msg.content || "",
          ...(msg.embeds || []).map((e) => `${e.title || ""} ${e.description || ""}`),
        ]
          .join("\n")
          .trim();

        const tokens = extractCandidateTokens(text);
        if (tokens.length === 0) continue;

        candidates.push({
          sourceChannelId: channelId,
          sourceMessageId: msg.id,
          releaseDate: (msg.timestamp || new Date().toISOString()).slice(0, 10),
          candidateTokens: tokens,
          text,
        });
      }
    } catch (err) {
      console.warn(`Skipping channel ${channelId}: ${err.message}`);
    }

    if (i < channelIds.length - 1) {
      await sleep(400);
    }
  }

  if (candidates.length > 0) {
    const extracted = await parseWithGemini(geminiKey, candidates);
    const newEntries = [];

    for (const item of extracted) {
      if (!isValidEntry(item)) continue;
      const normalizedCode = item.code.trim();
      const upperKey = normalizedCode.toUpperCase();
      const isExpired = item.status === "expired" || (item.expiryDate && item.expiryDate < today);
      const computedStatus = isExpired ? "expired" : "active";

      const existing = seenCodes.get(upperKey);
      if (existing) {
        if (existing.status !== computedStatus && computedStatus === "expired") {
          existing.status = "expired";
          hasChanges = true;
        }
        continue;
      }

      const entry = {
        code: normalizedCode,
        status: computedStatus,
        releaseDate: item.releaseDate || today,
        expiryDate: item.expiryDate || null,
        sourceChannelId: item.sourceChannelId,
        sourceMessageId: item.sourceMessageId,
        rewards: item.rewards,
      };
      seenCodes.set(upperKey, entry);
      newEntries.push(entry);
    }

    if (newEntries.length > 0) {
      store.codes = [...newEntries, ...existingCodes];
      hasChanges = true;
      console.log(`Added ${newEntries.length} new gift code(s).`);
    }
  } else {
    console.log("No new candidate messages found across channels.");
  }

  if (!hasChanges) {
    console.log("No new code changes; updating lastChecked timestamp.");
    store.lastChecked = new Date().toISOString();
    await fs.writeFile(CODES_FILE, `${JSON.stringify(store, null, 2)}\n`, "utf8");
    return;
  }

  // Final strict validation & normalization before writing
  const LOCALES = ["vi", "en", "zh-CN", "zh-TW", "ko", "ja"];
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  const dedupedMap = new Map();

  for (const item of store.codes) {
    if (!item || typeof item.code !== "string" || !item.code.trim()) {
      throw new Error("Validation failed: found entry with empty code.");
    }
    const cleanCode = item.code.trim();
    const key = cleanCode.toUpperCase();
    const expiryDate =
      typeof item.expiryDate === "string" && dateRe.test(item.expiryDate)
        ? item.expiryDate
        : null;
    const isExpired =
      item.status === "expired" || (expiryDate !== null && expiryDate < today);
    const status = isExpired ? "expired" : "active";

    const rawRewards = item.rewards && typeof item.rewards === "object" ? item.rewards : {};
    const fallbackText =
      LOCALES.map((l) => (typeof rawRewards[l] === "string" ? rawRewards[l].trim() : "")).find(
        Boolean
      ) || "";
    if (!fallbackText) {
      throw new Error(`Validation failed: "${cleanCode}" has no reward description in any locale.`);
    }
    const rewards = {};
    for (const loc of LOCALES) {
      const val = typeof rawRewards[loc] === "string" ? rawRewards[loc].trim() : "";
      rewards[loc] = val || fallbackText;
    }

    const normalized = {
      ...item,
      code: cleanCode,
      status,
      expiryDate,
      rewards,
    };

    if (!dedupedMap.has(key)) {
      dedupedMap.set(key, normalized);
    } else {
      const prev = dedupedMap.get(key);
      if (normalized.status === "expired") prev.status = "expired";
    }
  }

  store.codes = Array.from(dedupedMap.values());
  const nowIso = new Date().toISOString();
  store.lastUpdated = nowIso;
  store.lastChecked = nowIso;
  await fs.writeFile(CODES_FILE, `${JSON.stringify(store, null, 2)}\n`, "utf8");
  console.log("Updated data/codes.json successfully.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
