"use strict";

(() => {
  const $ = (id) => document.getElementById(id);

  const CATEGORIES = [
    { key: "hd", label: "Yüz", required: true, groupEnd: true },
    { key: "hr", label: "Saç" },
    { key: "ha", label: "Şapka" },
    { key: "he", label: "Aksesuar" },
    { key: "ea", label: "Gözlük" },
    { key: "fa", label: "Maske", groupEnd: true },
    { key: "ch", label: "Üst", required: true },
    { key: "cp", label: "Baskı" },
    { key: "cc", label: "Ceket" },
    { key: "ca", label: "Kolye", groupEnd: true },
    { key: "lg", label: "Alt", required: true },
    { key: "sh", label: "Ayakkabı" },
    { key: "wa", label: "Kemer", groupEnd: true },
    { key: "pt", label: "Evcil" },
    { key: "mc", label: "Çeşitli" },
  ];

  const CAT_ICONS = {
    hd: "<svg aria-hidden=\"true\" class=\"lucide lucide-user\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke- stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2\" /> <circle cx=\"12\" cy=\"7\" r=\"4\" /> </svg>",
    hr: "<svg aria-hidden=\"true\" class=\"lucide lucide-scissors\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke- stroke-linecap=\"round\" stroke-linejoin=\"round\" > <circle cx=\"6\" cy=\"6\" r=\"3\" /> <path d=\"M8.12 8.12 12 12\" /> <path d=\"M20 4 8.12 15.88\" /> <circle cx=\"6\" cy=\"18\" r=\"3\" /> <path d=\"M14.8 14.8 20 20\" /> </svg>",
    ha: "<svg aria-hidden=\"true\" class=\"ico-ph\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 256 256\" fill=\"currentColor\"><path d=\"M128,24h0A104.12,104.12,0,0,0,24,128v56a24,24,0,0,0,24,24,24.11,24.11,0,0,0,14.18-4.64C74.33,194.53,95.6,184,128,184s53.67,10.52,65.81,19.35A24,24,0,0,0,232,184V128A104.12,104.12,0,0,0,128,24Zm88,104v8.87a166,166,0,0,0-40.94-18.22A167,167,0,0,0,146.19,41.9,88.14,88.14,0,0,1,216,128ZM128,44.27a152.47,152.47,0,0,1,30.4,70.46,170.85,170.85,0,0,0-60.84,0A153.31,153.31,0,0,1,128,44.27ZM109.81,41.9a167,167,0,0,0-28.87,76.76A166,166,0,0,0,40,136.88V128A88.14,88.14,0,0,1,109.81,41.9ZM211.66,191.11a8,8,0,0,1-8.44-.69C189.16,180.2,164.7,168,128,168S66.84,180.2,52.78,190.42a8,8,0,0,1-8.44.69A7.77,7.77,0,0,1,40,184V156.07a152,152,0,0,1,176,0V184A7.77,7.77,0,0,1,211.66,191.11Z\"/></svg>",
    he: "<svg aria-hidden=\"true\" class=\"lucide lucide-headphones\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke- stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3\" /> </svg>",
    ea: "<svg aria-hidden=\"true\" class=\"lucide lucide-glasses\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke- stroke-linecap=\"round\" stroke-linejoin=\"round\" > <circle cx=\"6\" cy=\"15\" r=\"4\" /> <circle cx=\"18\" cy=\"15\" r=\"4\" /> <path d=\"M14 15a2 2 0 0 0-2-2 2 2 0 0 0-2 2\" /> <path d=\"M2.5 13 5 7c.7-1.3 1.4-2 3-2\" /> <path d=\"M21.5 13 19 7c-.7-1.3-1.5-2-3-2\" /> </svg>",
    fa: "<svg aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke- stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"icon icon-tabler icons-tabler-outline icon-tabler-masks-theater\" > <path stroke=\"none\" d=\"M0 0h24v24H0z\" fill=\"none\"/> <path d=\"M13.192 9h6.616a2 2 0 0 1 1.992 2.183l-.567 6.182a4 4 0 0 1 -3.983 3.635h-1.5a4 4 0 0 1 -3.983 -3.635l-.567 -6.182a2 2 0 0 1 1.992 -2.183z\" /> <path d=\"M15 13h.01\" /> <path d=\"M18 13h.01\" /> <path d=\"M15 16.5c1 .667 2 .667 3 0\" /> <path d=\"M8.632 15.982a4.037 4.037 0 0 1 -.382 .018h-1.5a4 4 0 0 1 -3.983 -3.635l-.567 -6.182a2 2 0 0 1 1.992 -2.183h6.616a2 2 0 0 1 2 2\" /> <path d=\"M6 8h.01\" /> <path d=\"M9 8h.01\" /> <path d=\"M6 12c.764 -.51 1.528 -.63 2.291 -.36\" /> </svg>",
    ch: "<svg aria-hidden=\"true\" class=\"lucide lucide-shirt\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke- stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z\" /> </svg>",
    cp: "<svg aria-hidden=\"true\" class=\"ico-ph\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 256 256\" fill=\"currentColor\"><path d=\"M168,32H88A56.06,56.06,0,0,0,32,88v80a56.06,56.06,0,0,0,56,56h48a8.07,8.07,0,0,0,2.53-.41c26.23-8.75,76.31-58.83,85.06-85.06A8.07,8.07,0,0,0,224,136V88A56.06,56.06,0,0,0,168,32ZM48,168V88A40,40,0,0,1,88,48h80a40,40,0,0,1,40,40v40H184a56.06,56.06,0,0,0-56,56v24H88A40,40,0,0,1,48,168Zm96,35.14V184a40,40,0,0,1,40-40h19.14C191,163.5,163.5,191,144,203.14Z\"/></svg>",
    cc: "<svg aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke- stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"icon icon-tabler icons-tabler-outline icon-tabler-jacket\" > <path stroke=\"none\" d=\"M0 0h24v24H0z\" fill=\"none\"/> <path d=\"M16 3l-4 5l-4 -5\" /> <path d=\"M12 19a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2v-8.172a2 2 0 0 1 .586 -1.414l.828 -.828a2 2 0 0 0 .586 -1.414v-2.172a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v2.172a2 2 0 0 0 .586 1.414l.828 .828a2 2 0 0 1 .586 1.414v8.172a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2z\" /> <path d=\"M20 13h-3a1 1 0 0 0 -1 1v2a1 1 0 0 0 1 1h3\" /> <path d=\"M4 17h3a1 1 0 0 0 1 -1v-2a1 1 0 0 0 -1 -1h-3\" /> <path d=\"M12 19v-11\" /> </svg>",
    ca: "<svg aria-hidden=\"true\" class=\"lucide lucide-award\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke- stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526\" /> <circle cx=\"12\" cy=\"8\" r=\"6\" /> </svg>",
    lg: "<svg aria-hidden=\"true\" class=\"ico-ph\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 256 256\" fill=\"currentColor\"><path d=\"M223.88,214l-22-176A16,16,0,0,0,186,24H70A16,16,0,0,0,54.12,38l-22,176A16,16,0,0,0,48,232H88.69a16,16,0,0,0,15.51-12.06l23.8-92,23.79,91.94A16,16,0,0,0,167.31,232H208a16,16,0,0,0,15.88-18ZM192.9,95.2A32.13,32.13,0,0,1,169,72h21ZM186,40l2,16H68l2-16ZM66,72H87A32.13,32.13,0,0,1,63.1,95.2ZM88.69,216H48L61,111.73A48.08,48.08,0,0,0,103.32,72H120V95Zm78.6-.06L136,95V72h16.68A48.08,48.08,0,0,0,195,111.73L208,216Z\"/></svg>",
    sh: "<svg aria-hidden=\"true\" class=\"ico-ph\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 256 256\" fill=\"currentColor\"><path d=\"M228.65,129.11l-60.73-20.24a24,24,0,0,1-14.32-13L130.39,41.6s0-.07,0-.1A16,16,0,0,0,110.25,33L34.53,60.49A16.05,16.05,0,0,0,24,75.53V192a16,16,0,0,0,16,16H240a16,16,0,0,0,16-16V167.06A40,40,0,0,0,228.65,129.11ZM115.72,48l7.11,16.63-21.56,7.85A8,8,0,0,0,104,88a7.91,7.91,0,0,0,2.73-.49l22.4-8.14,4.74,11.07-16.6,6A8,8,0,0,0,120,112a7.91,7.91,0,0,0,2.73-.49l17.6-6.4a40.24,40.24,0,0,0,7.68,10l-14.74,5.36A8,8,0,0,0,136,136a8.14,8.14,0,0,0,2.73-.48l28-10.18,56.87,18.95A24,24,0,0,1,238.93,160H40V75.53ZM40,192h0V176H240v16Z\"/></svg>",
    wa: "<svg aria-hidden=\"true\" class=\"ico-ph\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 256 256\" fill=\"currentColor\"><path d=\"M248,160H192V96h56a8,8,0,0,0,0-16H189.83A16,16,0,0,0,176,72H112a16,16,0,0,0-13.83,8H64a8,8,0,0,0-16,0H8A8,8,0,0,0,8,96H48v64H8a8,8,0,0,0,0,16H48a8,8,0,0,0,16,0H98.17A16,16,0,0,0,112,184h64a16,16,0,0,0,13.83-8H248a8,8,0,0,0,0-16ZM64,96H96v64H64Zm48,72V88h64v32H144a8,8,0,0,0,0,16h32v31.8c0,.07,0,.13,0,.2Z\"/></svg>",
    pt: "<svg aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke- stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"icon icon-tabler icons-tabler-outline icon-tabler-paw\" > <path stroke=\"none\" d=\"M0 0h24v24H0z\" fill=\"none\"/> <path d=\"M14.7 13.5c-1.1 -2 -1.441 -2.5 -2.7 -2.5c-1.259 0 -1.736 .755 -2.836 2.747c-.942 1.703 -2.846 1.845 -3.321 3.291c-.097 .265 -.145 .677 -.143 .962c0 1.176 .787 2 1.8 2c1.259 0 3 -1 4.5 -1s3.241 1 4.5 1c1.013 0 1.8 -.823 1.8 -2c0 -.285 -.049 -.697 -.146 -.962c-.475 -1.451 -2.512 -1.835 -3.454 -3.538z\" /> <path d=\"M20.188 8.082a1.039 1.039 0 0 0 -.406 -.082h-.015c-.735 .012 -1.56 .75 -1.993 1.866c-.519 1.335 -.28 2.7 .538 3.052c.129 .055 .267 .082 .406 .082c.739 0 1.575 -.742 2.011 -1.866c.516 -1.335 .273 -2.7 -.54 -3.052z\" /> <path d=\"M9.474 9c.055 0 .109 0 .163 -.011c.944 -.128 1.533 -1.346 1.32 -2.722c-.203 -1.297 -1.047 -2.267 -1.932 -2.267c-.055 0 -.109 0 -.163 .011c-.944 .128 -1.533 1.346 -1.32 2.722c.204 1.293 1.048 2.267 1.933 2.267z\" /> <path d=\"M16.456 6.733c.214 -1.376 -.375 -2.594 -1.32 -2.722a1.164 1.164 0 0 0 -.162 -.011c-.885 0 -1.728 .97 -1.93 2.267c-.214 1.376 .375 2.594 1.32 2.722c.054 .007 .108 .011 .162 .011c.885 0 1.73 -.974 1.93 -2.267z\" /> <path d=\"M5.69 12.918c.816 -.352 1.054 -1.719 .536 -3.052c-.436 -1.124 -1.271 -1.866 -2.009 -1.866c-.14 0 -.277 .027 -.407 .082c-.816 .352 -1.054 1.719 -.536 3.052c.436 1.124 1.271 1.866 2.009 1.866c.14 0 .277 -.027 .407 -.082z\" /> </svg>",
    mc: "<svg aria-hidden=\"true\" class=\"ico-ph\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 256 256\" fill=\"currentColor\"><path d=\"M128,96a32,32,0,1,0,32,32A32,32,0,0,0,128,96Zm0,48a16,16,0,1,1,16-16A16,16,0,0,1,128,144ZM48,96a32,32,0,1,0,32,32A32,32,0,0,0,48,96Zm0,48a16,16,0,1,1,16-16A16,16,0,0,1,48,144ZM208,96a32,32,0,1,0,32,32A32,32,0,0,0,208,96Zm0,48a16,16,0,1,1,16-16A16,16,0,0,1,208,144Z\"/></svg>",
  };

  const HOTEL_DOMAINS = {
    TR: "www.habbo.com.tr",
    COM: "www.habbo.com",
    Sandbox: "sandbox.habbo.com",
  };

  const DEFAULT_FIGURE = "hr-100-61.hd-180-1.ch-210-66.lg-270-82.sh-290-80";

  const state = {
    hotel: "TR",
    data: null,
    engine: null,
    thumbLoader: null,
    figure: AvatarRenderer.parseFigureString(DEFAULT_FIGURE),
    dir: 2,
    headDir: 2,
    headRotateMode: false,
    action: "std",
    gesture: "std",
    wave: false,
    headOnly: false,
    handitem: 0,
    handMode: "crr",
    sign: -1,
    scale: 2,
    playing: true,
    frame: 0,
    detectedFrames: 1,
    animTimer: null,
    activeCat: "hr",
    genderFilter: "all",
    hcOnly: false,
    colorFilter: "all",
    sort: "group-asc",
    search: "",
    colorMemory: {},
    renderSeq: 0,
  };

  function getHotel() {
    const sel = $("hotel");
    if (sel && HOTEL_DOMAINS[sel.value]) return sel.value;
    const h = new URLSearchParams(location.search).get("hotel");
    return HOTEL_DOMAINS[h] ? h : "TR";
  }

  function setStatus(msg, show = true) {
    const el = $("stageStatus");
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !show || !msg;
  }

  function currentFigureString() {
    return AvatarRenderer.stringifyFigure(state.figure);
  }

  function getRenderConfig(overrides = {}) {
    return {
      figure: currentFigureString(),
      dir: state.dir,
      headDir: state.headDir,
      action: state.action,
      gesture: state.gesture,
      wave: state.wave,
      carry: state.handMode === "crr" ? state.handitem : 0,
      drink: state.handMode === "drk" ? state.handitem : 0,
      sign: state.sign,
      headOnly: state.headOnly,
      scale: state.scale,
      ...overrides,
    };
  }

  function updateFigurePreview() {
    const code = currentFigureString();
    const el = $("figPreview");
    if (el) el.textContent = code || "—";
  }

  function updateAnimationControls() {
    const cfg = getRenderConfig();
    const count = Math.max(AvatarRenderer.getAnimationFrameCount(cfg), state.detectedFrames || 1);
    const isAnim = count > 1;
    const dlLabel = $("dlLabel");
    const dlBtn = $("dlBtn");
    if (dlLabel) dlLabel.textContent = isAnim ? "APNG" : "PNG";
    if (dlBtn) dlBtn.title = isAnim ? "Animasyonlu APNG indir" : "PNG indir";
    const playBtn = $("playBtn");
    if (playBtn) {
      playBtn.hidden = !isAnim;
      playBtn.innerHTML = state.playing
        ? '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>'
        : '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
    }
    clearInterval(state.animTimer);
    state.animTimer = null;
    if (count > 1 && state.playing) {
      const ms = state.action === "wlk" || state.wave || count >= 4 ? 83 : 100;
      state.animTimer = setInterval(() => {
        state.frame = (state.frame + 1) % count;
        drawAvatar(true);
      }, ms);
    } else {
      state.frame = 0;
    }
  }

  async function drawAvatar(isAnimTick = false) {
    if (!state.engine) return;
    const seq = ++state.renderSeq;
    if (!isAnimTick) setStatus("Çiziliyor…", true);
    try {
      const { canvas, totalFrames } = await state.engine.renderFrame(getRenderConfig(), state.frame);
      if (seq !== state.renderSeq) return;
      const target = $("avatarCanvas");
      if (target) {
        if (target.width !== canvas.width || target.height !== canvas.height) {
          target.width = canvas.width;
          target.height = canvas.height;
        }
        const ctx = target.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, target.width, target.height);
        ctx.drawImage(canvas, 0, 0);
      }
      if (!isAnimTick) {
        setStatus("", false);
        const tf = Math.max(1, Number(totalFrames) || 1);
        if (tf !== state.detectedFrames) {
          state.detectedFrames = tf;
          updateAnimationControls();
        }
      }
    } catch (err) {
      if (seq !== state.renderSeq) return;
      console.error(err);
      setStatus("Çizim hatası", true);
    }
  }

  function refreshAll() {
    updateFigurePreview();
    updateAnimationControls();
    drawAvatar(false);
  }

  /* ------------------------------------------------------------------------
   * Gardırop UI (Kategoriler, Izgara, Palet)
   * ------------------------------------------------------------------------ */
  function buildCategories() {
    const bar = $("catBar");
    if (!bar) return;
    bar.replaceChildren();
    for (const cat of CATEGORIES) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "av-cat-btn";
      b.role = "tab";
      b.dataset.cat = cat.key;
      b.title = cat.label;
      b.setAttribute("aria-label", cat.label);
      b.innerHTML = CAT_ICONS[cat.key] || "";
      b.setAttribute("aria-selected", String(cat.key === state.activeCat));
      b.addEventListener("click", () => {
        if (state.activeCat === cat.key) return;
        state.activeCat = cat.key;
        for (const el of bar.querySelectorAll(".av-cat-btn")) {
          el.setAttribute("aria-selected", String(el.dataset.cat === state.activeCat));
        }
        renderPalette();
        renderPartGrid();
      });
      bar.append(b);
      if (cat.groupEnd) {
        const sep = document.createElement("span");
        sep.className = "av-cat-sep";
        sep.setAttribute("aria-hidden", "true");
        bar.append(sep);
      }
    }
  }

  function getSelectedSet(catKey) {
    if (!state.data || !state.engine) return null;
    const sel = state.figure[catKey];
    if (!sel) return null;
    return state.engine.setByTypeAndId.get(catKey)?.get(sel.id) || null;
  }

  function setHasTwoColors(setObj) {
    if (!setObj || !Array.isArray(setObj.p)) return false;
    return setObj.p.some((p) => Number(p[2]) === 1 && Number(p[3]) === 2);
  }

  function getDefaultColorId(catKey) {
    const st = state.data?.settypes?.[catKey];
    if (!st) return null;
    const pal = state.data.palettes?.[st.palette] || [];
    const first = pal.find((c) => c.sel === 1 && c.club === 0) || pal[0];
    return first ? first.id : null;
  }

  function syncColorMemoryFromFigure(fig) {
    if (!fig) return;
    for (const [catKey, entry] of Object.entries(fig)) {
      if (!entry || !Array.isArray(entry.colors)) continue;
      const cur = state.colorMemory[catKey] ? state.colorMemory[catKey].slice() : [null, null];
      if (entry.colors[0] != null) cur[0] = entry.colors[0];
      if (entry.colors[1] != null) cur[1] = entry.colors[1];
      state.colorMemory[catKey] = cur;
    }
  }

  function getRememberedColors(catKey) {
    const def = getDefaultColorId(catKey);
    const mem = state.colorMemory[catKey] || [];
    const cur = state.figure[catKey]?.colors || [];
    const c1 = mem[0] ?? cur[0] ?? def;
    const c2 = mem[1] ?? cur[1] ?? c1;
    return [c1, c2];
  }

  function getActiveColorHexes(catKey) {
    const [c1, c2] = getRememberedColors(catKey);
    const hex1 = state.engine ? state.engine.getColorHex(catKey, c1) : null;
    const hex2 = state.engine ? state.engine.getColorHex(catKey, c2) : hex1;
    return [hex1, hex2];
  }

  function buildPalettePanel(catKey, slotIndex, title, pal, activeColorId, hasColor2, enabled, emptyText) {
    const panel = document.createElement("div");
    panel.className = "av-palette-panel" + (enabled ? "" : " is-muted");

    const head = document.createElement("div");
    head.className = "av-palette-head";
    const label = document.createElement("span");
    label.className = "av-opt-label";
    label.textContent = title;
    const hexEl = document.createElement("span");
    hexEl.className = "av-color-hex";
    const activeObj = enabled ? pal.find((c) => c.id === activeColorId) : null;
    hexEl.textContent = enabled ? (activeObj ? "#" + activeObj.hex : "") : emptyText;
    head.append(label, hexEl);

    const grid = document.createElement("div");
    grid.className = "av-palette-grid";
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", title);

    const frag = document.createDocumentFragment();
    for (const c of pal) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.disabled = !enabled;
      btn.className = "av-swatch" + (c.club === 2 ? " is-hc" : "");
      btn.style.backgroundColor = "#" + c.hex;
      btn.title = `#${c.hex}${c.club === 2 ? " (HC)" : ""}`;
      btn.setAttribute("aria-label", btn.title);
      btn.setAttribute("aria-pressed", String(enabled && c.id === activeColorId));
      btn.addEventListener("click", () => {
        if (!enabled || !state.figure[catKey]) return;
        const [mem1, mem2] = getRememberedColors(catKey);
        const next1 = slotIndex === 0 ? c.id : mem1;
        const next2 = slotIndex === 1 ? c.id : mem2;
        state.colorMemory[catKey] = [next1, next2];
        const cols = hasColor2 ? [next1, next2].filter((v) => v != null) : [next1].filter((v) => v != null);
        state.figure[catKey].colors = cols;
        renderPalette();
        const [newHex1, newHex2] = getActiveColorHexes(catKey);
        if (state.thumbLoader) state.thumbLoader.recolorAll(newHex1, newHex2);
        refreshAll();
      });
      frag.append(btn);
    }
    grid.append(frag);
    panel.append(head, grid);
    return panel;
  }

  function renderPalette() {
    const card = $("paletteCard");
    const panels = $("palettePanels");
    if (!card || !panels || !state.data) return;

    const catKey = state.activeCat;
    const setObj = getSelectedSet(catKey);
    const hasColor1 = Boolean(setObj && Number(setObj.col) === 1);
    const hasColor2 = Boolean(hasColor1 && setHasTwoColors(setObj));

    const st = state.data.settypes?.[catKey];
    const pal = st ? (state.data.palettes?.[st.palette] || []).filter((c) => c.sel === 1) : [];
    const [mem1, mem2] = getRememberedColors(catKey);
    const c1 = state.figure[catKey]?.colors?.[0] ?? mem1;
    const c2 = state.figure[catKey]?.colors?.[1] ?? mem2 ?? c1;

    card.hidden = false;
    panels.className = "av-palette-panels";
    panels.replaceChildren(
      buildPalettePanel(catKey, 0, "Renk 1", pal, c1, hasColor2, hasColor1, !setObj ? "Parça seçin" : "Yok"),
      buildPalettePanel(catKey, 1, "Renk 2", pal, c2, hasColor2, hasColor2, "Yok")
    );
  }

  function renderPartGrid() {
    const grid = $("partGrid");
    const countEl = $("partCount");
    if (!grid || !state.data || !state.engine) return;
    if (state.thumbLoader) state.thumbLoader.reset();
    grid.setAttribute("aria-busy", "false");

    const catKey = state.activeCat;
    const catMeta = CATEGORIES.find((c) => c.key === catKey);
    const allSets = state.data.settypes?.[catKey]?.sets || [];
    const q = state.search.trim().toLowerCase();

    const setGroupRank = (s) => (s.s === 1 ? 2 : s.c === 2 ? 0 : 1);
    const filtered = allSets
      .filter((s) => {
        if (s.sel !== 1) return false;
        if (state.genderFilter !== "all" && s.g !== "U" && s.g !== state.genderFilter) return false;
        if (state.hcOnly && s.c !== 2) return false;
        if (state.colorFilter === "0" && Number(s.col) !== 0) return false;
        if (state.colorFilter === "1" && (Number(s.col) !== 1 || setHasTwoColors(s))) return false;
        if (state.colorFilter === "2" && (Number(s.col) !== 1 || !setHasTwoColors(s))) return false;
        if (q && !String(s.id).includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (state.sort === "group-asc") {
          return setGroupRank(a) - setGroupRank(b) || a.id - b.id;
        }
        if (state.sort === "group-desc") {
          return setGroupRank(a) - setGroupRank(b) || b.id - a.id;
        }
        if (state.sort === "id-desc") return b.id - a.id;
        return a.id - b.id;
      });

    if (countEl) countEl.textContent = `${filtered.length} parça`;

    const currentId = state.figure[catKey]?.id ?? null;
    const [hex1, hex2] = getActiveColorHexes(catKey);
    const tileItems = [];

    grid.replaceChildren();
    const frag = document.createDocumentFragment();

    // Opsiyonel kategorilerde "Kaldır (×)" kutucuğu
    if (!catMeta?.required && !q && !state.hcOnly) {
      const noneBtn = document.createElement("button");
      noneBtn.type = "button";
      noneBtn.className = "av-tile av-tile-none";
      noneBtn.title = "Kaldır";
      noneBtn.setAttribute("aria-label", `${catMeta?.label || catKey} kaldır`);
      noneBtn.setAttribute("aria-pressed", String(currentId === null));
      noneBtn.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
      noneBtn.addEventListener("click", () => {
        delete state.figure[catKey];
        renderPalette();
        for (const el of grid.querySelectorAll(".av-tile")) {
          el.setAttribute("aria-pressed", String(el === noneBtn));
        }
        refreshAll();
      });
      frag.append(noneBtn);
    }

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "av-empty";
      empty.textContent = "Eşleşen parça bulunamadı.";
      frag.append(empty);
      grid.append(frag);
      return;
    }

    for (const setObj of filtered) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "av-tile";
      btn.dataset.id = String(setObj.id);
      btn.title = `${catMeta?.label || catKey} #${setObj.id}${setObj.c === 2 ? " (HC)" : ""}`;
      btn.setAttribute("aria-pressed", String(currentId === setObj.id));

      const cv = document.createElement("canvas");
      cv.width = 56;
      cv.height = 56;
      btn.append(cv);
      btn.classList.add("is-loading");

      const idTag = document.createElement("span");
      idTag.className = "av-tile-id";
      idTag.textContent = String(setObj.id);
      btn.append(idTag);

      if (setObj.c === 2) {
        const hc = document.createElement("span");
        hc.className = "av-tile-hc";
        hc.textContent = "HC";
        btn.append(hc);
      }

      btn.addEventListener("click", () => {
        const [c1, c2] = getRememberedColors(catKey);
        const cols = setObj.col
          ? (setHasTwoColors(setObj) ? [c1, c2 ?? c1] : [c1]).filter((v) => v != null)
          : [];
        state.figure[catKey] = { id: setObj.id, colors: cols };

        for (const el of grid.querySelectorAll(".av-tile")) {
          el.setAttribute("aria-pressed", String(el === btn));
        }
        renderPalette();
        refreshAll();
      });

      tileItems.push({ el: btn, canvas: cv, setObj });
      frag.append(btn);
    }

    grid.append(frag);
    if (state.thumbLoader && tileItems.length) {
      state.thumbLoader.prepareCategory(catKey, tileItems, hex1, hex2);
    }
  }

  function populateHanditems() {
    const sel = $("handitemSel");
    if (!sel || !state.data) return;
    sel.replaceChildren();
    const none = document.createElement("option");
    none.value = "0";
    none.textContent = "Yok";
    sel.append(none);
    const entries = Object.entries(state.data.handitems || {}).sort((a, b) => Number(a[0]) - Number(b[0]));
    for (const [id, name] of entries) {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = `${id} — ${name}`;
      sel.append(opt);
    }
  }

  /* ------------------------------------------------------------------------
   * İçe Aktarma (Figure kodu veya Habbo kullanıcı adı)
   * ------------------------------------------------------------------------ */
  async function handleImport(raw) {
    const text = raw.trim();
    if (!text) return;
    const btn = $("importBtn");
    if (btn) btn.disabled = true;

    try {
      let fig = null;
      if (text.includes("-") && text.includes(".")) {
        fig = text;
      } else {
        const domain = HOTEL_DOMAINS[state.hotel] || HOTEL_DOMAINS.TR;
        const apiUrl = `https://${domain}/api/public/users?name=${encodeURIComponent(text)}`;
        const res = await fetch(apiUrl);
        if (!res.ok) throw new Error(res.status === 404 ? "Kullanıcı bulunamadı" : `HTTP ${res.status}`);
        const json = await res.json();
        if (!json || !json.figureString) throw new Error("Görünüm bilgisi alınamadı");
        fig = json.figureString;
      }
      const parsed = AvatarRenderer.parseFigureString(fig);
      if (!Object.keys(parsed).length) throw new Error("Geçersiz figure kodu");
      state.figure = parsed;
      syncColorMemoryFromFigure(state.figure);
      renderPalette();
      renderPartGrid();
      refreshAll();
      if (window.toast) window.toast("Görünüm yüklendi");
    } catch (err) {
      if (window.toast) window.toast(err.message || "Yüklenemedi");
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function randomizeAvatar() {
    if (!state.data) return;
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const g = state.genderFilter === "M" || state.genderFilter === "F" ? state.genderFilter : pick(["M", "F"]);
    const next = {};
    for (const cat of CATEGORIES) {
      const st = state.data.settypes?.[cat.key];
      if (!st) continue;
      if (!cat.required && Math.random() > (cat.key === "hr" || cat.key === "sh" ? 0.9 : 0.35)) continue;
      const sets = (st.sets || []).filter((s) => s.sel === 1 && (s.g === "U" || s.g === g) && (!state.hcOnly || s.c === 2));
      if (!sets.length) continue;
      const chosen = pick(sets);
      const pal = (state.data.palettes?.[st.palette] || []).filter((c) => c.sel === 1);
      const c1 = pal.length ? pick(pal).id : null;
      const c2 = pal.length ? pick(pal).id : c1;
      next[cat.key] = {
        id: chosen.id,
        colors: chosen.col ? (setHasTwoColors(chosen) ? [c1, c2] : [c1]) : [],
      };
    }
    state.figure = next;
    syncColorMemoryFromFigure(state.figure);
    renderPalette();
    renderPartGrid();
    refreshAll();
  }

  /* ------------------------------------------------------------------------
   * İndirme / Kopyalama
   * ------------------------------------------------------------------------ */
  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function runDownload(kind) {
    if (!state.engine) return;
    setStatus("Hazırlanıyor…", true);
    try {
      if (kind === "smart") {
        const cfg = getRenderConfig();
        const isAnim = Math.max(AvatarRenderer.getAnimationFrameCount(cfg), state.detectedFrames || 1) > 1;
        if (isAnim) {
          const blob = await state.engine.exportApngBlob(cfg);
          triggerDownload(blob, `habbo-avatar-${state.hotel}.apng.png`);
          if (window.toast) window.toast("APNG indirildi");
        } else {
          const blob = await state.engine.exportPngBlob(cfg, 0);
          triggerDownload(blob, `habbo-avatar-${state.hotel}.png`);
          if (window.toast) window.toast("PNG indirildi");
        }
      } else if (kind === "copy") {
        const blob = await state.engine.exportPngBlob(getRenderConfig(), state.frame);
        if (navigator.clipboard && window.ClipboardItem) {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          if (window.toast) window.toast("Görsel kopyalandı");
        } else {
          throw new Error("Tarayıcı kopyalamayı desteklemiyor");
        }
      }
    } catch (err) {
      console.error(err);
      if (window.toast) window.toast(err.message || "İşlem başarısız");
    } finally {
      setStatus("", false);
    }
  }

  /* ------------------------------------------------------------------------
   * Otel verisi yükleme
   * ------------------------------------------------------------------------ */
  async function loadHotel(hotel) {
    state.hotel = hotel;
    setStatus("Veri yükleniyor…", true);
    if (state.thumbLoader) state.thumbLoader.reset();

    let data = null;
    if (window.__earlyAvatar && window.__earlyAvatar.h === hotel) {
      data = await window.__earlyAvatar.p;
      window.__earlyAvatar = null;
    }
    if (!data) {
      const res = await fetch(`avatar/${encodeURIComponent(hotel)}.json`, { cache: "no-cache" });
      if (!res.ok) throw new Error(`Avatar verisi yüklenemedi (${res.status})`);
      data = await res.json();
    }

    state.data = data;
    state.engine = await AvatarRenderer.createEngine(data);
    state.thumbLoader = state.engine.createThumbLoader();
    syncColorMemoryFromFigure(state.figure);

    populateHanditems();
    buildCategories();
    renderPalette();
    renderPartGrid();
    refreshAll();
  }

  /* ------------------------------------------------------------------------
   * Olay bağlantıları
   * ------------------------------------------------------------------------ */
  function bindEvents() {
    $("hotel")?.addEventListener("change", (e) => {
      const h = e.target.value;
      const url = new URL(location.href);
      url.searchParams.set("hotel", h);
      history.replaceState(null, "", url);
      loadHotel(h).catch((err) => {
        console.error(err);
        setStatus("Veri yüklenemedi", true);
      });
    });

    $("importForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      handleImport($("importInput").value);
    });
    $("randomBtn")?.addEventListener("click", randomizeAvatar);

    for (const btn of $("zoomBar")?.querySelectorAll("button") || []) {
      btn.addEventListener("click", () => {
        state.scale = Number(btn.dataset.scale) || 2;
        for (const b of $("zoomBar").querySelectorAll("button")) {
          b.setAttribute("aria-pressed", String(b === btn));
        }
        drawAvatar(false);
      });
    }

    function stepDirection(delta) {
      if (state.headRotateMode) {
        const diff = (((state.headDir - state.dir) % 8) + 12) % 8 - 4;
        const nextDiff = Math.max(-1, Math.min(1, diff + delta));
        state.headDir = (state.dir + nextDiff + 8) % 8;
      } else {
        state.dir = (state.dir + delta + 8) % 8;
        state.headDir = state.dir;
      }
      drawAvatar(false);
    }
    $("rotLeft")?.addEventListener("click", () => stepDirection(1));
    $("rotRight")?.addEventListener("click", () => stepDirection(-1));
    $("headRotBtn")?.addEventListener("click", (e) => {
      state.headRotateMode = !state.headRotateMode;
      e.currentTarget.setAttribute("aria-pressed", String(state.headRotateMode));
    });
    $("playBtn")?.addEventListener("click", () => {
      state.playing = !state.playing;
      updateAnimationControls();
    });

    for (const btn of $("actionSeg")?.querySelectorAll("button") || []) {
      btn.addEventListener("click", () => {
        state.action = btn.dataset.action;
        for (const b of $("actionSeg").querySelectorAll("button")) {
          b.setAttribute("aria-pressed", String(b === btn));
        }
        refreshAll();
      });
    }
    $("waveBtn")?.addEventListener("click", (e) => {
      state.wave = !state.wave;
      e.currentTarget.setAttribute("aria-pressed", String(state.wave));
      refreshAll();
    });
    $("headOnlyBtn")?.addEventListener("click", (e) => {
      state.headOnly = !state.headOnly;
      e.currentTarget.setAttribute("aria-pressed", String(state.headOnly));
      drawAvatar(false);
    });
    $("gestureSel")?.addEventListener("change", (e) => {
      state.gesture = e.target.value;
      refreshAll();
    });
    $("handitemSel")?.addEventListener("change", (e) => {
      state.handitem = Number(e.target.value) || 0;
      refreshAll();
    });
    for (const btn of $("handModeSeg")?.querySelectorAll("button") || []) {
      btn.addEventListener("click", () => {
        state.handMode = btn.dataset.mode;
        for (const b of $("handModeSeg").querySelectorAll("button")) {
          b.setAttribute("aria-pressed", String(b === btn));
        }
        refreshAll();
      });
    }
    $("signSel")?.addEventListener("change", (e) => {
      state.sign = Number(e.target.value);
      refreshAll();
    });

    $("copyFigBtn")?.addEventListener("click", async () => {
      const code = currentFigureString();
      try {
        await navigator.clipboard.writeText(code);
        if (window.toast) window.toast("Figure kodu kopyalandı");
      } catch {
        if (window.toast) window.toast("Kopyalanamadı");
      }
    });

    $("copyImgBtn")?.addEventListener("click", () => runDownload("copy"));
    $("dlBtn")?.addEventListener("click", () => runDownload("smart"));

    let searchTimer = null;
    $("search")?.addEventListener("input", (e) => {
      state.search = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(renderPartGrid, 90);
    });
    for (const btn of $("genderSeg")?.querySelectorAll("button") || []) {
      btn.addEventListener("click", () => {
        state.genderFilter = btn.dataset.g;
        for (const b of $("genderSeg").querySelectorAll("button")) {
          b.setAttribute("aria-pressed", String(b === btn));
        }
        renderPartGrid();
      });
    }
    $("hcToggle")?.addEventListener("click", (e) => {
      state.hcOnly = !state.hcOnly;
      e.currentTarget.setAttribute("aria-pressed", String(state.hcOnly));
      renderPartGrid();
    });
    $("colorFilterSel")?.addEventListener("change", (e) => {
      state.colorFilter = e.target.value;
      renderPartGrid();
    });
    $("sortSel")?.addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderPartGrid();
    });
  }

  bindEvents();
  loadHotel(getHotel()).catch((err) => {
    console.error(err);
    setStatus("Avatar verisi yüklenemedi", true);
  });
})();
