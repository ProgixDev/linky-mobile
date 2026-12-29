'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';

/**
 * LE NŒUD LINKY EN 3D — le logo (deux brins entrelacés, vert et or) en vrai
 * relief, qui tourne doucement et suit le doigt / la souris.
 *
 * LOI DU 3G : three.js pèse ~150 Ko compressés. Il n'est donc chargé
 *   - qu'APRÈS l'affichage de la page (requestIdleCallback),
 *   - que si la connexion n'est ni « 2G/3G » ni en mode économie de données,
 *   - que si l'appareil sait faire du WebGL.
 * Sinon, et pendant le chargement, on montre une image fixe du même nœud
 * (/images/knot-3d.webp, rendue depuis cette scène) : même allure, 0 script.
 *
 * GÉOMÉTRIE : chaque brin est une lemniscate (un « 8 ») aux deux boucles de
 * tailles différentes ; le second brin est le premier tourné de 180°, comme
 * dans le logo. Le relief z a été cherché numériquement pour que les tubes
 * ne se traversent jamais (écart mini entre axes : 0,187 > 2 × rayon).
 */

const KNOT = {
  m: 0.78,
  d: 0.25,
  s: 3,
  c: 0.12,
  h: 0.62,
  z: [0.045, 0.0627, -0.0144, -0.0095, -0.0497, -0.0183],
  radius: 0.086,
};

function knotPoint(t: number, sign: 1 | -1): [number, number, number] {
  const { m, d, s, c, h, z } = KNOT;
  const k = m - d * Math.tanh(s * Math.cos(t));
  const x = Math.cos(t) * k + c;
  const y = h * Math.sin(2 * t) * k;
  const zz =
    z[0] * Math.sin(t) +
    z[1] * Math.cos(t) +
    z[2] * Math.sin(2 * t) +
    z[3] * Math.cos(2 * t) +
    z[4] * Math.sin(3 * t) +
    z[5] * Math.cos(3 * t);
  return [sign * x, sign * y, zz];
}

function shouldLoad3D(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
    deviceMemory?: number;
  };
  const conn = nav.connection;
  if (conn?.saveData) return false;
  if (conn?.effectiveType && /2g|3g/.test(conn.effectiveType)) return false;
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 2) return false;
  if ((nav.hardwareConcurrency ?? 4) < 3) return false;
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function LinkKnot3D({
  className = '',
  priority = false,
  posterSizes = '(min-width: 1024px) 560px, 90vw',
}: {
  className?: string;
  priority?: boolean;
  posterSizes?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !shouldLoad3D()) return;

    let disposed = false;
    let cleanup: (() => void) | undefined;

    const start = async () => {
      const THREE = await import('three');
      const { RoomEnvironment } = await import(
        'three/examples/jsm/environments/RoomEnvironment.js'
      );
      if (disposed) return;

      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      let renderer: import('three').WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          powerPreference: 'high-performance',
        });
      } catch {
        return;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.92;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);
      const canvas = renderer.domElement;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.position = 'absolute';
      canvas.style.inset = '0';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.opacity = '0';
      canvas.style.transition = 'opacity .9s ease';
      host.appendChild(canvas);

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;

      const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
      camera.position.set(0, 0, 5);

      const key = new THREE.DirectionalLight(0xffe2b0, 1.6);
      key.position.set(-3, 4, 5);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0x5fe3b4, 0.9);
      rim.position.set(4, -2, -3);
      scene.add(rim);

      const group = new THREE.Group();
      scene.add(group);

      const makeStrand = (sign: 1 | -1, material: import('three').Material) => {
        const pts: import('three').Vector3[] = [];
        const n = 240;
        for (let i = 0; i < n; i++) {
          const [x, y, z] = knotPoint((i / n) * Math.PI * 2, sign);
          pts.push(new THREE.Vector3(x, y, z));
        }
        const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
        const geo = new THREE.TubeGeometry(curve, 520, KNOT.radius, 28, true);
        return new THREE.Mesh(geo, material);
      };

      const emerald = new THREE.MeshPhysicalMaterial({
        color: 0x06563f,
        roughness: 0.3,
        metalness: 0.2,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        sheen: 0.12,
        sheenColor: new THREE.Color(0x5fe3b4),
      });
      const gold = new THREE.MeshPhysicalMaterial({
        color: 0xe39a2c,
        roughness: 0.24,
        metalness: 0.55,
        clearcoat: 0.7,
        clearcoatRoughness: 0.1,
      });
      const a = makeStrand(1, emerald);
      const b = makeStrand(-1, gold);
      group.add(a, b);
      group.scale.setScalar(1.08);

      // Pointeur (souris ou doigt) → inclinaison cible, lissée à chaque image.
      const target = { x: 0, y: 0 };
      const cur = { x: 0, y: 0 };
      const onPointer = (e: PointerEvent) => {
        const r = host.getBoundingClientRect();
        target.x = ((e.clientX - r.left) / r.width - 0.5) * 2;
        target.y = ((e.clientY - r.top) / r.height - 0.5) * 2;
      };
      const onLeave = () => {
        target.x = 0;
        target.y = 0;
      };
      window.addEventListener('pointermove', onPointer, { passive: true });
      document.documentElement.addEventListener('pointerleave', onLeave);

      const resize = () => {
        const w = host.clientWidth || 1;
        const h = host.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        // Le nœud est deux fois plus large que haut : sur un cadre étroit,
        // on recule la caméra pour qu'il ne soit jamais coupé.
        camera.position.z = w / h < 1.25 ? 5 * (1.25 / (w / h)) : 5;
        camera.updateProjectionMatrix();
      };
      const ro = new ResizeObserver(resize);
      ro.observe(host);
      resize();

      let visible = true;
      let raf = 0;
      const io = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !raf) raf = requestAnimationFrame(tick);
      });
      io.observe(host);

      const t0 = performance.now();
      let first = true;
      const tick = () => {
        raf = 0;
        const t = (performance.now() - t0) / 1000;
        cur.x += (target.x - cur.x) * 0.05;
        cur.y += (target.y - cur.y) * 0.05;
        const motion = reduce ? 0 : 1;
        group.rotation.y = -0.35 + motion * (Math.sin(t * 0.35) * 0.45) + cur.x * 0.55;
        group.rotation.x = 0.18 + motion * (Math.sin(t * 0.27) * 0.12) + cur.y * 0.35;
        group.rotation.z = motion * Math.sin(t * 0.2) * 0.05;
        group.position.y = motion * Math.sin(t * 0.9) * 0.05;
        renderer.render(scene, camera);
        if (first) {
          first = false;
          canvas.style.opacity = '1';
          setLive(true);
        }
        if (visible && !document.hidden && !(reduce && t > 0.5)) {
          raf = requestAnimationFrame(tick);
        }
      };
      const onVis = () => {
        if (!document.hidden && visible && !raf) raf = requestAnimationFrame(tick);
      };
      document.addEventListener('visibilitychange', onVis);
      raf = requestAnimationFrame(tick);

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        window.removeEventListener('pointermove', onPointer);
        document.documentElement.removeEventListener('pointerleave', onLeave);
        document.removeEventListener('visibilitychange', onVis);
        a.geometry.dispose();
        b.geometry.dispose();
        emerald.dispose();
        gold.dispose();
        envTex.dispose();
        pmrem.dispose();
        renderer.dispose();
        canvas.remove();
      };
    };

    // Appelé SUR window (pas détaché dans une variable : « Illegal invocation »).
    const hasIdle = 'requestIdleCallback' in window;
    const idleId = hasIdle
      ? window.requestIdleCallback(() => void start(), { timeout: 1500 })
      : window.setTimeout(() => void start(), 300);

    return () => {
      disposed = true;
      if (hasIdle) window.cancelIdleCallback(idleId);
      else window.clearTimeout(idleId);
      cleanup?.();
    };
  }, []);

  return (
    <div ref={hostRef} className={`relative ${className}`}>
      <Image
        src="/images/knot-3d.webp"
        alt=""
        aria-hidden
        fill
        priority={priority}
        sizes={posterSizes}
        className={`object-contain transition-opacity duration-700 ${live ? 'opacity-0' : 'opacity-100'}`}
      />
    </div>
  );
}
