// A version is usable only once every local game file is available.
// A new worker waits for the old game tabs to close before taking over.
importScripts("./bundle.js");
const scope = self.registration.scope;
const prefix = "last-advantage:" + scope + ":";
const cacheName = prefix + LA_BUNDLE.version;
const assets = new Set(LA_BUNDLE.files.map(path => new URL(path,scope).href));
const home = new URL("index.html",scope).href;
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll([...assets].map(url => new Request(url, {cache:"no-cache"})))));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k.startsWith(prefix) && k !== cacheName).map(k => caches.delete(k))
  )));
});
self.addEventListener("fetch", event => {
  const req=event.request;
  if(req.method!=="GET" || req.headers.has("Range"))return;
  const url=new URL(req.url);
  if(req.mode==="navigate" || url.href.startsWith(scope+"icons/"))url.search="";
  const key=url.href===scope ? home : url.href;
  if(!assets.has(key))return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    (await cache.match(key)) || fetch(req)));
});
