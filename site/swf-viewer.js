"use strict";

/* ============================================================================
 * Yapılandırma Sabitleri (Kolayca değiştirilebilir)
 * ============================================================================ */
const SWF_PROXY_URL = "https://swf-proxy.serhatdenemesi123.workers.dev/?url=";
const HABBO_FURNI_CDN = "https://images.habbo.com/dcr/hof_furni/";
const IDB_NAME = "habbo-swf-thumb-cache";
const IDB_STORE = "thumbnails";
const IDB_VERSION = 7;
const MAX_CONCURRENT_REQUESTS = 8;
const ANIMATION_FPS = 24;

window.SwfViewer = (() => {
  const MAX_SWF_FILE_BYTES = 16 * 1024 * 1024;
  const MAX_INFLATED_SWF_BYTES = 32 * 1024 * 1024;
  const MAX_BINARY_DATA_BYTES = 4 * 1024 * 1024;
  const MAX_TOTAL_PIXELS = 16_000_000;
  const MAX_IMAGE_DIM = 4096;
  const MAX_SPRITES = 2000;
  const MODEL_CACHE_LIMIT = 20;
  const FETCH_TIMEOUT_MS = 12000;

  const textDecoder = new TextDecoder("utf-8");

  /* ------------------------------------------------------------------------
   * URL ve öğe yardımcıları
   * ------------------------------------------------------------------------ */
  function getBaseClassname(classname) {
    return String(classname || "").split("*")[0];
  }

  function getColorId(classname) {
    const str = String(classname || "");
    const idx = str.indexOf("*");
    if (idx === -1) return null;
    const id = str.slice(idx + 1).trim();
    return id || null;
  }

  function buildRawSwfUrl(item) {
    if (!item || !item.classname || item.revision == null || item.revision === "") {
      return null;
    }
    const baseName = getBaseClassname(item.classname);
    if (!baseName) return null;
    return (
      HABBO_FURNI_CDN +
      encodeURIComponent(String(item.revision)) +
      "/" +
      encodeURIComponent(baseName) +
      ".swf"
    );
  }

  function buildSwfUrl(item) {
    const rawUrl = buildRawSwfUrl(item);
    if (!rawUrl) return null;
    return SWF_PROXY_URL + encodeURIComponent(rawUrl);
  }

  function buildIconUrl(item) {
    if (!item || !item.classname || item.revision == null || item.revision === "") {
      return null;
    }
    return (
      HABBO_FURNI_CDN +
      encodeURIComponent(String(item.revision)) +
      "/" +
      encodeURIComponent(String(item.classname).replaceAll("*", "_")) +
      "_icon.png"
    );
  }

  function swfModelKey(item) {
    return `${item.revision}:${getBaseClassname(item.classname)}`;
  }

  function thumbCacheKey(item) {
    return `${item.revision}:${item.classname}`;
  }

  /* ------------------------------------------------------------------------
   * Zlib sıkıştırma açma (pako birincil, DecompressionStream yedek)
   * ------------------------------------------------------------------------ */
  async function inflateBytes(bytes, maxSize) {
    if (!(bytes instanceof Uint8Array)) {
      bytes = new Uint8Array(bytes);
    }
    if (typeof window !== "undefined" && window.pako && typeof window.pako.inflate === "function") {
      const out = window.pako.inflate(bytes);
      if (out.byteLength > maxSize) {
        throw new Error("Açılmış SWF verisi boyut sınırını aştı.");
      }
      return out instanceof Uint8Array ? out : new Uint8Array(out);
    }
    if (typeof DecompressionStream !== "undefined") {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
      const reader = stream.getReader();
      const chunks = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxSize) {
          await reader.cancel();
          throw new Error("Açılmış SWF verisi boyut sınırını aştı.");
        }
        chunks.push(value);
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return merged;
    }
    throw new Error("Zlib açıcı bulunamadı (pako/DecompressionStream).");
  }

  async function deflateBytes(bytes) {
    if (!(bytes instanceof Uint8Array)) {
      bytes = new Uint8Array(bytes);
    }
    if (typeof window !== "undefined" && window.pako && typeof window.pako.deflate === "function") {
      const out = window.pako.deflate(bytes);
      return out instanceof Uint8Array ? out : new Uint8Array(out);
    }
    if (typeof CompressionStream !== "undefined") {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    }
    throw new Error("Zlib sıkıştırıcı bulunamadı (pako/CompressionStream).");
  }

  /* ------------------------------------------------------------------------
   * Bitmap çözme (DefineBitsLossless / DefineBitsLossless2)
   * ------------------------------------------------------------------------ */
  function createCanvas(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function unpremultiply(channel, alpha) {
    if (alpha <= 0) return 0;
    if (alpha >= 255) return channel;
    return Math.min(255, Math.round((channel * 255) / alpha));
  }

  async function decodeBitmap(desc) {
    const { tagType, format, width, height, colorTableSize, data } = desc;
    const isLossless2 = tagType === 36;
    const pixelCount = width * height;

    let expectedMax;
    if (format === 5) {
      expectedMax = pixelCount * 4;
    } else {
      const entrySize = isLossless2 ? 4 : 3;
      const stride = (width + 3) & ~3;
      expectedMax = colorTableSize * entrySize + stride * height;
    }

    const src = await inflateBytes(data, Math.max(expectedMax, 1024));
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext("2d");
    const imageData = ctx.createImageData(width, height);
    const dst = imageData.data;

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
        const rowOffset = paletteBytes + y * stride;
        const dstRowOffset = y * width * 4;
        for (let x = 0; x < width; x++) {
          const idx = src[rowOffset + x];
          if (idx >= colorTableSize) continue;
          const p = idx * entrySize;
          const d = dstRowOffset + x * 4;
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

    ctx.putImageData(imageData, 0, 0);
    return canvas;
  }

  /* ------------------------------------------------------------------------
   * Renk tonlama yardımcısı
   * ------------------------------------------------------------------------ */
  const tintCache = new WeakMap();

  function normalizeHex(hex) {
    if (hex == null) return null;
    let s = String(hex).trim().replace(/^#/, "").toUpperCase();
    if (/^[0-9A-F]{3}$/.test(s)) {
      s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    }
    if (!/^[0-9A-F]{6}$/.test(s)) return null;
    if (s === "FFFFFF") return null;
    return s;
  }

  function getTintedSprite(sprite, hexColor) {
    const hex = normalizeHex(hexColor);
    if (!hex) return sprite;

    let byColor = tintCache.get(sprite);
    if (byColor && byColor.has(hex)) {
      return byColor.get(hex);
    }

    const tr = parseInt(hex.slice(0, 2), 16) / 255;
    const tg = parseInt(hex.slice(2, 4), 16) / 255;
    const tb = parseInt(hex.slice(4, 6), 16) / 255;

    const w = sprite.width;
    const h = sprite.height;
    const tinted = createCanvas(w, h);
    const ctx = tinted.getContext("2d");
    ctx.drawImage(sprite, 0, 0);
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      data[i] = Math.round(data[i] * tr);
      data[i + 1] = Math.round(data[i + 1] * tg);
      data[i + 2] = Math.round(data[i + 2] * tb);
    }
    ctx.putImageData(imgData, 0, 0);

    if (!byColor) {
      byColor = new Map();
      tintCache.set(sprite, byColor);
    }
    byColor.set(hex, tinted);
    return tinted;
  }

  /* ------------------------------------------------------------------------
   * Toplamalı (ink="ADD") siyah arka plan temizleyici (luma-alpha)
   * ------------------------------------------------------------------------ */
  const additiveCache = new WeakMap();

  function getAdditiveSprite(sprite) {
    if (additiveCache.has(sprite)) {
      return additiveCache.get(sprite);
    }
    const w = sprite.width;
    const h = sprite.height;
    const out = createCanvas(w, h);
    const ctx = out.getContext("2d");
    ctx.drawImage(sprite, 0, 0);
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a === 0) continue;
      const sr = (data[i] * a) / 255;
      const sg = (data[i + 1] * a) / 255;
      const sb = (data[i + 2] * a) / 255;
      const maxC = Math.max(sr, sg, sb);
      if (maxC <= 0) {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 0;
      } else {
        data[i] = Math.min(255, Math.round((sr * 255) / maxC));
        data[i + 1] = Math.min(255, Math.round((sg * 255) / maxC));
        data[i + 2] = Math.min(255, Math.round((sb * 255) / maxC));
        data[i + 3] = Math.min(255, Math.round(maxC));
      }
    }
    ctx.putImageData(imgData, 0, 0);
    additiveCache.set(sprite, out);
    return out;
  }

  /* ------------------------------------------------------------------------
   * XML ve SWF ayrıştırıcı
   * ------------------------------------------------------------------------ */
  function numAttr(el, name, fallback = 0) {
    if (!el || !el.hasAttribute(name)) return fallback;
    const raw = el.getAttribute(name);
    if (raw === "" || raw == null) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  }

  function boolAttr(el, name) {
    if (!el || !el.hasAttribute(name)) return false;
    return /^(1|true)$/i.test(String(el.getAttribute(name)).trim());
  }

  function directChildren(el, localTag) {
    if (!el || !el.children) return [];
    const out = [];
    for (let i = 0; i < el.children.length; i++) {
      const child = el.children[i];
      if ((child.localName || child.tagName || "").toLowerCase() === localTag.toLowerCase()) {
        out.push(child);
      }
    }
    return out;
  }

  function byNumericId(list, id) {
    for (let i = 0; i < list.length; i++) {
      if (numAttr(list[i], "id", NaN) === id) return list[i];
    }
    return null;
  }

  function compositeFromInk(ink) {
    switch (String(ink || "").toUpperCase()) {
      case "ADD":
        return "lighter";
      case "SUBTRACT":
      case "DARKEN":
        return "darken";
      case "MULTIPLY":
        return "multiply";
      default:
        return "source-over";
    }
  }

  async function parseSwf(arrayBuffer) {
    if (!arrayBuffer) throw new Error("Boş SWF verisi.");
    const raw = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    if (raw.byteLength < 8 || raw.byteLength > MAX_SWF_FILE_BYTES) {
      throw new Error("Geçersiz SWF dosya boyutu.");
    }

    const signature = textDecoder.decode(raw.subarray(0, 3));
    if (signature !== "CWS" && signature !== "FWS") {
      throw new Error("Desteklenmeyen SWF imzası: " + signature);
    }

    const body =
      signature === "CWS"
        ? await inflateBytes(raw.subarray(8), MAX_INFLATED_SWF_BYTES)
        : raw.subarray(8);

    if (body.byteLength < 9) {
      throw new Error("Eksik SWF gövdesi.");
    }

    const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
    const nbits = body[0] >> 3;
    const rectBytes = Math.ceil((5 + 4 * nbits) / 8);
    let pos = rectBytes + 4; // 2 byte frameRate + 2 byte frameCount

    const symbols = new Map();
    let docClass = null;
    const binaries = new Map();
    const bitmaps = [];

    while (pos + 2 <= body.byteLength) {
      const tagHeader = dv.getUint16(pos, true);
      pos += 2;
      const tagType = tagHeader >> 6;
      let tagLen = tagHeader & 0x3f;
      if (tagLen === 0x3f) {
        if (pos + 4 > body.byteLength) throw new Error("Eksik uzun SWF etiketi.");
        tagLen = dv.getUint32(pos, true);
        pos += 4;
      }
      if (tagType === 0) break;
      const end = pos + tagLen;
      if (end > body.byteLength) throw new Error("Eksik SWF etiket gövdesi.");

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
            if (charId === 0) {
              docClass = name;
            } else {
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
        if (tagLen > 6 && tagLen - 6 <= MAX_BINARY_DATA_BYTES) {
          const charId = dv.getUint16(pos, true);
          binaries.set(charId, body.subarray(pos + 6, end));
        }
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
          if (
            (format === 3 || format === 5) &&
            width > 0 &&
            height > 0 &&
            width <= MAX_IMAGE_DIM &&
            height <= MAX_IMAGE_DIM
          ) {
            bitmaps.push({
              id: charId,
              tagType,
              format,
              width,
              height,
              colorTableSize,
              data: body.subarray(dataStart, end),
            });
          }
        }
      }

      pos = end;
    }

    // DefineBinaryData içindeki XML belgelerini ayrıştır (manifest hariç)
    const parser = new DOMParser();
    const xmlDocs = [];
    for (const bin of binaries.values()) {
      const str = textDecoder.decode(bin).replace(/\0+$/, "").trim();
      if (!str.startsWith("<") || /<!DOCTYPE/i.test(str)) continue;
      const doc = parser.parseFromString(str, "application/xml");
      if (doc.querySelector("parsererror")) continue;
      const rootTag = (doc.documentElement?.localName || doc.documentElement?.tagName || "").toLowerCase();
      if (rootTag === "manifest") continue;
      xmlDocs.push(doc);
    }

    const queryAll = (selector) => {
      const out = [];
      for (const doc of xmlDocs) {
        const nodes = doc.querySelectorAll(selector);
        for (let i = 0; i < nodes.length; i++) out.push(nodes[i]);
      }
      return out;
    };

    const assetEls = queryAll("asset[name]").filter((el) => !el.hasAttribute("mimeType"));
    const visEls = queryAll("visualization[size]").filter((el) => numAttr(el, "size", 0) > 1);
    if (!assetEls.length || !visEls.length || !bitmaps.length) {
      throw new Error("SWF içinde gerekli görsel veya XML tanımları bulunamadı.");
    }

    // Görselleştirme boyutu seç: öncelik 64, yoksa en büyük (>1)
    let chosenVis = visEls.find((el) => numAttr(el, "size", 0) === 64);
    if (!chosenVis) {
      chosenVis = visEls.slice().sort((a, b) => numAttr(b, "size", 0) - numAttr(a, "size", 0))[0];
    }
    const visSize = numAttr(chosenVis, "size", 64);

    // Sembol -> Canvas haritasını oluştur
    const spriteMap = new Map();
    const spriteEntries = [];
    let totalPixels = 0;
    let spriteCount = 0;
    for (const desc of bitmaps) {
      const symNames = symbols.get(desc.id);
      if (!symNames || !symNames.length) continue;
      totalPixels += desc.width * desc.height;
      spriteCount++;
      if (totalPixels > MAX_TOTAL_PIXELS || spriteCount > MAX_SPRITES) {
        throw new Error("SWF görsel bütçesi sınırı aşıldı.");
      }
      const canvas = await decodeBitmap(desc);
      if (!canvas) continue;
      for (let s = 0; s < symNames.length; s++) {
        const symName = symNames[s];
        spriteMap.set(symName, canvas);
        spriteEntries.push([symName, canvas]);
        if (docClass) {
          if (symName.startsWith(docClass + "_") || symName.startsWith(docClass + ".")) {
            const shortKey = symName.slice(docClass.length + 1);
            if (!spriteMap.has(shortKey)) spriteMap.set(shortKey, canvas);
          }
        }
      }
    }

    if (!spriteEntries.length) {
      throw new Error("Çözülebilen bitmap görseli bulunamadı.");
    }

    function findSpriteCanvas(key) {
      if (!key) return null;
      if (spriteMap.has(key)) return spriteMap.get(key);
      for (let i = 0; i < spriteEntries.length; i++) {
        const [symName, canvas] = spriteEntries[i];
        if (symName.endsWith("_" + key) || symName.endsWith("." + key)) {
          spriteMap.set(key, canvas);
          return canvas;
        }
      }
      return null;
    }

    // Asset tanımlarını çöz (source zinciri maks. 4 derinlik)
    const rawAssets = new Map();
    for (const el of assetEls) {
      rawAssets.set(el.getAttribute("name"), el);
    }

    const resolvedAssets = new Map();
    const indexedAssets = new Map();
    const assetKeyRe = /_(\d+)_([a-z]+)_(\d+)_(\d+)$/i;

    for (const [name, el] of rawAssets) {
      let cur = el;
      let sprite = findSpriteCanvas(name);
      let x = cur.hasAttribute("x") ? numAttr(cur, "x", 0) : null;
      let y = cur.hasAttribute("y") ? numAttr(cur, "y", 0) : null;
      const flipH = boolAttr(cur, "flipH");
      const flipV = boolAttr(cur, "flipV");

      let depth = 0;
      while (depth < 4) {
        const sourceName = cur.getAttribute("source");
        if (!sourceName || sourceName === cur.getAttribute("name")) {
          if (!sprite) sprite = findSpriteCanvas(cur.getAttribute("name"));
          break;
        }
        if (!sprite) sprite = findSpriteCanvas(sourceName);
        const target = rawAssets.get(sourceName);
        if (!target) break;
        cur = target;
        if (x === null && cur.hasAttribute("x")) x = numAttr(cur, "x", 0);
        if (y === null && cur.hasAttribute("y")) y = numAttr(cur, "y", 0);
        depth++;
      }

      if (!sprite) continue;
      const info = {
        sprite,
        x: x === null ? 0 : x,
        y: y === null ? 0 : y,
        flipH,
        flipV,
      };
      resolvedAssets.set(name, info);
      const match = name.match(assetKeyRe);
      if (match) {
        const key = `${match[1]}_${match[2].toLowerCase()}_${Number(match[3])}_${Number(match[4])}`;
        indexedAssets.set(key, info);
      }
    }

    if (!indexedAssets.size) {
      throw new Error("Desteklenen asset adlandırması bulunamadı.");
    }

    // Yönler
    const dirEls = [];
    for (const container of directChildren(chosenVis, "directions")) {
      dirEls.push(...directChildren(container, "direction"));
    }
    if (!dirEls.length) {
      dirEls.push(...chosenVis.querySelectorAll("direction"));
    }
    let directions = Array.from(
      new Set(dirEls.map((el) => numAttr(el, "id", NaN)).filter((n) => Number.isFinite(n)))
    ).sort((a, b) => a - b);

    if (!directions.length) {
      const inferred = new Set();
      const prefix = `${visSize}_`;
      for (const k of indexedAssets.keys()) {
        if (!k.startsWith(prefix)) continue;
        const parts = k.split("_");
        if (parts.length >= 4 && parts[1] !== "sd") {
          const d = Number(parts[2]);
          if (Number.isFinite(d)) inferred.add(d);
        }
      }
      directions = Array.from(inferred).sort((a, b) => a - b);
    }
    if (!directions.length) directions = [0];

    // Durumlar (animations)
    const animEls = [];
    for (const container of directChildren(chosenVis, "animations")) {
      animEls.push(...directChildren(container, "animation"));
    }
    if (!animEls.length) {
      animEls.push(...chosenVis.querySelectorAll("animation"));
    }

    const stateMeta = new Map();
    const transitions = [];
    for (const el of animEls) {
      const id = numAttr(el, "id", NaN);
      if (!Number.isFinite(id)) continue;
      const hasTransTo = el.hasAttribute("transitionTo");
      const toVal = hasTransTo ? numAttr(el, "transitionTo", NaN) : NaN;
      const fromVal = el.hasAttribute("transitionFrom") ? numAttr(el, "transitionFrom", NaN) : NaN;
      const isTransition = hasTransTo && Number.isFinite(toVal);
      stateMeta.set(id, {
        isTransition,
        to: isTransition ? toVal : null,
        from: Number.isFinite(fromVal) ? fromVal : null,
        el,
      });
      if (isTransition) {
        transitions.push({
          id,
          to: toVal,
          from: Number.isFinite(fromVal) ? fromVal : null,
        });
      }
    }
    if (!stateMeta.has(0)) {
      stateMeta.set(0, { isTransition: false, to: null, from: null, el: null });
    }
    const states = Array.from(stateMeta.keys())
      .filter((id) => !stateMeta.get(id).isTransition)
      .sort((a, b) => a - b);

    function findTransition(fromState, toState) {
      let generic = null;
      for (let i = 0; i < transitions.length; i++) {
        const t = transitions[i];
        if (t.to !== toState) continue;
        if (t.from === fromState) return t;
        if (t.from === null && !generic) generic = t;
      }
      return generic;
    }

    function hasShadowForDir(dir) {
      return Boolean(indexedAssets.get(`${visSize}_sd_${dir}_0`));
    }

    // Renkler (colors > color > colorLayer)
    const colorsById = new Map();
    const colorContainers = directChildren(chosenVis, "colors");
    const colorEls = colorContainers.length
      ? colorContainers.flatMap((c) => directChildren(c, "color"))
      : Array.from(chosenVis.querySelectorAll("color"));

    for (const colorEl of colorEls) {
      const cId = colorEl.getAttribute("id");
      if (cId == null) continue;
      const layerMap = new Map();
      const colorLayers = directChildren(colorEl, "colorLayer");
      for (const cl of colorLayers) {
        const lId = numAttr(cl, "id", NaN);
        const hex = normalizeHex(cl.getAttribute("color"));
        if (Number.isFinite(lId) && hex) {
          layerMap.set(lId, hex);
        }
      }
      colorsById.set(String(cId), layerMap);
    }

    // Katman temel tanımları
    const layerContainers = directChildren(chosenVis, "layers");
    const baseLayers = layerContainers.length
      ? layerContainers.flatMap((c) => directChildren(c, "layer"))
      : Array.from(chosenVis.querySelectorAll("layers > layer"));
    const layerCount = Math.min(26, Math.max(1, numAttr(chosenVis, "layerCount", baseLayers.length || 1)));

    function resolveLayerColors(colorId, partColors) {
      if (colorId != null && colorsById.has(String(colorId))) {
        return colorsById.get(String(colorId));
      }
      const out = new Map();
      const arr = partColors && Array.isArray(partColors.color) ? partColors.color : null;
      if (arr) {
        for (let i = 0; i < arr.length; i++) {
          const hex = normalizeHex(arr[i]);
          if (hex) out.set(i, hex);
        }
      }
      return out;
    }

    function buildScene(dir, state, colorId, partColors, opts = {}) {
      const includeShadow = opts && opts.includeShadow === false ? false : true;
      const dirEl = byNumericId(dirEls, dir);
      const dirOverrides = dirEl ? directChildren(dirEl, "layer") : [];
      const animEntry = stateMeta.get(state);
      const animLayers = animEntry && animEntry.el ? directChildren(animEntry.el, "animationLayer") : [];
      const layerColors = resolveLayerColors(colorId, partColors);

      const layers = [];
      let nonShadowVisibleCount = 0;

      // Gölge katmanı (sd)
      const sdAsset = includeShadow ? indexedAssets.get(`${visSize}_sd_${dir}_0`) : null;
      if (sdAsset) {
        layers.push({
          index: -1,
          z: -10000,
          alpha: 0.2,
          compositeOp: "source-over",
          repeat: 1,
          isShadow: true,
          frames: [
            {
              sprite: sdAsset.sprite,
              flipH: sdAsset.flipH,
              flipV: sdAsset.flipV,
              x: sdAsset.flipH ? sdAsset.x - sdAsset.sprite.width : -sdAsset.x,
              y: sdAsset.flipV ? sdAsset.y - sdAsset.sprite.height : -sdAsset.y,
            },
          ],
        });
      }

      for (let i = 0; i < layerCount; i++) {
        const letter = String.fromCharCode(97 + i);
        const base = byNumericId(baseLayers, i);
        const over = byNumericId(dirOverrides, i);
        const animLayer = byNumericId(animLayers, i);

        const attr = (key, fallback) => {
          if (over && over.hasAttribute(key)) return numAttr(over, key, fallback);
          if (base && base.hasAttribute(key)) return numAttr(base, key, fallback);
          return fallback;
        };

        const z = attr("z", 0);
        const alpha = Math.max(0, Math.min(255, attr("alpha", 255)));
        const ink =
          (over && over.getAttribute("ink")) || (base && base.getAttribute("ink")) || "";
        const compositeOp = compositeFromInk(ink);
        const tintHex = layerColors.get(i) || null;
        const repeat = Math.max(1, Math.min(120, numAttr(animLayer, "frameRepeat", 1)));

        const seqEl = animLayer ? directChildren(animLayer, "frameSequence")[0] : null;
        const frameEls = seqEl ? directChildren(seqEl, "frame") : [];
        const rawFrames = frameEls.length ? frameEls : [null];

        const frames = rawFrames.map((fEl) => {
          let frameId = 0;
          if (fEl && fEl.hasAttribute("id")) {
            const rawId = String(fEl.getAttribute("id")).trim();
            if (rawId !== "" && !/^\d+$/.test(rawId)) {
              return null; // örn. "Na" / "N/A" -> bu karede gizli
            }
            frameId = rawId === "" ? 0 : Number(rawId);
          }

          const prefix = `${visSize}_${letter}_${dir}_`;
          let asset = indexedAssets.get(prefix + frameId);
          if (!asset && (frameId === 0 || !fEl || !fEl.hasAttribute("id"))) {
            asset = indexedAssets.get(prefix + "0");
          }
          if (!asset) return null;

          let sprite = tintHex ? getTintedSprite(asset.sprite, tintHex) : asset.sprite;
          if (compositeOp === "lighter") {
            sprite = getAdditiveSprite(sprite);
          }
          const fxOff = numAttr(fEl, "x", 0);
          const fyOff = numAttr(fEl, "y", 0);
          let dirOffX = 0;
          let dirOffY = 0;
          if (fEl) {
            const offsets = directChildren(fEl, "offset");
            for (let o = 0; o < offsets.length; o++) {
              if (numAttr(offsets[o], "direction", NaN) === dir) {
                dirOffX = numAttr(offsets[o], "x", 0);
                dirOffY = numAttr(offsets[o], "y", 0);
                break;
              }
            }
          }

          const drawX = (asset.flipH ? asset.x - sprite.width : -asset.x) + fxOff + dirOffX;
          const drawY = (asset.flipV ? asset.y - sprite.height : -asset.y) + fyOff + dirOffY;

          return {
            sprite,
            flipH: asset.flipH,
            flipV: asset.flipV,
            x: drawX,
            y: drawY,
          };
        });

        if (!frames.some(Boolean)) continue;
        nonShadowVisibleCount++;
        layers.push({
          index: i,
          z,
          alpha: alpha / 255,
          compositeOp,
          repeat,
          isShadow: false,
          frames,
        });
      }

      if (!nonShadowVisibleCount) return null;

      layers.sort((a, b) => a.z - b.z || a.index - b.index);

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let hasAnimation = false;
      let duration = 1;

      for (const layer of layers) {
        if (layer.frames.length > 1) hasAnimation = true;
        duration = Math.max(duration, layer.frames.length * layer.repeat);
        for (const f of layer.frames) {
          if (!f) continue;
          if (f.x < minX) minX = f.x;
          if (f.y < minY) minY = f.y;
          if (f.x + f.sprite.width > maxX) maxX = f.x + f.sprite.width;
          if (f.y + f.sprite.height > maxY) maxY = f.y + f.sprite.height;
        }
      }

      const width = maxX - minX;
      const height = maxY - minY;
      if (!(width > 0 && height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) {
        return null;
      }

      return {
        layers,
        bounds: { minX, minY, maxX, maxY, width, height },
        hasAnimation,
        duration,
      };
    }

    function getVisibleStates(dir, colorId, partColors, opts = {}) {
      const out = [];
      for (let i = 0; i < states.length; i++) {
        const s = states[i];
        const sc = buildScene(dir, s, colorId, partColors, opts);
        if (s === 0 && !sc) continue;
        if (sc) out.push(s);
      }
      return out;
    }

    return {
      size: visSize,
      directions,
      states,
      transitions,
      colorsById,
      findTransition,
      hasShadowForDir,
      getVisibleStates,
      buildScene,
    };
  }

  /* ------------------------------------------------------------------------
   * Canvas çizici
   * ------------------------------------------------------------------------ */
  function pickInitialDirection(model, item) {
    const dirs = model.directions;
    const def =
      item && item.defaultdir != null && item.defaultdir !== "" ? Number(item.defaultdir) : NaN;
    if (Number.isFinite(def) && def > 4 && dirs.includes(def)) return def;
    if (dirs.includes(4)) return 4;
    if (dirs.includes(2)) return 2;
    if (dirs.includes(6)) return 6;
    if (Number.isFinite(def) && dirs.includes(def)) return def;
    return dirs[0];
  }

  function pickInitialState(model, dir, colorId, partColors, opts = {}) {
    const candidates =
      typeof model.getVisibleStates === "function"
        ? model.getVisibleStates(dir, colorId, partColors, opts)
        : model.states;
    if (!candidates.length) return null;
    if (candidates.includes(0)) return 0;

    // Görünmez state 0 yerine en fazla dolu katmana sahip ilk durumu seç (örn. disco_c26_lightpole*)
    let bestState = candidates[0];
    let bestLayers = -1;
    for (let i = 0; i < candidates.length; i++) {
      const s = candidates[i];
      const sc = model.buildScene(dir, s, colorId, partColors, opts);
      if (!sc) continue;
      let count = 0;
      for (let j = 0; j < sc.layers.length; j++) {
        if (!sc.layers[j].isShadow) count++;
      }
      if (count > bestLayers) {
        bestLayers = count;
        bestState = s;
      }
    }
    return bestState;
  }

  function renderSceneIntoBounds(scene, frameIndex, unionBounds, pad = 2) {
    const width = Math.max(1, Math.ceil(unionBounds.width) + pad * 2);
    const height = Math.max(1, Math.ceil(unionBounds.height) + pad * 2);
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext("2d");

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = false;

    const ox = -Math.floor(unionBounds.minX) + pad;
    const oy = -Math.floor(unionBounds.minY) + pad;
    ctx.translate(ox, oy);

    for (let i = 0; i < scene.layers.length; i++) {
      const layer = scene.layers[i];
      const f = layer.frames[Math.floor(frameIndex / layer.repeat) % layer.frames.length];
      if (!f) continue;

      ctx.save();
      ctx.globalAlpha = layer.alpha;
      ctx.globalCompositeOperation = layer.compositeOp || "source-over";
      ctx.translate(f.x + (f.flipH ? f.sprite.width : 0), f.y + (f.flipV ? f.sprite.height : 0));
      ctx.scale(f.flipH ? -1 : 1, f.flipV ? -1 : 1);
      ctx.drawImage(f.sprite, 0, 0);
      ctx.restore();
    }

    return { canvas, ctx, width, height };
  }

  function renderSceneCropped(scene, frameIndex, pad = 2) {
    return renderSceneIntoBounds(scene, frameIndex, scene.bounds, pad);
  }

  /* ------------------------------------------------------------------------
   * PNG / Animasyonlu PNG (APNG) dışa aktarıcı
   * ------------------------------------------------------------------------ */
  const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function makePngChunk(type, data) {
    const typeAndData = new Uint8Array(4 + data.length);
    for (let i = 0; i < 4; i++) typeAndData[i] = type.charCodeAt(i);
    typeAndData.set(data, 4);

    const chunk = new Uint8Array(12 + data.length);
    const dv = new DataView(chunk.buffer);
    dv.setUint32(0, data.length, false);
    chunk.set(typeAndData, 4);
    dv.setUint32(8 + data.length, crc32(typeAndData), false);
    return chunk;
  }

  function rgbaToScanlines(rgba, width, height) {
    const rowBytes = width * 4;
    const raw = new Uint8Array((rowBytes + 1) * height);
    for (let y = 0; y < height; y++) {
      const dstOffset = y * (rowBytes + 1);
      raw[dstOffset] = 0; // filter type: None
      const srcOffset = y * rowBytes;
      raw.set(rgba.subarray(srcOffset, srcOffset + rowBytes), dstOffset + 1);
    }
    return raw;
  }

  async function encodeApng(frames, width, height) {
    if (!frames || !frames.length) throw new Error("Dışa aktarılacak kare yok.");
    const isAnimated = frames.length > 1;
    const chunks = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])];

    const ihdr = new Uint8Array(13);
    const ihdrDv = new DataView(ihdr.buffer);
    ihdrDv.setUint32(0, width, false);
    ihdrDv.setUint32(4, height, false);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // color type: RGBA
    ihdr[10] = 0; // compression
    ihdr[11] = 0; // filter
    ihdr[12] = 0; // interlace
    chunks.push(makePngChunk("IHDR", ihdr));

    if (isAnimated) {
      const actl = new Uint8Array(8);
      const actlDv = new DataView(actl.buffer);
      actlDv.setUint32(0, frames.length, false);
      actlDv.setUint32(4, 0, false); // infinite loop
      chunks.push(makePngChunk("acTL", actl));
    }

    let seq = 0;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      const compressed = await deflateBytes(rgbaToScanlines(f.rgba, width, height));

      if (isAnimated) {
        const fctl = new Uint8Array(26);
        const fctlDv = new DataView(fctl.buffer);
        fctlDv.setUint32(0, seq++, false);
        fctlDv.setUint32(4, width, false);
        fctlDv.setUint32(8, height, false);
        fctlDv.setUint32(12, 0, false); // x_offset
        fctlDv.setUint32(16, 0, false); // y_offset
        fctlDv.setUint16(20, Math.min(65535, Math.max(10, Math.round(f.delayMs || 42))), false);
        fctlDv.setUint16(22, 1000, false);
        fctl[24] = 1; // dispose_op: BACKGROUND (clear frame before next)
        fctl[25] = 0; // blend_op: SOURCE
        chunks.push(makePngChunk("fcTL", fctl));
      }

      if (i === 0) {
        chunks.push(makePngChunk("IDAT", compressed));
      } else {
        const fdat = new Uint8Array(4 + compressed.length);
        new DataView(fdat.buffer).setUint32(0, seq++, false);
        fdat.set(compressed, 4);
        chunks.push(makePngChunk("fdAT", fdat));
      }
    }

    chunks.push(makePngChunk("IEND", new Uint8Array(0)));
    return new Blob(chunks, { type: "image/png" });
  }

  function trimCanvasTransparent(canvas, pad = 1) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext("2d");
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;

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

    if (maxX < minX || maxY < minY) {
      return { canvas, ctx, width: w, height: h, cropX: 0, cropY: 0 };
    }

    const cropX = Math.max(0, minX - pad);
    const cropY = Math.max(0, minY - pad);
    const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
    const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);

    if (cropX === 0 && cropY === 0 && cropW === w && cropH === h) {
      return { canvas, ctx, width: w, height: h, cropX: 0, cropY: 0 };
    }

    const out = createCanvas(cropW, cropH);
    const outCtx = out.getContext("2d");
    if (typeof outCtx.putImageData === "function") {
      const cropped = outCtx.createImageData(cropW, cropH);
      for (let y = 0; y < cropH; y++) {
        const srcStart = ((cropY + y) * w + cropX) * 4;
        const dstStart = y * cropW * 4;
        cropped.data.set(data.subarray(srcStart, srcStart + cropW * 4), dstStart);
      }
      outCtx.putImageData(cropped, 0, 0);
    } else {
      outCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
    }
    return { canvas: out, ctx: outCtx, width: cropW, height: cropH, cropX, cropY };
  }

  async function copySceneFrame(scene, frameIndex = 0) {
    if (!scene) throw new Error("Kopyalanacak sahne yok.");
    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.write !== "function" ||
      typeof ClipboardItem === "undefined"
    ) {
      throw new Error("Tarayıcı pano görsel kopyalamayı desteklemiyor.");
    }
    const blobPromise = exportSceneBlob(scene, { animated: false, currentFrame: frameIndex });
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blobPromise })]);
    } catch {
      const blob = await blobPromise;
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    }
  }

  async function exportSceneBlob(scene, options = {}) {
    if (!scene) throw new Error("Dışa aktarılacak sahne yok.");
    const animated = Boolean(options.animated && scene.hasAnimation);
    const currentFrame = Number(options.currentFrame) || 0;

    if (!animated) {
      const raw = renderSceneCropped(scene, currentFrame, 2);
      const { canvas, ctx, width, height } = trimCanvasTransparent(raw.canvas, 1);
      if (typeof canvas.toBlob === "function") {
        const blob = await new Promise((resolve) => {
          try {
            canvas.toBlob((b) => resolve(b || null), "image/png");
          } catch {
            resolve(null);
          }
        });
        if (blob) return blob;
      }
      const rgba = ctx.getImageData(0, 0, width, height).data;
      return encodeApng([{ rgba, delayMs: 100 }], width, height);
    }

    // Ardışık özdeş kareleri tek karede birleştir (maks. 120 benzersiz kare)
    const unique = [];
    let prevSig = null;
    const totalTicks = Math.max(1, scene.duration);
    for (let t = 0; t < totalTicks; t++) {
      let sig = "";
      for (let i = 0; i < scene.layers.length; i++) {
        const layer = scene.layers[i];
        sig += (i ? "," : "") + (Math.floor(t / layer.repeat) % layer.frames.length);
      }
      if (sig === prevSig && unique.length) {
        unique[unique.length - 1].tickCount++;
      } else {
        if (unique.length >= 120) break;
        unique.push({ tick: t, tickCount: 1 });
        prevSig = sig;
      }
    }

    if (unique.length <= 1) {
      return exportSceneBlob(scene, { animated: false, currentFrame });
    }

    const encodedFrames = [];
    let w = 0;
    let h = 0;
    for (let i = 0; i < unique.length; i++) {
      const u = unique[i];
      const rendered = renderSceneCropped(scene, u.tick, 2);
      w = rendered.width;
      h = rendered.height;
      const rgba = new Uint8ClampedArray(rendered.ctx.getImageData(0, 0, w, h).data);
      const delayMs = Math.max(10, Math.round((u.tickCount * 1000) / ANIMATION_FPS));
      encodedFrames.push({ rgba, delayMs });
    }

    return encodeApng(encodedFrames, w, h);
  }

  function drawIsometricGrid(ctx, targetW, targetH, ox, oy, totalScale, lineColor) {
    if (!ctx || !(totalScale > 0) || typeof ctx.beginPath !== "function") return;
    const toTile = (sx, sy) => {
      const wx = (sx - ox) / totalScale;
      const wy = (sy - oy) / totalScale;
      return {
        u: (wx / 32 + wy / 16) / 2,
        v: (wy / 16 - wx / 32) / 2,
      };
    };
    const corners = [
      toTile(0, 0),
      toTile(targetW, 0),
      toTile(0, targetH),
      toTile(targetW, targetH),
    ];
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < corners.length; i++) {
      if (corners[i].u < minU) minU = corners[i].u;
      if (corners[i].u > maxU) maxU = corners[i].u;
      if (corners[i].v < minV) minV = corners[i].v;
      if (corners[i].v > maxV) maxV = corners[i].v;
    }

    const uStart = Math.floor(minU) - 1;
    const uEnd = Math.ceil(maxU) + 1;
    const vStart = Math.floor(minV) - 1;
    const vEnd = Math.ceil(maxV) + 1;

    // Aşırı uzak yakınlaştırmalarda performansı koru
    if (uEnd - uStart > 120 || vEnd - vStart > 120) return;

    const toScreenX = (u, v) => ox + 32 * (u - v) * totalScale;
    const toScreenY = (u, v) => oy + 16 * (u + v) * totalScale;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = lineColor || "#303743";
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let u = uStart; u <= uEnd; u++) {
      const uu = u + 0.5;
      ctx.moveTo(toScreenX(uu, vStart - 0.5), toScreenY(uu, vStart - 0.5));
      ctx.lineTo(toScreenX(uu, vEnd + 0.5), toScreenY(uu, vEnd + 0.5));
    }
    for (let v = vStart; v <= vEnd; v++) {
      const vv = v + 0.5;
      ctx.moveTo(toScreenX(uStart - 0.5, vv), toScreenY(uStart - 0.5, vv));
      ctx.lineTo(toScreenX(uEnd + 0.5, vv), toScreenY(uEnd + 0.5, vv));
    }

    ctx.stroke();
    ctx.restore();
  }

  async function exportTransitionApng(segments) {
    if (!Array.isArray(segments) || !segments.length) {
      throw new Error("Dışa aktarılacak geçiş sahnesi yok.");
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < segments.length; i++) {
      const sc = segments[i] && segments[i].scene;
      if (!sc || !sc.bounds) continue;
      if (sc.bounds.minX < minX) minX = sc.bounds.minX;
      if (sc.bounds.minY < minY) minY = sc.bounds.minY;
      if (sc.bounds.maxX > maxX) maxX = sc.bounds.maxX;
      if (sc.bounds.maxY > maxY) maxY = sc.bounds.maxY;
    }
    const width = maxX - minX;
    const height = maxY - minY;
    if (!(width > 0 && height > 0)) {
      throw new Error("Geçersiz geçiş sahne boyutu.");
    }
    const unionBounds = { minX, minY, maxX, maxY, width, height };
    const encodedFrames = [];
    let outW = 0;
    let outH = 0;

    for (let s = 0; s < segments.length && encodedFrames.length < 160; s++) {
      const seg = segments[s];
      if (!seg || !seg.scene) continue;
      const sc = seg.scene;

      if (seg.mode === "hold") {
        const rendered = renderSceneIntoBounds(sc, 0, unionBounds, 2);
        outW = rendered.width;
        outH = rendered.height;
        const rgba = new Uint8ClampedArray(rendered.ctx.getImageData(0, 0, outW, outH).data);
        encodedFrames.push({ rgba, delayMs: Math.max(40, Math.round(seg.holdMs || 400)) });
      } else {
        const unique = [];
        let prevSig = null;
        const totalTicks = Math.max(1, sc.duration);
        for (let t = 0; t < totalTicks; t++) {
          let sig = "";
          for (let i = 0; i < sc.layers.length; i++) {
            const layer = sc.layers[i];
            sig += (i ? "," : "") + (Math.floor(t / layer.repeat) % layer.frames.length);
          }
          if (sig === prevSig && unique.length) {
            unique[unique.length - 1].tickCount++;
          } else {
            if (encodedFrames.length + unique.length >= 160) break;
            unique.push({ tick: t, tickCount: 1 });
            prevSig = sig;
          }
        }
        for (let i = 0; i < unique.length; i++) {
          const u = unique[i];
          const rendered = renderSceneIntoBounds(sc, u.tick, unionBounds, 2);
          outW = rendered.width;
          outH = rendered.height;
          const rgba = new Uint8ClampedArray(rendered.ctx.getImageData(0, 0, outW, outH).data);
          const delayMs = Math.max(10, Math.round((u.tickCount * 1000) / ANIMATION_FPS));
          encodedFrames.push({ rgba, delayMs });
        }
      }
    }

    return encodeApng(encodedFrames, outW, outH);
  }

  function renderSceneFrame(
    ctx,
    scene,
    frameIndex,
    cssW,
    cssH,
    dpr = 1,
    pad = 12,
    allowUpscale = true,
    showGrid = false,
    viewOpts = null
  ) {
    if (!ctx || !scene || !(cssW > 0) || !(cssH > 0)) return { scale: 1 };
    const canvas = ctx.canvas;
    const targetW = Math.max(1, Math.round(cssW * dpr));
    const targetH = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = false;

    const frameBounds = (viewOpts && viewOpts.anchorBounds) || scene.bounds;
    const availW = Math.max(1, cssW - pad * 2);
    const availH = Math.max(1, cssH - pad * 2);
    const fit = Math.min(availW / frameBounds.width, availH / frameBounds.height);

    let scale;
    if (viewOpts && typeof viewOpts.zoom === "number" && viewOpts.zoom > 0) {
      scale = viewOpts.zoom;
    } else if (allowUpscale) {
      scale = fit >= 2 ? 2 : fit >= 1 ? 1 : Math.max(0.2, fit);
    } else {
      scale = fit >= 1 ? 1 : Math.max(0.15, fit);
    }

    const totalScale = scale * dpr;
    const cx = (frameBounds.minX + frameBounds.maxX) / 2;
    const cy = (frameBounds.minY + frameBounds.maxY) / 2;
    const panX = viewOpts ? Number(viewOpts.panX) || 0 : 0;
    const panY = viewOpts ? Number(viewOpts.panY) || 0 : 0;
    const ox = Math.round(targetW / 2 - cx * totalScale + panX * dpr);
    const oy = Math.round(targetH / 2 - cy * totalScale + panY * dpr);

    if (showGrid) {
      let lineColor = "#303743";
      try {
        const cssLine = getComputedStyle(document.documentElement).getPropertyValue("--line").trim();
        if (cssLine) lineColor = cssLine;
      } catch {
        // ignore
      }
      drawIsometricGrid(ctx, targetW, targetH, ox, oy, totalScale, lineColor);
    }

    ctx.translate(ox, oy);
    ctx.scale(totalScale, totalScale);

    for (let i = 0; i < scene.layers.length; i++) {
      const layer = scene.layers[i];
      const f = layer.frames[Math.floor(frameIndex / layer.repeat) % layer.frames.length];
      if (!f) continue;

      ctx.save();
      ctx.globalAlpha = layer.alpha;
      ctx.globalCompositeOperation = layer.compositeOp || "source-over";
      ctx.translate(f.x + (f.flipH ? f.sprite.width : 0), f.y + (f.flipV ? f.sprite.height : 0));
      ctx.scale(f.flipH ? -1 : 1, f.flipV ? -1 : 1);
      ctx.drawImage(f.sprite, 0, 0);
      ctx.restore();
    }

    return { scale };
  }

  /* ------------------------------------------------------------------------
   * Ağ isteği, tekilleştirme (dedup), LRU önbellek ve eşzamanlılık sınırı
   * ------------------------------------------------------------------------ */
  const modelCache = new Map();
  const inflight = new Map();
  const failedSwfs = new Set();
  let proxyUnavailable = false;

  function touchLru(key, value) {
    if (modelCache.has(key)) modelCache.delete(key);
    modelCache.set(key, value);
    if (modelCache.size > MODEL_CACHE_LIMIT) {
      const oldestKey = modelCache.keys().next().value;
      modelCache.delete(oldestKey);
    }
  }

  async function fetchAndParseUrl(url, callerSignal) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
    const onCallerAbort = () => ac.abort();
    if (callerSignal) {
      if (callerSignal.aborted) {
        clearTimeout(timer);
        throw new DOMException("Aborted", "AbortError");
      }
      callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }

    try {
      const res = await fetch(url, { signal: ac.signal, mode: "cors", credentials: "omit" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const buf = await res.arrayBuffer();
      const head = buf.byteLength >= 3 ? textDecoder.decode(new Uint8Array(buf, 0, 3)) : "";
      if (head !== "CWS" && head !== "FWS") {
        throw new Error("Geçersiz SWF yanıtı.");
      }
      return await parseSwf(buf);
    } finally {
      clearTimeout(timer);
      if (callerSignal) callerSignal.removeEventListener("abort", onCallerAbort);
    }
  }

  async function doFetchSwf(item, key, callerSignal) {
    const rawUrl = buildRawSwfUrl(item);
    const proxyUrl = buildSwfUrl(item);
    if (!rawUrl) throw new Error("Geçersiz SWF bağlantısı.");

    const candidates = SWF_PROXY_URL && !proxyUnavailable ? [proxyUrl, rawUrl] : [rawUrl];
    let lastError = null;

    for (const url of candidates) {
      if (callerSignal && callerSignal.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      try {
        const model = await fetchAndParseUrl(url, callerSignal);
        touchLru(key, model);
        return model;
      } catch (err) {
        lastError = err;
        if (callerSignal && callerSignal.aborted) {
          throw err;
        }
        if (url === proxyUrl && candidates.length > 1) {
          proxyUnavailable = true;
        }
      }
    }

    if (!(callerSignal && callerSignal.aborted)) {
      failedSwfs.add(key);
    }
    throw lastError || new Error("SWF yüklenemedi.");
  }

  function fetchSwfModel(item, options = {}) {
    const key = swfModelKey(item);
    if (modelCache.has(key)) {
      const model = modelCache.get(key);
      touchLru(key, model);
      return Promise.resolve(model);
    }
    if (failedSwfs.has(key)) {
      return Promise.reject(new Error("SWF daha önce yüklenemedi."));
    }
    if (inflight.has(key)) {
      return inflight.get(key);
    }
    const promise = doFetchSwf(item, key, options.signal).finally(() => {
      inflight.delete(key);
    });
    inflight.set(key, promise);
    return promise;
  }

  /* ------------------------------------------------------------------------
   * IndexedDB küçük görsel önbelleği
   * ------------------------------------------------------------------------ */
  const ThumbCache = (() => {
    let dbPromise = null;

    function openDb() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise((resolve) => {
        let settled = false;
        let timer = 0;
        const finish = (db) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          resolve(db);
        };
        try {
          if (typeof indexedDB === "undefined" || !indexedDB) {
            finish(null);
            return;
          }
          timer = setTimeout(() => finish(null), 3000);
          const req = indexedDB.open(IDB_NAME, IDB_VERSION);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(IDB_STORE)) {
              db.createObjectStore(IDB_STORE, { keyPath: "key" });
            } else if (req.transaction) {
              req.transaction.objectStore(IDB_STORE).clear();
            }
          };
          req.onblocked = () => finish(null);
          req.onsuccess = () => {
            const db = req.result;
            db.onversionchange = () => {
              try {
                db.close();
              } catch {
                // ignore
              }
              dbPromise = null;
            };
            finish(db);
          };
          req.onerror = () => finish(null);
        } catch {
          finish(null);
        }
      });
      return dbPromise;
    }

    async function get(key) {
      try {
        const db = await openDb();
        if (!db) return null;
        return await new Promise((resolve) => {
          try {
            const tx = db.transaction(IDB_STORE, "readonly");
            const req = tx.objectStore(IDB_STORE).get(key);
            req.onsuccess = () => {
              const rec = req.result;
              if (!rec || !rec.blob) return resolve(null);
              resolve({ blob: rec.blob, dx: Number(rec.dx) || 0, dy: Number(rec.dy) || 0 });
            };
            req.onerror = () => resolve(null);
          } catch {
            resolve(null);
          }
        });
      } catch {
        return null;
      }
    }

    async function set(key, entry) {
      if (!entry) return;
      const blob = entry.blob || entry;
      const dx = Number(entry.dx) || 0;
      const dy = Number(entry.dy) || 0;
      try {
        const db = await openDb();
        if (!db) return;
        await new Promise((resolve) => {
          try {
            const tx = db.transaction(IDB_STORE, "readwrite");
            tx.objectStore(IDB_STORE).put({ key, blob, dx, dy, ts: Date.now() });
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch {
            resolve();
          }
        });
      } catch {
        // Sessizce yoksay
      }
    }

    async function getMany(keys) {
      const result = new Map();
      if (!Array.isArray(keys) || !keys.length) return result;
      try {
        const db = await openDb();
        if (!db) return result;
        await new Promise((resolve) => {
          let remaining = keys.length;
          const done = () => {
            remaining--;
            if (remaining <= 0) resolve();
          };
          try {
            const tx = db.transaction(IDB_STORE, "readonly");
            const store = tx.objectStore(IDB_STORE);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
            tx.onabort = () => resolve();
            for (let i = 0; i < keys.length; i++) {
              const key = keys[i];
              try {
                const req = store.get(key);
                req.onsuccess = () => {
                  const rec = req.result;
                  if (rec && rec.blob) {
                    result.set(key, {
                      blob: rec.blob,
                      dx: Number(rec.dx) || 0,
                      dy: Number(rec.dy) || 0,
                    });
                  }
                  done();
                };
                req.onerror = done;
              } catch {
                done();
              }
            }
          } catch {
            resolve();
          }
        });
      } catch {
        // Sessizce boş dön
      }
      return result;
    }

    return { get, getMany, set };
  })();

  function renderStaticThumbBlob(model, item) {
    const colorId = getColorId(item.classname);
    const preferredDir = pickInitialDirection(model, item);
    const dirOrder = [
      preferredDir,
      ...model.directions.filter((d) => d !== preferredDir),
    ];
    const thumbOpts = { includeShadow: false };

    let scene = null;
    for (let i = 0; i < dirOrder.length; i++) {
      const dir = dirOrder[i];
      const initState = pickInitialState(model, dir, colorId, item.partcolors, thumbOpts);
      if (initState == null) continue;
      scene = model.buildScene(dir, initState, colorId, item.partcolors, thumbOpts);
      if (scene) break;
    }
    if (!scene) return Promise.resolve(null);

    const raw = renderSceneCropped(scene, 0, 1);
    const rawOx = -Math.floor(scene.bounds.minX) + 1;
    const rawOy = -Math.floor(scene.bounds.minY) + 1;
    const trimmed = trimCanvasTransparent(raw.canvas, 1);
    const originX = rawOx - trimmed.cropX;
    const originY = rawOy - trimmed.cropY;
    const dx = Math.round(originX - trimmed.width / 2);
    const dy = Math.round(originY - trimmed.height / 2);

    return new Promise((resolve) => {
      try {
        trimmed.canvas.toBlob(
          (blob) =>
            resolve(blob ? { blob, dx, dy, width: trimmed.width, height: trimmed.height } : null),
          "image/png"
        );
      } catch {
        resolve(null);
      }
    });
  }

  function prefetchSwf(item) {
    if (!item || !buildSwfUrl(item)) return;
    fetchSwfModel(item, { priority: "low" }).catch(() => {});
  }

  /* ------------------------------------------------------------------------
   * Detay Popup'ı (Etkileşimli Canvas + Geçişler + Zoom/Pan + Gölge + Kontroller)
   * ------------------------------------------------------------------------ */
  const ICON_ROTATE =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>';
  const ICON_PLAY =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M7 5v14l11-7z"/></svg>';
  const ICON_PAUSE =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect class="fill" x="6" y="5" width="4" height="14" rx="1"/><rect class="fill" x="14" y="5" width="4" height="14" rx="1"/></svg>';
  const ICON_DOWNLOAD =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 19h16"/></svg>';
  const ICON_COPY =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
  const ICON_CHECK =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7"/></svg>';
  const ICON_SHADOW =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 20 8.5 12 13 4 8.5Z"/><path class="fill" opacity=".38" d="M12 14.5 20 18 12 21.5 4 18Z"/></svg>';
  const ICON_PREV =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';
  const ICON_NEXT =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

  function setBtnAttr(btn, name, value) {
    if (btn && typeof btn.setAttribute === "function") {
      btn.setAttribute(name, value);
    }
  }

  function mountDetail(elements, item, options = {}) {
    const {
      canvas,
      rotateBtn,
      stateBtn,
      statesWrap,
      transBadge,
      animBtn,
      shadowBtn,
      zoomWrap,
      copyBtn,
      downloadBtn,
      dlMenu,
      contextMenu,
      metaEl,
    } = elements || {};
    const { onReady, onFallback } = options;

    let destroyed = false;
    let rafId = 0;
    let copyTimer = 0;
    let resizeObs = null;
    let docCloseFn = null;
    let docKeyFn = null;
    let winBlurFn = null;
    const ac = new AbortController();

    function hideMenu() {
      if (contextMenu && contextMenu.menu) {
        contextMenu.menu.hidden = true;
      }
      if (dlMenu) {
        dlMenu.hidden = true;
      }
    }

    function cleanup() {
      destroyed = true;
      ac.abort();
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (copyTimer) {
        clearTimeout(copyTimer);
        copyTimer = 0;
      }
      if (resizeObs) {
        resizeObs.disconnect();
        resizeObs = null;
      }
      if (docCloseFn && typeof document !== "undefined" && document.removeEventListener) {
        document.removeEventListener("pointerdown", docCloseFn);
        document.removeEventListener("click", docCloseFn);
      }
      if (docKeyFn && typeof document !== "undefined" && document.removeEventListener) {
        document.removeEventListener("keydown", docKeyFn);
      }
      if (winBlurFn && typeof window !== "undefined" && window.removeEventListener) {
        window.removeEventListener("blur", winBlurFn);
      }
      hideMenu();
      if (canvas) {
        canvas.oncontextmenu = null;
        canvas.ondblclick = null;
        canvas.onpointerdown = null;
        canvas.onpointermove = null;
        canvas.onpointerup = null;
        canvas.onpointercancel = null;
        canvas.onwheel = null;
        canvas.classList?.remove("dragging");
      }
      if (rotateBtn) rotateBtn.onclick = null;
      if (stateBtn) stateBtn.onclick = null;
      if (animBtn) animBtn.onclick = null;
      if (shadowBtn) shadowBtn.onclick = null;
      if (copyBtn) copyBtn.onclick = null;
      if (downloadBtn) downloadBtn.onclick = null;
      if (contextMenu) {
        if (contextMenu.copyItem) contextMenu.copyItem.onclick = null;
        if (contextMenu.downloadItem) contextMenu.downloadItem.onclick = null;
      }
      if (statesWrap && typeof statesWrap.replaceChildren === "function") {
        statesWrap.replaceChildren();
      }
      if (dlMenu && typeof dlMenu.replaceChildren === "function") {
        dlMenu.replaceChildren();
      }
    }

    if (!canvas || !buildSwfUrl(item)) {
      if (typeof onFallback === "function") onFallback();
      return { destroy: cleanup };
    }

    const ctx = canvas.getContext("2d");
    const colorId = getColorId(item.classname);

    (async () => {
      try {
        const model = await fetchSwfModel(item, { priority: "high", signal: ac.signal });
        if (destroyed) return;

        const directions = model.directions;
        let dirIdx = Math.max(0, directions.indexOf(pickInitialDirection(model, item)));
        let showShadow = true;
        let visibleStates = [];
        let animatedStates = new Set();
        let dirBounds = null;
        let stateIdx = 0;
        let activeTransition = null;
        let zoomMode = "fit";
        let lastScale = 1;
        let panX = 0;
        let panY = 0;
        let dragState = null;
        let justDragged = false;
        let frame = 0;
        let playing = false;
        let exporting = false;
        let lastTick = 0;
        let scene = null;
        const stateButtons = [];
        let compactStatesMode = false;
        let stateSelectEl = null;
        let stateCountEl = null;

        function findSelfTransition(stateId) {
          const dir = directions[dirIdx];
          const opts = { includeShadow: showShadow };
          const isPlayableTrans = (t) => {
            if (!t) return false;
            const sc = model.buildScene(dir, t.id, colorId, item.partcolors, opts);
            return Boolean(sc && sc.hasAnimation);
          };
          if (typeof model.findTransition === "function") {
            const t = model.findTransition(stateId, stateId);
            if (t && (t.from === stateId || visibleStates.length === 1) && isPlayableTrans(t)) {
              return t;
            }
          }
          if (visibleStates.length === 1 && Array.isArray(model.transitions)) {
            for (let i = 0; i < model.transitions.length; i++) {
              const t = model.transitions[i];
              if (isPlayableTrans(t)) return t;
            }
          }
          return null;
        }

        function getTransitionPairs() {
          const pairs = [];
          const seen = new Set();
          const dir = directions[dirIdx];
          const opts = { includeShadow: showShadow };
          const list = Array.isArray(model.transitions)
            ? model.transitions.slice().sort((a, b) => a.to - b.to || a.id - b.id)
            : [];

          for (let i = 0; i < list.length; i++) {
            const t = list[i];
            const sc = model.buildScene(dir, t.id, colorId, item.partcolors, opts);
            if (!sc || !sc.hasAnimation) continue;

            let from = null;
            let to = t.to;
            if (t.from != null) {
              if (!visibleStates.includes(t.from) || !visibleStates.includes(t.to)) continue;
              from = t.from;
            } else {
              const toIdx = visibleStates.indexOf(t.to);
              if (toIdx === -1) continue;
              if (visibleStates.length === 1) {
                from = t.to;
              } else if (toIdx > 0) {
                from = visibleStates[toIdx - 1];
              } else {
                from = visibleStates[visibleStates.length - 1];
              }
            }

            const key = `${from}->${to}`;
            if (seen.has(key)) continue;
            seen.add(key);
            pairs.push({ from, to, transId: t.id });
          }

          if (pairs.length === 0 && visibleStates.length === 1) {
            const s = visibleStates[0];
            const selfT = findSelfTransition(s);
            if (selfT) {
              pairs.push({ from: s, to: s, transId: selfT.id });
            }
          }

          pairs.sort((a, b) => a.from - b.from || a.to - b.to);
          return pairs;
        }

        function computeDirBounds() {
          const dir = directions[dirIdx];
          const opts = { includeShadow: showShadow };
          animatedStates = new Set();
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          const expand = (sc) => {
            if (!sc || !sc.bounds) return;
            if (sc.bounds.minX < minX) minX = sc.bounds.minX;
            if (sc.bounds.minY < minY) minY = sc.bounds.minY;
            if (sc.bounds.maxX > maxX) maxX = sc.bounds.maxX;
            if (sc.bounds.maxY > maxY) maxY = sc.bounds.maxY;
          };
          for (let i = 0; i < visibleStates.length; i++) {
            const sc = model.buildScene(dir, visibleStates[i], colorId, item.partcolors, opts);
            if (sc && sc.hasAnimation) animatedStates.add(visibleStates[i]);
            expand(sc);
          }
          const pairs = getTransitionPairs();
          for (let i = 0; i < pairs.length; i++) {
            expand(model.buildScene(dir, pairs[i].transId, colorId, item.partcolors, opts));
          }
          const width = maxX - minX;
          const height = maxY - minY;
          return width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height)
            ? { minX, minY, maxX, maxY, width, height }
            : null;
        }

        function refreshVisibleStates(preferredState) {
          const dir = directions[dirIdx];
          const opts = { includeShadow: showShadow };
          const list =
            typeof model.getVisibleStates === "function"
              ? model.getVisibleStates(dir, colorId, item.partcolors, opts)
              : model.states.slice();
          visibleStates = list;
          if (!visibleStates.length) {
            animatedStates.clear();
            dirBounds = null;
            return false;
          }

          if (preferredState != null && visibleStates.includes(preferredState)) {
            stateIdx = visibleStates.indexOf(preferredState);
          } else {
            const init = pickInitialState(model, dir, colorId, item.partcolors, opts);
            stateIdx = Math.max(0, visibleStates.indexOf(init));
          }
          dirBounds = computeDirBounds();
          return true;
        }

        function shouldUseCompactStates() {
          const barWidth =
            (statesWrap && statesWrap.parentElement && statesWrap.parentElement.clientWidth) ||
            (canvas && canvas.clientWidth) ||
            640;
          return visibleStates.length > 19 || (visibleStates.length > 6 && barWidth < 540);
        }

        function syncStatePill() {
          if (!statesWrap) return;
          if (compactStatesMode) {
            if (stateSelectEl) {
              stateSelectEl.value = String(stateIdx);
              if (stateSelectEl.dataset) {
                stateSelectEl.dataset.anim = animatedStates.has(visibleStates[stateIdx]) ? "1" : "0";
              }
            }
            if (stateCountEl) {
              stateCountEl.textContent = `${stateIdx + 1}/${visibleStates.length}`;
            }
            return;
          }
          const activeBtn = stateButtons[stateIdx];
          for (let i = 0; i < stateButtons.length; i++) {
            const btn = stateButtons[i];
            setBtnAttr(btn, "aria-pressed", String(i === stateIdx));
          }
          if (activeBtn && statesWrap.style && typeof statesWrap.style.setProperty === "function") {
            const left = activeBtn.offsetLeft || 0;
            const width = activeBtn.offsetWidth || 0;
            statesWrap.style.setProperty("--pill-x", left + "px");
            statesWrap.style.setProperty("--pill-w", width + "px");
          }
        }

        function buildStatePill() {
          if (!statesWrap || typeof statesWrap.replaceChildren !== "function") return;
          compactStatesMode = shouldUseCompactStates();
          const canTriggerSingle =
            visibleStates.length === 1 && Boolean(findSelfTransition(visibleStates[0]));
          statesWrap.replaceChildren();
          stateButtons.length = 0;
          stateSelectEl = null;
          stateCountEl = null;
          if (statesWrap.dataset) {
            statesWrap.dataset.compact = compactStatesMode ? "1" : "0";
            statesWrap.dataset.single =
              visibleStates.length <= 1 && !canTriggerSingle ? "1" : "0";
          }
          if (compactStatesMode) {
            const prevBtn = document.createElement("button");
            prevBtn.type = "button";
            prevBtn.className = "state-step";
            prevBtn.innerHTML = ICON_PREV;
            prevBtn.title = "Önceki durum";
            setBtnAttr(prevBtn, "aria-label", "Önceki durum");
            prevBtn.disabled = visibleStates.length <= 1;
            prevBtn.onclick = () => {
              if (visibleStates.length <= 1) return;
              switchToState((stateIdx - 1 + visibleStates.length) % visibleStates.length);
            };

            const wrap = document.createElement("span");
            wrap.className = "state-select-wrap";

            const sel = document.createElement("select");
            sel.className = "state-select";
            setBtnAttr(sel, "aria-label", "Durum seç");
            sel.disabled = visibleStates.length <= 1;
            for (let i = 0; i < visibleStates.length; i++) {
              const s = visibleStates[i];
              const opt = document.createElement("option");
              opt.value = String(i);
              opt.textContent = animatedStates.has(s) ? `Durum ${s} ▶` : `Durum ${s}`;
              sel.append(opt);
            }
            sel.onchange = () => {
              if (visibleStates.length <= 1) return;
              switchToState(Number(sel.value));
            };
            stateSelectEl = sel;

            const cnt = document.createElement("span");
            cnt.className = "state-count";
            stateCountEl = cnt;

            wrap.append(sel, cnt);

            const nextBtn = document.createElement("button");
            nextBtn.type = "button";
            nextBtn.className = "state-step";
            nextBtn.innerHTML = ICON_NEXT;
            nextBtn.title = "Sonraki durum";
            setBtnAttr(nextBtn, "aria-label", "Sonraki durum");
            nextBtn.disabled = visibleStates.length <= 1;
            nextBtn.onclick = () => {
              if (visibleStates.length <= 1) return;
              switchToState((stateIdx + 1) % visibleStates.length);
            };

            statesWrap.append(prevBtn, wrap, nextBtn);
            syncStatePill();
            return;
          }
          for (let i = 0; i < visibleStates.length; i++) {
            const s = visibleStates[i];
            const isAnim = animatedStates.has(s);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.textContent = String(s);
            if (btn.dataset) {
              btn.dataset.state = String(s);
              if (isAnim) btn.dataset.anim = "1";
            }
            btn.title = canTriggerSingle
              ? `Durum ${s} (Geçiş animasyonunu oynat)`
              : isAnim
                ? `Durum ${s} (Animasyonlu)`
                : `Durum ${s}`;
            btn.disabled = visibleStates.length <= 1 && !canTriggerSingle;
            setBtnAttr(btn, "aria-pressed", String(i === stateIdx));
            btn.onclick = () => {
              if (visibleStates.length > 1) switchToState(i);
              else if (canTriggerSingle) switchToState(i, { allowSame: true });
            };
            statesWrap.append(btn);
            stateButtons.push(btn);
          }
          syncStatePill();
        }

        function syncZoomButtons() {
          if (!zoomWrap || typeof zoomWrap.querySelectorAll !== "function") return;
          const btns = zoomWrap.querySelectorAll("[data-zoom]");
          for (let i = 0; i < btns.length; i++) {
            const b = btns[i];
            const val = b.dataset ? b.dataset.zoom : "";
            const isMatch =
              zoomMode === "fit" ? val === "fit" : String(zoomMode) === String(val);
            setBtnAttr(b, "aria-pressed", String(isMatch));
          }
        }

        function syncShadowButton() {
          if (!shadowBtn) return;
          const hasSd =
            typeof model.hasShadowForDir === "function"
              ? model.hasShadowForDir(directions[dirIdx])
              : false;
          shadowBtn.disabled = !hasSd;
          const active = hasSd && showShadow;
          const label = !hasSd
            ? "Gölge katmanı yok"
            : active
              ? "Gölgeyi gizle"
              : "Gölgeyi göster";
          if (shadowBtn.dataset && shadowBtn.dataset.iconOnly === "1") {
            shadowBtn.innerHTML = ICON_SHADOW;
          } else {
            shadowBtn.textContent = active ? "Gölge: Açık" : "Gölge: Kapalı";
          }
          shadowBtn.title = label;
          setBtnAttr(shadowBtn, "aria-label", label);
          setBtnAttr(shadowBtn, "aria-pressed", String(active));
        }

        function updateDownloadLabel() {
          if (!downloadBtn || exporting) return;
          const hasPairs = getTransitionPairs().length > 0;
          const isAnimExport = Boolean(playing && scene && scene.hasAnimation);
          const label = isAnimExport ? "APNG" : "PNG";
          const title = hasPairs
            ? "İndirme seçeneklerini aç"
            : isAnimExport
              ? "Animasyonlu PNG indir"
              : "Statik PNG indir";
          if (downloadBtn.dataset && downloadBtn.dataset.iconLabel === "1") {
            downloadBtn.innerHTML = `${ICON_DOWNLOAD}<span>${label}</span>`;
          } else {
            downloadBtn.textContent = `İndir (${label})`;
          }
          downloadBtn.title = title;
          setBtnAttr(downloadBtn, "aria-label", title);
        }

        function updateControls() {
          if (rotateBtn) {
            const dirLabel = `Yön Döndür (${directions[dirIdx]})`;
            if (rotateBtn.dataset && rotateBtn.dataset.iconOnly === "1") {
              rotateBtn.innerHTML = ICON_ROTATE;
              rotateBtn.title = dirLabel;
              setBtnAttr(rotateBtn, "aria-label", dirLabel);
            } else {
              rotateBtn.textContent = dirLabel;
            }
            rotateBtn.disabled = directions.length < 2;
          }
          if (stateBtn) {
            const canSingle =
              visibleStates.length === 1 && Boolean(findSelfTransition(visibleStates[0]));
            stateBtn.textContent = `Durum: ${visibleStates[stateIdx]}`;
            stateBtn.disabled = visibleStates.length < 2 && !canSingle;
          }
          if (transBadge) {
            transBadge.hidden = getTransitionPairs().length === 0;
          }
          syncStatePill();
          syncShadowButton();
          syncZoomButtons();
          if (animBtn) {
            const hasAnim = Boolean(scene && scene.hasAnimation);
            const active = hasAnim && playing;
            const animLabel = active ? "Durdur" : "Oynat";
            animBtn.disabled = !hasAnim;
            if (animBtn.dataset && animBtn.dataset.iconOnly === "1") {
              animBtn.innerHTML = active ? ICON_PAUSE : ICON_PLAY;
              animBtn.title = animLabel;
              setBtnAttr(animBtn, "aria-label", animLabel);
            } else {
              animBtn.textContent = animLabel;
            }
            setBtnAttr(animBtn, "aria-pressed", String(active));
          }
          if (metaEl) {
            if (activeTransition) {
              metaEl.textContent =
                activeTransition.from === activeTransition.to
                  ? `dir ${directions[dirIdx]} · ${activeTransition.from} → ${activeTransition.id} → ${activeTransition.to}`
                  : `dir ${directions[dirIdx]} · ${activeTransition.from} → ${activeTransition.to}`;
            } else {
              metaEl.textContent = `dir ${directions[dirIdx]} · state ${visibleStates[stateIdx]}`;
            }
          }
          updateDownloadLabel();
        }

        function drawCurrent() {
          if (destroyed || !scene) return;
          const rect = canvas.getBoundingClientRect();
          const cssW = rect.width || canvas.clientWidth || 320;
          const cssH = rect.height || canvas.clientHeight || 200;
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          const result = renderSceneFrame(
            ctx,
            scene,
            frame,
            cssW,
            cssH,
            dpr,
            16,
            true,
            true,
            { zoom: zoomMode, panX, panY, anchorBounds: dirBounds }
          );
          if (result && result.scale) lastScale = result.scale;
        }

        function stopLoop() {
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
        }

        function startLoop() {
          stopLoop();
          if (!playing || !scene || !scene.hasAnimation || destroyed) return;
          lastTick = performance.now();
          let accMs = 0;
          const stepMs = 1000 / ANIMATION_FPS;
          const tick = (now) => {
            if (destroyed || !playing || !scene || !scene.hasAnimation) {
              rafId = 0;
              return;
            }
            const delta = Math.max(0, Math.min(250, now - lastTick));
            lastTick = now;
            accMs += delta;
            if (accMs >= stepMs) {
              const steps = Math.floor(accMs / stepMs);
              accMs -= steps * stepMs;
              if (activeTransition && frame + steps >= scene.duration) {
                activeTransition = null;
                rebuildScene(true);
                return;
              }
              frame = (frame + steps) % scene.duration;
              drawCurrent();
            }
            rafId = requestAnimationFrame(tick);
          };
          rafId = requestAnimationFrame(tick);
        }

        function rebuildScene(autoPlayIfAnimated) {
          const dir = directions[dirIdx];
          const stateId = activeTransition ? activeTransition.id : visibleStates[stateIdx];
          const next = model.buildScene(dir, stateId, colorId, item.partcolors, {
            includeShadow: showShadow,
          });
          if (!next) return false;
          scene = next;
          frame = 0;
          if (activeTransition) {
            playing = scene.hasAnimation;
          } else if (autoPlayIfAnimated) {
            playing = scene.hasAnimation;
          } else if (!scene.hasAnimation) {
            playing = false;
          }
          updateControls();
          drawCurrent();
          if (playing && scene.hasAnimation) startLoop();
          else stopLoop();
          return true;
        }

        function switchToState(nextIdx, opts = {}) {
          const allowSame = Boolean(opts && opts.allowSame);
          if (nextIdx === stateIdx && !activeTransition && !allowSame) return;
          const fromState = visibleStates[stateIdx];
          const toState = visibleStates[nextIdx];
          const dir = directions[dirIdx];
          stateIdx = nextIdx;
          const trans =
            fromState === toState
              ? findSelfTransition(fromState)
              : typeof model.findTransition === "function"
                ? model.findTransition(fromState, toState)
                : null;
          if (trans) {
            const transScene = model.buildScene(dir, trans.id, colorId, item.partcolors, {
              includeShadow: showShadow,
            });
            if (transScene && transScene.hasAnimation) {
              activeTransition = { id: trans.id, from: fromState, to: toState };
              scene = transScene;
              frame = 0;
              playing = true;
              updateControls();
              drawCurrent();
              startLoop();
              return;
            }
          }
          activeTransition = null;
          rebuildScene(true);
        }

        function triggerBlobDownload(blob, suffix) {
          if (destroyed || !blob) return;
          const safeName = String(item.classname || "mobi").replace(/[^a-zA-Z0-9_-]/g, "_");
          const filename = `${safeName}_dir${directions[dirIdx]}_${suffix}.png`;
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = filename;
          a.style.display = "none";
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
        }

        async function runExport(task, suffix) {
          if (exporting || destroyed) return;
          exporting = true;
          hideMenu();
          if (downloadBtn) {
            downloadBtn.disabled = true;
            if (downloadBtn.dataset && downloadBtn.dataset.iconLabel === "1") {
              downloadBtn.innerHTML = `${ICON_DOWNLOAD}<span>…</span>`;
            } else {
              downloadBtn.textContent = "Hazırlanıyor…";
            }
          }
          try {
            const blob = await task();
            triggerBlobDownload(blob, suffix);
          } catch {
            // İndirme hatasını sessizce yut
          } finally {
            exporting = false;
            if (!destroyed) {
              if (downloadBtn) downloadBtn.disabled = false;
              updateDownloadLabel();
            }
          }
        }

        function openDlMenu() {
          if (!dlMenu || typeof dlMenu.replaceChildren !== "function") return;
          const pairs = getTransitionPairs();
          if (!pairs.length) {
            doDirectDownload();
            return;
          }
          dlMenu.replaceChildren();
          const dir = directions[dirIdx];
          const opts = { includeShadow: showShadow };
          const curAnimated = Boolean(playing && scene && scene.hasAnimation);

          const addOpt = (text, fn) => {
            const b = document.createElement("button");
            b.type = "button";
            b.setAttribute?.("role", "menuitem");
            b.textContent = text;
            b.onclick = fn;
            dlMenu.append(b);
          };

          addOpt(curAnimated ? "Şu anki durum (APNG)" : "Şu anki kare (PNG)", () => {
            doDirectDownload();
          });

          const addedLoops = new Set();
          for (let i = 0; i < pairs.length; i++) {
            const p = pairs[i];
            const isSelf = p.from === p.to;
            const optLabel = isSelf
              ? `Geçiş ${p.from} → ${p.transId} → ${p.to} (APNG)`
              : `Geçiş ${p.from} → ${p.to} (APNG)`;
            const suffix = isSelf
              ? `s${p.from}_t${p.transId}`
              : `s${p.from}_to_${p.to}`;
            addOpt(optLabel, () => {
              runExport(async () => {
                const scFrom = model.buildScene(dir, p.from, colorId, item.partcolors, opts);
                const scTrans = model.buildScene(dir, p.transId, colorId, item.partcolors, opts);
                const scTo = model.buildScene(dir, p.to, colorId, item.partcolors, opts);
                return exportTransitionApng([
                  { scene: scFrom, mode: "hold", holdMs: 350 },
                  { scene: scTrans, mode: "play" },
                  { scene: scTo, mode: "hold", holdMs: 650 },
                ]);
              }, suffix);
            });

            if (isSelf) continue;
            const rev = pairs.find((q) => q.from === p.to && q.to === p.from);
            if (rev) {
              const loopKey = `${Math.min(p.from, p.to)}-${Math.max(p.from, p.to)}`;
              if (!addedLoops.has(loopKey)) {
                addedLoops.add(loopKey);
                const a = Math.min(p.from, p.to);
                const b = Math.max(p.from, p.to);
                const fwd = pairs.find((q) => q.from === a && q.to === b);
                const bwd = pairs.find((q) => q.from === b && q.to === a);
                if (fwd && bwd) {
                  addOpt(`Tam döngü ${a} → ${b} → ${a} (APNG)`, () => {
                    runExport(async () => {
                      const scA = model.buildScene(dir, a, colorId, item.partcolors, opts);
                      const scFwd = model.buildScene(dir, fwd.transId, colorId, item.partcolors, opts);
                      const scB = model.buildScene(dir, b, colorId, item.partcolors, opts);
                      const scBwd = model.buildScene(dir, bwd.transId, colorId, item.partcolors, opts);
                      return exportTransitionApng([
                        { scene: scA, mode: "hold", holdMs: 450 },
                        { scene: scFwd, mode: "play" },
                        { scene: scB, mode: "hold", holdMs: 450 },
                        { scene: scBwd, mode: "play" },
                      ]);
                    }, `loop_${a}_${b}`);
                  });
                }
              }
            }
          }

          dlMenu.hidden = false;
        }

        // İlk görünür yönü bul (bazı mobilerde tek yönde tüm durumlar boş olabiliyor)
        let initialized = false;
        const startDirIdx = dirIdx;
        for (let attempt = 0; attempt < directions.length; attempt++) {
          dirIdx = (startDirIdx + attempt) % directions.length;
          if (refreshVisibleStates(null)) {
            buildStatePill();
            if (rebuildScene(true)) {
              initialized = true;
              break;
            }
          }
        }
        if (!initialized) {
          if (!destroyed && typeof onFallback === "function") onFallback();
          return;
        }

        if (typeof onReady === "function") onReady();
        if (metaEl) metaEl.hidden = false;
        syncStatePill();
        syncZoomButtons();
        drawCurrent();

        if (typeof ResizeObserver !== "undefined") {
          resizeObs = new ResizeObserver(() => {
            if (shouldUseCompactStates() !== compactStatesMode) {
              buildStatePill();
            } else {
              syncStatePill();
            }
            drawCurrent();
          });
          resizeObs.observe(canvas);
        }

        if (zoomWrap && typeof zoomWrap.querySelectorAll === "function") {
          const btns = zoomWrap.querySelectorAll("[data-zoom]");
          for (let i = 0; i < btns.length; i++) {
            const b = btns[i];
            b.onclick = () => {
              const val = b.dataset ? b.dataset.zoom : "fit";
              if (val === "fit") {
                zoomMode = "fit";
                panX = 0;
                panY = 0;
              } else {
                const n = Number(val);
                if (Number.isFinite(n) && n > 0) zoomMode = n;
              }
              syncZoomButtons();
              drawCurrent();
            };
          }
        }

        // Fare tekerleğiyle zoom
        const ZOOM_STEPS = [1, 2, 3, 4];
        canvas.onwheel = (e) => {
          e.preventDefault();
          if (destroyed || !scene) return;
          const cur = typeof zoomMode === "number" ? zoomMode : Math.max(1, Math.round(lastScale));
          let idx = ZOOM_STEPS.indexOf(cur);
          if (idx === -1) idx = cur < 1 ? 0 : ZOOM_STEPS.length - 1;
          idx = e.deltaY < 0 ? Math.min(ZOOM_STEPS.length - 1, idx + 1) : Math.max(0, idx - 1);
          zoomMode = ZOOM_STEPS[idx];
          syncZoomButtons();
          drawCurrent();
        };

        // Sürükleyerek kaydırma (pan) — mobi ve izometrik grid aynı origin'de kilitli
        canvas.onpointerdown = (e) => {
          if (e.button !== 0 || destroyed || !scene) return;
          justDragged = false;
          dragState = {
            id: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            origPanX: panX,
            origPanY: panY,
            moved: 0,
          };
          canvas.setPointerCapture?.(e.pointerId);
        };
        canvas.onpointermove = (e) => {
          if (!dragState || e.pointerId !== dragState.id || !scene) return;
          const dx = e.clientX - dragState.startX;
          const dy = e.clientY - dragState.startY;
          dragState.moved = Math.max(dragState.moved, Math.hypot(dx, dy));
          if (dragState.moved >= 5) {
            justDragged = true;
            canvas.classList?.add("dragging");
          }
          const rect = canvas.getBoundingClientRect();
          const maxX = Math.max(rect.width || 320, scene.bounds.width * lastScale);
          const maxY = Math.max(rect.height || 200, scene.bounds.height * lastScale);
          panX = Math.max(-maxX, Math.min(maxX, dragState.origPanX + dx));
          panY = Math.max(-maxY, Math.min(maxY, dragState.origPanY + dy));
          drawCurrent();
        };
        const endDrag = (e) => {
          if (!dragState || e.pointerId !== dragState.id) return;
          dragState = null;
          canvas.classList?.remove("dragging");
        };
        canvas.onpointerup = endDrag;
        canvas.onpointercancel = endDrag;

        const triggerCycleOrSelf = () => {
          if (visibleStates.length > 1) {
            switchToState((stateIdx + 1) % visibleStates.length);
          } else if (visibleStates.length === 1 && findSelfTransition(visibleStates[0])) {
            switchToState(0, { allowSame: true });
          }
        };

        // Çift tıkla sonraki duruma geç (geçiş animasyonu varsa 1 kez oynatır)
        canvas.ondblclick = () => {
          if (justDragged) {
            justDragged = false;
            return;
          }
          triggerCycleOrSelf();
        };

        if (transBadge) {
          transBadge.onclick = () => triggerCycleOrSelf();
        }

        if (rotateBtn) {
          rotateBtn.onclick = () => {
            if (directions.length < 2) return;
            const prevState = visibleStates[stateIdx];
            activeTransition = null;
            dirIdx = (dirIdx + 1) % directions.length;
            refreshVisibleStates(prevState);
            buildStatePill();
            rebuildScene(false);
          };
        }
        if (stateBtn) {
          stateBtn.onclick = () => triggerCycleOrSelf();
        }
        if (animBtn) {
          animBtn.onclick = () => {
            if (!scene || !scene.hasAnimation) return;
            playing = !playing;
            updateControls();
            if (playing) startLoop();
            else stopLoop();
          };
        }
        if (shadowBtn) {
          shadowBtn.onclick = () => {
            if (
              typeof model.hasShadowForDir === "function" &&
              !model.hasShadowForDir(directions[dirIdx])
            ) {
              return;
            }
            showShadow = !showShadow;
            dirBounds = computeDirBounds();
            rebuildScene(false);
          };
        }

        function setCopyIcon(copied) {
          if (!copyBtn) return;
          if (copyBtn.classList && typeof copyBtn.classList.toggle === "function") {
            copyBtn.classList.toggle("copied", copied);
          }
          const label = copied ? "Kopyalandı!" : "Görseli kopyala";
          if (copyBtn.dataset && copyBtn.dataset.iconOnly === "1") {
            copyBtn.innerHTML = copied ? ICON_CHECK : ICON_COPY;
          } else {
            copyBtn.textContent = copied ? "Kopyalandı" : "Kopyala";
          }
          copyBtn.title = label;
          setBtnAttr(copyBtn, "aria-label", label);
        }

        async function doCopy() {
          if (!scene || destroyed) return;
          try {
            await copySceneFrame(scene, frame);
            if (destroyed) return;
            setCopyIcon(true);
            try {
              if (typeof window !== "undefined" && window.parent && window.parent !== window) {
                window.parent.toast?.("Görsel kopyalandı");
              }
            } catch {
              // ignore cross-origin
            }
            if (copyTimer) clearTimeout(copyTimer);
            copyTimer = setTimeout(() => {
              copyTimer = 0;
              if (!destroyed) setCopyIcon(false);
            }, 1400);
          } catch {
            // Pano erişilemezse sessizce yoksay
          }
        }

        function doDirectDownload() {
          if (!scene) return;
          const animated = Boolean(playing && scene.hasAnimation);
          const suffix = activeTransition
            ? `${activeTransition.from}_to_${activeTransition.to}`
            : `s${visibleStates[stateIdx]}`;
          runExport(
            () => exportSceneBlob(scene, { animated, currentFrame: frame }),
            suffix
          );
        }

        if (copyBtn) {
          copyBtn.disabled = false;
          setCopyIcon(false);
          copyBtn.onclick = doCopy;
        }
        if (downloadBtn) {
          downloadBtn.disabled = false;
          downloadBtn.onclick = (e) => {
            if (e && e.stopPropagation) e.stopPropagation();
            if (dlMenu && getTransitionPairs().length > 0) {
              if (dlMenu.hidden) openDlMenu();
              else dlMenu.hidden = true;
            } else {
              doDirectDownload();
            }
          };
        }
        if (contextMenu && contextMenu.menu && canvas) {
          const menuEl = contextMenu.menu;
          if (contextMenu.copyItem) {
            contextMenu.copyItem.onclick = () => {
              hideMenu();
              doCopy();
            };
          }
          if (contextMenu.downloadItem) {
            contextMenu.downloadItem.onclick = () => {
              hideMenu();
              doDirectDownload();
            };
          }
          canvas.oncontextmenu = (e) => {
            e.preventDefault();
            if (destroyed || !scene) return;
            if (dlMenu) dlMenu.hidden = true;
            if (contextMenu.downloadItem) {
              const isAnimExport = Boolean(playing && scene.hasAnimation);
              contextMenu.downloadItem.textContent = isAnimExport ? "İndir (APNG)" : "İndir (PNG)";
            }
            const stage = menuEl.parentElement || canvas;
            const rect = stage.getBoundingClientRect();
            menuEl.hidden = false;
            const mw = menuEl.offsetWidth || 168;
            const mh = menuEl.offsetHeight || 76;
            const x = Math.max(6, Math.min(rect.width - mw - 6, e.clientX - rect.left));
            const y = Math.max(6, Math.min(rect.height - mh - 6, e.clientY - rect.top));
            if (menuEl.style) {
              menuEl.style.left = Math.round(x) + "px";
              menuEl.style.top = Math.round(y) + "px";
            }
          };
        }

        docCloseFn = (e) => {
          if (contextMenu && contextMenu.menu && !contextMenu.menu.hidden) {
            if (!contextMenu.menu.contains?.(e.target)) contextMenu.menu.hidden = true;
          }
          if (dlMenu && !dlMenu.hidden) {
            if (!dlMenu.contains?.(e.target) && e.target !== downloadBtn && !downloadBtn?.contains?.(e.target)) {
              dlMenu.hidden = true;
            }
          }
        };
        docKeyFn = (e) => {
          if (e.key === "Escape") {
            hideMenu();
            return;
          }
          if (destroyed || e.ctrlKey || e.metaKey || e.altKey) return;
          const tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : "";
          if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
          if (e.key === " " || e.code === "Space") {
            if (animBtn && !animBtn.disabled) {
              e.preventDefault();
              animBtn.click();
            }
          } else if (e.key === "r" || e.key === "R") {
            if (rotateBtn && !rotateBtn.disabled) {
              e.preventDefault();
              rotateBtn.click();
            }
          } else if (e.key === "c" || e.key === "C") {
            if (copyBtn && !copyBtn.disabled) {
              e.preventDefault();
              copyBtn.click();
            }
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            if (visibleStates.length > 1) {
              switchToState((stateIdx - 1 + visibleStates.length) % visibleStates.length);
            } else {
              triggerCycleOrSelf();
            }
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            triggerCycleOrSelf();
          } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            try {
              if (typeof window !== "undefined" && window.parent && window.parent !== window) {
                window.parent.postMessage(
                  { type: "detailNav", delta: e.key === "ArrowLeft" ? -1 : 1 },
                  "*"
                );
              }
            } catch {
              // ignore
            }
          }
        };
        winBlurFn = hideMenu;
        if (typeof document !== "undefined" && document.addEventListener) {
          document.addEventListener("pointerdown", docCloseFn);
          document.addEventListener("click", docCloseFn);
          document.addEventListener("keydown", docKeyFn);
        }
        if (typeof window !== "undefined" && window.addEventListener) {
          window.addEventListener("blur", winBlurFn);
        }
      } catch {
        if (!destroyed && typeof onFallback === "function") {
          onFallback();
        }
      }
    })();

    return { destroy: cleanup };
  }

  /* ------------------------------------------------------------------------
   * Ana Liste (IntersectionObserver Lazy-Load + Maks. 3-4 Eşzamanlı + IndexedDB)
   * ------------------------------------------------------------------------ */
  function createListLoader(config = {}) {
    const maxConcurrency = Math.max(
      1,
      Math.min(8, Number(config.maxConcurrency) || MAX_CONCURRENT_REQUESTS)
    );
    const thumbWidth = Number(config.thumbWidth) || Number(config.thumbSize) || 180;
    const thumbHeight = Number(config.thumbHeight) || Number(config.thumbSize) || 112;

    const URL_CACHE_LIMIT = 500;
    const queue = [];
    const pendingJobs = [];
    const entryByTile = new WeakMap();
    const urlCache = new Map();
    let activeCount = 0;

    function getOrCreateEntry(cacheKey, record) {
      if (urlCache.has(cacheKey)) {
        const existing = urlCache.get(cacheKey);
        urlCache.delete(cacheKey);
        urlCache.set(cacheKey, existing);
        return existing;
      }
      const blob = record && record.blob ? record.blob : record;
      const dx = record && Number.isFinite(record.dx) ? record.dx : 0;
      const dy = record && Number.isFinite(record.dy) ? record.dy : 0;
      const entry = { url: URL.createObjectURL(blob), dx, dy };
      urlCache.set(cacheKey, entry);
      if (urlCache.size > URL_CACHE_LIMIT) {
        const oldestKey = urlCache.keys().next().value;
        const oldest = urlCache.get(oldestKey);
        urlCache.delete(oldestKey);
        try {
          URL.revokeObjectURL(oldest && oldest.url ? oldest.url : oldest);
        } catch {
          // ignore
        }
      }
      return entry;
    }

    function applyThumbEntry(tileEl, imgEl, entry) {
      if (!tileEl || !entry || !entry.url) return;
      const targetImg = imgEl || document.createElement("img");
      if (typeof targetImg.removeAttribute === "function") {
        targetImg.removeAttribute("width");
        targetImg.removeAttribute("height");
      }
      targetImg.alt = "";
      targetImg.loading = "eager";
      targetImg.decoding = "async";
      targetImg.onerror = () => {
        // Sessizce bırak
      };
      if (targetImg.dataset) {
        targetImg.dataset.swfLoaded = "1";
        delete targetImg.dataset.src;
      }
      if (tileEl.classList && typeof tileEl.classList.remove === "function") {
        tileEl.classList.remove("swf-loading");
        tileEl.classList.remove("swf-fallback");
      }
      if (tileEl.classList && typeof tileEl.classList.add === "function") {
        tileEl.classList.add("swf-ready");
      }
      if (tileEl.style) {
        const dx = Number(entry.dx) || 0;
        const dy = Number(entry.dy) || 0;
        tileEl.style.backgroundPosition = `calc(50% + ${dx}px) calc(50% + ${dy}px)`;
      }
      targetImg.hidden = false;
      targetImg.src = entry.url;

      if (!targetImg.isConnected || targetImg.parentElement !== tileEl) {
        tileEl.replaceChildren(targetImg);
      }
    }

    function applyFallback(job) {
      if (!job || !job.tileEl || !job.tileEl.isConnected) return;
      if (job.tileEl.classList && typeof job.tileEl.classList.remove === "function") {
        job.tileEl.classList.remove("swf-loading");
      }
      if (job.tileEl.classList && typeof job.tileEl.classList.add === "function") {
        job.tileEl.classList.add("swf-fallback");
      }
      if (job.fallbackUrl && job.imgEl) {
        job.imgEl.hidden = false;
        job.imgEl.src = job.fallbackUrl;
      }
    }

    function applyThumbRecord(tileEl, imgEl, record, cacheKey) {
      if (!tileEl || !tileEl.isConnected || !record) return;
      applyThumbEntry(tileEl, imgEl, getOrCreateEntry(cacheKey, record));
    }

    function pickNextJob() {
      const vh = (typeof window !== "undefined" && window.innerHeight) || 800;
      const mid = vh * 0.5;
      let bestIdx = -1;
      let bestScore = Infinity;

      for (let i = queue.length - 1; i >= 0; i--) {
        const job = queue[i];
        if (!job || !job.tileEl || !job.tileEl.isConnected) {
          queue.splice(i, 1);
          continue;
        }
        let score = i;
        if (typeof job.tileEl.getBoundingClientRect === "function") {
          const rect = job.tileEl.getBoundingClientRect();
          const inView = rect.top < vh && rect.bottom > 0;
          const dist = Math.abs((rect.top + rect.bottom) * 0.5 - mid);
          score = (inView ? 0 : 1_000_000) + dist;
        }
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }

      if (bestIdx === -1) return null;
      return queue.splice(bestIdx, 1)[0];
    }

    function drainQueue() {
      while (activeCount < maxConcurrency && queue.length > 0) {
        const job = pickNextJob();
        if (!job) break;

        activeCount++;
        (async () => {
          try {
            if (!job.checkedCache) {
              const cached = await ThumbCache.get(job.cacheKey);
              job.checkedCache = true;
              if (cached) {
                applyThumbRecord(job.tileEl, job.imgEl, cached, job.cacheKey);
                return;
              }
            }
            if (!job.tileEl.isConnected) return;

            const model = await fetchSwfModel(job.item, { priority: "low" });
            const thumb = await renderStaticThumbBlob(model, job.item);
            if (!thumb || !thumb.blob) {
              applyFallback(job);
              return;
            }

            // Önce ekrana bas, IndexedDB yazımını arka planda bırak
            applyThumbRecord(job.tileEl, job.imgEl, thumb, job.cacheKey);
            ThumbCache.set(job.cacheKey, thumb).catch(() => {});
          } catch {
            // Sessiz failsafe fallback: SWF başarısızsa mini ikon devreye girer
            applyFallback(job);
          } finally {
            activeCount--;
            drainQueue();
          }
        })();
      }
    }

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                const tileEl = entry.target;
                observer.unobserve(tileEl);
                const job = entryByTile.get(tileEl);
                if (!job || !tileEl.isConnected) continue;

                if (urlCache.has(job.cacheKey)) {
                  const cachedEntry = urlCache.get(job.cacheKey);
                  urlCache.delete(job.cacheKey);
                  urlCache.set(job.cacheKey, cachedEntry);
                  applyThumbEntry(tileEl, job.imgEl, cachedEntry);
                  continue;
                }

                if (job.checkedCache) {
                  queue.push(job);
                  drainQueue();
                  continue;
                }

                // Önce IndexedDB önbelleğini anında kontrol et
                ThumbCache.get(job.cacheKey).then((cached) => {
                  job.checkedCache = true;
                  if (!tileEl.isConnected) return;
                  if (cached) {
                    applyThumbRecord(tileEl, job.imgEl, cached, job.cacheKey);
                  } else {
                    queue.push(job);
                    drainQueue();
                  }
                });
              }
            },
            { rootMargin: "900px 0px" }
          )
        : null;

    function observe(tileEl, imgEl, item, fallbackUrl) {
      if (!tileEl || !buildSwfUrl(item)) {
        if (tileEl?.classList?.remove) tileEl.classList.remove("swf-loading");
        if (fallbackUrl && imgEl) {
          imgEl.hidden = false;
          imgEl.src = fallbackUrl;
        }
        return false;
      }
      const cacheKey = thumbCacheKey(item);
      if (urlCache.has(cacheKey)) {
        const cachedEntry = urlCache.get(cacheKey);
        urlCache.delete(cacheKey);
        urlCache.set(cacheKey, cachedEntry);
        applyThumbEntry(tileEl, imgEl, cachedEntry);
        return true;
      }
      if (!observer) return false;
      if (tileEl.classList && typeof tileEl.classList.add === "function") {
        tileEl.classList.add("swf-loading");
      }
      const job = {
        tileEl,
        imgEl,
        item,
        cacheKey,
        fallbackUrl: fallbackUrl || "",
        checkedCache: false,
      };
      entryByTile.set(tileEl, job);
      pendingJobs.push(job);
      observer.observe(tileEl);
      return true;
    }

    async function hydrateCached() {
      const jobs = pendingJobs.splice(0);
      if (!jobs.length) return;
      const missingKeys = [];
      const seenKeys = new Set();
      for (let i = 0; i < jobs.length; i++) {
        const job = jobs[i];
        if (!job || !job.tileEl || !job.tileEl.isConnected) continue;
        if (urlCache.has(job.cacheKey)) {
          if (observer) observer.unobserve(job.tileEl);
          applyThumbEntry(job.tileEl, job.imgEl, urlCache.get(job.cacheKey));
          continue;
        }
        if (!seenKeys.has(job.cacheKey)) {
          seenKeys.add(job.cacheKey);
          missingKeys.push(job.cacheKey);
        }
      }
      if (!missingKeys.length) return;
      const hits = await ThumbCache.getMany(missingKeys);
      for (let i = 0; i < jobs.length; i++) {
        const job = jobs[i];
        if (!job || !job.tileEl || !job.tileEl.isConnected) continue;
        job.checkedCache = true;
        const rec = hits.get(job.cacheKey);
        if (rec) {
          if (observer) observer.unobserve(job.tileEl);
          applyThumbRecord(job.tileEl, job.imgEl, rec, job.cacheKey);
        }
      }
    }

    async function preloadCached(items) {
      if (!Array.isArray(items) || !items.length) return;
      try {
        const missingKeys = [];
        const seen = new Set();
        const decodeEntries = [];
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (!item || !buildSwfUrl(item)) continue;
          const cacheKey = thumbCacheKey(item);
          if (urlCache.has(cacheKey)) {
            decodeEntries.push(urlCache.get(cacheKey));
          } else if (!seen.has(cacheKey)) {
            seen.add(cacheKey);
            missingKeys.push(cacheKey);
          }
        }
        if (missingKeys.length) {
          const hits = await ThumbCache.getMany(missingKeys);
          for (const [key, rec] of hits) {
            decodeEntries.push(getOrCreateEntry(key, rec));
          }
        }
        await Promise.all(
          decodeEntries.map(async (entry) => {
            try {
              if (entry && entry.url && typeof Image !== "undefined") {
                const im = new Image();
                im.src = entry.url;
                if (typeof im.decode === "function") {
                  await im.decode().catch(() => {});
                }
              }
            } catch {
              // Tek öğe hatası prewarm'ı durdurmaz
            }
          })
        );
      } catch {
        // IndexedDB kapalıysa sessizce devam et
      }
    }

    function reset() {
      if (observer) observer.disconnect();
      queue.length = 0;
      pendingJobs.length = 0;
    }

    return { observe, reset, preloadCached, hydrateCached };
  }

  return {
    SWF_PROXY_URL,
    buildSwfUrl,
    buildIconUrl,
    pickInitialDirection,
    pickInitialState,
    trimCanvasTransparent,
    parseSwf,
    exportSceneBlob,
    exportTransitionApng,
    copySceneFrame,
    mountDetail,
    createListLoader,
    prefetchSwf,
  };
})();
