
export const splashVertexShader = `
uniform float uTime;
uniform float uReveal;
uniform float uSpeed;

attribute float aRandom;
attribute float aType; // 0.0 = Spray, 1.0 = Foam

varying float vAlpha;
varying float vType;

// Simple pseudo-random function
float rand(vec2 co){
    return fract(sin(dot(co.xy ,vec2(12.9898,78.233))) * 43758.5453);
}

void main() {
  vType = aType;
  vec3 pos = position;
  
  // Normalize position to track the reveal bar
  float xNorm = pos.x / 14.0;
  
  // "Progress" tells us how far the reveal bar is relative to this particle
  // Range: Negative (not reached), Near 0 (Just reached/Splashing), Positive (Passed)
  float progress = xNorm - (uReveal * 1.2);
  
  // The splash "window" is the active zone of the animation
  float windowSize = 0.15;
  
  // Calculate "life" of the splash.
  // 0.0 = just born, 1.0 = end of splash life
  // We offset it slightly so different particles activate at different times
  float activationOffset = aRandom * 0.05;
  float dist = -(progress + 0.02 + activationOffset); 
  
  // Only render if we are in the active window
  float activation = smoothstep(0.0, 1.0, dist / windowSize);
  
  // If we are "past" the splash window (dist > windowSize), we fade out
  float fadeOut = 1.0 - smoothstep(windowSize * 0.8, windowSize * 1.5, dist);
  
  vAlpha = fadeOut;

  // If the reveal bar has passed this point (dist > 0), animate physics
  if (dist > 0.0) {
      // "Time" relative to this specific particle's birth
      float t = dist * 20.0; // Speed up the simulation time
      
      // Pseudo-random vectors based on particle ID (aRandom)
      float r1 = sin(aRandom * 12.9898);
      float r2 = cos(aRandom * 78.233);
      float r3 = fract(aRandom * 100.0);

      // --- PHYSICS SIMULATION ---
      
      // Initial Velocity (Explosion upwards)
      // Mist (Type 0) goes higher/faster. Foam (Type 2) stays heavy/low.
      float upForce = 2.5 + (aType < 0.5 ? 2.5 : 0.5) * r3; 
      
      // Horizontal spread (Chaotic)
      float spreadX = r1 * 1.5;
      float spreadZ = r2 * 2.5; // Spread wider in Z (thickness)

      // Add "Forward" momentum from the wave itself
      float forwardMomentum = 1.0; 

      // Gravity
      float gravity = 9.8;
      
      // Drag/Air Resistance (Simple approximation)
      float drag = 0.1 * t;

      // Calculate trajectory
      // y = v0*t - 0.5*g*t^2
      float y = (upForce * t) - (0.5 * gravity * t * t);
      
      // Apply Drag to horizontal movement
      pos.x += (spreadX + forwardMomentum) * t * exp(-drag);
      pos.z += spreadZ * t * exp(-drag);
      pos.y += max(0.0, y); // Don't go below water level
      
      // Add curl/turbulence noise
      pos.x += sin(t * 10.0 + aRandom * 10.0) * 0.05;
      pos.z += cos(t * 8.0 + aRandom * 10.0) * 0.05;
  } else {
      vAlpha = 0.0; // Hide before reveal
  }
  
  vec4 mvPosition = viewMatrix * modelMatrix * vec4(pos, 1.0);
  
  // --- SIZE CALCULATION ---
  // Mist is tiny, Droplets medium, Foam chunks larger
  float baseSize = 0.0;
  if (aType < 0.1) baseSize = 8.0; // Mist
  else if (aType < 1.1) baseSize = 15.0; // Droplets
  else baseSize = 25.0; // Foam

  // Randomize size slightly
  baseSize *= (0.5 + 0.5 * aRandom);
  
  // Scale by distance to camera
  gl_PointSize = baseSize * (1.0 / -mvPosition.z) * vAlpha;
  
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const splashFragmentShader = `
varying float vAlpha;
varying float vType;

void main() {
  if (vAlpha < 0.01) discard;
  
  // Convert gl_PointCoord (0..1) to centered coordinates (-1..1)
  vec2 coord = gl_PointCoord * 2.0 - 1.0;
  float distSq = dot(coord, coord);
  
  // Perfect circular particle
  if (distSq > 1.0) discard;
  
  float dist = sqrt(distSq);
  
  // -- Lighting Simulation for Realism --
  // Fake a spherical normal to give volume to droplets
  vec3 normal = vec3(coord, sqrt(1.0 - distSq));
  vec3 lightDir = normalize(vec3(0.5, 1.0, 0.5)); // Light from top-right-front
  float diffuse = max(0.0, dot(normal, lightDir));
  
  // Specular highlight (wet look)
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 halfVector = normalize(lightDir + viewDir);
  float specular = pow(max(0.0, dot(normal, halfVector)), 20.0);
  
  vec3 finalColor;
  float finalAlpha;
  
  if (vType > 1.5) {
     // -- FOAM (Type 2) --
     // Dense, aerated water. Looks white/off-white.
     // High scattering, less direct specular than a droplet.
     
     // Base color: Off-white with a hint of deep teal shadow
     vec3 foamColor = vec3(0.96, 0.98, 0.99); 
     
     // Soft diffuse shading to make it look like a puff, not a flat circle
     finalColor = foamColor * (0.85 + 0.15 * diffuse);
     
     // Softer alpha falloff than before to look like sea foam
     finalAlpha = 0.95 * (1.0 - smoothstep(0.2, 1.0, dist));
     
  } else if (vType > 0.5) {
     // -- DROPLETS (Type 1) --
     // Liquid water spheres. High specular, clear blue tint.
     
     vec3 waterColor = vec3(0.7, 0.85, 0.95);
     
     // Combine diffuse base + sharp specular highlight
     finalColor = waterColor * (0.5 + 0.5 * diffuse) + (vec3(1.0) * specular * 0.9);
     
     // Sharper definition than foam, but still soft edges
     finalAlpha = 0.8 * (1.0 - smoothstep(0.5, 1.0, dist));
     
  } else {
     // -- MIST (Type 0) --
     // Vapor/Spray. Very diffuse, low opacity, no specular.
     
     vec3 mistColor = vec3(0.85, 0.92, 0.98);
     
     finalColor = mistColor;
     finalAlpha = 0.25 * (1.0 - smoothstep(0.0, 1.0, dist));
  }
  
  // Apply the lifecycle fade (vAlpha)
  gl_FragColor = vec4(finalColor, finalAlpha * vAlpha);
}
`;