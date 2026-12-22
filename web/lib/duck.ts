// Shared by all ducks. The shoulder lifts before the primaries clear the
// back, then settles into a raised V. Tip the leading edge up to show
// the flight feathers when the bird faces the Species camera.
export function duckWingPose(spread: number) {
  const arch = spread * (1 - spread);
  return {
    spread,
    lift: 0.74 * spread + 0.40 * arch,
    pitch: -0.64 * spread,
  };
}
