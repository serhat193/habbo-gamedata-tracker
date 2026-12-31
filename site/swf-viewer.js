"use strict";

/* ============================================================================
 * Yapılandırma Sabitleri (Kolayca değiştirilebilir)
 * ============================================================================ */
const SWF_PROXY_URL = "https://swf-proxy.serhatdenemesi123.workers.dev/?url=";
const HABBO_FURNI_CDN = "https://images.habbo.com/dcr/hof_furni/";
const IDB_NAME = "habbo-swf-thumb-cache";
const IDB_STORE = "thumbnails";
const IDB_VERSION = 9;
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

  let vizModulePromise = null;
  function loadVisualizationsModule() {
    if (typeof window !== "undefined" && window.SwfVisualizations) {
      return Promise.resolve(window.SwfVisualizations);
    }
    if (vizModulePromise) return vizModulePromise;
    if (typeof document === "undefined") return Promise.resolve(null);
    vizModulePromise = new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = "swf-visualizations.js?v=1";
      s.async = true;
      s.onload = () => resolve(window.SwfVisualizations || null);
      s.onerror = () => {
        vizModulePromise = null;
        resolve(null);
      };
      (document.head || document.documentElement).appendChild(s);
    });
    return vizModulePromise;
  }

  const VIZ_LAZY_TYPES = new Set([
    "furniture_planet_system",
    "furniture_party_beamer",
    "furniture_habbowheel",
    "furniture_bottle",
    "furniture_val_randomizer",
  ]);
  function needsVisualizationsModule(model) {
    if (!model) return false;
    return Boolean(
      (model.planets && model.planets.length) ||
        VIZ_LAZY_TYPES.has(model.visType) ||
        model.logicType === "furniture_dice"
    );
  }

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
    if (typeof CompressionStream !== "undefined") {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    }
    if (typeof window !== "undefined" && window.pako && typeof window.pako.deflate === "function") {
      await new Promise((r) => setTimeout(r, 0));
      const out = window.pako.deflate(bytes, { level: 3 });
      return out instanceof Uint8Array ? out : new Uint8Array(out);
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

  function renderCustomLayerSprite(maskSprite, userImg, flipH, flipV) {
    const w = maskSprite.width || 0;
    const h = maskSprite.height || 0;
    const iw = userImg.naturalWidth || userImg.width || 0;
    const ih = userImg.naturalHeight || userImg.height || 0;
    if (!(w > 0 && h > 0 && iw > 0 && ih > 0)) return null;

    const maskCanvas = createCanvas(w, h);
    const mCtx = maskCanvas.getContext("2d");
    mCtx.imageSmoothingEnabled = false;
    mCtx.save();
    if (flipH || flipV) {
      mCtx.translate(flipH ? w : 0, flipV ? h : 0);
      mCtx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    }
    mCtx.drawImage(maskSprite, 0, 0);
    mCtx.restore();

    const maskImgData = mCtx.getImageData(0, 0, w, h);
    const data = maskImgData.data;
    let minX = w, maxX = -1, minY = h, maxY = -1;
    for (let y = 0; y < h; y++) {
      const row = y * w * 4;
      for (let x = 0; x < w; x++) {
        const aIdx = row + x * 4 + 3;
        if (data[aIdx] > 20) {
          data[aIdx] = 255;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        } else {
          data[aIdx] = 0;
        }
      }
    }
    if (maxX < minX || maxY < minY) return null;
    if (typeof mCtx.putImageData === "function") {
      mCtx.putImageData(maskImgData, 0, 0);
    }

    const colBounds = (x) => {
      let top = h, bot = -1;
      for (let y = 0; y < h; y++) {
        if (data[(y * w + x) * 4 + 3] > 20) {
          if (y < top) top = y;
          if (y > bot) bot = y;
        }
      }
      return bot >= top ? [top, bot] : [minY, maxY];
    };
    const [minYL, maxYL] = colBounds(minX);
    const [minYR, maxYR] = colBounds(maxX);
    const boxW = Math.max(1, maxX - minX + 1);
    const boxH = Math.max(1, maxY - minY + 1);
    const deltaY = minYR - minYL;
    const isSkewed = Math.abs(deltaY) >= 3 && boxW >= 8;

    const out = createCanvas(w, h);
    const ctx = out.getContext("2d");
    ctx.imageSmoothingEnabled = true;

    const drawCover = (dx, dy, tw, th) => {
      const imgRatio = iw / ih;
      const boxRatio = tw / th;
      let sx = 0, sy = 0, sw = iw, sh = ih;
      if (imgRatio > boxRatio) {
        sw = ih * boxRatio;
        sx = (iw - sw) / 2;
      } else {
        sh = iw / boxRatio;
        sy = (ih - sh) / 2;
      }
      ctx.drawImage(userImg, sx, sy, sw, sh, dx, dy, tw, th);
    };

    if (isSkewed) {
      const skewY = deltaY / boxW;
      const hRect = Math.max(1, Math.round(((maxYL - minYL + 1) + (maxYR - minYR + 1)) / 2));
      ctx.setTransform(1, skewY, 0, 1, minX, minYL);
      drawCover(0, 0, boxW, hRect);
    } else {
      drawCover(minX, minY, boxW, boxH);
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(maskCanvas, 0, 0);
    return out;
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
    switch (String(ink || "").trim().toUpperCase()) {
      case "ADD":
      case "1":
        return "lighter";
      case "SUBTRACT":
      case "2":
      case "DARKEN":
      case "3":
        return "darken";
      case "DIFFERENCE":
      case "4":
      case "INVERT":
      case "6":
        return "difference";
      case "MULTIPLY":
      case "5":
        return "multiply";
      case "SCREEN":
      case "7":
        return "screen";
      case "OVERLAY":
        return "overlay";
      case "LIGHTEN":
        return "lighten";
      default:
        return "source-over";
    }
  }

  function resolveLayerFrameIndex(layer, frameIndex, randomSeed = 0) {
    const frames = layer && Array.isArray(layer.frames) ? layer.frames : [];
    if (!frames.length) return -1;
    const repeat = Math.max(1, Number(layer.repeat) || 1);
    const seed = layer.randomStart && randomSeed ? Math.floor(Number(randomSeed) || 0) : 0;
    const step = Math.floor((Number(frameIndex) || 0) / repeat) + seed;
    const loopCount = Number(layer.loopCount) || 0;
    if (loopCount > 0) {
      const maxStep = frames.length * loopCount - 1;
      const clamped = Math.min(maxStep, Math.max(0, step));
      return clamped % frames.length;
    }
    return ((step % frames.length) + frames.length) % frames.length;
  }

  function resolveLayerFrame(layer, frameIndex, randomSeed = 0) {
    const idx = resolveLayerFrameIndex(layer, frameIndex, randomSeed);
    return idx >= 0 ? layer.frames[idx] : null;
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

    const layerTagSet = new Set();
    for (const lEl of baseLayers) {
      const t = (lEl.getAttribute("tag") || "").trim();
      if (t) layerTagSet.add(t);
    }
    for (const dEl of dirEls) {
      for (const lEl of directChildren(dEl, "layer")) {
        const t = (lEl.getAttribute("tag") || "").trim();
        if (t) layerTagSet.add(t);
      }
    }
    const layerTags = Array.from(layerTagSet);
    const layerMeta = [];
    for (let i = 0; i < layerCount; i++) {
      const base = byNumericId(baseLayers, i);
      let tag = base ? (base.getAttribute("tag") || "").trim() : "";
      let ink = base ? (base.getAttribute("ink") || "").trim() : "";
      let alpha = base && base.hasAttribute("alpha") ? numAttr(base, "alpha", 255) : 255;
      for (const dEl of dirEls) {
        const ov = byNumericId(directChildren(dEl, "layer"), i);
        if (!ov) continue;
        if (!tag && ov.getAttribute("tag")) tag = ov.getAttribute("tag").trim();
        if (!ink && ov.getAttribute("ink")) ink = ov.getAttribute("ink").trim();
        if (alpha === 255 && ov.hasAttribute("alpha")) alpha = numAttr(ov, "alpha", 255);
      }
      layerMeta.push({
        index: i,
        letter: String.fromCharCode(97 + i),
        tag,
        ink: ink.toUpperCase(),
        alpha: Math.max(0, Math.min(255, alpha)),
      });
    }
    const objEl = queryAll("object[visualization]")[0] || queryAll("object")[0];
    const visType = objEl ? (objEl.getAttribute("visualization") || "").trim() : "";
    const logicType = objEl ? (objEl.getAttribute("logic") || "").trim() : "";
    const planets = [];
    const psysEl = queryAll("planetsystem")[0] || null;
    if (psysEl) {
      const pObjs = directChildren(psysEl, "object");
      const pNames = pObjs.map((el) => (el.getAttribute("name") || "").trim());
      for (let pi = 0; pi < pObjs.length; pi++) {
        const pEl = pObjs[pi];
        const parentName = (pEl.getAttribute("parent") || "").trim();
        let parentIdx = -1;
        if (parentName) {
          for (let j = 0; j < pi; j++) {
            if (pNames[j] === parentName) {
              parentIdx = j;
              break;
            }
          }
        }
        const readF = (a1, a2) => {
          const raw = pEl.hasAttribute(a1) ? pEl.getAttribute(a1) : pEl.getAttribute(a2);
          const v = raw != null ? parseFloat(raw) : NaN;
          return Number.isFinite(v) ? v : 0;
        };
        planets.push({
          id: numAttr(pEl, "id", pi),
          name: pNames[pi],
          parent: parentIdx,
          radius: readF("radius", "radius"),
          arcSpeed: readF("arcspeed", "arcSpeed"),
          arcOffset: readF("arcoffset", "arcOffset"),
          height: readF("height", "height"),
        });
      }
    }
    const isResolutionBadge =
      (visType === "furniture_achievement_resolution" ||
        visType === "furniture_badge_display") &&
      states.includes(2);
    const flippedDirs = new Set();
    const visPrefix = `${visSize}_`;
    for (const [k, info] of indexedAssets.entries()) {
      if (!info || !info.flipH || !k.startsWith(visPrefix)) continue;
      const parts = k.split("_");
      if (parts.length >= 4 && parts[1] !== "sd") {
        const d = Number(parts[2]);
        if (Number.isFinite(d)) flippedDirs.add(d);
      }
    }
    const scoreTags = ["hundreds_sprite", "tens_sprite", "ones_sprite"].filter((t) =>
      layerTagSet.has(t)
    );
    const timerTags = [
      "ten_minutes_sprite",
      "minutes_sprite",
      "ten_seconds_sprite",
      "seconds_sprite",
    ].filter((t) => layerTagSet.has(t));
    const specialTags = {
      color1: layerTagSet.has("COLOR1"),
      color2: layerTagSet.has("COLOR2"),
      badge: layerTagSet.has("BADGE"),
      wiredEmblem: layerTagSet.has("wired_emblem"),
      thumbnail: layerTagSet.has("THUMBNAIL"),
      brandedImage: layerTagSet.has("branded_image"),
      scoreTags,
      timerTags,
    };
    specialTags.any =
      specialTags.color1 ||
      specialTags.color2 ||
      specialTags.badge ||
      specialTags.wiredEmblem ||
      specialTags.thumbnail ||
      specialTags.brandedImage ||
      scoreTags.length > 0 ||
      timerTags.length > 0;

    // Parçacık sistemleri (<particlesystems> - havai fişekler vb.)
    // Rustbbo (MIT License, github.com/michyaraque/rustbbo) & HFPDS v1.0 şemasına uyumlu
    const finiteFloat = (el, attr, def) => {
      if (!el || !el.hasAttribute(attr)) return def;
      const v = parseFloat(el.getAttribute(attr));
      return Number.isFinite(v) ? v : def;
    };
    const psEls = queryAll("particlesystem");
    const particleSystemsBySize = new Map();
    for (let s = 0; s < psEls.length; s++) {
      const psEl = psEls[s];
      const psSize = numAttr(psEl, "size", visSize);
      const canvasId = psEl.hasAttribute("canvas_id") ? numAttr(psEl, "canvas_id", -1) : -1;
      const offsetY = finiteFloat(psEl, "offset_y", 10);
      const rawBlend = finiteFloat(psEl, "blend", 1);
      const blend = Math.min(1, Math.max(0, rawBlend));
      const rawBg = (psEl.getAttribute("bgcolor") || psEl.getAttribute("bgColor") || "").trim();
      const parsedBg = rawBg ? parseInt(rawBg, 16) : NaN;
      const bgColor = rawBg && Number.isFinite(parsedBg) ? parsedBg >>> 0 : 0xff000000;
      const emitters = [];
      const emittersById = new Map();
      const emEls = directChildren(psEl, "emitter");
      for (let e = 0; e < emEls.length; e++) {
        const em = emEls[e];
        const simEl = directChildren(em, "simulation")[0] || null;
        if (!simEl) continue;
        const emId = numAttr(em, "id", 0);
        const spriteId = em.hasAttribute("sprite_id") ? numAttr(em, "sprite_id", -1) : -1;
        const fuseTime = numAttr(em, "fuse_time", 0);
        const maxParticles = Math.max(0, Math.min(4000, numAttr(em, "max_num_particles", 0)));
        const particlesPerFrame = Math.max(0, numAttr(em, "particles_per_frame", 0));
        const burstPulse = Math.max(1, numAttr(em, "burst_pulse", 1));
        const explosionAnimation = (em.getAttribute("explosion_animation") || "").trim();
        const emName = (em.getAttribute("name") || "").trim();
        const force = finiteFloat(simEl, "force", 0);
        const direction = finiteFloat(simEl, "direction", 0);
        const energy = finiteFloat(simEl, "energy", 0);
        const rawShape = String(simEl.getAttribute("shape") || "sphere").toLowerCase();
        const shape = rawShape === "cone" || rawShape === "plane" ? rawShape : "sphere";
        const gravity = finiteFloat(simEl, "gravity", 0);
        const airFriction = finiteFloat(simEl, "airfriction", 0);
        const pContainer = directChildren(em, "particles")[0] || null;
        const pEls = pContainer ? directChildren(pContainer, "particle") : [];
        const particles = [];
        for (let p = 0; p < pEls.length; p++) {
          const pEl = pEls[p];
          const lifeTime = finiteFloat(pEl, "lifetime", 20);
          const fades = pEl.getAttribute("fade") === "true";
          const isEmitter = pEl.getAttribute("is_emitter") === "true";
          const fEls = directChildren(pEl, "frame");
          const frames = [];
          for (let f = 0; f < fEls.length; f++) {
            const fname = (fEls[f].getAttribute("name") || "").trim();
            if (!fname) continue;
            const info = resolvedAssets.get(fname);
            if (info && info.sprite) {
              const dx = info.flipH ? info.x - info.sprite.width : -info.x;
              const dy = info.flipV ? info.y - info.sprite.height : -info.y;
              frames.push({
                sprite: info.sprite,
                x: info.x,
                y: info.y,
                flipH: info.flipH,
                flipV: info.flipV,
                dx,
                dy,
              });
            } else {
              const sprite = findSpriteCanvas(fname);
              if (sprite) {
                frames.push({ sprite, x: 0, y: 0, flipH: false, flipV: false, dx: 0, dy: 0 });
              }
            }
          }
          particles.push({ lifeTime, fades, isEmitter, frames });
        }
        const emitterObj = {
          id: emId,
          spriteId: spriteId >= 0 ? spriteId : null,
          maxParticles,
          particlesPerFrame,
          burstPulse,
          fuseTime,
          explosionAnimation,
          name: emName,
          force,
          direction,
          energy,
          shape,
          gravity,
          airFriction,
          particles,
        };
        emitters.push(emitterObj);
        emittersById.set(emId, emitterObj);
      }
      if (emitters.length) {
        particleSystemsBySize.set(psSize, {
          size: psSize,
          canvasId: canvasId >= 0 ? canvasId : null,
          offsetY,
          blend,
          bgColor,
          emitters,
          emittersById,
        });
      }
    }
    const chosenPs =
      particleSystemsBySize.get(visSize) ||
      particleSystemsBySize.get(64) ||
      particleSystemsBySize.values().next().value ||
      null;
    const particleSystems = chosenPs ? chosenPs.emittersById : null;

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
        if (opts && opts.hiddenLayers && opts.hiddenLayers.has(i)) continue;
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
        const hasLayerX = Boolean(
          (over && over.hasAttribute("x")) || (base && base.hasAttribute("x"))
        );
        const hasLayerY = Boolean(
          (over && over.hasAttribute("y")) || (base && base.hasAttribute("y"))
        );
        const layerX = hasLayerX ? attr("x", 0) : 0;
        const layerY = hasLayerY ? attr("y", 0) : 0;
        const alpha = Math.max(0, Math.min(255, attr("alpha", 255)));
        const ink =
          (over && over.getAttribute("ink")) || (base && base.getAttribute("ink")) || "";
        const tag =
          ((over && over.getAttribute("tag")) || (base && base.getAttribute("tag")) || "").trim();
        if (tag === "wired_emblem" && opts && opts.showWiredEmblem === false) {
          continue;
        }
        if (tag === "BADGE") {
          if (!(opts && opts.badgeImage)) continue;
          if (isResolutionBadge && state !== 2) continue;
        }
        const compositeOp = compositeFromInk(ink);
        let tintHex = layerColors.get(i) || null;
        if (opts && opts.tagColors && tag && opts.tagColors[tag]) {
          const overrideHex = normalizeHex(opts.tagColors[tag]);
          if (overrideHex) tintHex = overrideHex;
        }
        if (!tintHex && tag === "COLOR2") {
          tintHex = "383838";
        }
        const repeat = Math.max(1, Math.min(120, numAttr(animLayer, "frameRepeat", 1)));
        const rawLayerLoop =
          animLayer && animLayer.hasAttribute("loopCount")
            ? numAttr(animLayer, "loopCount", 0)
            : 0;
        const loopCount = rawLayerLoop > 0 ? Math.min(100, rawLayerLoop) : 0;
        const animRandomStart = Boolean(
          (animEntry && animEntry.el && boolAttr(animEntry.el, "randomStart")) ||
            (animLayer && boolAttr(animLayer, "random"))
        );

        const seqEls = animLayer ? directChildren(animLayer, "frameSequence") : [];
        const frameEls = [];
        for (let sIdx = 0; sIdx < seqEls.length; sIdx++) {
          const sEl = seqEls[sIdx];
          const sFrames = directChildren(sEl, "frame");
          if (!sFrames.length) continue;
          const sLoop = sEl.hasAttribute("loopCount")
            ? Math.max(1, Math.min(20, numAttr(sEl, "loopCount", 1)))
            : 1;
          for (let r = 0; r < sLoop; r++) {
            for (let k = 0; k < sFrames.length; k++) frameEls.push(sFrames[k]);
          }
        }
        const forcedTagFrame =
          opts && opts.tagFrames && tag && opts.tagFrames[tag] != null
            ? Number(opts.tagFrames[tag])
            : null;
        const hasForcedFrame = forcedTagFrame !== null && Number.isFinite(forcedTagFrame);
        const rawFrames = hasForcedFrame
          ? [frameEls[0] || null]
          : frameEls.length
            ? frameEls
            : [null];

        const frames = rawFrames.map((fEl) => {
          let frameId = 0;
          if (hasForcedFrame) {
            frameId = forcedTagFrame;
          } else if (fEl && fEl.hasAttribute("id")) {
            const rawId = String(fEl.getAttribute("id")).trim();
            if (rawId !== "" && !/^\d+$/.test(rawId)) {
              return null; // örn. "Na" / "N/A" -> bu karede gizli
            }
            frameId = rawId === "" ? 0 : Number(rawId);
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

          const prefix = `${visSize}_${letter}_${dir}_`;
          let asset = indexedAssets.get(prefix + frameId);
          if (!asset && (hasForcedFrame || frameId === 0 || !fEl || !fEl.hasAttribute("id"))) {
            asset = indexedAssets.get(prefix + "0");
          }

          if (tag === "BADGE" && opts && opts.badgeImage) {
            const bImg = opts.badgeImage;
            const bw = bImg.naturalWidth || bImg.width || 0;
            const bh = bImg.naturalHeight || bImg.height || 0;
            if (bw > 0 && bh > 0) {
              let bx;
              let by;
              if (hasLayerX || hasLayerY) {
                const hasDirLayerX = Boolean(over && over.hasAttribute("x"));
                const mirrorBadgeX = !hasDirLayerX && flippedDirs.has(dir);
                const baseBx = mirrorBadgeX ? -(layerX + 40) - fxOff : layerX + fxOff;
                bx = baseBx + dirOffX + Math.round((40 - bw) / 2);
                by = layerY + fyOff + dirOffY + Math.round((40 - bh) / 2);
              } else if (asset) {
                const baseW = asset.sprite.width;
                const baseH = asset.sprite.height;
                bx =
                  (asset.flipH ? asset.x - baseW : -asset.x) +
                  fxOff +
                  dirOffX +
                  Math.round((baseW - bw) / 2);
                by =
                  (asset.flipV ? asset.y - baseH : -asset.y) +
                  fyOff +
                  dirOffY +
                  Math.round((baseH - bh) / 2);
              } else {
                return null;
              }
              return { sprite: bImg, flipH: false, flipV: false, x: bx, y: by };
            }
          }
          if (!asset) return null;

          if ((tag === "THUMBNAIL" || tag === "branded_image") && opts && opts.customImage) {
            const rendered = renderCustomLayerSprite(
              asset.sprite,
              opts.customImage,
              asset.flipH,
              asset.flipV
            );
            if (rendered) {
              const useLayerPos =
                tag === "branded_image" && (hasLayerX || hasLayerY) && asset.x === 0 && asset.y === 0;
              const dx = useLayerPos
                ? layerX + fxOff + dirOffX
                : (asset.flipH ? asset.x - rendered.width : -asset.x) + fxOff + dirOffX;
              const dy = useLayerPos
                ? layerY + fyOff + dirOffY
                : (asset.flipV ? asset.y - rendered.height : -asset.y) + fyOff + dirOffY;
              return { sprite: rendered, flipH: false, flipV: false, x: dx, y: dy };
            }
          }

          let sprite = tintHex ? getTintedSprite(asset.sprite, tintHex) : asset.sprite;
          if (compositeOp === "lighter") {
            sprite = getAdditiveSprite(sprite);
          }

          const lx = hasLayerX && asset.x === 0 ? layerX : 0;
          const ly = hasLayerY && asset.y === 0 ? layerY : 0;
          const drawX = (asset.flipH ? asset.x - sprite.width : -asset.x) + lx + fxOff + dirOffX;
          const drawY = (asset.flipV ? asset.y - sprite.height : -asset.y) + ly + fyOff + dirOffY;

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
          loopCount,
          randomStart: animRandomStart,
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
      let hasRandomStart = false;
      let duration = 1;

      for (const layer of layers) {
        if (layer.frames.length > 1) hasAnimation = true;
        if (layer.randomStart) hasRandomStart = true;
        const layerDur =
          layer.loopCount > 0
            ? Math.min(600, layer.frames.length * layer.repeat * layer.loopCount)
            : layer.frames.length * layer.repeat;
        duration = Math.max(duration, layerDur);
        let padLeft = 0;
        let padRight = 0;
        let padTop = 0;
        let padBottom = 0;
        if (planets.length && layer.index >= 0 && layer.index < planets.length) {
          let cumH = 0;
          let cumR = 0;
          let cur = layer.index;
          for (let guard = 0; cur >= 0 && guard < planets.length; guard++) {
            const p = planets[cur];
            cumH += Number(p.height) || 0;
            cumR += Math.abs(Number(p.radius) || 0);
            cur = p.parent;
          }
          const half = visSize / 2;
          const shiftY = -cumH * half;
          const rx = cumR * visSize;
          const ry = cumR * half;
          padLeft = rx;
          padRight = rx;
          padTop = Math.max(0, -shiftY) + ry;
          padBottom = Math.max(0, shiftY) + ry;
        } else if (visType === "furniture_party_beamer" && layer.index >= 2) {
          const reach = visSize === 32 ? 15 : 31;
          padLeft = reach;
          padRight = reach;
          padTop = reach;
          padBottom = reach;
        }
        for (const f of layer.frames) {
          if (!f) continue;
          if (f.x - padLeft < minX) minX = f.x - padLeft;
          if (f.y - padTop < minY) minY = f.y - padTop;
          if (f.x + f.sprite.width + padRight > maxX) maxX = f.x + f.sprite.width + padRight;
          if (f.y + f.sprite.height + padBottom > maxY) maxY = f.y + f.sprite.height + padBottom;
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
        hasRandomStart,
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
      visType,
      logicType,
      directions,
      states,
      transitions,
      colorsById,
      layerTags,
      layerMeta,
      specialTags,
      planets: planets.length ? planets : null,
      particleSystems: particleSystems && particleSystems.size ? particleSystems : null,
      particleSystemsBySize: particleSystemsBySize.size ? particleSystemsBySize : null,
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

  function renderSceneIntoBounds(
    scene,
    frameIndex,
    unionBounds,
    pad = 2,
    particleRunner = null,
    reuseCanvas = null,
    vizRunner = null
  ) {
    const width = Math.max(1, Math.ceil(unionBounds.width) + pad * 2);
    const height = Math.max(1, Math.ceil(unionBounds.height) + pad * 2);
    const canvas =
      reuseCanvas && reuseCanvas.width === width && reuseCanvas.height === height
        ? reuseCanvas
        : createCanvas(width, height);
    const ctx = canvas.getContext("2d");

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = false;

    const ox = -Math.floor(unionBounds.minX) + pad;
    const oy = -Math.floor(unionBounds.minY) + pad;
    ctx.translate(ox, oy);

    let ordered = scene.layers;
    let transforms = null;
    if (vizRunner) {
      transforms = new Array(scene.layers.length);
      for (let i = 0; i < scene.layers.length; i++) {
        transforms[i] = vizRunner.getLayerTransform(scene.layers[i].index);
      }
      if (vizRunner.hasDynamicZ) {
        const items = scene.layers.map((layer, i) => ({
          layer,
          tr: transforms[i],
          dz: layer.z + (transforms[i] ? transforms[i].dz : 0),
        }));
        items.sort((a, b) => a.dz - b.dz || a.layer.index - b.layer.index);
        ordered = items.map((it) => it.layer);
        transforms = items.map((it) => it.tr);
      }
    }

    let drewParticles = false;
    for (let i = 0; i < ordered.length; i++) {
      const layer = ordered[i];
      if (particleRunner) {
        if (layer.index === particleRunner.canvasId) {
          particleRunner.draw(ctx, layer.alpha, layer.compositeOp);
          drewParticles = true;
          continue;
        }
        if (particleRunner.hidesLayer(layer.index)) {
          continue;
        }
      }
      const f = resolveLayerFrame(layer, frameIndex);
      if (!f) continue;
      const liftY = particleRunner ? particleRunner.getSpriteOffset(layer.index) : null;
      const tr = transforms ? transforms[i] : null;

      ctx.save();
      ctx.globalAlpha = layer.alpha;
      ctx.globalCompositeOperation = layer.compositeOp || "source-over";
      ctx.translate(
        f.x + (tr ? tr.dx : 0) + (f.flipH ? f.sprite.width : 0),
        f.y + (tr ? tr.dy : 0) + (liftY != null ? liftY : 0) + (f.flipV ? f.sprite.height : 0)
      );
      ctx.scale(f.flipH ? -1 : 1, f.flipV ? -1 : 1);
      ctx.drawImage(f.sprite, 0, 0);
      ctx.restore();
    }
    if (particleRunner && !drewParticles) {
      particleRunner.draw(ctx, 1, "lighter");
    }

    return { canvas, ctx, width, height };
  }

  function renderSceneCropped(scene, frameIndex, pad = 2, particleRunner = null, vizRunner = null) {
    return renderSceneIntoBounds(scene, frameIndex, scene.bounds, pad, particleRunner, null, vizRunner);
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

  async function encodeApng(frames, width, height, onProgress) {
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

    const total = frames.length;
    const compressedList = new Array(total);
    const compressedCache = new Map();
    const concurrency = Math.min(6, total);
    let nextIdx = 0;
    let done = 0;

    async function worker() {
      for (;;) {
        const i = nextIdx++;
        if (i >= total) return;
        const rgba = frames[i].rgba;
        let p = compressedCache.get(rgba);
        if (!p) {
          p = deflateBytes(rgbaToScanlines(rgba, width, height));
          compressedCache.set(rgba, p);
        }
        compressedList[i] = await p;
        done++;
        if (typeof onProgress === "function") onProgress(done / total);
      }
    }

    await Promise.all(Array.from({ length: concurrency }, worker));

    let seq = 0;
    for (let i = 0; i < total; i++) {
      const f = frames[i];
      const compressed = compressedList[i];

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

  async function copySceneFrame(scene, frameIndex = 0, particleRunner = null, vizRunner = null) {
    if (!scene) throw new Error("Kopyalanacak sahne yok.");
    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.write !== "function" ||
      typeof ClipboardItem === "undefined"
    ) {
      throw new Error("Tarayıcı pano görsel kopyalamayı desteklemiyor.");
    }
    const blobPromise = exportSceneBlob(scene, {
      animated: false,
      currentFrame: frameIndex,
      particleRunner,
      vizRunner,
    });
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
      const raw = renderSceneCropped(
        scene,
        currentFrame,
        2,
        options.particleRunner || null,
        options.vizRunner || null
      );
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

    if (options.particleConfig) {
      const { system, emitter, canvasLayer } = options.particleConfig;
      const runner = createParticleRunner(system, emitter, canvasLayer);
      let unionBounds = scene.bounds;
      if (!canvasLayer) {
        const physScale = system.size / PS_FULL_SIZE;
        const dirY = emitter.direction > 0 ? 1 : emitter.direction < 0 ? -1 : 0;
        const rocketRise =
          dirY < 0
            ? Math.min(200, Math.abs(emitter.force) * PS_TIME_STEP * emitter.fuseTime * physScale)
            : 0;
        const reach = system.offsetY * physScale + rocketRise + 100 * physScale;
        const minX = Math.min(scene.bounds.minX, -125);
        const maxX = Math.max(scene.bounds.maxX, 125);
        const minY = Math.min(scene.bounds.minY, -reach);
        const maxY = scene.bounds.maxY;
        unionBounds = { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
      }

      const MAX_PARTICLE_APNG_TICKS = 260;
      const rawFrames = [];
      let workCanvas = null;
      let w = 0;
      let h = 0;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -1;
      let maxY = -1;

      for (let t = 0; t < MAX_PARTICLE_APNG_TICKS; t++) {
        const rendered = renderSceneIntoBounds(scene, t, unionBounds, 2, runner, workCanvas);
        workCanvas = rendered.canvas;
        w = rendered.width;
        h = rendered.height;
        const rgba = new Uint8ClampedArray(rendered.ctx.getImageData(0, 0, w, h).data);
        for (let y = 0; y < h; y++) {
          const row = y * w * 4;
          for (let x = 0; x < w; x++) {
            if (rgba[row + x * 4 + 3] > 0) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        const alive = runner.step(true);
        rawFrames.push({
          rgba,
          delayMs: alive ? Math.round(PS_UPDATE_INTERVAL_MS) : 450,
        });
        if (!alive) break;
      }

      if (rawFrames.length <= 1) {
        return exportSceneBlob(scene, {
          animated: false,
          currentFrame,
          particleRunner: runner,
        });
      }

      let cropX = 0;
      let cropY = 0;
      let cropW = w;
      let cropH = h;
      if (maxX >= minX && maxY >= minY) {
        cropX = Math.max(0, minX - 1);
        cropY = Math.max(0, minY - 1);
        cropW = Math.min(w - cropX, maxX - minX + 3);
        cropH = Math.min(h - cropY, maxY - minY + 3);
      }

      const encodedFrames =
        cropX === 0 && cropY === 0 && cropW === w && cropH === h
          ? rawFrames
          : rawFrames.map((fr) => {
              const out = new Uint8ClampedArray(cropW * cropH * 4);
              for (let y = 0; y < cropH; y++) {
                const srcStart = ((cropY + y) * w + cropX) * 4;
                out.set(fr.rgba.subarray(srcStart, srcStart + cropW * 4), y * cropW * 4);
              }
              return { rgba: out, delayMs: fr.delayMs };
            });

      return encodeApng(encodedFrames, cropW, cropH);
    }

    // Ardışık özdeş kareleri tek karede birleştir (maks. 120 benzersiz kare)
    const unique = [];
    let prevSig = null;
    const totalTicks = Math.max(1, scene.duration);
    for (let t = 0; t < totalTicks; t++) {
      let sig = "";
      for (let i = 0; i < scene.layers.length; i++) {
        const layer = scene.layers[i];
        sig += (i ? "," : "") + resolveLayerFrameIndex(layer, t);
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

  async function exportCollageBlob(entries, options = {}) {
    const rendered = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (!e || !e.scene) continue;
      const raw = renderSceneCropped(e.scene, e.frameIndex || 0, 2);
      const t = trimCanvasTransparent(raw.canvas, 1);
      if (t.width > 0 && t.height > 0) rendered.push(t);
    }
    if (!rendered.length) throw new Error("Dışa aktarılacak sahne yok.");
    if (rendered.length === 1) {
      return exportSceneBlob(entries.find((e) => e && e.scene).scene, { animated: false, currentFrame: 0 });
    }
    const maxCols = Math.max(1, options.maxCols || 6);
    const cols = Math.min(rendered.length, maxCols);
    const rows = Math.ceil(rendered.length / cols);
    const gap = 12;
    const pad = 12;
    let cellW = 0;
    let cellH = 0;
    for (const r of rendered) {
      if (r.width > cellW) cellW = r.width;
      if (r.height > cellH) cellH = r.height;
    }
    const outW = pad * 2 + cols * cellW + (cols - 1) * gap;
    const outH = pad * 2 + rows * cellH + (rows - 1) * gap;
    const out = createCanvas(outW, outH);
    const ctx = out.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, outW, outH);
    for (let i = 0; i < rendered.length; i++) {
      const r = rendered[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const dx = pad + col * (cellW + gap) + Math.round((cellW - r.width) / 2);
      const dy = pad + row * (cellH + gap) + (cellH - r.height);
      ctx.drawImage(r.canvas, dx, dy);
    }
    if (typeof out.toBlob === "function") {
      const blob = await new Promise((resolve) => {
        try {
          out.toBlob((b) => resolve(b || null), "image/png");
        } catch {
          resolve(null);
        }
      });
      if (blob) return blob;
    }
    const rgba = ctx.getImageData(0, 0, outW, outH).data;
    return encodeApng([{ rgba, delayMs: 100 }], outW, outH);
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
            sig += (i ? "," : "") + resolveLayerFrameIndex(layer, t);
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

  /* ------------------------------------------------------------------------
   * 3B Verlet Parçacık Fiziği Motoru
   * Algoritma referansı: rustbbo (MIT License, Copyright (c) 2026 michyaraque)
   * https://github.com/michyaraque/rustbbo
   * ------------------------------------------------------------------------ */
  const PS_TIME_STEP = 0.1;
  const PS_FULL_SIZE = 64.0;
  const PS_FLOOR_Y = 10.0;
  const PS_MIN_LIFE = 10.0;
  const PS_DEFAULT_LIFE = 20.0;
  const PS_FADED = 0.5 / 255.0;
  const PS_LOOP_COOLDOWN = 16;
  const PS_UPDATE_INTERVAL_MS = 41.0;

  function psTrailLength(blend) {
    if (blend >= 1.0) return 1;
    const kept = 1.0 - blend;
    if (kept <= 0) return 1;
    return Math.max(1, Math.ceil(Math.log(PS_FADED) / Math.log(kept)));
  }

  function psCreateBody(atX, atY, atZ, vx, vy, vz) {
    return {
      ax: atX,
      ay: atY,
      az: atZ,
      lx: atX - vx * PS_TIME_STEP,
      ly: atY - vy * PS_TIME_STEP,
      lz: atZ - vz * PS_TIME_STEP,
    };
  }

  function psStepBody(b, em) {
    const f = em.airFriction;
    const c1 = 2.0 - f;
    const c2 = 1.0 - f;
    const fallY = em.gravity * PS_TIME_STEP * PS_TIME_STEP;
    const nx = b.ax * c1 - b.lx * c2;
    const ny = b.ay * c1 - b.ly * c2 + fallY;
    const nz = b.az * c1 - b.lz * c2;
    b.lx = b.ax;
    b.ly = b.ay;
    b.lz = b.az;
    b.ax = nx;
    b.ay = ny;
    b.az = nz;
  }

  function psScaleBody(b, ratio) {
    b.ax *= ratio;
    b.ay *= ratio;
    b.az *= ratio;
    b.lx *= ratio;
    b.ly *= ratio;
    b.lz *= ratio;
  }

  function psRandomSign(rng) {
    const positive = rng() < 0.5;
    const value = rng();
    return positive ? value : -value;
  }

  function psRandomDirection(shape, rng) {
    const x = psRandomSign(rng);
    let y;
    if (shape === "cone") {
      y = -(rng() + 1.0);
    } else if (shape === "plane") {
      y = 0.0;
    } else {
      y = psRandomSign(rng);
    }
    const z = psRandomSign(rng);
    const len = Math.hypot(x, y, z);
    if (len > 0) return { x: x / len, y: y / len, z: z / len };
    return { x: 0, y: 0, z: 0 };
  }

  function psParticleAlpha(p, fades) {
    if (fades && p.lifeTime > 0 && p.age / p.lifeTime > p.fadeStart) {
      const denom = p.lifeTime * (1.0 - p.fadeStart);
      if (denom <= 0) return 0;
      return Math.max(0, Math.min(1, (p.lifeTime - p.age) / denom));
    }
    return 1.0;
  }

  function createParticleRunner(system, emitter, canvasLayer, rng = Math.random) {
    const canvasFrame =
      canvasLayer && canvasLayer.frames && canvasLayer.frames[0] ? canvasLayer.frames[0] : null;
    const areaX = canvasFrame ? canvasFrame.x : 0;
    const areaY = canvasFrame ? canvasFrame.y : 0;
    const areaW = canvasFrame && canvasFrame.sprite ? canvasFrame.sprite.width : 0;
    const areaH = canvasFrame && canvasFrame.sprite ? canvasFrame.sprite.height : 0;
    const isAdditive = canvasLayer ? canvasLayer.compositeOp === "lighter" : true;
    const paints =
      (system.bgColor >>> 24) === 0xff &&
      system.blend < 1.0 &&
      areaW > 1 &&
      areaH > 1;
    const physScale = system.size / PS_FULL_SIZE;

    let trailCanvas = null;
    let trailCtx = null;
    if (paints && typeof document !== "undefined") {
      trailCanvas = createCanvas(areaW, areaH);
      trailCtx = trailCanvas.getContext("2d");
      if (trailCtx) trailCtx.imageSmoothingEnabled = false;
    }

    let body = psCreateBody(0, 0, 0, 0, 0, 0);
    let age = 0;
    let emitted = 0;
    let burning = false;
    let exploded = false;
    let particles = [];
    let fading = 0;
    let fresh = true;
    let cooldown = 0;

    function reset() {
      const dirY = emitter.direction > 0 ? 1 : emitter.direction < 0 ? -1 : 0;
      body = psCreateBody(0, 0, 0, 0, dirY * emitter.force, 0);
      age = 0;
      emitted = 0;
      burning = false;
      exploded = false;
      particles = [];
      fading = 0;
      fresh = true;
      cooldown = 0;
      if (trailCtx) trailCtx.clearRect(0, 0, areaW, areaH);
    }

    function isEmissionActive() {
      return age <= emitter.fuseTime || emitted < emitter.maxParticles || particles.length > 0;
    }

    function release() {
      if (!emitter.particles.length) return;
      const kindIdx = Math.floor(rng() * emitter.particles.length);
      const kindObj = emitter.particles[kindIdx];
      const kindLife = kindObj ? kindObj.lifeTime : PS_DEFAULT_LIFE;
      for (let i = 0; i < emitter.particlesPerFrame; i++) {
        const dir = psRandomDirection(emitter.shape, rng);
        particles.push({
          body: psCreateBody(
            body.ax,
            body.ay,
            body.az,
            dir.x * emitter.energy,
            dir.y * emitter.energy,
            dir.z * emitter.energy
          ),
          kind: kindIdx,
          age: 0,
          lifeTime: Math.floor(rng() * kindLife + PS_MIN_LIFE),
          fadeStart: 0.5 + rng() * 0.5,
        });
        emitted++;
      }
    }

    function updateTrailCanvas() {
      if (!trailCtx) return;
      if (fresh) {
        trailCtx.clearRect(0, 0, areaW, areaH);
        fresh = false;
      } else {
        const kept = 1.0 - system.blend;
        trailCtx.save();
        trailCtx.globalCompositeOperation = "destination-in";
        trailCtx.fillStyle = `rgba(0,0,0,${kept})`;
        trailCtx.fillRect(0, 0, areaW, areaH);
        trailCtx.restore();
      }
      trailCtx.save();
      trailCtx.imageSmoothingEnabled = false;
      trailCtx.globalCompositeOperation = isAdditive ? "lighter" : "source-over";
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const kind = emitter.particles[p.kind];
        if (!kind || !kind.frames.length) continue;
        const fr = kind.frames[p.age % kind.frames.length];
        if (!fr || !fr.sprite) continue;
        const sp = isAdditive ? getAdditiveSprite(fr.sprite) : fr.sprite;
        const a = psParticleAlpha(p, kind.fades);
        if (a <= 0) continue;
        const sx = Math.floor(fr.dx - areaX + (p.body.ax - p.body.az) * physScale);
        const sy = Math.floor(
          fr.dy - areaY - system.offsetY * physScale + (p.body.ay + (p.body.ax + p.body.az) / 2.0) * physScale
        );
        trailCtx.globalAlpha = a;
        if (fr.flipH || fr.flipV) {
          trailCtx.save();
          trailCtx.translate(sx + (fr.flipH ? sp.width : 0), sy + (fr.flipV ? sp.height : 0));
          trailCtx.scale(fr.flipH ? -1 : 1, fr.flipV ? -1 : 1);
          trailCtx.drawImage(sp, 0, 0);
          trailCtx.restore();
        } else {
          trailCtx.drawImage(sp, sx, sy);
        }
      }
      trailCtx.restore();
    }

    function fadeTrailCanvas() {
      if (!trailCtx) return;
      const kept = 1.0 - system.blend;
      trailCtx.save();
      trailCtx.globalCompositeOperation = "destination-in";
      trailCtx.fillStyle = `rgba(0,0,0,${kept})`;
      trailCtx.fillRect(0, 0, areaW, areaH);
      trailCtx.restore();
    }

    function step(noLoop = false) {
      if (!isEmissionActive()) {
        if (fading > 0) {
          fading--;
          if (paints) fadeTrailCanvas();
          return true;
        }
        if (!noLoop) {
          cooldown++;
          if (cooldown >= PS_LOOP_COOLDOWN) reset();
        }
        return false;
      }

      exploded = exploded || burning;
      age += 1;
      const more = emitted < emitter.maxParticles;
      if (age === emitter.fuseTime || (emitter.fuseTime <= 0 && !burning)) {
        burning = true;
        if (emitter.fuseTime <= 0) exploded = true;
        if (more && age > 1) release();
      }
      if (age <= emitter.fuseTime || emitted < emitter.maxParticles) {
        psStepBody(body, emitter);
      }
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.age += 1;
        psStepBody(p.body, emitter);
      }
      const next = [];
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (p.body.ay <= PS_FLOOR_Y && p.age <= p.lifeTime) {
          next.push(p);
        }
      }
      particles = next;
      if (age > emitter.fuseTime && emitted < emitter.maxParticles && age % emitter.burstPulse === 0) {
        release();
      }
      if (paints && exploded) {
        fading = psTrailLength(system.blend);
        updateTrailCanvas();
      }
      return true;
    }

    function getSpriteOffset(layerIndex) {
      if (emitter.spriteId === layerIndex) {
        return body.ay * physScale;
      }
      return null;
    }

    function hidesLayer(layerIndex) {
      return (exploded && emitter.spriteId === layerIndex) || system.canvasId === layerIndex;
    }

    function draw(ctx, layerAlpha = 1, layerCompositeOp = "lighter") {
      if (!ctx || (!exploded && fading <= 0)) return;
      ctx.save();
      if (paints && trailCanvas) {
        ctx.globalAlpha = layerAlpha;
        ctx.globalCompositeOperation = layerCompositeOp || "source-over";
        ctx.drawImage(trailCanvas, areaX, areaY);
      } else {
        ctx.globalCompositeOperation = layerCompositeOp || "lighter";
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const kind = emitter.particles[p.kind];
          if (!kind || !kind.frames.length) continue;
          const fr = kind.frames[p.age % kind.frames.length];
          if (!fr || !fr.sprite) continue;
          const a = layerAlpha * psParticleAlpha(p, kind.fades);
          if (a <= 0) continue;
          const sp = isAdditive ? getAdditiveSprite(fr.sprite) : fr.sprite;
          const px = Math.floor((p.body.ax - p.body.az) * physScale) + fr.dx;
          const py =
            Math.floor((p.body.ay + (p.body.ax + p.body.az) / 2.0 - system.offsetY) * physScale) +
            fr.dy;
          ctx.globalAlpha = a;
          if (fr.flipH || fr.flipV) {
            ctx.save();
            ctx.translate(px + (fr.flipH ? sp.width : 0), py + (fr.flipV ? sp.height : 0));
            ctx.scale(fr.flipH ? -1 : 1, fr.flipV ? -1 : 1);
            ctx.drawImage(sp, 0, 0);
            ctx.restore();
          } else {
            ctx.drawImage(sp, px, py);
          }
        }
      }
      ctx.restore();
    }

    reset();

    return {
      canvasId: system.canvasId,
      reset,
      step,
      draw,
      getSpriteOffset,
      hidesLayer,
      getState: () => ({ age, emitted, burning, exploded, count: particles.length, fading, body: { ...body } }),
    };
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
    if (!ctx || !scene || !(cssW > 0) || !(cssH > 0)) return { scale: 1, ox: 0, oy: 0, totalScale: dpr };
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

    const activePr = viewOpts && viewOpts.particleRunner ? viewOpts.particleRunner : null;
    const activeVz = viewOpts && viewOpts.vizRunner ? viewOpts.vizRunner : null;
    let ordered = scene.layers;
    let transforms = null;
    if (activeVz) {
      transforms = new Array(scene.layers.length);
      for (let i = 0; i < scene.layers.length; i++) {
        transforms[i] = activeVz.getLayerTransform(scene.layers[i].index);
      }
      if (activeVz.hasDynamicZ) {
        const items = scene.layers.map((layer, i) => ({
          layer,
          tr: transforms[i],
          dz: layer.z + (transforms[i] ? transforms[i].dz : 0),
        }));
        items.sort((a, b) => a.dz - b.dz || a.layer.index - b.layer.index);
        ordered = items.map((it) => it.layer);
        transforms = items.map((it) => it.tr);
      }
    }
    let drewParticles = false;
    for (let i = 0; i < ordered.length; i++) {
      const layer = ordered[i];
      if (activePr) {
        if (layer.index === activePr.canvasId) {
          activePr.draw(ctx, layer.alpha, layer.compositeOp);
          drewParticles = true;
          continue;
        }
        if (activePr.hidesLayer(layer.index)) {
          continue;
        }
      }
      const f = resolveLayerFrame(layer, frameIndex);
      if (!f) continue;
      const liftY = activePr ? activePr.getSpriteOffset(layer.index) : null;
      const tr = transforms ? transforms[i] : null;

      ctx.save();
      ctx.globalAlpha = layer.alpha;
      ctx.globalCompositeOperation = layer.compositeOp || "source-over";
      ctx.translate(
        f.x + (tr ? tr.dx : 0) + (f.flipH ? f.sprite.width : 0),
        f.y + (tr ? tr.dy : 0) + (liftY != null ? liftY : 0) + (f.flipV ? f.sprite.height : 0)
      );
      ctx.scale(f.flipH ? -1 : 1, f.flipV ? -1 : 1);
      ctx.drawImage(f.sprite, 0, 0);
      ctx.restore();
    }
    if (activePr && !drewParticles) {
      activePr.draw(ctx, 1, "lighter");
    }

    return { scale, ox, oy, totalScale };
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

  const GUILD_PRIMARY_COLORS = [
    "FFFFFF","EBEBEB","D4D4D4","BDBDBD","A6A6A6","8F8F8F","787878","616161","4C4C4C",
    "589A00","518E00","498000","417200","396400","315600","294800","213B00","1A2E00",
    "84DE00","7ACD00","6EB900","62A500","569100","4A7C00","3E6800","325400","274200",
    "C2EAFF","B3D8EB","A1C3D4","90ADBD","7E98A6","6D838F","5B6E78","4A5961","3A464C",
    "50C1FB","4AB2E7","43A0D1","3B8FBA","347EA3","2D6C8D","265B76","1E495F","183A4B",
    "006FCF","0066BF","005CAC","005299","004887","003E74","003461","002A4F","00213E",
    "9844E7","8C3FD5","7E39C0","7132AB","632C96","552682","48206D","3A1A58","2D1445",
    "DEA9FF","CD9CEB","B98DD4","A57DBD","916EA6","7C5F8F","685078","544061","42324C",
    "FF98E3","EB8CD1","D47EBD","BD71A8","A66394","8F557F","78486B","613A56","4C2D44",
    "F334BF","E030B0","CA2B9F","B4278E","9E227C","881D6B","72185A","5C1449","480F39",
    "FF2D2D","EB2929","D42525","BD2121","A61D1D","8F1919","781515","611111","4C0D0D",
    "FFB579","EBA770","D49665","BD865A","A6764F","8F6644","785539","61452E","4C3624",
    "EC7600","D96D00","C46200","AF5700","9A4D00","844200","6F3800","5A2D00","462300",
    "FFD601","EBC501","D4B201","BD9F01","A68B01","8F7801","786500","615100","4C4000",
    "C3AA6E","B49D65","A28D5B","917E52","7F6F48","6D5F3E","5C5034","4A412A","3A3321",
    "977641","8B6D3C","7E6236","705730","624D2A","554224","47381F","392D19","2D2313",
    "C0C0C0","B1B1B1","A0A0A0","8E8E8E","7D7D7D","6C6C6C","5A5A5A","494949","393939",
    "7A7A7A","707070","656565","5A5A5A","4F4F4F","444444","393939","2E2E2E","242424"
  ];
  const GUILD_SECONDARY_COLORS = [
    "FFFFFF","E5E5E5","BFBFBF","999999","737373","4C4C4C",
    "589A00","4F8A00","427300","355C00","284500","1A2E00",
    "84DE00","77C700","63A600","4F8500","3C6400","274200",
    "C2EAFF","AED2E5","91AFBF","748C99","576A73","3A464C",
    "50C1FB","48ADE1","3C91BC","307497","245771","183A4B",
    "006FCF","0064BA","00539B","00437C","00325D","00213E",
    "9844E7","893DCF","7233AD","5B298B","451F68","2D1445",
    "DEA9FF","C798E5","A67FBF","856599","644C73","42324C",
    "FF98E3","E589CC","BF72AA","995B88","734566","4C2D44",
    "F334BF","DA2FAC","B6278F","921F73","6E1756","480F39",
    "FF2D2D","E52828","BF2222","991B1B","731414","4C0D0D",
    "FFB579","E5A36D","BF885B","996D49","735237","4C3624",
    "EC7600","D46A00","B15800","8E4700","6A3500","462300",
    "FFD601","E5C001","BFA001","998001","736100","4C4000",
    "C3AA6E","AF9963","927F52","756642","584D32","3A3321",
    "977641","886A3A","715831","5B4727","44351D","2D2313",
    "C0C0C0","ACACAC","909090","737373","575757","393939",
    "7A7A7A","6E6E6E","5B5B5B","494949","373737","242424"
  ];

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
      actionBtn,
      animBtn,
      shadowBtn,
      zoomWrap,
      copyBtn,
      downloadBtn,
      dlMenu,
      contextMenu,
      metaEl,
      extraBtn,
      extraPanel,
    } = elements || {};
    const { onReady, onFallback } = options;

    let destroyed = false;
    let rafId = 0;
    let copyTimer = 0;
    let resizeObs = null;
    let docCloseFn = null;
    let docKeyFn = null;
    let winBlurFn = null;
    let badgeBlobUrl = null;
    let customBlobUrl = null;
    const ac = new AbortController();

    function revokeBadgeUrl() {
      if (badgeBlobUrl) {
        try {
          URL.revokeObjectURL(badgeBlobUrl);
        } catch {
          // ignore
        }
        badgeBlobUrl = null;
      }
    }

    function revokeCustomUrl() {
      if (customBlobUrl) {
        try {
          URL.revokeObjectURL(customBlobUrl);
        } catch {
          // ignore
        }
        customBlobUrl = null;
      }
    }

    function hideMenu() {
      if (contextMenu && contextMenu.menu) {
        contextMenu.menu.hidden = true;
      }
      if (dlMenu) {
        dlMenu.hidden = true;
      }
      if (extraPanel) {
        extraPanel.hidden = true;
      }
      if (extraBtn) {
        setBtnAttr(extraBtn, "aria-expanded", "false");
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
      if (actionBtn) {
        actionBtn.onclick = null;
        actionBtn.hidden = true;
      }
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
      if (extraBtn) {
        extraBtn.hidden = true;
        extraBtn.onclick = null;
      }
      if (extraPanel && typeof extraPanel.replaceChildren === "function") {
        extraPanel.hidden = true;
        extraPanel.replaceChildren();
      }
      revokeBadgeUrl();
      revokeCustomUrl();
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
        const vizMod = needsVisualizationsModule(model)
          ? await loadVisualizationsModule()
          : null;
        if (destroyed) return;

        const directions = model.directions;
        let dirIdx = Math.max(0, directions.indexOf(pickInitialDirection(model, item)));
        let showShadow = true;
        const tagColors = {};
        const tagFrames = {};
        const hiddenLayers = new Set();
        let badgeImage = null;
        let customImage = null;
        let showWiredEmblem = false;
        let badgeSeq = 0;
        let customSeq = 0;

        function getSceneOpts() {
          return {
            includeShadow: showShadow,
            tagColors,
            tagFrames,
            hiddenLayers,
            badgeImage,
            customImage,
            showWiredEmblem,
          };
        }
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
        let playbackSpeed = 1;
        let exporting = false;
        let lastTick = 0;
        let scene = null;
        let particleRunner = null;
        let particleConfig = null;
        let vizRunner = null;
        let actionCtrl = null;
        let actionQueue = null;
        let actionStepFrames = 0;
        let actionStepTarget = 0;
        let syncLayerRows = null;
        let syncInfoPane = null;
        let updateInfoFrameOnly = null;
        const stateButtons = [];
        let compactStatesMode = false;
        let stateSelectEl = null;
        let stateCountEl = null;

        function findSelfTransition(stateId) {
          const dir = directions[dirIdx];
          const opts = getSceneOpts();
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
          const opts = getSceneOpts();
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
          const opts = getSceneOpts();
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
            if (
              (sc && sc.hasAnimation) ||
              (model.particleSystems && model.particleSystems.has(visibleStates[i]))
            ) {
              animatedStates.add(visibleStates[i]);
            }
            expand(sc);
          }
          const pairs = getTransitionPairs();
          for (let i = 0; i < pairs.length; i++) {
            expand(model.buildScene(dir, pairs[i].transId, colorId, item.partcolors, opts));
          }
          if (model.particleSystemsBySize && model.particleSystemsBySize.size) {
            const psSys =
              model.particleSystemsBySize.get(model.size) ||
              model.particleSystemsBySize.values().next().value;
            const physScale = (psSys ? psSys.size : model.size) / PS_FULL_SIZE;
            let maxReachY = 180;
            for (const em of psSys ? psSys.emitters : []) {
              const dirY = em.direction > 0 ? 1 : em.direction < 0 ? -1 : 0;
              const rocketRise =
                dirY < 0
                  ? Math.min(200, Math.abs(em.force) * PS_TIME_STEP * em.fuseTime * physScale)
                  : 0;
              const reach = psSys.offsetY * physScale + rocketRise + 100 * physScale;
              if (reach > maxReachY) maxReachY = reach;
            }
            if (-maxReachY < minY) minY = -maxReachY;
            if (-125 < minX) minX = -125;
            if (125 > maxX) maxX = 125;
          }
          const width = maxX - minX;
          const height = maxY - minY;
          return width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height)
            ? { minX, minY, maxX, maxY, width, height }
            : null;
        }

        function refreshVisibleStates(preferredState) {
          const dir = directions[dirIdx];
          const opts = getSceneOpts();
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
            const baseMeta = activeTransition
              ? activeTransition.from === activeTransition.to
                ? `dir ${directions[dirIdx]} · ${activeTransition.from} → ${activeTransition.id} → ${activeTransition.to}`
                : `dir ${directions[dirIdx]} · ${activeTransition.from} → ${activeTransition.to}`
              : `dir ${directions[dirIdx]} · state ${visibleStates[stateIdx]}`;
            const showFrameInfo = Boolean(
              scene && scene.hasAnimation && (!playing || playbackSpeed !== 1) && !particleRunner
            );
            const framePart = showFrameInfo ? ` · ${frame + 1}/${scene.duration}` : "";
            const speedPart =
              scene && scene.hasAnimation && playbackSpeed !== 1 ? ` · ${playbackSpeed}×` : "";
            metaEl.textContent = baseMeta + framePart + speedPart;
          }
          if (syncInfoPane) syncInfoPane();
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
            {
              zoom: zoomMode,
              panX,
              panY,
              anchorBounds: dirBounds,
              particleRunner,
              vizRunner,
            }
          );
          if (result && result.scale) lastScale = result.scale;
        }

        function stopLoop() {
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
        }

        function stepFrame(delta) {
          if (destroyed || !scene || !scene.hasAnimation) return;
          playing = false;
          stopLoop();
          if (particleRunner) {
            if (delta > 0) {
              for (let s = 0; s < delta; s++) particleRunner.step();
              frame = (frame + delta) % Math.max(1, scene.duration);
            }
          } else if (vizRunner) {
            if (delta > 0) {
              for (let s = 0; s < delta; s++) vizRunner.step();
              frame = (frame + delta) % Math.max(1, scene.duration);
            }
          } else {
            const total = Math.max(1, scene.duration);
            frame = ((frame + delta) % total + total) % total;
          }
          updateControls();
          drawCurrent();
        }

        function cancelActionQueue() {
          actionQueue = null;
          actionStepFrames = 0;
          actionStepTarget = 0;
        }

        function applyActionStep(step) {
          if (!step) {
            cancelActionQueue();
            return;
          }
          const idx = visibleStates.indexOf(step.state);
          if (idx < 0) {
            advanceActionQueue();
            return;
          }
          stateIdx = idx;
          activeTransition = null;
          rebuildScene(!step.final);
          if (step.final) {
            cancelActionQueue();
          } else {
            actionStepFrames = 0;
            actionStepTarget = Math.max(step.minFrames || 1, scene ? scene.duration : 1);
            playing = true;
            if (scene) scene.hasAnimation = true;
            updateControls();
            startLoop();
          }
        }

        function advanceActionQueue() {
          if (!actionQueue || !actionQueue.length) {
            cancelActionQueue();
            return;
          }
          const next = actionQueue.shift();
          applyActionStep(next);
        }

        function startLoop() {
          stopLoop();
          if (!playing || !scene || !scene.hasAnimation || destroyed) return;
          lastTick = performance.now();
          let accMs = 0;
          const tick = (now) => {
            if (destroyed || !playing || !scene || !scene.hasAnimation) {
              rafId = 0;
              return;
            }
            const baseStepMs = particleRunner
              ? PS_UPDATE_INTERVAL_MS
              : vizRunner && vizRunner.stepMs
                ? vizRunner.stepMs
                : 1000 / ANIMATION_FPS;
            const stepMs = baseStepMs / Math.max(0.25, playbackSpeed);
            const delta = Math.max(0, Math.min(250, now - lastTick));
            lastTick = now;
            accMs += delta;
            if (accMs >= stepMs) {
              const rawSteps = Math.floor(accMs / stepMs);
              const steps = Math.min(6, rawSteps);
              accMs -= rawSteps * stepMs;
              if (activeTransition && frame + steps >= scene.duration) {
                activeTransition = null;
                rebuildScene(true);
                return;
              }
              frame = (frame + steps) % Math.max(1, scene.duration);
              if (particleRunner) {
                for (let s = 0; s < steps; s++) particleRunner.step();
              }
              if (vizRunner) {
                for (let s = 0; s < steps; s++) vizRunner.step();
              }
              if (actionQueue) {
                actionStepFrames += steps;
                if (actionStepFrames >= actionStepTarget) {
                  advanceActionQueue();
                  return;
                }
              }
              drawCurrent();
              if (updateInfoFrameOnly) updateInfoFrameOnly();
            }
            rafId = requestAnimationFrame(tick);
          };
          rafId = requestAnimationFrame(tick);
        }

        function rebuildScene(autoPlayIfAnimated) {
          const dir = directions[dirIdx];
          const stateId = activeTransition ? activeTransition.id : visibleStates[stateIdx];
          const next = model.buildScene(dir, stateId, colorId, item.partcolors, getSceneOpts());
          if (!next) return false;
          scene = next;
          frame = 0;
          const psSys = model.particleSystemsBySize
            ? model.particleSystemsBySize.get(model.size) ||
              model.particleSystemsBySize.values().next().value
            : null;
          const emCfg = psSys ? psSys.emittersById.get(stateId) : null;
          if (psSys && emCfg) {
            const canvasLayer =
              psSys.canvasId != null
                ? scene.layers.find((l) => l.index === psSys.canvasId) || null
                : null;
            particleRunner = createParticleRunner(psSys, emCfg, canvasLayer);
            particleConfig = { system: psSys, emitter: emCfg, canvasLayer };
            scene.hasAnimation = true;
          } else {
            particleRunner = null;
            particleConfig = null;
          }
          if (vizMod && model.planets && model.planets.length) {
            vizRunner = vizMod.createPlanetRunner(model.planets, model.size || 64);
            scene.hasAnimation = true;
          } else if (
            vizMod &&
            model.visType === "furniture_party_beamer" &&
            stateId !== 0
          ) {
            vizRunner = vizMod.createBeamsRunner(model.size || 64, scene.layers.length);
            scene.hasAnimation = true;
          } else {
            vizRunner = null;
          }
          if (activeTransition) {
            playing = scene.hasAnimation;
          } else if (autoPlayIfAnimated) {
            playing = scene.hasAnimation;
          } else if (!scene.hasAnimation) {
            playing = false;
          }
          updateControls();
          drawCurrent();
          if (syncLayerRows) syncLayerRows();
          if (playing && scene.hasAnimation) startLoop();
          else stopLoop();
          return true;
        }

        function syncActionButton() {
          if (!actionBtn) return;
          if (vizMod && typeof vizMod.createActionController === "function") {
            actionCtrl = vizMod.createActionController(
              model.visType,
              model.logicType,
              visibleStates
            );
          } else {
            actionCtrl = null;
          }
          if (actionCtrl) {
            actionBtn.textContent = actionCtrl.label;
            actionBtn.hidden = false;
            actionBtn.disabled = false;
            actionBtn.onclick = () => {
              if (destroyed || !actionCtrl) return;
              const seq = actionCtrl.buildSequence(directions[dirIdx]);
              if (!seq || !seq.length) return;
              actionQueue = seq.slice();
              advanceActionQueue();
            };
          } else {
            actionBtn.hidden = true;
            actionBtn.disabled = true;
            actionBtn.onclick = null;
          }
        }

        function switchToState(nextIdx, opts = {}) {
          cancelActionQueue();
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
            const transScene = model.buildScene(dir, trans.id, colorId, item.partcolors, getSceneOpts());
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

        function hasDlMenuOptions() {
          return getTransitionPairs().length > 0 || directions.length > 1 || visibleStates.length > 1;
        }

        function openDlMenu() {
          if (!dlMenu || typeof dlMenu.replaceChildren !== "function") return;
          const pairs = getTransitionPairs();
          if (!hasDlMenuOptions()) {
            doDirectDownload();
            return;
          }
          dlMenu.replaceChildren();
          const dir = directions[dirIdx];
          const curState = visibleStates[stateIdx];
          const opts = getSceneOpts();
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

          if (directions.length > 1) {
            addOpt(`Tüm yönler kolaj (${directions.length})`, () => {
              runExport(async () => {
                const list = directions.map((d) => ({
                  scene: model.buildScene(d, curState, colorId, item.partcolors, opts),
                  frameIndex: 0,
                }));
                return exportCollageBlob(list, { maxCols: 4 });
              }, `s${curState}_all_dirs`);
            });
          }

          if (visibleStates.length > 1) {
            const cappedStates = visibleStates.slice(0, 24);
            const lbl =
              visibleStates.length > 24
                ? `Durumlar kolaj (ilk 24/${visibleStates.length})`
                : `Tüm durumlar kolaj (${visibleStates.length})`;
            addOpt(lbl, () => {
              runExport(async () => {
                const list = cappedStates.map((s) => ({
                  scene: model.buildScene(dir, s, colorId, item.partcolors, opts),
                  frameIndex: 0,
                }));
                return exportCollageBlob(list, { maxCols: 6 });
              }, `all_states`);
            });
          }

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
            syncActionButton();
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

        // Özel katman kontrolleri (Ayarlar: COLOR1/2, BADGE, wired_emblem, sayı/süre + Katmanlar + Bilgi)
        const sTags = model.specialTags || {};
        const layerMeta = Array.isArray(model.layerMeta) ? model.layerMeta : [];
        const hasSettingsTab = Boolean(sTags.any);
        const hasLayersTab = layerMeta.length > 1;
        const hasInfoTab = true;
        if (extraBtn && extraPanel && (hasSettingsTab || hasLayersTab || hasInfoTab) && typeof extraPanel.replaceChildren === "function") {
          extraPanel.replaceChildren();
          extraBtn.hidden = false;
          setBtnAttr(extraBtn, "aria-expanded", "false");
          extraBtn.onclick = (e) => {
            e.stopPropagation();
            const open = extraPanel.hidden;
            if (dlMenu) dlMenu.hidden = true;
            if (contextMenu && contextMenu.menu) contextMenu.menu.hidden = true;
            extraPanel.hidden = !open;
            setBtnAttr(extraBtn, "aria-expanded", String(open));
            if (open && syncInfoPane) syncInfoPane();
          };
          extraPanel.onclick = (e) => e.stopPropagation();

          const applyExtraChange = () => {
            dirBounds = computeDirBounds();
            rebuildScene(false);
          };

          const settingsPane = document.createElement("div");
          settingsPane.className = "ep-pane";
          const layersPane = document.createElement("div");
          layersPane.className = "ep-pane";
          const infoPane = document.createElement("div");
          infoPane.className = "ep-pane";

          const tabDefs = [];
          if (hasSettingsTab) tabDefs.push({ key: "settings", label: "Ayarlar", pane: settingsPane });
          if (hasLayersTab) tabDefs.push({ key: "layers", label: `Katmanlar (${layerMeta.length})`, pane: layersPane });
          if (hasInfoTab) tabDefs.push({ key: "info", label: "Bilgi", pane: infoPane });

          if (tabDefs.length > 1) {
            const mainTabs = document.createElement("div");
            mainTabs.className = "ep-tabs ep-main-tabs";
            const tabBtns = [];
            const showPane = (which) => {
              for (let i = 0; i < tabDefs.length; i++) {
                const isAct = tabDefs[i].key === which;
                tabDefs[i].pane.hidden = !isAct;
                setBtnAttr(tabBtns[i], "aria-pressed", String(isAct));
              }
              if (which === "info" && syncInfoPane) syncInfoPane();
            };
            for (const td of tabDefs) {
              const btn = document.createElement("button");
              btn.type = "button";
              btn.textContent = td.label;
              btn.onclick = () => showPane(td.key);
              tabBtns.push(btn);
              mainTabs.append(btn);
            }
            extraPanel.append(mainTabs, ...tabDefs.map((t) => t.pane));
            showPane(tabDefs[0].key);
          } else {
            extraPanel.append(tabDefs[0].pane);
          }

          let syncWiredBtn = null;
          let syncWiredLayerCb = null;

          if (hasSettingsTab) {
          if (sTags.color1 || sTags.color2) {
            const sec = document.createElement("div");
            sec.className = "ep-sec";
            const head = document.createElement("div");
            head.className = "ep-head";
            const tabs = document.createElement("div");
            tabs.className = "ep-tabs";
            const resetBtn = document.createElement("button");
            resetBtn.type = "button";
            resetBtn.className = "ep-link";
            resetBtn.textContent = "Sıfırla";
            const grid = document.createElement("div");
            grid.className = "ep-palette";

            let activeTag = sTags.color1 ? "COLOR1" : "COLOR2";
            const tabBtns = [];

            const renderPalette = () => {
              const colors = activeTag === "COLOR1" ? GUILD_PRIMARY_COLORS : GUILD_SECONDARY_COLORS;
              const cols = activeTag === "COLOR1" ? 9 : 6;
              grid.style.gridTemplateColumns = `repeat(${cols},16px)`;
              grid.replaceChildren();
              for (const b of tabBtns) {
                setBtnAttr(b.el, "aria-pressed", String(b.tag === activeTag));
              }
              const cur = (tagColors[activeTag] || "").toUpperCase();
              for (let i = 0; i < colors.length; i++) {
                const hex = colors[i];
                const sw = document.createElement("button");
                sw.type = "button";
                sw.className = "ep-sw";
                sw.style.background = `#${hex}`;
                sw.title = `#${hex}`;
                setBtnAttr(sw, "aria-label", `#${hex}`);
                if (cur === hex) setBtnAttr(sw, "aria-pressed", "true");
                sw.onclick = () => {
                  tagColors[activeTag] = hex;
                  renderPalette();
                  applyExtraChange();
                };
                grid.append(sw);
              }
            };

            const addTab = (tag, label) => {
              const b = document.createElement("button");
              b.type = "button";
              b.textContent = label;
              b.onclick = () => {
                activeTag = tag;
                renderPalette();
              };
              tabBtns.push({ tag, el: b });
              tabs.append(b);
            };
            if (sTags.color1) addTab("COLOR1", "Ana Renk");
            if (sTags.color2) addTab("COLOR2", "İkincil Renk");

            resetBtn.onclick = () => {
              delete tagColors.COLOR1;
              delete tagColors.COLOR2;
              renderPalette();
              applyExtraChange();
            };

            head.append(tabs, resetBtn);
            sec.append(head, grid);
            settingsPane.append(sec);
            renderPalette();
          }

          if (sTags.badge) {
            const sec = document.createElement("div");
            sec.className = "ep-sec";
            const lbl = document.createElement("label");
            lbl.className = "ep-title";
            lbl.textContent = "Rozet kodu";
            const row = document.createElement("div");
            row.className = "ep-row";
            const inp = document.createElement("input");
            inp.type = "text";
            inp.placeholder = "Örn. ADM, HC1";
            inp.autocomplete = "off";
            const goBtn = document.createElement("button");
            goBtn.type = "button";
            goBtn.textContent = "Ekle";
            const clrBtn = document.createElement("button");
            clrBtn.type = "button";
            clrBtn.className = "ep-clr";
            clrBtn.textContent = "×";
            clrBtn.title = "Rozeti temizle";
            const msg = document.createElement("small");
            msg.className = "ep-msg";

            const loadBadge = async () => {
              const rawCode = inp.value.trim().replace(/[^a-zA-Z0-9_-]/g, "");
              if (!rawCode) {
                revokeBadgeUrl();
                badgeImage = null;
                msg.textContent = "";
                applyExtraChange();
                return;
              }
              const seq = ++badgeSeq;
              msg.textContent = "Yükleniyor…";
              goBtn.disabled = true;
              try {
                let blob = null;
                const upperCode = rawCode.toUpperCase();
                const candidates = upperCode !== rawCode ? [rawCode, upperCode] : [rawCode];
                for (const code of candidates) {
                  for (const ext of [".gif", ".png"]) {
                    const target = `https://images.habbo.com/c_images/album1584/${encodeURIComponent(code)}${ext}`;
                    const res = await fetch(target, { mode: "cors", signal: ac.signal });
                    if (res.ok) {
                      const b = await res.blob();
                      if (b && b.size > 0 && /^image\//.test(b.type || "image/")) {
                        blob = b;
                        break;
                      }
                    }
                  }
                  if (blob) break;
                }
                if (destroyed || seq !== badgeSeq) return;
                if (!blob) {
                  msg.textContent = "Rozet bulunamadı.";
                  return;
                }
                const nextUrl = URL.createObjectURL(blob);
                const img = new Image();
                await new Promise((resolve, reject) => {
                  img.onload = resolve;
                  img.onerror = reject;
                  img.src = nextUrl;
                });
                if (destroyed || seq !== badgeSeq) {
                  URL.revokeObjectURL(nextUrl);
                  return;
                }
                revokeBadgeUrl();
                badgeBlobUrl = nextUrl;
                badgeImage = img;
                msg.textContent = `${rawCode} uygulandı.`;
                applyExtraChange();
              } catch {
                if (!destroyed && seq === badgeSeq) msg.textContent = "Rozet yüklenemedi.";
              } finally {
                if (!destroyed && seq === badgeSeq) goBtn.disabled = false;
              }
            };

            goBtn.onclick = loadBadge;
            inp.onkeydown = (e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                loadBadge();
              }
            };
            clrBtn.onclick = () => {
              inp.value = "";
              ++badgeSeq;
              revokeBadgeUrl();
              badgeImage = null;
              msg.textContent = "";
              applyExtraChange();
            };

            row.append(inp, goBtn, clrBtn);
            sec.append(lbl, row, msg);
            settingsPane.append(sec);
          }

          if (sTags.thumbnail || sTags.brandedImage) {
            const sec = document.createElement("div");
            sec.className = "ep-sec";
            const lbl = document.createElement("span");
            lbl.className = "ep-title";
            lbl.textContent = sTags.thumbnail ? "Ekran / çerçeve görseli" : "Pano görseli";
            const fileInp = document.createElement("input");
            fileInp.type = "file";
            fileInp.accept = "image/*";
            fileInp.hidden = true;
            const row = document.createElement("div");
            row.className = "ep-row";
            const pickBtn = document.createElement("button");
            pickBtn.type = "button";
            pickBtn.className = "ep-file-btn";
            pickBtn.textContent = "Görsel seç";
            const clrBtn = document.createElement("button");
            clrBtn.type = "button";
            clrBtn.className = "ep-clr";
            clrBtn.textContent = "×";
            clrBtn.title = "Görseli temizle";
            const msg = document.createElement("small");
            msg.className = "ep-msg";

            pickBtn.onclick = () => fileInp.click();
            fileInp.onchange = async () => {
              const file = fileInp.files && fileInp.files[0];
              if (!file) return;
              const seq = ++customSeq;
              msg.textContent = "Yükleniyor…";
              try {
                const nextUrl = URL.createObjectURL(file);
                const img = new Image();
                await new Promise((resolve, reject) => {
                  img.onload = resolve;
                  img.onerror = reject;
                  img.src = nextUrl;
                });
                if (destroyed || seq !== customSeq) {
                  URL.revokeObjectURL(nextUrl);
                  return;
                }
                revokeCustomUrl();
                customBlobUrl = nextUrl;
                customImage = img;
                msg.textContent = file.name.slice(0, 26);
                applyExtraChange();
              } catch {
                if (!destroyed && seq === customSeq) msg.textContent = "Görsel yüklenemedi.";
              }
            };
            clrBtn.onclick = () => {
              fileInp.value = "";
              ++customSeq;
              revokeCustomUrl();
              customImage = null;
              msg.textContent = "";
              applyExtraChange();
            };

            row.append(pickBtn, clrBtn);
            sec.append(lbl, fileInp, row, msg);
            settingsPane.append(sec);
          }

          if (sTags.wiredEmblem) {
            const sec = document.createElement("div");
            sec.className = "ep-sec";
            const tBtn = document.createElement("button");
            tBtn.type = "button";
            tBtn.className = "ep-toggle";
            const syncEmblem = () => {
              tBtn.textContent = showWiredEmblem
                ? 'Wired "W" amblemi: Açık'
                : 'Wired "W" amblemi: Gizli';
              setBtnAttr(tBtn, "aria-pressed", String(showWiredEmblem));
              if (syncWiredLayerCb) syncWiredLayerCb();
            };
            syncWiredBtn = syncEmblem;
            tBtn.onclick = () => {
              showWiredEmblem = !showWiredEmblem;
              syncEmblem();
              applyExtraChange();
            };
            syncEmblem();
            sec.append(tBtn);
            settingsPane.append(sec);
          }

          const addDigitSection = (tags, title, labels, colonBeforeTag) => {
            if (!Array.isArray(tags) || !tags.length) return;
            const sec = document.createElement("div");
            sec.className = "ep-sec";
            const head = document.createElement("div");
            head.className = "ep-head";
            const lbl = document.createElement("span");
            lbl.className = "ep-title";
            lbl.textContent = title;
            const resetBtn = document.createElement("button");
            resetBtn.type = "button";
            resetBtn.className = "ep-link";
            resetBtn.textContent = "Sıfırla";
            const row = document.createElement("div");
            row.className = "ep-digits";
            const selects = [];
            const hasMin = tags.some(
              (t) => t === "ten_minutes_sprite" || t === "minutes_sprite"
            );
            const hasSec = tags.some(
              (t) => t === "ten_seconds_sprite" || t === "seconds_sprite"
            );

            for (let i = 0; i < tags.length; i++) {
              const tag = tags[i];
              if (colonBeforeTag && tag === colonBeforeTag && hasMin && hasSec) {
                const colon = document.createElement("span");
                colon.className = "ep-colon";
                colon.textContent = ":";
                colon.setAttribute?.("aria-hidden", "true");
                row.append(colon);
              }
              const sel = document.createElement("select");
              sel.className = "ep-digit";
              const tagLabel = labels[tag] || tag;
              sel.title = tagLabel;
              setBtnAttr(sel, "aria-label", tagLabel);
              for (let d = 0; d <= 9; d++) {
                const opt = document.createElement("option");
                opt.value = String(d);
                opt.textContent = String(d);
                sel.append(opt);
              }
              sel.value = tagFrames[tag] != null ? String(tagFrames[tag]) : "0";
              sel.onchange = () => {
                tagFrames[tag] = Number(sel.value);
                applyExtraChange();
              };
              selects.push({ tag, sel });
              row.append(sel);
            }

            resetBtn.onclick = () => {
              for (const item of selects) {
                delete tagFrames[item.tag];
                item.sel.value = "0";
              }
              applyExtraChange();
            };

            head.append(lbl, resetBtn);
            sec.append(head, row);
            settingsPane.append(sec);
          };

          addDigitSection(sTags.scoreTags, "Sayı (0–9)", {
            hundreds_sprite: "Yüzler",
            tens_sprite: "Onlar",
            ones_sprite: "Birler",
          });
          addDigitSection(
            sTags.timerTags,
            "Süre (dk:sn)",
            {
              ten_minutes_sprite: "Dakika (onlar)",
              minutes_sprite: "Dakika (birler)",
              ten_seconds_sprite: "Saniye (onlar)",
              seconds_sprite: "Saniye (birler)",
            },
            "ten_seconds_sprite"
          );
          }

          if (hasLayersTab) {
            const sec = document.createElement("div");
            sec.className = "ep-sec";
            const head = document.createElement("div");
            head.className = "ep-head";
            const titleEl = document.createElement("span");
            titleEl.className = "ep-title";
            titleEl.textContent = `Katmanlar (${layerMeta.length})`;
            const resetBtn = document.createElement("button");
            resetBtn.type = "button";
            resetBtn.className = "ep-link";
            resetBtn.textContent = "Sıfırla";
            const listEl = document.createElement("div");
            listEl.className = "ep-layers";
            const cbs = [];

            for (let i = 0; i < layerMeta.length; i++) {
              const lm = layerMeta[i];
              const row = document.createElement("label");
              row.className = "ep-layer";
              const cb = document.createElement("input");
              cb.type = "checkbox";
              const isWired = lm.tag === "wired_emblem";
              cb.checked = isWired ? showWiredEmblem && !hiddenLayers.has(lm.index) : !hiddenLayers.has(lm.index);
              const nameSpan = document.createElement("span");
              nameSpan.className = "ep-layer-name";
              nameSpan.textContent = lm.tag
                ? `${lm.index + 1} · ${lm.tag}`
                : `Katman ${lm.index + 1} (${lm.letter})`;
              cb.onchange = () => {
                if (isWired) {
                  showWiredEmblem = cb.checked;
                  if (cb.checked) hiddenLayers.delete(lm.index);
                  if (syncWiredBtn) syncWiredBtn();
                } else if (cb.checked) {
                  hiddenLayers.delete(lm.index);
                } else {
                  hiddenLayers.add(lm.index);
                }
                applyExtraChange();
                if (syncLayerRows) syncLayerRows();
              };
              if (isWired) {
                syncWiredLayerCb = () => {
                  cb.checked = showWiredEmblem && !hiddenLayers.has(lm.index);
                };
              }
              row.append(cb, nameSpan);
              const hints = [];
              if (lm.ink === "ADD") hints.push("Işık");
              if (lm.alpha < 255) hints.push("Saydam");
              if (hints.length) {
                const hEl = document.createElement("small");
                hEl.className = "ep-layer-hint";
                hEl.textContent = hints.join(" · ");
                row.append(hEl);
              }
              cbs.push({ lm, cb, row, isWired });
              listEl.append(row);
            }

            syncLayerRows = () => {
              const dir = directions[dirIdx];
              const stateId = activeTransition ? activeTransition.id : visibleStates[stateIdx];
              const probe = model.buildScene(dir, stateId, colorId, item.partcolors, {
                ...getSceneOpts(),
                hiddenLayers: new Set(),
                showWiredEmblem: true,
              });
              const activeIds = new Set();
              if (probe && Array.isArray(probe.layers)) {
                for (const l of probe.layers) {
                  if (!l.isShadow && l.index >= 0) activeIds.add(l.index);
                }
              }
              let activeCheckedCount = 0;
              for (const entry of cbs) {
                const isActive = activeIds.has(entry.lm.index);
                entry.row.classList?.toggle?.("is-inactive", !isActive);
                entry.row.title = isActive ? "" : "Bu durum/yönde çizilmiyor";
                if (isActive && entry.cb.checked) activeCheckedCount++;
              }
              for (const entry of cbs) {
                const isActive = activeIds.has(entry.lm.index);
                entry.cb.disabled = isActive && entry.cb.checked && activeCheckedCount <= 1;
              }
            };

            resetBtn.onclick = () => {
              hiddenLayers.clear();
              showWiredEmblem = false;
              for (const entry of cbs) {
                entry.cb.checked = entry.isWired ? false : true;
              }
              if (syncWiredBtn) syncWiredBtn();
              applyExtraChange();
              if (syncLayerRows) syncLayerRows();
            };

            syncLayerRows();
            head.append(titleEl, resetBtn);
            sec.append(head, listEl);
            layersPane.append(sec);
          }

          if (hasInfoTab) {
            const playSec = document.createElement("div");
            playSec.className = "ep-sec";
            const playTitle = document.createElement("span");
            playTitle.className = "ep-title";
            playTitle.textContent = "Oynatma";

            const stepRow = document.createElement("div");
            stepRow.className = "ep-step-row";
            const prevFrameBtn = document.createElement("button");
            prevFrameBtn.type = "button";
            prevFrameBtn.className = "ep-step-btn";
            prevFrameBtn.textContent = "‹";
            prevFrameBtn.title = "Önceki kare ( , )";
            setBtnAttr(prevFrameBtn, "aria-label", "Önceki kare");
            prevFrameBtn.onclick = () => stepFrame(-1);

            const frameCountEl = document.createElement("span");
            frameCountEl.className = "ep-frame-count";
            frameCountEl.textContent = "1 / 1";

            const nextFrameBtn = document.createElement("button");
            nextFrameBtn.type = "button";
            nextFrameBtn.className = "ep-step-btn";
            nextFrameBtn.textContent = "›";
            nextFrameBtn.title = "Sonraki kare ( . )";
            setBtnAttr(nextFrameBtn, "aria-label", "Sonraki kare");
            nextFrameBtn.onclick = () => stepFrame(1);

            stepRow.append(prevFrameBtn, frameCountEl, nextFrameBtn);

            const speedTabs = document.createElement("div");
            speedTabs.className = "ep-tabs ep-speed-tabs";
            const speeds = [0.5, 1, 2];
            const speedBtns = speeds.map((sp) => {
              const b = document.createElement("button");
              b.type = "button";
              b.textContent = `${sp}×`;
              b.onclick = () => {
                playbackSpeed = sp;
                updateControls();
                if (playing && scene && scene.hasAnimation) startLoop();
              };
              speedTabs.append(b);
              return { sp, b };
            });
            playSec.append(playTitle, stepRow, speedTabs);

            const metaSec = document.createElement("div");
            metaSec.className = "ep-sec";
            const metaTitle = document.createElement("span");
            metaTitle.className = "ep-title";
            metaTitle.textContent = "SWF Özeti";
            const infoGrid = document.createElement("dl");
            infoGrid.className = "ep-info";
            const addInfoRow = (label, value) => {
              const dt = document.createElement("dt");
              dt.textContent = label;
              const dd = document.createElement("dd");
              dd.textContent = value;
              dd.title = value;
              infoGrid.append(dt, dd);
            };
            addInfoRow("Görselleştirme", model.visType || "—");
            addInfoRow("Mantık", model.logicType || "—");
            addInfoRow("Ölçek", String(model.size));
            addInfoRow("Yönler", directions.join(", "));
            addInfoRow("Durumlar", String(visibleStates.length));
            addInfoRow("Geçişler", String((model.transitions || []).length));
            addInfoRow("Parçacık", model.particleSystemsBySize ? "Var" : "Yok");
            metaSec.append(metaTitle, infoGrid);

            const layMetaSec = document.createElement("div");
            layMetaSec.className = "ep-sec";
            const layMetaTitle = document.createElement("span");
            layMetaTitle.className = "ep-title";
            layMetaTitle.textContent = `Katman Detayı (${layerMeta.length})`;
            const layMetaList = document.createElement("div");
            layMetaList.className = "ep-layer-meta";
            for (let i = 0; i < layerMeta.length; i++) {
              const lm = layerMeta[i];
              const r = document.createElement("div");
              r.className = "ep-lm-row";
              const name = document.createElement("span");
              name.className = "ep-lm-letter";
              name.textContent = lm.letter;
              const details = [];
              if (lm.ink) details.push(lm.ink);
              if (lm.alpha < 255) details.push(`α${lm.alpha}`);
              if (lm.tag) details.push(lm.tag);
              const desc = document.createElement("span");
              desc.className = "ep-lm-desc";
              desc.textContent = details.length ? details.join(" · ") : "normal";
              desc.title = desc.textContent;
              r.append(name, desc);
              layMetaList.append(r);
            }
            layMetaSec.append(layMetaTitle, layMetaList);

            infoPane.append(playSec, metaSec, layMetaSec);

            updateInfoFrameOnly = () => {
              if (!scene) return;
              if (particleRunner) {
                frameCountEl.textContent = "Parçacık";
              } else {
                frameCountEl.textContent = `${frame + 1} / ${Math.max(1, scene.duration)}`;
              }
            };

            syncInfoPane = () => {
              const hasAnim = Boolean(scene && scene.hasAnimation);
              playSec.hidden = !hasAnim;
              if (hasAnim) {
                updateInfoFrameOnly();
                prevFrameBtn.disabled = Boolean(particleRunner);
                for (const item of speedBtns) {
                  setBtnAttr(item.b, "aria-pressed", String(item.sp === playbackSpeed));
                }
              }
            };
            syncInfoPane();
          }
        } else {
          if (extraBtn) extraBtn.hidden = true;
          if (extraPanel) extraPanel.hidden = true;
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
            cancelActionQueue();
            const prevState = visibleStates[stateIdx];
            activeTransition = null;
            dirIdx = (dirIdx + 1) % directions.length;
            refreshVisibleStates(prevState);
            buildStatePill();
            syncActionButton();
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
            await copySceneFrame(scene, frame, particleRunner, vizRunner);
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
            () =>
              exportSceneBlob(scene, {
                animated,
                currentFrame: frame,
                particleRunner,
                particleConfig,
                vizRunner,
              }),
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
            if (dlMenu && hasDlMenuOptions()) {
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
          if (extraPanel && !extraPanel.hidden) {
            if (!extraPanel.contains?.(e.target) && e.target !== extraBtn && !extraBtn?.contains?.(e.target)) {
              extraPanel.hidden = true;
              if (extraBtn) setBtnAttr(extraBtn, "aria-expanded", "false");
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
          } else if (e.key === ",") {
            if (scene && scene.hasAnimation && !particleRunner) {
              e.preventDefault();
              stepFrame(-1);
            }
          } else if (e.key === ".") {
            if (scene && scene.hasAnimation) {
              e.preventDefault();
              stepFrame(1);
            }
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
    encodeApng,
    exportSceneBlob,
    exportTransitionApng,
    copySceneFrame,
    mountDetail,
    createListLoader,
    prefetchSwf,
    _internal: {
      compositeFromInk,
      resolveLayerFrameIndex,
      resolveLayerFrame,
    },
  };
})();
