export const SHADERS = {
  noise3D: /* glsl */`
    float hash31(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }
    float noise3D(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      vec3 u = f * f * (3.0 - 2.0 * f);
      float n000 = hash31(i + vec3(0.0,0.0,0.0)), n100 = hash31(i + vec3(1.0,0.0,0.0));
      float n010 = hash31(i + vec3(0.0,1.0,0.0)), n110 = hash31(i + vec3(1.0,1.0,0.0));
      float n001 = hash31(i + vec3(0.0,0.0,1.0)), n101 = hash31(i + vec3(1.0,0.0,1.0));
      float n011 = hash31(i + vec3(0.0,1.0,1.0)), n111 = hash31(i + vec3(1.0,1.0,1.0));
      return mix(mix(mix(n000,n100,u.x),mix(n010,n110,u.x),u.y),mix(mix(n001,n101,u.x),mix(n011,n111,u.x),u.y),u.z);
    }
    float fbm(vec3 p, int octaves) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) {
        if (i >= octaves) break;
        v += a * noise3D(p);
        p = p * 2.04 + vec3(17.1, 31.7, 9.3);
        a *= 0.5;
      }
      return v;
    }
  `,

  skyVertex: /* glsl */`
    varying vec3 vDir;
    void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,

  skyFragment: /* glsl */`
    uniform float uTime;
    uniform vec3 uStarDir;
    uniform vec3 uCamPos;
    uniform int uOctaves;
    varying vec3 vDir;
    void main() {
      vec3 dir = normalize(vDir);
      vec3 coord = dir * 2.3 + uCamPos * 0.00022;
      float n1 = fbm(coord + vec3(uTime * 0.004, 0.0, 0.0), uOctaves);
      float n2 = fbm(coord * 2.2 - vec3(0.0, uTime * 0.006, 3.1), uOctaves);
      float shift = 0.5 + 0.5 * sin(uTime * 0.14 + n1 * 4.0);
      vec3 obsidian = vec3(0.0, 0.0, 0.008);
      vec3 deepBlue = vec3(0.078, 0.129, 0.239);
      vec3 amberScatter = vec3(0.988, 0.639, 0.067);
      vec3 blueGiant = vec3(0.478, 0.843, 1.0);

      float clouds = smoothstep(0.30, 0.85, n1 * 0.65 + n2 * 0.45);
      float filaments = pow(smoothstep(0.44, 0.92, n2), 2.3);
      vec3 col = mix(obsidian, deepBlue, clouds * 1.15);
      col += amberScatter * filaments * (0.14 + 0.18 * shift);

      float starAlign = max(dot(dir, normalize(uStarDir)), 0.0);
      col += deepBlue * pow(starAlign, 3.0) * 0.75;
      col += amberScatter * pow(starAlign, 8.0) * 0.34;
      col += blueGiant * pow(starAlign, 28.0) * 0.85;
      col += vec3(0.92, 0.98, 1.0) * pow(starAlign, 280.0) * 2.6;

      vec3 cell = floor(dir * 265.0);
      float r = hash31(cell);
      if (r > 0.992) {
        vec3 cCenter = normalize(cell + 0.5);
        float d = length(dir - cCenter) * 265.0;
        float twinkle = 0.7 + 0.3 * sin(uTime * (2.0 + r * 5.0) + r * 42.0);
        float lum = smoothstep(0.42, 0.02, d) * twinkle;
        col += mix(vec3(0.75, 0.9, 1.0), amberScatter, fract(r * 61.7) * 0.55) * lum * 1.35;
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `,

  coronaVertex: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,

  coronaFragment: /* glsl */`
    uniform float uTime;
    varying vec2 vUv;
    void main() {
      vec2 p = vUv - 0.5;
      float r = length(p);
      float ang = atan(p.y, p.x);
      float flares = 0.85 + 0.15 * sin(ang * 9.0 + uTime * 0.5) * cos(ang * 5.0 - uTime * 0.35);
      float core = exp(-r * 13.0) * 1.6;
      float halo = exp(-r * 4.4) * 0.65 * flares;
      float mask = smoothstep(0.49, 0.0, r);
      gl_FragColor = vec4(
        mix(vec3(0.48, 0.84, 1.0), vec3(0.96, 0.99, 1.0), smoothstep(0.2, 0.0, r)) * (core + halo) * mask,
        clamp(core + halo, 0.0, 1.0) * mask
      );
    }
  `,

  cloudVertex: /* glsl */`
    varying vec2 vUv; varying float vDist; varying vec3 vWorldPos;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vec4 mv = viewMatrix * wp;
      vDist = -mv.z;
      gl_Position = projectionMatrix * mv;
    }
  `,

  cloudFragment: /* glsl */`
    uniform float uTime; uniform int uOctaves; uniform float uEmergencyPulse;
    varying vec2 vUv; varying float vDist; varying vec3 vWorldPos;
    void main() {
      vec2 p = vUv - 0.5;
      float radial = smoothstep(0.5, 0.06, length(p));
      float n = fbm(vWorldPos * 0.011 + vec3(uTime * 0.02, -uTime * 0.014, 0.0), uOctaves);
      float density = radial * smoothstep(0.24, 0.86, n);
      float alpha = density * (0.20 + uEmergencyPulse * 0.14 * (1.0 - smoothstep(14.0, 110.0, vDist))) * smoothstep(10.0, 72.0, vDist) * (1.0 - smoothstep(420.0, 960.0, vDist));
      if (alpha < 0.003) discard;
      vec3 col = mix(vec3(0.078, 0.129, 0.239), vec3(0.988, 0.639, 0.067) * 0.55, smoothstep(0.45, 0.9, n));
      float emergNear = uEmergencyPulse * (1.0 - smoothstep(14.0, 120.0, vDist));
      col = mix(col, vec3(1.0, 0.165, 0.329), clamp(emergNear * 0.82, 0.0, 0.9));
      gl_FragColor = vec4(col, alpha);
    }
  `,

  godRayVertex: /* glsl */`
    varying vec2 vUv; varying vec3 vNormalView; varying vec3 vViewPos; varying float vAlong;
    void main() {
      vUv = uv; vAlong = 1.0 - uv.y;
      vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      vViewPos = -mvPos.xyz;
      mat3 instM = mat3(instanceMatrix);
      mat3 invT = mat3(
        instM[0] / max(dot(instM[0], instM[0]), 1e-6),
        instM[1] / max(dot(instM[1], instM[1]), 1e-6),
        instM[2] / max(dot(instM[2], instM[2]), 1e-6)
      );
      vec3 worldNormal = normalize(mat3(modelMatrix) * (invT * normal));
      vNormalView = normalize((viewMatrix * vec4(worldNormal, 0.0)).xyz);
      gl_Position = projectionMatrix * mvPos;
    }
  `,

  godRayFragment: /* glsl */`
    uniform float uTime; uniform vec3 uBlueGiant; uniform vec3 uAmber;
    varying vec2 vUv; varying vec3 vNormalView; varying vec3 vViewPos; varying float vAlong;
    void main() {
      float edgeFade = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.95);
      float alongFade = smoothstep(0.02, 0.24, vAlong) * pow(1.0 - vAlong, 1.55);
      float streak = 0.62 + 0.38 * sin(vUv.x * 36.0 + uTime * 0.42) * cos(vUv.x * 17.0 - uTime * 0.26);
      float alpha = edgeFade * alongFade * streak * smoothstep(8.0, 48.0, length(vViewPos)) * 0.15;
      if (alpha < 0.002) discard;
      gl_FragColor = vec4(mix(uBlueGiant, uAmber, smoothstep(0.25, 0.92, vAlong) * 0.55), alpha);
    }
  `,

  dustVertex: /* glsl */`
    attribute vec3 aSeed;
    uniform float uTime; uniform vec3 uCamPos; uniform float uBoxSize; uniform float uPixelRatio;
    uniform float uEmergencyPulse; uniform float uWarpOffset; uniform vec3 uWarpDir; uniform float uWarpFactor;
    varying float vAlpha; varying float vHue; varying float vEmergency;
    void main() {
      float halfBox = uBoxSize * 0.5;
      vec3 drift = vec3(
        sin(uTime * 0.18 + aSeed.y) * 3.5 + uTime * 0.75,
        cos(uTime * 0.15 + aSeed.y * 1.3) * 2.5 - uTime * 0.22,
        sin(uTime * 0.12 + aSeed.y * 0.8) * 3.5
      ) + uWarpDir * uWarpOffset;
      vec3 rel = mod((position + drift) - uCamPos + halfBox, uBoxSize) - halfBox;
      vec4 mv = viewMatrix * vec4(rel + uCamPos, 1.0);
      float camDist = max(-mv.z, 2.0);
      vAlpha = (1.0 - smoothstep(halfBox * 0.55, halfBox * 0.98, length(rel))) * (0.35 + 0.65 * aSeed.x);
      vHue = aSeed.z;
      vEmergency = uEmergencyPulse * (1.0 - smoothstep(8.0, 68.0, camDist));
      gl_PointSize = clamp((1.5 + aSeed.x * 3.0) * (1.0 + uWarpFactor * 0.85) * uPixelRatio * (56.0 / max(-mv.z, 4.0)), 1.0, 12.0);
      gl_Position = projectionMatrix * mv;
    }
  `,

  dustFragment: /* glsl */`
    varying float vAlpha; varying float vHue; varying float vEmergency;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      vec3 col = mix(vec3(0.48, 0.84, 1.0), vec3(0.90, 0.90, 0.92), smoothstep(0.2, 0.65, vHue));
      if (vHue > 0.78) col = vec3(0.99, 0.64, 0.07);
      col = mix(col, vec3(1.0, 0.165, 0.329), clamp(vEmergency * 0.92, 0.0, 0.95));
      float alpha = smoothstep(0.5, 0.05, d) * vAlpha * (0.82 + vEmergency * 0.38);
      gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
    }
  `,

  asteroidVertex: /* glsl */`
    attribute vec4 aMineralData;
    varying vec3 vLocalPos; varying vec3 vWorldPos; varying vec3 vWorldNormal; varying vec4 vMineralData; varying float vViewDist;
    void main() {
      vLocalPos = position; vMineralData = aMineralData;
      vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
      vec4 mv = viewMatrix * wp;
      vViewDist = -mv.z;
      gl_Position = projectionMatrix * mv;
    }
  `,

  asteroidFragment: /* glsl */`
    uniform float uTime; uniform int uOctaves; uniform vec3 uStarDir; uniform float uFogDensity;
    uniform vec3 uShipPos; uniform vec3 uShipDir; uniform float uFloodOn;
    uniform float uScannerPulse; uniform float uScannerMax; uniform float uScanHighlight;
    varying vec3 vLocalPos; varying vec3 vWorldPos; varying vec3 vWorldNormal; varying vec4 vMineralData; varying float vViewDist;
    void main() {
      float seed = vMineralData.x, mType = vMineralData.y, oreRatio = vMineralData.z, hitFlash = vMineralData.w;
      vec3 N = normalize(vWorldNormal), V = normalize(cameraPosition - vWorldPos), Lstar = normalize(uStarDir);
      float rockNoise = fbm(vLocalPos * 3.2 + vec3(seed * 13.7), uOctaves);
      vec3 rockCol = mix(vec3(0.03, 0.05, 0.09), vec3(0.16, 0.21, 0.31), rockNoise);

      float veinBase = fbm(vLocalPos * 2.7 + vec3(seed * 27.3, seed * 7.1, 0.0), uOctaves);
      float veinMask = smoothstep(0.79, 0.94, 1.0 - abs(veinBase * 2.0 - 1.0)) * smoothstep(0.02, 0.28, oreRatio);

      vec3 veinColor = vec3(0.90, 0.90, 0.92);
      if (mType > 0.5 && mType < 1.5) veinColor = vec3(0.988, 0.639, 0.067);
      else if (mType >= 1.5) veinColor = vec3(0.0, 0.96, 0.83);

      float diff = max(dot(N, Lstar), 0.0);
      vec3 litRock = rockCol * (vec3(0.72, 0.90, 1.0) * diff * 1.35 + mix(vec3(0.02, 0.03, 0.07), vec3(0.08, 0.14, 0.26), 0.5 + 0.5 * N.y));

      vec3 toFrag = vWorldPos - uShipPos;
      float fragDist = length(toFrag);
      vec3 Lship = toFrag / max(fragDist, 0.001);
      float spotCone = smoothstep(0.86, 0.97, dot(Lship, normalize(uShipDir))) * uFloodOn;
      litRock += rockCol * vec3(0.88, 0.94, 1.0) * max(dot(N, -Lship), 0.0) * spotCone / (1.0 + 0.00045 * fragDist * fragDist) * 2.8;
      litRock += vec3(0.14, 0.34, 0.52) * pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.85;

      float pulse = 0.82 + 0.18 * sin(uTime * 2.3 + seed * 11.0);
      float veinFresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6) * (0.22 + 0.78 * veinMask) * step(0.04, oreRatio);
      vec3 emissiveVein = veinColor * veinMask * (1.45 * pulse + hitFlash * 2.2) * (0.35 + 0.65 * oreRatio);
      emissiveVein += veinColor * veinFresnel * (0.48 * pulse + 0.25);

      float distFromShip = length(vWorldPos - uShipPos);
      float inRange = step(distFromShip, uScannerMax);
      float sonarBand = exp(-pow((distFromShip - uScannerPulse) * 0.11, 2.0)) * step(0.0, uScannerPulse) * inRange;
      float postScan = pow(1.0 - max(dot(N, V), 0.0), 2.2) * uScanHighlight * inRange * step(0.05, oreRatio);
      vec3 finalCol = litRock + emissiveVein + veinColor * (sonarBand * 1.5 + postScan * 1.1) + vec3(1.0, 0.72, 0.35) * hitFlash * 0.35;

      float starScatter = pow(max(dot(normalize(vWorldPos - cameraPosition), Lstar), 0.0), 5.0);
      vec3 depthFog = mix(vec3(0.008, 0.015, 0.036), vec3(0.078, 0.129, 0.239), 0.55 + 0.45 * sin(uTime * 0.12));
      depthFog = mix(depthFog, vec3(0.65, 0.41, 0.05), starScatter * 0.65);
      finalCol = mix(finalCol, depthFog, clamp(1.0 - exp(-uFogDensity * uFogDensity * vViewDist * vViewDist), 0.0, 1.0));
      gl_FragColor = vec4(finalCol, 1.0);
    }
  `,

  sonarVertex: /* glsl */`
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vV = -mv.xyz;
      vN = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * mv;
    }
  `,

  sonarFragment: /* glsl */`
    uniform float uOpacity;
    uniform vec3 uColor;
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
      gl_FragColor = vec4(uColor, rim * uOpacity);
    }
  `,

  starStreakVertex: /* glsl */`
    attribute vec3 aSeed;
    attribute float aTip;
    uniform float uTime;
    uniform vec3 uCamPos;
    uniform float uBoxSize;
    uniform vec3 uBoostDir;
    uniform float uBoostIntensity;
    uniform float uWarpOffset;
    varying float vTip;
    varying float vAlpha;
    varying float vHue;
    void main() {
      float halfBox = uBoxSize * 0.5;
      vec3 basePos = position + uBoostDir * (-uWarpOffset);
      vec3 rel = mod(basePos - uCamPos + halfBox, uBoxSize) - halfBox;
      float streakLen = uBoostIntensity * (14.0 + aSeed.x * 24.0);
      vec3 worldP = rel + uCamPos - uBoostDir * (aTip * streakLen);
      vTip = aTip;
      vHue = aSeed.z;
      vAlpha = uBoostIntensity * (1.0 - smoothstep(halfBox * 0.5, halfBox * 0.98, length(rel))) * (1.0 - aTip * 0.85);
      gl_Position = projectionMatrix * viewMatrix * vec4(worldP, 1.0);
    }
  `,

  starStreakFragment: /* glsl */`
    varying float vTip;
    varying float vAlpha;
    varying float vHue;
    void main() {
      if (vAlpha < 0.01) discard;
      vec3 col = mix(vec3(0.0, 0.96, 0.83), vec3(1.0, 1.0, 1.0), smoothstep(0.25, 0.7, vHue));
      if (vHue > 0.76) col = vec3(0.988, 0.639, 0.067);
      gl_FragColor = vec4(col, vAlpha * 0.72);
    }
  `,

  screenPulseShader: {
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uChromatic: { value: 0 },
      uThermalPulse: { value: 0 },
      uMagnetarPulse: { value: 0 },
      uImpactFlash: { value: 0 }
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform float uChromatic;
      uniform float uThermalPulse;
      uniform float uMagnetarPulse;
      uniform float uImpactFlash;
      varying vec2 vUv;
      void main() {
        vec2 centered = vUv - 0.5;
        float r2 = dot(centered, centered);
        float pulseTotal = uChromatic + uThermalPulse * 0.45 + uMagnetarPulse * 0.55 + uImpactFlash * 0.85;
        if (pulseTotal <= 0.002) {
          gl_FragColor = texture2D(tDiffuse, vUv);
          return;
        }
        float wave = 0.75 + 0.25 * sin(uTime * 12.0 + r2 * 18.0);
        vec2 offset = centered * (0.014 * pulseTotal * wave * (0.4 + r2 * 2.2));
        float r = texture2D(tDiffuse, vUv + offset).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, vUv - offset).b;
        vec3 col = vec3(r, g, b);

        float edge = smoothstep(0.18, 0.68, length(centered));
        col += vec3(0.988, 0.639, 0.067) * edge * uThermalPulse * 0.24 * (0.65 + 0.35 * sin(uTime * 9.0));
        col += vec3(0.0, 0.96, 0.83) * edge * uMagnetarPulse * 0.22 * (0.65 + 0.35 * sin(uTime * 7.0));
        col += vec3(1.0, 0.165, 0.329) * edge * uImpactFlash * 0.32;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  }
};
