import * as THREE from 'three';
import { GraphicsSettings } from '../types/game';
import { GERSTNER_WAVES, sampleOceanHeight } from './OceanMath';

const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAmpScale;
  uniform float uSteepScale;
  uniform vec3 uWhirlpoolPos;
  uniform float uWhirlpoolStrength;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vCrest;
  varying float vWhirlpool;

  void main() {
    vec4 worldBase = modelMatrix * vec4(position, 1.0);
    vec2 p = worldBase.xz;

    vec3 disp = vec3(0.0);
    vec3 tangent = vec3(1.0, 0.0, 0.0);
    vec3 binormal = vec3(0.0, 0.0, 1.0);

    vec4 waves[6];
    waves[0] = vec4(0.92, 0.39, 46.0, 1.15);
    waves[1] = vec4(0.72, -0.69, 31.0, 0.75);
    waves[2] = vec4(0.34, 0.94, 19.0, 0.42);
    waves[3] = vec4(-0.48, 0.87, 13.5, 0.24);
    waves[4] = vec4(0.97, -0.22, 8.2, 0.14);
    waves[5] = vec4(-0.82, -0.57, 5.5, 0.08);

    float speeds[6];
    speeds[0] = 1.05; speeds[1] = 1.25; speeds[2] = 1.45;
    speeds[3] = 1.65; speeds[4] = 1.90; speeds[5] = 2.20;

    float steeps[6];
    steeps[0] = 0.42; steeps[1] = 0.38; steeps[2] = 0.34;
    steeps[3] = 0.30; steeps[4] = 0.25; steeps[5] = 0.20;

    for (int i = 0; i < 6; i++) {
      vec2 dir = waves[i].xy;
      float wl = waves[i].z;
      float a = waves[i].w * uAmpScale;
      float q = min(0.85, steeps[i] * uSteepScale);
      float k = 6.2831853 / wl;
      float c = sqrt(9.8 / k) * speeds[i];
      float f = k * (dot(dir, p) - c * uTime);
      float sinF = sin(f);
      float cosF = cos(f);

      disp.x += q * a * dir.x * cosF;
      disp.z += q * a * dir.y * cosF;
      disp.y += a * sinF;

      float wa = k * a;
      tangent += vec3(
        -q * dir.x * dir.x * wa * sinF,
        dir.x * wa * cosF,
        -q * dir.x * dir.y * wa * sinF
      );
      binormal += vec3(
        -q * dir.x * dir.y * wa * sinF,
        dir.y * wa * cosF,
        -q * dir.y * dir.y * wa * sinF
      );
    }

    // Optional dramatic whirlpool depression
    float wpMask = 0.0;
    if (uWhirlpoolStrength > 0.01) {
      vec2 wd = p - uWhirlpoolPos.xz;
      float wDist = length(wd);
      wpMask = exp(-wDist * wDist / 650.0) * uWhirlpoolStrength;
      disp.y -= wpMask * 6.5;
    }

    vec3 finalWorld = worldBase.xyz + disp;
    vWorldPos = finalWorld;
    vNormal = normalize(cross(binormal, tangent));
    vCrest = clamp((disp.y / max(0.35, uAmpScale * 1.45)) * 0.5 + 0.5, 0.0, 1.0);
    vWhirlpool = wpMask;

    gl_Position = projectionMatrix * viewMatrix * vec4(finalWorld, 1.0);
  }
`;

const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyTopColor;
  uniform vec3 uSkyHorizonColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uLightning;
  uniform float uCutawayEnabled;
  uniform vec2 uCutawayOrigin;
  uniform vec2 uCutawayNormal;
  uniform vec3 uShipPos0;
  uniform vec3 uShipPos1;
  uniform vec3 uShipPos2;
  uniform float uStormFoam;
  uniform vec3 uWhirlpoolPos;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vCrest;
  varying float vWhirlpool;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = rot * p * 2.07;
      a *= 0.5;
    }
    return v;
  }

  // Analytical height-gradient capillary ripple normal
  vec3 capillaryNormal(vec2 xz, float distFade) {
    float e = 0.35;
    vec2 p1 = xz * 0.42 + vec2(uTime * 0.35, uTime * 0.18);
    vec2 p2 = xz * 1.15 - vec2(uTime * 0.24, uTime * 0.41);
    float h0 = fbm(p1) * 0.65 + fbm(p2) * 0.35;
    float hx = fbm(p1 + vec2(e, 0.0)) * 0.65 + fbm(p2 + vec2(e, 0.0)) * 0.35;
    float hz = fbm(p1 + vec2(0.0, e)) * 0.65 + fbm(p2 + vec2(0.0, e)) * 0.35;
    float strength = 0.65 * distFade;
    return normalize(vec3((h0 - hx) * strength, 1.0, (h0 - hz) * strength));
  }

  float bowFoam(vec2 worldXZ, vec3 shipPos) {
    vec2 d = worldXZ - shipPos.xz;
    float hullDist = length(vec2(d.x * 0.12, d.y * 0.32));
    return smoothstep(1.15, 0.62, hullDist);
  }

  void main() {
    float cutDist = dot(vWorldPos.xz - uCutawayOrigin, uCutawayNormal);
    if (uCutawayEnabled > 0.5 && cutDist > 0.0) {
      discard;
    }

    vec3 viewVec = cameraPosition - vWorldPos;
    float dist = length(viewVec);
    vec3 V = viewVec / max(0.001, dist);

    // Distance attenuation prevents horizon aliasing
    float detailFade = exp(-dist * 0.0085);
    vec3 microN = capillaryNormal(vWorldPos.xz, detailFade);
    vec3 N = normalize(vec3(
      vNormal.x + microN.x * 0.55,
      vNormal.y,
      vNormal.z + microN.z * 0.55
    ));

    // Physical Fresnel (F0 = 0.02 for seawater)
    float cosTheta = max(dot(N, V), 0.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - cosTheta, 5.0);

    // Atlantic Ocean palette: deep navy, slate-teal, sunlit subsurface turquoise
    vec3 abyssNavy = vec3(0.012, 0.036, 0.058);
    vec3 midTeal = vec3(0.026, 0.105, 0.130);
    vec3 crestTurquoise = vec3(0.045, 0.215, 0.225);

    float sss = pow(max(0.0, dot(V, normalize(-uSunDir + N * 0.65))), 3.5) * vCrest;
    vec3 waterBody = mix(abyssNavy, midTeal, smoothstep(0.15, 0.78, vCrest));
    waterBody = mix(waterBody, crestTurquoise, clamp(sss * 1.15, 0.0, 0.85));

    // Sky reflection
    vec3 R = reflect(-V, N);
    float skyGrad = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 skyRefl = mix(uSkyHorizonColor, uSkyTopColor, pow(skyGrad, 0.75));
    skyRefl += vec3(0.45, 0.58, 0.78) * uLightning;

    // Multi-lobe sun specular (sharp sun glint + broad sheen)
    vec3 H = normalize(uSunDir + V);
    float NdotH = max(dot(N, H), 0.0);
    float sharpSpec = pow(NdotH, 320.0) * 3.2;
    float midSpec = pow(NdotH, 42.0) * 0.28;
    vec3 specular = uSunColor * (sharpSpec + midSpec) * detailFade;

    vec3 color = mix(waterBody, skyRefl, clamp(fresnel * 0.82, 0.0, 0.92)) + specular;

    // Domain-warped lacy whitecaps & broken aerated foam (NO flat white patches)
    vec2 warp = vec2(
      fbm(vWorldPos.xz * 0.18 + uTime * 0.09),
      fbm(vWorldPos.xz * 0.18 - uTime * 0.07)
    );
    float lacy = fbm(vWorldPos.xz * 0.55 + warp * 2.4 + vec2(uTime * 0.15, -uTime * 0.1));
    float fineStreaks = fbm(vWorldPos.xz * 1.85 + warp * 1.8);

    float steepness = 1.0 - max(0.0, vNormal.y);
    float crestMask = smoothstep(0.64 - uStormFoam * 0.14, 0.94, vCrest + steepness * 1.35);
    float whitecap = crestMask * smoothstep(0.42, 0.76, lacy) * smoothstep(0.32, 0.72, fineStreaks);

    // Whirlpool spiral foam (soft lacy streaks, not hard stripes)
    float wpFoam = 0.0;
    if (vWhirlpool > 0.02) {
      vec2 wd = vWorldPos.xz - uWhirlpoolPos.xz;
      float r = length(wd);
      float ang = atan(wd.y, wd.x) + r * 0.24 - uTime * 2.0;
      float spiral = sin(ang * 4.0 + warp.x * 3.0) * 0.5 + 0.5;
      wpFoam = vWhirlpool * smoothstep(0.45, 0.92, spiral * lacy * 1.45) * 0.65;
    }

    // Ship bow-wave aerated foam
    float shipMask = max(
      bowFoam(vWorldPos.xz, uShipPos0),
      max(bowFoam(vWorldPos.xz, uShipPos1), bowFoam(vWorldPos.xz, uShipPos2))
    );
    float shipFoam = shipMask * smoothstep(0.32, 0.68, lacy * 0.7 + fineStreaks * 0.5);

    float totalFoam = clamp(whitecap * (0.75 + uStormFoam * 0.45) + shipFoam * 0.85 + wpFoam, 0.0, 1.0);
    vec3 foamCol = mix(vec3(0.58, 0.68, 0.73), vec3(0.90, 0.95, 0.97), clamp(uSunColor.r * 0.6 + 0.35, 0.0, 1.0));
    color = mix(color, foamCol, totalFoam * 0.86);

    // Smooth atmospheric horizon fog
    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 1.75));
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

    float alpha = 0.96;
    if (uCutawayEnabled > 0.5) {
      float edge = smoothstep(-0.9, 0.0, cutDist);
      color = mix(color, vec3(0.28, 0.78, 0.84), edge * 0.75);
      alpha = 0.90;
    }

    gl_FragColor = vec4(color, alpha);
  }
`;

const CROSS_SECTION_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uAmpScale;
  uniform vec2 uCutawayOrigin;
  uniform vec2 uCutawayNormal;

  varying vec3 vWorldPos;
  varying float vDepthNorm;

  void main() {
    // Align cross-section curtain along tangent perpendicular to uCutawayNormal
    vec2 tangent = vec2(-uCutawayNormal.y, uCutawayNormal.x);
    vec2 worldXZ = uCutawayOrigin + tangent * position.x;
    vec4 wp = vec4(worldXZ.x, position.y, worldXZ.y, 1.0);

    if (position.y > -0.5) {
      float y = 0.0;
      vec2 xzDisp = vec2(0.0);
      vec4 waves[6];
      waves[0] = vec4(0.92, 0.39, 46.0, 1.15);
      waves[1] = vec4(0.72, -0.69, 31.0, 0.75);
      waves[2] = vec4(0.34, 0.94, 19.0, 0.42);
      waves[3] = vec4(-0.48, 0.87, 13.5, 0.24);
      waves[4] = vec4(0.97, -0.22, 8.2, 0.14);
      waves[5] = vec4(-0.82, -0.57, 5.5, 0.08);
      float steeps[6];
      steeps[0] = 0.42; steeps[1] = 0.38; steeps[2] = 0.34; steeps[3] = 0.30; steeps[4] = 0.25; steeps[5] = 0.20;
      float speeds[6];
      speeds[0] = 1.05; speeds[1] = 1.25; speeds[2] = 1.45; speeds[3] = 1.65; speeds[4] = 1.9; speeds[5] = 2.2;

      for (int i = 0; i < 6; i++) {
        float k = 6.2831853 / waves[i].z;
        float c = sqrt(9.8 / k) * speeds[i];
        float a = waves[i].w * uAmpScale;
        float f = k * (dot(waves[i].xy, wp.xz) - c * uTime);
        float q = min(0.85, steeps[i] * 1.0);
        xzDisp += q * a * waves[i].xy * cos(f);
        y += a * sin(f);
      }
      wp.x += xzDisp.x;
      wp.z += xzDisp.y;
      wp.y = y;
      vDepthNorm = 0.0;
    } else {
      vDepthNorm = clamp(-wp.y / 34.0, 0.0, 1.0);
    }

    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CROSS_SECTION_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uLightning;
  varying vec3 vWorldPos;
  varying float vDepthNorm;

  void main() {
    // Beer-Lambert depth-dependent absorption
    vec3 shallow = vec3(0.055, 0.32, 0.37);
    vec3 mid = vec3(0.018, 0.14, 0.20);
    vec3 abyss = vec3(0.004, 0.016, 0.032);

    vec3 col = mix(shallow, mid, smoothstep(0.0, 0.38, vDepthNorm));
    col = mix(col, abyss, smoothstep(0.38, 1.0, vDepthNorm));

    // Volumetric underwater sunlight shafts piercing through waves
    float ray1 = sin(vWorldPos.x * 0.075 + vDepthNorm * 1.4 + uTime * 0.35) * 0.5 + 0.5;
    float ray2 = sin(vWorldPos.x * 0.16 - vDepthNorm * 0.9 - uTime * 0.22) * 0.5 + 0.5;
    float shaft = pow(ray1 * ray2, 1.8) * (1.0 - vDepthNorm * 0.85);
    col += vec3(0.11, 0.36, 0.40) * shaft * (0.75 + uLightning * 0.7);

    // Bright surface meniscus line
    float meniscus = smoothstep(0.035, 0.0, vDepthNorm);
    col += vec3(0.25, 0.65, 0.72) * meniscus * 0.65;

    float alpha = mix(0.28, 0.88, pow(vDepthNorm, 0.8));
    gl_FragColor = vec4(col, alpha);
  }
`;

export class OceanSystem {
  public readonly surfaceMesh: THREE.Mesh;
  public readonly cutawayGlassMesh: THREE.Mesh;
  public readonly seabedMesh: THREE.Mesh;
  public readonly godRaysGroup: THREE.Group;
  public readonly underwaterParticles: THREE.Points;

  private surfaceMaterial: THREE.ShaderMaterial;
  private cutawayMaterial: THREE.ShaderMaterial;
  private seabedMaterial: THREE.MeshStandardMaterial;
  private underwaterGeo: THREE.BufferGeometry;
  private underwaterCount = 650;

  constructor(scene: THREE.Scene, settings: GraphicsSettings) {
    const geo = new THREE.PlaneGeometry(480, 480, settings.oceanSegments, settings.oceanSegments);
    geo.rotateX(-Math.PI / 2);

    this.surfaceMaterial = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERTEX_SHADER,
      fragmentShader: OCEAN_FRAGMENT_SHADER,
      transparent: true,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uAmpScale: { value: 1.0 },
        uSteepScale: { value: 1.0 },
        uSunDir: { value: new THREE.Vector3(0.6, 0.45, -0.5).normalize() },
        uSunColor: { value: new THREE.Color(0xffe6b8) },
        uSkyTopColor: { value: new THREE.Color(0x162436) },
        uSkyHorizonColor: { value: new THREE.Color(0x3a4d5c) },
        uFogColor: { value: new THREE.Color(0x1c2a36) },
        uFogDensity: { value: 0.0042 },
        uLightning: { value: 0 },
        uCutawayEnabled: { value: 0 },
        uCutawayOrigin: { value: new THREE.Vector2(0, 18) },
        uCutawayNormal: { value: new THREE.Vector2(0, 1) },
        uShipPos0: { value: new THREE.Vector3() },
        uShipPos1: { value: new THREE.Vector3() },
        uShipPos2: { value: new THREE.Vector3() },
        uStormFoam: { value: 0.35 },
        uWhirlpoolPos: { value: new THREE.Vector3(45, 0, -28) },
        uWhirlpoolStrength: { value: 0.75 },
      },
    });

    this.surfaceMesh = new THREE.Mesh(geo, this.surfaceMaterial);
    this.surfaceMesh.frustumCulled = false;
    scene.add(this.surfaceMesh);

    const cutGeo = new THREE.PlaneGeometry(480, 36, 160, 1);
    cutGeo.translate(0, -18, 0);
    this.cutawayMaterial = new THREE.ShaderMaterial({
      vertexShader: CROSS_SECTION_VERTEX,
      fragmentShader: CROSS_SECTION_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uAmpScale: { value: 1.0 },
        uCutawayOrigin: { value: new THREE.Vector2(0, 18) },
        uCutawayNormal: { value: new THREE.Vector2(0, 1) },
        uLightning: { value: 0 },
      },
    });
    this.cutawayGlassMesh = new THREE.Mesh(cutGeo, this.cutawayMaterial);
    this.cutawayGlassMesh.visible = false;
    this.cutawayGlassMesh.frustumCulled = false;
    scene.add(this.cutawayGlassMesh);

    // Rocky seabed with caustic-like emissive modulation
    const bedGeo = new THREE.PlaneGeometry(480, 480, 84, 84);
    bedGeo.rotateX(-Math.PI / 2);
    const pos = bedGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const ridge =
        Math.sin(x * 0.05) * Math.cos(z * 0.06) * 3.8 +
        Math.sin(x * 0.14 + z * 0.11) * 1.6;
      pos.setY(i, -34 + ridge);
    }
    bedGeo.computeVertexNormals();
    this.seabedMaterial = new THREE.MeshStandardMaterial({
      color: 0x0b181f,
      roughness: 0.9,
      metalness: 0.05,
    });
    this.seabedMesh = new THREE.Mesh(bedGeo, this.seabedMaterial);
    this.seabedMesh.frustumCulled = false;
    scene.add(this.seabedMesh);

    // Volumetric God-Ray Shafts (soft low-opacity atmospheric cones)
    this.godRaysGroup = new THREE.Group();
    const rayGeo = new THREE.ConeGeometry(11, 36, 18, 1, true);
    const rayMat = new THREE.MeshBasicMaterial({
      color: 0x4bc4cf,
      transparent: true,
      opacity: 0.022,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = -4; i <= 4; i++) {
      const ray = new THREE.Mesh(rayGeo, rayMat);
      ray.position.set(i * 18, -16, 3 + (i % 2) * 5);
      ray.rotation.z = 0.24;
      this.godRaysGroup.add(ray);
    }
    this.godRaysGroup.visible = settings.godRaysEnabled;
    scene.add(this.godRaysGroup);

    // Suspended underwater particles & bubbles
    this.underwaterGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(this.underwaterCount * 3);
    for (let i = 0; i < this.underwaterCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 200;
      positions[i * 3 + 1] = -1.5 - Math.random() * 30;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    this.underwaterGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const uwMat = new THREE.PointsMaterial({
      color: 0x86e6ef,
      size: 0.42,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.underwaterParticles = new THREE.Points(this.underwaterGeo, uwMat);
    this.underwaterParticles.frustumCulled = false;
    scene.add(this.underwaterParticles);
  }

  public setQuality(settings: GraphicsSettings): void {
    const newGeo = new THREE.PlaneGeometry(480, 480, settings.oceanSegments, settings.oceanSegments);
    newGeo.rotateX(-Math.PI / 2);
    this.surfaceMesh.geometry.dispose();
    this.surfaceMesh.geometry = newGeo;
    this.godRaysGroup.visible = settings.godRaysEnabled;
  }

  public setCutawayPlane(enabled: boolean, originX: number, originZ: number, normX: number, normZ: number): void {
    this.surfaceMaterial.uniforms.uCutawayEnabled.value = enabled ? 1.0 : 0.0;
    this.surfaceMaterial.uniforms.uCutawayOrigin.value.set(originX, originZ);
    this.surfaceMaterial.uniforms.uCutawayNormal.value.set(normX, normZ).normalize();
    this.cutawayMaterial.uniforms.uCutawayOrigin.value.set(originX, originZ);
    this.cutawayMaterial.uniforms.uCutawayNormal.value.set(normX, normZ).normalize();
    this.cutawayGlassMesh.visible = enabled;
  }

  public setCutaway(enabled: boolean, cutawayZ: number): void {
    this.setCutawayPlane(enabled, 0, cutawayZ, 0, 1);
  }

  public update(
    time: number,
    dt: number,
    fleetCenter: THREE.Vector3,
    shipPositions: THREE.Vector3[],
    ampScale: number,
    steepScale: number,
    stormFoam: number,
    fogColor: THREE.Color,
    fogDensity: number,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    skyTop: THREE.Color,
    skyHorizon: THREE.Color,
    lightning: number
  ): void {
    const snapX = Math.floor(fleetCenter.x / 4) * 4;
    const snapZ = Math.floor(fleetCenter.z / 4) * 4;

    this.surfaceMesh.position.set(snapX, 0, snapZ);
    this.cutawayGlassMesh.position.set(snapX, 0, 0);
    this.seabedMesh.position.set(snapX, 0, snapZ);
    this.godRaysGroup.position.set(fleetCenter.x, 0, fleetCenter.z);

    const u = this.surfaceMaterial.uniforms;
    u.uTime.value = time;
    u.uAmpScale.value = ampScale;
    u.uSteepScale.value = steepScale;
    u.uFogColor.value.copy(fogColor);
    u.uFogDensity.value = fogDensity;
    u.uSunDir.value.copy(sunDir);
    u.uSunColor.value.copy(sunColor);
    u.uSkyTopColor.value.copy(skyTop);
    u.uSkyHorizonColor.value.copy(skyHorizon);
    u.uLightning.value = lightning;
    u.uStormFoam.value = stormFoam;
    u.uWhirlpoolPos.value.set(fleetCenter.x + 52, 0, fleetCenter.z - 32);
    u.uWhirlpoolStrength.value = 0.45 + stormFoam * 0.65;

    if (shipPositions[0]) u.uShipPos0.value.copy(shipPositions[0]);
    if (shipPositions[1]) u.uShipPos1.value.copy(shipPositions[1]);
    if (shipPositions[2]) u.uShipPos2.value.copy(shipPositions[2]);

    this.cutawayMaterial.uniforms.uTime.value = time;
    this.cutawayMaterial.uniforms.uAmpScale.value = ampScale;
    this.cutawayMaterial.uniforms.uLightning.value = lightning;

    this.underwaterParticles.position.set(fleetCenter.x, 0, fleetCenter.z);
    const arr = this.underwaterGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < this.underwaterCount; i++) {
      arr[i * 3 + 1] += dt * (1.1 + (i % 5) * 0.3);
      if (arr[i * 3 + 1] > -0.4) arr[i * 3 + 1] = -31;
    }
    this.underwaterGeo.attributes.position.needsUpdate = true;
  }

  public getHeightAt(x: number, z: number, time: number, ampScale: number): number {
    return sampleOceanHeight(x, z, time, ampScale);
  }
}

export { GERSTNER_WAVES };
