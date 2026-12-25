"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { PlacementRow } from "@/lib/types";

interface ContainerDimensions {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  label?: string;
}

interface ContainerViewer3DProps {
  container: ContainerDimensions;
  placements: PlacementRow[];
  visibleStep: number;
  unplacedCount?: number | null;
  focusOrder?: number | null;
  onSelectPlacement?: (placement: PlacementRow | null) => void;
}

interface TooltipState {
  placement: PlacementRow;
  x: number;
  y: number;
}

export function ContainerViewer3D({
  container,
  placements,
  visibleStep,
  unplacedCount = null,
  focusOrder = null,
  onSelectPlacement,
}: ContainerViewer3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [selected, setSelected] = useState<PlacementRow | null>(null);
  const [dismissedFocus, setDismissedFocus] = useState<number | null>(null);

  const activeSelected =
    selected ??
    (focusOrder && dismissedFocus !== focusOrder
      ? (placements.find((p) => p.urutan_muat === focusOrder) ?? null)
      : null);

  const sceneRefs = useRef<{
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    boxGroup: THREE.Group;
    meshes: Map<number, THREE.Mesh>;
    edgesMap: Map<number, THREE.LineSegments>;
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
  } | null>(null);

  const onSelectRef = useRef(onSelectPlacement);
  useEffect(() => {
    onSelectRef.current = onSelectPlacement;
  }, [onSelectPlacement]);

  // Initialize Three.js scene once per container dimension change.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const width = host.clientWidth || 640;
    const height = host.clientHeight || 420;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#e0effc");

    const L = Math.max(container.lengthCm, 50);
    const W = Math.max(container.widthCm, 50);
    const H = Math.max(container.heightCm, 50);
    const maxDim = Math.max(L, W, H);

    const camera = new THREE.PerspectiveCamera(42, width / height, 1, maxDim * 20);
    camera.position.set(L * 1.15, H * 1.35, W * 2.1);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    host.replaceChildren(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    controls.target.set(L / 2, H / 2, W / 2);
    controls.minDistance = maxDim * 0.25;
    controls.maxDistance = maxDim * 5;
    controls.update();

    const ambient = new THREE.AmbientLight("#ffffff", 0.78);
    scene.add(ambient);

    const sun = new THREE.DirectionalLight("#fffaf0", 0.8);
    sun.position.set(L * 1.2, H * 2.4, W * 1.6);
    scene.add(sun);

    const fill = new THREE.DirectionalLight("#94a3b8", 0.4);
    fill.position.set(-L * 0.8, H, -W * 1.2);
    scene.add(fill);

    // Container floor slab
    const floorGeo = new THREE.BoxGeometry(L, 4, W);
    const floorMat = new THREE.MeshStandardMaterial({ color: "#b6c2cf", roughness: 0.86 });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(L / 2, -2, W / 2);
    scene.add(floorMesh);

    // Back wall indicator (X = 0, inner wall loaded first)
    const backWallGeo = new THREE.PlaneGeometry(W, H);
    const backWallMat = new THREE.MeshBasicMaterial({
      color: "#0f2d46",
      opacity: 0.08,
      transparent: true,
      side: THREE.DoubleSide,
    });
    const backWall = new THREE.Mesh(backWallGeo, backWallMat);
    backWall.rotation.y = Math.PI / 2;
    backWall.position.set(0, H / 2, W / 2);
    scene.add(backWall);

    // Wireframe shell
    const shellGeo = new THREE.BoxGeometry(L, H, W);
    const shellEdges = new THREE.EdgesGeometry(shellGeo);
    const shellMat = new THREE.LineBasicMaterial({ color: "#0f2d46" });
    const shellLines = new THREE.LineSegments(shellEdges, shellMat);
    shellLines.position.set(L / 2, H / 2, W / 2);
    scene.add(shellLines);

    // Door frame accent at X = L (rear doors)
    const doorGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(L, 0, 0),
      new THREE.Vector3(L, H, 0),
      new THREE.Vector3(L, H, W),
      new THREE.Vector3(L, 0, W),
      new THREE.Vector3(L, 0, 0),
    ]);
    const doorMat = new THREE.LineBasicMaterial({ color: "#c2410c" });
    scene.add(new THREE.Line(doorGeo, doorMat));

    // Axis helper placed near inner floor origin (0,0,0)
    const axes = new THREE.AxesHelper(Math.min(L, W, H) * 0.45);
    axes.position.set(0, 1, 0);
    scene.add(axes);

    const boxGroup = new THREE.Group();
    scene.add(boxGroup);

    const meshes = new Map<number, THREE.Mesh>();
    const edgesMap = new Map<number, THREE.LineSegments>();

    sceneRefs.current = { camera, controls, boxGroup, meshes, edgesMap, renderer, scene };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let hoveredOrder: number | null = null;

    const getHitPlacement = (clientX: number, clientY: number): PlacementRow | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const visibleMeshes = Array.from(meshes.values()).filter((m) => m.visible);
      const hits = raycaster.intersectObjects(visibleMeshes, false);
      if (hits.length === 0) return null;
      return (hits[0].object.userData.placement as PlacementRow) ?? null;
    };

    const setHoverStyle = (order: number | null) => {
      if (hoveredOrder === order) return;
      if (hoveredOrder !== null) {
        const prev = meshes.get(hoveredOrder);
        if (prev) {
          (prev.material as THREE.MeshStandardMaterial).emissive.setHex(0x000000);
        }
      }
      hoveredOrder = order;
      if (order !== null) {
        const next = meshes.get(order);
        if (next) {
          (next.material as THREE.MeshStandardMaterial).emissive.setHex(0x333333);
        }
      }
    };

    const handlePointerMove = (ev: PointerEvent) => {
      const hit = getHitPlacement(ev.clientX, ev.clientY);
      if (!hit) {
        setHoverStyle(null);
        setTooltip(null);
        renderer.domElement.style.cursor = "grab";
        return;
      }
      renderer.domElement.style.cursor = "pointer";
      setHoverStyle(hit.urutan_muat);
      const rect = host.getBoundingClientRect();
      setTooltip({
        placement: hit,
        x: Math.min(Math.max(ev.clientX - rect.left + 12, 8), rect.width - 230),
        y: Math.min(Math.max(ev.clientY - rect.top + 12, 8), rect.height - 130),
      });
    };

    const handlePointerLeave = () => {
      setHoverStyle(null);
      setTooltip(null);
    };

    const handleClick = (ev: MouseEvent) => {
      const hit = getHitPlacement(ev.clientX, ev.clientY);
      setSelected(hit);
      onSelectRef.current?.(hit);
    };

    renderer.domElement.addEventListener("pointermove", handlePointerMove);
    renderer.domElement.addEventListener("pointerleave", handlePointerLeave);
    renderer.domElement.addEventListener("click", handleClick);
    renderer.domElement.style.cursor = "grab";

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(entry.contentRect.width, 200);
      const h = Math.max(entry.contentRect.height, 200);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(host);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerleave", handlePointerLeave);
      renderer.domElement.removeEventListener("click", handleClick);
      controls.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      backWallGeo.dispose();
      backWallMat.dispose();
      shellGeo.dispose();
      shellEdges.dispose();
      shellMat.dispose();
      doorGeo.dispose();
      doorMat.dispose();
      boxGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          obj.geometry.dispose();
          const mat = obj.material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat.dispose();
        }
      });
      renderer.dispose();
      sceneRefs.current = null;
    };
  }, [container.lengthCm, container.widthCm, container.heightCm]);

  // Populate cargo boxes whenever placements change.
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;

    const { boxGroup, meshes, edgesMap } = refs;
    boxGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    });
    boxGroup.clear();
    meshes.clear();
    edgesMap.clear();

    for (const p of placements) {
      const geo = new THREE.BoxGeometry(p.dimensi_l_cm, p.dimensi_h_cm, p.dimensi_w_cm);
      const color = /^#[0-9A-Fa-f]{6}$/.test(p.warna_hex) ? p.warna_hex : "#0f2d46";
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.55,
        metalness: 0.05,
        transparent: true,
        opacity: p.sudah_dimuat_lapangan ? 0.96 : 0.9,
      });

      const mesh = new THREE.Mesh(geo, mat);
      // Map DB (x_cm=length, y_cm=width, z_cm=height) -> Three.js Y-up (X, Z, Y)
      mesh.position.set(
        p.posisi_x_cm + p.dimensi_l_cm / 2,
        p.posisi_z_cm + p.dimensi_h_cm / 2,
        p.posisi_y_cm + p.dimensi_w_cm / 2
      );
      mesh.userData = { placement: p };

      const edgeGeo = new THREE.EdgesGeometry(geo);
      const edgeMat = new THREE.LineBasicMaterial({ color: "#14191d" });
      const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
      edgeLines.position.copy(mesh.position);

      boxGroup.add(mesh);
      boxGroup.add(edgeLines);
      meshes.set(p.urutan_muat, mesh);
      edgesMap.set(p.urutan_muat, edgeLines);
    }
  }, [placements]);

  // Update visibility & highlight whenever step slider or focusOrder changes.
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    const { meshes, edgesMap, camera, controls } = refs;

    for (const p of placements) {
      const visible = p.urutan_muat <= visibleStep;
      const mesh = meshes.get(p.urutan_muat);
      const edges = edgesMap.get(p.urutan_muat);
      if (mesh) {
        mesh.visible = visible;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const isFocus =
          focusOrder === p.urutan_muat || activeSelected?.urutan_muat === p.urutan_muat;
        mat.opacity = isFocus ? 1 : p.urutan_muat === visibleStep ? 0.98 : 0.88;
        mat.emissive.setHex(isFocus ? 0x552200 : 0x000000);
      }
      if (edges) {
        edges.visible = visible;
        const edgeMat = edges.material as THREE.LineBasicMaterial;
        edgeMat.color.set(
          focusOrder === p.urutan_muat || activeSelected?.urutan_muat === p.urutan_muat
            ? "#c2410c"
            : "#14191d"
        );
      }
    }

    if (focusOrder) {
      const target = placements.find((p) => p.urutan_muat === focusOrder);
      if (target) {
        const cx = target.posisi_x_cm + target.dimensi_l_cm / 2;
        const cy = target.posisi_z_cm + target.dimensi_h_cm / 2;
        const cz = target.posisi_y_cm + target.dimensi_w_cm / 2;
        controls.target.set(cx, cy, cz);
        camera.position.set(
          cx + Math.max(target.dimensi_l_cm * 2.2, 180),
          cy + Math.max(target.dimensi_h_cm * 2.2, 150),
          cz + Math.max(target.dimensi_w_cm * 2.5, 190)
        );
        controls.update();
      }
    }
  }, [placements, visibleStep, focusOrder, activeSelected?.urutan_muat]);

  function resetCamera() {
    const refs = sceneRefs.current;
    if (!refs) return;
    const { camera, controls } = refs;
    const L = Math.max(container.lengthCm, 50);
    const W = Math.max(container.widthCm, 50);
    const H = Math.max(container.heightCm, 50);
    controls.target.set(L / 2, H / 2, W / 2);
    camera.position.set(L * 1.15, H * 1.35, W * 2.1);
    controls.update();
  }

  return (
    <div className="space-y-3">
      <div className="relative w-full h-[380px] sm:h-[460px] rounded-lg border border-[#94a3b8] bg-[#e1e8ef] overflow-hidden">
        <div
          ref={hostRef}
          className="w-full h-full"
          role="img"
          aria-label={`Visualisasi 3D kontainer ${container.label ?? ""} ukuran ${container.lengthCm} x ${container.widthCm} x ${container.heightCm} cm dengan ${Math.min(visibleStep, placements.length)} dari ${placements.length} kotak ditampilkan.`}
        />

        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2 pointer-events-none max-w-[72%]">
          <span className="px-2.5 py-1 rounded-md bg-[#0b63ce] text-white text-xs font-mono-num font-semibold">
            {container.lengthCm} x {container.widthCm} x {container.heightCm} cm
          </span>
          <span className="px-2.5 py-1 rounded-md bg-white/95 border border-[#64748b] text-[#0f172a] text-xs font-medium">
            Garis oranye: pintu belakang
          </span>
          {unplacedCount !== null && (
            <span
              className={`px-2.5 py-1 rounded-md text-xs font-semibold font-mono-num border ${
                unplacedCount > 0
                  ? "bg-[#991b1b] text-white border-[#7f1d1d]"
                  : "bg-[#065f46] text-white border-[#064e3b]"
              }`}
            >
              {unplacedCount > 0
                ? `Tidak termuat: ${unplacedCount} unit`
                : "Semua termuat (0 gagal)"}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={resetCamera}
          className="absolute top-3 right-3 min-h-[38px] px-3.5 rounded-md bg-white border border-[#64748b] hover:bg-[#eef2f5] text-[#0f172a] text-xs font-semibold transition-colors"
        >
          Reset Kamera
        </button>

        {tooltip && (
          <div
            role="status"
            style={{ left: tooltip.x, top: tooltip.y }}
            className="absolute z-10 pointer-events-none w-[228px] rounded-md bg-[#0b63ce] text-white p-3 text-xs space-y-1 border border-[#60a5fa]"
          >
            <div className="font-semibold text-[#fde68a]">
              #{tooltip.placement.urutan_muat} {tooltip.placement.sku}
            </div>
            <div className="text-[#e0f2fe] truncate">{tooltip.placement.nama_barang}</div>
            <div className="font-mono-num text-white">
              Posisi: ({tooltip.placement.posisi_x_cm}, {tooltip.placement.posisi_y_cm},{" "}
              {tooltip.placement.posisi_z_cm}) cm
            </div>
            <div className="font-mono-num text-[#dbeafe]">
              Ukuran: {tooltip.placement.dimensi_l_cm} x {tooltip.placement.dimensi_w_cm} x{" "}
              {tooltip.placement.dimensi_h_cm} cm
            </div>
            <div className="text-[#dbeafe]">
              {tooltip.placement.sisi_posisi ?? "-"} / {tooltip.placement.zona_kedalaman ?? "-"}
            </div>
          </div>
        )}
      </div>

      {activeSelected && (
        <div className="p-3.5 rounded-md border border-[#0b63ce] bg-[#f0f7ff] text-xs sm:text-sm flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-semibold text-[#0b63ce]">
              Langkah #{activeSelected.urutan_muat}: {activeSelected.sku}
            </span>{" "}
            <span className="text-[#475569]">({activeSelected.nama_barang})</span>
            <div className="font-mono-num text-[#334155] mt-0.5 text-xs">
              X={activeSelected.posisi_x_cm} cm, Y={activeSelected.posisi_y_cm} cm, Z={activeSelected.posisi_z_cm} cm
              {" | "}Dimensi {activeSelected.dimensi_l_cm} x {activeSelected.dimensi_w_cm} x {activeSelected.dimensi_h_cm} cm
              {" | "}
              {activeSelected.is_diputar ? "Diputar 3D" : "Standar"}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelected(null);
              setDismissedFocus(focusOrder);
              onSelectRef.current?.(null);
            }}
            className="min-h-[38px] px-3 rounded-md border border-[#64748b] bg-white text-[#0f172a] hover:bg-[#eef2f5] text-xs font-medium transition-colors"
          >
            Tutup Pilihan
          </button>
        </div>
      )}
    </div>
  );
}
