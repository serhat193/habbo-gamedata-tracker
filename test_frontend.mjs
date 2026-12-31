import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function loadBrowserModule(relPath, globalName) {
  const fullPath = path.resolve(relPath);
  const code = fs.readFileSync(fullPath, "utf8");
  const windowObj = {
    location: { href: "https://example.test/" },
    addEventListener() {},
    removeEventListener() {},
  };
  const sandbox = {
    window: windowObj,
    self: windowObj,
    globalThis: windowObj,
    console,
    TextDecoder,
    TextEncoder,
    Uint8Array,
    DataView,
    ArrayBuffer,
    Map,
    Set,
    WeakMap,
    WeakSet,
    URL,
    Blob,
    Promise,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    JSON,
    RegExp,
    Error,
    DOMException,
    setTimeout,
    clearTimeout,
    document: {
      createElement() {
        return {
          width: 0,
          height: 0,
          getContext() {
            return null;
          },
        };
      },
      addEventListener() {},
      removeEventListener() {},
    },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: fullPath });
  return sandbox.window[globalName];
}

const SwfViewer = loadBrowserModule("site/swf-viewer.js", "SwfViewer");
const AvatarRenderer = loadBrowserModule("site/avatar-renderer.js", "AvatarRenderer");
const AvatarEffects = loadBrowserModule("site/avatar-effects.js", "AvatarEffects");

test("SwfViewer compositeFromInk maps string and numeric Habbo ink modes", () => {
  const { compositeFromInk } = SwfViewer._internal;
  assert.equal(compositeFromInk("ADD"), "lighter");
  assert.equal(compositeFromInk("add"), "lighter");
  assert.equal(compositeFromInk("1"), "lighter");
  assert.equal(compositeFromInk("SUBTRACT"), "darken");
  assert.equal(compositeFromInk("2"), "darken");
  assert.equal(compositeFromInk("DARKEN"), "darken");
  assert.equal(compositeFromInk("3"), "darken");
  assert.equal(compositeFromInk("DIFFERENCE"), "difference");
  assert.equal(compositeFromInk("4"), "difference");
  assert.equal(compositeFromInk("INVERT"), "difference");
  assert.equal(compositeFromInk("6"), "difference");
  assert.equal(compositeFromInk("MULTIPLY"), "multiply");
  assert.equal(compositeFromInk("5"), "multiply");
  assert.equal(compositeFromInk("SCREEN"), "screen");
  assert.equal(compositeFromInk("7"), "screen");
  assert.equal(compositeFromInk("OVERLAY"), "overlay");
  assert.equal(compositeFromInk("LIGHTEN"), "lighten");
  assert.equal(compositeFromInk(""), "source-over");
  assert.equal(compositeFromInk("NORMAL"), "source-over");
  assert.equal(compositeFromInk("UNKNOWN"), "source-over");
});

test("SwfViewer resolveLayerFrame handles repeat, infinite loop, finite loopCount, and randomStart", () => {
  const { resolveLayerFrameIndex, resolveLayerFrame } = SwfViewer._internal;
  const infLayer = { frames: ["a", "b", "c"], repeat: 2, loopCount: 0, randomStart: false };
  assert.equal(resolveLayerFrame(infLayer, 0), "a");
  assert.equal(resolveLayerFrame(infLayer, 1), "a");
  assert.equal(resolveLayerFrame(infLayer, 2), "b");
  assert.equal(resolveLayerFrame(infLayer, 4), "c");
  assert.equal(resolveLayerFrame(infLayer, 6), "a");

  const finiteLayer = { frames: ["a", "b", "c"], repeat: 1, loopCount: 2, randomStart: false };
  assert.equal(resolveLayerFrame(finiteLayer, 0), "a");
  assert.equal(resolveLayerFrame(finiteLayer, 2), "c");
  assert.equal(resolveLayerFrame(finiteLayer, 3), "a");
  assert.equal(resolveLayerFrame(finiteLayer, 5), "c");
  assert.equal(resolveLayerFrame(finiteLayer, 6), "c");
  assert.equal(resolveLayerFrame(finiteLayer, 99), "c");

  const randLayer = { frames: ["a", "b", "c"], repeat: 1, loopCount: 0, randomStart: true };
  assert.equal(resolveLayerFrameIndex(randLayer, 0, 1), 1);
  assert.equal(resolveLayerFrameIndex(randLayer, 1, 1), 2);
  assert.equal(resolveLayerFrameIndex(randLayer, 2, 1), 0);

  assert.equal(resolveLayerFrameIndex({ frames: [], repeat: 1 }, 0), -1);
  assert.equal(resolveLayerFrame({ frames: [], repeat: 1 }, 0), null);
});

test("AvatarRenderer parseFigureString and stringifyFigure round-trip cleanly", () => {
  const fig = "hr-100-61.hd-180-1.ch-210-66.lg-270-82.sh-290-80.mc-6606-1-2";
  const parsed = JSON.parse(JSON.stringify(AvatarRenderer.parseFigureString(fig)));
  assert.deepEqual(parsed.hd, { id: 180, colors: [1] });
  assert.deepEqual(parsed.mc, { id: 6606, colors: [1, 2] });
  const out = AvatarRenderer.stringifyFigure(parsed);
  assert.equal(out, "hd-180-1.hr-100-61.ch-210-66.lg-270-82.sh-290-80.mc-6606-1-2");
});

test("AvatarRenderer getAnimationFrameCount computes LCM properly", () => {
  assert.equal(AvatarRenderer.getAnimationFrameCount({ action: "std", wave: false, gesture: "std", drink: 0 }), 1);
  assert.equal(AvatarRenderer.getAnimationFrameCount({ action: "wlk", wave: false, gesture: "std", drink: 0 }), 4);
  assert.equal(AvatarRenderer.getAnimationFrameCount({ action: "std", wave: true, gesture: "std", drink: 0 }), 2);
  assert.equal(AvatarRenderer.getAnimationFrameCount({ action: "std", wave: false, gesture: "spk", drink: 0 }), 2);
  assert.equal(AvatarRenderer.getAnimationFrameCount({ action: "std", wave: false, gesture: "std", drink: 5 }), 2);
  assert.equal(AvatarRenderer.getAnimationFrameCount({ action: "wlk", wave: true, gesture: "spk", drink: 5 }), 4);
});

test("AvatarRenderer getGeometryDrawOrder includes mc/pt layers in all 8 directions, sit, and lay", () => {
  for (let d = 0; d < 8; d++) {
    const std = AvatarRenderer.getGeometryDrawOrder("std", d);
    const sit = AvatarRenderer.getGeometryDrawOrder("sit", d);
    assert.ok(std.includes("mcu") && std.includes("mco"), `std dir ${d} missing mcu/mco`);
    assert.ok(std.includes("mcl") && std.includes("mcr") && std.includes("mc"), `std dir ${d} missing mc`);
    assert.ok(std.includes("ptl") && std.includes("ptr") && std.includes("pt"), `std dir ${d} missing pt`);
    assert.equal(std[std.length - 1], "mco", `std dir ${d} mco should be on top`);
    assert.ok(std.indexOf("hr") < std.indexOf("hrb"), `std dir ${d} hr must precede hrb`);
    assert.ok(sit.indexOf("lg") < sit.indexOf("sh"), `sit dir ${d} lg must precede sh`);
  }
  const lay2 = AvatarRenderer.getGeometryDrawOrder("lay", 2);
  const lay4 = AvatarRenderer.getGeometryDrawOrder("lay", 4);
  assert.equal(lay2[lay2.length - 1], "mco");
  assert.equal(lay4[lay4.length - 1], "mco");
  assert.ok(lay2.indexOf("lh") < lay2.indexOf("rh"));
  assert.ok(lay4.indexOf("rh") < lay4.indexOf("lh"));
});

test("AvatarEffects parseEffectMapXml separates and sorts dances and fx entries", () => {
  const xml = `<map>
    <effect id="13" lib="Ghost" type="fx" revision="59200"/>
    <effect id="dance.3" lib="Dance3" type="dance" revision="76117"/>
    <effect id="5" lib="Torch" type="fx" revision="59220"/>
    <effect id="dance.1" lib="Dance1" type="dance" revision="76117"/>
  </map>`;
  const res = JSON.parse(JSON.stringify(AvatarEffects.parseEffectMapXml(xml)));
  assert.deepEqual(
    res.dances.map((d) => d.id),
    ["dance.1", "dance.3"]
  );
  assert.deepEqual(
    res.effects.map((e) => e.id),
    ["5", "13"]
  );
  assert.equal(res.byId["5"].lib, "Torch");
  assert.equal(res.byId["dance.1"].lib, "Dance1");
});

test("AvatarEffects maps actions, slots, ink modes, and resolves frame overrides", () => {
  assert.equal(AvatarEffects.ACTION_NAME_TO_APD.Move, "wlk");
  assert.equal(AvatarEffects.ACTION_NAME_TO_APD.CarryItem, "crr");
  assert.equal(AvatarEffects.SLOT_TO_BODYPART.mco, "top");
  assert.equal(AvatarEffects.SLOT_TO_BODYPART.mcu, "bottom");
  assert.equal(AvatarEffects.SLOT_TO_BODYPART.ptl, "petl");
  assert.equal(AvatarEffects.SLOT_TO_BODYPART.ptr, "petr");
  assert.equal(AvatarEffects.ALIGN_TO_SLOT.bottom, "mcu");
  assert.equal(AvatarEffects.ALIGN_TO_SLOT.top, "mco");
  assert.equal(AvatarEffects.ALIGN_TO_SLOT.rightitem, "ri");
  assert.equal(AvatarEffects.spriteCompositeOp(33), "lighter");
  assert.equal(AvatarEffects.spriteCompositeOp(36), "source-over");
  assert.equal(AvatarEffects.spriteCompositeOp(0), "source-over");

  const anim = {
    frames: [{ tag: "base0" }, { tag: "base1" }],
    overrides: [{ name: "sitOv", override: "Sit", frames: [{ tag: "sit0" }] }],
  };
  assert.equal(AvatarEffects.resolveFrameState(anim, 0, []).frame.tag, "base0");
  assert.equal(AvatarEffects.resolveFrameState(anim, 3, []).frame.tag, "base1");
  assert.equal(AvatarEffects.resolveFrameState(anim, 0, ["Sit"]).frame.tag, "sit0");
  assert.equal(AvatarEffects.resolveFrameState(anim, 5, ["Sit"]).frame.tag, "sit0");
});

test("AvatarEffects getAdditiveCanvas clears black pixels via luma-alpha", () => {
  const pixels = new Uint8ClampedArray([
    0, 0, 0, 255,       // black -> transparent
    255, 0, 0, 255,     // pure red -> alpha 255
    128, 64, 0, 255,    // half-bright -> alpha 128
    255, 255, 255, 0,   // already transparent -> stays 0
  ]);
  let written = null;
  const srcCanvas = { width: 4, height: 1 };
  const mockOut = {
    width: 0,
    height: 0,
    getContext() {
      return {
        drawImage() {},
        getImageData() {
          return { data: new Uint8ClampedArray(pixels) };
        },
        putImageData(img) {
          written = img.data;
        },
      };
    },
  };
  const globalDoc = {
    createElement(tag) {
      return tag === "canvas" ? mockOut : {};
    },
    addEventListener() {},
    removeEventListener() {},
  };
  const code = fs.readFileSync(path.resolve("site/avatar-effects.js"), "utf8");
  const w = { location: { href: "https://example.test/" }, addEventListener() {}, removeEventListener() {} };
  const ctx = { window: w, self: w, globalThis: w, document: globalDoc, WeakMap, Map, Set, Array, Object, Number, String, Boolean, Math, RegExp };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  ctx.window.AvatarEffects.getAdditiveCanvas(srcCanvas);
  assert.ok(written);
  assert.equal(written[3], 0);
  assert.equal(written[7], 255);
  assert.equal(written[11], 128);
  assert.equal(written[15], 0);
});

test("AvatarEffects parseEffectAnimationXml reads child direction offset inside frame", () => {
  const mkEl = (tag, attrs = {}, children = []) => ({
    localName: tag,
    tagName: tag,
    children,
    hasAttribute: (k) => Object.prototype.hasOwnProperty.call(attrs, k),
    getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? String(attrs[k]) : null),
  });
  const root = mkEl("animation", { name: "fx.248", desc: "Spin" }, [
    mkEl("frame", { repeats: "3" }, [mkEl("direction", { offset: "2" })]),
  ]);
  const code = fs.readFileSync(path.resolve("site/avatar-effects.js"), "utf8");
  const w = { location: { href: "https://example.test/" }, addEventListener() {}, removeEventListener() {} };
  const ctx = {
    window: w,
    self: w,
    globalThis: w,
    DOMParser: class {
      parseFromString() {
        return { documentElement: root, querySelector: () => null };
      }
    },
    WeakMap, Map, Set, Array, Object, Number, String, Boolean, Math, RegExp,
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  const parsed = ctx.window.AvatarEffects.parseEffectAnimationXml("<animation/>");
  assert.equal(parsed.frames.length, 3);
  assert.equal(parsed.frames[0].directionOffset, 2);
  assert.equal(parsed.frames[2].directionOffset, 2);
});

test("AvatarEffects applyAvatarTint applies duotone gradient map (SwimEvil ink=4)", () => {
  const pixels = new Uint8ClampedArray([
    0, 0, 0, 255,       // black -> background #4a3250 (74,50,80)
    255, 255, 255, 255, // white -> foreground #0c0129 (12,1,41)
    128, 128, 128, 0,   // transparent -> unchanged alpha 0
  ]);
  let written = null;
  const srcCanvas = { width: 3, height: 1 };
  const mockOut = {
    width: 0,
    height: 0,
    getContext() {
      return {
        drawImage() {},
        getImageData() {
          return { data: new Uint8ClampedArray(pixels) };
        },
        putImageData(img) {
          written = img.data;
        },
      };
    },
  };
  const code = fs.readFileSync(path.resolve("site/avatar-effects.js"), "utf8");
  const w = { location: { href: "https://example.test/" }, addEventListener() {}, removeEventListener() {} };
  const ctx = {
    window: w,
    self: w,
    globalThis: w,
    document: { createElement: () => mockOut, addEventListener() {}, removeEventListener() {} },
    WeakMap, Map, Set, Array, Object, Number, String, Boolean, Math, RegExp,
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  ctx.window.AvatarEffects.applyAvatarTint(srcCanvas, {
    ink: 4,
    foreground: "0c0129",
    background: "4a3250",
  });
  assert.ok(written);
  assert.equal(written[0], 0x4a);
  assert.equal(written[1], 0x32);
  assert.equal(written[2], 0x50);
  assert.equal(written[4], 0x0c);
  assert.equal(written[5], 0x01);
  assert.equal(written[6], 0x29);
  assert.equal(written[11], 0);
});

test("AvatarEffects resolveFrameState matches mv/std overrides by priority (Cat.swf format)", () => {
  const catAnim = {
    frames: [],
    overrides: [
      { name: "catwalk", override: "mv", frames: [{ tag: "walk0" }, { tag: "walk1" }] },
      { name: "catstand", override: "std", frames: [{ tag: "stand0" }] },
    ],
  };
  assert.equal(AvatarEffects.resolveFrameState(catAnim, 0, ["std", "Default"]).frame.tag, "stand0");
  assert.equal(AvatarEffects.resolveFrameState(catAnim, 0, ["mv", "wlk", "std"]).frame.tag, "walk0");
  assert.equal(AvatarEffects.resolveFrameState(catAnim, 1, ["mv", "wlk", "std"]).frame.tag, "walk1");
  assert.equal(AvatarEffects.resolveFrameState(catAnim, 0, ["sit"]).frame.tag, "walk0");
});
