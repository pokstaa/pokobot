const CACHE='pokobot-v184';
const CORE_ASSETS=['./','./index.html','./styles.css?v=54','./pumpfun-experience.css?v=16','./pokobot-mobile-rebuild.css?v=4','./pokobot-aesthetic-finish.css?v=2','./pokobot-one-to-one.css?v=1','./pokobot-mobile-rebuild.js?v=4','./sol-scout-core.js?v=2','./app.js?v=135','./pokobot-pump-reference.js?v=1','./pokobot-native-chart.js?v=11','./pokobot-live-chart-intelligence.js?v=4'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE_ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET'||new URL(event.request.url).origin!==location.origin)return;
 const request=event.request,url=new URL(request.url),staticAsset=/\.(?:css|js|svg|webmanifest|png|jpe?g|webp|woff2?)(?:$)/i.test(url.pathname);
 if(staticAsset){
  const cachePromise=caches.open(CACHE);
  const updatePromise=cachePromise.then(cache=>fetch(request).then(response=>{if(response.ok)cache.put(request,response.clone());return response}).catch(()=>null));
  event.waitUntil(updatePromise.then(()=>undefined));
  event.respondWith(cachePromise.then(async cache=>{const cached=await cache.match(request);if(cached)return cached;return(await updatePromise)||caches.match('./index.html')}));
  return;
 }
 event.respondWith(fetch(request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy))}return response}).catch(()=>caches.match(request).then(cached=>cached||caches.match('./index.html'))));
});