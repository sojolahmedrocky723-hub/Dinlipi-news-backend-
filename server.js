const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());

const PORT = process.env.PORT || 3000;

const SOURCES = [
  {
    name: "সময় টিভি",
    lang: "bn",
    cat: "সময় টিভি",
    urls: [
      "https://www.somoynews.tv/rss.xml",
      "https://news.google.com/rss/search?q=site:somoynews.tv&hl=bn&gl=BD&ceid=BD:bn"
    ]
  },
  {
    name: "ইন্ডিপেনডেন্ট টিভি",
    lang: "bn",
    cat: "ইন্ডিপেনডেন্ট",
    urls: [
      "https://www.itvbd.com/feed",
      "https://news.google.com/rss/search?q=site:itvbd.com&hl=bn&gl=BD&ceid=BD:bn"
    ]
  },
  {
    name: "একাত্তর টিভি",
    lang: "bn",
    cat: "একাত্তর টিভি",
    urls: [
      "https://www.ekattor.tv/feed",
      "https://news.google.com/rss/search?q=site:ekattor.tv&hl=bn&gl=BD&ceid=BD:bn"
    ]
  },
  {
    name: "BBC World",
    lang: "en",
    cat: "World (EN)",
    urls: ["https://feeds.bbci.co.uk/news/world/rss.xml"]
  },
  {
    name: "Al Jazeera",
    lang: "en",
    cat: "World (EN)",
    urls: ["https://www.aljazeera.com/xml/rss/all.xml"]
  },
  {
    name: "CNN World",
    lang: "en",
    cat: "World (EN)",
    urls: ["http://rss.cnn.com/rss/edition_world.rss"]
  }
];

let newsStore = [];
const seenUrls = new Set();
let lastSync = null;

function decodeXml(str = "") {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function extractTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? decodeXml(m[1]) : "";
}

function extractImg(block) {
  const media = block.match(/(?:media:content|media:thumbnail|enclosure)[^>]+url=["']([^"']+)["']/i);
  if (media && media[1].startsWith("http")) return media[1];
  const img = block.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (img && img[1].startsWith("http")) return img[1];
  return "";
}

function parseRssItems(xml, source) {
  const items = [];
  const matches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const block of matches) {
    const title = extractTag(block, "title");
    const link = extractTag(block, "link");
    const pubDate = extractTag(block, "pubDate") || new Date().toISOString();
    const img = extractImg(block);
    if (title && link) {
      items.push({
        title,
        url: link,
        source: source.name,
        cat: source.cat,
        lang: source.lang,
        pubDate,
        img
      });
    }
  }
  return items;
}

async function fetchWithTimeout(url, ms = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "DinLipiNewsBot/1.0" }
    });
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

async function syncAllNews() {
  let added = 0;
  for (const src of SOURCES) {
    for (const url of src.urls) {
      const xml = await fetchWithTimeout(url);
      if (!xml) continue;
      const items = parseRssItems(xml, src);
      for (const item of items) {
        if (!seenUrls.has(item.url)) {
          seenUrls.add(item.url);
          newsStore.unshift(item);
          added++;
        }
      }
    }
  }
  newsStore.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
  if (newsStore.length > 1000) newsStore = newsStore.slice(0, 1000);
  lastSync = new Date().toISOString();
  console.log(`[Sync] ${lastSync} | Total: ${newsStore.length} | New: ${added}`);
}

app.get("/api/news", (req, res) => {
  const lang = req.query.lang;
  const cat = req.query.cat;
  const limit = Math.min(Number(req.query.limit || 200), 1000);

  let list = newsStore;
  if (lang) list = list.filter((n) => n.lang === lang);
  if (cat && cat !== "All") list = list.filter((n) => n.cat === cat);

  res.json({
    ok: true,
    lastSync,
    count: list.length,
    items: list.slice(0, limit)
  });
});

app.get("/health", (_, res) => res.json({ status: "ok", total: newsStore.length, lastSync }));

syncAllNews();
setInterval(syncAllNews, 2 * 60 * 1000); // প্রতি ২ মিনিটে সিঙ্ক

app.listen(PORT, () => console.log(`DinLipi News Backend running on :${PORT}`));
