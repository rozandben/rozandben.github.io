// سرویس‌ورکر دست‌نویس (طبق docs/kickoff/02-tech-setup.md).
// - پوسته (HTML، JS، CSS، فونت، آیکن) هنگام نصب یک‌جا ذخیره می‌شود تا بعد از یک بازدید، آفلاین هم باز شود.
// - صفحهٔ اصلی: اول شبکه (با سقف زمان)، بعد نسخهٔ ذخیره‌شده.
// - صدای بسته‌ها (/packs/): اگر دانلود شده از کش، با پاسخ 206 برای درخواست‌های Range؛ وگرنه شبکه.
// - /v1/ و مبدأهای دیگر هرگز لمس نمی‌شوند.

// این دو مقدار را vite.config.ts هنگام ساخت از روی خود فایل‌ها پر می‌کند؛ دستی عوضشان نکنید.
const VERSION = "4c7ec71e3209";
const PRECACHE = ["/","/assets/index-5jBPA7gw.css","/assets/index-BGz83rug.js","/fonts/vazirmatn-bold.woff2","/fonts/vazirmatn-regular.woff2","/icon-180.png","/icon-192.png","/icon-512.png","/icon.svg","/manifest.webmanifest"];

const SHELL_CACHE = "app-shell-v" + VERSION;
// بدون شمارهٔ نسخه: دانلودهای کاربر با به‌روزرسانی اپ پاک نمی‌شوند. همین نام در src/offline.ts هم هست.
const AUDIO_CACHE = "pack-audio";
const NAVIGATE_TIMEOUT_MS = 4000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== SHELL_CACHE && k !== AUDIO_CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/v1/")) return;

  if (url.pathname.startsWith("/packs/")) event.respondWith(audio(req, url));
  else if (req.mode === "navigate") event.respondWith(navigate(req));
  else event.respondWith(shell(req));
});

async function navigate(req) {
  const cache = await caches.open(SHELL_CACHE);
  const saved = await cache.match("/", { ignoreVary: true });
  try {
    if (!saved) return await fetch(req);
    // اینترنت کند نباید باز شدن اپ را نگه دارد.
    const timeout = new Promise((_, reject) => setTimeout(reject, NAVIGATE_TIMEOUT_MS));
    const res = await Promise.race([fetch(req), timeout]);
    return res.ok ? res : saved;
  } catch {
    return saved || offline();
  }
}

async function shell(req) {
  const cache = await caches.open(SHELL_CACHE);
  // نام فایل‌ها یکتاست؛ هدر Vary میزبان (مثلاً Vary: Origin) نباید فایل ذخیره‌شده را ناپیدا کند.
  const hit = await cache.match(req, { ignoreVary: true });
  if (hit) return hit;
  try {
    return await fetch(req);
  } catch {
    return offline();
  }
}

async function audio(req, url) {
  const cache = await caches.open(AUDIO_CACHE);
  const hit = await cache.match(url.pathname);
  if (!hit) {
    try {
      return await fetch(req);
    } catch {
      return offline();
    }
  }
  const range = req.headers.get("range");
  return range ? partial(await hit.blob(), range) : hit;
}

// Safari بدون پاسخ 206 صدا را پخش نمی‌کند و جابه‌جایی در صدا هم به آن نیاز دارد.
function partial(blob, range) {
  const size = blob.size;
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  let start = NaN;
  let end = size - 1;
  if (m && m[1] !== "") {
    start = Number(m[1]);
    if (m[2] !== "") end = Math.min(Number(m[2]), size - 1);
  } else if (m && m[2] !== "") {
    start = Math.max(0, size - Number(m[2]));
  }
  if (!(start <= end)) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  return new Response(blob.slice(start, end + 1, "audio/mpeg"), {
    status: 206,
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Accept-Ranges": "bytes",
    },
  });
}

function offline() {
  return new Response("آفلاین", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
