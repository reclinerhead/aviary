// Wind in the modelled yard (#923). yard.py batches by colour, so the same
// mesh holds fir trunks, birch twigs and winterberry canes. Use the shared
// yard coordinates for *all* motion, including the snow on a branch.
import * as THREE from "three";

const vegetation = new Set([
  "trunk", "birch_bark", "fir_dark", "fir_light", "fir_snow", "branch_snow",
  "canopy_maple", "canopy_birch", "canopy_crab", "canopy_fill", "blossom",
  "bush_berries", "bed", "flowers", "seeds", "petals", "grass", "clover",
]);

/** Maximum sideways travel in scene units. The two borders stand in front
 * of the clearing. Behind it the slender birches grow in the far corners
 * (around ±19, -39 and -30, -32), well beyond the maple and crabapple. */
export function yardFlex(x: number, y: number, z: number): number {
  if (y <= 0) return 0;
  if (z > -12) return Math.min(y, 1.3) * (x > 0 ? 0.26 : 0.18);
  const birches = (z < -36 && Math.abs(Math.abs(x) - 19) < 4) ||
    (Math.abs(x + 30) < 3 && Math.abs(z + 32) < 3);
  // A sturdy base giving way to flexible tips.
  return Math.min(y, 8) ** 2 * (birches ? 0.012 : 0.0075);
}

// A gust runs downwind, with a smaller, faster ripple through it. The
// borders respond more quickly than the trees. Keep the sum in [0, 1].
const bend = `
  #include <begin_vertex>
  if (yardWind.x != 0.0) {
    float garden = step(-12.0, position.z);
    float along = position.x * sign(yardWind.x);
    float wave = yardWind.y * mix(1.49, 2.87, garden)
               - along * mix(0.24, 1.16, garden) + position.z * 0.18;
    float ripple = yardWind.y * mix(2.63, 5.12, garden)
                 - along * mix(0.39, 1.87, garden) - position.z * 0.49;
    transformed.x += yardFlex * yardWind.x * (0.54 + 0.32 * sin(wave) + 0.14 * sin(ripple));
  }
`;

export class YardWind {
  private readonly wind = { value: new THREE.Vector2() };
  snowy = false;

  /** Compute travel once on load. All vegetation shares one shader and
   * one pair of uniforms, with no per-frame mesh or buffer updates. */
  bind(geometry: THREE.BufferGeometry, material: THREE.MeshLambertMaterial): void {
    if (!vegetation.has(material.name)) return;
    const p = geometry.getAttribute("position");
    const flex = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) flex[i] = yardFlex(p.getX(i), p.getY(i), p.getZ(i));
    geometry.setAttribute("yardFlex", new THREE.BufferAttribute(flex, 1));
    material.customProgramCacheKey = () => "feeder-yard-wind";
    material.onBeforeCompile = (shader) => {
      shader.uniforms.yardWind = this.wind;
      shader.vertexShader = "attribute float yardFlex;\nuniform vec2 yardWind;\n" +
        shader.vertexShader.replace("#include <begin_vertex>", bend);
    };
  }

  /** The same signed gust as the cage lean and precipitation. Ease through
   * changes of bearing and integrate speed to keep the waves continuous. */
  step(gust: number, dt: number, reducedMotion: boolean): void {
    const wind = this.wind.value;
    if (reducedMotion || !gust) {
      wind.x = 0;
      return;
    }
    const strength = Math.min(1, Math.abs(gust));
    const push = Math.sign(gust) * strength * (0.65 + 0.35 * strength) * (this.snowy ? 0.62 : 1);
    wind.x += (push - wind.x) * (1 - Math.exp(-4 * dt));
    wind.y += dt * (0.78 + 0.58 * strength);
  }
}
