import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CODES_FILE = path.resolve(process.cwd(), "data/codes.json");
const DISCORD_API_BASE = "https://discord.com/api/v10";
const GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_CHANNEL_IDS = "1580163321942773883";
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const GEMINI_BATCH_SIZE = 12;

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
  "PLAYERS",
  "SPECIAL",
  "BONUSES",
]);

const LOCALES = ["vi", "en", "zh-CN", "zh-TW", "ko", "ja"];
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url, options, maxRetries = 4) {
  let lastError = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, options);
      if (!RETRYABLE_STATUS.has(res.status) || attempt === maxRetries) {
        return res;
      }

      let waitMs = Math.min(2000 * 2 ** (attempt - 1), 15000);
      if (res.status === 429) {
        const retryAfterHeader = res.headers.get("retry-after");
        const body = await res.json().catch(() => ({}));
        const waitSec = Number(body.retry_after || retryAfterHeader || 5);
        waitMs = Math.ceil(waitSec * 1000) + 250;
      }
      console.warn(
        `HTTP ${res.status} from ${url.split("?")[0]}. Waiting ${waitMs}ms before retry ${attempt}/${maxRetries}...`
      );
      await sleep(waitMs);
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries) break;
      const waitMs = Math.min(2000 * 2 ** (attempt - 1), 15000);
      console.warn(
        `Network error (${err.message}). Waiting ${waitMs}ms before retry ${attempt}/${maxRetries}...`
      );
      await sleep(waitMs);
    }
  }
  throw lastError || new Error(`Exhausted retries for ${url.split("?")[0]}`);
}

export function extractCandidateTokens(text) {
  if (!text) return [];
  const matches = text.match(/\b[A-Za-z0-9_-]{4,32}\b/g) || [];
  return [...new Set(matches)].filter((token) => {
    if (FALSE_POSITIVES.has(token.toUpperCase())) return false;
    if (/^\d+$/.test(token)) return false;
    return true;
  });
}

function extractComponentsText(components, parts) {
  if (!Array.isArray(components)) return;
  for (const comp of components) {
    if (!comp || typeof comp !== "object") continue;
    if (typeof comp.content === "string" && comp.content.trim()) {
      parts.push(comp.content);
    }
    if (typeof comp.label === "string" && comp.label.trim()) {
      parts.push(comp.label);
    }
    if (Array.isArray(comp.components)) {
      extractComponentsText(comp.components, parts);
    }
    if (comp.accessory) {
      extractComponentsText([comp.accessory], parts);
    }
  }
}

export function extractMessageText(msg) {
  if (!msg || typeof msg !== "object") return "";
  const parts = [];

  if (typeof msg.content === "string" && msg.content.trim()) {
    parts.push(msg.content);
  }

  if (Array.isArray(msg.embeds)) {
    for (const embed of msg.embeds) {
      if (!embed || typeof embed !== "object") continue;
      if (embed.author?.name) parts.push(embed.author.name);
      if (embed.title) parts.push(embed.title);
      if (embed.description) parts.push(embed.description);
      if (Array.isArray(embed.fields)) {
        for (const field of embed.fields) {
          if (field?.name) parts.push(field.name);
          if (field?.value) parts.push(field.value);
        }
      }
      if (embed.footer?.text) parts.push(embed.footer.text);
    }
  }

  extractComponentsText(msg.components, parts);

  // Include forwarded messages (Discord message_snapshots)
  if (Array.isArray(msg.message_snapshots)) {
    for (const snap of msg.message_snapshots) {
      const snapText = extractMessageText(snap?.message);
      if (snapText) parts.push(snapText);
    }
  }

  return parts.join("\n").trim();
}

export function extractMessageImageUrls(msg) {
  if (!msg || typeof msg !== "object") return [];
  const urls = [];

  if (Array.isArray(msg.attachments)) {
    for (const att of msg.attachments) {
      if (!att?.url) continue;
      const isImageType = typeof att.content_type === "string" && att.content_type.startsWith("image/");
      const isImageExt = /\.(png|jpe?g|webp|gif)(\?|$)/i.test(att.url);
      if (isImageType || isImageExt) {
        urls.push(att.url);
      }
    }
  }

  if (Array.isArray(msg.embeds)) {
    for (const embed of msg.embeds) {
      if (!embed || typeof embed !== "object") continue;
      if (embed.image?.url) urls.push(embed.image.url);
      if (embed.thumbnail?.url) urls.push(embed.thumbnail.url);
    }
  }

  if (Array.isArray(msg.message_snapshots)) {
    for (const snap of msg.message_snapshots) {
      urls.push(...extractMessageImageUrls(snap?.message));
    }
  }

  return [...new Set(urls)];
}

async function fetchImageAsInlineData(url) {
  try {
    const res = await fetchWithRetry(url, {
      headers: { "User-Agent": "BladeWarGiftCodeBot/1.0" },
    });
    if (!res.ok) {
      console.warn(`Skipping image (${res.status}): ${url}`);
      return null;
    }

    const contentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!contentType.startsWith("image/")) {
      return null;
    }

    const contentLength = Number(res.headers.get("content-length") || 0);
    if (contentLength > MAX_IMAGE_BYTES) {
      console.warn(`Skipping image exceeding 4MB (${contentLength} bytes): ${url}`);
      return null;
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > MAX_IMAGE_BYTES) {
      console.warn(`Skipping image exceeding 4MB (${buffer.byteLength} bytes): ${url}`);
      return null;
    }

    return {
      inlineData: {
        mimeType: contentType,
        data: Buffer.from(buffer).toString("base64"),
      },
    };
  } catch (err) {
    console.warn(`Failed to download image (${err.message}): ${url}`);
    return null;
  }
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

async function parseBatchWithGemini(apiKey, batch) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;

  const batchForPrompt = batch.map(({ images, ...rest }) => rest);
  const imageParts = batch.flatMap((item) => item.images || []);

  const prompt = [
    "You are a precise game announcement parser for 'Blade War: Three Kingdoms'.",
    "Analyze the following Discord messages (and any attached banner/announcement images) and extract ONLY genuine gift codes (both active and expired).",
    "Ignore normal uppercase words (e.g., UPDATE, EVENT, SERVER, SEASON, DISCORD, REWARD, MAINTENANCE) or URLs.",
    "Never translate the gift code string itself.",
    "Set status to 'expired' if the message states the code has expired or its expiryDate is in the past; otherwise 'active'.",
    "For each valid gift code, preserve sourceChannelId and sourceMessageId from the input, and provide concise reward descriptions translated into all 6 languages: vi, en, zh-CN, zh-TW, ko, ja.",
    "If no expiry date is mentioned, set expiryDate to null. Otherwise format as YYYY-MM-DD.",
    "",
    "Messages:",
    JSON.stringify(batchForPrompt, null, 2),
  ].join("\n");

  const payload = {
    contents: [{ role: "user", parts: [{ text: prompt }, ...imageParts] }],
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

async function parseWithGemini(apiKey, candidates) {
  const allExtracted = [];
  for (let i = 0; i < candidates.length; i += GEMINI_BATCH_SIZE) {
    const batch = candidates.slice(i, i + GEMINI_BATCH_SIZE);
    const batchNum = Math.floor(i / GEMINI_BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(candidates.length / GEMINI_BATCH_SIZE);
    console.log(`Parsing Gemini batch ${batchNum}/${totalBatches} (${batch.length} message(s))...`);
    const extracted = await parseBatchWithGemini(apiKey, batch);
    allExtracted.push(...extracted);
  }
  return allExtracted;
}

function normalizeEntry(entry) {
  if (!entry || typeof entry.code !== "string" || entry.code.trim().length < 4) {
    return { valid: false, reason: "missing or too-short code" };
  }
  if (!entry.sourceChannelId || typeof entry.sourceChannelId !== "string") {
    return { valid: false, reason: `missing sourceChannelId for "${entry.code}"` };
  }
  if (!entry.sourceMessageId || typeof entry.sourceMessageId !== "string") {
    return { valid: false, reason: `missing sourceMessageId for "${entry.code}"` };
  }
  const rawRewards = entry.rewards && typeof entry.rewards === "object" ? entry.rewards : {};
  const fallback =
    (typeof rawRewards.en === "string" && rawRewards.en.trim()) ||
    (typeof rawRewards.vi === "string" && rawRewards.vi.trim()) ||
    LOCALES.map((loc) => (typeof rawRewards[loc] === "string" ? rawRewards[loc].trim() : "")).find(Boolean);

  if (!fallback) {
    return { valid: false, reason: `empty rewards for "${entry.code}"` };
  }

  const rewards = {};
  for (const loc of LOCALES) {
    const val = typeof rawRewards[loc] === "string" ? rawRewards[loc].trim() : "";
    rewards[loc] = val || fallback;
  }

  return { valid: true, entry: { ...entry, rewards } };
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
    throw new Error(
      "Missing required environment variables: DISCORD_BOT_TOKEN, GEMINI_API_KEY, or DISCORD_CHANNEL_IDS"
    );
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
  let successfulChannels = 0;
  const channelErrors = [];

  console.log(`Scanning ${channelIds.length} Discord channel(s): ${channelIds.join(", ")}`);

  for (let i = 0; i < channelIds.length; i++) {
    const channelId = channelIds[i];
    try {
      const messages = await fetchDiscordMessages(discordToken, channelId);
      successfulChannels++;
      let channelCandidates = 0;

      for (let idx = 0; idx < messages.length; idx++) {
        const msg = messages[idx];
        const isRecent = idx < 5;
        if (!msg?.id || (!isRecent && seenMessageIds.has(msg.id))) continue;

        const text = extractMessageText(msg);
        const tokens = extractCandidateTokens(text);
        const imageUrls = extractMessageImageUrls(msg);
        if (tokens.length === 0 && imageUrls.length === 0) continue;

        const images = (
          await Promise.all(imageUrls.map((url) => fetchImageAsInlineData(url)))
        ).filter(Boolean);

        candidates.push({
          sourceChannelId: channelId,
          sourceMessageId: msg.id,
          releaseDate: (msg.timestamp || new Date().toISOString()).slice(0, 10),
          candidateTokens: tokens,
          text,
          imageCount: images.length,
          images,
        });
        channelCandidates++;
      }
      console.log(
        `Channel ${channelId}: fetched ${messages.length} message(s), ${channelCandidates} candidate(s).`
      );
    } catch (err) {
      console.warn(`Channel ${channelId} failed: ${err.message}`);
      channelErrors.push(`${channelId}: ${err.message}`);
    }

    if (i < channelIds.length - 1) {
      await sleep(400);
    }
  }

  if (successfulChannels === 0) {
    throw new Error(`All Discord channels failed to fetch:\n${channelErrors.join("\n")}`);
  }

  console.log(`Scanned ${successfulChannels}/${channelIds.length} channel(s) successfully.`);

  if (candidates.length > 0) {
    const extracted = await parseWithGemini(geminiKey, candidates);
    const extractedCodesList = extracted.map((e) => e?.code).filter(Boolean);
    console.log(
      `Gemini returned ${extracted.length} extracted item(s): ${extractedCodesList.join(", ") || "none"}.`
    );
    const newEntries = [];

    for (const rawItem of extracted) {
      const result = normalizeEntry(rawItem);
      if (!result.valid) {
        console.warn(`Skipped extracted item (${result.reason}).`);
        continue;
      }
      const item = result.entry;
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
      console.log(`Added ${newEntries.length} new gift code(s): ${newEntries.map((e) => e.code).join(", ")}`);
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

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
