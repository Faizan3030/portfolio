// Usage: node youtube-views.mjs youtube.json
//
// Two public sources. The feeds give exact counts for the 15 newest videos and the 15 most viewed shorts,
// but they go down now and then. The channel's Shorts page covers more videos with rounded counts
// ("1.4K"), so a count from there is only used when it is higher than the one already saved.
// A short outage is normal and isn't reported as a failure. No new numbers for two days is.
import { readFileSync, writeFileSync } from "node:fs";

const CHANNEL = "UCOo9N_nQY0I4qYypr48EEtw";
const base = process.env.BASE ?? "https://www.youtube.com";
const feeds = [`/feeds/videos.xml?channel_id=${CHANNEL}`, `/feeds/videos.xml?playlist_id=UUPS${CHANNEL.slice(2)}`];
const page = `/channel/${CHANNEL}/shorts?hl=en&gl=US`;

const file = process.argv[2];
const saved = JSON.parse(readFileSync(file, "utf8"));
const each = { ...saved.each };
const read = { feed: 0, page: 0 };

async function get(path) {
  let status;
  for (const wait of [0, 5, 15]) {
    await new Promise((r) => setTimeout(r, wait * 1000));
    try {
      const res = await fetch(base + path, { headers: { "accept-language": "en-US,en" } });
      if (res.ok) return await res.text();
      status = `HTTP ${res.status}`;
    } catch (e) {
      status = e.message;
    }
  }
  console.log(`::notice::${path.split("?")[0]}: ${status}`);
  return "";
}

const exact = new Set();
for (const feed of feeds) {
  for (const [, entry] of (await get(feed)).matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = entry.match(/<yt:videoId>([\w-]{11})</)?.[1];
    const views = entry.match(/<media:statistics views="(\d+)"/)?.[1];
    if (!id || !views) continue;
    each[id] = { views: Number(views) };
    exact.add(id);
    read.feed++;
  }
}

for (const part of (await get(page)).split("shorts-shelf-item-").slice(1)) {
  const id = part.match(/^[\w-]{11}/)?.[0];
  const [, n, unit] = part.match(/"content":"([\d.,]+)([KMB]?) views?"/) ?? [];
  if (!id || !n) continue;
  read.page++;
  const views = Math.round(Number(n.replace(/,/g, "")) * { "": 1, K: 1e3, M: 1e6, B: 1e9 }[unit]);
  if (!exact.has(id)) each[id] = { views: Math.max(views, each[id]?.views ?? 0) };
}

if (!read.feed && !read.page) {
  const hours = Math.round((Date.now() - Date.parse(saved.updated)) / 36e5);
  const stuck = hours >= 48;
  console.log(`::${stuck ? "error" : "warning"}::No counts from YouTube. The last good ones are ${hours} hours old and stay in place.`);
  process.exit(stuck ? 1 : 0);
}

const list = Object.values(each);
const out = { views: list.reduce((n, v) => n + v.views, 0), videos: list.length, updated: new Date().toISOString(), each };
writeFileSync(file, JSON.stringify(out, null, 1) + "\n");
console.log(`::notice::${out.views} views across ${out.videos} videos (feeds: ${read.feed}, page: ${read.page})`);
