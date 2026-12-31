/* Lazy-loaded special visualization & randomizer runners for Habbo furniture.
 * Planet orbits, party beamer sweeps, and wheel/bottle/randomizer/dice sequences
 * based on Rustbbo (MIT License, github.com/michyaraque/rustbbo):
 *   - crates/room/src/furni/planets.rs
 *   - crates/room/src/furni/beams.rs
 *   - crates/room/src/furni/behaviour.rs
 */
window.SwfVisualizations = (() => {
  "use strict";

  const VIZ_TYPES = new Set([
    "furniture_planet_system",
    "furniture_party_beamer",
    "furniture_habbowheel",
    "furniture_bottle",
    "furniture_val_randomizer",
  ]);

  function needsVisualizations(visType, logicType) {
    return VIZ_TYPES.has(String(visType || "")) || String(logicType || "") === "furniture_dice";
  }

  /* ------------------------------------------------------------------------
   * Gezegen / Yörünge Sistemi (planets.rs)
   * ------------------------------------------------------------------------ */
  const PLANET_TEMPO = 30.0;
  const PLANET_DEPTH_FACTOR = 4.0;
  const PLANET_DEPTH_SHIFT = 0.7;

  function createPlanetRunner(planets, scale = 64) {
    const list = Array.isArray(planets) ? planets : [];
    const angles = list.map(() => 0.0);
    const offsets = list.map(() => ({ dx: 0, dy: 0, dz: 0 }));

    function step() {
      const half = scale / 2.0;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        angles[i] += ((Number(p.arcSpeed) || 0) * Math.PI * 2) / 360.0 / PLANET_TEMPO;
        const angle = angles[i] + ((Number(p.arcOffset) || 0) * Math.PI * 2) / 360.0;
        const radius = Number(p.radius) || 0;
        const height = Number(p.height) || 0;
        const x = radius * Math.cos(angle);
        const y = radius * Math.sin(angle);
        const ax = (x - y) * half;
        const ay = (y + x) * half * 0.5 - height * half;
        // Larger z draws later (in front) in swf-viewer.js.
        // Positive (x + y) is lower on screen (closer to viewer -> in front).
        const az = Math.trunc(PLANET_DEPTH_FACTOR * (x + y) - PLANET_DEPTH_SHIFT);
        const parIdx = typeof p.parent === "number" ? p.parent : -1;
        const par = parIdx >= 0 && parIdx < i ? offsets[parIdx] : null;
        offsets[i] = {
          dx: (par ? par.dx : 0) + ax,
          dy: (par ? par.dy : 0) + ay,
          dz: (par ? par.dz : 0) + az,
        };
      }
    }

    step();

    return {
      kind: "planets",
      stepMs: 33,
      hasDynamicZ: true,
      step,
      getLayerTransform(layerIndex) {
        return offsets[layerIndex] || null;
      },
    };
  }

  /* ------------------------------------------------------------------------
   * Hareketli Disko Işınları (beams.rs)
   * ------------------------------------------------------------------------ */
  const BEAM_FIRST_LAYER = 2;
  const BEAM_LARGE_REACH = 31.0;
  const BEAM_SMALL_REACH = 15.0;
  const BEAM_SMALL_SCALE = 32;
  const BEAM_SPEEDS = [2.0, 1.0];
  const BEAM_START_SPREAD = 1.5;
  const BEAM_WAVE = 4.0;

  function rollBeamAmplitude(rng) {
    return (rng() * 30.0) / 100.0 + 0.15;
  }

  function createBeamsRunner(scale = 64, layerCount = 5, rng = Math.random) {
    const reach = scale === BEAM_SMALL_SCALE ? BEAM_SMALL_REACH : BEAM_LARGE_REACH;
    const pace = scale === BEAM_SMALL_SCALE ? 0.5 : 1.0;
    const beams = [0, 1].map((i) => ({
      phase: rng() * reach * BEAM_START_SPREAD,
      direction: i === 0 ? 1.0 : -1.0,
      amplitude: rollBeamAmplitude(rng),
      at: { dx: 0, dy: 0, dz: 0 },
    }));

    function step() {
      if (layerCount <= BEAM_FIRST_LAYER + 1) return;
      for (let i = 0; i < 2; i++) {
        const b = beams[i];
        const speed = BEAM_SPEEDS[i];
        const next = b.phase + b.direction * speed;
        if (Math.abs(next) >= reach) {
          if (b.direction > 0) {
            b.phase -= next - reach;
          } else {
            b.phase += -reach - next;
          }
          b.direction = -b.direction;
        }
        const height = (reach - Math.abs(b.phase)) * b.amplitude;
        const wave = b.direction * Math.sin(Math.abs(b.phase / BEAM_WAVE)) * height;
        const y = b.direction > 0 ? wave - height : wave + height;
        b.phase += b.direction * speed * pace;
        if (Math.trunc(y) === 0) {
          b.amplitude = rollBeamAmplitude(rng);
        }
        b.at = { dx: b.phase, dy: y, dz: 0 };
      }
    }

    step();

    return {
      kind: "beams",
      stepMs: 50,
      hasDynamicZ: false,
      step,
      getLayerTransform(layerIndex) {
        const bi = layerIndex - BEAM_FIRST_LAYER;
        return bi === 0 || bi === 1 ? beams[bi].at : null;
      },
    };
  }

  /* ------------------------------------------------------------------------
   * Çark / Şişe / Randomizer / Zar Aksiyon Kontrolcüsü (behaviour.rs)
   * ------------------------------------------------------------------------ */
  function pickRandom(arr, rng) {
    if (!arr.length) return null;
    const idx = Math.floor(rng() * arr.length) % arr.length;
    return arr[idx < 0 ? 0 : idx];
  }

  function createActionController(visType, logicType, visibleStates, rng = Math.random) {
    const vType = String(visType || "");
    const lType = String(logicType || "");
    const stateSet = new Set(Array.isArray(visibleStates) ? visibleStates : []);
    const filterSteps = (steps) => steps.filter((s) => stateSet.has(s.state));

    if (vType === "furniture_habbowheel") {
      const results = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((s) => stateSet.has(s));
      if (!results.length) return null;
      return {
        label: "Çarkı Çevir",
        buildSequence() {
          const r = pickRandom(results, rng);
          return filterSteps([
            { state: 31, minFrames: 4 },
            { state: 32, minFrames: 16 },
            { state: 10 + r, minFrames: 6 },
            { state: 20 + r, minFrames: 8 },
            { state: r, final: true },
          ]);
        },
      };
    }

    if (vType === "furniture_bottle") {
      const results = [0, 1, 2, 3, 4, 5, 6, 7].filter((s) => stateSet.has(s));
      if (!results.length) return null;
      return {
        label: "Şişeyi Çevir",
        buildSequence() {
          const r = pickRandom(results, rng);
          return filterSteps([
            { state: -1, minFrames: 14 },
            { state: 20, minFrames: 8 },
            { state: 9 + r, minFrames: 8 },
            { state: r, final: true },
          ]);
        },
      };
    }

    if (vType === "furniture_val_randomizer") {
      return {
        label: "Karıştır",
        buildSequence(dir) {
          const id = pickRandom([1, 2, 3, 4], rng);
          const face = Number(dir) === 2 ? 5 - id : id;
          return filterSteps([
            { state: 31, minFrames: 4 },
            { state: 32, minFrames: 14 },
            { state: 20 + face, minFrames: 8 },
            { state: 10 + face, final: true },
          ]);
        },
      };
    }

    if (lType === "furniture_dice") {
      const results = [1, 2, 3, 4, 5, 6].filter((s) => stateSet.has(s));
      if (!results.length) return null;
      return {
        label: "Zar At",
        buildSequence() {
          const r = pickRandom(results, rng);
          return filterSteps([
            { state: -1, minFrames: 10 },
            { state: r, final: true },
          ]);
        },
      };
    }

    return null;
  }

  return {
    needsVisualizations,
    createPlanetRunner,
    createBeamsRunner,
    createActionController,
  };
})();
