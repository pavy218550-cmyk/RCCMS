import { useEffect, useRef, useState } from 'react';

/**
 * A lightweight, dependency-light 3D excavator built from Three.js primitives — no model file to
 * download, so it works fully offline. It auto-rotates, lets the visitor drag to spin it, and keeps
 * its boom/arm gently "digging". Three.js is imported lazily so it never weighs down the first paint,
 * and the whole render loop is paused when the super-admin turns animations off (html.no-anim).
 */
export default function Excavator3D({ accent = '#f5b100', className = '', height = 340 }) {
  const mountRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};

    (async () => {
      let THREE;
      try {
        THREE = await import('three');
      } catch {
        if (!disposed) setFailed(true);
        return;
      }
      if (disposed || !mountRef.current) return;

      const mount = mountRef.current;
      const noAnim = () => document.documentElement.classList.contains('no-anim');

      const scene = new THREE.Scene();
      const w = mount.clientWidth || 600;
      const h = height;
      const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
      camera.position.set(6.2, 3.8, 7.4);
      camera.lookAt(0, 0.6, 0);

      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      } catch {
        if (!disposed) setFailed(true);
        return;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      mount.appendChild(renderer.domElement);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.cursor = 'grab';
      renderer.domElement.style.touchAction = 'pan-y';

      // ---- lights ----
      scene.add(new THREE.HemisphereLight(0xffffff, 0x223044, 0.85));
      const key = new THREE.DirectionalLight(0xffffff, 1.4);
      key.position.set(6, 10, 6);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 40;
      key.shadow.camera.left = -10; key.shadow.camera.right = 10;
      key.shadow.camera.top = 10; key.shadow.camera.bottom = -10;
      scene.add(key);
      const rim = new THREE.DirectionalLight(new THREE.Color(accent), 0.6);
      rim.position.set(-6, 4, -5);
      scene.add(rim);

      // ---- materials ----
      const yellow = new THREE.MeshStandardMaterial({ color: new THREE.Color(accent), metalness: 0.3, roughness: 0.5 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, metalness: 0.5, roughness: 0.6 });
      const steel = new THREE.MeshStandardMaterial({ color: 0x8a8f98, metalness: 0.8, roughness: 0.4 });
      const glass = new THREE.MeshStandardMaterial({ color: 0x7fc4ff, metalness: 0.2, roughness: 0.1, transparent: true, opacity: 0.6 });

      const box = (x, y, z, m) => new THREE.Mesh(new THREE.BoxGeometry(x, y, z), m);
      const cyl = (r1, r2, hh, m, seg = 20) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, hh, seg), m);

      const rig = new THREE.Group();

      // ground shadow catcher
      const ground = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.ShadowMaterial({ opacity: 0.22 }));
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.98;
      ground.receiveShadow = true;
      scene.add(ground);

      // ---- tracks (crawler) ----
      const tracks = new THREE.Group();
      for (const side of [-1, 1]) {
        const t = box(3.8, 0.9, 0.9, dark);
        t.position.set(0, -0.55, side * 1.25);
        t.castShadow = true;
        tracks.add(t);
        for (const end of [-1, 1]) {
          const wheel = cyl(0.45, 0.45, 0.95, steel);
          wheel.rotation.x = Math.PI / 2;
          wheel.position.set(end * 1.7, -0.55, side * 1.25);
          wheel.castShadow = true;
          tracks.add(wheel);
        }
      }
      rig.add(tracks);

      // ---- rotating upper body (house) ----
      const house = new THREE.Group();
      house.position.y = 0.35;
      const base = box(2.6, 0.45, 2.8, yellow); base.castShadow = true; house.add(base);
      const body = box(2.2, 1.1, 2.4, yellow); body.position.set(-0.25, 0.75, 0); body.castShadow = true; house.add(body);
      const counterweight = box(0.7, 1.0, 2.4, dark); counterweight.position.set(-1.4, 0.6, 0); counterweight.castShadow = true; house.add(counterweight);

      // cab
      const cab = box(1.1, 1.15, 1.15, dark); cab.position.set(0.6, 0.85, 0.65); cab.castShadow = true; house.add(cab);
      const windshield = box(1.12, 0.8, 0.8, glass); windshield.position.set(0.63, 0.95, 0.66); house.add(windshield);
      // exhaust
      const pipe = cyl(0.1, 0.1, 0.55, steel); pipe.position.set(-0.1, 1.5, -0.7); pipe.castShadow = true; house.add(pipe);

      // ---- boom + arm + bucket (the digging arm) ----
      const arm = new THREE.Group();
      arm.position.set(1.0, 0.6, 0);

      const boom = box(2.6, 0.42, 0.42, yellow);
      boom.geometry.translate(1.3, 0, 0); // pivot at the near end
      boom.castShadow = true;
      arm.add(boom);

      const forearm = new THREE.Group();
      forearm.position.set(2.5, 0.25, 0);
      const stick = box(2.0, 0.34, 0.34, yellow);
      stick.geometry.translate(1.0, 0, 0);
      stick.castShadow = true;
      forearm.add(stick);

      const bucketPivot = new THREE.Group();
      bucketPivot.position.set(2.0, 0, 0);
      const bucket = box(0.75, 0.75, 0.95, steel);
      bucket.position.set(0.35, -0.3, 0);
      bucket.castShadow = true;
      // teeth
      for (let k = -1; k <= 1; k++) {
        const tooth = box(0.18, 0.22, 0.12, steel);
        tooth.position.set(0.72, -0.55, k * 0.3);
        bucketPivot.add(tooth);
      }
      bucketPivot.add(bucket);
      forearm.add(bucketPivot);
      arm.add(forearm);
      house.add(arm);

      rig.add(house);
      rig.position.y = 0.2;
      scene.add(rig);

      // ---- interaction: drag to spin, inertia, auto-rotate when idle ----
      let targetRotY = 0.5, curRotY = 0.5;
      let velocity = 0;
      let dragging = false, lastX = 0, idleAuto = true;

      const onDown = (e) => { dragging = true; idleAuto = false; lastX = (e.touches ? e.touches[0].clientX : e.clientX); renderer.domElement.style.cursor = 'grabbing'; };
      const onMove = (e) => {
        if (!dragging) return;
        const x = (e.touches ? e.touches[0].clientX : e.clientX);
        const dx = x - lastX; lastX = x;
        velocity = dx * 0.008;
        targetRotY += velocity;
      };
      const onUp = () => { dragging = false; renderer.domElement.style.cursor = 'grab'; setTimeout(() => { idleAuto = true; }, 2500); };

      renderer.domElement.addEventListener('mousedown', onDown);
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      renderer.domElement.addEventListener('touchstart', onDown, { passive: true });
      renderer.domElement.addEventListener('touchmove', onMove, { passive: true });
      renderer.domElement.addEventListener('touchend', onUp);

      const onResize = () => {
        const nw = mount.clientWidth || w;
        camera.aspect = nw / h; camera.updateProjectionMatrix();
        renderer.setSize(nw, h);
      };
      window.addEventListener('resize', onResize);

      setReady(true);
      let raf = 0; let t0 = performance.now();
      const loop = () => {
        raf = requestAnimationFrame(loop);
        const now = performance.now();
        const dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
        const still = noAnim();

        if (!dragging) {
          if (idleAuto && !still) targetRotY += dt * 0.35;
          velocity *= 0.9;
        }
        curRotY += (targetRotY - curRotY) * 0.12;
        house.rotation.y = curRotY;

        // gentle digging cycle (frozen when animations are off)
        const tt = still ? 0 : now / 1000;
        const dig = (Math.sin(tt * 0.8) + 1) / 2; // 0..1
        boom.parent.rotation.z = -0.5 - dig * 0.18;      // arm group
        forearm.rotation.z = -0.9 + dig * 0.7;
        bucketPivot.rotation.z = -0.6 - dig * 0.5;

        renderer.render(scene, camera);
      };
      loop();

      cleanup = () => {
        cancelAnimationFrame(raf);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        window.removeEventListener('resize', onResize);
        renderer.domElement.removeEventListener('mousedown', onDown);
        renderer.domElement.removeEventListener('touchstart', onDown);
        renderer.domElement.removeEventListener('touchmove', onMove);
        renderer.domElement.removeEventListener('touchend', onUp);
        scene.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        });
        renderer.dispose();
        if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
      };
    })();

    return () => { disposed = true; cleanup(); };
  }, [accent, height]);

  if (failed) return null;
  return (
    <div className={className} style={{ height }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
      {!ready && (
        <div className="absolute inset-0 grid place-items-center text-xs font-semibold text-white/50">3D…</div>
      )}
    </div>
  );
}
