import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { splashVertexShader, splashFragmentShader } from '../shaders/waterShader';

interface WaterSliceProps {
  points: THREE.Vector3[];
  color: string;
  index: number;
  speed: number;
  thickness?: number;
}

export const WaterSlice: React.FC<WaterSliceProps> = ({ points, color, index, speed, thickness = 1.0 }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const splashMaterialRef = useRef<THREE.ShaderMaterial>(null);
  
  // 1. Geometry Generation (Extruded Shape)
  const geometry = useMemo(() => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    
    const len = points.length;

    points.forEach((point, i) => {
      const u = i / (len - 1);
      // 0: Front Top
      addVertex(point.x, point.y, 0, u, 1);
      // 1: Front Bottom
      addVertex(point.x, 0, 0, u, 0);
      // 2: Back Top
      addVertex(point.x, point.y, -thickness, u, 1);
      // 3: Back Bottom
      addVertex(point.x, 0, -thickness, u, 0);
    });
    
    function addVertex(x: number, y: number, z: number, u: number, v: number) {
        positions.push(x, y, z);
        uvs.push(u, v);
    }

    for (let i = 0; i < len - 1; i++) {
        const c1 = i * 4;
        const c2 = (i + 1) * 4;
        
        // Front Face
        indices.push(c1 + 0, c1 + 1, c2 + 0);
        indices.push(c1 + 1, c2 + 1, c2 + 0);
        
        // Back Face
        indices.push(c1 + 2, c2 + 2, c1 + 3);
        indices.push(c1 + 3, c2 + 2, c2 + 3);
        
        // Top Face
        indices.push(c1 + 0, c2 + 0, c1 + 2);
        indices.push(c1 + 2, c2 + 0, c2 + 2);
        
        // Bottom Face
        indices.push(c1 + 1, c1 + 3, c2 + 1);
        indices.push(c1 + 3, c2 + 3, c2 + 1);
    }

    // Caps
    // Left
    indices.push(0, 2, 1);
    indices.push(1, 2, 3);
    // Right
    const last = (len - 1) * 4;
    indices.push(last + 0, last + 1, last + 2);
    indices.push(last + 1, last + 3, last + 2);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    
    return geo;
  }, [points, thickness]);

  // 2. Splash Particle Geometry with Foam Types
  const splashGeometry = useMemo(() => {
    // Significantly increase density for a "mist/spray" feel rather than "balls"
    const particlesPerPoint = 100;
    const particleCount = points.length * particlesPerPoint; 
    
    const positions = new Float32Array(particleCount * 3);
    const randoms = new Float32Array(particleCount);
    const types = new Float32Array(particleCount); // 0: Mist, 1: Droplet, 2: Foam
    
    for(let i = 0; i < points.length; i++) {
        const pt = points[i];
        for(let j = 0; j < particlesPerPoint; j++) {
            const idx = (i * particlesPerPoint + j);
            
            // Random distribution within the slice thickness
            // Bias slightly towards the top surface
            const zBias = (Math.random() - 0.5) * thickness;
            
            positions[idx * 3] = pt.x + (Math.random() - 0.5) * 0.1; 
            positions[idx * 3 + 1] = pt.y; // Start exactly at top
            positions[idx * 3 + 2] = zBias; 
            
            randoms[idx] = Math.random();
            
            // Type distribution:
            // 0.0 - 0.5: Fine Mist (High volume)
            // 0.5 - 0.8: Heavy Droplets
            // 0.8 - 1.0: Chunkier Foam
            const r = Math.random();
            if (r < 0.5) types[idx] = 0.0; // Mist
            else if (r < 0.8) types[idx] = 1.0; // Droplet
            else types[idx] = 2.0; // Foam
        }
    }
    
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 1));
    geo.setAttribute('aType', new THREE.BufferAttribute(types, 1));
    return geo;
  }, [points, thickness]);

  // 3. Realistic Water Shader Injection
  const onBeforeCompile = useMemo(() => (shader: THREE.Shader) => {
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uSpeed = { value: speed };
    shader.uniforms.uReveal = { value: 0 }; 
    
    if (meshRef.current) {
        meshRef.current.userData.shader = shader;
    }

    // --- VERTEX SHADER INJECTION ---
    shader.vertexShader = `
      uniform float uTime;
      uniform float uSpeed;
      uniform float uReveal;
      varying vec3 vCustomWorldPos;
      varying float vWaveHeight; 

      // -- Seascape Constants --
      // Adjusted for "Calmer" but "More Complex" look
      const float SEA_CHOPPY = 2.5;  // Lowered from 4.0 for rounder, less aggressive peaks
      const float SEA_FREQ = 0.15;   // Lowered from 0.2 for wider, gentler swells
      const float SEA_HEIGHT = 0.5;  // Lowered from 0.75 for less extreme height differences
      
      // -- Utils --
      float hash( vec2 p ) {
        float h = dot(p,vec2(127.1,311.7));
        return fract(sin(h)*43758.5453123);
      }
      
      float noise( in vec2 p ) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return -1.0 + 2.0 * mix(
          mix(hash(i + vec2(0.0,0.0)), hash(i + vec2(1.0,0.0)), u.x),
          mix(hash(i + vec2(0.0,1.0)), hash(i + vec2(1.0,1.0)), u.x),
          u.y
        );
      }
      
      // -- Wave Functions --
      float sea_octave(vec2 uv, float choppy) {
        uv += noise(uv);        
        vec2 wv = 1.0 - abs(sin(uv));
        vec2 swv = abs(cos(uv));    
        wv = mix(wv, swv, wv);
        return pow(1.0 - pow(wv.x * wv.y, 0.65), choppy);
      }

      float map_waves(vec3 p) {
        float freq = SEA_FREQ;
        float amp = SEA_HEIGHT;
        float choppy = SEA_CHOPPY;
        vec2 uv = p.xz; 
        uv.x *= 0.75;
        
        float time = uTime * uSpeed; 
        
        float d, h = 0.0;    
        
        // Iter 1: Major Swell
        d = sea_octave((uv + time) * freq, choppy);
        d += sea_octave((uv - time) * freq, choppy);
        h += d * amp;        
        uv *= 1.9; freq *= 1.9; amp *= 0.22;
        choppy = mix(choppy, 1.0, 0.2);

        // Iter 2: Secondary Waves
        d = sea_octave((uv + time) * freq, choppy);
        d += sea_octave((uv - time) * freq, choppy);
        h += d * amp;        
        uv *= 1.9; freq *= 1.9; amp *= 0.22;
        choppy = mix(choppy, 1.0, 0.2);

        // Iter 3: Surface Chop
        d = sea_octave((uv + time) * freq, choppy);
        d += sea_octave((uv - time) * freq, choppy);
        h += d * amp;        
        uv *= 1.9; freq *= 1.9; amp *= 0.22;
        choppy = mix(choppy, 1.0, 0.2);

        // Iter 4: Fine Detail
        d = sea_octave((uv + time) * freq, choppy);
        d += sea_octave((uv - time) * freq, choppy);
        h += d * amp;
        uv *= 1.9; freq *= 1.9; amp *= 0.22;
        
        // Iter 5: Micro Turbulence (New Layer)
        // Adds high frequency low amplitude noise for "organic" feel
        d = sea_octave((uv + time) * freq, choppy);
        h += d * amp;

        return h;
      }

      vec3 getWaveOffset(vec3 pos) {
          float y = map_waves(pos);
          
          // Organic rolling motion
          // Modified to be slightly slower to match the gentle look
          float xDisp = sin(pos.z * 1.2 + uTime * 1.0) * 0.15 * y;
          
          return vec3(xDisp, y * 0.6, 0.0); 
      }
    ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      
      vec4 tempWorld = modelMatrix * vec4(position, 1.0);
      vCustomWorldPos = tempWorld.xyz;
      
      float xNorm = position.x / 14.0;
      float progress = xNorm - (uReveal * 1.2);
      
      if (progress > 0.0) {
          transformed = vec3(0.0, -100.0, 0.0);
          vWaveHeight = 0.0;
      } else {
          float isTop = smoothstep(0.9, 1.0, uv.y);
          
          vec3 offset = vec3(0.0);
          
          if (isTop > 0.5) {
             offset = getWaveOffset(position);
             vWaveHeight = offset.y;
          } else {
             // For sides, we dampen the wave effect linearly
             offset = getWaveOffset(position);
             offset *= isTop; 
             vWaveHeight = offset.y;
          }
          
          transformed += offset;

          // Recompute normals for the wave surface
          if (isTop > 0.5) {
              float eps = 0.05;
              vec3 p0 = position;
              vec3 p1 = position + vec3(eps, 0.0, 0.0);
              vec3 p2 = position + vec3(0.0, 0.0, eps);
              
              p0 += getWaveOffset(p0);
              p1 += getWaveOffset(p1);
              p2 += getWaveOffset(p2);
              
              vec3 v1 = p1 - p0;
              vec3 v2 = p2 - p0;
              vec3 newNormal = normalize(cross(v2, v1));
              
              objectNormal = newNormal;
              vNormal = normalize(normalMatrix * objectNormal);
          }
      }
      `
    );

    // --- FRAGMENT SHADER INJECTION ---
    shader.fragmentShader = `
      uniform float uTime;
      varying vec3 vCustomWorldPos;
      varying float vWaveHeight;
    ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      #include <dithering_fragment>
      
      // -- Realistic Ocean Colors --
      vec3 FOAM_CAP_COLOR = vec3(0.92, 0.96, 1.0); // Bright white-blue foam
      vec3 SUBSURFACE_COLOR = vec3(0.0, 0.8, 0.9); // Glowing teal for light passing through

      // 1. Scatter (Inner Glow)
      // Light passes through the upper part of the waves
      float scatterIntensity = smoothstep(0.1, 0.5, vWaveHeight);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, SUBSURFACE_COLOR, scatterIntensity * 0.25);

      // 2. Foam (Cresting)
      // Only at the very peaks
      float foamIntensity = smoothstep(0.45, 0.7, vWaveHeight);
      // Sharp transition for foam edges
      foamIntensity = pow(foamIntensity, 2.0); 
      
      gl_FragColor.rgb = mix(gl_FragColor.rgb, FOAM_CAP_COLOR, foamIntensity * 0.6);
      
      // 3. Overall Wetness Boost
      gl_FragColor.rgb += vec3(0.02, 0.03, 0.04);
      `
    );

  }, [speed]);

  useFrame((state, delta) => {
    // Animate Reveal
    let currentReveal = 0;
    
    if (meshRef.current?.userData.shader) {
      meshRef.current.userData.shader.uniforms.uTime.value += delta;
      if (meshRef.current.userData.shader.uniforms.uReveal.value < 1.0) {
          meshRef.current.userData.shader.uniforms.uReveal.value += delta * 0.5;
      }
      currentReveal = meshRef.current.userData.shader.uniforms.uReveal.value;
    }
    
    // Sync Splash
    if (splashMaterialRef.current) {
        splashMaterialRef.current.uniforms.uTime.value += delta;
        splashMaterialRef.current.uniforms.uReveal.value = currentReveal;
    }
  });

  const splashUniforms = useMemo(() => ({
      uTime: { value: 0 },
      uSpeed: { value: speed },
      uReveal: { value: 0 }
  }), [speed]);

  return (
    <group>
        <mesh ref={meshRef} geometry={geometry} castShadow receiveShadow>
          {/* 
             Material tuned for Realistic Water:
             - High transmission for glass-like quality
             - Low roughness for wet surface
             - Clearcoat for extra polish
          */}
          <meshPhysicalMaterial 
            color="#50c5d5" 
            transmission={1.0}
            opacity={1.0}
            metalness={0.1}
            roughness={0.05} 
            ior={1.333}
            thickness={3.0}
            attenuationColor="#082f49" 
            attenuationDistance={1.0}
            specularIntensity={2.0}
            envMapIntensity={2.0} 
            clearcoat={1.0}
            clearcoatRoughness={0.0}
            side={THREE.DoubleSide}
            onBeforeCompile={onBeforeCompile}
          />
        </mesh>
        
        <points geometry={splashGeometry} position={[0, 0.2, 0]}>
            <shaderMaterial 
                ref={splashMaterialRef}
                vertexShader={splashVertexShader}
                fragmentShader={splashFragmentShader}
                uniforms={splashUniforms}
                transparent={true}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
            />
        </points>
    </group>
  );
};