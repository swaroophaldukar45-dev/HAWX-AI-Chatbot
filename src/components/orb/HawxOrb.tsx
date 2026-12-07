import React, { Component, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbState, ThemeMode } from '../../types/chat';
import './HawxOrb.css';

interface HawxOrbProps {
  state?: OrbState;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  theme?: ThemeMode;
  audioLevel?: number;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<HawxOrbProps['size']>, number> = {
  xs: 36,
  sm: 44,
  md: 110,
  lg: 210,
  xl: 270,
};

/**
 * Creates a symmetrical, raised 3D sculpted hawk emblem with spread wings,
 * layered feather tips, central crest, and fanned tail.
 */
function createHawkWingEmblemShapes(): {
  outerShape: THREE.Shape;
  innerFeatherShape: THREE.Shape;
  coreCrestShape: THREE.Shape;
} {
  // 1. Primary Symmetrical Spread Hawk Silhouette
  const outer = new THREE.Shape();
  // Top crown of hawk head
  outer.moveTo(0, 0.56);
  // Right side of head & neck
  outer.quadraticCurveTo(0.08, 0.55, 0.09, 0.45);
  outer.quadraticCurveTo(0.11, 0.34, 0.16, 0.28);
  // Upper sweeping right wing leading edge
  outer.bezierCurveTo(0.36, 0.35, 0.66, 0.55, 0.96, 0.62);
  // Feather 1 (outermost wingtip)
  outer.lineTo(0.84, 0.42);
  outer.lineTo(0.92, 0.36);
  // Feather 2
  outer.lineTo(0.75, 0.24);
  outer.lineTo(0.83, 0.17);
  // Feather 3
  outer.lineTo(0.64, 0.07);
  outer.lineTo(0.71, -0.01);
  // Feather 4
  outer.lineTo(0.51, -0.08);
  outer.lineTo(0.56, -0.16);
  // Feather 5 (inner secondary feather)
  outer.lineTo(0.36, -0.19);
  outer.quadraticCurveTo(0.24, -0.22, 0.15, -0.24);
  // Right side of torso -> fanned tail
  outer.lineTo(0.22, -0.52);
  outer.lineTo(0.11, -0.47);
  outer.lineTo(0.08, -0.64);
  outer.lineTo(0, -0.56);
  // Mirror left tail
  outer.lineTo(-0.08, -0.64);
  outer.lineTo(-0.11, -0.47);
  outer.lineTo(-0.22, -0.52);
  // Left torso & inner secondary feather
  outer.lineTo(-0.15, -0.24);
  outer.quadraticCurveTo(-0.24, -0.22, -0.36, -0.19);
  // Left Feather 5
  outer.lineTo(-0.56, -0.16);
  outer.lineTo(-0.51, -0.08);
  // Left Feather 4
  outer.lineTo(-0.71, -0.01);
  outer.lineTo(-0.64, 0.07);
  // Left Feather 3
  outer.lineTo(-0.83, 0.17);
  outer.lineTo(-0.75, 0.24);
  // Left Feather 2
  outer.lineTo(-0.92, 0.36);
  outer.lineTo(-0.84, 0.42);
  // Left Feather 1 & sweeping leading edge back to crown
  outer.lineTo(-0.96, 0.62);
  outer.bezierCurveTo(-0.66, 0.55, -0.36, 0.35, -0.16, 0.28);
  outer.quadraticCurveTo(-0.11, 0.34, -0.09, 0.45);
  outer.quadraticCurveTo(-0.08, 0.55, 0, 0.56);
  outer.closePath();

  // 2. Raised Inner Wing Covert Relief Layer (gives 3D sculpted feather depth)
  const inner = new THREE.Shape();
  inner.moveTo(0, 0.35);
  inner.quadraticCurveTo(0.12, 0.24, 0.22, 0.2);
  inner.bezierCurveTo(0.36, 0.25, 0.55, 0.38, 0.72, 0.42);
  inner.lineTo(0.6, 0.26);
  inner.lineTo(0.65, 0.2);
  inner.lineTo(0.5, 0.1);
  inner.lineTo(0.54, 0.04);
  inner.lineTo(0.38, -0.03);
  inner.quadraticCurveTo(0.22, -0.08, 0.11, -0.14);
  inner.lineTo(0.09, -0.36);
  inner.lineTo(0, -0.44);
  inner.lineTo(-0.09, -0.36);
  inner.lineTo(-0.11, -0.14);
  inner.quadraticCurveTo(-0.22, -0.08, -0.38, -0.03);
  inner.lineTo(-0.54, 0.04);
  inner.lineTo(-0.5, 0.1);
  inner.lineTo(-0.65, 0.2);
  inner.lineTo(-0.6, 0.26);
  inner.lineTo(-0.72, 0.42);
  inner.bezierCurveTo(-0.55, 0.38, -0.36, 0.25, -0.22, 0.2);
  inner.quadraticCurveTo(-0.12, 0.24, 0, 0.35);
  inner.closePath();

  // 3. Central Sculpted Chest & Crest Jewel
  const crest = new THREE.Shape();
  crest.moveTo(0, 0.48);
  crest.quadraticCurveTo(0.06, 0.36, 0.1, 0.18);
  crest.quadraticCurveTo(0.12, -0.04, 0.06, -0.25);
  crest.lineTo(0, -0.36);
  crest.lineTo(-0.06, -0.25);
  crest.quadraticCurveTo(-0.12, -0.04, -0.1, 0.18);
  crest.quadraticCurveTo(-0.06, 0.36, 0, 0.48);
  crest.closePath();

  return { outerShape: outer, innerFeatherShape: inner, coreCrestShape: crest };
}

const IRIDESCENT_FRESNEL_VERTEX = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPosition.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const IRIDESCENT_FRESNEL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uPulse;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  vec3 palette(float t) {
    vec3 cyan = vec3(0.32, 0.90, 1.00);
    vec3 blue = vec3(0.36, 0.54, 1.00);
    vec3 lavender = vec3(0.68, 0.56, 1.00);
    vec3 violet = vec3(0.60, 0.34, 0.98);
    vec3 pink = vec3(0.96, 0.58, 0.90);

    float m = fract(t);
    if (m < 0.25) return mix(cyan, blue, m * 4.0);
    if (m < 0.50) return mix(blue, lavender, (m - 0.25) * 4.0);
    if (m < 0.75) return mix(lavender, pink, (m - 0.50) * 4.0);
    return mix(pink, cyan, (m - 0.75) * 4.0);
  }

  void main() {
    float ndotv = clamp(dot(normalize(vNormalW), normalize(vViewDir)), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.35);
    float swirl = sin(vLocalPos.y * 2.4 + uTime * 1.1) * 0.14 + cos(vLocalPos.x * 2.2 - uTime * 0.85) * 0.14;
    vec3 irid = palette(fresnel * 0.75 + swirl + uTime * 0.08);

    float coreSoft = pow(ndotv, 3.0) * 0.12;
    vec3 color = irid * (fresnel * 1.35 + coreSoft) * uIntensity * (0.9 + uPulse * 0.35);
    float alpha = clamp(fresnel * 0.78 + coreSoft * 0.45, 0.04, 0.86);
    gl_FragColor = vec4(color, alpha);
  }
`;

function OrbScene({
  state,
  theme,
  audioLevel = 0,
}: {
  state: OrbState;
  theme: ThemeMode;
  audioLevel?: number;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const hawkGroupRef = useRef<THREE.Group>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const pulseRingRef = useRef<THREE.Mesh>(null);
  const auraLightRef = useRef<THREE.PointLight>(null);

  const { outerGeo, innerGeo, crestGeo } = useMemo(() => {
    const { outerShape, innerFeatherShape, coreCrestShape } = createHawkWingEmblemShapes();

    const outer = new THREE.ExtrudeGeometry(outerShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.036,
      bevelSize: 0.025,
      bevelSegments: 5,
      curveSegments: 24,
    });
    outer.center();

    const inner = new THREE.ExtrudeGeometry(innerFeatherShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.038,
      bevelSize: 0.022,
      bevelSegments: 4,
      curveSegments: 20,
    });
    inner.center();

    const crest = new THREE.ExtrudeGeometry(coreCrestShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.042,
      bevelSize: 0.02,
      bevelSegments: 4,
      curveSegments: 16,
    });
    crest.center();

    return { outerGeo: outer, innerGeo: inner, crestGeo: crest };
  }, []);

  const fresnelUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uPulse: { value: 0 },
    }),
    []
  );

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    fresnelUniforms.uTime.value = t;

    let floatSpeed = 1.1;
    let floatAmp = 0.055;
    let rotSpeed = 0.25;
    let pulse = 0;
    let intensity = theme === 'light' ? 1.15 : 1.05;

    if (state === 'idle') {
      pulse = Math.sin(t * 1.5) * 0.12 + 0.12;
    } else if (state === 'listening') {
      floatSpeed = 1.9;
      floatAmp = 0.065;
      rotSpeed = 0.42;
      pulse = Math.sin(t * 4.2) * 0.38 + 0.42;
      intensity = 1.28;
    } else if (state === 'thinking') {
      floatSpeed = 2.6;
      floatAmp = 0.075;
      rotSpeed = 1.05;
      pulse = Math.sin(t * 6.0) * 0.35 + 0.5;
      intensity = 1.42;
    } else if (state === 'speaking') {
      floatSpeed = 2.4;
      floatAmp = 0.08;
      rotSpeed = 0.55;
      const syntheticCadence =
        Math.abs(Math.sin(t * 7.2)) * 0.45 + Math.abs(Math.sin(t * 11.4)) * 0.3;
      pulse = Math.min(1.0, Math.max(audioLevel, syntheticCadence));
      intensity = 1.35 + pulse * 0.45;
    }

    fresnelUniforms.uIntensity.value = intensity;
    fresnelUniforms.uPulse.value = pulse;

    if (rootRef.current) {
      rootRef.current.position.y = Math.sin(t * floatSpeed) * floatAmp;
      const targetScale =
        state === 'speaking'
          ? 1 + pulse * 0.055
          : state === 'listening'
            ? 1 + pulse * 0.035
            : 1 + Math.sin(t * 1.4) * 0.012;
      rootRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.14);
    }

    if (hawkGroupRef.current) {
      if (state === 'thinking') {
        hawkGroupRef.current.rotation.y += delta * 0.95;
        hawkGroupRef.current.rotation.z = Math.sin(t * 2.2) * 0.06;
      } else {
        hawkGroupRef.current.rotation.y = Math.sin(t * rotSpeed) * 0.34;
        hawkGroupRef.current.rotation.x = Math.cos(t * 0.8) * 0.07;
        hawkGroupRef.current.rotation.z = 0;
      }
      const hawkScale = state === 'speaking' ? 0.98 + pulse * 0.045 : 0.98;
      hawkGroupRef.current.scale.setScalar(hawkScale);
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += delta * (state === 'thinking' ? 1.5 : 0.38);
      ring1Ref.current.rotation.x = 1.15 + Math.sin(t * 0.7) * 0.18;
    }

    if (ring2Ref.current) {
      ring2Ref.current.rotation.z -= delta * (state === 'thinking' ? 1.25 : 0.3);
      ring2Ref.current.rotation.y = 0.85 + Math.cos(t * 0.6) * 0.22;
    }

    if (pulseRingRef.current) {
      const active = state === 'listening' || state === 'speaking';
      const ringCycle = (t * (state === 'speaking' ? 1.6 : 1.0)) % 1;
      const s = active ? 1.0 + ringCycle * 0.45 : 1.0;
      pulseRingRef.current.scale.setScalar(s);
      const mat = pulseRingRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = active ? (1 - ringCycle) * 0.42 : 0;
    }

    if (auraLightRef.current) {
      auraLightRef.current.intensity = 2.8 + pulse * 2.4;
    }
  });

  return (
    <>
      <Environment resolution={128}>
        <Lightformer
          form="ring"
          intensity={3.4}
          color="#7be8ff"
          scale={[6, 6, 1]}
          position={[0, 3.5, 3.5]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={3.0}
          color="#a78bfa"
          scale={[5, 3, 1]}
          position={[-4, 1, 2]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={2.8}
          color="#f472b6"
          scale={[4, 3, 1]}
          position={[4, -1.5, 2]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="circle"
          intensity={4.2}
          color="#ffffff"
          scale={[2.2, 2.2, 1]}
          position={[-1.8, 2.4, 4.2]}
          target={[0, 0, 0]}
        />
      </Environment>

      <ambientLight intensity={theme === 'light' ? 1.15 : 0.85} color="#c7d2fe" />
      <directionalLight position={[3, 4, 5]} intensity={1.9} color="#93c5fd" />
      <directionalLight position={[-4, -2, 3]} intensity={1.5} color="#f0abfc" />
      <pointLight ref={auraLightRef} position={[0, 0, 1.1]} intensity={3.0} distance={5} color="#67e8f9" />
      <pointLight position={[0, -1.1, 0.9]} intensity={2.0} distance={4.5} color="#c084fc" />

      <group ref={rootRef}>
        {/* Luminous Iridescent Hawk Emblem Inside Sphere (Never black/dark!) */}
        <group ref={hawkGroupRef} position={[0, 0.02, 0]}>
          {/* Main Spread-Wing Sculpted Relief */}
          <mesh geometry={outerGeo} scale={0.88}>
            <meshPhysicalMaterial
              color="#7ee8ff"
              emissive="#6d6eff"
              emissiveIntensity={0.62}
              metalness={0.32}
              roughness={0.14}
              clearcoat={1.0}
              clearcoatRoughness={0.08}
              iridescence={1.0}
              iridescenceIOR={1.85}
              iridescenceThicknessRange={[180, 640]}
              sheen={1.0}
              sheenRoughness={0.2}
              sheenColor="#f5a6ff"
            />
          </mesh>

          {/* Raised Inner Wing Feather Coverts */}
          <mesh geometry={innerGeo} scale={0.88} position={[0, 0.01, 0.025]}>
            <meshPhysicalMaterial
              color="#b5b2ff"
              emissive="#8b5cf6"
              emissiveIntensity={0.55}
              metalness={0.28}
              roughness={0.12}
              clearcoat={1.0}
              iridescence={1.0}
              iridescenceIOR={1.7}
              iridescenceThicknessRange={[220, 680]}
              sheen={1.0}
              sheenColor="#67e8f9"
            />
          </mesh>

          {/* Central Raised Chest & Head Crest */}
          <mesh geometry={crestGeo} scale={0.88} position={[0, 0.02, 0.045]}>
            <meshPhysicalMaterial
              color="#e9b8ff"
              emissive="#a855f7"
              emissiveIntensity={0.68}
              metalness={0.25}
              roughness={0.1}
              clearcoat={1.0}
              iridescence={1.0}
              iridescenceIOR={1.9}
              iridescenceThicknessRange={[260, 720]}
            />
          </mesh>
        </group>

        {/* Internal Holographic Orbital Energy Rings */}
        <mesh ref={ring1Ref}>
          <torusGeometry args={[1.08, 0.012, 16, 96]} />
          <meshBasicMaterial color="#67e8f9" transparent opacity={0.38} />
        </mesh>
        <mesh ref={ring2Ref}>
          <torusGeometry args={[1.02, 0.01, 16, 96]} />
          <meshBasicMaterial color="#e879f9" transparent opacity={0.3} />
        </mesh>

        {/* Subtle Listening / Speaking Ripple Halo */}
        <mesh ref={pulseRingRef}>
          <ringGeometry args={[1.38, 1.44, 64]} />
          <meshBasicMaterial color="#7dd3fc" transparent opacity={0} side={THREE.DoubleSide} />
        </mesh>

        {/* Iridescent Fresnel Hologram Aura Shell */}
        <mesh>
          <sphereGeometry args={[1.33, 64, 64]} />
          <shaderMaterial
            vertexShader={IRIDESCENT_FRESNEL_VERTEX}
            fragmentShader={IRIDESCENT_FRESNEL_FRAGMENT}
            uniforms={fresnelUniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>

        {/* Outer Transparent Glossy Glass Sphere */}
        <mesh>
          <sphereGeometry args={[1.38, 64, 64]} />
          <meshPhysicalMaterial
            color={theme === 'light' ? '#9fd8ff' : '#c7ecff'}
            transparent
            opacity={theme === 'light' ? 0.42 : 0.3}
            transmission={0.86}
            ior={1.48}
            thickness={0.85}
            roughness={0.04}
            metalness={0.04}
            clearcoat={1.0}
            clearcoatRoughness={0.03}
            iridescence={1.0}
            iridescenceIOR={1.65}
            iridescenceThicknessRange={[200, 720]}
            attenuationColor="#a78bfa"
            attenuationDistance={2.8}
            envMapIntensity={2.1}
            depthWrite={false}
          />
        </mesh>

        {/* Internal Holographic Light Motes */}
        <Sparkles
          count={24}
          scale={2.1}
          size={1.8}
          speed={state === 'thinking' ? 1.4 : 0.45}
          color="#a5f3fc"
          opacity={0.65}
        />
      </group>
    </>
  );
}

/** Graceful SVG/CSS fallback if WebGL context cannot be initialized */
function HawxOrbFallback({
  state,
  pxSize,
}: {
  state: OrbState;
  pxSize: number;
}) {
  return (
    <div
      className={`hawx-orb-fallback hawx-orb-state-${state}`}
      style={{ width: pxSize, height: pxSize }}
      aria-label={`HAWX Orb (${state})`}
    >
      <svg viewBox="0 0 120 120" className="hawx-orb-fallback-svg">
        <defs>
          <radialGradient id="hawxGlassGrad" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#a5f3fc" stopOpacity="0.65" />
            <stop offset="45%" stopColor="#818cf8" stopOpacity="0.45" />
            <stop offset="80%" stopColor="#c084fc" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#f472b6" stopOpacity="0.7" />
          </radialGradient>
          <linearGradient id="hawxHawkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#67e8f9" />
            <stop offset="45%" stopColor="#818cf8" />
            <stop offset="75%" stopColor="#c084fc" />
            <stop offset="100%" stopColor="#f472b6" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r="54" fill="url(#hawxGlassGrad)" stroke="#a5f3fc" strokeWidth="1.8" />
        <path
          d="M60 22 C65 23 66 30 70 34 C82 31 96 24 106 21 L98 33 L103 37 L92 44 L97 49 L85 55 L88 60 L75 63 C70 65 67 67 66 72 L70 88 L64 85 L62 96 L60 91 L58 96 L56 85 L50 88 L54 72 C53 67 50 65 45 63 L32 60 L35 55 L23 49 L28 44 L17 37 L22 33 L14 21 C24 24 38 31 50 34 C54 30 55 23 60 22 Z"
          fill="url(#hawxHawkGrad)"
          stroke="#e0f2fe"
          strokeWidth="1.1"
        />
      </svg>
    </div>
  );
}

class WebGLErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export const HawxOrb: React.FC<HawxOrbProps> = ({
  state = 'idle',
  size = 'lg',
  theme = 'dark',
  audioLevel = 0,
  className = '',
}) => {
  const pxSize = SIZE_MAP[size];

  // For ultra-compact inline icons (xs), use crisp vector or lightweight canvas
  const useLightCanvas = size === 'xs' || size === 'sm';

  return (
    <div
      className={`hawx-orb-container hawx-orb-size-${size} hawx-orb-state-${state} hawx-orb-theme-${theme} ${className}`}
      style={{ width: pxSize, height: pxSize }}
      role="img"
      aria-label={`HAWX holographic orb (${state})`}
    >
      <div className="hawx-orb-glow-backdrop" />
      <WebGLErrorBoundary fallback={<HawxOrbFallback state={state} pxSize={pxSize} />}>
        <Canvas
          dpr={useLightCanvas ? [1, 1.5] : [1, 2]}
          camera={{ position: [0, 0, 3.85], fov: 42 }}
          gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
          style={{ width: '100%', height: '100%' }}
        >
          <OrbScene state={state} theme={theme} audioLevel={audioLevel} />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
};
