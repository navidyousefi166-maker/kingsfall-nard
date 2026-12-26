import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Stone } from "./Board";

const tau = Math.PI * 2;
const axisZ = new T.Vector3(0, 0, 1);
const normals = [
  [0, 0, 1],
  [1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [-1, 0, 0],
  [0, 0, -1],
].map(([x, y, z]) => new T.Vector3(x, y, z));
const dots = [
  [4],
  [0, 8],
  [0, 4, 8],
  [0, 2, 6, 8],
  [0, 2, 4, 6, 8],
  [0, 2, 3, 5, 6, 8],
];

// Two overhead strip lights and a warm horizon for reflections on the lathed rims.
function studio() {
  const data = new Float32Array(256 * 128 * 4);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 256; x++) {
      const a = y + 11 * Math.sin(x / 22);
      const power =
        a > 88 && a < 97 && x % 74 < 54
          ? 6
          : x % 52 < 5 && a > 31 && a < 75
            ? 3
            : a > 20 && a < 39
              ? 0.85
              : 0.085;
      data.set([power, power * 0.85, power * 0.7, 1], (y * 256 + x) * 4);
    }
  const env = new T.DataTexture(data, 256, 128, T.RGBAFormat, T.FloatType);
  env.mapping = T.EquirectangularReflectionMapping;
  env.needsUpdate = true;
  return env;
}

function shadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const c = canvas.getContext("2d")!;
  const g = c.createRadialGradient(32, 32, 8, 32, 32, 32);
  g.addColorStop(0, "#000");
  g.addColorStop(0.52, "#000d");
  g.addColorStop(1, "#0000");
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(canvas);
}

function diePips() {
  const inst = new T.InstancedMesh(
    new T.SphereGeometry(0.081, 12, 8),
    new T.MeshStandardMaterial({
      color: "#ffcf69",
      metalness: 0.6,
      roughness: 0.27,
      emissive: "#98510f",
    }),
    21,
  );
  const pose = new T.Object3D();
  let idx = 0;
  dots.forEach((face, i) => {
    pose.quaternion.setFromUnitVectors(axisZ, normals[i]!);
    pose.scale.set(1, 1, 0.25);
    for (const n of face) {
      pose.position
        .set(((n % 3) - 1) * 0.233, (Math.floor(n / 3) - 1) * 0.233, 0.502)
        .applyQuaternion(pose.quaternion);
      pose.updateMatrix();
      inst.setMatrixAt(idx++, pose.matrix);
    }
  });
  return inst;
}

function Die({
  face,
  sign,
  shadow,
  motion,
}: {
  face: number;
  sign: number;
  shadow: T.Texture;
  motion: boolean;
}) {
  const die = useRef<T.Group>(null!);
  const shade = useRef<T.Mesh>(null!);
  const pips = useMemo(diePips, []);
  const cube = useMemo(() => new RoundedBoxGeometry(1, 1, 1, 4, 0.146), []);
  const resting = useMemo(
    () =>
      new T.Quaternion()
        .setFromEuler(new T.Euler(0.31, -0.23, -sign * 0.45))
        .multiply(
          new T.Quaternion().setFromUnitVectors(
            normals[face - 1] ?? axisZ,
            axisZ,
          ),
        ),
    [face, sign],
  );
  const elapsed = useRef(motion ? 0 : 0.84);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    invalidate();
    return () => {
      pips.dispose();
      pips.geometry.dispose();
      pips.material.dispose();
      cube.dispose();
    };
  }, [pips, cube, invalidate]);
  useFrame((_, dt) => {
    const t = (elapsed.current = motion
      ? Math.min(0.84, elapsed.current + Math.min(dt, 0.05))
      : 0.84);
    // Successive flights under constant acceleration, coefficient of restitution 0.5.
    let u = t,
      flight = 0.48;
    while (u > flight && flight > 0.12) {
      u -= flight;
      flight *= 0.5;
    }
    const h = Math.max(0, 30 * u * (flight - u));
    const spin = (1 - t / 0.84) ** 1.65;
    const x = sign * (1.12 + 3 * spin),
      y = sign * (0.07 + 1.6 * spin);
    const mesh = die.current;
    mesh.position.set(x, y + 0.51 * h, 1 + h);
    mesh.scale.setScalar(0.92 + 0.11 * h);
    mesh.rotation.set(sign * spin * 2 * tau, spin * tau, -sign * spin * tau);
    mesh.quaternion.multiply(resting);
    shade.current.position.set(x + 0.1, y - 0.11, 0.28);
    shade.current.scale.setScalar(1.95 + 0.3 * h);
    if (t < 0.84) invalidate();
  });
  return (
    <>
      <mesh ref={shade}>
        <planeGeometry />
        <meshBasicMaterial
          map={shadow}
          transparent
          depthWrite={false}
          opacity={0.75}
        />
      </mesh>
      <group ref={die}>
        <mesh geometry={cube}>
          <meshStandardMaterial
            color="#161315"
            metalness={0.5}
            roughness={0.23}
          />
        </mesh>
        <primitive object={pips} />
      </group>
    </>
  );
}

type Pose = { x: number; y: number; z: number };
type Props = {
  stones: Stone[];
  art: HTMLCanvasElement;
  dice: number[];
  rollId: number;
  motion: boolean;
  drag: Stone | null;
};
export default function BoardScene({
  stones,
  art,
  dice,
  rollId,
  motion,
  drag,
}: Props) {
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  const scale = width / 13;
  const H = height / scale;
  const assets = useMemo(() => {
    const texture = new T.CanvasTexture(art);
    texture.colorSpace = T.SRGBColorSpace;
    const profile = [
      [0, 0],
      [0.416, 0],
      [0.46, 0.035],
      [0.46, 0.065],
      [0.451, 0.074],
      [0.46, 0.09],
      [0.46, 0.19],
      [0.454, 0.219],
      [0.437, 0.236],
      [0.41, 0.24],
      [0.388, 0.235],
      [0.381, 0.216],
      [0.378, 0.203],
      [0.35, 0.188],
      [0.28, 0.182],
      [0.12, 0.185],
      [0, 0.193],
    ];
    const disc = new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      48,
    );
    const uv = disc.getAttribute("uv");
    const pos = disc.getAttribute("position");
    for (let i = 0; i < pos.count; i++)
      uv.setXY(i, 0.5 + pos.getX(i), 0.5 - pos.getZ(i));
    disc.rotateX(Math.PI / 2 + 0.24);
    const finish = (ivory: boolean) => {
      const c = document.createElement("canvas");
      c.width = c.height = 128;
      const g = c.getContext("2d")!;
      const gloss = g.createRadialGradient(58, 54, 4, 64, 64, 62);
      const palette = ivory
        ? ["#c9bfb0", "#d3c7ba", "#9c8b7b", "#f2d8be", "#fffaf2", "#b49363"]
        : ["#1a1111", "#332d30", "#120e0f", "#78604c", "#372e28", "#1a1110"];
      [0, 0.34, 0.66, 0.76, 0.875, 1].forEach((stop, i) =>
        gloss.addColorStop(stop, palette[i]),
      );
      g.fillStyle = gloss;
      g.fillRect(0, 0, 128, 128);
      for (const [x, y, r] of [
        [43, 37, 24],
        [85, 87, 14],
      ]) {
        const flare = g.createRadialGradient(x, y, 0, x, y, r);
        flare.addColorStop(0, ivory ? "#fff" : "#fff7");
        flare.addColorStop(0.31, ivory ? "#fffa" : "#fffbf343");
        flare.addColorStop(1, "#fff0");
        g.fillStyle = flare;
        g.fillRect(0, 0, 128, 128);
      }
      const map = new T.CanvasTexture(c);
      map.colorSpace = T.SRGBColorSpace;
      return map;
    };
    const dark = new T.InstancedMesh(
      disc,
      new T.MeshStandardMaterial({
        map: finish(false),
        roughness: 0.21,
        metalness: 0.27,
      }),
      15,
    );
    const white = new T.InstancedMesh(
      disc,
      new T.MeshStandardMaterial({
        map: finish(true),
        roughness: 0.22,
        metalness: 0.13,
      }),
      15,
    );
    const rims = new T.InstancedMesh(
      new T.TorusGeometry(0.426, 0.015, 6, 48)
        .rotateX(0.24)
        .translate(0, -0.055, 0.23),
      new T.MeshStandardMaterial({
        color: "#f9ba52",
        metalness: 0.75,
        roughness: 0.24,
      }),
      30,
    );
    const shadow = shadowTexture();
    const shadows = new T.InstancedMesh(
      new T.PlaneGeometry(1.56, 1.56),
      new T.MeshBasicMaterial({
        map: shadow,
        transparent: true,
        opacity: 0.83,
        depthWrite: false,
      }),
      30,
    );
    const meshes = [dark, white, rims, shadows];
    meshes.forEach((m) => {
      m.frustumCulled = false;
    });
    const env = studio();
    return {
      env,
      texture,
      dark,
      white,
      rims,
      shadow,
      shadows,
      meshes,
      dispose() {
        env.dispose();
        texture.dispose();
        shadow.dispose();
        dark.material.map?.dispose();
        white.material.map?.dispose();
        meshes.forEach((m) => {
          m.dispose();
          m.geometry.dispose();
          m.material.dispose();
        });
      },
    };
  }, [art]);
  useLayoutEffect(() => () => assets.dispose(), [assets]);
  const previous = useRef<(Pose & Stone)[]>([]);
  const animations = useRef<{ start: Pose; end: Pose & Stone; t: number }[]>(
    [],
  );
  const matrix = useMemo(() => new T.Matrix4(), []);
  useLayoutEffect(() => {
    const pool = previous.current.slice();
    const next = stones.map((s) => ({ ...s, y: s.y * H }));
    const matches = next.map((s) => {
      const i = pool.findIndex(
        (p) => p.side === s.side && p.point === s.point && p.index === s.index,
      );
      return i < 0 ? undefined : pool.splice(i, 1)[0];
    });
    animations.current = next.map((s, i) => {
      const start = matches[i] ?? pool.find((p) => p.side === s.side) ?? s;
      const old = animations.current.find((a) => a.end === start);
      if (old && start.x === s.x && start.y === s.y) return { ...old, end: s };
      return { start, end: s, t: start.point === s.point ? 1 : 0 };
    });
    previous.current = next;
    invalidate();
  }, [H, stones, invalidate]);
  useFrame((_, dt) => {
    const { dark, white, rims, shadows } = assets;
    assets.meshes.forEach((m) => (m.count = 0));
    for (const a of animations.current) {
      a.t = motion ? Math.min(1, a.t + Math.min(0.045, dt) / 0.28) : 1;
      const s = a.end;
      const progress = a.t * a.t * (3 - 2 * a.t);
      const held =
        drag &&
        drag.side === s.side &&
        drag.point === s.point &&
        drag.index === s.index;
      const lift = held ? 1 : Math.sin(progress * Math.PI);
      const x = held ? drag.x : T.MathUtils.lerp(a.start.x, s.x, progress);
      const y = held
        ? drag.y * H
        : T.MathUtils.lerp(a.start.y, s.y, progress) + 0.36 * lift;
      const mesh = s.side === 1 ? white : dark;
      const size = 1 + lift * 0.12;
      matrix
        .makeScale(size, size, size)
        .setPosition(x, y, 0.16 + s.z + lift * 2);
      mesh.setMatrixAt(mesh.count++, matrix);
      rims.setMatrixAt(rims.count++, matrix);
      shadows.setMatrixAt(
        shadows.count++,
        matrix.makeTranslation(x + 0.035, y - 0.11 - 0.3 * lift, 0.03),
      );
      if (a.t < 1) invalidate();
    }
    assets.meshes.forEach((m) => (m.instanceMatrix.needsUpdate = true));
  });
  return (
    <>
      <primitive attach="environment" object={assets.env} />
      <ambientLight intensity={0.44} />
      <directionalLight
        position={[-4, 6, 8]}
        intensity={1.85}
        color="#ffebce"
      />
      <directionalLight position={[6, -1, 3]} intensity={1.4} color="#fdb452" />
      <group scale={scale}>
        <mesh position={[0, 0, -0.095]}>
          <boxGeometry args={[13, H, 0.19]} />
          <meshStandardMaterial
            map={assets.texture}
            roughness={0.62}
            metalness={0.09}
          />
        </mesh>
        {assets.meshes.map((m) => (
          <primitive object={m} key={m.uuid} />
        ))}
        {dice.slice(0, 2).map((face, i) => (
          <Die
            key={rollId + "-" + i}
            sign={i === 0 ? -1 : 1}
            motion={motion}
            face={face}
            shadow={assets.shadow}
          />
        ))}
      </group>
    </>
  );
}
