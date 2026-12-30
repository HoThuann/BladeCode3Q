import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const SITE_URL = "https://hothuann.github.io/BladeCode3Q/";
const codesPath = resolve("data/codes.json");
const outPath = resolve("feed.xml");

function escXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const data = JSON.parse(readFileSync(codesPath, "utf8"));
const codes = Array.isArray(data.codes) ? data.codes : [];
const activeItems = codes.slice(0, 30);

const itemsXml = activeItems
  .map((item) => {
    const code = escXml(item.code);
    const reward = escXml(item.rewards?.vi || item.rewards?.en || "");
    const status = item.status === "expired" ? "expired" : "active";
    const expiry = item.expiryDate ? ` (Expires: ${escXml(item.expiryDate)})` : "";
    const pubDate = item.releaseDate
      ? new Date(`${item.releaseDate}T00:00:00Z`).toUTCString()
      : new Date(data.lastUpdated || Date.now()).toUTCString();
    const guid = `bladecode3q-${code}-${escXml(item.releaseDate || "")}`;

    return `    <item>
      <title>${code} [${status.toUpperCase()}]</title>
      <link>${SITE_URL}#vault</link>
      <guid isPermaLink="false">${guid}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${reward}${expiry}</description>
    </item>`;
  })
  .join("\n");

const buildDate = new Date(data.lastUpdated || Date.now()).toUTCString();
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="./feed.xsl"?>
<rss version="2.0">
  <channel>
    <title>Blade War: Three Kingdoms — Gift Codes</title>
    <link>${SITE_URL}</link>
    <description>Latest verified gift codes for Blade War: Three Kingdoms.</description>
    <lastBuildDate>${buildDate}</lastBuildDate>
${itemsXml}
  </channel>
</rss>
`;

writeFileSync(outPath, xml, "utf8");
console.log(`Generated ${outPath} with ${activeItems.length} items.`);
