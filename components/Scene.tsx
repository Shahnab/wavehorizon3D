import React from 'react';
import { OrbitControls, Environment } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette, Noise } from '@react-three/postprocessing';
import { SceneProps } from '../types';
import { WaterGraph } from './WaterGraph';
import { KernelSize } from 'postprocessing';

export const Scene: React.FC<SceneProps> = ({ data, showGrid }) => {
  return (
    <>
      {/* Deep teal/slate background to match water attenuation */}
      <color attach="background" args={['#0f1720']} />
      
      {/* 
        Lighting:
        Directional light to create sharp specular highlights on the choppy waves
      */}
      <ambientLight intensity={0.5} />
      <directionalLight 
        position={[-10, 20, 5]} 
        intensity={2.5} 
        color="#e6f5ff"
        castShadow 
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0001}
      />
      
      {/* Backlight/Rimlight for translucency effect */}
      <spotLight position={[20, 5, -20]} intensity={3.0} color="#cce6ff" distance={50} angle={0.6} />

      <OrbitControls 
        enablePan={true} 
        maxPolarAngle={Math.PI / 2 - 0.05} 
        minPolarAngle={Math.PI / 6}
        autoRotate={false}
        autoRotateSpeed={0.5}
        minDistance={5}
        maxDistance={40}
      />

      <group position={[-7, -3, 0]}>
        <WaterGraph data={data} />
        
        {/* Dark Tiled Floor */}
        {showGrid && (
           <group position={[7, 0, 0]}>
             <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} receiveShadow>
                <planeGeometry args={[100, 100]} />
                <meshStandardMaterial 
                    color="#0a1116" 
                    roughness={0.2} 
                    metalness={0.5} 
                />
             </mesh>
             <gridHelper 
                args={[100, 50, 0x1f2e3a, 0x0f1720]} 
                position={[0, 0, 0]} 
             />
           </group>
        )}
      </group>

      <Environment preset="night" background={false} environmentIntensity={1.0} />

      <EffectComposer disableNormalPass>
        <Bloom 
            luminanceThreshold={0.85} 
            luminanceSmoothing={0.1} 
            intensity={0.5} 
            mipmapBlur
        />
        <Vignette eskil={false} offset={0.1} darkness={0.8} />
      </EffectComposer>
    </>
  );
};