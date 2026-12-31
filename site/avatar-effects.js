"use strict";

/*
 * Lazy-loaded Habbo Avatar Dance & Effect (fx) parser/helper module.
 * Loaded on demand only when a dance, effect picker, or ?dnc=/?fx= URL param is used.
 */
window.AvatarEffects = (() => {
  const ACTION_NAME_TO_APD = {
    Default: "std",
    Move: "wlk",
    Sit: "sit",
    Lay: "lay",
    Wave: "wav",
    CarryItem: "crr",
    UseItem: "drk",
    Sign: "sig",
    Respect: "std",
    Talk: "spk",
    Smile: "sml",
    Sad: "sad",
    Angry: "agr",
    Surprised: "srp",
    EyeBlink: "eyb",
    Blow: "blw",
    Laugh: "lgh",
  };

  const SLOT_TO_BODYPART = {
    lhs: "leftarm",
    lh: "leftarm",
    ls: "leftarm",
    lc: "leftarm",
    mcl: "leftarm",
    ptl: "petl",
    rhs: "rightarm",
    rh: "rightarm",
    rs: "rightarm",
    rc: "rightarm",
    mcr: "rightarm",
    ptr: "petr",
    hd: "head",
    fc: "head",
    ey: "head",
    hr: "head",
    hrb: "head",
    fa: "head",
    ea: "head",
    ha: "head",
    he: "head",
    bds: "torso",
    bd: "torso",
    sh: "torso",
    lg: "torso",
    ss: "torso",
    ch: "torso",
    cp: "torso",
    wa: "torso",
    cc: "torso",
    mc: "torso",
    pt: "torso",
    ca: "torso",
    mco: "top",
    mcu: "bottom",
    li: "leftitem",
    ri: "rightitem",
  };

  const ALIGN_TO_SLOT = {
    bottom: "mcu",
    behind: "mcu",
    top: "mco",
    torso: "ca",
    head: "he",
    leftarm: "mcl",
    rightarm: "mcr",
    petl: "ptl",
    petr: "ptr",
    leftitem: "li",
    rightitem: "ri",
  };

  function attrMap(tagAttrs) {
    const out = {};
    const re = /([a-zA-Z0-9_:-]+)\s*=\s*"([^"]*)"|([a-zA-Z0-9_:-]+)\s*=\s*'([^']*)'/g;
    let m;
    while ((m = re.exec(tagAttrs)) !== null) {
      const k = m[1] || m[3];
      const v = m[2] !== undefined ? m[2] : m[4];
      out[k] = v;
    }
    return out;
  }

  function parseEffectMapXml(xmlText) {
    const dances = [];
    const effects = [];
    const byId = {};
    const text = String(xmlText || "");
    const re = /<effect\b([^>]*?)\/?\s*>/gi;
    let m;
    while ((m = re.exec(text)) !== null) {
      const a = attrMap(m[1]);
      const id = (a.id || "").trim();
      const lib = (a.lib || "").trim();
      const type = (a.type || "").trim().toLowerCase();
      const revision = (a.revision || "").trim();
      if (!id || !lib) continue;
      const entry = { id, lib, type: type || "fx", revision };
      byId[id] = entry;
      if (type === "dance" || id.startsWith("dance.")) {
        const num = parseInt(id.replace(/^dance\./i, ""), 10);
        if (Number.isFinite(num)) {
          dances.push({ id, num, lib, revision });
        }
      } else {
        effects.push({ id, lib, revision });
      }
    }
    dances.sort((a, b) => a.num - b.num);
    effects.sort((a, b) => (parseInt(a.id, 10) || 0) - (parseInt(b.id, 10) || 0));
    return { dances, effects, byId };
  }

  function intAttr(el, name, def = 0) {
    if (!el || !el.hasAttribute(name)) return def;
    const n = parseInt(el.getAttribute(name), 10);
    return Number.isFinite(n) ? n : def;
  }

  function parseFramesFromParent(parentEl) {
    const out = [];
    if (!parentEl) return out;
    const children = parentEl.children || [];
    for (let i = 0; i < children.length; i++) {
      const fEl = children[i];
      if ((fEl.localName || fEl.tagName || "").toLowerCase() !== "frame") continue;
      const bodyparts = {};
      const fxs = {};
      let directionOffset = fEl.hasAttribute("directionOffset")
        ? intAttr(fEl, "directionOffset", 0)
        : null;
      const sub = fEl.children || [];
      for (let j = 0; j < sub.length; j++) {
        const el = sub[j];
        const tag = (el.localName || el.tagName || "").toLowerCase();
        if (tag === "direction" && el.hasAttribute("offset")) {
          directionOffset = intAttr(el, "offset", 0);
          continue;
        }
        const id = (el.getAttribute("id") || "").trim();
        if (!id) continue;
        const action = (el.getAttribute("action") || "Default").trim();
        const apd = ACTION_NAME_TO_APD[action] || "std";
        const item = {
          id,
          action,
          apd,
          frame: intAttr(el, "frame", 0),
          dx: intAttr(el, "dx", 0),
          dy: intAttr(el, "dy", 0),
          dz: intAttr(el, "dz", 0),
          dd: intAttr(el, "dd", 0),
          base: (el.getAttribute("base") || "").trim(),
          frameSource: (el.getAttribute("frameSource") || "").trim(),
          items: [],
        };
        if (tag === "bodypart") {
          const itemEls = el.children || [];
          for (let k = 0; k < itemEls.length; k++) {
            const iEl = itemEls[k];
            if ((iEl.localName || iEl.tagName || "").toLowerCase() === "item") {
              const iid = (iEl.getAttribute("id") || "").trim();
              if (iid) {
                item.items.push({ id: iid, base: (iEl.getAttribute("base") || "").trim() });
              }
            }
          }
          bodyparts[id] = item;
        } else if (tag === "fx") {
          fxs[id] = item;
        }
      }
      const frameObj = { bodyparts, fxs, directionOffset };
      const repeats = Math.max(1, Math.min(16, intAttr(fEl, "repeats", 1)));
      for (let r = 0; r < repeats; r++) {
        out.push(frameObj);
      }
    }
    return out;
  }

  function parseEffectAnimationXml(xmlText) {
    if (!xmlText || typeof DOMParser === "undefined") return null;
    const parser = new DOMParser();
    const doc = parser.parseFromString(String(xmlText), "application/xml");
    if (doc.querySelector("parsererror")) return null;
    const root = doc.documentElement;
    if (!root || (root.localName || root.tagName || "").toLowerCase() !== "animation") return null;

    const name = (root.getAttribute("name") || "").trim();
    const desc = (root.getAttribute("desc") || "").trim();
    const sprites = [];
    const removes = [];
    const adds = [];
    const overrides = [];
    let avatar = null;
    let direction = null;

    const children = root.children || [];
    for (let i = 0; i < children.length; i++) {
      const el = children[i];
      const tag = (el.localName || el.tagName || "").toLowerCase();
      if (tag === "sprite") {
        const id = (el.getAttribute("id") || "").trim();
        if (!id) continue;
        const member = (el.getAttribute("member") || "").trim();
        const ink = intAttr(el, "ink", 0);
        const staticY = intAttr(el, "staticY", 0) !== 0;
        const directions = intAttr(el, "directions", 0) !== 0;
        const offsets = Array.from({ length: 8 }, () => [0, 0, 0]);
        const dEls = el.children || [];
        for (let j = 0; j < dEls.length; j++) {
          const dEl = dEls[j];
          if ((dEl.localName || dEl.tagName || "").toLowerCase() !== "direction") continue;
          const dId = intAttr(dEl, "id", -1);
          if (dId >= 0 && dId < 8) {
            offsets[dId] = [intAttr(dEl, "dx", 0), intAttr(dEl, "dy", 0), intAttr(dEl, "dz", 0)];
          }
        }
        sprites.push({ id, member, ink, staticY, directions, offsets });
      } else if (tag === "avatar" && !avatar) {
        avatar = {
          ink: intAttr(el, "ink", 0),
          foreground: (el.getAttribute("foreground") || "").trim().replace(/^#/, ""),
          background: (el.getAttribute("background") || "").trim().replace(/^#/, ""),
        };
      } else if (tag === "direction" && el.hasAttribute("offset")) {
        direction = intAttr(el, "offset", 0);
      } else if (tag === "remove") {
        const id = (el.getAttribute("id") || "").trim();
        if (id) removes.push(id);
      } else if (tag === "add") {
        const id = (el.getAttribute("id") || "").trim();
        const align = (el.getAttribute("align") || "").trim();
        const base = (el.getAttribute("base") || "").trim();
        const rawBlend = el.hasAttribute("blend") ? parseFloat(el.getAttribute("blend")) : 1;
        const blend = Number.isFinite(rawBlend) ? (rawBlend > 1 ? rawBlend / 100 : rawBlend) : 1;
        if (id) adds.push({ id, align, base, blend });
      } else if (tag === "override") {
        const oName = (el.getAttribute("name") || "").trim();
        const oTarget = (el.getAttribute("override") || "").trim();
        const oFrames = parseFramesFromParent(el);
        if (oName && oFrames.length) {
          overrides.push({ name: oName, override: oTarget, frames: oFrames });
        }
      }
    }

    const frames = parseFramesFromParent(root);
    return { name, desc, sprites, avatar, direction, removes, adds, frames, overrides };
  }

  function resolveFrameState(anim, frameIdx, activeOverrideNames) {
    if (!anim) return { frame: null, frameCount: 0 };
    let list = anim.frames || [];
    if (Array.isArray(anim.overrides) && anim.overrides.length) {
      let matched = null;
      if (Array.isArray(activeOverrideNames) && activeOverrideNames.length) {
        for (let p = 0; p < activeOverrideNames.length && !matched; p++) {
          const target = activeOverrideNames[p];
          for (let i = anim.overrides.length - 1; i >= 0; i--) {
            const ov = anim.overrides[i];
            if (ov && ov.override === target && ov.frames && ov.frames.length) {
              matched = ov.frames;
              break;
            }
          }
        }
      }
      if (matched) {
        list = matched;
      } else if (!list.length) {
        const firstOv = anim.overrides.find((ov) => ov && ov.frames && ov.frames.length);
        if (firstOv) list = firstOv.frames;
      }
    }
    if (!list.length) return { frame: null, frameCount: 0 };
    const idx = ((Math.floor(Number(frameIdx) || 0) % list.length) + list.length) % list.length;
    return { frame: list[idx], frameCount: list.length };
  }

  function spriteCompositeOp(ink) {
    return Number(ink) === 33 ? "lighter" : "source-over";
  }

  function parseHexRgb(hexStr) {
    const clean = String(hexStr || "").trim().replace(/^#/, "");
    const rgb = clean.length === 8 ? clean.slice(2) : clean.length === 6 ? clean : "";
    if (!rgb || !/^[0-9a-fA-F]{6}$/.test(rgb)) return null;
    return [
      parseInt(rgb.slice(0, 2), 16),
      parseInt(rgb.slice(2, 4), 16),
      parseInt(rgb.slice(4, 6), 16),
    ];
  }

  function applyAvatarTint(canvas, avatarTint) {
    if (!canvas || !avatarTint) return canvas;
    const w = canvas.width;
    const h = canvas.height;
    if (!(w > 0 && h > 0)) return canvas;
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const ctx = out.getContext("2d");
    if (!ctx) return canvas;
    if (Number(avatarTint.ink) === 37) {
      ctx.globalAlpha = 0.5;
      ctx.drawImage(canvas, 0, 0);
      ctx.globalAlpha = 1;
      return out;
    }
    ctx.drawImage(canvas, 0, 0);
    const fg = parseHexRgb(avatarTint.foreground);
    const bg = parseHexRgb(avatarTint.background) || [0, 0, 0];
    if (fg && typeof ctx.getImageData === "function" && typeof ctx.putImageData === "function") {
      try {
        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        const dr = fg[0] - bg[0];
        const dg = fg[1] - bg[1];
        const db = fg[2] - bg[2];
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] === 0) continue;
          const luma = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
          d[i] = Math.max(0, Math.min(255, bg[0] + Math.round((dr * luma) / 255)));
          d[i + 1] = Math.max(0, Math.min(255, bg[1] + Math.round((dg * luma) / 255)));
          d[i + 2] = Math.max(0, Math.min(255, bg[2] + Math.round((db * luma) / 255)));
        }
        ctx.putImageData(imgData, 0, 0);
      } catch {
        // ignore tainted canvas
      }
    }
    return out;
  }

  const additiveCache = new WeakMap();

  function getAdditiveCanvas(canvas) {
    if (!canvas) return canvas;
    const cached = additiveCache.get(canvas);
    if (cached) return cached;
    const w = canvas.width;
    const h = canvas.height;
    if (!(w > 0 && h > 0)) return canvas;
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const ctx = out.getContext("2d");
    if (!ctx || typeof ctx.getImageData !== "function" || typeof ctx.putImageData !== "function") {
      return canvas;
    }
    ctx.drawImage(canvas, 0, 0);
    let imgData;
    try {
      imgData = ctx.getImageData(0, 0, w, h);
    } catch {
      return canvas;
    }
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0) continue;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const max = r > g ? (r > b ? r : b) : g > b ? g : b;
      if (max === 0) {
        d[i + 3] = 0;
      } else {
        d[i + 3] = Math.round((a * max) / 255);
      }
    }
    ctx.putImageData(imgData, 0, 0);
    additiveCache.set(canvas, out);
    return out;
  }

  return {
    ACTION_NAME_TO_APD,
    SLOT_TO_BODYPART,
    ALIGN_TO_SLOT,
    parseEffectMapXml,
    parseEffectAnimationXml,
    resolveFrameState,
    spriteCompositeOp,
    getAdditiveCanvas,
    applyAvatarTint,
  };
})();
