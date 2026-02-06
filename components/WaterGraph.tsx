import React, { useMemo, useState, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { ChartData } from '../types';
import { WaterSlice } from './WaterSlice';
import { Html } from '@react-three/drei';

interface WaterGraphProps {
  data: ChartData;
}

interface FloatingMarkerProps {
  x: number;
  baseY: number;
  z: number;
  isSelected: boolean;
  label: string;
  value: number;
  speed: number;
  onClick: (e: any) => void;
  onPointerOver: () => void;
  onPointerOut: () => void;
}

// --- JS Port of GLSL Water Shader Logic for Synchronization ---

// UPDATED CONSTANTS TO MATCH SHADER
const SEA_CHOPPY = 2.5;
const SEA_FREQ = 0.15;
const SEA_HEIGHT = 0.5;

function fract(x: number) { return x - Math.floor(x); }
function mix(x: number, y: number, a: number) { return x * (1 - a) + y * a; }
function dot2(x1: number, y1: number, x2: number, y2: number) { return x1 * x2 + y1 * y2; }

function hash(x: number, y: number) {
    const h = dot2(x, y, 127.1, 311.7);
    return fract(Math.sin(h) * 43758.5453123);
}

function noise(x: number, y: number) {
    const i_x = Math.floor(x);
    const i_y = Math.floor(y);
    const f_x = fract(x);
    const f_y = fract(y);
    
    const u_x = f_x * f_x * (3.0 - 2.0 * f_x);
    const u_y = f_y * f_y * (3.0 - 2.0 * f_y);
    
    const a = hash(i_x, i_y);
    const b = hash(i_x + 1.0, i_y);
    const c = hash(i_x, i_y + 1.0);
    const d = hash(i_x + 1.0, i_y + 1.0);
    
    return -1.0 + 2.0 * mix(
        mix(a, b, u_x),
        mix(c, d, u_x),
        u_y
    );
}

function sea_octave(uv_x: number, uv_y: number, choppy: number) {
    const n = noise(uv_x, uv_y);
    let ux = uv_x + n;
    let uy = uv_y + n;
    
    let wv_x = 1.0 - Math.abs(Math.sin(ux));
    let wv_y = 1.0 - Math.abs(Math.sin(uy));
    
    let swv_x = Math.abs(Math.cos(ux));
    let swv_y = Math.abs(Math.cos(uy));
    
    wv_x = mix(wv_x, swv_x, wv_x);
    wv_y = mix(wv_y, swv_y, wv_y);
    
    return Math.pow(1.0 - Math.pow(wv_x * wv_y, 0.65), choppy);
}

function getDisplacementAt(x: number, z: number, time: number, rawTime: number) {
    let freq = SEA_FREQ;
    let amp = SEA_HEIGHT;
    let choppy = SEA_CHOPPY;
    
    let uv_x = x * 0.75;
    let uv_y = z;
    
    let h = 0.0;
    
    // Iter 1
    let d1 = sea_octave((uv_x + time) * freq, (uv_y + time) * freq, choppy);
    let d2 = sea_octave((uv_x - time) * freq, (uv_y - time) * freq, choppy);
    h += (d1 + d2) * amp;
    
    uv_x *= 1.9; uv_y *= 1.9; freq *= 1.9; amp *= 0.22;
    choppy = mix(choppy, 1.0, 0.2);

    // Iter 2
    d1 = sea_octave((uv_x + time) * freq, (uv_y + time) * freq, choppy);
    d2 = sea_octave((uv_x - time) * freq, (uv_y - time) * freq, choppy);
    h += (d1 + d2) * amp;
    
    uv_x *= 1.9; uv_y *= 1.9; freq *= 1.9; amp *= 0.22;
    choppy = mix(choppy, 1.0, 0.2);

    // Iter 3
    d1 = sea_octave((uv_x + time) * freq, (uv_y + time) * freq, choppy);
    d2 = sea_octave((uv_x - time) * freq, (uv_y - time) * freq, choppy);
    h += (d1 + d2) * amp;

    uv_x *= 1.9; uv_y *= 1.9; freq *= 1.9; amp *= 0.22;
    
    // Iter 4
    d1 = sea_octave((uv_x + time) * freq, (uv_y + time) * freq, choppy);
    d2 = sea_octave((uv_x - time) * freq, (uv_y - time) * freq, choppy);
    h += (d1 + d2) * amp;

    uv_x *= 1.9; uv_y *= 1.9; freq *= 1.9; amp *= 0.22;

    // Iter 5 (Turbulence)
    // Matches the shader's new 5th layer
    d1 = sea_octave((uv_x + time) * freq, (uv_y + time) * freq, choppy);
    h += d1 * amp;


    // Scale height matches shader's y * 0.6
    const dispY = h * 0.6;
    
    // X Surge Displacement 
    // Updated to match shader: sin(pos.z * 1.2 + uTime * 1.0) * 0.15 * y
    const dispX = Math.sin(z * 1.2 + rawTime * 1.0) * 0.15 * h;

    return { x: dispX, y: dispY, hRaw: h };
}

// -------------------------------------------------------------------

const FloatingMarker: React.FC<FloatingMarkerProps> = ({ 
  x, 
  baseY, 
  z, 
  isSelected, 
  label, 
  value, 
  speed,
  onClick,
  onPointerOver,
  onPointerOut 
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const tooltipHeight = 3.0;

  useFrame(({ clock }) => {
    if (!groupRef.current) return;

    const rawTime = clock.getElapsedTime();
    const t = rawTime * speed;
    
    // Calculate water displacement at this position
    const disp = getDisplacementAt(x, z, t, rawTime);
    
    // Position logic:
    // x: Original X + Surge displacement
    // y: Original Y + Wave Height displacement + Sinking Offset (-0.05 to look submerged)
    const targetX = x + disp.x;
    const targetY = baseY + disp.y - 0.05;

    // Apply smooth interpolation
    groupRef.current.position.x = THREE.MathUtils.lerp(groupRef.current.position.x, targetX, 0.1);
    groupRef.current.position.y = THREE.MathUtils.lerp(groupRef.current.position.y, targetY, 0.1);
    
    // Rotation Logic (Boat rocking)
    const eps = 0.1;
    const hC = disp.hRaw; 
    const dR = getDisplacementAt(x + eps, z, t, rawTime);
    const dF = getDisplacementAt(x, z + eps, t, rawTime);
    
    const slopeX = (dR.hRaw - hC) / eps;
    const slopeZ = (dF.hRaw - hC) / eps;
    
    // Dampened rotation
    groupRef.current.rotation.z = THREE.MathUtils.lerp(groupRef.current.rotation.z, -slopeX * 0.5, 0.05);
    groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, slopeZ * 0.5, 0.05);
  });

  return (
    <group ref={groupRef} position={[x, baseY, z]}>
        {/* Hit area sphere / Visual Marker */}
        <mesh 
            castShadow 
            receiveShadow 
            position={[0, 0, 0]} 
            onClick={onClick}
            onPointerOver={onPointerOver}
            onPointerOut={onPointerOut}
        >
            <sphereGeometry args={[isSelected ? 0.25 : 0.15, 32, 32]} /> 
            <meshStandardMaterial 
                color={isSelected ? "#fbbf24" : "#ffffff"}
                roughness={0.1}
                metalness={0.1}
                emissive={isSelected ? "#fbbf24" : "#000000"}
                emissiveIntensity={isSelected ? 0.8 : 0}
            />
        </mesh>
        
        {isSelected && (
            <>
                {/* Connector Line */}
                <mesh position={[0, (tooltipHeight / 2), 0]}>
                    <cylinderGeometry args={[0.008, 0.008, tooltipHeight, 8]} />
                    <meshBasicMaterial 
                        color="#a5f3fc" 
                        transparent 
                        opacity={0.4} 
                        blending={THREE.AdditiveBlending}
                    />
                </mesh>

                {/* Halo at base */}
                <mesh position={[0, 0, 0]} rotation={[-Math.PI/2, 0, 0]}>
                    <ringGeometry args={[0.3, 0.35, 32]} />
                    <meshBasicMaterial color="#a5f3fc" transparent opacity={0.3} side={THREE.DoubleSide} />
                </mesh>

                {/* Interactive Tooltip */}
                <Html position={[0, tooltipHeight, 0]} center zIndexRange={[100, 0]}>
                    <div className="pointer-events-none relative flex flex-col items-center">
                        
                        {/* Main Glass/Liquid Container */}
                        <div className="
                            relative
                            min-w-[140px] px-5 py-4
                            rounded-[2rem]
                            backdrop-blur-xl
                            bg-cyan-900/10
                            border border-white/10
                            shadow-[0_0_40px_-5px_rgba(34,211,238,0.15),inset_0_0_20px_rgba(34,211,238,0.1)]
                            flex flex-col items-center gap-1.5
                            transform transition-all duration-500 animate-in fade-in zoom-in-95 slide-in-from-bottom-4
                            overflow-hidden
                        ">
                            {/* Top Specular Highlight */}
                            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-[1px] bg-gradient-to-r from-transparent via-cyan-200/40 to-transparent"></div>
                            
                            {/* Subdued Date */}
                            <span className="text-[10px] font-mono text-cyan-200/60 tracking-[0.2em] uppercase mb-1">
                                {label}
                            </span>

                            {/* Value with Glow */}
                            <div className="flex items-baseline gap-1.5 relative">
                                <div className="absolute inset-0 blur-md bg-cyan-400/20 rounded-full"></div>
                                <span className="relative text-3xl font-bold text-white font-mono tracking-tighter drop-shadow-[0_0_8px_rgba(165,243,252,0.6)]">
                                    {value.toFixed(1)}
                                </span>
                                <span className="relative text-xs text-cyan-200/60 font-medium">m</span>
                            </div>

                            {/* Divider line */}
                            <div className="w-12 h-px bg-gradient-to-r from-transparent via-cyan-400/20 to-transparent my-1"></div>

                            {/* Label */}
                            <span className="text-[9px] text-cyan-100/50 uppercase tracking-widest font-semibold">
                                Wave Height
                            </span>
                            
                            {/* Status dot */}
                            <div className={`mt-1 w-2 h-2 rounded-full border border-white/10 ${value > 3 ? 'bg-amber-400/80 shadow-[0_0_10px_#fbbf24]' : 'bg-emerald-400/80 shadow-[0_0_10px_#34d399]'}`}></div>
                        </div>

                        {/* Connector Point at bottom of tooltip */}
                        <div className="w-[1px] h-4 bg-gradient-to-b from-cyan-400/30 to-transparent"></div>
                    </div>
                </Html>
            </>
        )}
    </group>
  );
};

export const WaterGraph: React.FC<WaterGraphProps> = ({ data }) => {
  const [selectedPoint, setSelectedPoint] = useState<{dsIndex: number, ptIndex: number} | null>(null);
  
  const width = 14;       
  const heightScale = 1.5; 
  const layerSpacing = 2.5; 
  const thickness = 1.5;
  
  // Create axes labels
  const xLabels = useMemo(() => {
    return data.labels.map((label, i) => {
        // Optimization: Show only every 4th label to avoid overcrowding with 30 days of data
        // Always show first and last
        if (i !== 0 && i !== data.labels.length - 1 && i % 4 !== 0) return null;

        const x = (i / (data.labels.length - 1)) * width;
        const zPos = (data.datasets.length - 1) * layerSpacing + thickness + 0.5;
        
        return (
            <Html key={i} position={[x, -0.6, zPos]} center transform sprite>
                <div className="text-[10px] text-white font-mono font-medium tracking-[0.15em] opacity-80 whitespace-nowrap">
                    {label}
                </div>
            </Html>
        )
    })
  }, [data.labels, width, layerSpacing, data.datasets.length, thickness]);

  return (
    <group onPointerMissed={() => setSelectedPoint(null)}>
      {data.datasets.map((dataset, index) => {
        // Calculate smooth curve points
        const points = useMemo(() => {
            const vectorPoints: THREE.Vector3[] = dataset.values.map((v, i) => {
                const x = (i / (dataset.values.length - 1)) * width;
                const y = v * heightScale;
                return new THREE.Vector3(x, y, 0);
            });
            
            const curve = new THREE.CatmullRomCurve3(vectorPoints);
            return curve.getPoints(Math.max(120, dataset.values.length * 4)); 
        }, [dataset.values, width, heightScale]);

        // Override color to match the "Pool" aesthetic if it's the default cyan
        const poolColor = "#00ccff";

        return (
          <group key={dataset.label} position={[0, 0, index * layerSpacing]}>
            <WaterSlice 
                points={points} 
                color={poolColor} 
                index={index} 
                speed={dataset.speed}
                thickness={thickness}
            />
            
            {/* Interactive Markers - Now Floating! */}
            {dataset.values.map((v, i) => {
                 const x = (i / (dataset.values.length - 1)) * width;
                 const y = v * heightScale;
                 // Center the marker in the thickness of the block (z ranges from 0 to -thickness)
                 const zCenter = -thickness / 2;
                 const isSelected = selectedPoint?.dsIndex === index && selectedPoint?.ptIndex === i;

                 return (
                    <FloatingMarker
                        key={i}
                        x={x}
                        baseY={y}
                        z={zCenter}
                        speed={dataset.speed}
                        isSelected={isSelected}
                        label={data.labels[i]}
                        value={v}
                        onClick={(e) => {
                            e.stopPropagation();
                            setSelectedPoint({ dsIndex: index, ptIndex: i });
                        }}
                        onPointerOver={() => document.body.style.cursor = 'pointer'}
                        onPointerOut={() => document.body.style.cursor = 'auto'}
                    />
                 )
            })}
          </group>
        );
      })}
      {xLabels}
    </group>
  );
};