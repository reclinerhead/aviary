import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { YardWind, yardFlex } from "./feederYardWind";

function bind(wind: YardWind, name: string) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([3, 0, -5, 3, 1, -5], 3));
  const material = new THREE.MeshLambertMaterial();
  material.name = name;
  wind.bind(geometry, material);
  const shader = { ...THREE.ShaderLib.lambert, uniforms: {} as Record<string, THREE.IUniform> };
  material.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  return { material, geometry, shader, state: shader.uniforms.yardWind?.value as THREE.Vector2 };
}

describe("wind in the modelled yard", () => {
  it("anchors roots, bends high boughs and gives birches more play than the maple", () => {
    expect(yardFlex(-3, -0.01, -5)).toBe(0);
    expect(yardFlex(19, 0, -39)).toBe(0);
    const maple = yardFlex(10, 6, -26);
    expect(maple).toBeGreaterThan(2 * yardFlex(10, 3, -26));
    expect(yardFlex(19, 6, -39)).toBeGreaterThan(maple);
    expect(yardFlex(-30, 6, -32)).toBeGreaterThan(maple);
    expect(yardFlex(3, 1, -5)).toBeGreaterThan(yardFlex(-3, 1, -5));
  });

  it("shares displacement across materials and leaves the landscape shader alone", () => {
    const wind = new YardWind();
    const stem = bind(wind, "bed");
    expect(stem.shader.vertexShader).toContain("transformed.x += yardFlex");
    expect(stem.geometry.getAttribute("yardFlex").getX(0)).toBe(0);
    for (const name of ["flowers", "petals", "seeds", "trunk", "branch_snow", "fir_snow",
      "bush_berries", "canopy_fill", "grass", "clover", "blossom"]) {
      const part = bind(wind, name);
      expect(part.state).toBe(stem.state);
      expect(part.geometry.getAttribute("yardFlex").getX(1)).toBeCloseTo(yardFlex(3, 1, -5));
      expect(part.material.customProgramCacheKey()).toBe(stem.material.customProgramCacheKey());
    }
    for (const name of ["ground", "ground_leaves", "drifts", "snow_patches", "ridge", "ridge_far"]) {
      const part = bind(wind, name);
      expect(part.shader.vertexShader).toBe(THREE.ShaderLib.lambert.vertexShader);
      expect(part.material.customProgramCacheKey()).not.toBe(stem.material.customProgramCacheKey());
    }
  });

  it("follows gusts in either direction, slows in a breeze and stills immediately on request", () => {
    const wind = new YardWind();
    const { state } = bind(wind, "fir_dark");
    wind.step(0.2, 1, false);
    expect(state.x).toBeGreaterThan(0);
    expect(state.x).toBeLessThan(0.2);
    const phase = state.y;
    wind.step(1.18, 1, false);
    expect(state.x).toBeGreaterThan(0.95);
    expect(state.x).toBeLessThanOrEqual(1);
    expect(state.y - phase).toBeGreaterThan(phase);
    wind.step(-1, 0.01, false);
    expect(state.x).toBeGreaterThan(0);
    wind.step(-1, 2, false);
    expect(state.x).toBeCloseTo(-1);
    wind.snowy = true;
    wind.step(-1, 2, false);
    expect(state.x).toBeCloseTo(-0.62);
    wind.step(-1, 0.01, true);
    expect(state.x).toBe(0);
    wind.step(-1, 0.01, false);
    expect(state.x).toBeLessThan(0);
    wind.step(0, 0.01, false);
    expect(state.x).toBe(0);
  });
});
