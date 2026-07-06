const CACHE_NAME="chunk-flashcard-pro-v6-3-2";
const ASSETS=["./","./index.html","./style.css","./app.js","./manifest.json","./sample_chunk_flashcards.csv","./template_chunk_flashcards.csv"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE_NAME).then(c=>c.addAll(ASSETS)));self.skipWaiting();});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE_NAME).map(k=>caches.delete(k)))));self.clients.claim();});
self.addEventListener("fetch",e=>{e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{const copy=res.clone();caches.open(CACHE_NAME).then(c=>c.put(e.request,copy));return res;}).catch(()=>caches.match("./index.html"))));});
