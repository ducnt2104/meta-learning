import React, { useEffect, useRef, useState } from 'react';
import { Rotate3d, Sparkles } from 'lucide-react';
import type { Rarity } from '@/catalog/types';

export interface Shop3DPreviewProps {
  itemId: string;
  name: string;
  colors: [string, string, string];
  rarity?: Rarity;
  modelGlbUrl?: string | null;
  active?: boolean;
  reduceMotion?: boolean;
  className?: string;
}

function canUseWebGL2(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2'));
  } catch {
    return false;
  }
}

/**
 * Blender-ready 3D Shop Previewer:
 * - Supports optional `.glb` asset path (`/assets/models/<id>.glb`) when present (checked cleanly before loading)
 * - Falls back automatically to a crisp procedural Three.js WebGL2 rotating polyhedron/torus/gem
 * - Falls back to a zero-GPU SVG emblem when WebGL2 is unavailable, `active=false`, or `reduceMotion=true`
 * - Always disposes geometries, materials, and WebGL renderer on unmount (zero GPU leak)
 */
export const Shop3DPreview: React.FC<Shop3DPreviewProps> = ({
  itemId,
  name,
  colors,
  rarity = 'rare',
  modelGlbUrl,
  active = false,
  reduceMotion = false,
  className = '',
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [webglReady, setWebglReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [c0, c1, c2] = colors;

  useEffect(() => {
    if (!active || reduceMotion || !canUseWebGL2()) {
      setWebglReady(false);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let cleanupFn: (() => void) | null = null;

    const mount = async () => {
      const container = hostRef.current;
      if (!container) return;

      try {
        const THREE = await import('three');
        if (cancelled || !hostRef.current) return;

        const width = Math.max(180, container.clientWidth || 240);
        const height = Math.max(140, container.clientHeight || 180);

        const renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          powerPreference: 'low-power',
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.setSize(width, height);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        container.innerHTML = '';
        container.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
        camera.position.set(0, 0.35, 3.3);

        const amb = new THREE.AmbientLight(0xffffff, 0.85);
        const key = new THREE.DirectionalLight(new THREE.Color(c1), 1.7);
        key.position.set(2.5, 3.5, 3);
        const rim = new THREE.PointLight(new THREE.Color(c2), 1.4, 12);
        rim.position.set(-2.5, -1.5, 2.2);
        scene.add(amb, key, rim);

        const group = new THREE.Group();
        scene.add(group);

        const disposables: Array<{ dispose: () => void }> = [];
        let disposed = false;

        const disposeAll = () => {
          if (disposed) return;
          disposed = true;
          if (rafId) {
            window.cancelAnimationFrame(rafId);
            rafId = 0;
          }
          scene.traverse((obj) => {
            const mesh = obj as {
              geometry?: { dispose: () => void };
              material?: { dispose: () => void } | Array<{ dispose: () => void }>;
            };
            if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
              mesh.geometry.dispose();
            }
            if (mesh.material) {
              if (Array.isArray(mesh.material)) {
                mesh.material.forEach((m) => m?.dispose?.());
              } else if (typeof mesh.material.dispose === 'function') {
                mesh.material.dispose();
              }
            }
          });
          disposables.forEach((d) => d.dispose());
          renderer.dispose();
          renderer.forceContextLoss?.();
          if (renderer.domElement.parentNode === container) {
            container.removeChild(renderer.domElement);
          }
        };

        // Optional Blender .glb loader path when asset is explicitly shipped under /assets/models/
        let loadedGlb = false;
        const candidateUrl = modelGlbUrl || null;
        if (candidateUrl) {
          try {
            const head = await fetch(candidateUrl, { method: 'HEAD' });
            const ct = head.headers.get('content-type') || '';
            if (head.ok && !ct.includes('text/html')) {
              const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
              const loader = new GLTFLoader();
              const gltf = await loader.loadAsync(candidateUrl);
              if (cancelled) {
                group.add(gltf.scene);
                disposeAll();
                return;
              }
              const box = new THREE.Box3().setFromObject(gltf.scene);
              const size = box.getSize(new THREE.Vector3());
              const maxDim = Math.max(size.x, size.y, size.z, 0.001);
              const scale = 1.65 / maxDim;
              gltf.scene.scale.setScalar(scale);
              const center = box.getCenter(new THREE.Vector3()).multiplyScalar(scale);
              gltf.scene.position.sub(center);
              group.add(gltf.scene);
              loadedGlb = true;
            }
          } catch {
            // Fall through smoothly to procedural Three.js artifact
          }
        }

        if (cancelled) {
          disposeAll();
          return;
        }

        if (!loadedGlb) {
          const coreGeo =
            rarity === 'mythic'
              ? new THREE.IcosahedronGeometry(0.76, 0)
              : rarity === 'legendary'
              ? new THREE.OctahedronGeometry(0.82, 0)
              : new THREE.DodecahedronGeometry(0.72, 0);
          const coreMat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(c0),
            emissive: new THREE.Color(c1),
            emissiveIntensity: 0.35,
            metalness: 0.62,
            roughness: 0.22,
          });
          const coreMesh = new THREE.Mesh(coreGeo, coreMat);
          group.add(coreMesh);
          disposables.push(coreGeo, coreMat);

          const ringGeo = new THREE.TorusGeometry(1.06, 0.045, 16, 64);
          const ringMat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(c2),
            emissive: new THREE.Color(c2),
            emissiveIntensity: 0.45,
            metalness: 0.8,
            roughness: 0.2,
          });
          const ringMesh = new THREE.Mesh(ringGeo, ringMat);
          ringMesh.rotation.x = Math.PI * 0.34;
          group.add(ringMesh);
          disposables.push(ringGeo, ringMat);

          if (rarity === 'epic' || rarity === 'legendary' || rarity === 'mythic') {
            const haloGeo = new THREE.TorusGeometry(1.24, 0.025, 12, 64);
            const haloMat = new THREE.MeshBasicMaterial({
              color: new THREE.Color(c1),
              transparent: true,
              opacity: 0.72,
            });
            const haloMesh = new THREE.Mesh(haloGeo, haloMat);
            haloMesh.rotation.x = -Math.PI * 0.28;
            haloMesh.rotation.y = Math.PI * 0.22;
            group.add(haloMesh);
            disposables.push(haloGeo, haloMat);
          }
        }

        if (cancelled) {
          disposeAll();
          return;
        }

        setWebglReady(true);
        setFailed(false);

        let lastTime = performance.now();
        const animate = (now: number) => {
          if (cancelled) return;
          if (!document.hidden) {
            const dt = Math.min(0.05, (now - lastTime) / 1000);
            lastTime = now;
            group.rotation.y += dt * 0.85;
            group.rotation.x = Math.sin(now * 0.0012) * 0.2;
            renderer.render(scene, camera);
          }
          rafId = window.requestAnimationFrame(animate);
        };
        rafId = window.requestAnimationFrame(animate);

        cleanupFn = disposeAll;
      } catch {
        if (!cancelled) {
          setFailed(true);
          setWebglReady(false);
        }
      }
    };

    void mount();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      cleanupFn?.();
    };
  }, [active, reduceMotion, itemId, modelGlbUrl, c0, c1, c2, rarity]);

  return (
    <div
      className={`relative flex h-full w-full items-center justify-center overflow-hidden rounded-xl border border-white/15 ${className}`}
      style={{
        background: `radial-gradient(circle at 30% 25%, ${c1}55, transparent 60%), radial-gradient(circle at 75% 75%, ${c2}44, transparent 60%), linear-gradient(135deg, #0b1120 0%, ${c0}66 100%)`,
      }}
      aria-label={`Xem trước 3D: ${name}`}
    >
      <div
        ref={hostRef}
        className={`h-full w-full transition-opacity duration-200 ${webglReady && !failed ? 'opacity-100' : 'opacity-0'}`}
      />
      {(!webglReady || failed) && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <svg viewBox="0 0 120 120" className="h-24 w-24 drop-shadow-lg" aria-hidden="true">
            <defs>
              <linearGradient id={`g3d-${itemId}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={c0} />
                <stop offset="55%" stopColor={c1} />
                <stop offset="100%" stopColor={c2} />
              </linearGradient>
            </defs>
            <ellipse
              cx="60"
              cy="60"
              rx="42"
              ry="16"
              fill="none"
              stroke={c2}
              strokeWidth="2.5"
              transform="rotate(-18 60 60)"
              opacity="0.85"
            />
            <polygon
              points="60,20 92,46 80,88 40,88 28,46"
              fill={`url(#g3d-${itemId})`}
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="2"
            />
            <polygon points="60,20 75,54 45,54" fill="rgba(255,255,255,0.28)" />
          </svg>
        </div>
      )}
      <span className="pointer-events-none absolute bottom-1.5 right-2 inline-flex items-center gap-1 rounded-md bg-black/50 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
        {webglReady ? <Rotate3d className="h-3 w-3 text-cyan-300" /> : <Sparkles className="h-3 w-3 text-amber-300" />}
        {webglReady ? 'WebGL2 3D' : '3D / SVG'}
      </span>
    </div>
  );
};

export default Shop3DPreview;
