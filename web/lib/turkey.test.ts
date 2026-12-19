import { Mesh, Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { poseTurkey, strutRest, STRUT_S } from "./turkey";

function pose(strut: number, oldModel = false) {
  const fan = new Mesh();
  if (!oldModel) {
    fan.morphTargetDictionary = { Folded: 0, Half: 1 };
    fan.morphTargetInfluences = [0, 0];
  }
  const neck = new Object3D();
  const parts = {
    head: new Object3D(), body: new Object3D(), tail: new Object3D(),
    wingL1: new Object3D(), wingR1: new Object3D(),
  };
  // Match the standing turkey's joints and forward (+Z) direction.
  parts.body.add(neck);
  neck.add(parts.head);
  neck.position.set(0, 0.15, 0.27);
  parts.head.position.set(0, 0.40, 0.11);
  parts.body.rotation.x = -0.05;
  parts.tail.rotation.x = -0.5;
  poseTurkey(parts, neck, fan, strut);
  return { ...parts, neck, fan };
}

describe("tom turkey", () => {
  it("averages four parts rest to one part strut", () => {
    expect(strutRest(0.5)).toBe(4 * STRUT_S);
    expect(strutRest(0)).toBeLessThan(strutRest(1));
  });

  it("raises the same feathers through their halfway pose and lowers both wings", () => {
    const relaxed = pose(0);
    const display = pose(1);
    expect(relaxed.fan.visible).toBe(true);
    expect(relaxed.fan.morphTargetInfluences).toEqual([1, 0]);
    expect(relaxed.fan.rotation.x).toBeCloseTo(-Math.PI / 2 - 0.5);
    expect(pose(0.56).fan.morphTargetInfluences![1]).toBeCloseTo(1);
    expect(display.fan.morphTargetInfluences).toEqual([0, 0]);
    expect(display.body.scale.x).toBeGreaterThan(relaxed.body.scale.x);
    expect(display.wingL1.rotation.x).toBeLessThan(0);
    expect(display.wingL1.rotation.z).toBe(-display.wingR1.rotation.z);
  });

  it("lifts the head and draws it back over the shoulders as the fan opens", () => {
    const standing = pose(0).head.getWorldPosition(new Vector3());
    for (const spread of [0.5, 1]) {
      const { head } = pose(spread);
      const position = head.getWorldPosition(new Vector3());
      expect(position.y).toBeGreaterThan(standing.y);
      expect(position.z).toBeLessThan(standing.z);
      expect(head.getWorldDirection(new Vector3()).y).toBeGreaterThan(0);
    }
  });

  it("still switches the two tail pieces on a cached turkey", () => {
    expect(pose(0, true).fan.visible).toBe(false);
    expect(pose(1, true).tail.visible).toBe(false);
  });
});
