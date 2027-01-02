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
const DEFAULT_DURATION_SEC = 8;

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
    progressRatio: number;
  }
) {
  const { width, height, title, dimsText, statsText, progressRatio } = opts;
  const pad = 24;

  // Top-left solid Charcoal header bar matching DESIGN.md
  ctx.save();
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

  // Bottom-left orientation legend
  const legendText = "Garis oranye: pintu belakang   |   Dinding dalam: X = 0 cm";
  ctx.font = "500 13px 'IBM Plex Sans', Arial, sans-serif";
  const legendW = ctx.measureText(legendText).width + 24;
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.fillRect(pad, height - pad - 32, legendW, 32);
  ctx.strokeStyle = "#8d8d8d";
  ctx.lineWidth = 1;
  ctx.strokeRect(pad + 0.5, height - pad - 31.5, legendW - 1, 31);
  ctx.fillStyle = "#161616";
  ctx.fillText(legendText, pad + 12, height - pad - 23);

  // Bottom-right brand & angle readout
  const angleDeg = Math.round(progressRatio * 360) % 360;
  const rightText = `CargoPlan 3D   |   ${String(angleDeg).padStart(3, "0")}°`;
  ctx.font = "500 13px 'IBM Plex Mono', Consolas, monospace";
  const rightW = ctx.measureText(rightText).width + 24;
  ctx.fillStyle = "#161616";
  ctx.fillRect(width - pad - rightW, height - pad - 32, rightW, 32);
  ctx.fillStyle = "#fdba74";
  ctx.fillText(rightText, width - pad - rightW + 12, height - pad - 23);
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
        bitrate: 4_500_000,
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
  const durationSec = options.durationSec ?? DEFAULT_DURATION_SEC;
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
  const { scene, disposables, L, W, H } = built;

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

  const renderFrameAt = (progressRatio: number) => {
    const angle = orbit.startAngle + progressRatio * Math.PI * 2;
    camera.position.set(
      orbit.target.x + Math.cos(angle) * orbit.radius,
      orbit.elevationY,
      orbit.target.z + Math.sin(angle) * orbit.radius
    );
    camera.lookAt(orbit.target);
    renderer.render(scene, camera);

    ctx.drawImage(renderer.domElement, 0, 0, width, height);
    drawHudOverlay(ctx, {
      width,
      height,
      title,
      dimsText,
      statsText,
      progressRatio,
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
      videoBitsPerSecond: 4_000_000,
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
