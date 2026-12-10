import * as THREE from 'three';
import { GAME_CONFIG, QualityTier, TimeOfDayPhase } from '../config/gameConfig';

/**
 * Lightweight single-pass custom post-processor (mobile-friendly):
 * - Subtle 5-tap emissive bloom highlight lift
 * - Warm day / orange dusk / cool blue night color grade
 * - Vignette (0.35)
 * - Animated subtle film grain (0.04)
 * Completely bypassed on Low quality or software WebGL.
 */
export class LightweightPostProcessor {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly isSoftwareGl: boolean;
  private target: THREE.WebGLRenderTarget;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: THREE.ShaderMaterial;
  private readonly quadMesh: THREE.Mesh;

  private enabled = true;
  private currentTint = new THREE.Color(1.03, 1.0, 0.96);
  private targetTint = new THREE.Color(1.03, 1.0, 0.96);

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number, isSoftwareGl: boolean) {
    this.renderer = renderer;
    this.isSoftwareGl = isSoftwareGl;

    const dpr = renderer.getPixelRatio();
    this.target = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * dpr)),
      Math.max(1, Math.floor(height * dpr)),
      {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.HalfFloatType,
        colorSpace: THREE.LinearSRGBColorSpace,
      }
    );

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.target.texture },
        uTexel: { value: new THREE.Vector2(1 / Math.max(1, width * dpr), 1 / Math.max(1, height * dpr)) },
        uTime: { value: 0 },
        uVignette: { value: 0.11 },
        uGrain: { value: 0.0 },
        uBloomStrength: { value: 0.06 },
        uBloomThreshold: { value: 0.98 },
        uGradeTint: { value: this.currentTint },
        uSaturation: { value: 1.12 },
        uExposure: { value: 0.90 },
        uLensWarp: { value: 0 },
        uBlurAmount: { value: 0 },
        uRedAlert: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 uTexel;
        uniform float uTime;
        uniform float uVignette;
        uniform float uGrain;
        uniform float uBloomStrength;
        uniform float uBloomThreshold;
        uniform vec3 uGradeTint;
        uniform float uSaturation;
        uniform float uExposure;
        uniform float uLensWarp;
        uniform float uBlurAmount;
        uniform float uRedAlert;
        varying vec2 vUv;

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        vec3 extractBright(vec3 c, float thresh) {
          float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
          float w = smoothstep(thresh, thresh + 0.35, lum);
          return c * w;
        }

        vec3 acesToneMap(vec3 x) {
          const float a = 2.51;
          const float b = 0.03;
          const float c = 2.43;
          const float d = 0.59;
          const float e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }

        void main() {
          // Subtle radial lens warp + peripheral chromatic split when creature is close
          vec2 centered = vUv * 2.0 - 1.0;
          float r2 = dot(centered, centered);
          float pulse = 1.0 + sin(uTime * 7.5) * 0.16;
          float warpAmt = uLensWarp * pulse;
          vec2 warpedUv = clamp(vUv + centered * (r2 * warpAmt * 0.55), vec2(0.001), vec2(0.999));

          vec3 base;
          if (uBlurAmount > 0.004) {
            // Crooner sonic wobble blur within 8 m
            vec2 bOff = uTexel * (uBlurAmount * 7.5);
            vec3 acc = texture2D(tDiffuse, warpedUv).rgb * 0.28;
            acc += texture2D(tDiffuse, clamp(warpedUv + vec2(bOff.x, 0.0), vec2(0.001), vec2(0.999))).rgb * 0.12;
            acc += texture2D(tDiffuse, clamp(warpedUv - vec2(bOff.x, 0.0), vec2(0.001), vec2(0.999))).rgb * 0.12;
            acc += texture2D(tDiffuse, clamp(warpedUv + vec2(0.0, bOff.y), vec2(0.001), vec2(0.999))).rgb * 0.12;
            acc += texture2D(tDiffuse, clamp(warpedUv - vec2(0.0, bOff.y), vec2(0.001), vec2(0.999))).rgb * 0.12;
            acc += texture2D(tDiffuse, clamp(warpedUv + bOff, vec2(0.001), vec2(0.999))).rgb * 0.06;
            acc += texture2D(tDiffuse, clamp(warpedUv - bOff, vec2(0.001), vec2(0.999))).rgb * 0.06;
            acc += texture2D(tDiffuse, clamp(warpedUv + vec2(bOff.x, -bOff.y), vec2(0.001), vec2(0.999))).rgb * 0.06;
            acc += texture2D(tDiffuse, clamp(warpedUv + vec2(-bOff.x, bOff.y), vec2(0.001), vec2(0.999))).rgb * 0.06;
            base = acc;
          } else if (uLensWarp > 0.002) {
            vec2 chromaOff = centered * (uLensWarp * 0.045);
            base.r = texture2D(tDiffuse, clamp(warpedUv + chromaOff, vec2(0.001), vec2(0.999))).r;
            base.g = texture2D(tDiffuse, warpedUv).g;
            base.b = texture2D(tDiffuse, clamp(warpedUv - chromaOff, vec2(0.001), vec2(0.999))).b;
          } else {
            base = texture2D(tDiffuse, warpedUv).rgb;
          }

          // Lightweight 5-tap sunlit anime bloom
          vec2 off = uTexel * 2.5;
          vec3 b0 = extractBright(base, uBloomThreshold);
          vec3 b1 = extractBright(texture2D(tDiffuse, warpedUv + vec2(off.x, off.y)).rgb, uBloomThreshold);
          vec3 b2 = extractBright(texture2D(tDiffuse, warpedUv + vec2(-off.x, off.y)).rgb, uBloomThreshold);
          vec3 b3 = extractBright(texture2D(tDiffuse, warpedUv + vec2(off.x, -off.y)).rgb, uBloomThreshold);
          vec3 b4 = extractBright(texture2D(tDiffuse, warpedUv + vec2(-off.x, -off.y)).rgb, uBloomThreshold);
          vec3 bloom = (b0 + b1 + b2 + b3 + b4) * 0.2;

          // Linear HDR exposure -> ACES Filmic -> clean anime saturation -> sRGB gamma encoding!
          vec3 col = (base + bloom * uBloomStrength) * uExposure;
          col = acesToneMap(col);
          col *= uGradeTint;

          // Anime vibrance boost so pastel walls, sky, grass & cel-shaded wood pop cleanly
          float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(vec3(lum), col, uSaturation);
          col = clamp(col, 0.0, 1.0);

          // Proper Linear -> sRGB encoding (fixes the dark crushed midtones on Medium/High!)
          col = pow(col, vec3(1.0 / 2.2));

          // Collector security camera Red Alert wash
          if (uRedAlert > 0.005) {
            vec3 redWash = vec3(1.18, 0.42, 0.42);
            col = mix(col, col * redWash + vec3(0.18, 0.0, 0.0), clamp(uRedAlert * 0.55, 0.0, 0.6));
          }

          // Clean minimal sunlit vignette in daytime; atmospheric darkening at night / chase
          float vig = 1.0 - smoothstep(0.55, 1.65, r2) * (uVignette + uLensWarp * 1.4);
          col *= vig;

          // Film grain only at night/dusk (crisp cel-shaded anime clarity during daytime)
          if (uGrain > 0.001) {
            float n = hash12(vUv * 512.0 + fract(uTime * 17.3) * 113.0) - 0.5;
            col += n * uGrain;
          }

          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quadScene.add(this.quadMesh);
  }

  public setQuality(quality: QualityTier): void {
    this.enabled = !this.isSoftwareGl && GAME_CONFIG.qualityTiers[quality].postProcessing;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setSize(width: number, height: number): void {
    const dpr = this.renderer.getPixelRatio();
    const w = Math.max(1, Math.floor(width * dpr));
    const h = Math.max(1, Math.floor(height * dpr));
    this.target.setSize(w, h);
    this.material.uniforms.uTexel.value.set(1 / w, 1 / h);
  }

  public render(
    scene: THREE.Scene,
    camera: THREE.Camera,
    elapsed: number,
    dt: number,
    timeOfDay: TimeOfDayPhase,
    bypass = false,
    nightVignetteBoost = 0,
    lensWarp01 = 0,
    blur01 = 0,
    redAlert01 = 0
  ): void {
    if (!this.enabled || bypass) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(scene, camera);
      return;
    }

    if (timeOfDay === 'night') {
      this.targetTint.setRGB(0.88, 0.94, 1.08);
    } else if (timeOfDay === 'dusk') {
      this.targetTint.setRGB(1.08, 0.94, 0.84);
    } else {
      this.targetTint.setRGB(1.00, 1.00, 0.98);
    }
    this.currentTint.lerp(this.targetTint, Math.min(1, dt * 4.0));
    this.material.uniforms.uTime.value = elapsed;

    const targetSat = timeOfDay === 'day' ? 1.12 : timeOfDay === 'dusk' ? 1.10 : 0.96;
    const targetExp = timeOfDay === 'day' ? 0.90 : timeOfDay === 'dusk' ? 0.94 : 0.94;
    const targetGrain = timeOfDay === 'night' ? GAME_CONFIG.postProcess.filmGrainStrength : 0.0;
    this.material.uniforms.uSaturation.value = THREE.MathUtils.lerp(
      this.material.uniforms.uSaturation.value as number,
      targetSat,
      Math.min(1, dt * 4.0)
    );
    this.material.uniforms.uExposure.value = THREE.MathUtils.lerp(
      this.material.uniforms.uExposure.value as number,
      targetExp,
      Math.min(1, dt * 4.0)
    );
    this.material.uniforms.uGrain.value = THREE.MathUtils.lerp(
      this.material.uniforms.uGrain.value as number,
      targetGrain,
      Math.min(1, dt * 4.0)
    );

    const dayVig = 0.10;
    const maxVig = GAME_CONFIG.postProcess.nightVignetteMax;
    const targetVig =
      timeOfDay === 'night'
        ? 0.24 + (maxVig - 0.24) * Math.max(0.25, Math.min(1, nightVignetteBoost))
        : timeOfDay === 'dusk'
          ? 0.14
          : dayVig;
    this.material.uniforms.uVignette.value = THREE.MathUtils.lerp(
      this.material.uniforms.uVignette.value as number,
      targetVig,
      Math.min(1, dt * 4.0)
    );

    const targetWarp =
      Math.max(0, Math.min(1, lensWarp01)) * GAME_CONFIG.postProcess.maxLensWarp;
    this.material.uniforms.uLensWarp.value = THREE.MathUtils.lerp(
      this.material.uniforms.uLensWarp.value as number,
      targetWarp,
      Math.min(1, dt * 5.0)
    );

    this.material.uniforms.uBlurAmount.value = THREE.MathUtils.lerp(
      this.material.uniforms.uBlurAmount.value as number,
      Math.max(0, Math.min(1, blur01)),
      Math.min(1, dt * 7.0)
    );
    this.material.uniforms.uRedAlert.value = THREE.MathUtils.lerp(
      this.material.uniforms.uRedAlert.value as number,
      Math.max(0, Math.min(1, redAlert01)),
      Math.min(1, dt * 8.0)
    );

    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  public dispose(): void {
    this.target.dispose();
    this.quadMesh.geometry.dispose();
    this.material.dispose();
  }
}
