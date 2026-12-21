import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const files = [
  "index.html",
  "manifest.webmanifest",
  "192.png",
  "512.png",
  ...readdirSync("dist/assets")
    .filter((x) => /\.(js|css)$/.test(x))
    .map((x) => "assets/" + x),
];
const hash = createHash("sha256");
for (const f of files) hash.update(readFileSync("dist/" + f));
writeFileSync(
  "dist/sw.js",
  `const prefix='sjh:'+self.registration.scope+':',name=prefix+'${hash.digest("hex").slice(0, 20)}';
const urls=${JSON.stringify(files)}.map(f=>new URL(f,self.registration.scope).href);
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.addAll(urls))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==name)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;const url=e.request.url===self.registration.scope?urls[0]:e.request.url;if(urls.includes(url))e.respondWith(caches.open(name).then(async c=>(await c.match(url))||fetch(e.request)))})`,
);
