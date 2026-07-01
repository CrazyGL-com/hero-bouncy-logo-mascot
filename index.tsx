import * as React from 'react';
import * as THREE from 'three';
import CrazyGLWrapper, {
	useContent,
	useHeroAnimationFrame,
	useHeroAssetGate,
	useHeroReady,
	type HeroComponentProps,
} from '@crazygl/core';
import { loadLogo3D } from '@crazygl/core/three/loadLogo3D';
import metadata from './metadata.json';
import './style.css';

/* ─────────────────────────────────────────────────────────────────────────
   Bouncy Logo Mascot — your mark, as a soft mascot-like 3D toy.

   Physics statement
     • Bounce-in     — vertical position governed by a damped harmonic
                       oscillator tuned to settle FAST and CLEAN. We use
                       a moderately higher zeta (~0.55) and a higher
                       natural frequency (~9 rad/s) so the toy reads as
                       "one confident squash + one small overshoot +
                       settle" within ~0.9-1.2s — no long micro-bounce
                       tail. ODE: y''(t) = -k*(y-target) - c*y'.
                       Anticipation stretch is sourced from |vy| while
                       falling, so the start curve eases smoothly out of
                       the initial state rather than snapping.
                       References: damped harmonic oscillator (Marion &
                       Thornton, Classical Dynamics); Disney 12 Principles.
     • Squash/stretch — non-uniform scale tied to velocity + landing
                       impact. When the mascot is moving DOWN fast,
                       scale.y stretches (anticipation); on impact,
                       scale.y compresses and scale.x = scale.z expand
                       (volume preservation). Driven by a separate
                       impact spring that fires on each y-velocity sign
                       change near the floor. Disney 12 principles:
                       Squash & Stretch must preserve apparent volume.
     • Cursor lean   — subtle non-uniform scale along the pointer-relative
                       direction. The toy "stretches" toward where the
                       cursor is, like a soft body leaning. Volume
                       preserved by perpendicular compression.
     • Material      — MeshPhysicalMaterial. metalness=0, roughness=0.25,
                       clearcoat=1.0, clearcoatRoughness=0.05, sheen=0.4.
                       Reads as a glossy lacquered toy (Cook-Torrance
                       microfacet + clearcoat layer = real plastic /
                       enamel response). Schlick Fresnel from clearcoat
                       gives the rim highlight automatically.
     • Confetti      — On pointerdown the logo "pops" and the pool of
                       small flat instanced quads (multi-colored
                       rectangles) explodes outward with radial + upward
                       biased velocities, tumbling around random axes
                       under gravity + air drag. Each rectangle fades
                       out via per-instance scale near end-of-life. The
                       logo itself disappears with a tiny puff scale
                       flash; after ~1.5s a new logo drops, restarting
                       the cycle.
     • Background    — soft pastel vertical gradient on a render-order-
                       back-most screen-facing plane. scene.background is
                       null so the canvas can go transparent when toggled.
     • Camera        — slight pointer parallax (subtle yaw + pitch).

   References
     • three.js examples: webgl_loader_gltf for GLB pipeline.
     • Skill: logo-as-3D-mesh dual input — silhouette OR GLB via
       loadLogo3D from @crazygl/core/three/loadLogo3D.
     • Damped harmonic oscillator — wikipedia.

   Coordinate spaces
     • world      — three.js scene. Floor anchor at world Y = 0; the
                    mascot's resting position sits with its visible centre
                    at y = restY (computed from its bbox).
     • model      — the loaded GLB local / extruded shape local space.
     • input.x/y  — 0..1 from top-left of hero bounds. We map to a yaw +
                    pitch offset for camera, and to a unit lean vector in
                    XY world space for the squash. Y is FLIPPED vs world Y
                    (pointer-down → squash toward world -y).
   ───────────────────────────────────────────────────────────────────────── */

type CachedLoad =
	| { kind: 'shapes'; shapes: THREE.Shape[]; aspect: number; key: string }
	| { kind: 'object'; object: THREE.Object3D; aspect: number; bbox: THREE.Box3; key: string };

interface Particle {
	// world position
	x: number; y: number; z: number;
	// velocity
	vx: number; vy: number; vz: number;
	// quaternion tumble — current orientation as a quaternion plus an
	// angular velocity (radians/sec) around a unit axis. Tumbling around
	// a random axis (not just Z) is what gives confetti its "fluttering
	// paper" look in 3D.
	qx: number; qy: number; qz: number; qw: number;
	axX: number; axY: number; axZ: number; // unit spin axis
	rotV: number;                            // rad/s around axis
	// life (seconds), age (seconds)
	life: number; age: number;
	// per-particle scale + width/height variance
	size: number; aspect: number;
	// alive flag — alive: age < life
	alive: boolean;
}

function BouncyLogoMascotInner(props: HeroComponentProps) {
	const {
		size,
		input,
		reducedMotion,
		rootRef,
		logo = 'https://crazygl.com/samples/logo-shape1.png',
		useGlbMaterials = true,
		logoColor = '#ff6ba6',
		bounceStrength = 1.0,
		bounceSpeed = 1.0,
		squashAmount = 0.6,
		cursorLean = 0.5,
		confettiCount = 100,
		confettiColor1 = '#ff6ba6',
		confettiColor2 = '#ffd166',
		confettiColor3 = '#5b8def',
		confettiColor4 = '#74e0a0',
		bgTop = '#fdeef4',
		bgBottom = '#f8d4e4',
		pointerParallax = 0.4,
		transparentBackground = false,
	} = props as any;

	const content = useContent(props);
	useHeroReady(props);
	const [mounted, setMounted] = React.useState(false);
	React.useEffect(() => setMounted(true), []);

	const bgStyle: React.CSSProperties = transparentBackground
		? { background: 'transparent' }
		: { background: `linear-gradient(180deg, ${bgTop} 0%, ${bgBottom} 100%)` };

	return (
		<>
			<crazygl-stage
				style={{
					position: 'absolute',
					inset: 0,
					zIndex: 0,
					overflow: 'hidden',
					...bgStyle,
				} as React.CSSProperties}
			>
				{mounted ? (
					<ThreeMascotStage
						rootRef={rootRef}
						size={size}
						input={input}
						reducedMotion={reducedMotion}
						logo={logo}
						useGlbMaterials={useGlbMaterials}
						logoColor={logoColor}
						bounceStrength={bounceStrength}
						bounceSpeed={bounceSpeed}
						squashAmount={squashAmount}
						cursorLean={cursorLean}
						confettiCount={confettiCount}
						confettiColor1={confettiColor1}
						confettiColor2={confettiColor2}
						confettiColor3={confettiColor3}
						confettiColor4={confettiColor4}
						bgTop={bgTop}
						bgBottom={bgBottom}
						pointerParallax={pointerParallax}
						transparentBackground={transparentBackground}
					/>
				) : null}
			</crazygl-stage>
			<crazygl-content
				style={{
					position: 'absolute',
					inset: 0,
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'flex-end',
					textAlign: 'right',
					zIndex: 1,
					pointerEvents: 'none',
				} as React.CSSProperties}
			>
				<div className="crazygl-blm-content">{content.node}</div>
			</crazygl-content>
		</>
	);
}

interface StageProps {
	rootRef: React.RefObject<HTMLElement | null>;
	size: { width: number; height: number; dpr: number };
	input: { x: number; y: number; active: boolean };
	reducedMotion: boolean;
	logo: string;
	useGlbMaterials: boolean;
	logoColor: string;
	bounceStrength: number;
	bounceSpeed: number;
	squashAmount: number;
	cursorLean: number;
	confettiCount: number;
	confettiColor1: string;
	confettiColor2: string;
	confettiColor3: string;
	confettiColor4: string;
	bgTop: string;
	bgBottom: string;
	pointerParallax: number;
	transparentBackground: boolean;
}

function hex(c: string): THREE.Color {
	return new THREE.Color(c);
}

function ThreeMascotStage(props: StageProps) {
	const {
		rootRef,
		size,
		input,
		reducedMotion,
		logo,
		useGlbMaterials,
		logoColor,
		bounceStrength,
		bounceSpeed,
		squashAmount,
		cursorLean,
		confettiCount,
		confettiColor1,
		confettiColor2,
		confettiColor3,
		confettiColor4,
		bgTop,
		bgBottom,
		pointerParallax,
		transparentBackground,
	} = props;

	const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
	const rendererRef = React.useRef<THREE.WebGLRenderer | null>(null);
	const sceneRef = React.useRef<THREE.Scene | null>(null);
	const cameraRef = React.useRef<THREE.PerspectiveCamera | null>(null);

	// Gate hero readiness on the async 3D logo load (loadLogo3D — off-DOM GLB /
	// SVG / rasterised shapes the readiness system can't see). Flip true on
	// every settled outcome of the load: resolve (incl. empty-shapes) or reject.
	const [assetReady, setAssetReady] = React.useState(false);
	useHeroAssetGate(assetReady);

	// Two nested groups so squash-stretch (non-uniform scale on inner)
	// can run independently of the bounce translation (position on outer).
	const stageGroupRef = React.useRef<THREE.Group | null>(null);   // y-position (bounce)
	const squashGroupRef = React.useRef<THREE.Group | null>(null);  // non-uniform scale
	const meshRef = React.useRef<THREE.Object3D | null>(null);
	const overrideMatRef = React.useRef<THREE.MeshPhysicalMaterial | null>(null);

	const bgPlaneRef = React.useRef<THREE.Mesh | null>(null);
	const bgMatRef = React.useRef<THREE.ShaderMaterial | null>(null);

	// Spring state (damped harmonic oscillator tuned for fast settle).
	// y is position relative to restY (rest is y = 0 in this local space;
	// the actual restY in world is computed from the bbox once loaded).
	// startY = initial drop height (above rest). vy starts at a slight
	// upward "anticipation" velocity so the curve reads as a held breath
	// → fall rather than an instant snap downward.
	const springRef = React.useRef({ y: 3.0, vy: 0.0, target: 0.0, initialized: false });
	// Impact spring drives squash. On y-velocity sign change near the
	// floor we inject an impulse into impact; impact decays back to 0.
	const impactRef = React.useRef({ s: 0.0, vs: 0.0 });
	// Logo visibility / respawn state. When the user clicks the logo we
	// hide it (visible=false), spawn the confetti burst, then count
	// `respawnTimer` seconds down to 0 and re-show + re-init the spring
	// so the new logo drops in from above.
	const logoStateRef = React.useRef({
		visible: true,
		respawnTimer: -1.0, // seconds remaining until respawn (negative = idle)
	});

	// Camera parallax smoothing.
	const yawRef = React.useRef(0);
	const pitchRef = React.useRef(0);

	// Particles — allocated once, mutated in place.
	const particlesRef = React.useRef<Particle[]>([]);
	const particleMeshRef = React.useRef<THREE.InstancedMesh | null>(null);
	const particleGeomRef = React.useRef<THREE.BufferGeometry | null>(null);
	const particleMatRef = React.useRef<THREE.MeshBasicMaterial | null>(null);
	// Temp objects for instance matrix updates (reused, no GC).
	const tmpObj = React.useMemo(() => new THREE.Object3D(), []);
	const tmpColor = React.useMemo(() => new THREE.Color(), []);
	const tmpQuat = React.useMemo(() => new THREE.Quaternion(), []);
	const tmpVec3 = React.useMemo(() => new THREE.Vector3(), []);
	// Loaded logo cache.
	const loadedRef = React.useRef<CachedLoad | null>(null);
	const [shapesVersion, setShapesVersion] = React.useState(0);
	const logoAspectRef = React.useRef(1);
	const geomBboxRef = React.useRef<{ minY: number; maxY: number; height: number } | null>(null);

	/* ── One-shot init ────────────────────────────────────────────────── */
	React.useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;

		const renderer = new THREE.WebGLRenderer({
			canvas,
			antialias: true,
			alpha: true,
			premultipliedAlpha: false,
			powerPreference: 'high-performance',
		});
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
		renderer.outputColorSpace = THREE.SRGBColorSpace;
		renderer.toneMapping = THREE.ACESFilmicToneMapping;
		renderer.toneMappingExposure = 1.05;
		renderer.setClearColor(0x000000, 0);
		rendererRef.current = renderer;

		const scene = new THREE.Scene();
		scene.background = null;
		sceneRef.current = scene;

		// 30° fov — slightly tele, comfortable mascot framing.
		const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
		camera.position.set(0, 0.7, 5.0);
		camera.lookAt(0, 0.7, 0);
		cameraRef.current = camera;

		// Lighting — keep it bright, soft, and warm so the glossy toy
		// catches highlights from multiple directions (a mascot needs
		// life, not moody studio shadows).
		const hemi = new THREE.HemisphereLight(0xfff6ee, 0xf5c7da, 0.9);
		scene.add(hemi);

		const key = new THREE.DirectionalLight(0xffffff, 1.7);
		key.position.set(2.2, 4.0, 3.2);
		scene.add(key);

		const fill = new THREE.DirectionalLight(0xffe6f0, 0.55);
		fill.position.set(-3.0, 2.0, 1.5);
		scene.add(fill);

		const rim = new THREE.DirectionalLight(0xfff4d8, 0.65);
		rim.position.set(-1.0, 2.5, -3.0);
		scene.add(rim);

		// Tiny environment so MeshPhysicalMaterial clearcoat gets a real
		// reflective response (not pitch-black). Use a procedural canvas
		// equirect — small, soft, no horizontal bands.
		const envCanvas = document.createElement('canvas');
		envCanvas.width = 256; envCanvas.height = 128;
		const ctx = envCanvas.getContext('2d')!;
		const grad = ctx.createLinearGradient(0, 0, 0, 128);
		grad.addColorStop(0.0, '#fff7f0');
		grad.addColorStop(0.45, '#ffe2ec');
		grad.addColorStop(1.0, '#ffd1c2');
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, 256, 128);
		// Scatter a few warm radial highlights — discrete radial only, no
		// horizontal bands (skill rule for equirect env maps).
		const blobs = [
			{ x: 60,  y: 28, r: 28, c: 'rgba(255,255,255,0.95)' },
			{ x: 200, y: 40, r: 36, c: 'rgba(255,230,250,0.85)' },
			{ x: 130, y: 80, r: 30, c: 'rgba(255,235,210,0.7)' },
		];
		for (const b of blobs) {
			const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
			g.addColorStop(0, b.c);
			g.addColorStop(1, 'rgba(255,255,255,0)');
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, 256, 128);
		}
		const envTex = new THREE.CanvasTexture(envCanvas);
		envTex.mapping = THREE.EquirectangularReflectionMapping;
		envTex.colorSpace = THREE.SRGBColorSpace;
		const pmrem = new THREE.PMREMGenerator(renderer);
		pmrem.compileEquirectangularShader();
		const envRT = pmrem.fromEquirectangular(envTex);
		envTex.dispose();
		pmrem.dispose();
		scene.environment = envRT.texture;

		// Background plane — pastel vertical gradient + tiny grain. We
		// render this through three.js (not just CSS) so the canvas can
		// participate in the pastel feel even when toggling transparent
		// (we disable this plane when transparent is on).
		const bgGeom = new THREE.PlaneGeometry(40, 24);
		const bgMat = new THREE.ShaderMaterial({
			uniforms: {
				u_top: { value: hex(bgTop) },
				u_bot: { value: hex(bgBottom) },
				u_time: { value: 0 },
				u_visible: { value: transparentBackground ? 0.0 : 1.0 },
			},
			vertexShader:
				/* glsl */ `
					varying vec2 vUv;
					void main() {
						vUv = uv;
						gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
					}
				`,
			fragmentShader:
				/* glsl */ `
					precision highp float;
					varying vec2 vUv;
					uniform vec3 u_top;
					uniform vec3 u_bot;
					uniform float u_time;
					uniform float u_visible;
					// Coordinate spaces:
					//   vUv      — 0..1 over the bg plane, origin bottom-left.
					//   gl_FragCoord — pixel space.
					// Multi-step non-linear hash (skill rule: no fract(sin)).
					float grain(vec2 fragCoord, float seed) {
						vec2 p = fract((fragCoord + vec2(seed * 7919.0, seed * 1283.0))
							* vec2(123.34, 456.21));
						p += dot(p, p + 45.32);
						return fract(p.x * p.y);
					}
					void main() {
						if (u_visible < 0.5) discard;
						float t = clamp(vUv.y, 0.0, 1.0);
						vec3 col = mix(u_bot, u_top, smoothstep(0.0, 1.0, t));
						// Soft radial vignette so corners don't read flat.
						vec2 c = vUv - 0.5;
						float r = length(c) * 1.25;
						float vig = smoothstep(0.55, 1.15, r);
						col *= mix(1.0, 0.92, vig);
						// Light grain — multi-step non-linear hash, no time
						// inside the dot product.
						float seed = fract(u_time * 71.41);
						float g = grain(gl_FragCoord.xy, seed);
						col += (g - 0.5) * 0.016;
						gl_FragColor = vec4(col, 1.0);
					}
				`,
			depthWrite: false,
			depthTest: false,
			side: THREE.DoubleSide,
		});
		const bgPlane = new THREE.Mesh(bgGeom, bgMat);
		bgPlane.position.set(0, 0, -10);
		bgPlane.renderOrder = -1000;
		scene.add(bgPlane);
		bgPlaneRef.current = bgPlane;
		bgMatRef.current = bgMat;

		// Stage + squash groups.
		const stageGroup = new THREE.Group();
		scene.add(stageGroup);
		stageGroupRef.current = stageGroup;

		const squashGroup = new THREE.Group();
		stageGroup.add(squashGroup);
		squashGroupRef.current = squashGroup;

		return () => {
			renderer.dispose();
			envRT.dispose();
			meshRef.current?.traverse?.((child: any) => {
				if (child.isMesh) {
					(child.geometry as THREE.BufferGeometry | undefined)?.dispose?.();
				}
			});
			if (loadedRef.current?.kind === 'object') {
				loadedRef.current.object.traverse?.((child: any) => {
					if (child.isMesh) {
						(child.geometry as THREE.BufferGeometry | undefined)?.dispose?.();
					}
				});
			}
			overrideMatRef.current?.dispose?.();
			overrideMatRef.current = null;
			bgPlaneRef.current?.geometry.dispose();
			bgMatRef.current?.dispose?.();
			particleMeshRef.current && scene.remove(particleMeshRef.current);
			particleGeomRef.current?.dispose?.();
			particleMatRef.current?.dispose?.();
			particleMeshRef.current = null;
			particleGeomRef.current = null;
			particleMatRef.current = null;
			rendererRef.current = null;
			sceneRef.current = null;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	/* ── Canvas resize ───────────────────────────────────────────────── */
	React.useEffect(() => {
		const renderer = rendererRef.current;
		const camera = cameraRef.current;
		if (!renderer || !camera) return;
		const w = Math.max(1, Math.floor(size.width));
		const h = Math.max(1, Math.floor(size.height));
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
	}, [size.width, size.height]);

	/* ── BG color sync ───────────────────────────────────────────────── */
	React.useEffect(() => {
		const m = bgMatRef.current;
		if (!m) return;
		m.uniforms.u_top.value.copy(hex(bgTop));
		m.uniforms.u_bot.value.copy(hex(bgBottom));
		m.uniforms.u_visible.value = transparentBackground ? 0.0 : 1.0;
	}, [bgTop, bgBottom, transparentBackground]);

	/* ── Logo URL → cached load ──────────────────────────────────────── */
	React.useEffect(() => {
		const controller = new AbortController();
		loadLogo3D(logo, {
			signal: controller.signal,
			svgCurveResolution: 64,
			maxRasterGrid: 220,
		})
			.then((result) => {
				if (controller.signal.aborted) return;
				// Load settled (success) → open the gate regardless of whether
				// any shapes were parsed below.
				setAssetReady(true);
				if (result.kind === 'shapes') {
					if (result.shapes.length === 0) {
						console.warn('[bouncy-logo-mascot] no shapes parsed from', logo);
						return;
					}
					loadedRef.current = {
						kind: 'shapes',
						shapes: result.shapes,
						aspect: result.aspect,
						key: logo,
					};
				} else {
					loadedRef.current = {
						kind: 'object',
						object: result.object,
						aspect: result.aspect,
						bbox: result.bbox,
						key: logo,
					};
				}
				logoAspectRef.current = result.aspect;
				// Reset spring & visibility on new logo so the user re-sees
				// the drop-in animation.
				resetDropSpring();
				logoStateRef.current.visible = true;
				logoStateRef.current.respawnTimer = -1.0;
				setShapesVersion((v) => v + 1);
			})
			.catch((err) => {
				if (controller.signal.aborted) return;
				setAssetReady(true);
				console.warn('[bouncy-logo-mascot] logo load failed:', err);
			});
		return () => controller.abort();
	}, [logo]);

	/* ── Build / refresh mascot mesh ─────────────────────────────────── */
	const buildGenRef = React.useRef(0);
	React.useEffect(() => {
		const scene = sceneRef.current;
		const squashGroup = squashGroupRef.current;
		const cached = loadedRef.current;
		if (!scene || !squashGroup || !cached) return;

		let mat = overrideMatRef.current;
		if (!mat) {
			mat = new THREE.MeshPhysicalMaterial({
				color: hex(logoColor),
				metalness: 0.0,
				roughness: 0.25,
				clearcoat: 1.0,
				clearcoatRoughness: 0.05,
				sheen: 0.4,
				sheenColor: new THREE.Color('#fff0f4'),
				sheenRoughness: 0.6,
				envMapIntensity: 1.1,
			});
			overrideMatRef.current = mat;
		} else {
			mat.color.copy(hex(logoColor));
			mat.metalness = 0.0;
			mat.roughness = 0.25;
			mat.clearcoat = 1.0;
			mat.clearcoatRoughness = 0.05;
			mat.sheen = 0.4;
			mat.sheenRoughness = 0.6;
			mat.envMapIntensity = 1.1;
			mat.needsUpdate = true;
		}

		const tearDownPrev = () => {
			const prev = meshRef.current;
			if (!prev) return;
			squashGroup.remove(prev);
			if ((prev as any).__shapesBuilt) {
				prev.traverse?.((child: any) => {
					if (child.isMesh) {
						(child.geometry as THREE.BufferGeometry | undefined)?.dispose?.();
					}
				});
			}
			meshRef.current = null;
		};

		if (cached.kind === 'object') {
			tearDownPrev();
			const root = cached.object;
			root.traverse((child: any) => {
				if (child.isMesh) {
					if (child.userData.__authoredMaterial === undefined) {
						child.userData.__authoredMaterial = child.material;
					}
					child.material = useGlbMaterials
						? child.userData.__authoredMaterial
						: mat!;
				}
			});
			geomBboxRef.current = {
				minY: cached.bbox.min.y,
				maxY: cached.bbox.max.y,
				height: cached.bbox.max.y - cached.bbox.min.y,
			};
			squashGroup.add(root);
			meshRef.current = root;
			return;
		}

		// Shapes branch — extrude with EXTRA Z-thickness for chunky toy feel.
		const gen = ++buildGenRef.current;
		const handle = setTimeout(() => {
			if (buildGenRef.current !== gen) return;
			if (!squashGroupRef.current || !sceneRef.current) return;
			const still = loadedRef.current;
			if (!still || still.kind !== 'shapes') return;

			// Chunky toy extrusion — 0.55 world units deep, with a generous
			// rounded bevel so the silhouette has soft pillowy edges rather
			// than razor-sharp ones. ExtrudeGeometry bevel is uniform in
			// the inset-normal direction → matches what a real injection-
			// moulded toy looks like (rounded edge transitions).
			const depth = 0.55;
			const bevelSize = 0.04;
			const bevelThickness = 0.045;
			const bevelSegments = 7;
			const curveSegments = 24;

			const geom = new THREE.ExtrudeGeometry(still.shapes, {
				depth,
				bevelEnabled: true,
				bevelSize,
				bevelThickness,
				bevelSegments,
				curveSegments,
				steps: 1,
			});
			if (buildGenRef.current !== gen) {
				geom.dispose();
				return;
			}
			geom.translate(0, 0, -depth / 2);
			geom.computeVertexNormals();
			geom.computeBoundingBox();
			const bb = geom.boundingBox!;
			geomBboxRef.current = {
				minY: bb.min.y,
				maxY: bb.max.y,
				height: bb.max.y - bb.min.y,
			};

			tearDownPrev();
			const mesh = new THREE.Mesh(geom, mat!);
			(mesh as any).__shapesBuilt = true;
			squashGroupRef.current.add(mesh);
			meshRef.current = mesh;
		}, 0);
		return () => clearTimeout(handle);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [shapesVersion, useGlbMaterials]);

	/* ── Material color slider sync (live tweak without rebuild) ─────── */
	React.useEffect(() => {
		const mat = overrideMatRef.current;
		if (!mat) return;
		mat.color.copy(hex(logoColor));
		mat.needsUpdate = true;
	}, [logoColor]);

	/* ── (Re)build particle instanced mesh on count change ───────────── */
	React.useEffect(() => {
		const scene = sceneRef.current;
		if (!scene) return;
		const count = Math.max(0, Math.min(200, Math.floor(confettiCount)));

		// Tear down previous.
		if (particleMeshRef.current) {
			scene.remove(particleMeshRef.current);
			particleMeshRef.current.dispose?.();
			particleMeshRef.current = null;
		}
		if (particleGeomRef.current) {
			particleGeomRef.current.dispose();
			particleGeomRef.current = null;
		}
		if (particleMatRef.current) {
			particleMatRef.current.dispose();
			particleMatRef.current = null;
		}
		particlesRef.current = [];
		if (count === 0) return;

		// Confetti shape: a flat rectangle. Per-instance scale.x and
		// scale.y multiply this base to vary the aspect ratio of each
		// fleck slightly. Double-sided so it reads from both faces as it
		// tumbles in 3D.
		const geom = new THREE.PlaneGeometry(0.075, 0.028);
		particleGeomRef.current = geom;

		const mat = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			transparent: true,
			opacity: 1.0,
			side: THREE.DoubleSide,
			depthWrite: false,
			toneMapped: false,
		});
		particleMatRef.current = mat;

		const inst = new THREE.InstancedMesh(geom, mat, count);
		inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		inst.frustumCulled = false;
		inst.renderOrder = 10;
		scene.add(inst);
		particleMeshRef.current = inst;

		// Allocate particle structs once. Initialize as "dead" — they'll
		// be spawned by the click pop.
		particlesRef.current = new Array(count).fill(null).map(() => ({
			x: 0, y: -100, z: 0,
			vx: 0, vy: 0, vz: 0,
			qx: 0, qy: 0, qz: 0, qw: 1,
			axX: 0, axY: 1, axZ: 0,
			rotV: 0,
			life: 1, age: 100,
			size: 1, aspect: 1,
			alive: false,
		}));

		// Hide every instance until first burst.
		for (let i = 0; i < count; i++) {
			tmpObj.position.set(0, -100, 0);
			tmpObj.scale.set(0, 0, 0);
			tmpObj.updateMatrix();
			inst.setMatrixAt(i, tmpObj.matrix);
			inst.setColorAt(i, tmpColor.set('#ffffff'));
		}
		inst.instanceMatrix.needsUpdate = true;
		if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
	}, [confettiCount, tmpObj, tmpColor]);

	/* ── Animation loop ─────────────────────────────────────────────── */
	useHeroAnimationFrame(rootRef, ({ delta, time }) => {
		const renderer = rendererRef.current;
		const scene = sceneRef.current;
		const camera = cameraRef.current;
		const stageGroup = stageGroupRef.current;
		const squashGroup = squashGroupRef.current;
		if (!renderer || !scene || !camera || !stageGroup || !squashGroup) return;

		// Tick BG grain.
		if (bgMatRef.current) {
			bgMatRef.current.uniforms.u_time.value = time;
		}

		const bb = geomBboxRef.current;
		const aspect = logoAspectRef.current || 1;
		const fitScale = aspect > 1 ? 0.95 : 0.95 / Math.max(0.55, aspect);
		// Apply fit at the squashGroup level via base scale; squash multipliers
		// ride on top by mutating scale around fitScale.
		// (We compose: squashGroup.scale = fitScale * squashFactors.)
		const dt = Math.min(0.05, Math.max(0.001, delta)); // clamp to avoid huge steps

		// ── Spring physics ─────────────────────────────────────────────
		// Damped harmonic oscillator tuned for FAST, CLEAN settle.
		// Natural frequency ~9 rad/s (period ~0.7s) and zeta ~0.55 give:
		//   • one confident squash on landing
		//   • one small overshoot
		//   • settle inside ~0.9–1.2s total
		// bounceSpeed scales omega; bounceStrength scales how high it
		// starts and how strong the visible impulse reads.
		const omega = 9.0 * Math.max(0.001, bounceSpeed); // rad/s
		const zeta = reducedMotion ? 1.0 : 0.55;
		const k = omega * omega;          // stiffness
		const c = 2 * zeta * omega;       // damping
		const spring = springRef.current;
		if (!spring.initialized) {
			spring.y = 2.4 * bounceStrength;
			// Negative initial velocity (downward) so the very first frame
			// already reads as "falling" rather than instantly snapping
			// from rest into motion — smoother start curve.
			spring.vy = -0.6 * bounceStrength;
			spring.initialized = true;
		}
		// Force toward target (0). Semi-implicit Euler — stable for stiff
		// springs at small dt.
		const prevVy = spring.vy;
		const acc = -k * (spring.y - spring.target) - c * spring.vy;
		spring.vy += acc * dt;
		spring.y += spring.vy * dt;

		// Floor clamp: if the spring tries to push below 0, reflect with
		// energy loss → produces the characteristic single visible bounce.
		// Restitution is low (~0.32) so we don't get a long micro-bounce
		// tail — one small overshoot then settle.
		if (spring.y < 0.0) {
			spring.y = 0.0;
			if (spring.vy < 0.0) {
				spring.vy = -spring.vy * 0.32;
			}
		}

		// Detect "landing impacts" — moments where downward motion sharply
		// reverses near the floor. Inject impulse into the squash spring.
		// (No auto-burst on landing anymore — the confetti pop is now
		// click-driven.)
		const impact = impactRef.current;
		const landed = prevVy < -0.2 && spring.vy >= 0.0 && spring.y < 0.15;
		if (landed) {
			impact.vs += Math.abs(prevVy) * 0.55 * squashAmount;
		}

		// ── Respawn driver ─────────────────────────────────────────────
		// After a confetti pop, the logo is hidden and the respawn timer
		// counts down. Once it hits 0, the spring is re-armed at the
		// initial drop height and `visible` flips back on, so the next
		// frame onwards the new logo falls in.
		const logoState = logoStateRef.current;
		if (logoState.respawnTimer > 0.0) {
			logoState.respawnTimer -= dt;
			if (logoState.respawnTimer <= 0.0) {
				logoState.respawnTimer = -1.0;
				logoState.visible = true;
				resetDropSpring();
			}
		}

		// Squash spring — separate damped oscillator that decays to 0.
		// s>0 means "currently compressed in Y / stretched in XZ."
		// Higher zeta (0.55) keeps the squash from oscillating into a
		// rubbery wobble — one clean compress + recovery, matching the
		// snappier main bounce.
		const sOmega = 22.0;
		const sZeta = 0.55;
		const sK = sOmega * sOmega;
		const sC = 2 * sZeta * sOmega;
		impact.vs += (-sK * impact.s - sC * impact.vs) * dt;
		impact.s += impact.vs * dt;

		// Anticipation stretch while moving down fast — stretch.y up to a
		// small amount proportional to downward velocity. Visible read of
		// "the toy is plummeting" rather than just "sliding."
		const fallStretch = reducedMotion ? 0 : Math.max(0, -spring.vy) * 0.04 * squashAmount;

		// Composite squash factors (volume-preserving — sx*sy*sz ≈ 1).
		const squashY = 1.0 - impact.s * 0.35 + fallStretch;       // compress on impact, stretch while falling
		const squashXZ = 1.0 + impact.s * 0.18 - fallStretch * 0.5; // widen on impact, narrow while falling

		// Cursor lean — subtle directional squash. We map input.x/y → a
		// horizontal "lean direction" in world XY (Y flipped from pointer
		// space). Magnitude scales with cursorLean. We turn this into an
		// extra non-uniform scale: stretch along (lx,ly), compress perp.
		// To keep things stable on a 3D mesh, apply lean as a small extra
		// rotation toward the cursor too — the toy "looks" at the cursor.
		const px = (input?.x ?? 0.5) * 2 - 1;
		const py = (input?.y ?? 0.5) * 2 - 1; // pointer-down positive (Y flipped vs world)
		const leanMag = reducedMotion ? 0 : 0.18 * cursorLean;
		const leanX = px * leanMag;
		const leanY = -py * leanMag;

		// Apply final scale to squashGroup. Compose: lean stretches X/Y a
		// bit toward the pointer direction on top of the squash factors.
		// Volume preservation kept approximate — perfection isn't needed
		// at these amplitudes, but the formula stays close to it.
		const sxBase = squashXZ;
		const syBase = squashY;
		const szBase = squashXZ;
		const sx = sxBase * (1.0 + Math.abs(leanX) * 0.6);
		const sy = syBase * (1.0 + Math.abs(leanY) * 0.6);
		const sz = szBase * (1.0 - Math.abs(leanX) * 0.2 - Math.abs(leanY) * 0.2);

		// Logo visibility: when popped, collapse scale to 0 so the
		// InstancedMesh confetti is the only thing left on screen.
		const visibilityScale = logoState.visible ? 1.0 : 0.0;

		squashGroup.scale.set(
			sx * fitScale * visibilityScale,
			sy * fitScale * visibilityScale,
			sz * fitScale * visibilityScale,
		);
		(squashGroup as any).visible = visibilityScale > 0.0001;

		// Subtle rotation toward cursor (mascot "looks" at the pointer).
		squashGroup.rotation.set(
			leanY * 0.7,    // pitch
			leanX * 0.9,    // yaw
			-leanX * 0.15,  // tiny tilt for life
		);

		// Stage Y position — bb-aware rest. The mascot's lowest extent
		// must touch y = 0 when spring.y = 0 (resting on floor). The
		// spring's "y" is the OFFSET above its resting Y.
		// scaledMinY = bb.minY * fitScale * syBase (current Y squash);
		// restY in world = -scaledMinY  (so the bottom touches y=0).
		// We add spring.y on top to drive the bounce.
		const scaledMinY = bb ? bb.minY * fitScale * syBase : -0.5 * fitScale;
		const restY = -scaledMinY * 0.65 - 0.15; // slight downward bias so the toy sits a bit grounded
		stageGroup.position.set(0, restY + spring.y, 0);

		// ── Camera parallax ─────────────────────────────────────────────
		const targetYaw = -px * 0.16 * pointerParallax;
		const targetPitch = py * 0.08 * pointerParallax;
		const ease = 1 - Math.exp(-dt * 4.5);
		yawRef.current += (targetYaw - yawRef.current) * ease;
		pitchRef.current += (targetPitch - pitchRef.current) * ease;
		const camR = 5.0;
		const yawA = yawRef.current;
		const pitchA = pitchRef.current;
		camera.position.set(
			Math.sin(yawA) * Math.cos(pitchA) * camR,
			0.7 + Math.sin(pitchA) * camR * 0.4,
			Math.cos(yawA) * Math.cos(pitchA) * camR,
		);
		camera.lookAt(0, 0.7, 0);

		// ── Particles ──────────────────────────────────────────────────
		updateParticles(dt);

		renderer.render(scene, camera);
	});

	/* ── Particle / drop helpers ─────────────────────────────────────── */

	// Reset the drop spring so the logo falls in again from above.
	// Called on first load, on respawn after a confetti pop, and when the
	// logo URL changes.
	function resetDropSpring() {
		const spring = springRef.current;
		spring.y = 2.4 * Math.max(0.001, bounceStrength);
		spring.vy = -0.6 * Math.max(0.001, bounceStrength);
		spring.initialized = true;
		const impact = impactRef.current;
		impact.s = 0.0;
		impact.vs = 0.0;
	}

	// Click → confetti pop. Spawns the configured number of confetti
	// rectangles in a hemispherical burst centered on the mascot's
	// current world position. Hides the logo (via logoStateRef.visible)
	// and schedules a respawn ~1.5s later so the cycle repeats.
	function spawnConfettiBurst() {
		const arr = particlesRef.current;
		if (!arr.length) return;
		const palette = [
			hex(confettiColor1),
			hex(confettiColor2),
			hex(confettiColor3),
			hex(confettiColor4),
		];
		// Spawn position = the mascot's current world position (read from
		// the stageGroup) + a small upward offset so confetti shoots
		// from the middle of the mascot, not its feet.
		const stage = stageGroupRef.current;
		const cx = stage ? stage.position.x : 0;
		const cy = (stage ? stage.position.y : 0) + 0.45;
		const cz = stage ? stage.position.z : 0;
		const inst = particleMeshRef.current;
		for (let i = 0; i < arr.length; i++) {
			const p = arr[i]!;
			// Random direction on full sphere (slight upward bias). Using
			// a uniform spherical sample then nudging vy upward gives a
			// natural firework spread that doesn't read as a perfect dome.
			const theta = Math.random() * Math.PI * 2;
			const u = Math.random() * 2 - 1; // uniform cos(phi)
			const sinPhi = Math.sqrt(Math.max(0, 1 - u * u));
			const sp = 1.6 + Math.random() * 3.4;  // 1.6..5.0 world units/s
			p.x = cx + (Math.random() - 0.5) * 0.12;
			p.y = cy + (Math.random() - 0.5) * 0.12;
			p.z = cz + (Math.random() - 0.5) * 0.12;
			p.vx = Math.cos(theta) * sinPhi * sp;
			p.vy = u * sp + 1.4 + Math.random() * 1.2; // upward bias
			p.vz = Math.sin(theta) * sinPhi * sp;
			// Random unit spin axis — tumble in 3D, not just around Z.
			const axTheta = Math.random() * Math.PI * 2;
			const axU = Math.random() * 2 - 1;
			const axSin = Math.sqrt(Math.max(0, 1 - axU * axU));
			p.axX = Math.cos(axTheta) * axSin;
			p.axY = axU;
			p.axZ = Math.sin(axTheta) * axSin;
			p.qx = 0; p.qy = 0; p.qz = 0; p.qw = 1;
			p.rotV = (Math.random() - 0.5) * 26.0; // rad/s, can be quite fast
			// Lifetime — 1.4..2.0 s so the confetti is mostly cleared by
			// the time the new logo drops at ~1.5s.
			p.life = 1.4 + Math.random() * 0.6;
			p.age = 0;
			p.size = 0.7 + Math.random() * 1.1;
			p.aspect = 0.6 + Math.random() * 1.4; // 0.6..2.0 height/width variance
			p.alive = true;
		}
		// Assign per-instance colors from the palette + small jitter.
		if (inst) {
			for (let i = 0; i < arr.length; i++) {
				const base = palette[i % palette.length]!;
				tmpColor.copy(base);
				const hsl = { h: 0, s: 0, l: 0 };
				tmpColor.getHSL(hsl);
				hsl.h = (hsl.h + (Math.random() - 0.5) * 0.04 + 1.0) % 1.0;
				hsl.s = Math.min(1, hsl.s + (Math.random() - 0.5) * 0.1);
				hsl.l = Math.max(0.35, Math.min(0.85, hsl.l + (Math.random() - 0.5) * 0.12));
				tmpColor.setHSL(hsl.h, hsl.s, hsl.l);
				inst.setColorAt(i, tmpColor);
			}
			if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
		}
		// Hide the logo + arm the respawn.
		const ls = logoStateRef.current;
		ls.visible = false;
		ls.respawnTimer = 1.5; // seconds until new logo drops
	}

	function updateParticles(dt: number) {
		const arr = particlesRef.current;
		const inst = particleMeshRef.current;
		if (!arr.length || !inst) return;
		const gravity = 6.2; // realistic-ish gravity so confetti actually FALLS after the burst
		const drag = 0.985;  // light air drag per frame (60fps reference)
		const dragF = Math.pow(drag, dt * 60);
		for (let i = 0; i < arr.length; i++) {
			const p = arr[i]!;
			if (!p.alive) {
				tmpObj.position.set(0, -100, 0);
				tmpObj.scale.set(0, 0, 0);
				tmpObj.updateMatrix();
				inst.setMatrixAt(i, tmpObj.matrix);
				continue;
			}
			p.age += dt;
			if (p.age >= p.life) {
				p.alive = false;
				tmpObj.position.set(0, -100, 0);
				tmpObj.scale.set(0, 0, 0);
				tmpObj.updateMatrix();
				inst.setMatrixAt(i, tmpObj.matrix);
				continue;
			}
			// Integrate translation.
			p.vy -= gravity * dt;
			p.vx *= dragF;
			p.vy *= dragF;
			p.vz *= dragF;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.z += p.vz * dt;

			// Integrate orientation as a quaternion rotation around the
			// fixed spin axis. dq = q_axis(angle = rotV * dt) * q_current.
			const ang = p.rotV * dt * 0.5;
			const s = Math.sin(ang);
			const cw = Math.cos(ang);
			const dx = p.axX * s, dy = p.axY * s, dz = p.axZ * s, dw = cw;
			// quat multiply: (dw,dx,dy,dz) * (qw,qx,qy,qz)
			const nqw = dw * p.qw - dx * p.qx - dy * p.qy - dz * p.qz;
			const nqx = dw * p.qx + dx * p.qw + dy * p.qz - dz * p.qy;
			const nqy = dw * p.qy - dx * p.qz + dy * p.qw + dz * p.qx;
			const nqz = dw * p.qz + dx * p.qy - dy * p.qx + dz * p.qw;
			// renormalize (cheap; quats drift over time)
			const nLen = Math.sqrt(nqw * nqw + nqx * nqx + nqy * nqy + nqz * nqz) || 1;
			p.qw = nqw / nLen;
			p.qx = nqx / nLen;
			p.qy = nqy / nLen;
			p.qz = nqz / nLen;

			// Fade out near end-of-life via scale.
			const lifeT = p.age / p.life;
			// Smoother fade: hold size early, drop off near the end.
			const fade = 1.0 - Math.pow(Math.min(1, lifeT * 1.05), 2.8);
			const sBase = p.size * fade;
			tmpObj.position.set(p.x, p.y, p.z);
			tmpQuat.set(p.qx, p.qy, p.qz, p.qw);
			tmpObj.quaternion.copy(tmpQuat);
			tmpVec3.set(sBase, sBase * p.aspect, sBase);
			tmpObj.scale.copy(tmpVec3);
			tmpObj.updateMatrix();
			inst.setMatrixAt(i, tmpObj.matrix);
		}
		inst.instanceMatrix.needsUpdate = true;
	}

	/* ── pointerdown → confetti pop ──────────────────────────────────── */
	React.useEffect(() => {
		const el = rootRef.current;
		if (!el) return;
		const onDown = (e: PointerEvent) => {
			if (reducedMotion) return;
			// Ignore right-clicks / non-primary buttons so context menus
			// and middle-click still behave naturally.
			if (e.button !== undefined && e.button !== 0) return;
			// Only trigger when the logo is currently on-screen — clicks
			// while it's already popped (or about to respawn) do nothing,
			// so users can't stack overlapping bursts.
			const ls = logoStateRef.current;
			if (!ls.visible) return;
			spawnConfettiBurst();
		};
		el.addEventListener('pointerdown', onDown);
		return () => el.removeEventListener('pointerdown', onDown);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [rootRef, reducedMotion, confettiColor1, confettiColor2, confettiColor3, confettiColor4]);

	return (
		<canvas
			ref={canvasRef}
			className="crazygl-blm-canvas"
			aria-hidden="true"
		/>
	);
}

export { metadata };
export default function BouncyLogoMascot(props: any) {
	return <CrazyGLWrapper hero={BouncyLogoMascotInner} metadata={metadata as any} {...props} />;
}
