import { Quaternion, Vector3 } from "three";

// Coordinates use point-width units. The right leaf spans x=.5…6.5.
// Keep both dice clear of the bar, the inlaid crest and the bear-off control.
export const dieWidth = 0.8;
export const landingX = (index: number) => 1.5 + index;
export const faceNormals = [
  [0, 0, 1],
  [1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [-1, 0, 0],
  [0, 0, -1],
].map(([x, y, z]) => new Vector3(x, y, z));

export const dots = [
  [4],
  [0, 8],
  [0, 4, 8],
  [0, 2, 6, 8],
  [0, 2, 4, 6, 8],
  [0, 2, 3, 5, 6, 8],
];

export function faceUp(face: number) {
  return new Quaternion().setFromUnitVectors(
    faceNormals[face - 1],
    faceNormals[0],
  );
}
