"use strict";

/* ============================================================================
 * Avatar SWF Renderer — Habbo kıyafet SWF'lerini indirip tarayıcıda çizer.
 * Seviye 1: Lazy bitmap decode, yüksek paralellik, renksiz önbellek, GPU boyama.
 * Seviye 2: Kategori başına tek WebP önizleme atlası (avatar/thumbs/*.webp).
 * ============================================================================ */
window.AvatarRenderer = (() => {
  const MAX_CONCURRENT = 12;
  const SWF_CACHE_LIMIT = 220;
  const MAX_SWF_BYTES = 12 * 1024 * 1024;
  const MAX_INFLATED_BYTES = 24 * 1024 * 1024;
  const MAX_IMAGE_DIM = 2048;
  const FETCH_TIMEOUT_MS = 12000;
  const THUMB_IDB_NAME = "habbo-avatar-thumb-cache";
  const THUMB_IDB_STORE = "thumbs";
  const THUMB_IDB_VERSION = 3;
  const MAP_IDB_NAME = "habbo-avatar-map-cache";
  const MAP_IDB_STORE = "maps";
  const MAP_IDB_VERSION = 1;
  const SWF_IDB_NAME = "habbo-avatar-swf-cache";
  const SWF_IDB_STORE = "swfs";
  const SWF_IDB_VERSION = 1;
  const SWF_IDB_MAX_ENTRIES = 400;
  const ATLAS_CELL = 56;

  const textDecoder = new TextDecoder("utf-8");

  /* ------------------------------------------------------------------------
   * Temel yardımcılar
   * ------------------------------------------------------------------------ */
  function createCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function normalizeHex(hex) {
    if (hex == null) return null;
    let s = String(hex).trim().replace(/^#/, "").toUpperCase();
    if (/^[0-9A-F]{3}$/.test(s)) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    if (!/^[0-9A-F]{6}$/.test(s)) return null;
    return s;
  }

  function unpremultiply(channel, alpha) {
    if (alpha <= 0) return 0;
    if (alpha >= 255) return channel;
    return Math.min(255, Math.round((channel * 255) / alpha));
  }

  async function inflateBytes(bytes, maxSize) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (window.pako && typeof window.pako.inflate === "function") {
      const out = window.pako.inflate(u8);
      if (out.byteLength > maxSize) throw new Error("SWF verisi boyut sınırını aştı.");
      return out instanceof Uint8Array ? out : new Uint8Array(out);
    }
    if (typeof DecompressionStream !== "undefined") {
      const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate"));
      const reader = stream.getReader();
      const chunks = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxSize) {
          await reader.cancel();
          throw new Error("SWF verisi boyut sınırını aştı.");
        }
        chunks.push(value);
      }
      const merged = new Uint8Array(total);
      let off = 0;
      for (const ch of chunks) {
        merged.set(ch, off);
        off += ch.byteLength;
      }
      return merged;
    }
    throw new Error("Zlib açıcı bulunamadı (pako/DecompressionStream).");
  }

  async function decodeBitmap(desc) {
    const { tagType, format, width, height, colorTableSize, data } = desc;
    const isLossless2 = tagType === 36;
    const pixelCount = width * height;
    const expectedMax =
      format === 5
        ? pixelCount * 4
        : colorTableSize * (isLossless2 ? 4 : 3) + ((width + 3) & ~3) * height;
    const src = await inflateBytes(data, Math.max(expectedMax, 1024));
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(width, height);
    const dst = img.data;

    if (format === 5) {
      if (src.length < pixelCount * 4) return null;
      for (let i = 0; i < pixelCount * 4; i += 4) {
        const a = isLossless2 ? src[i] : 255;
        if (a === 0) continue;
        if (isLossless2 && a < 255) {
          dst[i] = unpremultiply(src[i + 1], a);
          dst[i + 1] = unpremultiply(src[i + 2], a);
          dst[i + 2] = unpremultiply(src[i + 3], a);
        } else {
          dst[i] = src[i + 1];
          dst[i + 1] = src[i + 2];
          dst[i + 2] = src[i + 3];
        }
        dst[i + 3] = a;
      }
    } else if (format === 3) {
      const entrySize = isLossless2 ? 4 : 3;
      const paletteBytes = colorTableSize * entrySize;
      const stride = (width + 3) & ~3;
      if (src.length < paletteBytes + stride * height) return null;
      for (let y = 0; y < height; y++) {
        const rowOff = paletteBytes + y * stride;
        const dstRow = y * width * 4;
        for (let x = 0; x < width; x++) {
          const idx = src[rowOff + x];
          if (idx >= colorTableSize) continue;
          const p = idx * entrySize;
          const d = dstRow + x * 4;
          if (isLossless2) {
            const a = src[p + 3];
            if (a === 0) continue;
            if (a < 255) {
              dst[d] = unpremultiply(src[p], a);
              dst[d + 1] = unpremultiply(src[p + 1], a);
              dst[d + 2] = unpremultiply(src[p + 2], a);
            } else {
              dst[d] = src[p];
              dst[d + 1] = src[p + 1];
              dst[d + 2] = src[p + 2];
            }
            dst[d + 3] = a;
          } else {
            dst[d] = src[p];
            dst[d + 1] = src[p + 1];
            dst[d + 2] = src[p + 2];
            dst[d + 3] = 255;
          }
        }
      }
    } else {
      return null;
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  /* ------------------------------------------------------------------------
   * GPU hızında kutucuk çizimi & anında renklendirme (getImageData yok)
   * ------------------------------------------------------------------------ */
  const tileScratch = typeof document !== "undefined" ? createCanvas(ATLAS_CELL, ATLAS_CELL) : null;

  function drawLayeredTileToCanvas(canvas, layers, hex1, hex2) {
    const cw = canvas.width;
    const ch = canvas.height;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, cw, ch);

    const h1 = normalizeHex(hex1);
    const h2 = normalizeHex(hex2) || h1;

    for (let i = 0; i < layers.length; i++) {
      const ly = layers[i];
      const tint = ly.ch === 0 ? null : (ly.ch === 2 ? h2 : h1);
      if (!tint || tint === "FFFFFF") {
        ctx.drawImage(ly.src, ly.sx, ly.sy, ly.sw, ly.sh, 0, 0, cw, ch);
        continue;
      }
      if (tileScratch.width !== cw || tileScratch.height !== ch) {
        tileScratch.width = cw;
        tileScratch.height = ch;
      }
      const sCtx = tileScratch.getContext("2d");
      sCtx.imageSmoothingEnabled = false;
      sCtx.globalCompositeOperation = "source-over";
      sCtx.clearRect(0, 0, cw, ch);
      sCtx.drawImage(ly.src, ly.sx, ly.sy, ly.sw, ly.sh, 0, 0, cw, ch);
      sCtx.globalCompositeOperation = "multiply";
      sCtx.fillStyle = "#" + tint;
      sCtx.fillRect(0, 0, cw, ch);
      sCtx.globalCompositeOperation = "destination-in";
      sCtx.drawImage(ly.src, ly.sx, ly.sy, ly.sw, ly.sh, 0, 0, cw, ch);
      sCtx.globalCompositeOperation = "source-over";
      ctx.drawImage(tileScratch, 0, 0);
    }
  }

  /* ------------------------------------------------------------------------
   * IndexedDB yardımcıları (toplu okuma dahil)
   * ------------------------------------------------------------------------ */
  function openDb(name, store, version) {
    return new Promise((resolve) => {
      if (typeof indexedDB === "undefined") return resolve(null);
      try {
        const req = indexedDB.open(name, version);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  const mapDbPromise = openDb(MAP_IDB_NAME, MAP_IDB_STORE, MAP_IDB_VERSION);
  const thumbDbPromise = openDb(THUMB_IDB_NAME, THUMB_IDB_STORE, THUMB_IDB_VERSION);
  const swfDbPromise = openDb(SWF_IDB_NAME, SWF_IDB_STORE, SWF_IDB_VERSION);
  let swfPruneChecked = false;

  async function pruneSwfDb() {
    if (swfPruneChecked) return;
    swfPruneChecked = true;
    const db = await swfDbPromise;
    if (!db) return;
    try {
      const tx = db.transaction(SWF_IDB_STORE, "readwrite");
      const os = tx.objectStore(SWF_IDB_STORE);
      const countReq = os.count();
      countReq.onsuccess = () => {
        let toDelete = (countReq.result || 0) - SWF_IDB_MAX_ENTRIES;
        if (toDelete <= 0) return;
        const curReq = os.openCursor();
        curReq.onsuccess = () => {
          const cursor = curReq.result;
          if (!cursor || toDelete <= 0) return;
          cursor.delete();
          toDelete--;
          cursor.continue();
        };
      };
    } catch {
      // Sessizce geç
    }
  }

  async function idbGet(dbPromise, store, key) {
    const db = await dbPromise;
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(store, "readonly");
        const req = tx.objectStore(store).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function idbGetMany(dbPromise, store, keys) {
    const map = new Map();
    if (!keys.length) return map;
    const db = await dbPromise;
    if (!db) return map;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(store, "readonly");
        const os = tx.objectStore(store);
        let left = keys.length;
        for (const k of keys) {
          const req = os.get(k);
          req.onsuccess = () => {
            if (req.result) map.set(k, req.result);
            if (--left === 0) resolve(map);
          };
          req.onerror = () => {
            if (--left === 0) resolve(map);
          };
        }
      } catch {
        resolve(map);
      }
    });
  }

  async function idbPut(dbPromise, store, key, val) {
    const db = await dbPromise;
    if (!db) return;
    try {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put(val, key);
    } catch {
      // Sessizce geç
    }
  }

  /* ------------------------------------------------------------------------
   * Karakter çizimi için renk tonlama (multiply)
   * ------------------------------------------------------------------------ */
  const tintCache = new WeakMap();

  function getTintedCanvas(canvas, hex) {
    const norm = normalizeHex(hex);
    if (!norm || norm === "FFFFFF") return canvas;
    let byHex = tintCache.get(canvas);
    if (!byHex) {
      byHex = new Map();
      tintCache.set(canvas, byHex);
    }
    if (byHex.has(norm)) return byHex.get(norm);

    const w = canvas.width;
    const h = canvas.height;
    const out = createCanvas(w, h);
    const ctx = out.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(canvas, 0, 0);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "#" + norm;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(canvas, 0, 0);
    ctx.globalCompositeOperation = "source-over";

    if (byHex.size > 24) byHex.clear();
    byHex.set(norm, out);
    return out;
  }

  /* ------------------------------------------------------------------------
   * Avatar SWF Ayrıştırıcısı (Lazy bitmap decode — sadece kullanılan kare açılır)
   * ------------------------------------------------------------------------ */
  async function parseAvatarSwf(arrayBuffer, libId) {
    const raw = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    if (raw.byteLength < 8 || raw.byteLength > MAX_SWF_BYTES) {
      throw new Error("Geçersiz avatar SWF boyutu: " + libId);
    }
    const sig = textDecoder.decode(raw.subarray(0, 3));
    if (sig !== "CWS" && sig !== "FWS") {
      throw new Error("Desteklenmeyen SWF imzası: " + sig);
    }
    const body = sig === "CWS" ? await inflateBytes(raw.subarray(8), MAX_INFLATED_BYTES) : raw.subarray(8);
    if (body.byteLength < 9) throw new Error("Eksik SWF gövdesi: " + libId);

    const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
    const nbits = body[0] >> 3;
    const rectBytes = Math.ceil((5 + 4 * nbits) / 8);
    let pos = rectBytes + 4;

    const symbols = new Map();
    const binaries = [];
    const bitmaps = new Map();

    while (pos + 2 <= body.byteLength) {
      const header = dv.getUint16(pos, true);
      pos += 2;
      const tagType = header >> 6;
      let tagLen = header & 0x3f;
      if (tagLen === 0x3f) {
        if (pos + 4 > body.byteLength) break;
        tagLen = dv.getUint32(pos, true);
        pos += 4;
      }
      if (tagType === 0) break;
      const end = pos + tagLen;
      if (end > body.byteLength) break;

      if (tagType === 76 || tagType === 56) {
        if (pos + 2 <= end) {
          const count = dv.getUint16(pos, true);
          let p = pos + 2;
          for (let i = 0; i < count && p + 2 <= end; i++) {
            const charId = dv.getUint16(p, true);
            p += 2;
            const nul = body.indexOf(0, p);
            if (nul === -1 || nul >= end) break;
            const name = textDecoder.decode(body.subarray(p, nul));
            p = nul + 1;
            if (charId !== 0) {
              let list = symbols.get(charId);
              if (!list) {
                list = [];
                symbols.set(charId, list);
              }
              list.push(name);
            }
          }
        }
      } else if (tagType === 87) {
        if (tagLen > 6) binaries.push(body.subarray(pos + 6, end));
      } else if (tagType === 36 || tagType === 20) {
        if (pos + 7 <= end) {
          const charId = dv.getUint16(pos, true);
          const format = body[pos + 2];
          const width = dv.getUint16(pos + 3, true);
          const height = dv.getUint16(pos + 5, true);
          let dataStart = pos + 7;
          let colorTableSize = 0;
          if (format === 3) {
            if (dataStart >= end) {
              pos = end;
              continue;
            }
            colorTableSize = body[dataStart] + 1;
            dataStart += 1;
          }
          if ((format === 3 || format === 5) && width > 0 && height > 0 && width <= MAX_IMAGE_DIM && height <= MAX_IMAGE_DIM) {
            bitmaps.set(charId, { tagType, format, width, height, colorTableSize, data: body.subarray(dataStart, end) });
          }
        }
      }
      pos = end;
    }

    const parser = new DOMParser();
    const offsets = new Map();
    const aliases = new Map();
    let manifestName = libId;
    let animationXml = null;

    for (const bin of binaries) {
      const str = textDecoder.decode(bin).replace(/\0+$/, "").trim();
      if (!str.startsWith("<") || /<!DOCTYPE/i.test(str)) continue;
      const doc = parser.parseFromString(str, "application/xml");
      if (doc.querySelector("parsererror")) continue;
      const root = doc.documentElement;
      const rootTag = (root.localName || root.tagName || "").toLowerCase();
      if (rootTag === "animation") {
        animationXml = str;
        continue;
      }
      if (rootTag !== "manifest") continue;

      const libEl = root.querySelector("library");
      if (libEl && libEl.getAttribute("name")) manifestName = libEl.getAttribute("name");
      for (const el of root.querySelectorAll("asset")) {
        const name = el.getAttribute("name");
        if (!name) continue;
        const param = el.querySelector('param[key="offset"]');
        let ox = 0;
        let oy = 0;
        if (param) {
          const parts = (param.getAttribute("value") || "0,0").split(",");
          ox = parseInt(parts[0], 10) || 0;
          oy = parseInt(parts[1], 10) || 0;
        }
        offsets.set(name, { ox, oy });
      }
      for (const el of root.querySelectorAll("alias")) {
        const name = el.getAttribute("name");
        const link = el.getAttribute("link");
        if (!name || !link) continue;
        aliases.set(name, {
          link,
          fliph: el.getAttribute("fliph") === "1" || el.getAttribute("fliph") === "true",
          flipv: el.getAttribute("flipv") === "1" || el.getAttribute("flipv") === "true",
        });
      }
    }

    const stripPrefix = (sym) => {
      for (const pfx of [libId + "_", manifestName + "_"]) {
        if (sym.startsWith(pfx)) return sym.slice(pfx.length);
      }
      const idx = sym.indexOf("_h_");
      if (idx !== -1) return sym.slice(idx + 1);
      return sym;
    };

    // Görselleri şimdi açma! Sadece tanımlayıcısını sakla.
    const assets = new Map();
    for (const [charId, desc] of bitmaps) {
      const symNames = symbols.get(charId);
      if (!symNames || !symNames.length) continue;
      for (const sym of symNames) {
        const key = stripPrefix(sym);
        const off = offsets.get(key) || offsets.get(sym) || { ox: 0, oy: 0 };
        assets.set(key, { desc, ox: off.ox, oy: off.oy, canvas: null, promise: null });
      }
    }

    return { libId, assets, aliases, offsets, animationXml };
  }

  let effectsModulePromise = null;
  function ensureEffectsModule() {
    if (window.AvatarEffects) return Promise.resolve(window.AvatarEffects);
    if (effectsModulePromise) return effectsModulePromise;
    effectsModulePromise = new Promise((resolve, reject) => {
      if (typeof document === "undefined" || !document.createElement) {
        reject(new Error("AvatarEffects yüklenemedi."));
        return;
      }
      const s = document.createElement("script");
      s.src = "avatar-effects.js?v=6";
      s.async = true;
      s.onload = () => {
        if (window.AvatarEffects) resolve(window.AvatarEffects);
        else reject(new Error("AvatarEffects tanımlanmadı."));
      };
      s.onerror = () => {
        effectsModulePromise = null;
        reject(new Error("avatar-effects.js yüklenemedi."));
      };
      (document.head || document.documentElement).appendChild(s);
    });
    return effectsModulePromise;
  }

  async function resolveAsset(lib, name, depth = 0) {
    if (!lib || depth > 5) return null;
    const entry = lib.assets.get(name);
    if (entry) {
      if (!entry.canvas) {
        if (!entry.promise) {
          entry.promise = decodeBitmap(entry.desc).catch(() => null);
        }
        entry.canvas = await entry.promise;
        if (!entry.canvas) return null;
      }
      // Disco suit 4167: the rear highlight has a stray registration point.
      // Only correct the known bad asset, leaving future revisions alone.
      if (name === "h_std_lg_4185_7_0" && entry.ox === 41 && entry.oy === 119 &&
          entry.canvas.width === 18 && entry.canvas.height === 24) {
        return { canvas: entry.canvas, ox: -22, oy: 23, fliph: false, flipv: false };
      }
      return { canvas: entry.canvas, ox: entry.ox, oy: entry.oy, fliph: false, flipv: false };
    }
    const alias = lib.aliases.get(name);
    if (alias) {
      const target = await resolveAsset(lib, alias.link, depth + 1);
      if (target) {
        const off = lib.offsets.get(name);
        return {
          canvas: target.canvas,
          ox: off ? off.ox : target.ox,
          oy: off ? off.oy : target.oy,
          fliph: alias.fliph ? !target.fliph : target.fliph,
          flipv: alias.flipv ? !target.flipv : target.flipv,
        };
      }
    }
    return null;
  }

  /* ------------------------------------------------------------------------
   * SWF indirme kuyruğu & LRU önbellek
   * ------------------------------------------------------------------------ */
  const swfCache = new Map();
  const swfInflight = new Map();
  const queue = [];
  let activeFetches = 0;

  function pumpQueue() {
    while (activeFetches < MAX_CONCURRENT && queue.length) {
      const job = queue.shift();
      activeFetches++;
      job.run()
        .then(job.resolve, job.reject)
        .finally(() => {
          activeFetches--;
          pumpQueue();
        });
    }
  }

  function enqueue(fn) {
    return new Promise((resolve, reject) => {
      queue.push({ run: fn, resolve, reject });
      pumpQueue();
    });
  }

  async function fetchWithTimeout(url, timeoutMs = FETCH_TIMEOUT_MS) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const t = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.arrayBuffer();
    } finally {
      if (t) clearTimeout(t);
    }
  }

  function loadSwf(clientUrl, libId) {
    const key = clientUrl + libId;
    if (swfCache.has(key)) {
      const val = swfCache.get(key);
      swfCache.delete(key);
      swfCache.set(key, val);
      return Promise.resolve(val);
    }
    if (swfInflight.has(key)) return swfInflight.get(key);

    const p = enqueue(async () => {
      let buf = await idbGet(swfDbPromise, SWF_IDB_STORE, key);
      if (!buf) {
        const url = clientUrl + encodeURIComponent(libId) + ".swf";
        buf = await fetchWithTimeout(url);
        idbPut(swfDbPromise, SWF_IDB_STORE, key, buf);
        pruneSwfDb();
      }
      const parsed = await parseAvatarSwf(buf, libId);
      if (swfCache.size >= SWF_CACHE_LIMIT) {
        const first = swfCache.keys().next().value;
        swfCache.delete(first);
      }
      swfCache.set(key, parsed);
      return parsed;
    }).finally(() => {
      swfInflight.delete(key);
    });

    swfInflight.set(key, p);
    return p;
  }

  /* ------------------------------------------------------------------------
   * Seviye 2: Hazır WebP sprite atlası yöneticisi
   * ------------------------------------------------------------------------ */
  let atlasIndexPromise = null;
  const atlasImagePromises = new Map();

  function loadAtlasIndex() {
    if (!atlasIndexPromise) {
      atlasIndexPromise = fetch("avatar/thumbs/index.json", { cache: "no-cache" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || !data.cats) return null;
          const fmt = Number(data.fmt) || 1;
          const posMaps = {};
          for (const [cat, entries] of Object.entries(data.cats)) {
            const m = new Map();
            if (fmt >= 2) {
              for (let i = 0; i < entries.length; i++) {
                const row = entries[i];
                if (!Array.isArray(row) || row.length < 3) continue;
                const pairs = [];
                for (let j = 1; j + 1 < row.length; j += 2) {
                  pairs.push({ slot: row[j], ch: row[j + 1] });
                }
                m.set(row[0], pairs);
              }
            } else {
              for (let i = 0; i < entries.length; i++) {
                m.set(entries[i], [{ slot: i, ch: 1 }]);
              }
            }
            posMaps[cat] = m;
          }
          return { fmt, v: data.v || "1", cell: data.cell || ATLAS_CELL, cols: data.cols || 16, posMaps, hi: data.hi || null, fx: data.fx || null };
        })
        .catch(() => null);
    }
    return atlasIndexPromise;
  }

  function loadAtlasImage(cat, version) {
    const key = `${cat}?v=${version}`;
    if (!atlasImagePromises.has(key)) {
      const p = new Promise((resolve) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          if (typeof img.decode === "function") {
            img.decode().then(() => resolve(img), () => resolve(img));
          } else {
            resolve(img);
          }
        };
        img.onerror = () => resolve(null);
        img.src = `avatar/thumbs/${encodeURIComponent(cat)}.webp?v=${encodeURIComponent(version)}`;
      });
      atlasImagePromises.set(key, p);
    }
    return atlasImagePromises.get(key);
  }

  /* ------------------------------------------------------------------------
   * Figuremap yöneticisi
   * ------------------------------------------------------------------------ */
  function buildPartToLib(libsObj) {
    const map = new Map();
    if (!libsObj) return map;
    for (const [libId, parts] of Object.entries(libsObj)) {
      if (!Array.isArray(parts)) continue;
      for (const pk of parts) {
        if (!map.has(pk)) map.set(pk, libId);
      }
    }
    return map;
  }

  function parseFiguremapXml(xmlText) {
    const doc = new DOMParser().parseFromString(xmlText, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("figuremap.xml ayrıştırılamadı.");
    const libs = {};
    for (const libEl of doc.querySelectorAll("lib")) {
      const libId = libEl.getAttribute("id");
      if (!libId) continue;
      const parts = [];
      for (const partEl of libEl.querySelectorAll("part")) {
        const t = partEl.getAttribute("type");
        const id = partEl.getAttribute("id");
        if (t && id) parts.push(`${t}:${id}`);
      }
      if (parts.length) libs[libId] = parts;
    }
    return libs;
  }

  function parseAvatarActionsXml(xmlText) {
    const out = { crr: {}, drk: {} };
    const doc = new DOMParser().parseFromString(xmlText, "application/xml");
    if (doc.querySelector("parsererror")) return out;
    for (const actEl of doc.querySelectorAll("action")) {
      const aid = actEl.getAttribute("id");
      const target = aid === "CarryItem" ? out.crr : aid === "UseItem" ? out.drk : null;
      if (!target) continue;
      for (const p of actEl.querySelectorAll("param")) {
        const id = p.getAttribute("id");
        const val = p.getAttribute("value");
        if (id && val) target[id] = val;
      }
    }
    return out;
  }

  /* ------------------------------------------------------------------------
   * Habbo İskelet / Çizim Sırası Sabitleri
   * ------------------------------------------------------------------------ */
  const HEAD_TYPES = new Set(["hd", "fc", "ey", "hr", "hrb", "ha", "he", "ea", "fa"]);
  const LEFT_ARM_TYPES = new Set(["lhs", "lh", "ls", "lc", "mcl", "ptl"]);
  const RIGHT_ARM_TYPES = new Set(["rhs", "rh", "rs", "rc", "mcr", "ptr"]);
  const BODY_TYPES = new Set(["bds", "bd", "sh", "lg", "ss", "ch", "wa", "ca", "cp", "cc", "mc", "mco", "mcu", "pt"]);
  const NO_TINT_TYPES = new Set(["ey", "ri", "li"]);

  const FLIP_PART_MAP = {
    lhs: "rhs", rhs: "lhs",
    lh: "rh", rh: "lh",
    ls: "rs", rs: "ls",
    lc: "rc", rc: "lc",
    mcl: "mcr", mcr: "mcl",
    ptl: "ptr", ptr: "ptl",
  };

  // Habbo resmi geometri / partset katman grupları (arkadan öne)
  const GEO_L = ["lhs", "lh", "ls", "lc", "mcl", "ptl"];
  const GEO_R = ["rhs", "rh", "rs", "rc", "mcr", "ptr"];
  const GEO_H = ["hd", "fc", "ey", "hr", "hrb", "fa", "ea", "ha", "he"];
  const GEO_I = ["ri", "li"];
  const GEO_T_STD = ["bds", "bd", "sh", "lg", "ss", "ch", "cp", "wa", "cc", "mc", "pt", "ca"];
  const GEO_T_SIT = ["bds", "bd", "lg", "ch", "ss", "sh", "cp", "wa", "cc", "mc", "pt", "ca"];
  const GEO_T_LAY = ["bds", "bd", "ch", "cp", "ss", "lg", "sh", "wa", "cc", "mc", "pt", "ca"];

  function buildGeoOrder(tokens, T) {
    const out = [];
    for (const tk of tokens) {
      if (tk === "L") out.push(...GEO_L);
      else if (tk === "R") out.push(...GEO_R);
      else if (tk === "H") out.push(...GEO_H);
      else if (tk === "I") out.push(...GEO_I);
      else if (tk === "T") out.push(...T);
      else out.push(tk);
    }
    return out;
  }

  const GEO_DIR_TOKENS = {
    0: ["L", "mcu", "I", "T", "H", "R", "mco"],
    1: ["L", "mcu", "I", "T", "H", "R", "mco"],
    2: ["mcu", "L", "T", "H", "I", "R", "mco"],
    3: ["mcu", "T", "H", "I", "R", "L", "mco"],
    4: ["mcu", "R", "T", "H", "I", "L", "mco"],
    5: ["R", "mcu", "I", "T", "H", "L", "mco"],
    6: ["R", "mcu", "I", "T", "H", "L", "mco"],
    7: ["R", "L", "mcu", "I", "T", "H", "mco"],
  };
  const GEO_LAY_TOKENS = {
    2: ["L", "mcu", "T", "H", "I", "R", "mco"],
    4: ["R", "mcu", "T", "H", "I", "L", "mco"],
  };

  const GEO_DRAW_ORDER_STD = {};
  const GEO_DRAW_ORDER_SIT = {};
  for (let d = 0; d < 8; d++) {
    GEO_DRAW_ORDER_STD[d] = buildGeoOrder(GEO_DIR_TOKENS[d], GEO_T_STD);
    GEO_DRAW_ORDER_SIT[d] = buildGeoOrder(GEO_DIR_TOKENS[d], GEO_T_SIT);
  }
  const GEO_DRAW_ORDER_LAY = {
    2: buildGeoOrder(GEO_LAY_TOKENS[2], GEO_T_LAY),
    4: buildGeoOrder(GEO_LAY_TOKENS[4], GEO_T_LAY),
  };

  function getGeometryDrawOrder(action, effBaseDir) {
    const d = ((Number(effBaseDir) || 0) % 8 + 8) % 8;
    if (action === "lay") {
      return GEO_DRAW_ORDER_LAY[d] || GEO_DRAW_ORDER_LAY[2];
    }
    if (action === "sit") {
      return GEO_DRAW_ORDER_SIT[d] || GEO_DRAW_ORDER_SIT[2];
    }
    return GEO_DRAW_ORDER_STD[d] || GEO_DRAW_ORDER_STD[2];
  }

  const DRAW_ORDER = GEO_DRAW_ORDER_STD;

  const WLK_HEAD_DY = [0, 1, 0, 1];
  const LAY_GESTURE_MAP = {
    std: "lay",
    sml: "lsm",
    sad: "lsa",
    agr: "lag",
    srp: "lsr",
    eyb: "ley",
    spk: "lsp",
  };

  function gcd(a, b) { return b ? gcd(b, a % b) : a; }
  function lcm(a, b) { return (a * b) / gcd(a, b); }

  function getAnimationFrameCount(cfg) {
    let count = 1;
    if (cfg.action === "wlk") count = lcm(count, 4);
    if (cfg.wave) count = lcm(count, 2);
    if (cfg.gesture === "spk") count = lcm(count, 2);
    if (cfg.drink > 0) count = lcm(count, 2);
    return count;
  }

  function parseFigureString(fig) {
    const out = {};
    if (!fig) return out;
    for (const chunk of String(fig).trim().split(".")) {
      const segs = chunk.split("-");
      if (segs.length < 2) continue;
      const type = segs[0].trim();
      const setId = parseInt(segs[1], 10);
      if (!type || !Number.isFinite(setId)) continue;
      const colors = [];
      for (let i = 2; i < segs.length; i++) {
        const cid = parseInt(segs[i], 10);
        if (Number.isFinite(cid)) colors.push(cid);
      }
      out[type] = { id: setId, colors };
    }
    return out;
  }

  function stringifyFigure(parts) {
    const order = ["hd", "hr", "ch", "lg", "sh", "ha", "he", "ea", "fa", "ca", "cc", "cp", "wa", "mc", "pt"];
    const keys = Object.keys(parts).sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
    return keys
      .filter((t) => parts[t] && Number.isFinite(parts[t].id))
      .map((t) => {
        const p = parts[t];
        const cols = (p.colors || []).filter((c) => Number.isFinite(c));
        return [t, p.id, ...cols].join("-");
      })
      .join(".");
  }

  /* ------------------------------------------------------------------------
   * Ana Motor Fabrika Fonksiyonu
   * ------------------------------------------------------------------------ */
  async function createEngine(avatarData) {
    const clientUrl = avatarData.clientUrl || "https://images.habbo.com/gordon/flash-assets-PRODUCTION-202612171713-18176249/";
    const palettes = avatarData.palettes || {};
    const settypes = avatarData.settypes || {};

    const colorHexMap = new Map();
    for (const [pid, list] of Object.entries(palettes)) {
      const m = new Map();
      for (const c of list) m.set(c.id, c.hex);
      colorHexMap.set(String(pid), m);
    }

    const setByTypeAndId = new Map();
    for (const [stype, info] of Object.entries(settypes)) {
      const m = new Map();
      for (const s of info.sets || []) m.set(s.id, s);
      setByTypeAndId.set(stype, m);
    }

    let libsObj = avatarData.map || null;
    if (!libsObj) libsObj = await idbGet(mapDbPromise, MAP_IDB_STORE, clientUrl);
    if (!libsObj) {
      const xmlBuf = await fetchWithTimeout(clientUrl + "figuremap.xml", 15000);
      libsObj = parseFiguremapXml(textDecoder.decode(xmlBuf));
      idbPut(mapDbPromise, MAP_IDB_STORE, clientUrl, libsObj);
    }
    const partToLib = buildPartToLib(libsObj);

    let actionParams = await idbGet(mapDbPromise, MAP_IDB_STORE, "actions:" + clientUrl);
    if (!actionParams || !actionParams.crr || !actionParams.drk) {
      try {
        const actBuf = await fetchWithTimeout(clientUrl + "HabboAvatarActions.xml", 15000);
        actionParams = parseAvatarActionsXml(textDecoder.decode(actBuf));
        idbPut(mapDbPromise, MAP_IDB_STORE, "actions:" + clientUrl, actionParams);
      } catch {
        actionParams = { crr: {}, drk: {} };
      }
    }

    function resolveHanditemSpriteId(rawId, isDrink) {
      const key = String(rawId);
      const mapped =
        (isDrink ? actionParams.drk[key] : null) ||
        actionParams.crr[key] ||
        actionParams.drk[key] ||
        actionParams.crr.default ||
        key;
      return Number(mapped) || rawId;
    }

    function getColorHex(stype, colorId) {
      const st = settypes[stype];
      if (!st) return null;
      const m = colorHexMap.get(String(st.palette));
      if (!m) return null;
      if (colorId != null && m.has(Number(colorId))) return m.get(Number(colorId));
      const first = (palettes[st.palette] || [])[0];
      return first ? first.hex : null;
    }

    function resolveSetFallbackLib(setType, setObj) {
      for (const p of (setObj && setObj.p) || []) {
        const lid = partToLib.get(`${p[0]}:${p[1]}`) || partToLib.get(`${setType}:${p[1]}`);
        if (lid) return lid;
      }
      return null;
    }

    function getPartLibId(ptype, pid, setType, fallbackLib) {
      const direct = partToLib.get(`${ptype}:${pid}`);
      if (direct) return direct;
      if (ptype === "hrb") {
        const hr = partToLib.get(`hr:${pid}`);
        if (hr) return hr;
      }
      if (setType) {
        const bySet = partToLib.get(`${setType}:${pid}`);
        if (bySet) return bySet;
      }
      if (fallbackLib) return fallbackLib;
      if (ptype === "ri" || ptype === "li") return "hh_human_item";
      if (["bd", "hd", "fc", "ey", "lh", "rh", "ls", "rs"].includes(ptype) && pid <= 3) {
        return "hh_human_body";
      }
      return null;
    }

    function hasAssetKey(lib, name) {
      return Boolean(lib && (lib.assets.has(name) || lib.aliases.has(name)));
    }

    function countExactFrames(lib, act, ptype, pid, d) {
      if (!lib) return 0;
      const prefix = `h_${act}_${ptype}_${pid}_${d}_`;
      if (!hasAssetKey(lib, prefix + "0")) return 0;
      let n = 0;
      while (n < 32 && hasAssetKey(lib, prefix + n)) n++;
      return n;
    }

    async function getAsset(lib, action, ptype, pid, dir, frame) {
      const tryNames = [
        `h_${action}_${ptype}_${pid}_${dir}_${frame}`,
        `h_${action}_${ptype}_${pid}_${dir}_0`,
        `h_std_${ptype}_${pid}_${dir}_${frame}`,
        `h_std_${ptype}_${pid}_${dir}_0`,
      ];
      for (const name of tryNames) {
        const found = await resolveAsset(lib, name);
        if (found) return found;
      }
      if (ptype === "ri") {
        for (const act of ["crr", "drk", "std"]) {
          const found = (await resolveAsset(lib, `h_${act}_ri_${pid}_${dir}_0`)) || (await resolveAsset(lib, `h_${act}_ri_${pid}_2_0`));
          if (found) return found;
        }
      }
      if (ptype === "li") {
        const found = (await resolveAsset(lib, `h_sig_li_${pid}_${dir}_0`)) || (await resolveAsset(lib, `h_sig_li_${pid}_2_0`));
        if (found) return found;
      }
      return null;
    }

    let effectMapPromise = null;
    async function loadEffectMap() {
      const fxMod = await ensureEffectsModule();
      if (!effectMapPromise) {
        effectMapPromise = (async () => {
          let xmlText = await idbGet(mapDbPromise, MAP_IDB_STORE, "effectmap:" + clientUrl);
          if (!xmlText || typeof xmlText !== "string") {
            const buf = await fetchWithTimeout(clientUrl + "effectmap.xml", 15000);
            xmlText = textDecoder.decode(buf);
            idbPut(mapDbPromise, MAP_IDB_STORE, "effectmap:" + clientUrl, xmlText);
          }
          return fxMod.parseEffectMapXml(xmlText);
        })().catch((err) => {
          effectMapPromise = null;
          throw err;
        });
      }
      return effectMapPromise;
    }

    async function getEffectsList() {
      const em = await loadEffectMap();
      return { dances: em.dances.slice(), effects: em.effects.slice() };
    }

    async function loadEffectData(effectKey) {
      const fxMod = await ensureEffectsModule();
      const em = await loadEffectMap();
      const entry = em.byId[String(effectKey)];
      if (!entry) return null;
      const lib = await loadSwf(clientUrl, entry.lib);
      if (!lib) return null;
      if (!lib._parsedAnim && lib.animationXml) {
        lib._parsedAnim = fxMod.parseEffectAnimationXml(lib.animationXml);
      }
      return { entry, lib, anim: lib._parsedAnim || null, fxMod };
    }

    /* ----------------------------------------------------------------------
     * Tam avatar çizimi
     * ---------------------------------------------------------------------- */
    async function renderFrame(cfg, targetFrame = 0) {
      const parts = typeof cfg.figure === "string" ? parseFigureString(cfg.figure) : cfg.figure || {};
      const dir = ((Number(cfg.dir) || 0) % 8 + 8) % 8;
      const headDir = cfg.headDir != null ? ((Number(cfg.headDir) || 0) % 8 + 8) % 8 : dir;
      const action = cfg.action || "std";
      const gesture = cfg.gesture || "std";
      const wave = Boolean(cfg.wave);
      const carry = Number(cfg.carry) || 0;
      const drink = Number(cfg.drink) || 0;
      const sign = cfg.sign != null && cfg.sign !== "" && Number(cfg.sign) >= 0 ? Number(cfg.sign) : -1;
      const headOnly = Boolean(cfg.headOnly);
      const scale = Math.max(1, Math.min(4, Math.round(Number(cfg.scale) || 1)));
      const dance = Number(cfg.dance) || 0;
      const effect = Number(cfg.effect) || 0;
      const mannequin = cfg && cfg.mannequin && cfg.mannequin.layers ? cfg.mannequin : null;
      const isLay = action === "lay";
      const isSit = action === "sit";

      let danceData = null;
      let fxData = null;
      if (!headOnly && !isLay) {
        const tasks = [];
        if (dance >= 1 && dance <= 4 && !isSit) {
          tasks.push(loadEffectData("dance." + dance).then((d) => { danceData = d; }).catch(() => {}));
        }
        if (effect > 0) {
          tasks.push(loadEffectData(String(effect)).then((d) => { fxData = d; }).catch(() => {}));
        }
        if (tasks.length) await Promise.all(tasks);
      }

      const fxMod = (fxData && fxData.fxMod) || (danceData && danceData.fxMod) || null;
      const activeOverrides = [];
      if (isSit) activeOverrides.push("sit", "Sit");
      else if (isLay) activeOverrides.push("lay", "Lay");
      else if (action === "wlk") activeOverrides.push("mv", "wlk", "Move");
      if (wave) activeOverrides.push("wav", "Wave");
      if (drink > 0) activeOverrides.push("usei", "UseItem");
      if (carry > 0) activeOverrides.push("cri", "CarryItem");
      if (sign >= 0) activeOverrides.push("sig", "Sign");
      activeOverrides.push("std", "Default");
      const danceRes = danceData && danceData.anim ? fxMod.resolveFrameState(danceData.anim, targetFrame, activeOverrides) : { frame: null, frameCount: 0 };
      const fxRes = fxData && fxData.anim ? fxMod.resolveFrameState(fxData.anim, targetFrame, activeOverrides) : { frame: null, frameCount: 0 };
      const fxSpriteRes = fxData && fxData.anim ? fxMod.resolveFrameState(fxData.anim, targetFrame, []) : { frame: null, frameCount: 0 };
      const mergedFxFxs = Object.assign(
        {},
        (fxSpriteRes.frame && fxSpriteRes.frame.fxs) || {},
        (fxRes.frame && fxRes.frame.fxs) || {}
      );

      const activeParts = [];
      const hiddenTypes = new Set();
      const fxHiddenTypes = new Set();
      const fxReplacedTypes = new Map();

      if (fxData && fxData.anim && Array.isArray(fxData.anim.removes)) {
        for (const rt of fxData.anim.removes) fxHiddenTypes.add(rt);
      }

      const refEffectLibs = new Map();
      const loadRefEffectLib = async (baseName) => {
        const m = /^fx(\d+)_/i.exec(String(baseName || ""));
        if (!m) return null;
        const refId = m[1];
        if (String(refId) === String(effect)) return null;
        if (refEffectLibs.has(refId)) return refEffectLibs.get(refId);
        let loaded = null;
        try {
          const d = await loadEffectData(refId);
          loaded = d && d.lib ? d.lib : null;
        } catch {}
        refEffectLibs.set(refId, loaded);
        return loaded;
      };

      const collectBpItems = (frameObj, lib) => {
        if (!frameObj || !frameObj.bodyparts || !lib) return;
        for (const [bpId, bp] of Object.entries(frameObj.bodyparts)) {
          if (!bp || !Array.isArray(bp.items)) continue;
          for (const it of bp.items) {
            if (it && it.id) {
              fxReplacedTypes.set(it.id, { base: it.base || it.id, bpId, lib });
            }
          }
        }
      };
      if (danceData && danceData.lib) collectBpItems(danceRes.frame, danceData.lib);
      if (fxData && fxData.lib) collectBpItems(fxRes.frame, fxData.lib);

      for (const rep of fxReplacedTypes.values()) {
        const refLib = await loadRefEffectLib(rep.base);
        if (refLib) rep.lib = refLib;
      }

      for (const [stype, sel] of Object.entries(parts)) {
        const setMap = setByTypeAndId.get(stype);
        if (!setMap) continue;
        const setObj = setMap.get(Number(sel.id));
        if (!setObj) continue;
        if (Array.isArray(setObj.h)) {
          for (const ht of setObj.h) hiddenTypes.add(ht);
        }
        const c1 = sel.colors && sel.colors[0] != null ? sel.colors[0] : null;
        const c2 = sel.colors && sel.colors[1] != null ? sel.colors[1] : c1;
        const hex1 = getColorHex(stype, c1);
        const hex2 = getColorHex(stype, c2);
        const fallbackLib = resolveSetFallbackLib(stype, setObj);
        for (const p of setObj.p || []) {
          const [ptype, pid, colorable, colorindex, index] = p;
          const colorHex = colorable ? (colorindex === 2 ? hex2 : hex1) : null;
          activeParts.push({
            setType: stype,
            fallbackLib,
            type: ptype,
            id: pid,
            colorable: Boolean(colorable),
            colorHex,
            index: Number(index) || 0,
          });
        }
      }

      if (fxData && fxData.anim && Array.isArray(fxData.anim.adds)) {
        const knownSlots = new Set(GEO_DRAW_ORDER_STD[0]);
        const alignMap = (fxMod && fxMod.ALIGN_TO_SLOT) || {};
        const spriteIds = new Set((fxData.anim.sprites || []).map((s) => s.id));
        const fxReplacedBases = new Set(
          Array.from(fxReplacedTypes.values()).map((v) => v.base)
        );
        const frameBodyparts = (fxRes.frame && fxRes.frame.bodyparts) || {};
        for (const add of fxData.anim.adds) {
          const baseKey = add.base || add.id;
          if (fxReplacedBases.has(baseKey) && !mergedFxFxs[add.id]) {
            continue;
          }
          if (spriteIds.has(baseKey) && !frameBodyparts[add.align]) {
            continue;
          }
          const slotKey = knownSlots.has(add.id)
            ? add.id
            : alignMap[add.align] || "mco";
          const addRefLib = await loadRefEffectLib(baseKey);
          activeParts.push({
            setType: add.id,
            type: add.id,
            slotKey,
            fxAddId: add.id,
            fxBlend: add.blend != null ? add.blend : 1,
            id: 1,
            fxLib: addRefLib || fxData.lib,
            fxBase: baseKey,
            colorable: false,
            colorHex: null,
            index: 100,
          });
        }
      }

      for (const [itemId, rep] of fxReplacedTypes.entries()) {
        activeParts.push({
          setType: itemId,
          type: itemId,
          slotKey: itemId,
          fxAddId: null,
          fxBlend: 1,
          id: 1,
          fxLib: rep.lib,
          fxBase: rep.base,
          colorable: false,
          colorHex: null,
          index: 100,
        });
      }

      if (!headOnly && action !== "lay" && (carry > 0 || drink > 0)) {
        const isDrink = drink > 0;
        const riId = resolveHanditemSpriteId(isDrink ? drink : carry, isDrink);
        activeParts.push({ setType: "ri", type: "ri", id: riId, colorable: false, colorHex: null, index: 0 });
      }
      if (!headOnly && action !== "lay" && sign >= 0) {
        activeParts.push({ setType: "li", type: "li", id: sign, colorable: false, colorHex: null, index: 0 });
      }

      const libIds = new Set();
      for (const ap of activeParts) {
        if (ap.fxLib) continue;
        if (headOnly && !HEAD_TYPES.has(ap.type)) continue;
        if (fxHiddenTypes.has(ap.type)) continue;
        if (fxReplacedTypes.has(ap.type)) continue;
        if (hiddenTypes.has(ap.type) && ap.type !== "hd") continue;
        const lid = getPartLibId(ap.type, ap.id, ap.setType, ap.fallbackLib);
        if (lid) libIds.add(lid);
      }

      const loadedLibs = new Map();
      await Promise.all(
        Array.from(libIds).map(async (lid) => {
          try {
            loadedLibs.set(lid, await loadSwf(clientUrl, lid));
          } catch {}
        })
      );

      const hasFx = Boolean(fxData && fxData.anim);
      const fxDirOffset =
        !isLay && !headOnly && hasFx
          ? fxRes.frame && fxRes.frame.directionOffset != null
            ? fxRes.frame.directionOffset
            : fxData.anim.direction || 0
          : 0;
      const effBodyDir = ((dir + fxDirOffset) % 8 + 8) % 8;
      const effHeadDir = ((headDir + fxDirOffset) % 8 + 8) % 8;
      const effBaseDir = isLay ? (dir >= 4 && dir <= 6 ? 4 : 2) : effBodyDir;
      let avatarShiftX = 0;
      let avatarShiftY = 0;
      if (fxData && fxData.anim && fxMod) {
        for (const spr of fxData.anim.sprites || []) {
          if (spr.id !== "avatar") continue;
          const fxLayer = mergedFxFxs[spr.id];
          const off = spr.offsets[effBaseDir % 8] || [0, 0, 0];
          avatarShiftX += off[0] + (fxLayer ? fxLayer.dx || 0 : 0);
          avatarShiftY += off[1] + (fxLayer ? fxLayer.dy || 0 : 0);
        }
      }
      const HABBO_W = 64;
      const FLIP_W = isLay ? 36 : 64;
      const extraTop = hasFx ? Math.max(0, -avatarShiftY + 12) : 0;
      const extraBottom = hasFx ? Math.max(0, avatarShiftY) : 0;
      const extraSide = hasFx ? Math.max(0, Math.abs(avatarShiftX)) : 0;
      const BASE_W = isLay ? 160 : hasFx ? 144 + extraSide * 2 : mannequin ? 112 : 96;
      const BASE_H = hasFx ? 160 + extraTop + extraBottom : mannequin ? 156 : 128;
      const padX = isLay ? 64 : (BASE_W - HABBO_W) / 2;
      const originX = padX + HABBO_W / 2;
      const originY = hasFx ? 128 + extraTop : 112;

      const baseCanvas = createCanvas(BASE_W, BASE_H);
      const baseCtx = baseCanvas.getContext("2d");
      baseCtx.imageSmoothingEnabled = false;

      const useAvatarTint = Boolean(fxData && fxData.anim && fxData.anim.avatar && fxMod);
      const bodyCanvas = useAvatarTint ? createCanvas(BASE_W, BASE_H) : baseCanvas;
      const ctx = useAvatarTint ? bodyCanvas.getContext("2d") : baseCtx;
      ctx.imageSmoothingEnabled = false;

      const fxTorsoSit =
        !isLay &&
        Boolean(
          fxRes.frame &&
            fxRes.frame.bodyparts &&
            fxRes.frame.bodyparts.torso &&
            fxRes.frame.bodyparts.torso.apd === "sit"
        );
      const drawOrder = getGeometryDrawOrder(fxTorsoSit ? "sit" : action, effBaseDir);
      const byType = new Map();
      for (const ap of activeParts) {
        if (headOnly && !HEAD_TYPES.has(ap.type)) continue;
        if (mannequin) {
          const keepSkinBody = Boolean(mannequin.allowBodySkin && ap.setType === "hd");
          if (!keepSkinBody && (ap.type === "bd" || ap.type === "lh" || ap.type === "rh")) continue;
          if (ap.type === "hd" && ap.setType !== "hd") continue;
        }
        if (!ap.fxLib && fxHiddenTypes.has(ap.type)) continue;
        if (!ap.fxLib && fxReplacedTypes.has(ap.type)) continue;
        if (!ap.fxLib && hiddenTypes.has(ap.type) && ap.type !== "hd") continue;
        const bucket = ap.slotKey || ap.type;
        if (!byType.has(bucket)) byType.set(bucket, []);
        byType.get(bucket).push(ap);
      }
      for (const arr of byType.values()) arr.sort((a, b) => a.index - b.index);

      const walkBobY = action === "wlk" ? WLK_HEAD_DY[targetFrame % 4] : 0;
      let totalFrames = getAnimationFrameCount(cfg);
      if (danceRes.frameCount > 1) totalFrames = Math.min(64, lcm(totalFrames, danceRes.frameCount));
      if (fxRes.frameCount > 1) totalFrames = Math.min(64, lcm(totalFrames, fxRes.frameCount));
      if (fxSpriteRes.frameCount > 1) totalFrames = Math.min(64, lcm(totalFrames, fxSpriteRes.frameCount));

      const drawFxSprites = async (isFront) => {
        if (!fxData || !fxData.anim || !fxMod) return;
        const ordered = [];
        const sprites = fxData.anim.sprites || [];
        for (let i = 0; i < sprites.length; i++) {
          const spr = sprites[i];
          if (spr.id === "avatar") continue;
          const fxLayer = mergedFxFxs[spr.id] || null;
          const off = spr.offsets[effBaseDir % 8] || [0, 0, 0];
          const fxDz = fxLayer ? fxLayer.dz || 0 : 0;
          const dz = off[2] + fxDz;
          if (isFront ? dz <= 0 : dz > 0) continue;
          ordered.push({ spr, fxLayer, off, dz, idx: i });
        }
        ordered.sort((a, b) => a.dz - b.dz || a.idx - b.idx);
        for (const item of ordered) {
          const { spr, fxLayer, off } = item;
          const fxDx = fxLayer ? fxLayer.dx || 0 : 0;
          const fxDy = fxLayer ? fxLayer.dy || 0 : 0;
          const fxDd = fxLayer ? fxLayer.dd || 0 : 0;
          const sDir = spr.directions ? ((effBaseDir + fxDd) % 8 + 8) % 8 : 0;
          const sFrame = fxLayer ? fxLayer.frame || 0 : 0;
          const member = spr.member || "";
          const candidates = [
            `h_${member}_${sDir}_${sFrame}`,
            `h_${member}_0_${sFrame}`,
            `h_${member}_${sDir}_0`,
            `h_${member}_0_0`,
            `h_std_${spr.id}_1_${sDir}_${sFrame}`,
            `h_std_${spr.id}_1_0_${sFrame}`,
          ];
          let asset = null;
          const memberMatch = /_fx(\d+)_/i.exec(member);
          const sprRefLib = memberMatch && String(memberMatch[1]) !== String(effect)
            ? await loadRefEffectLib(`fx${memberMatch[1]}_`)
            : null;
          const sprLibs = sprRefLib ? [fxData.lib, sprRefLib] : [fxData.lib];
          for (const sl of sprLibs) {
            for (const key of candidates) {
              asset = await resolveAsset(sl, key);
              if (asset) break;
            }
            if (asset) break;
          }
          if (!asset) continue;
          const dx = padX + off[0] + fxDx - asset.ox;
          const dy = originY + off[1] + fxDy - asset.oy + (isSit && !spr.staticY ? 32 : 0);
          const compOp = fxMod.spriteCompositeOp(spr.ink);
          const sprCanvas =
            compOp === "lighter" && typeof fxMod.getAdditiveCanvas === "function"
              ? fxMod.getAdditiveCanvas(asset.canvas)
              : asset.canvas;
          baseCtx.save();
          baseCtx.globalCompositeOperation = compOp;
          if (asset.fliph || asset.flipv) {
            baseCtx.translate(
              asset.fliph ? dx + sprCanvas.width : dx,
              asset.flipv ? dy + sprCanvas.height : dy
            );
            baseCtx.scale(asset.fliph ? -1 : 1, asset.flipv ? -1 : 1);
            baseCtx.drawImage(sprCanvas, 0, 0);
          } else {
            baseCtx.drawImage(sprCanvas, dx, dy);
          }
          baseCtx.restore();
        }
      };

      await drawFxSprites(false);

      const mX = mannequin ? padX - 16 + (Number(mannequin.mx) || 0) : 0;
      const mY = mannequin ? originY - 112 + (Number(mannequin.my) || 0) : 0;
      if (mannequin && mannequin.layers.stand) {
        ctx.drawImage(mannequin.layers.stand, mX, mY);
      }

      for (const slotType of drawOrder) {
        if (mannequin && mannequin.layers[slotType]) {
          ctx.drawImage(mannequin.layers[slotType], mX, mY);
        }
        const list = byType.get(slotType);
        if (!list || !list.length) continue;
        const isHead = HEAD_TYPES.has(slotType);
        const bpKey = fxMod ? fxMod.SLOT_TO_BODYPART[slotType] : null;
        const bpOverride =
          (bpKey && fxRes.frame && fxRes.frame.bodyparts[bpKey]) ||
          (bpKey && danceRes.frame && danceRes.frame.bodyparts[bpKey]) ||
          null;
        const dirShift = bpOverride ? bpOverride.dd || 0 : 0;
        const effDir = isLay
          ? effBaseDir
          : (((isHead ? effHeadDir : effBodyDir) + dirShift) % 8 + 8) % 8;
        // Kafa yönü 7 olduğunda (arkadan görünüm) yüz ve gözler çizilmez.
        if ((slotType === "fc" || slotType === "ey") && effDir === 7) continue;

        const flipBody = effDir === 4 || effDir === 5 || effDir === 6;
        const assetDir = flipBody ? 6 - effDir : effDir;

        let partAction = action;
        let partFrame = 0;

        if (isHead) {
          if (isLay) {
            partAction = "lay";
            partFrame = 0;
          } else if (slotType === "fc") {
            const gKey = gesture === "eyb" ? "std" : gesture;
            partAction = gKey;
            partFrame = gesture === "spk" ? targetFrame % 2 : 0;
          } else if (slotType === "ey") {
            partAction = gesture === "agr" || gesture === "srp" || gesture === "eyb" ? gesture : "std";
          } else {
            partAction = bpOverride ? bpOverride.apd : "std";
            partFrame = bpOverride ? bpOverride.frame : 0;
          }
        } else if (slotType === "ri") {
          partAction = drink > 0 ? "drk" : "crr";
          partFrame = drink > 0 ? targetFrame % 2 : 0;
        } else if (slotType === "li") {
          partAction = "sig";
        } else if (bpOverride && !wave && !(slotType === "lh" && sign >= 0)) {
          partAction = bpOverride.apd;
          partFrame = bpOverride.frame;
        } else if (LEFT_ARM_TYPES.has(slotType)) {
          if (wave && !isLay) { partAction = "wav"; partFrame = targetFrame % 2; }
          else if (sign >= 0 && !isLay) partAction = "sig";
          else if (action === "wlk") { partAction = "wlk"; partFrame = targetFrame % 4; }
          else partAction = isLay ? "lay" : (isSit ? "sit" : "std");
        } else if (RIGHT_ARM_TYPES.has(slotType)) {
          if (drink > 0 && !isLay) { partAction = "drk"; partFrame = targetFrame % 2; }
          else if (carry > 0 && !isLay) partAction = "crr";
          else if (action === "wlk") { partAction = "wlk"; partFrame = targetFrame % 4; }
          else partAction = isLay ? "lay" : (isSit ? "sit" : "std");
        } else if (BODY_TYPES.has(slotType)) {
          if (action === "wlk") { partAction = "wlk"; partFrame = targetFrame % 4; }
          else if (isSit) partAction = "sit";
          else if (isLay) partAction = "lay";
          else partAction = "std";
        }

        const assetPartType = flipBody && FLIP_PART_MAP[slotType] ? FLIP_PART_MAP[slotType] : slotType;

        for (const ap of list) {
          if (ap.fxLib) {
            const fxLayer = (ap.fxAddId && mergedFxFxs[ap.fxAddId]) || null;
            const fxAct = fxLayer ? fxLayer.apd : partAction;
            const fxFr = fxLayer ? fxLayer.frame : partFrame;
            const fxDd = fxLayer ? fxLayer.dd || 0 : 0;
            const fxEffDir = ((effDir + fxDd) % 8 + 8) % 8;
            const fxFlipBody = fxEffDir === 4 || fxEffDir === 5 || fxEffDir === 6;
            const fxAssetDir = fxFlipBody ? 6 - fxEffDir : fxEffDir;
            const fxTries = [
              { key: `h_${fxAct}_${ap.fxBase}_1_${fxEffDir}_${fxFr}`, flip: false },
              { key: `h_std_${ap.fxBase}_1_${fxEffDir}_${fxFr}`, flip: false },
              { key: `h_std_${ap.fxBase}_1_${fxEffDir}_0`, flip: false },
            ];
            if (fxFlipBody) {
              fxTries.push(
                { key: `h_${fxAct}_${ap.fxBase}_1_${fxAssetDir}_${fxFr}`, flip: true },
                { key: `h_std_${ap.fxBase}_1_${fxAssetDir}_${fxFr}`, flip: true },
                { key: `h_std_${ap.fxBase}_1_${fxAssetDir}_0`, flip: true }
              );
            }
            fxTries.push({ key: `h_std_${ap.fxBase}_1_0_0`, flip: false });
            let fxAsset = null;
            let fxFlip = false;
            for (const tr of fxTries) {
              fxAsset = await resolveAsset(ap.fxLib, tr.key);
              if (fxAsset) {
                fxFlip = tr.flip;
                break;
              }
            }
            if (!fxAsset) continue;
            const bOx = (fxLayer ? fxLayer.dx || 0 : bpOverride ? bpOverride.dx || 0 : 0) + avatarShiftX;
            const bOy = (fxLayer ? fxLayer.dy || 0 : bpOverride ? bpOverride.dy || 0 : 0) + avatarShiftY;
            const doFxFlipH = fxFlip !== Boolean(fxAsset.fliph);
            const doFxFlipV = Boolean(fxAsset.flipv);
            const fsw = fxAsset.canvas.width;
            const fsh = fxAsset.canvas.height;
            const fdx = (doFxFlipH ? padX + FLIP_W - fsw + fxAsset.ox : padX - fxAsset.ox) + bOx;
            const fdy = originY - fxAsset.oy + bOy;
            ctx.save();
            if (ap.fxBlend != null && ap.fxBlend < 1) {
              ctx.globalAlpha = Math.max(0, Math.min(1, ap.fxBlend));
            }
            if (doFxFlipH || doFxFlipV) {
              ctx.translate(doFxFlipH ? fdx + fsw : fdx, doFxFlipV ? fdy + fsh : fdy);
              ctx.scale(doFxFlipH ? -1 : 1, doFxFlipV ? -1 : 1);
              ctx.drawImage(fxAsset.canvas, 0, 0);
            } else {
              ctx.drawImage(fxAsset.canvas, fdx, fdy);
            }
            ctx.restore();
            continue;
          }
          const lid = getPartLibId(ap.type, ap.id, ap.setType, ap.fallbackLib);
          const lib = lid ? loadedLibs.get(lid) : null;
          if (!lib) continue;

          // Habbo SWF'lerinde wav/sig/crr/drk gibi asimetrik aksiyonların dir 4,5,6
          // için doğrudan (aynalanmamış) kareleri bulunur; önce doğrudan yönü dene.
          // - wav sırasında mcl/ptl için doğrudan wav karesi yoksa std'ye/aynaya düşme (el eşyası gizlensin).
          // - sig (tabela) sırasında ls/lc/mcl/ptl için wav karesi (0. kare, sabit) kullanılır.
          // - lay modunda asla std'ye düşme (yatış karesi olmayan dikey parçalar havada kalmasın).
          const candidates = [];
          if (partAction === "wav" && (slotType === "mcl" || slotType === "ptl")) {
            candidates.push({ act: "wav", ptype: slotType, d: effDir, useFlip: false });
          } else if (partAction === "sig" && (slotType === "mcl" || slotType === "ptl")) {
            candidates.push({ act: "sig", ptype: slotType, d: effDir, useFlip: false });
            candidates.push({ act: "wav", ptype: slotType, d: effDir, useFlip: false });
          } else if (partAction === "sig" && LEFT_ARM_TYPES.has(slotType)) {
            candidates.push({ act: "sig", ptype: slotType, d: effDir, useFlip: false });
            candidates.push({ act: "wav", ptype: slotType, d: effDir, useFlip: false });
            if (flipBody) {
              candidates.push({ act: "sig", ptype: assetPartType, d: assetDir, useFlip: true });
              candidates.push({ act: "wav", ptype: assetPartType, d: assetDir, useFlip: true });
            }
            candidates.push({ act: "std", ptype: slotType, d: effDir, useFlip: false });
            if (flipBody) {
              candidates.push({ act: "std", ptype: assetPartType, d: assetDir, useFlip: true });
            }
          } else if (isLay) {
            candidates.push({ act: partAction, ptype: slotType, d: effDir, useFlip: false });
            if (flipBody) {
              candidates.push({ act: partAction, ptype: assetPartType, d: assetDir, useFlip: true });
            }
            if (partAction !== "lay") {
              candidates.push({ act: "lay", ptype: slotType, d: effDir, useFlip: false });
              if (flipBody) {
                candidates.push({ act: "lay", ptype: assetPartType, d: assetDir, useFlip: true });
              }
            }
          } else {
            candidates.push({ act: partAction, ptype: slotType, d: effDir, useFlip: false });
            if (flipBody) {
              candidates.push({ act: partAction, ptype: assetPartType, d: assetDir, useFlip: true });
            }
            if (partAction !== "std") {
              candidates.push({ act: "std", ptype: slotType, d: effDir, useFlip: false });
              if (flipBody) {
                candidates.push({ act: "std", ptype: assetPartType, d: assetDir, useFlip: true });
              }
            }
          }

          let chosen = null;
          let fc = 0;
          for (const c of candidates) {
            const count = countExactFrames(lib, c.act, c.ptype, ap.id, c.d);
            if (count > 0) {
              chosen = c;
              fc = count;
              break;
            }
          }

          let asset = null;
          let useFlip = flipBody;
          if (chosen) {
            const freezeSig = partAction === "sig" && chosen.act === "wav";
            const useBpFixedFrame =
              Boolean(bpOverride && bpOverride.frameSource !== "counter") &&
              !wave &&
              !(slotType === "lh" && sign >= 0) &&
              !(isHead && (slotType === "fc" || slotType === "ey"));
            let effFrame = 0;
            if (useBpFixedFrame) {
              effFrame = fc > 0 ? ((partFrame % fc) + fc) % fc : 0;
            } else if (!freezeSig && fc > 1) {
              totalFrames = Math.min(64, lcm(totalFrames, fc));
              effFrame = targetFrame % fc;
            }
            asset =
              (await resolveAsset(lib, `h_${chosen.act}_${chosen.ptype}_${ap.id}_${chosen.d}_${effFrame}`)) ||
              (await resolveAsset(lib, `h_${chosen.act}_${chosen.ptype}_${ap.id}_${chosen.d}_0`));
            useFlip = chosen.useFlip;
          }
          if (!asset && ap.type === "ri") {
            for (const act of ["crr", "drk", "std"]) {
              const directRi = await resolveAsset(lib, `h_${act}_ri_${ap.id}_${effDir}_0`);
              if (directRi) { asset = directRi; useFlip = false; break; }
              if (flipBody) {
                const flippedRi = await resolveAsset(lib, `h_${act}_ri_${ap.id}_${assetDir}_0`);
                if (flippedRi) { asset = flippedRi; useFlip = true; break; }
              }
              const fallbackRi = await resolveAsset(lib, `h_${act}_ri_${ap.id}_2_0`);
              if (fallbackRi) { asset = fallbackRi; useFlip = flipBody; break; }
            }
          }
          if (!asset && ap.type === "li") {
            const directLi = await resolveAsset(lib, `h_sig_li_${ap.id}_${effDir}_0`);
            if (directLi) { asset = directLi; useFlip = false; }
            else if (flipBody) {
              const flippedLi = await resolveAsset(lib, `h_sig_li_${ap.id}_${assetDir}_0`);
              if (flippedLi) { asset = flippedLi; useFlip = true; }
            }
            if (!asset) {
              const fallbackLi = await resolveAsset(lib, `h_sig_li_${ap.id}_2_0`);
              if (fallbackLi) { asset = fallbackLi; useFlip = flipBody; }
            }
          }
          if (!asset) continue;

          const src =
            ap.colorable && ap.colorHex && !NO_TINT_TYPES.has(ap.type)
              ? getTintedCanvas(asset.canvas, ap.colorHex)
              : asset.canvas;

          const sw = src.width;
          const sh = src.height;
          const doFlipH = useFlip !== asset.fliph;
          const doFlipV = Boolean(asset.flipv);

          let extraX = (bpOverride ? bpOverride.dx || 0 : 0) + avatarShiftX;
          let extraY = (bpOverride ? bpOverride.dy || 0 : 0) + avatarShiftY;
          if (action === "wlk" && isHead && !bpOverride) extraY += walkBobY;

          const dx = (doFlipH ? padX + FLIP_W - sw + asset.ox : padX - asset.ox) + extraX;
          const dy = originY - asset.oy + extraY;

          ctx.save();
          if (doFlipH || doFlipV) {
            ctx.translate(doFlipH ? dx + sw : dx, doFlipV ? dy + sh : dy);
            ctx.scale(doFlipH ? -1 : 1, doFlipV ? -1 : 1);
            ctx.drawImage(src, 0, 0);
          } else {
            ctx.drawImage(src, dx, dy);
          }
          ctx.restore();
        }
      }

      if (useAvatarTint) {
        const tinted = fxMod.applyAvatarTint(bodyCanvas, fxData.anim.avatar);
        baseCtx.drawImage(tinted, 0, 0);
      }
      await drawFxSprites(true);

      if (scale === 1) return { canvas: baseCanvas, originX, originY, totalFrames };
      const scaled = createCanvas(BASE_W * scale, BASE_H * scale);
      const sCtx = scaled.getContext("2d");
      sCtx.imageSmoothingEnabled = false;
      sCtx.drawImage(baseCanvas, 0, 0, scaled.width, scaled.height);
      return { canvas: scaled, originX: originX * scale, originY: originY * scale, totalFrames };
    }

    function trimCanvas(canvas, pad = 2) {
      if (window.SwfViewer && typeof window.SwfViewer.trimCanvasTransparent === "function") {
        return window.SwfViewer.trimCanvasTransparent(canvas, pad);
      }
      return { canvas, width: canvas.width, height: canvas.height };
    }

    async function exportPngBlob(cfg, frame = 0) {
      const { canvas } = await renderFrame(cfg, frame);
      const trimmed = trimCanvas(canvas, 2);
      return new Promise((resolve, reject) => {
        trimmed.canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("PNG oluşturulamadı."));
        }, "image/png");
      });
    }

    const yieldToMain = () => new Promise((r) => setTimeout(r, 0));

    function makeYielder(budgetMs = 16) {
      let last = performance.now();
      return async () => {
        if (performance.now() - last >= budgetMs) {
          await yieldToMain();
          last = performance.now();
        }
      };
    }

    async function exportApngBlob(cfg, onProgress) {
      const maybeYield = makeYielder(16);
      const report = (p) => { if (typeof onProgress === "function") onProgress(p); };
      const first = await renderFrame(cfg, 0);
      const count = Math.max(getAnimationFrameCount(cfg), first.totalFrames || 1);
      if (count <= 1) return exportPngBlob(cfg, 0);
      const rendered = [first.canvas];
      report(0.25 / count);
      for (let f = 1; f < count; f++) {
        rendered.push((await renderFrame(cfg, f)).canvas);
        report((0.25 * (f + 1)) / count);
        await maybeYield();
      }
      const w = rendered[0].width;
      const h = rendered[0].height;
      let minX = w, minY = h, maxX = -1, maxY = -1;
      for (let i = 0; i < rendered.length; i++) {
        const data = rendered[i].getContext("2d").getImageData(0, 0, w, h).data;
        for (let y = 0; y < h; y++) {
          const row = y * w * 4;
          for (let x = 0; x < w; x++) {
            if (data[row + x * 4 + 3] > 0) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        await maybeYield();
      }
      const pad = 2;
      if (maxX < minX) return exportPngBlob(cfg, 0);
      const cx = Math.max(0, minX - pad);
      const cy = Math.max(0, minY - pad);
      const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2);
      const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2);
      const delayMs = cfg.action === "wlk" || cfg.wave || count >= 4 ? 83 : 100;
      const scratch = createCanvas(cw, ch);
      const sCtx = scratch.getContext("2d");
      sCtx.imageSmoothingEnabled = false;
      const frames = [];
      for (let i = 0; i < rendered.length; i++) {
        sCtx.clearRect(0, 0, cw, ch);
        sCtx.drawImage(rendered[i], cx, cy, cw, ch, 0, 0, cw, ch);
        frames.push({ rgba: sCtx.getImageData(0, 0, cw, ch).data, delayMs });
        report(0.25 + (0.2 * (i + 1)) / rendered.length);
        await maybeYield();
      }
      return window.SwfViewer.encodeApng(frames, cw, ch, (p) => report(0.45 + p * 0.55));
    }

    async function exportShowcaseApngBlob(cfg, onProgress) {
      const maybeYield = makeYielder(16);
      const report = (p) => { if (typeof onProgress === "function") onProgress(p); };
      const base = {
        figure: cfg.figure,
        scale: cfg.scale || 2,
        gesture: cfg.gesture || "std",
        carry: cfg.carry || 0,
        drink: cfg.drink || 0,
        sign: cfg.sign != null ? cfg.sign : -1,
        headOnly: Boolean(cfg.headOnly),
      };
      const phases = [];
      // 1. Başlangıç: dir=2 duruş
      phases.push({ cfg: { ...base, dir: 2, headDir: 2, action: "std", wave: false }, durationMs: 1000 });
      // 2. Tam 360° dönüş (2 -> 1 -> 0 -> 7 -> 6 -> 5 -> 4 -> 3 -> 2)
      for (const d of [1, 0, 7, 6, 5, 4, 3]) {
        phases.push({ cfg: { ...base, dir: d, headDir: d, action: "std", wave: false }, durationMs: 520 });
      }
      phases.push({ cfg: { ...base, dir: 2, headDir: 2, action: "std", wave: false }, durationMs: 720 });
      // 3. Yürüme
      phases.push({ cfg: { ...base, dir: 2, headDir: 2, action: "wlk", wave: false }, durationMs: 2640, forceAnimated: true, tickMs: 83 });
      // 4. Oturma
      phases.push({ cfg: { ...base, dir: 2, headDir: 2, action: "sit", wave: false }, durationMs: 1700 });
      // 5. Yatma (yatışta ifade normal, el eşyası/tabela yok)
      phases.push({
        cfg: { ...base, dir: 2, headDir: 2, action: "lay", wave: false, gesture: "std", carry: 0, drink: 0, sign: -1 },
        durationMs: 1900,
      });
      // 6. El sallama
      phases.push({ cfg: { ...base, dir: 2, headDir: 2, action: "std", wave: true }, durationMs: 1920, forceAnimated: true, tickMs: 83 });
      // 7. Bitiş: dir=2 duruş
      phases.push({ cfg: { ...base, dir: 2, headDir: 2, action: "std", wave: false }, durationMs: 1200 });

      const rendered = [];
      let animTick = 0;
      for (let pi = 0; pi < phases.length; pi++) {
        const ph = phases[pi];
        const probe = await renderFrame(ph.cfg, animTick);
        const tf = probe.totalFrames || 1;
        if (!ph.forceAnimated && tf <= 1) {
          rendered.push({ canvas: probe.canvas, ox: probe.originX, oy: probe.originY, delayMs: ph.durationMs });
          report((0.25 * (pi + 1)) / phases.length);
          await maybeYield();
          continue;
        }
        const stepMs = ph.tickMs || (tf >= 4 ? 83 : 100);
        const n = Math.max(1, Math.round(ph.durationMs / stepMs));
        const phaseCache = new Map();
        const useCycleCache = tf > 1 && tf < 64;
        if (useCycleCache) phaseCache.set(animTick % tf, { canvas: probe.canvas, ox: probe.originX, oy: probe.originY });
        rendered.push({ canvas: probe.canvas, ox: probe.originX, oy: probe.originY, delayMs: stepMs });
        animTick++;
        for (let i = 1; i < n; i++) {
          let entry = useCycleCache ? phaseCache.get(animTick % tf) : null;
          if (!entry) {
            const res = await renderFrame(ph.cfg, animTick);
            entry = { canvas: res.canvas, ox: res.originX, oy: res.originY };
            if (useCycleCache) phaseCache.set(animTick % tf, entry);
          }
          rendered.push({ canvas: entry.canvas, ox: entry.ox, oy: entry.oy, delayMs: stepMs });
          animTick++;
          await maybeYield();
        }
        report((0.25 * (pi + 1)) / phases.length);
      }

      // Ortak ayak/merkez çıpasına göre hizala (yatma 160px ile ayakta 96px arasında zıplama olmasın)
      let maxOX = 0, maxOY = 0, maxR = 0, maxB = 0;
      for (const r of rendered) {
        if (r.ox > maxOX) maxOX = r.ox;
        if (r.oy > maxOY) maxOY = r.oy;
        const rr = r.canvas.width - r.ox;
        const bb = r.canvas.height - r.oy;
        if (rr > maxR) maxR = rr;
        if (bb > maxB) maxB = bb;
      }
      const W = maxOX + maxR;
      const H = maxOY + maxB;

      // Tekil canvas'lar için sınır taramasını bir kez yap (tekrarlayan kareler yeniden taranmaz)
      const bboxCache = new Map();
      let minX = W, minY = H, maxX = -1, maxY = -1;
      for (let i = 0; i < rendered.length; i++) {
        const r = rendered[i];
        let bb = bboxCache.get(r.canvas);
        if (bb === undefined) {
          const cw0 = r.canvas.width;
          const ch0 = r.canvas.height;
          const data = r.canvas.getContext("2d").getImageData(0, 0, cw0, ch0).data;
          let bx0 = cw0, by0 = ch0, bx1 = -1, by1 = -1;
          for (let y = 0; y < ch0; y++) {
            const row = y * cw0 * 4;
            for (let x = 0; x < cw0; x++) {
              if (data[row + x * 4 + 3] > 0) {
                if (x < bx0) bx0 = x;
                if (x > bx1) bx1 = x;
                if (y < by0) by0 = y;
                if (y > by1) by1 = y;
              }
            }
          }
          bb = bx1 >= bx0 ? { bx0, by0, bx1, by1 } : null;
          bboxCache.set(r.canvas, bb);
          await maybeYield();
        }
        if (bb) {
          const offX = maxOX - r.ox;
          const offY = maxOY - r.oy;
          if (offX + bb.bx0 < minX) minX = offX + bb.bx0;
          if (offY + bb.by0 < minY) minY = offY + bb.by0;
          if (offX + bb.bx1 > maxX) maxX = offX + bb.bx1;
          if (offY + bb.by1 > maxY) maxY = offY + bb.by1;
        }
      }

      if (maxX < minX) return exportPngBlob({ ...base, dir: 2, headDir: 2, action: "std", wave: false }, 0);
      const pad = 2;
      const cx = Math.max(0, minX - pad);
      const cy = Math.max(0, minY - pad);
      const cw = Math.min(W - cx, maxX - minX + 1 + pad * 2);
      const ch = Math.min(H - cy, maxY - minY + 1 + pad * 2);
      const cropCanvas = createCanvas(cw, ch);
      const cropCtx = cropCanvas.getContext("2d");
      cropCtx.imageSmoothingEnabled = false;
      const rgbaCache = new Map();
      const frames = [];
      for (let i = 0; i < rendered.length; i++) {
        const r = rendered[i];
        let rgba = rgbaCache.get(r.canvas);
        if (!rgba) {
          cropCtx.clearRect(0, 0, cw, ch);
          cropCtx.drawImage(r.canvas, maxOX - r.ox - cx, maxOY - r.oy - cy);
          rgba = cropCtx.getImageData(0, 0, cw, ch).data;
          rgbaCache.set(r.canvas, rgba);
          await maybeYield();
        }
        frames.push({ rgba, delayMs: r.delayMs });
        report(0.25 + (0.2 * (i + 1)) / rendered.length);
      }
      return window.SwfViewer.encodeApng(frames, cw, ch, (p) => report(0.45 + p * 0.55));
    }

    /* ----------------------------------------------------------------------
     * Seviye 1 + 2 Hibrit Gardırop Kutucuk Yükleyici
     * (Önce tek WebP atlasından anında çizer; yoksa lazy SWF + renksiz önbellek)
     * ---------------------------------------------------------------------- */
    const rawThumbCache = new Map(); // key (renksiz!) -> Image/Canvas

    async function renderPartCellLayers(setType, setObj) {
      const partList = (setObj.p || []).slice().sort((a, b) => (a[4] || 0) - (b[4] || 0));
      const fallbackLib = resolveSetFallbackLib(setType, setObj);
      const libIds = new Set();
      for (const p of partList) {
        if (setType === "hd" && !HEAD_TYPES.has(p[0])) continue;
        const lid = getPartLibId(p[0], p[1], setType, fallbackLib);
        if (lid) libIds.add(lid);
      }
      const libs = new Map();
      await Promise.all(
        Array.from(libIds).map(async (lid) => {
          try { libs.set(lid, await loadSwf(clientUrl, lid)); } catch {}
        })
      );

      const W = 96;
      const H = 128;
      const padX = (W - 64) / 2;
      const originY = 112;
      const order = DRAW_ORDER[2];
      const byType = new Map();
      for (const p of partList) {
        if (setType === "hd" && !HEAD_TYPES.has(p[0])) continue;
        if (!byType.has(p[0])) byType.set(p[0], []);
        byType.get(p[0]).push(p);
      }

      const runDir = async (backView) => {
        const tmp = createCanvas(W, H);
        const tCtx = tmp.getContext("2d");
        tCtx.imageSmoothingEnabled = false;
        const rList = [];
        for (const ptype of order) {
          const group = byType.get(ptype);
          if (!group) continue;
          for (const p of group) {
            const [type, pid, colorable, colorindex] = p;
            const lid = getPartLibId(type, pid, setType, fallbackLib);
            const lib = lid ? libs.get(lid) : null;
            if (!lib) continue;
            let asset = null;
            let extraFlip = false;
            if (!backView) {
              asset = (await resolveAsset(lib, `h_std_${type}_${pid}_2_0`)) || (await resolveAsset(lib, `h_std_${type}_${pid}_3_0`));
            } else {
              asset = await resolveAsset(lib, `h_std_${type}_${pid}_6_0`);
              if (!asset) {
                const a0 = await resolveAsset(lib, `h_std_${type}_${pid}_0_0`);
                if (a0) { asset = a0; extraFlip = true; }
              }
              if (!asset) asset = await resolveAsset(lib, `h_std_${type}_${pid}_7_0`);
            }
            if (!asset) continue;
            const src = asset.canvas;
            const fh = extraFlip ? !asset.fliph : asset.fliph;
            const dx = fh ? padX + 64 - src.width + asset.ox : padX - asset.ox;
            const dy = originY - asset.oy;
            const drawOn = (dCtx) => {
              dCtx.save();
              if (fh) {
                dCtx.translate(dx + src.width, dy);
                dCtx.scale(-1, 1);
                dCtx.drawImage(src, 0, 0);
              } else {
                dCtx.drawImage(src, dx, dy);
              }
              dCtx.restore();
            };
            drawOn(tCtx);
            const ch = (!colorable || NO_TINT_TYPES.has(type)) ? 0 : (colorindex === 2 ? 2 : 1);
            if (rList.length && rList[rList.length - 1].ch === ch) {
              rList[rList.length - 1].draws.push(drawOn);
            } else {
              rList.push({ ch, draws: [drawOn] });
            }
          }
        }
        return { canvas: tmp, runs: rList };
      };

      let picked = await runDir(false);
      if (!picked.runs.length) picked = await runDir(true);
      const combined = picked.canvas;
      const runs = picked.runs;
      if (!runs.length) return null;

      const trimmed = trimCanvas(combined, 1);
      const cw = trimmed.width;
      const chH = trimmed.height;
      const cropX = trimmed.cropX || 0;
      const cropY = trimmed.cropY || 0;
      const maxInner = ATLAS_CELL - 2;
      let dw = cw, dh = chH;
      if (cw > maxInner || chH > maxInner) {
        const s = Math.min(maxInner / cw, maxInner / chH);
        dw = Math.max(1, Math.round(cw * s));
        dh = Math.max(1, Math.round(chH * s));
      }
      const px = Math.floor((ATLAS_CELL - dw) / 2);
      const py = Math.floor((ATLAS_CELL - dh) / 2);

      if (runs.length === 1) {
        const cell = createCanvas(ATLAS_CELL, ATLAS_CELL);
        const lCtx = cell.getContext("2d");
        lCtx.imageSmoothingEnabled = false;
        lCtx.drawImage(trimmed.canvas, 0, 0, cw, chH, px, py, dw, dh);
        return [{ ch: runs[0].ch, src: cell }];
      }

      const out = [];
      for (const run of runs) {
        const full = createCanvas(W, H);
        const fCtx = full.getContext("2d");
        fCtx.imageSmoothingEnabled = false;
        for (const fn of run.draws) fn(fCtx);
        const cell = createCanvas(ATLAS_CELL, ATLAS_CELL);
        const lCtx = cell.getContext("2d");
        lCtx.imageSmoothingEnabled = false;
        lCtx.drawImage(full, cropX, cropY, cw, chH, px, py, dw, dh);
        out.push({ ch: run.ch, src: cell });
      }
      return out.length ? out : null;
    }

    function createThumbLoader() {
      let observer = null;
      let gen = 0;
      const liveJobs = new Map();
      const pending = [];
      const tileMeta = new WeakMap(); // button el -> { canvas, layers }
      let paintObserver = null;
      let gridEl = null;
      let currentHex1 = null;
      let currentHex2 = null;
      let recolorVer = 0;
      const liveTiles = new Set();
      const visibleTiles = new Set();
      const paintQueue = new Set();
      const PAINT_BUDGET_MS = 6;
      let paintRaf = 0;
      let running = 0;

      function pump(myGen) {
        while (running < MAX_CONCURRENT && pending.length) {
          const item = pending.shift();
          if (!item || myGen !== gen || !item.el.isConnected) continue;
          running++;
          item
            .run()
            .catch(() => {})
            .finally(() => {
              running--;
              pump(gen);
            });
        }
      }

      function paintIfNeeded(el) {
        const m = tileMeta.get(el);
        if (!m || m.paintedVer === recolorVer) return;
        drawLayeredTileToCanvas(m.canvas, m.layers, currentHex1, currentHex2);
        m.paintedVer = recolorVer;
        el.classList.remove("is-loading");
      }

      function drainPaintQueue(myGen) {
        paintRaf = 0;
        if (myGen !== gen) return;
        const start = performance.now();
        for (const el of paintQueue) {
          paintQueue.delete(el);
          if (!el.isConnected || !visibleTiles.has(el)) continue;
          paintIfNeeded(el);
          if (performance.now() - start >= PAINT_BUDGET_MS) break;
        }
        if (paintQueue.size && myGen === gen) {
          paintRaf = requestAnimationFrame(() => drainPaintQueue(myGen));
        }
      }

      function schedulePaint(el, myGen) {
        const m = tileMeta.get(el);
        if (!m || m.paintedVer === recolorVer) return;
        paintQueue.add(el);
        if (!paintRaf) {
          paintRaf = requestAnimationFrame(() => drainPaintQueue(myGen));
        }
      }

      function ensurePaintObserver(myGen) {
        if (paintObserver) return paintObserver;
        paintObserver = new IntersectionObserver(
          (entries) => {
            if (myGen !== gen) return;
            for (const entry of entries) {
              const el = entry.target;
              if (entry.isIntersecting) {
                visibleTiles.add(el);
                schedulePaint(el, myGen);
              } else {
                visibleTiles.delete(el);
                paintQueue.delete(el);
              }
            }
          },
          { root: gridEl, rootMargin: "160px 0px" }
        );
        return paintObserver;
      }

      function applyLayers(el, canvas, layers, myGen) {
        tileMeta.set(el, { canvas, layers, paintedVer: 0 });
        liveTiles.add(el);
        el.classList.remove("is-loading");
        ensurePaintObserver(myGen).observe(el);
      }

      function recolorAll(hex1, hex2) {
        currentHex1 = hex1;
        currentHex2 = hex2;
        recolorVer++;
        const immediate = visibleTiles.size <= 24;
        const myGen = gen;
        for (const el of visibleTiles) {
          if (!el.isConnected) {
            visibleTiles.delete(el);
            paintQueue.delete(el);
            continue;
          }
          if (immediate) paintIfNeeded(el);
          else schedulePaint(el, myGen);
        }
      }

      function prepareCategory(catKey, items, hex1, hex2) {
        const myGen = gen;
        currentHex1 = hex1;
        currentHex2 = hex2;
        recolorVer++;
        gridEl = items.length ? items[0].el.closest(".av-part-grid") : null;
        ensurePaintObserver(myGen);

        loadAtlasIndex().then(async (idx) => {
          if (!idx || myGen !== gen) return;
          const posMap = idx.posMaps[catKey];
          if (!posMap) return;
          const img = await loadAtlasImage(catKey, idx.v);
          if (!img || myGen !== gen) return;
          const cell = idx.cell;
          const cols = idx.cols;
          const po = ensurePaintObserver(myGen);
          for (const it of items) {
            const pairList = posMap.get(it.setObj.id);
            if (!pairList || !pairList.length) continue;
            const layers = pairList.map((pr) => ({
              src: img,
              sx: (pr.slot % cols) * cell,
              sy: Math.floor(pr.slot / cols) * cell,
              sw: cell,
              sh: cell,
              ch: it.setObj.col ? pr.ch : 0,
            }));
            tileMeta.set(it.el, { canvas: it.canvas, layers, paintedVer: 0 });
            liveTiles.add(it.el);
            po.observe(it.el);
          }
        });

        loadAtlasIndex().then(async (idx) => {
          if (myGen !== gen) return;
          const posMap = idx && idx.posMaps[catKey];
          const missing = items.filter((it) => !posMap || !posMap.has(it.setObj.id));
          if (!missing.length) return;

          const missingKeys = [];
          const needIdb = [];
          for (const it of missing) {
            const k = `${clientUrl}|${catKey}:${it.setObj.id}`;
            if (rawThumbCache.has(k)) {
              const cachedLayers = rawThumbCache.get(k);
              applyLayers(
                it.el,
                it.canvas,
                cachedLayers.map((cl) => ({ src: cl.src, sx: 0, sy: 0, sw: ATLAS_CELL, sh: ATLAS_CELL, ch: it.setObj.col ? cl.ch : 0 })),
                myGen
              );
            } else {
              missingKeys.push(k);
              needIdb.push({ ...it, key: k });
            }
          }
          if (!needIdb.length) return;

          const idbHits = await idbGetMany(thumbDbPromise, THUMB_IDB_STORE, missingKeys);
          if (myGen !== gen) return;

          if (!observer) {
            observer = new IntersectionObserver(
              (entries) => {
                if (myGen !== gen) return;
                for (const entry of entries) {
                  if (!entry.isIntersecting) continue;
                  const el = entry.target;
                  observer.unobserve(el);
                  const job = liveJobs.get(el);
                  if (job) {
                    liveJobs.delete(el);
                    pending.push(job);
                  }
                }
                pump(myGen);
              },
              { rootMargin: "320px 0px" }
            );
          }

          for (const it of needIdb) {
            const rec = idbHits.get(it.key);
            if (Array.isArray(rec) && rec.length) {
              Promise.all(rec.map(async (r) => ({ ch: r.ch, src: await createImageBitmap(r.blob) })))
                .then((loaded) => {
                  if (myGen !== gen) return;
                  rawThumbCache.set(it.key, loaded);
                  applyLayers(
                    it.el,
                    it.canvas,
                    loaded.map((cl) => ({ src: cl.src, sx: 0, sy: 0, sw: ATLAS_CELL, sh: ATLAS_CELL, ch: it.setObj.col ? cl.ch : 0 })),
                    myGen
                  );
                })
                .catch(() => {});
              continue;
            }
            it.el.classList.add("is-loading");
            const job = {
              el: it.el,
              run: async () => {
                if (myGen !== gen) return;
                const built = await renderPartCellLayers(catKey, it.setObj);
                if (myGen !== gen) return;
                if (!built || !built.length) {
                  it.el.classList.remove("is-loading");
                  it.el.classList.add("is-empty");
                  return;
                }
                if (rawThumbCache.size > 1200) {
                  const first = rawThumbCache.keys().next().value;
                  rawThumbCache.delete(first);
                }
                rawThumbCache.set(it.key, built);
                applyLayers(
                  it.el,
                  it.canvas,
                  built.map((cl) => ({ src: cl.src, sx: 0, sy: 0, sw: ATLAS_CELL, sh: ATLAS_CELL, ch: it.setObj.col ? cl.ch : 0 })),
                  myGen
                );
                Promise.all(
                  built.map((cl) => new Promise((res) => cl.src.toBlob((b) => res(b ? { ch: cl.ch, blob: b } : null), "image/png")))
                ).then((blobs) => {
                  const valid = blobs.filter(Boolean);
                  if (valid.length === built.length) idbPut(thumbDbPromise, THUMB_IDB_STORE, it.key, valid);
                });
              },
            };
            liveJobs.set(it.el, job);
            observer.observe(it.el);
          }
        });
      }

      function reset() {
        gen++;
        if (observer) {
          observer.disconnect();
          observer = null;
        }
        if (paintObserver) {
          paintObserver.disconnect();
          paintObserver = null;
        }
        if (paintRaf) {
          cancelAnimationFrame(paintRaf);
          paintRaf = 0;
        }
        gridEl = null;
        liveJobs.clear();
        pending.length = 0;
        liveTiles.clear();
        visibleTiles.clear();
        paintQueue.clear();
      }

      return { prepareCategory, recolorAll, reset };
    }

    let atlasPreloadStarted = false;
    function preloadAtlases(catKeys) {
      if (atlasPreloadStarted || !Array.isArray(catKeys) || !catKeys.length) return;
      atlasPreloadStarted = true;
      loadAtlasIndex().then((idx) => {
        if (!idx) return;
        const queueCats = catKeys.filter((c) => idx.posMaps && idx.posMaps[c]);
        let i = 0;
        const next = () => {
          if (i >= queueCats.length) return;
          const cat = queueCats[i++];
          loadAtlasImage(cat, idx.v).finally(() => {
            if (typeof requestIdleCallback === "function") {
              requestIdleCallback(next, { timeout: 1200 });
            } else {
              setTimeout(next, 120);
            }
          });
        };
        if (typeof requestIdleCallback === "function") {
          requestIdleCallback(next, { timeout: 1500 });
        } else {
          setTimeout(next, 400);
        }
      });
    }

    const BACK_PREFER_RATIO = { ca: 1.14, cp: 1.14, wa: 1.14, cc: 1.5 };

    async function renderPartRaw(setType, setObj, hex1, hex2) {
      const partList = (setObj && setObj.p ? setObj.p : []).slice().sort((a, b) => (a[4] || 0) - (b[4] || 0));
      const fallbackLib = resolveSetFallbackLib(setType, setObj);
      const libIds = new Set();
      for (const p of partList) {
        if (setType === "hd" && !HEAD_TYPES.has(p[0])) continue;
        const lid = getPartLibId(p[0], p[1], setType, fallbackLib);
        if (lid) libIds.add(lid);
      }
      const libs = new Map();
      await Promise.all(
        Array.from(libIds).map(async (lid) => {
          try { libs.set(lid, await loadSwf(clientUrl, lid)); } catch {}
        })
      );

      const W = 96;
      const H = 128;
      const padX = (W - 64) / 2;
      const originY = 112;
      const order = DRAW_ORDER[2];
      const byType = new Map();
      for (const p of partList) {
        if (setType === "hd" && !HEAD_TYPES.has(p[0])) continue;
        if (!byType.has(p[0])) byType.set(p[0], []);
        byType.get(p[0]).push(p);
      }

      const h1 = normalizeHex(hex1);
      const h2 = normalizeHex(hex2) || h1;

      const drawPass = async (backView) => {
        const tmp = createCanvas(W, H);
        const tCtx = tmp.getContext("2d");
        tCtx.imageSmoothingEnabled = false;
        let drawn = 0;
        for (const ptype of order) {
          const group = byType.get(ptype);
          if (!group) continue;
          for (const p of group) {
            const [type, pid, colorable, colorindex] = p;
            const lid = getPartLibId(type, pid, setType, fallbackLib);
            const lib = lid ? libs.get(lid) : null;
            if (!lib) continue;
            let asset = null;
            let extraFlip = false;
            if (!backView) {
              asset = (await resolveAsset(lib, `h_std_${type}_${pid}_2_0`)) || (await resolveAsset(lib, `h_std_${type}_${pid}_3_0`));
            } else {
              asset = await resolveAsset(lib, `h_std_${type}_${pid}_6_0`);
              if (!asset) {
                const a0 = await resolveAsset(lib, `h_std_${type}_${pid}_0_0`);
                if (a0) { asset = a0; extraFlip = true; }
              }
              if (!asset) asset = await resolveAsset(lib, `h_std_${type}_${pid}_7_0`);
            }
            if (!asset) continue;
            const tint = colorable && !NO_TINT_TYPES.has(type) ? (colorindex === 2 ? h2 : h1) : null;
            const src = tint ? getTintedCanvas(asset.canvas, tint) : asset.canvas;
            const fh = extraFlip ? !asset.fliph : asset.fliph;
            const dx = fh ? padX + 64 - src.width + asset.ox : padX - asset.ox;
            const dy = originY - asset.oy;
            tCtx.save();
            if (fh) {
              tCtx.translate(dx + src.width, dy);
              tCtx.scale(-1, 1);
              tCtx.drawImage(src, 0, 0);
            } else {
              tCtx.drawImage(src, dx, dy);
            }
            tCtx.restore();
            drawn++;
          }
        }
        if (!drawn) return { canvas: tmp, px: 0 };
        const data = tCtx.getImageData(0, 0, W, H).data;
        let px = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 128) px++;
        return { canvas: tmp, px };
      };

      const front = await drawPass(false);
      let chosen = front;
      if (front.px === 0 || BACK_PREFER_RATIO[setType]) {
        const back = await drawPass(true);
        const ratio = BACK_PREFER_RATIO[setType] || 1.5;
        if (back.px > 0 && (front.px === 0 || (BACK_PREFER_RATIO[setType] && back.px > front.px * ratio))) {
          chosen = back;
        }
      }
      if (!chosen.px) return null;
      const trimmed = trimCanvas(chosen.canvas, 1);
      return { canvas: trimmed.canvas, width: trimmed.width, height: trimmed.height };
    }

    return {
      clientUrl,
      palettes,
      settypes,
      setByTypeAndId,
      getColorHex,
      resolveHanditemSpriteId,
      loadAtlasIndex,
      preloadAtlases,
      getEffectsList,
      getAnimationFrameCount,
      renderFrame,
      renderPartRaw,
      exportPngBlob,
      exportApngBlob,
      exportShowcaseApngBlob,
      createThumbLoader,
    };
  }

  return {
    createEngine,
    parseFigureString,
    stringifyFigure,
    getAnimationFrameCount,
    getGeometryDrawOrder,
    DRAW_ORDER,
  };
})();
