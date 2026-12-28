// Usage: node youtube-views.mjs youtube.json
// Each feed lists at most 15 videos: the newest ones, and the most viewed shorts. A video that is in
// neither keeps the last count we saw, so the total can lag a little.
import { readFileSync, writeFileSync } from "node:fs";

const CHANNEL = "UCOo9N_nQY0I4qYypr48EEtw";
const FEEDS = [`channel_id=${CHANNEL}`, `playlist_id=UUPS${CHANNEL.slice(2)}`];
const base = process.env.FEED_BASE ?? "https://www.youtube.com/feeds/videos.xml?";

const file = process.argv[2];
const saved = JSON.parse(readFileSync(file, "utf8"));
const each = { ...saved.each };
let read = 0;

for (const feed of FEEDS) {
  try {
    let res;
    for (let i = 0; i < 4; i++) {
      res = await fetch(base + feed);
      if (res.ok) break;
      await new Promise((r) => setTimeout(r, 5000 * (i + 1)));
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    for (const [, entry] of (await res.text()).matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
      const id = entry.match(/<yt:videoId>([\w-]{11})</)?.[1];
      const views = Number(entry.match(/<media:statistics views="(\d+)"/)?.[1] ?? NaN);
      if (!id || !Number.isInteger(views)) continue;
      each[id] = { views };
      read++;
    }
  } catch (e) {
    console.log(`::warning::${feed}: ${e.message}`);
  }
}

if (!read) {
  console.log("::error::YouTube returned no counts. The saved numbers stay as they are.");
  process.exit(1);
}

const list = Object.values(each);
const out = { views: list.reduce((n, v) => n + v.views, 0), videos: list.length, updated: new Date().toISOString(), each };
writeFileSync(file, JSON.stringify(out, null, 1) + "\n");
console.log(`${out.views} views across ${out.videos} videos (${read} counts read)`);
