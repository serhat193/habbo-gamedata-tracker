/* Lazy-loaded interactive Mannequin Preview for clothing / NFT furnis in imager.html.
 * Renders directly onto #mqCanvas with 5-layer Habbo mannequin depth interleaving,
 * full animation playback, and APNG/PNG export reusing #swfCopy / #swfDownload / #swfAnim.
 */
window.MannequinPreview = (() => {
  "use strict";

  const FRAME_DELAY_MS = 83;

  const PRESETS = {
    head: {
      layers: { hd: "img/mannequins/head.png" },
      dir: 4,
      mx: 34,
      my: 38,
      label: "Kafa",
    },
    torso: {
      layers: { bd: "img/mannequins/torso.png" },
      dir: 4,
      mx: 34,
      my: 49,
      label: "Gövde",
    },
    fullfront: {
      layers: {
        stand: "img/mannequins/fullfront_stand.png",
        lh: "img/mannequins/fullfront_lh.png?v=2",
        bd: "img/mannequins/fullfront_bd.png",
        hd: "img/mannequins/fullfront_hd.png",
        rh: "img/mannequins/fullfront_rh.png?v=2",
      },
      dir: 4,
      mx: 27,
      my: 38,
      label: "Tam Boy (Ön)",
    },
    fullback: {
      layers: {
        stand: "img/mannequins/fullback_stand.png",
        lh: "img/mannequins/fullback_lh.png",
        bd: "img/mannequins/fullback_bd.png",
        hd: "img/mannequins/fullback_hd.png",
        rh: "img/mannequins/fullback_rh.png",
      },
      dir: 0,
      mx: 31,
      my: 39,
      label: "Tam Boy (Arka)",
    },
  };

  const HEAD_CATS = new Set(["ha", "hr", "he", "ea", "fa", "hd"]);
  const TORSO_CATS = new Set(["ch", "cc", "ca", "cp", "wa"]);
  const DEFAULT_HEX = {
    "1": ["FFCB98", "6799CC"],
    "2": ["9A5D2E", "4481E5"],
    "3": ["2F8CE9", "FF9211"],
  };

  const imgCache = new Map();

  function loadImage(src) {
    if (imgCache.has(src)) return imgCache.get(src);
    const p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    }).catch((err) => {
      imgCache.delete(src);
      throw err;
    });
    imgCache.set(src, p);
    return p;
  }

  async function loadPresetLayers(key) {
    const preset = PRESETS[key] || PRESETS.fullfront;
    const out = {};
    const entries = Object.entries(preset.layers || {});
    await Promise.all(
      entries.map(async ([slot, src]) => {
        out[slot] = await loadImage(src);
      })
    );
    return out;
  }

  function pickDefaultMannequin(hits) {
    const cats = new Set();
    let hasBodySkin = false;
    for (const h of hits || []) {
      if (!h || !h.cat) continue;
      cats.add(h.cat);
      if (
        h.cat === "hd" &&
        Array.isArray(h.set?.p) &&
        h.set.p.some((p) => p[0] === "bd")
      ) {
        hasBodySkin = true;
      }
    }
    if (!cats.size) return "fullfront";
    if (hasBodySkin) return "fullfront";
    let allHead = true;
    let allTorso = true;
    for (const c of cats) {
      if (!HEAD_CATS.has(c)) allHead = false;
      if (!TORSO_CATS.has(c)) allTorso = false;
    }
    if (allHead) return "head";
    if (allTorso) return "torso";
    return "fullfront";
  }

  function getMaxColorChannels(sets) {
    let maxCh = 0;
    for (const h of sets) {
      const s = h.set;
      if (!s || !s.col) continue;
      if (maxCh < 1) maxCh = 1;
      if (Array.isArray(s.p) && s.p.some((p) => Number(p[2]) === 1 && Number(p[3]) >= 2)) {
        return 2;
      }
    }
    return maxCh;
  }

  function groupHitsByCat(hits, gender) {
    const byCat = new Map();
    for (const h of hits) {
      const g = h.set?.g;
      if (gender && g && g !== "U" && g !== gender) continue;
      if (!byCat.has(h.cat)) byCat.set(h.cat, []);
      byCat.get(h.cat).push(h);
    }
    if (!byCat.size) {
      for (const h of hits) {
        if (!byCat.has(h.cat)) byCat.set(h.cat, []);
        byCat.get(h.cat).push(h);
      }
    }
    return byCat;
  }

  function selectActiveSets(hits, gender, selectedByCat) {
    const byCat = groupHitsByCat(hits, gender);
    const out = [];
    for (const [cat, list] of byCat.entries()) {
      const idx = selectedByCat ? (selectedByCat.get(cat) || 0) : 0;
      const safeIdx = ((idx % list.length) + list.length) % list.length;
      out.push(list[safeIdx]);
    }
    return out;
  }

  // Matches site/avatar.js palette ordering exactly: filter sel === 1, keep original order.
  function getPaletteSwatches(avatarData, paletteId) {
    const raw = avatarData?.palettes?.[String(paletteId)];
    if (!raw) return [];
    const entries = Array.isArray(raw) ? raw : Object.values(raw);
    const selectable = entries.filter((c) => c && c.sel === 1);
    const list = selectable.length ? selectable : entries;
    const out = [];
    for (const c of list) {
      const hex = String(Array.isArray(c) ? c[1] : c?.hex || c?.c || "")
        .replace(/^#/, "")
        .trim()
        .toUpperCase();
      if (/^[0-9A-F]{6}$/.test(hex)) {
        out.push({
          id: c && c.id != null ? Number(c.id) : null,
          hex,
          club: Number(c?.club) || 0,
        });
      }
    }
    return out;
  }

  function buildFigureForSets(sets, colorId1, colorId2) {
    const chunks = [];
    for (const h of sets) {
      if (!h || !h.cat || h.id == null) continue;
      const s = h.set;
      if (s && s.col && colorId1 != null) {
        const twoCol =
          Array.isArray(s.p) &&
          s.p.some((p) => Number(p[2]) === 1 && Number(p[3]) >= 2);
        chunks.push(
          twoCol
            ? `${h.cat}-${h.id}-${colorId1}-${colorId2 != null ? colorId2 : colorId1}`
            : `${h.cat}-${h.id}-${colorId1}`
        );
      } else {
        chunks.push(`${h.cat}-${h.id}`);
      }
    }
    return chunks.join(".");
  }

  function cropUnionFrames(rawCanvases, pad = 2) {
    const w = rawCanvases[0].width;
    const h = rawCanvases[0].height;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (const cv of rawCanvases) {
      const data = cv.getContext("2d").getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y++) {
        const row = y * w * 4;
        for (let x = 0; x < w; x++) {
          if (data[row + x * 4 + 3] > 0) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
    if (maxX < 0) return rawCanvases;
    const cx = Math.max(0, minX - pad);
    const cy = Math.max(0, minY - pad);
    const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2);
    const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2);
    return rawCanvases.map((src) => {
      const out = document.createElement("canvas");
      out.width = cw;
      out.height = ch;
      const octx = out.getContext("2d");
      octx.imageSmoothingEnabled = false;
      octx.drawImage(src, cx, cy, cw, ch, 0, 0, cw, ch);
      return out;
    });
  }

  function canvasToPngBlob(canvas) {
    return new Promise((resolve) => {
      if (typeof canvas.toBlob === "function") {
        try {
          canvas.toBlob((b) => resolve(b || null), "image/png");
          return;
        } catch {
          // ignore
        }
      }
      resolve(null);
    });
  }

  function mount(container, ctx = {}) {
    const {
      item,
      hits = [],
      avatarData,
      getEngine,
      stageCanvas,
      onStatus,
      onReady,
      onAnimChange,
      onSelectChange,
    } = ctx;
    if (!container || !Array.isArray(hits) || !hits.length || typeof getEngine !== "function") {
      return { destroy() {} };
    }

    let destroyed = false;
    let renderSeq = 0;
    let frames = [];
    let frameIdx = 0;
    let playing = true;
    let animTimer = 0;
    let presetKey = pickDefaultMannequin(hits);
    let nudgeX = 0;
    let nudgeY = 0;

    const hasMale = hits.some((h) => h.set?.g === "M");
    const hasFemale = hits.some((h) => h.set?.g === "F");
    let gender = hasMale && hasFemale ? "M" : "";
    const selectedByCat = new Map();

    let byCat = groupHitsByCat(hits, gender);
    let activeSets = selectActiveSets(hits, gender, selectedByCat);
    const notifySelection = () => {
      if (typeof onSelectChange === "function") {
        onSelectChange(new Set(activeSets.map((h) => String(h.id))));
      }
    };
    const paletteId = String(activeSets[0]?.palette || "3");
    const palSwatches = getPaletteSwatches(avatarData, paletteId);
    const firstNonClub = palSwatches.find((c) => c.club === 0) || palSwatches[0];
    const defHex = DEFAULT_HEX[paletteId] || DEFAULT_HEX["3"];
    let color1 = firstNonClub ? firstNonClub.hex : defHex[0];
    let color2 = firstNonClub ? firstNonClub.hex : defHex[1];
    let colorId1 = firstNonClub ? firstNonClub.id : null;
    let colorId2 = firstNonClub ? firstNonClub.id : null;

    function stopAnim() {
      if (animTimer) {
        clearInterval(animTimer);
        animTimer = 0;
      }
    }

    function paintCurrentFrame() {
      if (!stageCanvas || !frames.length) return;
      const src = frames[frameIdx % frames.length];
      if (!src) return;
      if (stageCanvas.width !== src.width || stageCanvas.height !== src.height) {
        stageCanvas.width = src.width;
        stageCanvas.height = src.height;
      }
      const cctx = stageCanvas.getContext("2d");
      cctx.imageSmoothingEnabled = false;
      cctx.clearRect(0, 0, src.width, src.height);
      cctx.drawImage(src, 0, 0);
      const scale = src.height > 85 ? 2 : 3;
      stageCanvas.style.width = Math.round(src.width * scale) + "px";
      stageCanvas.style.height = Math.round(src.height * scale) + "px";
    }

    function startAnimIfNeeded() {
      stopAnim();
      const hasAnim = frames.length > 1;
      if (typeof onAnimChange === "function") onAnimChange(hasAnim, hasAnim && playing);
      if (hasAnim && playing && !destroyed) {
        animTimer = setInterval(() => {
          if (destroyed || !playing || frames.length <= 1) {
            stopAnim();
            return;
          }
          frameIdx = (frameIdx + 1) % frames.length;
          paintCurrentFrame();
        }, FRAME_DELAY_MS);
      }
    }

    function togglePlay() {
      if (frames.length <= 1) return false;
      playing = !playing;
      startAnimIfNeeded();
      return playing;
    }

    const panel = document.createElement("div");
    panel.className = "mq-panel";

    const top = document.createElement("div");
    top.className = "mq-top";

    const typeRow = document.createElement("div");
    typeRow.className = "mq-row";
    const typeLbl = document.createElement("label");
    typeLbl.className = "mq-label";
    typeLbl.textContent = "Manken";
    const typeSel = document.createElement("select");
    typeSel.className = "mq-select";
    for (const [k, p] of Object.entries(PRESETS)) {
      const opt = document.createElement("option");
      opt.value = k;
      opt.textContent = p.label;
      if (k === presetKey) opt.selected = true;
      typeSel.append(opt);
    }
    typeSel.addEventListener("change", () => {
      presetKey = typeSel.value;
      nudgeX = 0;
      nudgeY = 0;
      syncNudgeUi();
      render();
    });
    typeRow.append(typeLbl, typeSel);
    top.append(typeRow);

    const nudgeRow = document.createElement("div");
    nudgeRow.className = "mq-row";
    const nudgeLbl = document.createElement("span");
    nudgeLbl.className = "mq-label";
    nudgeLbl.textContent = "Konum";
    const nudgeWrap = document.createElement("div");
    nudgeWrap.className = "mq-nudge";
    const nudgeVal = document.createElement("span");
    nudgeVal.className = "mq-hex";
    const mkNudgeBtn = (txt, title, onClick) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = txt;
      b.title = title;
      b.setAttribute("aria-label", title);
      b.onclick = onClick;
      return b;
    };
    const nudgeResetBtn = mkNudgeBtn("↺", "Konumu sıfırla", () => {
      if (nudgeX === 0 && nudgeY === 0) return;
      nudgeX = 0;
      nudgeY = 0;
      syncNudgeUi();
      render();
    });
    function syncNudgeUi() {
      const fx = nudgeX > 0 ? `+${nudgeX}` : String(nudgeX);
      const fy = nudgeY > 0 ? `+${nudgeY}` : String(nudgeY);
      nudgeVal.textContent = `${fx}, ${fy}`;
      nudgeResetBtn.disabled = nudgeX === 0 && nudgeY === 0;
    }
    const shiftNudge = (dx, dy) => {
      nudgeX += dx;
      nudgeY += dy;
      syncNudgeUi();
      render();
    };
    nudgeWrap.append(
      mkNudgeBtn("◀", "1 piksel sola", () => shiftNudge(-1, 0)),
      mkNudgeBtn("▲", "1 piksel yukarı", () => shiftNudge(0, -1)),
      mkNudgeBtn("▼", "1 piksel aşağı", () => shiftNudge(0, 1)),
      mkNudgeBtn("▶", "1 piksel sağa", () => shiftNudge(1, 0)),
      nudgeResetBtn
    );
    syncNudgeUi();
    nudgeRow.append(nudgeLbl, nudgeWrap, nudgeVal);
    top.append(nudgeRow);

    let syncGenderUi = () => {};
    let syncVariantUi = () => {};

    if (hasMale && hasFemale) {
      const gRow = document.createElement("div");
      gRow.className = "mq-row";
      const gLbl = document.createElement("span");
      gLbl.className = "mq-label";
      gLbl.textContent = "Cinsiyet";
      const gSeg = document.createElement("div");
      gSeg.className = "mq-seg";
      const btnM = document.createElement("button");
      btnM.type = "button";
      btnM.textContent = "Erkek";
      const btnF = document.createElement("button");
      btnF.type = "button";
      btnF.textContent = "Kadın";
      syncGenderUi = () => {
        btnM.setAttribute("aria-pressed", String(gender === "M"));
        btnF.setAttribute("aria-pressed", String(gender === "F"));
      };
      const switchGender = (nextG) => {
        if (gender === nextG) return;
        gender = nextG;
        byCat = groupHitsByCat(hits, gender);
        activeSets = selectActiveSets(hits, gender, selectedByCat);
        syncGenderUi();
        syncVariantUi();
        syncColorRows();
        notifySelection();
        render();
      };
      btnM.onclick = () => switchGender("M");
      btnF.onclick = () => switchGender("F");
      syncGenderUi();
      gSeg.append(btnM, btnF);
      gRow.append(gLbl, gSeg);
      top.append(gRow);
    }

    const variantRow = document.createElement("div");
    variantRow.className = "mq-row";
    const variantLbl = document.createElement("span");
    variantLbl.className = "mq-label";
    variantLbl.textContent = "Parça";
    const variantWrap = document.createElement("div");
    variantWrap.className = "mq-nudge";
    const variantInfo = document.createElement("span");
    variantInfo.className = "mq-hex";
    const stepVariant = (delta) => {
      const multi = Array.from(byCat.entries()).filter(([, list]) => list.length > 1);
      if (!multi.length) return;
      const [cat, list] = multi[0];
      const curIdx = selectedByCat.get(cat) || 0;
      const nextIdx = ((curIdx + delta) % list.length + list.length) % list.length;
      selectedByCat.set(cat, nextIdx);
      activeSets = selectActiveSets(hits, gender, selectedByCat);
      syncVariantUi();
      syncColorRows();
      notifySelection();
      render();
    };
    variantWrap.append(
      mkNudgeBtn("◀", "Önceki parça", () => stepVariant(-1)),
      mkNudgeBtn("▶", "Sonraki parça", () => stepVariant(1))
    );
    variantRow.append(variantLbl, variantWrap, variantInfo);
    syncVariantUi = () => {
      const multi = Array.from(byCat.entries()).filter(([, list]) => list.length > 1);
      if (!multi.length) {
        variantRow.hidden = true;
        return;
      }
      const [cat, list] = multi[0];
      const curIdx = ((selectedByCat.get(cat) || 0) % list.length + list.length) % list.length;
      const curItem = list[curIdx];
      variantRow.hidden = false;
      variantInfo.textContent = `#${curItem.id} (${curIdx + 1}/${list.length})`;
    };
    syncVariantUi();
    top.append(variantRow);

    function selectHit(hit) {
      if (!hit || destroyed) return;
      const hg = hit.set?.g;
      if (hasMale && hasFemale && (hg === "M" || hg === "F") && hg !== gender) {
        gender = hg;
        byCat = groupHitsByCat(hits, gender);
        syncGenderUi();
      }
      const list = byCat.get(hit.cat) || [];
      const idx = list.findIndex((x) => String(x.id) === String(hit.id));
      if (idx >= 0) selectedByCat.set(hit.cat, idx);
      activeSets = selectActiveSets(hits, gender, selectedByCat);
      syncVariantUi();
      syncColorRows();
      notifySelection();
      render();
    }

    panel.append(top);

    const swatchesBox = document.createElement("div");
    swatchesBox.className = "mq-colors";
    panel.append(swatchesBox);

    function buildSwatchRow(labelText, currentHex, onPick) {
      const row = document.createElement("div");
      row.className = "mq-row mq-row-col";
      const head = document.createElement("div");
      head.className = "mq-label-line";
      const lbl = document.createElement("span");
      lbl.className = "mq-label";
      lbl.textContent = labelText;
      const cur = document.createElement("span");
      cur.className = "mq-hex";
      cur.textContent = "#" + currentHex;
      head.append(lbl, cur);
      const wrap = document.createElement("div");
      wrap.className = "mq-swatches";
      const list = palSwatches.length
        ? palSwatches
        : [{ hex: defHex[0], club: 0 }, { hex: defHex[1], club: 0 }];
      for (const sw of list) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "mq-swatch" + (sw.club === 2 ? " is-hc" : "");
        b.style.backgroundColor = "#" + sw.hex;
        b.title = `#${sw.hex}${sw.club === 2 ? " (HC)" : ""}`;
        b.setAttribute("aria-label", b.title);
        if (sw.hex === currentHex) b.classList.add("is-active");
        b.onclick = () => {
          for (const el of wrap.children) el.classList.remove("is-active");
          b.classList.add("is-active");
          cur.textContent = "#" + sw.hex;
          onPick(sw);
          render();
        };
        wrap.append(b);
      }
      row.append(head, wrap);
      return row;
    }

    function syncColorRows() {
      swatchesBox.replaceChildren();
      const ch = getMaxColorChannels(activeSets);
      if (ch >= 1) {
        swatchesBox.append(buildSwatchRow("Renk 1", color1, (sw) => { color1 = sw.hex; colorId1 = sw.id; }));
      }
      if (ch >= 2) {
        swatchesBox.append(buildSwatchRow("Renk 2", color2, (sw) => { color2 = sw.hex; colorId2 = sw.id; }));
      }
      swatchesBox.hidden = ch === 0;
    }
    syncColorRows();

    container.replaceChildren(panel);

    async function copyPng() {
      const cur = frames[frameIdx % Math.max(1, frames.length)];
      if (!cur || destroyed) return false;
      try {
        const blob = await canvasToPngBlob(cur);
        if (!blob || !navigator.clipboard || typeof ClipboardItem === "undefined") return false;
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        return true;
      } catch {
        return false;
      }
    }

    async function downloadPng() {
      if (!frames.length || destroyed) return false;
      let blob = null;
      if (frames.length > 1 && playing && window.SwfViewer?.encodeApng) {
        const w = frames[0].width;
        const h = frames[0].height;
        const apngFrames = frames.map((cv) => ({
          rgba: cv.getContext("2d").getImageData(0, 0, w, h).data,
          delayMs: FRAME_DELAY_MS,
        }));
        blob = await window.SwfViewer.encodeApng(apngFrames, w, h);
      } else {
        const cur = frames[frameIdx % frames.length];
        blob = cur ? await canvasToPngBlob(cur) : null;
      }
      if (!blob) return false;
      const safe = String(item?.classname || "kiyafet").replace(/[^a-zA-Z0-9_-]/g, "_");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safe}_${presetKey}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return true;
    }

    async function render() {
      const seq = ++renderSeq;
      const preset = PRESETS[presetKey] || PRESETS.fullfront;
      stopAnim();
      if (typeof onStatus === "function") onStatus("Yükleniyor…");
      if (typeof onReady === "function") onReady(false);
      if (typeof onAnimChange === "function") onAnimChange(false, false);
      try {
        const [engine, mLayers] = await Promise.all([
          getEngine(),
          loadPresetLayers(presetKey),
        ]);
        if (destroyed || seq !== renderSeq) return;
        if (!engine || typeof engine.renderFrame !== "function") {
          if (typeof onStatus === "function") onStatus("Önizleme hazır değil.");
          return;
        }
        const figure = buildFigureForSets(activeSets, colorId1, colorId2);
        const frameCfg = {
          figure,
          dir: preset.dir,
          headDir: preset.dir,
          action: "std",
          scale: 1,
          headOnly: false,
          mannequin: {
            layers: mLayers,
            mx: preset.mx - nudgeX,
            my: preset.my - nudgeY,
            allowBodySkin: presetKey === "fullfront" || presetKey === "fullback",
          },
        };
        const f0 = await engine.renderFrame(frameCfg, 0);
        if (destroyed || seq !== renderSeq) return;
        if (!f0 || !f0.canvas) {
          if (typeof onStatus === "function") onStatus("Çizilemedi.");
          return;
        }
        const total = Math.max(1, Math.min(32, f0.totalFrames || 1));
        const rawFrames = [f0.canvas];
        for (let fi = 1; fi < total; fi++) {
          const fn = await engine.renderFrame(frameCfg, fi);
          if (destroyed || seq !== renderSeq) return;
          if (fn && fn.canvas) rawFrames.push(fn.canvas);
        }
        frames = cropUnionFrames(rawFrames, 2);
        frameIdx = 0;
        paintCurrentFrame();
        startAnimIfNeeded();
        if (typeof onStatus === "function") {
          onStatus(`Manken · ${preset.label}${frames.length > 1 ? ` · ${frames.length} kare` : ""}`);
        }
        if (typeof onReady === "function") onReady(true);
      } catch {
        if (!destroyed && seq === renderSeq) {
          if (typeof onStatus === "function") onStatus("Yüklenemedi.");
        }
      }
    }

    notifySelection();
    render();

    return {
      getRenderedCanvas: () => frames[frameIdx % Math.max(1, frames.length)] || null,
      getPresetKey: () => presetKey,
      isAnimated: () => frames.length > 1,
      isPlaying: () => playing,
      selectHit,
      togglePlay,
      copyPng,
      downloadPng,
      destroy() {
        destroyed = true;
        renderSeq++;
        stopAnim();
      },
    };
  }

  return { mount, PRESETS, pickDefaultMannequin };
})();
