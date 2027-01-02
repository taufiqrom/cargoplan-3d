import * as THREE from "three";
import type { PlacementRow, RencanaMuatan } from "./types";

export interface ContainerSnapshots {
  isoDataUrl: string;
  topDataUrl: string;
}

export interface ContainerDimensionsInput {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  label?: string;
}

export interface SceneBoxEntry {
  placement: PlacementRow;
  mesh: THREE.Mesh;
  edges: THREE.LineSegments;
  targetY: number;
}

export function buildContainerScene(
  container: ContainerDimensionsInput,
  placements: PlacementRow[]
): {
  scene: THREE.Scene;
  disposables: Array<{ dispose: () => void }>;
  boxEntries: SceneBoxEntry[];
  L: number;
  W: number;
  H: number;
} {
  const L = Math.max(Number(container.lengthCm) || 590, 50);
  const W = Math.max(Number(container.widthCm) || 235, 50);
  const H = Math.max(Number(container.heightCm) || 239, 50);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#f4f4f4");

  const disposables: Array<{ dispose: () => void }> = [];

  const ambient = new THREE.AmbientLight("#ffffff", 0.78);
  const sun = new THREE.DirectionalLight("#ffffff", 0.62);
  sun.position.set(L * 1.2, H * 2.4, W * 1.6);
  const fill = new THREE.DirectionalLight("#dbe3ec", 0.35);
  fill.position.set(-L * 0.8, H, -W * 1.2);
  scene.add(ambient, sun, fill);

  // Floor slab
  const floorGeo = new THREE.BoxGeometry(L, 3, W);
  const floorMat = new THREE.MeshStandardMaterial({ color: "#c6c6c6", roughness: 0.9 });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(L / 2, -1.5, W / 2);
  scene.add(floorMesh);
  disposables.push(floorGeo, floorMat);

  // Inner wall marker (X = 0)
  const backGeo = new THREE.PlaneGeometry(W, H);
  const backMat = new THREE.MeshBasicMaterial({
    color: "#161616",
    opacity: 0.08,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const backWall = new THREE.Mesh(backGeo, backMat);
  backWall.rotation.y = Math.PI / 2;
  backWall.position.set(0, H / 2, W / 2);
  scene.add(backWall);
  disposables.push(backGeo, backMat);

  // Outer wireframe
  const shellGeo = new THREE.BoxGeometry(L, H, W);
  const shellEdges = new THREE.EdgesGeometry(shellGeo);
  const shellMat = new THREE.LineBasicMaterial({ color: "#161616" });
  const shellLines = new THREE.LineSegments(shellEdges, shellMat);
  shellLines.position.set(L / 2, H / 2, W / 2);
  scene.add(shellLines);
  disposables.push(shellGeo, shellEdges, shellMat);

  // Rear door highlight frame (X = L)
  const doorGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(L, 0, 0),
    new THREE.Vector3(L, H, 0),
    new THREE.Vector3(L, H, W),
    new THREE.Vector3(L, 0, W),
    new THREE.Vector3(L, 0, 0),
  ]);
  const doorMat = new THREE.LineBasicMaterial({ color: "#c2410c" });
  scene.add(new THREE.Line(doorGeo, doorMat));
  disposables.push(doorGeo, doorMat);

  // Cargo boxes colored by product hex (ordered by urutan_muat)
  const sortedPlacements = [...placements].sort((a, b) => a.urutan_muat - b.urutan_muat);
  const boxEntries: SceneBoxEntry[] = [];
  for (const p of sortedPlacements) {
    const geo = new THREE.BoxGeometry(p.dimensi_l_cm, p.dimensi_h_cm, p.dimensi_w_cm);
    const color = /^#[0-9A-Fa-f]{6}$/.test(p.warna_hex) ? p.warna_hex : "#0f2d46";
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.55,
      metalness: 0.04,
      transparent: true,
      opacity: 0.94,
    });
    const mesh = new THREE.Mesh(geo, mat);
    const targetY = p.posisi_z_cm + p.dimensi_h_cm / 2;
    mesh.position.set(
      p.posisi_x_cm + p.dimensi_l_cm / 2,
      targetY,
      p.posisi_y_cm + p.dimensi_w_cm / 2
    );

    const edgeGeo = new THREE.EdgesGeometry(geo);
    const edgeMat = new THREE.LineBasicMaterial({ color: "#161616" });
    const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
    edgeLines.position.copy(mesh.position);

    scene.add(mesh, edgeLines);
    disposables.push(geo, mat, edgeGeo, edgeMat);
    boxEntries.push({ placement: p, mesh, edges: edgeLines, targetY });
  }

  return { scene, disposables, boxEntries, L, W, H };
}

/**
 * Renders offscreen 3D isometric & top-down PNG snapshots of the container and
 * all placed boxes for embedding inside the exported PDF guide.
 */
export function renderContainerSnapshots(
  plan: RencanaMuatan,
  placements: PlacementRow[]
): ContainerSnapshots | null {
  if (typeof window === "undefined") return null;

  let renderer: THREE.WebGLRenderer | null = null;
  let disposables: Array<{ dispose: () => void }> = [];
  try {
    const built = buildContainerScene(
      {
        lengthCm: plan.kontainer_panjang_cm,
        widthCm: plan.kontainer_lebar_cm,
        heightCm: plan.kontainer_tinggi_cm,
        label: plan.nama_kontainer,
      },
      placements
    );
    disposables = built.disposables;
    const { scene, L, W, H } = built;
    const maxDim = Math.max(L, W, H);

    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(1);

    // 1. Isometric 3/4 view (1080 x 520)
    const isoW = 1080;
    const isoH = 520;
    renderer.setSize(isoW, isoH, false);
    const isoCam = new THREE.PerspectiveCamera(34, isoW / isoH, 1, maxDim * 20);
    isoCam.position.set(L * 1.28, H * 1.48, W * 2.25);
    isoCam.lookAt(L / 2, H * 0.42, W / 2);
    renderer.render(scene, isoCam);
    const isoDataUrl = renderer.domElement.toDataURL("image/png");

    // 2. Top-down orthographic plan view (1080 x 360)
    const topW = 1080;
    const topH = 360;
    renderer.setSize(topW, topH, false);
    const padX = L * 0.08;
    const padZ = W * 0.22;
    const halfSpanW = (L + padX * 2) / 2;
    const halfSpanH = Math.max((W + padZ * 2) / 2, halfSpanW * (topH / topW));
    const adjustedHalfW = Math.max(halfSpanW, halfSpanH * (topW / topH));
    const topCam = new THREE.OrthographicCamera(
      -adjustedHalfW,
      adjustedHalfW,
      halfSpanH,
      -halfSpanH,
      1,
      maxDim * 20
    );
    topCam.position.set(L / 2, H * 4 + maxDim, W / 2);
    topCam.up.set(0, 0, -1);
    topCam.lookAt(L / 2, 0, W / 2);
    renderer.render(scene, topCam);
    const topDataUrl = renderer.domElement.toDataURL("image/png");

    return { isoDataUrl, topDataUrl };
  } catch {
    return null;
  } finally {
    for (const d of disposables) {
      d.dispose();
    }
    if (renderer) {
      renderer.forceContextLoss();
      renderer.dispose();
    }
  }
}
