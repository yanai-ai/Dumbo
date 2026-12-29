// Turns a finish name and a colour into a three.js material. Wood, marble and
// brushed metal are solid procedural textures evaluated in the shader, so the
// grain runs through the piece the way it does when wood is turned on a lathe.
import * as THREE from 'three';

const NOISE = /* glsl */`
varying vec3 vSolid;
float dHash(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float dNoise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(dHash(i),dHash(i+vec3(1,0,0)),f.x),mix(dHash(i+vec3(0,1,0)),dHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(dHash(i+vec3(0,0,1)),dHash(i+vec3(1,0,1)),f.x),mix(dHash(i+vec3(0,1,1)),dHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float dFbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*dNoise(p); p=p*2.03+7.1; a*=.5; } return s; }
`;

// AXIS is the direction the grain runs: y for pieces, x for board squares.
const COLOR = {
  wood: /* glsl */`
    vec3 wp = vSolid + 11.;
    vec2 across = AXIS_ACROSS; float along = AXIS_ALONG;
    float wob = dFbm(vec3(across*1.6, along*.55));
    float rings = length(across + vec2(.55,.33) + (wob-.5)*.42) * 11.;
    float ring = fract(rings); ring = smoothstep(0.,.72,ring) * (1.-smoothstep(.82,1.,ring));
    float fibre = dNoise(vec3(across*95., along*3.2)) * .6 + dNoise(vec3(across*210., along*9.)) * .4;
    float pores = smoothstep(.74,.9, dNoise(vec3(across*130., along*7.)));
    float tone = mix(1.08, .80, ring) * mix(.90, 1.08, fibre) * (1. - pores*.22);
    diffuseColor.rgb *= tone; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06,.95,.86), ring);`,
  marble: /* glsl */`
    vec3 mp = vSolid * 2.1 + 5.;
    float warp = dFbm(mp * 1.3) * 3.4;
    float v1 = pow(1. - abs(sin(mp.x*1.5 + mp.y*1.9 + mp.z*.9 + warp)), 14.);
    float v2 = pow(1. - abs(sin(mp.x*3.1 - mp.y*2.3 + mp.z*2.7 + warp*1.7)), 15.) * .55;
    float lum = dot(diffuseColor.rgb, vec3(.3,.59,.11));
    vec3 vein = lum > .3 ? diffuseColor.rgb*vec3(.42,.42,.46) : mix(diffuseColor.rgb, vec3(.86,.82,.76), .55);
    diffuseColor.rgb *= mix(.9, 1.05, dFbm(mp*2.));
    diffuseColor.rgb = mix(diffuseColor.rgb, vein, clamp(v1*.42 + v2*.7, 0., .55));`,
  brushed: /* glsl */`
    float brush = dNoise(vec3(AXIS_BRUSH)) ;
    diffuseColor.rgb *= mix(.82, 1.08, brush);`,
};
const ROUGH = {
  wood: 'roughnessFactor = clamp(roughnessFactor + (ring-.5)*.12 + pores*.2, .05, 1.);',
  marble: '',
  brushed: 'roughnessFactor = clamp(roughnessFactor + (brush-.5)*.3, .05, 1.);',
};

function solidTexture(material, kind, forBoard) {
  const swap = (s) => s
    .replace('AXIS_ACROSS', forBoard ? 'wp.zy' : 'wp.xz').replace('AXIS_ALONG', forBoard ? 'wp.x' : 'wp.y')
    .replace('AXIS_BRUSH', forBoard ? 'vSolid.x*3., vSolid.z*150., 1.' : 'atan(vSolid.z,vSolid.x)*2., vSolid.y*170., 1.');
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vSolid;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vSolid = position;
      #ifdef USE_INSTANCING
        vSolid += instanceMatrix[3].xyz * 3.37;
      #endif`);
    shader.fragmentShader = NOISE + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + swap(COLOR[kind]))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + ROUGH[kind]);
  };
  material.customProgramCacheKey = () => kind + forBoard;
  return material;
}

/** @param {{board?: boolean, low?: boolean, env?: THREE.Texture}} opts low skips refraction, for slower graphics chips. */
export function makeMaterial(finish, color, { board = false, low = false, env = null } = {}) {
  // Tiles face the light head on; darken them so they show the chosen colour.
  if (board && !['metal', 'brushed'].includes(finish)) color = new THREE.Color(color).multiplyScalar(finish === 'wood' ? 0.8 : 0.66);
  // envMapIntensity only applies to a material's own envMap, not the scene's.
  const phys = (o) => new THREE.MeshPhysicalMaterial({ color, envMap: env, ...o });
  const std = (o) => new THREE.MeshStandardMaterial({ color, envMap: env, ...o });
  // Mirror-bright squares would hide the pieces, so board tiles are always rougher.
  const r = (piece, tile) => (board ? tile : piece);
  switch (finish) {
    case 'metal': return std({ metalness: 1, roughness: r(0.17, 0.42), envMapIntensity: r(1.25, 0.8) });
    case 'brushed': return solidTexture(std({ metalness: 1, roughness: r(0.4, 0.52), envMapIntensity: r(1.2, 0.8) }), 'brushed', board);
    case 'plastic': return std({ roughness: r(0.42, 0.62), envMapIntensity: 0.7 });
    case 'gloss': return phys({ roughness: 0.32, clearcoat: 1, clearcoatRoughness: r(0.03, 0.16), envMapIntensity: r(1.1, 0.7) });
    case 'glass':
    case 'frosted': {
      const frosted = finish === 'frosted';
      if (board) return phys({ roughness: frosted ? 0.5 : 0.2, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.7 });
      if (low) return phys({ roughness: frosted ? 0.5 : 0.05, transparent: true, opacity: frosted ? 0.9 : 0.78, envMapIntensity: 1.6 });
      return phys({
        // Partly solid, so each side keeps its own colour over any square.
        roughness: frosted ? 0.38 : 0.02, transmission: frosted ? 0.5 : 0.6, thickness: 0.55, ior: 1.5,
        attenuationColor: new THREE.Color(color), attenuationDistance: frosted ? 0.3 : 0.34,
        specularIntensity: 1, envMapIntensity: 1.35,
      });
    }
    case 'marble': return solidTexture(phys({ roughness: r(0.22, 0.34), clearcoat: r(0.5, 0.2), clearcoatRoughness: 0.12 }), 'marble', board);
    case 'ceramic': return phys({ roughness: 0.55, clearcoat: r(0.35, 0.1), clearcoatRoughness: 0.35, envMapIntensity: 0.8 });
    default: return solidTexture(phys({ roughness: r(0.42, 0.55), clearcoat: r(0.35, 0.12), clearcoatRoughness: 0.28, envMapIntensity: r(0.8, 0.36) }), 'wood', board);
  }
}

/** A dark room with warm softboxes, baked into a reflection map. */
export function studioEnvironment(renderer) {
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(40, 20, 40), new THREE.MeshBasicMaterial({ color: '#17120d', side: THREE.BackSide })));
  const panel = (color, power, w, hgt, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hgt),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  panel('#fffaf2', 9, 12, 7, 0, 9.5, 2);
  panel('#fff0dc', 7, 4, 11, -14, 3, 6);
  panel('#ffeedd', 6, 3, 12, 14, 4, 2);
  panel('#ffe6c8', 4, 9, 3, 4, 5, -15);
  panel('#dfe8ff', 3, 5, 5, -6, 4, 16);
  panel('#4a3a2a', 1, 40, 40, 0, -9, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  return tex;
}
