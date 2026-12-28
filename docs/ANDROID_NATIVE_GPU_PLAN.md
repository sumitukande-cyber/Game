# Kashmir Rally — Android Native GPU & Lag-Free Optimization Plan

## Research Findings: Why Android Web Games Lag
1. **CSS Compositor Readbacks**: `backdrop-filter: blur(...)` and `filter: drop-shadow(...)` placed over a full-screen WebGL canvas force Android Chromium to read back the GPU framebuffer and perform extra multi-pass blurs every single frame.
2. **2D Canvas Overlays**: Re-stroking 1,500+ minimap road spline segments on every `requestAnimationFrame` triggers full 2D canvas uploads and software rasterization each frame.
3. **Unnecessary GPU Buffer Uploads**: Animating/uploading off-screen particle buffers (snowflakes when below snowline, waterfall droplets behind fog) stalls mobile unified memory bandwidth (Adreno/Mali/Xclipse).
4. **Fragment Fill-Rate & Thermal Throttling**: High DPR (`2.5–3.5×` AMOLED), `PCFSoftShadowMap`, 10-tap radial blur with 10 extra mask taps (`20 fetches/pixel`), and un-throttled planar water reflections push mobile GPUs past thermal limits, dropping FPS from `60` to `20` after a few minutes.
5. **Android OS Scheduling & Missing Game Mode Flags**: Without `RENDERER_PRIORITY_IMPORTANT`, `setSustainedPerformanceMode(true)`, `LAYER_TYPE_HARDWARE`, and Android 12+ Game Mode opt-in (`game_mode_config.xml`), Android aggressively down-clocks the GPU thread or tears down the WebGL context on rotation/notifications.

---

## Tier 1 — Implemented Right Now (Native Android Hardware-Accelerated APK)
This build ships an immediately playable, lag-free Android APK using native Android GPU acceleration APIs:
- **Native `MainActivity.java` (generated in CI)**:
  - `webView.setLayerType(View.LAYER_TYPE_HARDWARE, null)` — forces direct hardware GPU compositing.
  - `webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true)` — keeps the GPU renderer thread at top OS scheduling priority.
  - `window.setSustainedPerformanceMode(true)` (API 24+, checked via `PowerManager.isSustainedPerformanceModeSupported()`) — prevents thermal clock spikes so FPS stays steady.
  - Android 11+ `WindowInsetsController` immersive sticky fullscreen + short-edge display cutout mode + `FLAG_KEEP_SCREEN_ON`.
  - Clean `onPause()` / `onResume()` WebView timer pause/resume to free the GPU instantly when backgrounded.
- **Native `AndroidManifest.xml` & `res/xml/game_mode_config.xml`**:
  - `<uses-feature android:glEsVersion="0x00030000" android:required="true" />` (OpenGL ES 3.0 / WebGL2 GPU requirement).
  - `android:hardwareAccelerated="true"`, `android:largeHeap="true"`, `android:appCategory="game"`, `android:isGame="true"`.
  - Android 12+ Game Mode API opt-in (`supportsPerformanceGameMode="true"`, `supportsBatteryGameMode="true"`).
  - Full `android:configChanges` so notches, keyboards, and rotation never destroy the WebGL context.
- **WebGL2 & Engine Pipeline Optimizations**:
  - WebGL2 context flags: `powerPreference: 'high-performance'`, `preserveDrawingBuffer: false`, `stencil: false`, `desynchronized: true` (reduces touch-to-photon latency).
  - Zero CSS readback filters over the canvas (`backdrop-filter` and `drop-shadow` removed; `#stage canvas` and `#wheel` promoted to isolated GPU layers).
  - **Static minimap bitmap cache** (`mapBgCanvas`) + 10 Hz dynamic overlay throttling (eliminates 1,500+ spline strokes per frame).
  - **Guarded particle buffer uploads** (snowflakes skipped below `y=18`, waterfall skipped outside fog range).
  - **Adaptive GPU Performance Scaler (`src/androidGpuScaler.js`)**: EWMA frame-time governor with hysteresis seamlessly steps between `high` / `balanced` / `eco` tiers (DPR `1.0× -> 0.88× -> 0.72×`, blur taps `10 -> 6 -> 4`, golden bloom on/off, planar water reflection every frame / every 2nd frame / Fresnel fallback).
  - Faster `PCFShadowMap` (`768` mobile / `2048` desktop) and paused `requestAnimationFrame` when backgrounded.

---

## Tier 2 — Full Native GPU Engine Migration Roadmap (Zero WebView Layer)
If you later want to rewrite the renderer in **100% pure native Android GPU code** (no WebView at all, unlocking direct **Vulkan 1.3 / OpenGL ES 3.2** + **120 Hz** + **ASTC compressed VRAM textures**), map each existing modular JS file 1:1:

| Current Module | Native Android Target | Benefit |
|---|---|---|
| `src/vehiclePhysics.js` | **Kotlin / C++ NDK (Fixed 120 Hz thread)** | Zero GC pauses; rock-solid slope/suspension math |
| `src/noise.js` & terrain mesh | **GLSL ES 3.2 / Vulkan Compute + Clipmap Terrain** | Hardware tessellation & LOD rings |
| `src/textures.js` | **ASTC 4×4 / ETC2 KTX2 Textures** | 4–8× lower VRAM & memory bandwidth |
| `src/jeepModel.js`, `src/treeBuilder.js` | **Google Filament (Vulkan) or Godot 4 Mobile Vulkan** | True native PBR, indirect lighting, instanced foliage |
| `src/waterSystem.js` | **Native Vulkan Half-Res Planar Pass + Depth Buffer** | Zero WebGL state-switch overhead |
| `src/motionBlur.js` | **Native Vulkan Post-Process Subpass (Tile Memory)** | Runs inside Adreno/Mali on-chip tile RAM (near-zero bandwidth!) |
| `src/audioEngine.js` | **Google Oboe (C++ AAudio/OpenSL ES)** | Sub-10 ms engine RPM/drift/splash audio latency |
| `src/main.js` HUD/Controls | **Native Canvas / Jetpack Compose Overlay** | Zero DOM compositor stalls |

### Recommended Next Native Step (when ready)
Choose **Godot 4 (Mobile Vulkan renderer)** for fastest full-native 3D rally iteration, or **Google Filament + Kotlin/NDK (C++)** for the smallest APK (<15 MB) and direct Vulkan GPU control. Because all physics, noise, and audio math are already pure decoupled modules with unit tests, they port directly into C++/Kotlin with minimal rework.
