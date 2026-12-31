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

  const EXTRA_TABS = [
    { key: "hi", label: "Eşya (El eşyası)" },
    { key: "fx", label: "Efektler (FX)" },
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
    hi: "<svg aria-hidden=\"true\" class=\"ico-line\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\"><path d=\"m6 8 1.75 12.28a2 2 0 0 0 2 1.72h4.54a2 2 0 0 0 2-1.72L18 8\"/><path d=\"M5 8h14\"/><path d=\"M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0\"/><path d=\"m12 8 1-6h2\"/></svg>",
    fx: "<svg aria-hidden=\"true\" class=\"ico-line\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\"><path d=\"M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z\"/><path d=\"M20 3v4\"/><path d=\"M22 5h-4\"/></svg>",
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
    dance: 0,
    effect: 0,
    effectsList: null,
    effectsLoading: false,
    scale: 2,
    playing: true,
    frame: 0,
    detectedFrames: 1,
    animTimer: null,
    activeCat: "hr",
    genderFilter: "all",
    tagFilter: "all",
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
      dance: state.dance,
      effect: state.effect,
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
    const dlCurrentOpt = $("dlCurrentOpt");
    if (dlLabel) dlLabel.textContent = isAnim ? "APNG" : "PNG";
    if (dlBtn) dlBtn.title = "İndirme seçenekleri";
    if (dlCurrentOpt) dlCurrentOpt.textContent = isAnim ? "Mevcut animasyonu indir (APNG)" : "Mevcut görseli indir (PNG)";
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

  const frameCache = new Map();
  let frameCacheKey = "";

  function getRenderConfigKey(cfg) {
    return `${cfg.figure}|${cfg.dir}|${cfg.headDir}|${cfg.action}|${cfg.gesture}|${cfg.wave ? 1 : 0}|${cfg.carry}|${cfg.drink}|${cfg.sign}|${cfg.dance || 0}|${cfg.effect || 0}|${cfg.headOnly ? 1 : 0}|${cfg.scale}`;
  }

  function blitAvatarCanvas(canvas) {
    const target = $("avatarCanvas");
    if (!target) return;
    if (target.width !== canvas.width || target.height !== canvas.height) {
      target.width = canvas.width;
      target.height = canvas.height;
    }
    const ctx = target.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.drawImage(canvas, 0, 0);
  }

  async function drawAvatar(isAnimTick = false) {
    if (!state.engine) return;
    const cfg = getRenderConfig();
    const key = getRenderConfigKey(cfg);
    if (key !== frameCacheKey) {
      frameCache.clear();
      frameCacheKey = key;
    }
    const frameIdx = state.frame;
    const cached = frameCache.get(frameIdx);
    if (cached) {
      blitAvatarCanvas(cached.canvas);
      if (!isAnimTick) {
        setStatus("", false);
        const tf = Math.max(1, Number(cached.totalFrames) || 1);
        if (tf !== state.detectedFrames) {
          state.detectedFrames = tf;
          updateAnimationControls();
        }
      }
      return;
    }

    const seq = ++state.renderSeq;
    if (!isAnimTick) setStatus("Çiziliyor…", true);
    try {
      const { canvas, totalFrames } = await state.engine.renderFrame(cfg, frameIdx);
      if (key === frameCacheKey) {
        frameCache.set(frameIdx, { canvas, totalFrames });
      }
      if (seq !== state.renderSeq) return;
      blitAvatarCanvas(canvas);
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
    syncUrlFromState();
    updateAnimationControls();
    drawAvatar(false);
  }

  /* ------------------------------------------------------------------------
   * Gardırop UI (Kategoriler, Izgara, Palet)
   * ------------------------------------------------------------------------ */
  function syncExtraTabIndicators() {
    const bar = $("catBar");
    if (!bar) return;
    const hiBtn = bar.querySelector('.av-cat-btn[data-cat="hi"]');
    const fxBtn = bar.querySelector('.av-cat-btn[data-cat="fx"]');
    if (hiBtn) hiBtn.classList.toggle("has-active", Number(state.handitem) > 0);
    if (fxBtn) fxBtn.classList.toggle("has-active", Number(state.effect) > 0);
  }

  function syncWardrobeToolbar() {
    const isHi = state.activeCat === "hi";
    const isFx = state.activeCat === "fx";
    const isClothing = !isHi && !isFx;
    const handSeg = $("handModeSeg");
    const genderSeg = $("genderSeg");
    const tagPicker = $("tagFilterPicker");
    const colorSel = $("colorFilterSel");
    const sortSel = $("sortSel");
    const palCard = $("paletteCard");
    const searchEl = $("search");
    if (handSeg) handSeg.hidden = !isHi;
    if (genderSeg) genderSeg.hidden = !isClothing;
    if (tagPicker) tagPicker.hidden = !isClothing;
    if (colorSel) colorSel.hidden = !isClothing;
    if (sortSel) sortSel.hidden = !isClothing;
    if (palCard) palCard.hidden = !isClothing;
    if (searchEl) {
      const ph = isHi ? "Eşya ID veya ad ara" : isFx ? "Efekt ID veya ad ara" : "Parça ID veya ad ara";
      searchEl.placeholder = ph;
      searchEl.setAttribute("aria-label", ph);
    }
    syncExtraTabIndicators();
  }

  function buildCategories() {
    const bar = $("catBar");
    if (!bar) return;
    bar.replaceChildren();
    const makeTabBtn = (cat) => {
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
        state.search = "";
        const searchEl = $("search");
        if (searchEl) searchEl.value = "";
        for (const el of bar.querySelectorAll(".av-cat-btn")) {
          el.setAttribute("aria-selected", String(el.dataset.cat === state.activeCat));
        }
        syncWardrobeToolbar();
        renderPalette();
        renderPartGrid();
      });
      return b;
    };
    for (const cat of CATEGORIES) {
      bar.append(makeTabBtn(cat));
      if (cat.groupEnd) {
        const sep = document.createElement("span");
        sep.className = "av-cat-sep";
        sep.setAttribute("aria-hidden", "true");
        bar.append(sep);
      }
    }
    const rightGroup = document.createElement("div");
    rightGroup.className = "av-cat-right";
    for (const tab of EXTRA_TABS) {
      rightGroup.append(makeTabBtn(tab));
    }
    bar.append(rightGroup);
    syncWardrobeToolbar();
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

  let renderedPaletteId = null;
  let paletteRef = null;

  function buildPalettePanelRef(slotIndex, title, pal) {
    const panel = document.createElement("div");
    panel.className = "av-palette-panel";

    const head = document.createElement("div");
    head.className = "av-palette-head";
    const label = document.createElement("span");
    label.className = "av-opt-label";
    label.textContent = title;
    const hexEl = document.createElement("span");
    hexEl.className = "av-color-hex";
    head.append(label, hexEl);

    const grid = document.createElement("div");
    grid.className = "av-palette-grid";
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", title);

    const byId = new Map();
    const frag = document.createDocumentFragment();
    for (const c of pal) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.cid = String(c.id);
      btn.dataset.hex = c.hex;
      btn.className = "av-swatch" + (c.club === 2 ? " is-hc" : "");
      btn.style.backgroundColor = "#" + c.hex;
      btn.title = `#${c.hex}${c.club === 2 ? " (HC)" : ""}`;
      btn.setAttribute("aria-label", btn.title);
      btn.setAttribute("aria-pressed", "false");
      byId.set(c.id, btn);
      frag.append(btn);
    }
    grid.append(frag);
    panel.append(head, grid);

    const ref = {
      panel,
      hexEl,
      grid,
      byId,
      activeBtn: null,
      lastEnabled: null,
      slotIndex,
      catKey: null,
      hasColor2: false,
      enabled: false,
    };

    grid.addEventListener("click", (e) => {
      const btn = e.target.closest(".av-swatch");
      if (!btn || !ref.enabled || !ref.catKey || !state.figure[ref.catKey]) return;
      const cid = Number(btn.dataset.cid);
      const hex = btn.dataset.hex || "";
      const [mem1, mem2] = getRememberedColors(ref.catKey);
      const next1 = ref.slotIndex === 0 ? cid : mem1;
      const next2 = ref.slotIndex === 1 ? cid : mem2;
      state.colorMemory[ref.catKey] = [next1, next2];
      const cols = ref.hasColor2 ? [next1, next2].filter((v) => v != null) : [next1].filter((v) => v != null);
      state.figure[ref.catKey].colors = cols;
      if (ref.activeBtn) ref.activeBtn.setAttribute("aria-pressed", "false");
      btn.setAttribute("aria-pressed", "true");
      ref.activeBtn = btn;
      ref.hexEl.textContent = hex ? "#" + hex : "";
      refreshAll();
      const [newHex1, newHex2] = getActiveColorHexes(ref.catKey);
      if (state.thumbLoader) {
        requestAnimationFrame(() => state.thumbLoader.recolorAll(newHex1, newHex2));
      }
    });

    return ref;
  }

  function updatePalettePanelRef(ref, catKey, activeColorId, hasColor2, enabled, emptyText) {
    ref.catKey = catKey;
    ref.hasColor2 = hasColor2;
    ref.enabled = enabled;
    ref.panel.classList.toggle("is-muted", !enabled);

    if (ref.lastEnabled !== enabled) {
      for (const btn of ref.byId.values()) btn.disabled = !enabled;
      ref.lastEnabled = enabled;
    }

    const nextActive = enabled ? (ref.byId.get(activeColorId) || null) : null;
    if (ref.activeBtn !== nextActive) {
      if (ref.activeBtn) ref.activeBtn.setAttribute("aria-pressed", "false");
      if (nextActive) nextActive.setAttribute("aria-pressed", "true");
      ref.activeBtn = nextActive;
    }

    ref.hexEl.textContent = enabled ? (nextActive ? "#" + nextActive.dataset.hex : "") : emptyText;
  }

  function renderPalette() {
    const card = $("paletteCard");
    const panels = $("palettePanels");
    if (!card || !panels || !state.data) return;

    const catKey = state.activeCat;
    if (catKey === "hi" || catKey === "fx") {
      card.hidden = true;
      return;
    }
    const setObj = getSelectedSet(catKey);
    const hasColor1 = Boolean(setObj && Number(setObj.col) === 1);
    const hasColor2 = Boolean(hasColor1 && setHasTwoColors(setObj));

    const st = state.data.settypes?.[catKey];
    const palId = st ? String(st.palette) : "";
    const [mem1, mem2] = getRememberedColors(catKey);
    const c1 = state.figure[catKey]?.colors?.[0] ?? mem1;
    const c2 = state.figure[catKey]?.colors?.[1] ?? mem2 ?? c1;

    card.hidden = false;
    panels.className = "av-palette-panels";

    if (palId !== renderedPaletteId || !paletteRef) {
      const pal = st ? (state.data.palettes?.[st.palette] || []).filter((c) => c.sel === 1) : [];
      paletteRef = [
        buildPalettePanelRef(0, "Renk 1", pal),
        buildPalettePanelRef(1, "Renk 2", pal),
      ];
      renderedPaletteId = palId;
      panels.replaceChildren(paletteRef[0].panel, paletteRef[1].panel);
    }

    updatePalettePanelRef(paletteRef[0], catKey, c1, hasColor2, hasColor1, !setObj ? "Parça seçin" : "Yok");
    updatePalettePanelRef(paletteRef[1], catKey, c2, hasColor2, hasColor2, "Yok");
  }

  function syncActiveGridSelectionAndColors() {
    const grid = $("partGrid");
    if (grid) {
      const prev = grid.querySelector('[aria-pressed="true"]');
      if (prev) prev.setAttribute("aria-pressed", "false");
      if (state.activeCat === "hi") {
        const curHi = Number(state.handitem) || 0;
        const next = curHi === 0
          ? grid.querySelector(".av-tile-none")
          : grid.querySelector(`.av-tile[data-hi-id="${curHi}"]`);
        if (next) next.setAttribute("aria-pressed", "true");
        syncExtraTabIndicators();
        return;
      }
      if (state.activeCat === "fx") {
        const curFx = Number(state.effect) || 0;
        const next = curFx === 0
          ? grid.querySelector(".av-tile-none")
          : grid.querySelector(`.av-tile[data-fx-id="${curFx}"]`);
        if (next) next.setAttribute("aria-pressed", "true");
        syncExtraTabIndicators();
        return;
      }
      const curId = state.figure[state.activeCat]?.id ?? null;
      const next = curId === null
        ? grid.querySelector(".av-tile-none")
        : grid.querySelector(`.av-tile[data-id="${curId}"]`);
      if (next) next.setAttribute("aria-pressed", "true");
    }
    syncExtraTabIndicators();
    renderPalette();
    const [hex1, hex2] = getActiveColorHexes(state.activeCat);
    if (state.thumbLoader) {
      requestAnimationFrame(() => state.thumbLoader.recolorAll(hex1, hex2));
    }
  }

  const TAG_FILTER_META = {
    all: { label: "Tüm türler", badge: "" },
    free: { label: "Ücretsiz", badge: "" },
    hc: { label: "HC", badge: "hc" },
    rare: { label: "Nadire", badge: "rare" },
    ltd: { label: "LTD", badge: "ltd" },
    nft: { label: "Koleksiyonluk", badge: "nft" },
    other: { label: "Diğer", badge: "" },
  };

  function matchesTagFilter(s, filter) {
    if (!filter || filter === "all") return true;
    if (filter === "hc") return s.c === 2;
    if (filter === "rare") return s.t === "rare";
    if (filter === "ltd") return s.t === "ltd";
    if (filter === "nft") return s.t === "nft";
    if (filter === "free") return s.c !== 2 && !s.s && !s.t;
    if (filter === "other") return Boolean(s.s) && s.c !== 2 && !s.t;
    return true;
  }

  function updateTagFilterUI() {
    const meta = TAG_FILTER_META[state.tagFilter] || TAG_FILTER_META.all;
    const labelEl = $("tagFilterLabel");
    const badgeEl = $("tagFilterBadge");
    if (labelEl) labelEl.textContent = meta.label;
    if (badgeEl) {
      if (meta.badge) {
        badgeEl.textContent = meta.badge.toUpperCase();
        badgeEl.className = `av-pill-tag is-${meta.badge}`;
        badgeEl.hidden = false;
      } else {
        badgeEl.hidden = true;
      }
    }
    for (const opt of $("tagFilterMenu")?.querySelectorAll(".av-tag-opt") || []) {
      opt.setAttribute("aria-selected", String(opt.dataset.tag === state.tagFilter));
    }
  }

  function closeTagFilterMenu() {
    const menu = $("tagFilterMenu");
    const btn = $("tagFilterBtn");
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function openTagFilterMenu() {
    const menu = $("tagFilterMenu");
    const btn = $("tagFilterBtn");
    if (!menu || !btn) return;
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
  }

  function renderPartGrid() {
    const grid = $("partGrid");
    const countEl = $("partCount");
    if (!grid || !state.data || !state.engine) return;
    if (state.thumbLoader) state.thumbLoader.reset();
    grid.setAttribute("aria-busy", "false");

    const catKey = state.activeCat;
    if (catKey === "hi") {
      renderHanditemGrid();
      return;
    }
    if (catKey === "fx") {
      renderEffectGrid();
      return;
    }
    const catMeta = CATEGORIES.find((c) => c.key === catKey);
    const allSets = state.data.settypes?.[catKey]?.sets || [];
    const q = state.search.trim().toLowerCase();

    const setGroupRank = (s) => (s.s === 1 ? 2 : s.c === 2 ? 0 : 1);
    const filtered = allSets
      .filter((s) => {
        if (s.sel !== 1) return false;
        if (state.genderFilter !== "all" && s.g !== "U" && s.g !== state.genderFilter) return false;
        if (!matchesTagFilter(s, state.tagFilter)) return false;
        if (state.colorFilter === "0" && Number(s.col) !== 0) return false;
        if (state.colorFilter === "1" && (Number(s.col) !== 1 || setHasTwoColors(s))) return false;
        if (state.colorFilter === "2" && (Number(s.col) !== 1 || !setHasTwoColors(s))) return false;
        if (q && !String(s.id).includes(q) && !(s.n && s.n.toLowerCase().includes(q))) return false;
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

    // Opsiyonel kategorilerde "Kaldır (×)" kutucuğu (filtre/arama aktifken de kalır)
    if (!catMeta?.required) {
      const noneBtn = document.createElement("button");
      noneBtn.type = "button";
      noneBtn.className = "av-tile av-tile-none";
      noneBtn.title = "Kaldır";
      noneBtn.setAttribute("aria-label", `${catMeta?.label || catKey} kaldır`);
      noneBtn.setAttribute("aria-pressed", String(currentId === null));
      noneBtn.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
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
      const badgeKey = setObj.t === "ltd" || setObj.t === "rare" || setObj.t === "nft"
        ? setObj.t
        : (setObj.c === 2 ? "hc" : "");
      const tags = [];
      if (setObj.t) tags.push(setObj.t.toUpperCase());
      if (setObj.c === 2) tags.push("HC");
      const tagSuffix = tags.length ? ` · ${tags.join(", ")}` : "";
      btn.setAttribute(
        "aria-label",
        setObj.n
          ? `${setObj.n} (#${setObj.id}${tagSuffix})`
          : `${catMeta?.label || catKey} #${setObj.id}${tagSuffix}`
      );
      btn.setAttribute("aria-pressed", String(currentId === setObj.id));

      const cv = document.createElement("canvas");
      cv.width = 56;
      cv.height = 56;
      btn.append(cv);

      const idTag = document.createElement("span");
      idTag.className = "av-tile-id";
      idTag.textContent = String(setObj.id);
      btn.append(idTag);

      if (badgeKey) {
        const badge = document.createElement("span");
        badge.className = `av-tile-badge is-${badgeKey}`;
        badge.textContent = badgeKey.toUpperCase();
        btn.append(badge);
      }

      tileItems.push({ el: btn, canvas: cv, setObj });
      frag.append(btn);
    }

    grid.append(frag);
    if (state.thumbLoader && tileItems.length) {
      state.thumbLoader.prepareCategory(catKey, tileItems, hex1, hex2);
    }
  }

  let handitemAtlasMeta = null;
  let effectAtlasMeta = null;
  let handitemEntries = [];

  function applyHanditemIcon(el, rawId) {
    if (!el) return;
    const id = Number(rawId) || 0;
    if (!id || !handitemAtlasMeta || !state.engine) {
      el.classList.remove("has-ico");
      el.style.backgroundImage = "";
      return;
    }
    const riId = state.engine.resolveHanditemSpriteId(id, false);
    const slot = handitemAtlasMeta.slotById.get(riId);
    if (slot === undefined) {
      el.classList.remove("has-ico");
      el.style.backgroundImage = "";
      return;
    }
    const { url, cell, cols, rows } = handitemAtlasMeta;
    const disp = 24;
    const scale = disp / cell;
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    el.classList.add("has-ico");
    el.style.backgroundImage = `url("${url}")`;
    el.style.backgroundSize = `${cols * cell * scale}px ${rows * cell * scale}px`;
    el.style.backgroundPosition = `-${col * cell * scale}px -${row * cell * scale}px`;
  }

  function updateHanditemButton() {
    const labelEl = $("handitemBtnLabel");
    const icoEl = $("handitemBtnIco");
    const id = Number(state.handitem) || 0;
    if (!id) {
      if (labelEl) labelEl.textContent = "Yok";
      applyHanditemIcon(icoEl, 0);
      return;
    }
    const name = state.data?.handitems?.[String(id)] || "";
    if (labelEl) labelEl.textContent = name ? `${id} — ${name}` : String(id);
    applyHanditemIcon(icoEl, id);
  }

  function renderHanditemList(filterText = "") {
    const listEl = $("handitemList");
    if (!listEl) return;
    const q = filterText.trim().toLowerCase();
    const frag = document.createDocumentFragment();
    let count = 0;

    const addOpt = (id, text) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.role = "option";
      btn.className = "av-hi-opt";
      btn.dataset.id = String(id);
      btn.setAttribute("aria-selected", String(Number(state.handitem || 0) === Number(id)));
      const ico = document.createElement("span");
      ico.className = "av-hi-ico";
      ico.setAttribute("aria-hidden", "true");
      if (id > 0) applyHanditemIcon(ico, id);
      const span = document.createElement("span");
      span.className = "av-hi-opt-text";
      span.textContent = text;
      btn.append(ico, span);
      btn.addEventListener("click", () => {
        state.handitem = Number(id) || 0;
        closeHanditemMenu();
        updateHanditemButton();
        refreshAll();
      });
      frag.append(btn);
      count++;
    };

    if (!q || "yok".includes(q)) addOpt(0, "Yok");
    for (const [id, name] of handitemEntries) {
      const label = `${id} — ${name}`;
      if (q && !label.toLowerCase().includes(q)) continue;
      addOpt(id, label);
    }

    if (!count) {
      const empty = document.createElement("div");
      empty.className = "av-hi-empty";
      empty.textContent = "Sonuç bulunamadı";
      frag.append(empty);
    }
    listEl.replaceChildren(frag);
  }

  function closeHanditemMenu() {
    const menu = $("handitemMenu");
    const btn = $("handitemBtn");
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function openHanditemMenu() {
    const menu = $("handitemMenu");
    const btn = $("handitemBtn");
    const search = $("handitemSearch");
    if (!menu || !btn) return;
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    if (search) search.value = "";
    renderHanditemList("");
    const active = $("handitemList")?.querySelector('[aria-selected="true"]');
    active?.scrollIntoView({ block: "nearest" });
    search?.focus();
  }

  async function populateHanditems() {
    if (!state.data || !state.engine) return;
    handitemEntries = Object.entries(state.data.handitems || {}).sort((a, b) => Number(a[0]) - Number(b[0]));
    try {
      const idx = await state.engine.loadAtlasIndex();
      if (idx && idx.hi && Array.isArray(idx.hi.ids)) {
        const cell = Number(idx.hi.cell) || 32;
        const cols = Number(idx.hi.cols) || 16;
        const rows = Math.max(1, Math.ceil(idx.hi.ids.length / cols));
        const slotById = new Map();
        idx.hi.ids.forEach((rid, i) => slotById.set(Number(rid), i));
        handitemAtlasMeta = {
          url: `avatar/thumbs/handitems.webp?v=${encodeURIComponent(idx.v || "1")}`,
          cell,
          cols,
          rows,
          slotById,
          bigSet: new Set(Array.isArray(idx.hi.big) ? idx.hi.big.map(Number) : []),
        };
      }
      if (idx && idx.fx && Array.isArray(idx.fx.ids)) {
        const cell = Number(idx.fx.cell) || 56;
        const cols = Number(idx.fx.cols) || 16;
        const rows = Math.max(1, Math.ceil(idx.fx.ids.length / cols));
        const slotById = new Map();
        idx.fx.ids.forEach((rid, i) => slotById.set(Number(rid), i));
        effectAtlasMeta = {
          url: `avatar/thumbs/effects.webp?v=${encodeURIComponent(idx.v || "1")}`,
          cell,
          cols,
          rows,
          slotById,
        };
      }
    } catch {
      handitemAtlasMeta = null;
      effectAtlasMeta = null;
    }
    updateHanditemButton();
    renderHanditemList($("handitemSearch")?.value || "");
    if (state.activeCat === "hi") renderHanditemGrid();
    if (state.activeCat === "fx") renderEffectGrid();
  }

  function renderHanditemGrid() {
    const grid = $("partGrid");
    const countEl = $("partCount");
    if (!grid) return;
    grid.setAttribute("aria-busy", "false");
    const q = state.search.trim().toLowerCase();
    const curId = Number(state.handitem) || 0;
    const frag = document.createDocumentFragment();

    const noneBtn = document.createElement("button");
    noneBtn.type = "button";
    noneBtn.className = "av-tile av-tile-none";
    noneBtn.title = "Eşyayı kaldır";
    noneBtn.setAttribute("aria-label", "Eşyayı kaldır");
    noneBtn.setAttribute("aria-pressed", String(curId === 0));
    noneBtn.textContent = "×";
    frag.append(noneBtn);

    let shown = 0;
    for (const [idStr, name] of handitemEntries) {
      const id = Number(idStr);
      const label = `${id} — ${name}`;
      if (q && !label.toLowerCase().includes(q) && idStr !== q) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "av-tile";
      btn.dataset.hiId = String(id);
      btn.title = label;
      btn.setAttribute("aria-label", label);
      btn.setAttribute("aria-pressed", String(curId === id));
      const ico = document.createElement("span");
      ico.className = "av-tile-hi-ico";
      ico.setAttribute("aria-hidden", "true");
      if (handitemAtlasMeta && state.engine) {
        const riId = state.engine.resolveHanditemSpriteId(id, false);
        const slot = handitemAtlasMeta.slotById.get(riId);
        if (slot !== undefined) {
          const { url, cell, cols, rows } = handitemAtlasMeta;
          const col = slot % cols;
          const row = Math.floor(slot / cols);
          ico.style.backgroundImage = `url("${url}")`;
          ico.style.backgroundSize = `${cols * cell}px ${rows * cell}px`;
          ico.style.backgroundPosition = `-${col * cell}px -${row * cell}px`;
          if (handitemAtlasMeta.bigSet && handitemAtlasMeta.bigSet.has(riId)) {
            ico.classList.add("is-big");
          }
        }
      }
      const idTag = document.createElement("span");
      idTag.className = "av-tile-id";
      idTag.textContent = idStr;
      btn.append(idTag, ico);
      frag.append(btn);
      shown++;
    }
    if (!shown && q) {
      const empty = document.createElement("div");
      empty.className = "av-empty";
      empty.textContent = "Eşya bulunamadı";
      frag.append(empty);
    }
    if (countEl) countEl.textContent = `${shown} eşya`;
    grid.replaceChildren(frag);
  }

  async function renderEffectGrid() {
    const grid = $("partGrid");
    const countEl = $("partCount");
    if (!grid) return;
    if (!state.effectsList && !state.effectsLoading && state.engine) {
      state.effectsLoading = true;
      grid.setAttribute("aria-busy", "true");
      grid.innerHTML = '<div class="av-empty">Efektler yükleniyor…</div>';
      try {
        const res = await state.engine.getEffectsList();
        state.effectsList = res.effects || [];
      } catch {
        state.effectsList = [];
      } finally {
        state.effectsLoading = false;
      }
      if (state.activeCat !== "fx") return;
    }
    if (state.effectsLoading) return;
    grid.setAttribute("aria-busy", "false");
    const q = state.search.trim().toLowerCase();
    const curFx = Number(state.effect) || 0;
    const frag = document.createDocumentFragment();

    const noneBtn = document.createElement("button");
    noneBtn.type = "button";
    noneBtn.className = "av-tile av-tile-none";
    noneBtn.title = "Efekti kaldır";
    noneBtn.setAttribute("aria-label", "Efekti kaldır");
    noneBtn.setAttribute("aria-pressed", String(curFx === 0));
    noneBtn.textContent = "×";
    frag.append(noneBtn);

    const items = state.effectsList || [];
    let shown = 0;
    for (const fx of items) {
      const idNum = Number(fx.id);
      const label = `#${fx.id} · ${fx.lib}`;
      if (q && !label.toLowerCase().includes(q) && String(fx.id) !== q) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.fxId = String(idNum);
      btn.title = label;
      btn.setAttribute("aria-label", label);
      btn.setAttribute("aria-pressed", String(curFx === idNum));
      const slot = effectAtlasMeta ? effectAtlasMeta.slotById.get(idNum) : undefined;
      if (slot !== undefined) {
        btn.className = "av-tile";
        const { url, cell, cols, rows } = effectAtlasMeta;
        const col = slot % cols;
        const row = Math.floor(slot / cols);
        const ico = document.createElement("span");
        ico.className = "av-tile-fx-ico";
        ico.setAttribute("aria-hidden", "true");
        ico.style.backgroundImage = `url("${url}")`;
        ico.style.backgroundSize = `${cols * cell}px ${rows * cell}px`;
        ico.style.backgroundPosition = `-${col * cell}px -${row * cell}px`;
        const idTag = document.createElement("span");
        idTag.className = "av-tile-id";
        idTag.textContent = `#${fx.id}`;
        btn.append(idTag, ico);
      } else {
        btn.className = "av-tile av-tile-fx";
        const idEl = document.createElement("span");
        idEl.className = "av-tile-fx-id";
        idEl.textContent = `#${fx.id}`;
        const nameEl = document.createElement("span");
        nameEl.className = "av-tile-fx-name";
        nameEl.textContent = fx.lib;
        btn.append(idEl, nameEl);
      }
      frag.append(btn);
      shown++;
    }
    if (!shown && q) {
      const empty = document.createElement("div");
      empty.className = "av-empty";
      empty.textContent = "Efekt bulunamadı";
      frag.append(empty);
    }
    if (countEl) countEl.textContent = `${shown} efekt`;
    grid.replaceChildren(frag);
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
      syncActiveGridSelectionAndColors();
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
      const sets = (st.sets || []).filter((s) => s.sel === 1 && (s.g === "U" || s.g === g) && matchesTagFilter(s, state.tagFilter));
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
    syncActiveGridSelectionAndColors();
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

  let exportBusy = false;

  async function runDownload(kind) {
    if (!state.engine || exportBusy) return;
    exportBusy = true;
    const dlBtn = $("dlBtn");
    if (dlBtn) dlBtn.disabled = true;
    const label = kind === "showcase" ? "Döngü hazırlanıyor…" : "Hazırlanıyor…";
    let lastPct = -1;
    const onProgress = (ratio) => {
      const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
      if (pct !== lastPct) {
        lastPct = pct;
        setStatus(`${label} %${pct}`, true);
      }
    };
    setStatus(label, true);
    await new Promise((r) => requestAnimationFrame(r));
    try {
      if (kind === "smart") {
        const cfg = getRenderConfig();
        const isAnim = Math.max(AvatarRenderer.getAnimationFrameCount(cfg), state.detectedFrames || 1) > 1;
        if (isAnim) {
          const blob = await state.engine.exportApngBlob(cfg, onProgress);
          triggerDownload(blob, `habbo-avatar-${state.hotel}.apng.png`);
          if (window.toast) window.toast("APNG indirildi");
        } else {
          const blob = await state.engine.exportPngBlob(cfg, 0);
          triggerDownload(blob, `habbo-avatar-${state.hotel}.png`);
          if (window.toast) window.toast("PNG indirildi");
        }
      } else if (kind === "showcase") {
        const blob = await state.engine.exportShowcaseApngBlob(getRenderConfig(), onProgress);
        triggerDownload(blob, `habbo-avatar-${state.hotel}-dongu.apng.png`);
        if (window.toast) window.toast("Animasyon döngüsü (APNG) indirildi");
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
      exportBusy = false;
      if (dlBtn) dlBtn.disabled = false;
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
    frameCache.clear();
    frameCacheKey = "";
    renderedPaletteId = null;
    paletteRef = null;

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

    applyWearFromUrl();
    urlReady = true;

    populateHanditems();
    syncControlsFromState();
    buildCategories();
    renderPalette();
    renderPartGrid();
    refreshAll();
    if (state.engine && typeof state.engine.preloadAtlases === "function") {
      state.engine.preloadAtlases(CATEGORIES.map((c) => c.key));
    }
    if (appliedWearScroll) {
      appliedWearScroll = false;
      requestAnimationFrame(() => {
        $("partGrid")?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
      });
    }
  }

  let urlReady = false;
  let appliedWearParam = false;
  let appliedWearScroll = false;

  const VALID_ACTIONS = new Set(["std", "wlk", "sit", "lay"]);
  const VALID_GESTURES = new Set(["std", "sml", "sad", "agr", "srp", "eyb", "spk"]);

  function restoreStateFromUrl() {
    const q = new URLSearchParams(location.search);
    const h = q.get("hotel");
    if (h && HOTEL_DOMAINS[h]) state.hotel = h;

    const figRaw = q.get("fig");
    if (figRaw) {
      const parsed = AvatarRenderer.parseFigureString(figRaw);
      if (Object.keys(parsed).length) state.figure = parsed;
    }

    const dirRaw = q.get("dir");
    if (dirRaw !== null && dirRaw !== "") {
      const d = Number(dirRaw);
      if (Number.isInteger(d) && d >= 0 && d <= 7) {
        state.dir = d;
        state.headDir = d;
      }
    }

    const hdirRaw = q.get("hdir");
    if (hdirRaw !== null && hdirRaw !== "") {
      const hd = Number(hdirRaw);
      if (Number.isInteger(hd) && hd >= 0 && hd <= 7) state.headDir = hd;
    }

    const act = q.get("act");
    if (act && VALID_ACTIONS.has(act)) state.action = act;

    const g = q.get("g");
    if (g && VALID_GESTURES.has(g)) state.gesture = g;

    if (q.get("wav") === "1") state.wave = true;
    if (q.get("ho") === "1") state.headOnly = true;

    const hiRaw = q.get("hi");
    if (hiRaw !== null && hiRaw !== "") {
      const hi = Number(hiRaw);
      if (Number.isInteger(hi) && hi >= 0) state.handitem = hi;
    }

    const hm = q.get("hm");
    if (hm === "crr" || hm === "drk") state.handMode = hm;

    const sigRaw = q.get("sig");
    if (sigRaw !== null && sigRaw !== "") {
      const sig = Number(sigRaw);
      if (Number.isInteger(sig) && sig >= 0 && sig <= 17) state.sign = sig;
    }

    const dncRaw = q.get("dnc");
    if (dncRaw !== null && dncRaw !== "") {
      const dnc = Number(dncRaw);
      if (Number.isInteger(dnc) && dnc >= 1 && dnc <= 4) state.dance = dnc;
    }

    const fxRaw = q.get("fx");
    if (fxRaw !== null && fxRaw !== "") {
      const fx = Number(fxRaw);
      if (Number.isInteger(fx) && fx > 0) state.effect = fx;
    }

    const scRaw = q.get("s");
    if (scRaw !== null && scRaw !== "") {
      const sc = Number(scRaw);
      if (sc === 1 || sc === 2 || sc === 3) state.scale = sc;
    }
  }

  function syncControlsFromState() {
    const hotelSel = $("hotel");
    if (hotelSel && HOTEL_DOMAINS[state.hotel]) hotelSel.value = state.hotel;

    for (const b of $("zoomBar")?.querySelectorAll("button") || []) {
      b.setAttribute("aria-pressed", String(Number(b.dataset.scale) === state.scale));
    }
    for (const b of $("actionSeg")?.querySelectorAll("button") || []) {
      b.setAttribute("aria-pressed", String(b.dataset.action === state.action));
    }
    $("waveBtn")?.setAttribute("aria-pressed", String(state.wave));
    $("headOnlyBtn")?.setAttribute("aria-pressed", String(state.headOnly));

    const gestureSel = $("gestureSel");
    if (gestureSel) {
      if (state.action === "lay") {
        state.gesture = "std";
        gestureSel.value = "std";
        gestureSel.disabled = true;
        gestureSel.title = "Yatarken yalnızca normal ifade kullanılabilir";
      } else {
        gestureSel.value = state.gesture;
        gestureSel.disabled = false;
        gestureSel.title = "";
      }
    }

    updateHanditemButton();

    for (const b of $("handModeSeg")?.querySelectorAll("button") || []) {
      b.setAttribute("aria-pressed", String(b.dataset.mode === state.handMode));
    }

    const signSel = $("signSel");
    if (signSel) signSel.value = String(state.sign);

    const danceSel = $("danceSel");
    if (danceSel) {
      if (state.action === "sit" || state.action === "lay") {
        danceSel.value = "0";
        danceSel.disabled = true;
        danceSel.title = "Otururken veya yatarken dans kullanılamaz";
      } else {
        danceSel.value = String(state.dance);
        danceSel.disabled = false;
        danceSel.title = "";
      }
    }

    updateEffectButton();
    syncExtraTabIndicators();
  }

  function updateEffectButton() {
    const btn = $("effectBtn");
    const lbl = $("effectBtnLabel");
    if (btn) {
      btn.disabled = state.action === "lay";
      btn.title = state.action === "lay" ? "Yatarken efekt kullanılamaz" : "";
    }
    if (!lbl) return;
    if (!state.effect) {
      lbl.textContent = "Yok";
      return;
    }
    const found = state.effectsList?.find((e) => Number(e.id) === Number(state.effect));
    lbl.textContent = found ? `#${found.id} · ${found.lib}` : `Efekt #${state.effect}`;
  }

  function renderEffectList(query = "") {
    const list = $("effectList");
    if (!list) return;
    list.replaceChildren();
    const addOpt = (id, text) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "av-hi-opt";
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(Number(id) === Number(state.effect)));
      const label = document.createElement("span");
      label.className = "av-hi-opt-label";
      label.textContent = text;
      btn.append(label);
      btn.addEventListener("click", () => {
        state.effect = Number(id) || 0;
        if (state.effect > 0 && state.action === "lay") state.action = "std";
        updateEffectButton();
        closeEffectMenu();
        syncControlsFromState();
        refreshAll();
      });
      list.append(btn);
    };
    const q = String(query || "").trim().toLowerCase();
    if (!q) addOpt(0, "Yok");
    if (state.effectsLoading) {
      const msg = document.createElement("div");
      msg.className = "av-empty";
      msg.style.padding = "12px";
      msg.textContent = "Efektler yükleniyor…";
      list.append(msg);
      return;
    }
    const items = state.effectsList || [];
    let shown = 0;
    for (const fx of items) {
      const text = `#${fx.id} · ${fx.lib}`;
      if (q && !text.toLowerCase().includes(q) && String(fx.id) !== q) continue;
      addOpt(fx.id, text);
      shown++;
    }
    if (!shown && q) {
      const msg = document.createElement("div");
      msg.className = "av-empty";
      msg.style.padding = "12px";
      msg.textContent = "Efekt bulunamadı";
      list.append(msg);
    }
  }

  async function openEffectMenu() {
    const menu = $("effectMenu");
    const btn = $("effectBtn");
    const search = $("effectSearch");
    if (!menu || !btn) return;
    closeHanditemMenu();
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    if (!state.effectsList && !state.effectsLoading && state.engine) {
      state.effectsLoading = true;
      renderEffectList(search?.value || "");
      try {
        const res = await state.engine.getEffectsList();
        state.effectsList = res.effects || [];
      } catch {
        state.effectsList = [];
      } finally {
        state.effectsLoading = false;
        updateEffectButton();
      }
    }
    renderEffectList(search?.value || "");
    search?.focus();
  }

  function closeEffectMenu() {
    const menu = $("effectMenu");
    const btn = $("effectBtn");
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function syncUrlFromState() {
    if (!urlReady) return;
    const url = new URL(location.href);
    const q = url.searchParams;
    q.delete("wear");

    const setOrDel = (key, val, defVal) => {
      if (val === defVal || val === null || val === undefined || val === "") q.delete(key);
      else q.set(key, String(val));
    };

    const fig = currentFigureString();
    setOrDel("hotel", state.hotel, "TR");
    setOrDel("fig", fig, DEFAULT_FIGURE);
    setOrDel("dir", state.dir, 2);
    setOrDel("hdir", state.headDir, state.dir);
    setOrDel("act", state.action, "std");
    setOrDel("g", state.gesture, "std");
    setOrDel("wav", state.wave ? "1" : "", "");
    setOrDel("ho", state.headOnly ? "1" : "", "");
    setOrDel("hi", state.handitem > 0 ? state.handitem : 0, 0);
    setOrDel("hm", state.handitem > 0 && state.handMode === "drk" ? "drk" : "", "");
    setOrDel("sig", state.sign >= 0 ? state.sign : -1, -1);
    setOrDel("dnc", state.dance >= 1 && state.dance <= 4 ? state.dance : 0, 0);
    setOrDel("fx", state.effect > 0 ? state.effect : 0, 0);
    setOrDel("s", state.scale, 2);

    const next = url.pathname + (q.toString() ? "?" + q.toString() : "") + url.hash;
    const curr = location.pathname + location.search + location.hash;
    if (next !== curr) history.replaceState(null, "", next);
  }
  function applyWearFromUrl() {
    if (appliedWearParam || !state.data?.settypes) return;
    const raw = new URLSearchParams(location.search).get("wear");
    if (!raw) return;
    appliedWearParam = true;
    const tokens = raw.split(",").map((t) => t.trim()).filter(Boolean);
    let firstCat = null;
    for (const tok of tokens) {
      let targetCat = null;
      let targetId = null;
      const m = /^([a-z]{2,3})-(\d+)$/i.exec(tok);
      if (m) {
        targetCat = m[1].toLowerCase();
        targetId = Number(m[2]);
      } else if (/^\d+$/.test(tok)) {
        targetId = Number(tok);
      } else {
        continue;
      }
      let foundCat = null;
      let foundSet = null;
      let foundPalId = null;
      if (targetCat && state.data.settypes[targetCat]) {
        const st = state.data.settypes[targetCat];
        const hit = (st.sets || []).find((s) => s.id === targetId);
        if (hit) {
          foundCat = targetCat;
          foundSet = hit;
          foundPalId = st.palette;
        }
      }
      if (!foundSet) {
        for (const [ck, st] of Object.entries(state.data.settypes)) {
          const hit = (st.sets || []).find((s) => s.id === targetId);
          if (hit) {
            foundCat = ck;
            foundSet = hit;
            foundPalId = st.palette;
            break;
          }
        }
      }
      if (!foundSet || !foundCat) continue;
      let colors = [];
      if (foundSet.col) {
        const pal = (state.data.palettes?.[foundPalId] || []).filter((c) => c.sel === 1);
        const allPal = state.data.palettes?.[foundPalId] || [];
        const fallbackC = (pal[0] || allPal[0])?.id ?? null;
        const mem = state.colorMemory[foundCat] || [];
        const c1 = mem[0] ?? fallbackC;
        if (c1 != null) {
          colors = setHasTwoColors(foundSet) ? [c1, mem[1] ?? c1] : [c1];
        }
      }
      state.figure[foundCat] = { id: foundSet.id, colors };
      if (!firstCat) firstCat = foundCat;
    }
    if (firstCat) {
      state.activeCat = firstCat;
      state.genderFilter = "all";
      state.tagFilter = "all";
      state.colorFilter = "all";
      state.search = "";
      updateTagFilterUI();
      appliedWearScroll = true;
    }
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
        syncUrlFromState();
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
      syncUrlFromState();
      drawAvatar(false);
    }

    const stageEl = document.querySelector(".av-stage");
    const avatarCanvasEl = $("avatarCanvas");
    let dragPtrId = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let panX = 0;
    let panY = 0;
    let startPanX = 0;
    let startPanY = 0;
    const applyPan = () => {
      if (avatarCanvasEl) {
        avatarCanvasEl.style.transform = panX || panY ? `translate(${panX}px, ${panY}px)` : "";
      }
    };
    const endStageDrag = (e) => {
      if (dragPtrId === null || (e && e.pointerId !== dragPtrId)) return;
      if (stageEl && stageEl.hasPointerCapture?.(dragPtrId)) {
        try { stageEl.releasePointerCapture(dragPtrId); } catch {}
      }
      dragPtrId = null;
      stageEl?.classList.remove("is-dragging");
    };
    stageEl?.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.target.closest("button, .av-zoom, .av-stage-controls")) return;
      dragPtrId = e.pointerId;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      startPanX = panX;
      startPanY = panY;
      stageEl.classList.add("is-dragging");
      try { stageEl.setPointerCapture(e.pointerId); } catch {}
    });
    stageEl?.addEventListener("pointermove", (e) => {
      if (e.pointerId !== dragPtrId) return;
      panX = Math.max(-160, Math.min(160, startPanX + (e.clientX - dragStartX)));
      panY = Math.max(-140, Math.min(140, startPanY + (e.clientY - dragStartY)));
      applyPan();
    });
    stageEl?.addEventListener("pointerup", endStageDrag);
    stageEl?.addEventListener("pointercancel", endStageDrag);
    stageEl?.addEventListener("dblclick", (e) => {
      if (e.target.closest("button, .av-zoom, .av-stage-controls")) return;
      panX = 0;
      panY = 0;
      applyPan();
    });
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
        if (state.action === "lay") state.gesture = "std";
        syncControlsFromState();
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
      syncUrlFromState();
      drawAvatar(false);
    });
    $("gestureSel")?.addEventListener("change", (e) => {
      state.gesture = e.target.value;
      refreshAll();
    });
    $("handitemBtn")?.addEventListener("click", () => {
      const menu = $("handitemMenu");
      if (menu && menu.hidden) openHanditemMenu();
      else closeHanditemMenu();
    });
    $("handitemSearch")?.addEventListener("input", (e) => {
      renderHanditemList(e.target.value);
    });
    document.addEventListener("click", (e) => {
      const picker = $("handitemPicker");
      if (picker && !picker.contains(e.target)) closeHanditemMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeHanditemMenu();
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
    $("danceSel")?.addEventListener("change", (e) => {
      state.dance = Number(e.target.value) || 0;
      if (state.dance > 0 && (state.action === "sit" || state.action === "lay")) {
        state.action = "std";
      }
      syncControlsFromState();
      refreshAll();
    });
    $("effectBtn")?.addEventListener("click", () => {
      const menu = $("effectMenu");
      if (menu && menu.hidden) openEffectMenu();
      else closeEffectMenu();
    });
    $("effectSearch")?.addEventListener("input", (e) => {
      renderEffectList(e.target.value);
    });
    document.addEventListener("click", (e) => {
      const picker = $("effectPicker");
      if (picker && !picker.contains(e.target)) closeEffectMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeEffectMenu();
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
    const dlMenu = $("dlMenu");
    const dlBtn = $("dlBtn");
    const closeDlMenu = () => {
      if (dlMenu) dlMenu.hidden = true;
      if (dlBtn) dlBtn.setAttribute("aria-expanded", "false");
    };
    dlBtn?.addEventListener("click", () => {
      if (!dlMenu) return;
      const opening = dlMenu.hidden;
      dlMenu.hidden = !opening;
      dlBtn.setAttribute("aria-expanded", String(opening));
    });
    $("dlCurrentOpt")?.addEventListener("click", () => {
      closeDlMenu();
      runDownload("smart");
    });
    $("dlShowcaseOpt")?.addEventListener("click", () => {
      closeDlMenu();
      runDownload("showcase");
    });
    document.addEventListener("click", (e) => {
      const wrap = $("dlWrap");
      if (wrap && !wrap.contains(e.target)) closeDlMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeDlMenu();
    });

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
    $("tagFilterBtn")?.addEventListener("click", () => {
      const menu = $("tagFilterMenu");
      if (menu && menu.hidden) openTagFilterMenu();
      else closeTagFilterMenu();
    });
    $("tagFilterMenu")?.addEventListener("click", (e) => {
      const opt = e.target.closest(".av-tag-opt");
      if (!opt) return;
      state.tagFilter = opt.dataset.tag || "all";
      updateTagFilterUI();
      closeTagFilterMenu();
      renderPartGrid();
    });
    document.addEventListener("click", (e) => {
      const picker = $("tagFilterPicker");
      if (picker && !picker.contains(e.target)) closeTagFilterMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeTagFilterMenu();
    });
    $("colorFilterSel")?.addEventListener("change", (e) => {
      state.colorFilter = e.target.value;
      renderPartGrid();
    });
    $("sortSel")?.addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderPartGrid();
    });

    $("partGrid")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".av-tile");
      if (!btn || !state.engine) return;
      const grid = e.currentTarget;
      const catKey = state.activeCat;
      if (catKey === "hi") {
        if (btn.classList.contains("av-tile-none")) {
          state.handitem = 0;
        } else {
          const id = Number(btn.dataset.hiId);
          if (!Number.isFinite(id)) return;
          state.handitem = state.handitem === id ? 0 : id;
        }
        syncActiveGridSelectionAndColors();
        refreshAll();
        return;
      }
      if (catKey === "fx") {
        if (btn.classList.contains("av-tile-none")) {
          state.effect = 0;
        } else {
          const id = Number(btn.dataset.fxId);
          if (!Number.isFinite(id)) return;
          state.effect = state.effect === id ? 0 : id;
          if (state.effect > 0 && state.action === "lay") state.action = "std";
        }
        syncControlsFromState();
        syncActiveGridSelectionAndColors();
        refreshAll();
        return;
      }
      if (btn.classList.contains("av-tile-none")) {
        delete state.figure[catKey];
        const prev = grid.querySelector('[aria-pressed="true"]');
        if (prev) prev.setAttribute("aria-pressed", "false");
        btn.setAttribute("aria-pressed", "true");
        renderPalette();
        refreshAll();
        return;
      }
      const id = Number(btn.dataset.id);
      if (!Number.isFinite(id)) return;
      const catMeta = CATEGORIES.find((c) => c.key === catKey);
      if (!catMeta?.required && state.figure[catKey]?.id === id) {
        delete state.figure[catKey];
        btn.setAttribute("aria-pressed", "false");
        const noneBtn = grid.querySelector(".av-tile-none");
        if (noneBtn) noneBtn.setAttribute("aria-pressed", "true");
        renderPalette();
        refreshAll();
        return;
      }
      const setObj = state.engine.setByTypeAndId.get(catKey)?.get(id);
      if (!setObj) return;
      const [c1, c2] = getRememberedColors(catKey);
      const cols = setObj.col
        ? (setHasTwoColors(setObj) ? [c1, c2 ?? c1] : [c1]).filter((v) => v != null)
        : [];
      state.figure[catKey] = { id: setObj.id, colors: cols };
      const prev = grid.querySelector('[aria-pressed="true"]');
      if (prev) prev.setAttribute("aria-pressed", "false");
      btn.setAttribute("aria-pressed", "true");
      renderPalette();
      refreshAll();
    });

    // Kıyafet kutucuğu üzerinde fareyle 2× büyüteç önizleme (sadece mouse; mobilde kapalı)
    const tipEl = $("tilePreview");
    const tipCanvas = $("tilePreviewCanvas");
    const tipCap = $("tilePreviewCaption");
    const partGrid = $("partGrid");
    let tipShowTimer = null;
    let tipTile = null;
    let tipSeq = 0;
    let scrollUntil = 0;
    const HOVER_DELAY_MS = 450;
    const rawPreviewCache = new Map();

    function isTileDownscaled(cv, tile) {
      if (tile && tile.dataset.scaled !== undefined) return tile.dataset.scaled === "1";
      try {
        const w = cv.width, h = cv.height;
        const data = cv.getContext("2d").getImageData(0, 0, w, h).data;
        let minX = w, minY = h, maxX = -1, maxY = -1;
        for (let y = 0; y < h; y++) {
          const row = y * w * 4;
          for (let x = 0; x < w; x++) {
            if (data[row + x * 4 + 3] > 128) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        const scaled = (minX <= 1 && maxX >= w - 2) || (minY <= 1 && maxY >= h - 2);
        if (tile) tile.dataset.scaled = scaled ? "1" : "0";
        return scaled;
      } catch {
        return false;
      }
    }

    function positionTilePreview(tile) {
      if (!tipEl || !tile) return;
      const r = tile.getBoundingClientRect();
      const pw = tipEl.offsetWidth || 128;
      const ph = tipEl.offsetHeight || 128;
      let left = r.left + r.width / 2 - pw / 2;
      left = Math.max(8, Math.min(window.innerWidth - pw - 8, left));
      let top = r.top - ph - 8;
      if (top < 8) top = Math.min(window.innerHeight - ph - 8, r.bottom + 8);
      tipEl.style.left = `${Math.round(left)}px`;
      tipEl.style.top = `${Math.round(top)}px`;
    }

    function hideTilePreview() {
      clearTimeout(tipShowTimer);
      tipShowTimer = null;
      tipTile = null;
      tipSeq++;
      if (tipEl) tipEl.hidden = true;
    }

    function paintRawPreview(raw, tile, setObj) {
      const maxDim = 168;
      let dw = raw.width * 2;
      let dh = raw.height * 2;
      if (dw > maxDim || dh > maxDim) {
        const s = Math.min(maxDim / dw, maxDim / dh);
        dw = Math.max(1, Math.round(dw * s));
        dh = Math.max(1, Math.round(dh * s));
      }
      const cw = Math.max(112, dw);
      const ch = Math.max(112, dh);
      tipCanvas.width = cw;
      tipCanvas.height = ch;
      tipCanvas.style.width = `${cw}px`;
      tipCanvas.style.height = `${ch}px`;
      const ctx = tipCanvas.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(raw.canvas, 0, 0, raw.width, raw.height, Math.round((cw - dw) / 2), Math.round((ch - dh) / 2), dw, dh);
      if (tipCap) {
        if (setObj.n) {
          tipCap.textContent = setObj.n;
          tipCap.hidden = false;
        } else {
          tipCap.hidden = true;
        }
      }
      tipEl.hidden = false;
      positionTilePreview(tile);
    }

    function paintAtlasPreview(src, tile, setObj) {
      tipCanvas.width = 112;
      tipCanvas.height = 112;
      tipCanvas.style.width = "112px";
      tipCanvas.style.height = "112px";
      const tCtx = tipCanvas.getContext("2d");
      tCtx.imageSmoothingEnabled = false;
      tCtx.clearRect(0, 0, 112, 112);
      tCtx.drawImage(src, 0, 0, 112, 112);
      if (tipCap) {
        if (setObj.n) {
          tipCap.textContent = setObj.n;
          tipCap.hidden = false;
        } else {
          tipCap.hidden = true;
        }
      }
      tipEl.hidden = false;
      positionTilePreview(tile);
    }

    function showTilePreview(tile) {
      if (!tipEl || !tipCanvas || !state.engine) return;
      const src = tile.querySelector("canvas");
      if (!src || tile.classList.contains("is-loading") || tile.classList.contains("is-empty")) {
        hideTilePreview();
        return;
      }
      const id = Number(tile.dataset.id);
      const catKey = state.activeCat;
      const setObj = state.engine.setByTypeAndId.get(catKey)?.get(id);
      if (!setObj) return;

      const mySeq = ++tipSeq;
      tipTile = tile;

      // ~%95 normal 1:1 parçalarda anında 2× aç
      if (!isTileDownscaled(src, tile) || typeof state.engine.renderPartRaw !== "function") {
        paintAtlasPreview(src, tile, setObj);
        return;
      }

      // ~%5 uzun parçalarda sıkışmış halini hiç göstermeden doğrudan gerçek 2× çiz
      const [hex1, hex2] = getActiveColorHexes(catKey);
      const cacheKey = `${state.hotel}|${catKey}|${setObj.id}|${hex1 || ""}|${hex2 || ""}`;
      if (rawPreviewCache.has(cacheKey)) {
        paintRawPreview(rawPreviewCache.get(cacheKey), tile, setObj);
        return;
      }

      tipEl.hidden = true;
      state.engine.renderPartRaw(catKey, setObj, hex1, hex2).then((raw) => {
        if (mySeq !== tipSeq || tipTile !== tile) return;
        if (raw) {
          if (rawPreviewCache.size >= 80) {
            rawPreviewCache.delete(rawPreviewCache.keys().next().value);
          }
          rawPreviewCache.set(cacheKey, raw);
          paintRawPreview(raw, tile, setObj);
        } else {
          paintAtlasPreview(src, tile, setObj);
        }
      });
    }

    partGrid?.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse") return;
      if (performance.now() < scrollUntil) return;
      const tile = e.target.closest(".av-tile[data-id]");
      if (!tile) return;
      const rect = partGrid.getBoundingClientRect();
      if (e.clientX >= rect.left + partGrid.clientWidth) {
        hideTilePreview();
        return;
      }
      if (tile === tipTile) return;
      hideTilePreview();
      tipTile = tile;
      tipShowTimer = setTimeout(() => {
        if (performance.now() < scrollUntil) return;
        showTilePreview(tile);
      }, HOVER_DELAY_MS);
    });
    partGrid?.addEventListener("pointerout", (e) => {
      if (e.pointerType !== "mouse") return;
      const rel = e.relatedTarget;
      if (!rel || !rel.closest?.(".av-tile[data-id]")) {
        hideTilePreview();
      }
    });
    partGrid?.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "mouse") return;
      hideTilePreview();
    });
    partGrid?.addEventListener("scroll", () => {
      scrollUntil = performance.now() + 220;
      if (tipTile || tipShowTimer || (tipEl && !tipEl.hidden)) {
        hideTilePreview();
      }
    }, { passive: true });
    partGrid?.addEventListener("pointerdown", hideTilePreview, { passive: true });
  }

  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        clearInterval(state.animTimer);
        state.animTimer = null;
      } else if (state.playing && state.engine) {
        updateAnimationControls();
      }
    });
  }

  restoreStateFromUrl();
  bindEvents();
  syncControlsFromState();
  loadHotel(getHotel()).catch((err) => {
    console.error(err);
    setStatus("Avatar verisi yüklenemedi", true);
  });
})();
