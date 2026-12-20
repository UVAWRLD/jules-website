import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Extract only highlights. The hardware-filtered mip chain supplies several
// radii of spill without ping-pong blurs or an additive write to the MSAA target.
export class HighlightPass extends ShaderPass {
  constructor(output) {
    super({
      uniforms: { tDiffuse: { value: null }, stepUV: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform vec2 stepUV;
        varying vec2 vUv;
        vec3 bright(vec2 uv) {
          vec3 c = texture2D(tDiffuse, uv).rgb;
          return c * smoothstep(1.1, 1.11, dot(c, vec3(.299, .587, .114)));
        }
        void main() {
          vec2 d = stepUV;
          gl_FragColor = vec4(.25 * (bright(vUv + d) + bright(vUv - d)
            + bright(vUv + vec2(d.x,-d.y)) + bright(vUv + vec2(-d.x,d.y))), 1.);
        }`,
    });
    this.needsSwap = false;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    // OutputPass samples linear HDR before applying ACES and the sRGB curve.
    // The quarter-size source starts at an implicit LOD of -2 on this quad.
    output.uniforms.halo = { value: this.target.texture };
    output.material.fragmentShader = output.material.fragmentShader
      .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse, halo;')
      .replace(/gl_FragColor\s*=\s*texture2D\(\s*tDiffuse,\s*vUv\s*\);/, `$&
        gl_FragColor.rgb += .135 * (
          texture2D(halo, vUv, 2.6).rgb + texture2D(halo, vUv, 3.8).rgb +
          texture2D(halo, vUv, 5.2).rgb + texture2D(halo, vUv, 6.5).rgb);`);
  }

  setSize(w, h) {
    this.uniforms.stepUV.value.set(1 / w, 1 / h);
    this.target.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
  }

  render(renderer, write, read) {
    super.render(renderer, this.target, read);
  }

  dispose() {
    this.target.dispose();
    super.dispose();
  }
}
