import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import * as THREE from "three";
import { annexBChunkToAvcc } from "./h264-avcc";
import {
  buildContainerScene,
  type ContainerDimensionsInput,
} from "./render-container-snapshot";
import type { PlacementRow } from "./types";

export interface ExportContainerVideoOptions {
  container: ContainerDimensionsInput;
  placements: PlacementRow[];
  fileNameBase: string;
  utilizationVolumePct?: number | null;
  utilizationWeightPct?: number | null;
  durationSec?: number;
  fps?: number;
  width?: number;
  height?: number;
  onProgress?: (percent: number) => void;
}

const DEFAULT_WIDTH = 1280;
const DEFAULT_HEIGHT = 720;
const DEFAULT_FPS = 30;

// Prefer Baseline profiles (no B-frames by H.264 spec) so DTS stays strictly monotonic.
const H264_CODECS = [
  "avc1.42e01f", // Constrained Baseline L3.1 (720p30, widest browser & OpenH264 support)
  "avc1.42001f", // Baseline L3.1
  "avc1.420028", // Baseline L4.0
  "avc1.4d002a", // Main Profile L4.2
  "avc1.640028", // High Profile L4.0
];

const MEDIA_RECORDER_MP4_TYPES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4;codecs=avc1",
  "video/mp4",
];

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function sanitizeFileName(raw: string): string {
  const cleaned = raw.trim().replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  return cleaned || "Kontainer_3D";
}

function drawHudOverlay(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    title: string;
    dimsText: string;
    statsText: string;
    stepLabel: string;
    activeItemLabel: string;
    loadRatio: number;
  }
) {
  const { width, height, title, dimsText, statsText, stepLabel, activeItemLabel, loadRatio } =
    opts;
  const pad = 24;

  ctx.save();
  // Top-left solid Charcoal header bar matching DESIGN.md
  ctx.font = "600 18px 'IBM Plex Sans', Arial, sans-serif";
  const titleW = ctx.measureText(title).width;
  ctx.font = "500 13px 'IBM Plex Mono', Consolas, monospace";
  const metaText = statsText ? `${dimsText}   |   ${statsText}` : dimsText;
  const metaW = ctx.measureText(metaText).width;
  const boxW = Math.min(Math.max(titleW, metaW) + 32, width - pad * 2);

  ctx.fillStyle = "#161616";
  ctx.fillRect(pad, pad, boxW, 60);
  ctx.fillStyle = "#c2410c";
  ctx.fillRect(pad, pad + 58, boxW, 2);

  ctx.fillStyle = "#ffffff";
  ctx.font = "600 18px 'IBM Plex Sans', Arial, sans-serif";
  ctx.textBaseline = "top";
  ctx.fillText(title, pad + 16, pad + 11, boxW - 32);

  ctx.fillStyle = "#f4f4f4";
  ctx.font = "500 13px 'IBM Plex Mono', Consolas, monospace";
  ctx.fillText(metaText, pad + 16, pad + 35, boxW - 32);

  // Top-right live stacking step card
  ctx.font = "600 15px 'IBM Plex Mono', Consolas, monospace";
  const stepW = ctx.measureText(stepLabel).width;
  ctx.font = "500 12px 'IBM Plex Sans', Arial, sans-serif";
  const itemW = Math.min(ctx.measureText(activeItemLabel).width, 320);
  const rightCardW = Math.min(Math.max(stepW, itemW) + 32, width - boxW - pad * 3);
  if (rightCardW > 120) {
    const rx = width - pad - rightCardW;
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.fillRect(rx, pad, rightCardW, 60);
    ctx.strokeStyle = "#161616";
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 0.5, pad + 0.5, rightCardW - 1, 59);
    ctx.fillStyle = "#c2410c";
    ctx.fillRect(rx, pad, 4, 60);

    ctx.fillStyle = "#161616";
    ctx.font = "600 15px 'IBM Plex Mono', Consolas, monospace";
    ctx.fillText(stepLabel, rx + 16, pad + 11, rightCardW - 28);

    ctx.fillStyle = "#525252";
    ctx.font = "500 12px 'IBM Plex Sans', Arial, sans-serif";
    ctx.fillText(activeItemLabel, rx + 16, pad + 35, rightCardW - 28);
  }

  // Bottom-left orientation legend
  const legendText = "Garis oranye: pintu belakang   |   Dinding dalam: X = 0 cm";
  ctx.font = "500 13px 'IBM Plex Sans', Arial, sans-serif";
  const legendW = ctx.measureText(legendText).width + 24;
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.fillRect(pad, height - pad - 38, legendW, 30);
  ctx.strokeStyle = "#8d8d8d";
  ctx.lineWidth = 1;
  ctx.strokeRect(pad + 0.5, height - pad - 37.5, legendW - 1, 29);
  ctx.fillStyle = "#161616";
  ctx.fillText(legendText, pad + 12, height - pad - 29);

  // Bottom-right brand & loading percentage
  const pctText = `CargoPlan 3D   |   ${Math.round(Math.min(1, Math.max(0, loadRatio)) * 100)}%`;
  ctx.font = "500 13px 'IBM Plex Mono', Consolas, monospace";
  const rightW = ctx.measureText(pctText).width + 24;
  ctx.fillStyle = "#161616";
  ctx.fillRect(width - pad - rightW, height - pad - 38, rightW, 30);
  ctx.fillStyle = "#fdba74";
  ctx.fillText(pctText, width - pad - rightW + 12, height - pad - 29);

  // Bottom full-width thin loading progress bar
  ctx.fillStyle = "#e0e0e0";
  ctx.fillRect(0, height - 6, width, 6);
  ctx.fillStyle = "#c2410c";
  ctx.fillRect(0, height - 6, Math.round(width * Math.min(1, Math.max(0, loadRatio))), 6);
  ctx.restore();
}

function computeOrbitCamera(
  L: number,
  W: number,
  H: number,
  aspect: number
): {
  target: THREE.Vector3;
  radius: number;
  elevationY: number;
  startAngle: number;
  fovDeg: number;
} {
  const fovDeg = 38;
  const tanHalfV = Math.tan(THREE.MathUtils.degToRad(fovDeg / 2));
  const tanHalfH = tanHalfV * aspect;

  // Guarantee no clipping at any yaw angle around the container center.
  const horizR = Math.hypot(L / 2, W / 2);
  const fitHoriz = horizR / (tanHalfH * 0.72);
  const fitVert = (H * 0.65) / (tanHalfV * 0.62);
  const dist = Math.max(fitHoriz, fitVert, Math.max(L, W, H) * 1.35);

  const elevationRad = THREE.MathUtils.degToRad(24);
  const target = new THREE.Vector3(L / 2, H * 0.45, W / 2);
  const radius = dist * Math.cos(elevationRad);
  const elevationY = target.y + dist * Math.sin(elevationRad);
  const startAngle = Math.atan2(W * 2.25, L * 1.28);

  return { target, radius, elevationY, startAngle, fovDeg };
}

function sanitizeMetaColorSpace(
  meta: EncodedVideoChunkMetadata | undefined
): EncodedVideoChunkMetadata | undefined {
  if (!meta?.decoderConfig) return undefined;
  const cs = meta.decoderConfig.colorSpace;
  const hasFullCs = Boolean(cs?.primaries && cs?.transfer && cs?.matrix);
  return {
    ...meta,
    decoderConfig: {
      ...meta.decoderConfig,
      colorSpace: hasFullCs ? cs : undefined,
    },
  };
}

function computeVideoTiming(unitCount: number): {
  durationSec: number;
  loadPhaseEnd: number;
} {
  const n = Math.max(1, unitCount);
  const loadSec =
    n <= 15
      ? Math.max(12, n * 1.1)
      : n <= 40
        ? n * 0.75
        : Math.min(45, n <= 100 ? n * 0.5 : n * 0.35);
  const holdSec = 5;
  const durationSec = Math.round(loadSec + holdSec);
  return {
    durationSec,
    loadPhaseEnd: Math.min(0.92, loadSec / durationSec),
  };
}

async function pickSupportedVideoEncoderConfig(
  width: number,
  height: number,
  fps: number
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
    return null;
  }
  const variants: Array<Pick<VideoEncoderConfig, "avc" | "hardwareAcceleration">> = [
    { avc: { format: "avc" }, hardwareAcceleration: "prefer-hardware" },
    { avc: { format: "avc" }, hardwareAcceleration: "no-preference" },
    { avc: { format: "annexb" }, hardwareAcceleration: "no-preference" },
    { hardwareAcceleration: "no-preference" },
  ];

  for (const codec of H264_CODECS) {
    for (const v of variants) {
      const config: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate: 3_000_000,
        framerate: fps,
        latencyMode: "realtime",
        ...v,
      };
      try {
        const support = await VideoEncoder.isConfigSupported(config);
        if (support.supported) {
          return support.config ? { ...config, ...support.config } : config;
        }
      } catch {
        // Try next profile/variant.
      }
    }
  }
  return null;
}

function pickSupportedMediaRecorderMp4Type(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const mime of MEDIA_RECORDER_MP4_TYPES) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}

/**
 * Renders an offscreen 360-degree rotating HD video of the 3D container and downloads
 * a real `.mp4` file using WebCodecs + mp4-muxer, falling back to MediaRecorder MP4
 * when WebCodecs is unavailable (e.g. non-HTTPS LAN access).
 */
export async function exportContainerVideoMp4(
  options: ExportContainerVideoOptions
): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error("Ekspor video hanya dapat dijalankan di browser.");
  }
  if (options.placements.length === 0) {
    throw new Error("Belum ada kotak termuat untuk direkam menjadi video.");
  }

  const width = options.width ?? DEFAULT_WIDTH;
  const height = options.height ?? DEFAULT_HEIGHT;
  const fps = options.fps ?? DEFAULT_FPS;
  const timing = computeVideoTiming(options.placements.length);
  const durationSec = options.durationSec ?? timing.durationSec;
  const loadPhaseEnd = options.durationSec ? 0.8 : timing.loadPhaseEnd;
  const totalFrames = Math.max(1, Math.round(fps * durationSec));

  const encoderConfig = await pickSupportedVideoEncoderConfig(width, height, fps);
  const recorderMime = encoderConfig ? null : pickSupportedMediaRecorderMp4Type();

  if (!encoderConfig && !recorderMime) {
    throw new Error(
      "Browser atau koneksi ini tidak mendukung ekspor MP4 langsung. Gunakan Chrome/Edge terbaru atau akses melalui localhost/HTTPS."
    );
  }

  const compositeCanvas = document.createElement("canvas");
  compositeCanvas.width = width;
  compositeCanvas.height = height;
  const ctx = compositeCanvas.getContext("2d");
  if (!ctx) {
    throw new Error("Gagal menyiapkan kanvas render video.");
  }

  const built = buildContainerScene(options.container, options.placements);
  const { scene, disposables, boxEntries, L, W, H } = built;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);

  const orbit = computeOrbitCamera(L, W, H, width / height);
  const camera = new THREE.PerspectiveCamera(
    orbit.fovDeg,
    width / height,
    1,
    Math.max(L, W, H) * 20
  );

  const title = options.container.label?.trim() || "Visualisasi Kontainer 3D";
  const dimsText = `${Math.round(options.container.lengthCm)} x ${Math.round(options.container.widthCm)} x ${Math.round(options.container.heightCm)} cm`;
  const statParts: string[] = [`${options.placements.length} unit`];
  if (
    typeof options.utilizationVolumePct === "number" &&
    Number.isFinite(options.utilizationVolumePct)
  ) {
    statParts.push(`Vol ${options.utilizationVolumePct.toFixed(1)}%`);
  }
  if (
    typeof options.utilizationWeightPct === "number" &&
    Number.isFinite(options.utilizationWeightPct)
  ) {
    statParts.push(`Berat ${options.utilizationWeightPct.toFixed(1)}%`);
  }
  const statsText = statParts.join(" | ");

  const dropHeightMax = Math.min(H * 0.35, 65);
  const totalUnits = boxEntries.length;

  // Fixed 3/4 isometric camera facing the rear door (no rotation).
  camera.position.set(
    orbit.target.x + Math.cos(orbit.startAngle) * orbit.radius,
    orbit.elevationY,
    orbit.target.z + Math.sin(orbit.startAngle) * orbit.radius
  );
  camera.lookAt(orbit.target);

  const renderFrameAt = (progressRatio: number) => {
    const loadRatio = Math.min(1, progressRatio / loadPhaseEnd);
    const loadProgress = loadRatio * totalUnits;
    const isComplete = progressRatio >= loadPhaseEnd;
    let activeEntry = boxEntries[totalUnits - 1];
    let loadedCount = totalUnits;

    if (!isComplete) {
      loadedCount = Math.min(totalUnits, Math.floor(loadProgress) + 1);
      activeEntry = boxEntries[Math.max(0, loadedCount - 1)];
    }

    for (let idx = 0; idx < totalUnits; idx++) {
      const entry = boxEntries[idx];
      const mat = entry.mesh.material as THREE.MeshStandardMaterial;
      const edgeMat = entry.edges.material as THREE.LineBasicMaterial;

      if (isComplete) {
        entry.mesh.visible = true;
        entry.edges.visible = true;
        entry.mesh.position.y = entry.targetY;
        entry.edges.position.y = entry.targetY;
        mat.opacity = 0.94;
        mat.emissive.setHex(0x000000);
        edgeMat.color.set("#161616");
        continue;
      }

      const localT = loadProgress - idx;
      if (localT <= 0) {
        entry.mesh.visible = false;
        entry.edges.visible = false;
      } else if (localT >= 1) {
        entry.mesh.visible = true;
        entry.edges.visible = true;
        entry.mesh.position.y = entry.targetY;
        entry.edges.position.y = entry.targetY;
        mat.opacity = 0.92;
        mat.emissive.setHex(0x000000);
        edgeMat.color.set("#161616");
      } else {
        const eased = 1 - Math.pow(1 - localT, 3);
        const y = entry.targetY + dropHeightMax * (1 - eased);
        entry.mesh.visible = true;
        entry.edges.visible = true;
        entry.mesh.position.y = y;
        entry.edges.position.y = y;
        mat.opacity = 0.35 + 0.65 * eased;
        mat.emissive.setHex(0x3a1400);
        edgeMat.color.set("#c2410c");
      }
    }

    renderer.render(scene, camera);

    const stepLabel = isComplete
      ? `Selesai: ${totalUnits} / ${totalUnits} unit`
      : `Langkah: ${loadedCount} / ${totalUnits}`;
    const activeItemLabel = isComplete
      ? "Seluruh muatan telah tertata"
      : `${activeEntry.placement.sku} - ${activeEntry.placement.nama_barang}`;

    ctx.drawImage(renderer.domElement, 0, 0, width, height);
    drawHudOverlay(ctx, {
      width,
      height,
      title,
      dimsText,
      statsText,
      stepLabel,
      activeItemLabel,
      loadRatio,
    });
  };

  let encoder: VideoEncoder | null = null;
  try {
    options.onProgress?.(0);
    const outFileName = `Video_3D_${sanitizeFileName(options.fileNameBase)}.mp4`;

    if (encoderConfig) {
      let muxedOk = false;
      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        fastStart: "in-memory",
        firstTimestampBehavior: "offset",
        video: {
          codec: "avc",
          width,
          height,
        },
      });

      const frameDurationUs = Math.round(1_000_000 / fps);
      let encodeError: Error | null = null;
      let hasDecoderConfig = false;
      let isAnnexB = encoderConfig.avc?.format === "annexb";
      let cachedAvcC: Uint8Array | null = null;

      let lastTimestampUs = -1;
      let nonMonotonicDetected = false;

      encoder = new VideoEncoder({
        output: (chunk, meta) => {
          try {
            if (nonMonotonicDetected) return;
            const safeMeta = sanitizeMetaColorSpace(meta);
            if (safeMeta?.decoderConfig?.description) {
              hasDecoderConfig = true;
              isAnnexB = false;
              if (chunk.timestamp <= lastTimestampUs) {
                nonMonotonicDetected = true;
                return;
              }
              lastTimestampUs = chunk.timestamp;
              muxer.addVideoChunk(chunk, safeMeta);
              return;
            }

            if (hasDecoderConfig && !isAnnexB) {
              if (chunk.timestamp <= lastTimestampUs) {
                nonMonotonicDetected = true;
                return;
              }
              lastTimestampUs = chunk.timestamp;
              muxer.addVideoChunk(chunk, safeMeta);
              return;
            }

            const raw = new Uint8Array(chunk.byteLength);
            chunk.copyTo(raw);
            const { avcc, avcC } = annexBChunkToAvcc(raw);

            if (avcC) {
              isAnnexB = true;
              cachedAvcC = avcC;
            }

            if (avcc.length === 0) return;

            if (chunk.timestamp <= lastTimestampUs) {
              nonMonotonicDetected = true;
              return;
            }
            lastTimestampUs = chunk.timestamp;

            const activeAvcC = !hasDecoderConfig ? (avcC ?? cachedAvcC) : null;
            if (activeAvcC) {
              hasDecoderConfig = true;
            }

            const chunkMeta: EncodedVideoChunkMetadata | undefined = activeAvcC
              ? {
                  decoderConfig: {
                    codec: encoderConfig.codec,
                    codedWidth: width,
                    codedHeight: height,
                    description: activeAvcC,
                  },
                }
              : safeMeta;

            muxer.addVideoChunkRaw(
              avcc,
              chunk.type,
              chunk.timestamp,
              chunk.duration ?? frameDurationUs,
              chunkMeta
            );
          } catch (err) {
            encodeError = err instanceof Error ? err : new Error(String(err));
          }
        },
        error: (err) => {
          encodeError = err instanceof Error ? err : new Error(String(err));
        },
      });
      encoder.configure(encoderConfig);

      for (let i = 0; i < totalFrames; i++) {
        if (encodeError) throw encodeError;
        if (nonMonotonicDetected) break;
        renderFrameAt(i / totalFrames);

        const videoFrame = new VideoFrame(compositeCanvas, {
          timestamp: i * frameDurationUs,
          duration: frameDurationUs,
        });
        encoder.encode(videoFrame, { keyFrame: i % (fps * 2) === 0 });
        videoFrame.close();

        if (encoder.encodeQueueSize > 8) {
          await new Promise<void>((resolve) => {
            const timeout = window.setTimeout(resolve, 25);
            encoder?.addEventListener(
              "dequeue",
              () => {
                window.clearTimeout(timeout);
                resolve();
              },
              { once: true }
            );
          });
        }

        if (i % 3 === 0 || i === totalFrames - 1) {
          options.onProgress?.(Math.round(((i + 1) / totalFrames) * 100));
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }
      }

      if (encodeError) throw encodeError;
      await encoder.flush();
      if (encodeError) throw encodeError;

      if (hasDecoderConfig && !nonMonotonicDetected) {
        muxer.finalize();
        downloadBlob(new Blob([target.buffer], { type: "video/mp4" }), outFileName);
        muxedOk = true;
      }

      if (muxedOk) return;

      const fallbackMime = pickSupportedMediaRecorderMp4Type();
      if (!fallbackMime) {
        throw new Error(
          nonMonotonicDetected
            ? "Encoder H.264 browser menghasilkan frame tidak berurutan (B-frame). Coba gunakan Chrome atau Edge terbaru."
            : "Browser tidak menyertakan metadata decoder H.264 (SPS/PPS) untuk membuat MP4. Coba gunakan Chrome atau Edge terbaru."
        );
      }
      // Fall through to MediaRecorder fallback below.
    }

    // Fallback: MediaRecorder with native MP4 support (works on plain HTTP LAN or browsers omitting decoderConfig).
    const activeRecorderMime = recorderMime ?? pickSupportedMediaRecorderMp4Type();
    if (!activeRecorderMime) {
      throw new Error(
        "Browser atau koneksi ini tidak mendukung ekspor MP4 langsung. Gunakan Chrome/Edge terbaru atau akses melalui localhost/HTTPS."
      );
    }
    const stream = compositeCanvas.captureStream(fps);
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: activeRecorderMime,
      videoBitsPerSecond: 3_000_000,
    });

    await new Promise<void>((resolve, reject) => {
      let stopped = false;
      const startTime = performance.now();
      const durationMs = durationSec * 1000;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = () => {
        stopped = true;
        reject(new Error("Gagal merekam video MP4."));
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (chunks.length === 0) {
          reject(new Error("Hasil rekaman video kosong."));
          return;
        }
        downloadBlob(new Blob(chunks, { type: "video/mp4" }), outFileName);
        options.onProgress?.(100);
        resolve();
      };

      renderFrameAt(0);
      recorder.start(250);

      const tick = (now: number) => {
        if (stopped) return;
        const elapsed = now - startTime;
        const ratio = Math.min(1, elapsed / durationMs);
        renderFrameAt(ratio);
        options.onProgress?.(Math.round(ratio * 100));
        if (elapsed >= durationMs) {
          stopped = true;
          recorder.stop();
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  } finally {
    if (encoder && encoder.state !== "closed") {
      try {
        encoder.close();
      } catch {
        // Ignore close errors during cleanup.
      }
    }
    for (const d of disposables) {
      d.dispose();
    }
    renderer.forceContextLoss();
    renderer.dispose();
  }
}
