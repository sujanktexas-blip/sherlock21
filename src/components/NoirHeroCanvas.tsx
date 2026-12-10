import { useEffect, useRef, useState } from 'react';

interface NoirHeroCanvasProps {
  reducedMotion: boolean;
}

const PARTICLE_COUNT = 1550;
const THREAD_SEGMENTS = 56;
const PULSE_ORB_COUNT = 3;

/**
 * Full-bleed lazy-loaded Three.js nocturnal evidence canvas:
 * - Dynamically imports `three` + `RoomEnvironment` after first paint
 * - Renders ~1,550 drifting nocturnal particles + distant evidence constellation pins & filaments
 * - Two composite multi-part orbital beacons (LOST amber, FOUND cyan) with dual counter-rotating
 *   gyroscopic rings, expanding 3D sonar pulse waves, and smooth mouse-driven magnetic attraction
 * - Dynamic evidence red catenary thread with 3 luminous AI signal pulses gliding continuously along it
 * - Smooth damped 3D camera parallax reacting to pointer movement
 * - Strict software-WebGL detection + afterDraw pacing, zero per-frame allocations, full GPU disposal
 */
export function NoirHeroCanvas({ reducedMotion }: NoirHeroCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    if (reducedMotion) {
      return;
    }

    const container = containerRef.current;
    if (!container) {
      return;
    }

    let cancelled = false;
    let cleanupScene: (() => void) | null = null;

    const initAfterFirstPaint = () => {
      if (cancelled) return;

      Promise.all([
        import('three'),
        import('three/addons/environments/RoomEnvironment.js'),
      ])
        .then(([THREE, { RoomEnvironment }]) => {
          if (cancelled || !container) return;

          // Probe WebGL support & detect software WebGL from GPU renderer string
          const probeCanvas = document.createElement('canvas');
          const probeGl =
            (probeCanvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
            (probeCanvas.getContext('webgl') as WebGLRenderingContext | null);
          if (!probeGl) {
            setWebglUnavailable(true);
            return;
          }

          let isSoftwareGl = false;
          try {
            const debugExt = probeGl.getExtension('WEBGL_debug_renderer_info');
            const rendererParam = debugExt ? debugExt.UNMASKED_RENDERER_WEBGL : probeGl.RENDERER;
            const gpuString = String(probeGl.getParameter(rendererParam) ?? '');
            isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuString);
          } catch {
            isSoftwareGl = false;
          } finally {
            probeGl.getExtension('WEBGL_lose_context')?.loseContext();
          }

          let renderer: InstanceType<typeof THREE.WebGLRenderer>;
          try {
            renderer = new THREE.WebGLRenderer({
              antialias: !isSoftwareGl,
              alpha: true,
              powerPreference: 'high-performance',
            });
          } catch {
            setWebglUnavailable(true);
            return;
          }

          renderer.outputColorSpace = THREE.SRGBColorSpace;
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.12;
          renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));

          const rect = container.getBoundingClientRect();
          const width = Math.max(1, rect.width);
          const height = Math.max(1, rect.height);
          renderer.setSize(width, height);
          renderer.domElement.style.display = 'block';
          renderer.domElement.style.width = '100%';
          renderer.domElement.style.height = '100%';
          container.appendChild(renderer.domElement);

          const scene = new THREE.Scene();
          scene.fog = new THREE.FogExp2(0x071e1b, 0.044);

          // Procedural studio environment map so metallic rings catch crisp specular highlights
          const pmremGenerator = new THREE.PMREMGenerator(renderer);
          const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
          scene.environment = envRT.texture;
          pmremGenerator.dispose();

          const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 100);
          camera.position.set(0, 0.25, 11.4);

          // Emerald-teal & champagne-gold lighting rig
          const hemiLight = new THREE.HemisphereLight(0x2dd4bf, 0x071e1b, 1.0);
          scene.add(hemiLight);
          const keyLight = new THREE.DirectionalLight(0xfbbf24, 1.25);
          keyLight.position.set(-6, 5, 8);
          scene.add(keyLight);
          const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.05);
          rimLight.position.set(6, -2, 6);
          scene.add(rimLight);

          // Track all disposable GPU resources
          const geometries: Array<{ dispose: () => void }> = [];
          const materials: Array<{ dispose: () => void }> = [];

          // 1. ~1,550 drifting particles with depth parallax
          const particlePositions = new Float32Array(PARTICLE_COUNT * 3);
          const particleColors = new Float32Array(PARTICLE_COUNT * 3);
          const particleSpeeds = new Float32Array(PARTICLE_COUNT);
          const particlePhase = new Float32Array(PARTICLE_COUNT);
          const colPaper = new THREE.Color(0xecfdf5);
          const colAmber = new THREE.Color(0xfbbf24);
          const colCyan = new THREE.Color(0x38bdf8);
          const colRed = new THREE.Color(0xfb7185);
          const tmpCol = new THREE.Color();

          for (let i = 0; i < PARTICLE_COUNT; i += 1) {
            particlePositions[i * 3] = (Math.random() - 0.5) * 28;
            particlePositions[i * 3 + 1] = (Math.random() - 0.5) * 15;
            particlePositions[i * 3 + 2] = (Math.random() - 0.5) * 14 - 2.2;
            particleSpeeds[i] = 0.09 + Math.random() * 0.26;
            particlePhase[i] = Math.random() * Math.PI * 2;

            const r = Math.random();
            if (r < 0.66) tmpCol.copy(colPaper).multiplyScalar(0.58);
            else if (r < 0.82) tmpCol.copy(colAmber).multiplyScalar(0.84);
            else if (r < 0.95) tmpCol.copy(colCyan).multiplyScalar(0.84);
            else tmpCol.copy(colRed).multiplyScalar(0.9);

            particleColors[i * 3] = tmpCol.r;
            particleColors[i * 3 + 1] = tmpCol.g;
            particleColors[i * 3 + 2] = tmpCol.b;
          }

          const particleGeo = new THREE.BufferGeometry();
          particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
          particleGeo.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));
          const particleMat = new THREE.PointsMaterial({
            size: 0.058,
            vertexColors: true,
            transparent: true,
            opacity: 0.78,
            depthWrite: false,
            sizeAttenuation: true,
          });
          geometries.push(particleGeo);
          materials.push(particleMat);
          const particles = new THREE.Points(particleGeo, particleMat);
          scene.add(particles);

          // 2. Background secondary evidence constellation (subtle depth nodes & fine filaments)
          const constellationGroup = new THREE.Group();
          const secondaryCoords: Array<[number, number, number]> = [
            [0.3, 3.1, -3.5],
            [3.2, 2.7, -3.1],
            [5.8, 1.1, -3.6],
            [2.4, -2.9, -3.2],
            [5.6, -2.5, -3.8],
            [-1.2, -2.4, -4.0],
          ];
          const miniPinGeo = new THREE.OctahedronGeometry(0.09, 0);
          const miniPinMat = new THREE.MeshStandardMaterial({
            color: 0xecfdf5,
            emissive: 0x2dd4bf,
            emissiveIntensity: 0.48,
            roughness: 0.35,
            metalness: 0.7,
          });
          geometries.push(miniPinGeo);
          materials.push(miniPinMat);

          secondaryCoords.forEach(([x, y, z]) => {
            const m = new THREE.Mesh(miniPinGeo, miniPinMat);
            m.position.set(x, y, z);
            constellationGroup.add(m);
          });

          const filamentPairs: Array<[number, number]> = [
            [0, 1],
            [1, 2],
            [1, 3],
            [2, 4],
            [3, 4],
            [3, 5],
          ];
          const filamentPositions = new Float32Array(filamentPairs.length * 2 * 3);
          filamentPairs.forEach(([a, b], idx) => {
            const pa = secondaryCoords[a];
            const pb = secondaryCoords[b];
            filamentPositions[idx * 6] = pa[0];
            filamentPositions[idx * 6 + 1] = pa[1];
            filamentPositions[idx * 6 + 2] = pa[2];
            filamentPositions[idx * 6 + 3] = pb[0];
            filamentPositions[idx * 6 + 4] = pb[1];
            filamentPositions[idx * 6 + 5] = pb[2];
          });
          const filamentGeo = new THREE.BufferGeometry();
          filamentGeo.setAttribute('position', new THREE.BufferAttribute(filamentPositions, 3));
          const filamentMat = new THREE.LineBasicMaterial({
            color: 0x2dd4bf,
            transparent: true,
            opacity: 0.22,
          });
          geometries.push(filamentGeo);
          materials.push(filamentMat);
          constellationGroup.add(new THREE.LineSegments(filamentGeo, filamentMat));
          scene.add(constellationGroup);

          // 3. Composite 6-part orbital evidence beacon builder (THREE.Group)
          const createEvidenceNode = (hexColor: number) => {
            const group = new THREE.Group();

            // Primary luminous core
            const coreGeo = new THREE.SphereGeometry(0.24, 24, 24);
            const coreMat = new THREE.MeshStandardMaterial({
              color: hexColor,
              emissive: hexColor,
              emissiveIntensity: 1.55,
              roughness: 0.18,
              metalness: 0.35,
            });
            const core = new THREE.Mesh(coreGeo, coreMat);

            // Inner gyroscopic ring
            const ringGeo = new THREE.TorusGeometry(0.46, 0.024, 14, 52);
            const ringMat = new THREE.MeshStandardMaterial({
              color: hexColor,
              emissive: hexColor,
              emissiveIntensity: 0.7,
              roughness: 0.22,
              metalness: 0.85,
              transparent: true,
              opacity: 0.86,
            });
            const ring = new THREE.Mesh(ringGeo, ringMat);

            // Outer counter-rotating brass/silver calibration ring
            const outerRingGeo = new THREE.TorusGeometry(0.68, 0.014, 12, 60);
            const outerRingMat = new THREE.MeshStandardMaterial({
              color: 0xf4f1ea,
              emissive: hexColor,
              emissiveIntensity: 0.35,
              roughness: 0.28,
              metalness: 0.9,
              transparent: true,
              opacity: 0.55,
            });
            const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);

            // Expanding sonar pulse wave ring
            const sonarGeo = new THREE.RingGeometry(0.42, 0.46, 48);
            const sonarMat = new THREE.MeshBasicMaterial({
              color: hexColor,
              transparent: true,
              opacity: 0.45,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
            const sonar = new THREE.Mesh(sonarGeo, sonarMat);

            // Soft volumetric-style glow halo
            const haloGeo = new THREE.SphereGeometry(0.76, 20, 20);
            const haloMat = new THREE.MeshBasicMaterial({
              color: hexColor,
              transparent: true,
              opacity: 0.15,
              depthWrite: false,
            });
            const halo = new THREE.Mesh(haloGeo, haloMat);

            // Metallic pushpin needle anchoring the node into the nocturnal board
            const pinGeo = new THREE.CylinderGeometry(0.02, 0.008, 0.72, 10);
            const pinMat = new THREE.MeshStandardMaterial({
              color: 0xf4f1ea,
              roughness: 0.22,
              metalness: 0.92,
            });
            const pin = new THREE.Mesh(pinGeo, pinMat);
            pin.rotation.x = Math.PI / 2;
            pin.position.z = -0.38;

            geometries.push(coreGeo, ringGeo, outerRingGeo, sonarGeo, haloGeo, pinGeo);
            materials.push(coreMat, ringMat, outerRingMat, sonarMat, haloMat, pinMat);
            group.add(core, ring, outerRing, sonar, halo, pin);
            return { group, coreMat, ring, outerRing, sonar, sonarMat, halo };
          };

          // Place LOST (champagne gold) and FOUND (glacier sky) on the right side of the hero frame
          const lostNode = createEvidenceNode(0xfbbf24);
          const foundNode = createEvidenceNode(0x38bdf8);
          lostNode.group.position.set(1.15, 1.4, 0.45);
          foundNode.group.position.set(4.55, -1.1, -0.15);
          scene.add(lostNode.group, foundNode.group);

          // 4. Dynamic Evidence Red Thread connecting LOST -> FOUND + luminous secondary glow thread
          const threadPositions = new Float32Array((THREAD_SEGMENTS + 1) * 3);
          const threadGeo = new THREE.BufferGeometry();
          const threadPosAttr = new THREE.BufferAttribute(threadPositions, 3);
          threadGeo.setAttribute('position', threadPosAttr);
          const threadMat = new THREE.LineBasicMaterial({
            color: 0xfb7185,
            transparent: true,
            opacity: 0.96,
          });
          geometries.push(threadGeo);
          materials.push(threadMat);
          const redThread = new THREE.Line(threadGeo, threadMat);
          scene.add(redThread);

          // 5. Traveling AI signal pulses gliding continuously along the red evidence thread
          const pulseOrbGeo = new THREE.SphereGeometry(0.085, 14, 14);
          const pulseHaloGeo = new THREE.SphereGeometry(0.22, 12, 12);
          geometries.push(pulseOrbGeo, pulseHaloGeo);

          const pulseOrbs: Array<{
            group: InstanceType<typeof THREE.Group>;
            phaseOffset: number;
            speed: number;
            direction: 1 | -1;
          }> = [];

          for (let i = 0; i < PULSE_ORB_COUNT; i += 1) {
            const orbColor = i === 0 ? 0xfbbf24 : i === 1 ? 0x38bdf8 : 0xfb7185;
            const orbMat = new THREE.MeshBasicMaterial({ color: orbColor });
            const orbGlowMat = new THREE.MeshBasicMaterial({
              color: orbColor,
              transparent: true,
              opacity: 0.34,
              depthWrite: false,
            });
            materials.push(orbMat, orbGlowMat);

            const orbGroup = new THREE.Group();
            orbGroup.add(new THREE.Mesh(pulseOrbGeo, orbMat), new THREE.Mesh(pulseHaloGeo, orbGlowMat));
            scene.add(orbGroup);
            pulseOrbs.push({
              group: orbGroup,
              phaseOffset: i / PULSE_ORB_COUNT,
              speed: 0.32 + i * 0.06,
              direction: i === 1 ? -1 : 1,
            });
          }

          // Reusable math vectors outside the render loop (zero per-frame GC)
          const vStart = new THREE.Vector3();
          const vMid = new THREE.Vector3();
          const vEnd = new THREE.Vector3();

          // Interaction & lifecycle state
          let pointerX = 0;
          let pointerY = 0;
          let pointerIntensity = 0;
          let isVisible = true;
          let isTabVisible = !document.hidden;
          let frameId = 0;
          let threadReveal = 0;

          const clock = new THREE.Clock();

          const onPointerMove = (e: PointerEvent) => {
            const bounds = container.getBoundingClientRect();
            if (bounds.width <= 0 || bounds.height <= 0) return;
            pointerX = ((e.clientX - bounds.left) / bounds.width) * 2 - 1;
            pointerY = -(((e.clientY - bounds.top) / bounds.height) * 2 - 1);
            pointerIntensity = 1;
          };

          const onPointerLeave = () => {
            pointerIntensity = 0;
          };

          const onResize = () => {
            const r = container.getBoundingClientRect();
            const w = Math.max(1, r.width);
            const h = Math.max(1, r.height);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
            renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
          };

          const onContextLost = (event: Event) => {
            event.preventDefault();
            cancelLoop();
            setWebglUnavailable(true);
          };

          const cancelLoop = () => {
            if (frameId) {
              cancelAnimationFrame(frameId);
              window.clearTimeout(frameId);
              frameId = 0;
            }
          };

          const afterDraw = (cb: () => void) => {
            const gl = renderer.getContext() as WebGL2RenderingContext;
            if (typeof gl.fenceSync === 'function') {
              const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
              gl.flush();
              const poll = () => {
                if (cancelled || !isVisible || !isTabVisible) return;
                const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
                if (state === gl.UNSIGNALED) {
                  frameId = window.setTimeout(poll, 6);
                } else {
                  if (sync) gl.deleteSync(sync);
                  frameId = window.setTimeout(cb, 80);
                }
              };
              frameId = window.setTimeout(poll, 6);
            } else {
              frameId = window.setTimeout(cb, 90);
            }
          };

          const tick = () => {
            if (cancelled || !isVisible || !isTabVisible) {
              frameId = 0;
              return;
            }

            const dt = Math.min(clock.getDelta(), 0.05);
            const elapsed = clock.getElapsedTime();

            // 1. Drifting nocturnal dust with subtle sinusoidal sway
            const posArr = particleGeo.attributes.position.array as Float32Array;
            for (let i = 0; i < PARTICLE_COUNT; i += 1) {
              let y = posArr[i * 3 + 1] + particleSpeeds[i] * dt * 0.52;
              if (y > 7.5) y = -7.5;
              posArr[i * 3 + 1] = y;
              posArr[i * 3] += Math.sin(elapsed * 0.4 + particlePhase[i]) * dt * 0.03;
            }
            particleGeo.attributes.position.needsUpdate = true;
            particles.rotation.y = elapsed * 0.018;

            // Gentle background constellation breathing
            constellationGroup.rotation.z = Math.sin(elapsed * 0.16) * 0.04;
            constellationGroup.position.y = Math.sin(elapsed * 0.25) * 0.18;

            // 2. Smooth 3D camera parallax damped to pointer
            const camTargetX = pointerX * 0.45 * pointerIntensity;
            const camTargetY = 0.25 + pointerY * 0.32 * pointerIntensity;
            camera.position.x = THREE.MathUtils.damp(camera.position.x, camTargetX, 2.4, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, camTargetY, 2.4, dt);
            camera.lookAt(1.2, 0.1, 0);

            // 3. Mouse-driven magnetic attraction: LOST (amber) and FOUND (cyan) draw closer
            const pull = pointerIntensity * 0.62;
            const lostTargetX = 0.85 + pull * 1.2 + pointerX * 0.55;
            const lostTargetY = 1.4 - pull * 0.48 + pointerY * 0.48 + Math.sin(elapsed * 1.05) * 0.16;
            const foundTargetX = 4.45 - pull * 1.2 + pointerX * 0.38;
            const foundTargetY = -1.1 + pull * 0.48 + pointerY * 0.38 + Math.cos(elapsed * 0.95) * 0.16;

            lostNode.group.position.x = THREE.MathUtils.damp(lostNode.group.position.x, lostTargetX, 3.4, dt);
            lostNode.group.position.y = THREE.MathUtils.damp(lostNode.group.position.y, lostTargetY, 3.4, dt);
            foundNode.group.position.x = THREE.MathUtils.damp(foundNode.group.position.x, foundTargetX, 3.4, dt);
            foundNode.group.position.y = THREE.MathUtils.damp(foundNode.group.position.y, foundTargetY, 3.4, dt);

            // Gyroscopic rings + sonar ripple waves + breathing emissive cores
            lostNode.ring.rotation.z = elapsed * 0.55;
            lostNode.ring.rotation.x = Math.sin(elapsed * 0.65) * 0.45;
            lostNode.outerRing.rotation.y = -elapsed * 0.38;
            lostNode.outerRing.rotation.x = Math.cos(elapsed * 0.4) * 0.5;
            lostNode.coreMat.emissiveIntensity = 1.35 + Math.sin(elapsed * 2.4) * 0.32;
            const lostSonarT = (elapsed * 0.42) % 1;
            const lostSonarScale = 0.9 + lostSonarT * 2.3;
            lostNode.sonar.scale.set(lostSonarScale, lostSonarScale, 1);
            lostNode.sonarMat.opacity = (1 - lostSonarT) * 0.48;

            foundNode.ring.rotation.z = -elapsed * 0.5;
            foundNode.ring.rotation.y = Math.cos(elapsed * 0.6) * 0.45;
            foundNode.outerRing.rotation.x = elapsed * 0.42;
            foundNode.outerRing.rotation.z = Math.sin(elapsed * 0.35) * 0.4;
            foundNode.coreMat.emissiveIntensity = 1.35 + Math.cos(elapsed * 2.2) * 0.32;
            const foundSonarT = ((elapsed * 0.42) + 0.5) % 1;
            const foundSonarScale = 0.9 + foundSonarT * 2.3;
            foundNode.sonar.scale.set(foundSonarScale, foundSonarScale, 1);
            foundNode.sonarMat.opacity = (1 - foundSonarT) * 0.48;

            // 4. Update dynamic red evidence thread curve
            vStart.copy(lostNode.group.position);
            vEnd.copy(foundNode.group.position);
            const dist = vStart.distanceTo(vEnd);
            const sag = Math.max(0.14, dist * 0.14 - pull * 0.3 + Math.sin(elapsed * 1.4) * 0.04);
            vMid.copy(vStart).add(vEnd).multiplyScalar(0.5);
            vMid.y -= sag;
            vMid.z += 0.32;

            for (let i = 0; i <= THREAD_SEGMENTS; i += 1) {
              const t = i / THREAD_SEGMENTS;
              const inv = 1 - t;
              threadPositions[i * 3] = inv * inv * vStart.x + 2 * inv * t * vMid.x + t * t * vEnd.x;
              threadPositions[i * 3 + 1] = inv * inv * vStart.y + 2 * inv * t * vMid.y + t * t * vEnd.y;
              threadPositions[i * 3 + 2] = inv * inv * vStart.z + 2 * inv * t * vMid.z + t * t * vEnd.z;
            }
            threadPosAttr.needsUpdate = true;

            threadReveal = Math.min(1, threadReveal + dt * 0.68);
            threadGeo.setDrawRange(0, Math.max(2, Math.floor(threadReveal * (THREAD_SEGMENTS + 1))));

            // 5. Move luminous agent signal pulses smoothly along the quadratic Bezier red thread
            for (let p = 0; p < pulseOrbs.length; p += 1) {
              const orb = pulseOrbs[p];
              const rawT = (elapsed * orb.speed + orb.phaseOffset) % 1;
              const t = orb.direction === 1 ? rawT : 1 - rawT;
              const clampedT = t * threadReveal;
              const inv = 1 - clampedT;
              orb.group.position.set(
                inv * inv * vStart.x + 2 * inv * clampedT * vMid.x + clampedT * clampedT * vEnd.x,
                inv * inv * vStart.y + 2 * inv * clampedT * vMid.y + clampedT * clampedT * vEnd.y,
                inv * inv * vStart.z + 2 * inv * clampedT * vMid.z + clampedT * clampedT * vEnd.z,
              );
              const pulseScale = 0.85 + Math.sin(elapsed * 6 + p * 2) * 0.2;
              orb.group.scale.setScalar(pulseScale);
            }

            renderer.render(scene, camera);

            if (isSoftwareGl) {
              afterDraw(tick);
            } else {
              frameId = requestAnimationFrame(tick);
            }
          };

          const startLoop = () => {
            if (!frameId && !cancelled && isVisible && isTabVisible) {
              clock.getDelta();
              tick();
            }
          };

          const onVisibilityChange = () => {
            isTabVisible = !document.hidden;
            if (isTabVisible) startLoop();
            else cancelLoop();
          };

          const observer = new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              isVisible = Boolean(entry?.isIntersecting);
              if (isVisible) startLoop();
              else cancelLoop();
            },
            { threshold: 0.05 },
          );
          observer.observe(container);

          window.addEventListener('pointermove', onPointerMove, { passive: true });
          window.addEventListener('pointerleave', onPointerLeave, { passive: true });
          window.addEventListener('resize', onResize, { passive: true });
          document.addEventListener('visibilitychange', onVisibilityChange);
          renderer.domElement.addEventListener('webglcontextlost', onContextLost);

          if (!isSoftwareGl) {
            renderer.compile(scene, camera);
          }
          startLoop();

          cleanupScene = () => {
            cancelLoop();
            observer.disconnect();
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerleave', onPointerLeave);
            window.removeEventListener('resize', onResize);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
            geometries.forEach((g) => g.dispose());
            materials.forEach((m) => m.dispose());
            envRT.dispose();
            renderer.dispose();
            if (renderer.domElement.parentNode === container) {
              container.removeChild(renderer.domElement);
            }
          };
        })
        .catch(() => {
          if (!cancelled) {
            setWebglUnavailable(true);
          }
        });
    };

    // Defer Three.js loading until after first paint
    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    let deferId = 0;
    if (typeof idleWindow.requestIdleCallback === 'function') {
      deferId = idleWindow.requestIdleCallback(initAfterFirstPaint, { timeout: 220 });
    } else {
      deferId = window.setTimeout(initAfterFirstPaint, 50);
    }

    return () => {
      cancelled = true;
      if (typeof idleWindow.cancelIdleCallback === 'function') {
        idleWindow.cancelIdleCallback(deferId);
      } else {
        window.clearTimeout(deferId);
      }
      if (cleanupScene) {
        cleanupScene();
      }
    };
  }, [reducedMotion]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="absolute inset-0 overflow-hidden pointer-events-none"
      style={{
        background:
          reducedMotion || webglUnavailable
            ? 'radial-gradient(circle at 72% 36%, rgba(251, 191, 36, 0.16), transparent 34%), radial-gradient(circle at 84% 66%, rgba(45, 212, 191, 0.18), transparent 36%), linear-gradient(135deg, #071e1b 0%, #0b2d28 55%, #071e1b 100%)'
            : 'linear-gradient(135deg, #071e1b 0%, #0b2d28 55%, #071e1b 100%)',
      }}
    >
      {(reducedMotion || webglUnavailable) && (
        <svg
          className="w-full h-full opacity-75"
          viewBox="0 0 1200 700"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          <path
            d="M 800 240 Q 910 380 1010 465"
            stroke="#fb7185"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="800" cy="240" r="10" fill="#fbbf24" />
          <circle cx="800" cy="240" r="24" stroke="#fbbf24" strokeOpacity="0.4" />
          <circle cx="1010" cy="465" r="10" fill="#38bdf8" />
          <circle cx="1010" cy="465" r="24" stroke="#38bdf8" strokeOpacity="0.4" />
        </svg>
      )}
    </div>
  );
}
