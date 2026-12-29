import { Solid } from "./Solid";
import { memo, useEffect, useRef } from "react";
import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

function carve(low: boolean) {
  const n = low ? 60 : 92;
  const geo = new T.BoxGeometry(2, 2, 2, n, n, n);
  const pos = geo.attributes.position,
    uv = geo.attributes.uv;
  const v = new T.Vector3(),
    core = new T.Vector3();
  const pip = [
    [-1, -1],
    [1, 1],
    [0, 0],
    [-1, 1],
    [1, -1],
    [0, 1],
    [0, -1],
  ];
  // Compute each face's pip layout once, not for each vertex.
  const layouts = [0, 6, 5, 2, 4, 3].map((count) =>
    pip
      .slice(0, count === 4 ? 5 : count === 6 ? 7 : count)
      .filter((_, j) => !(j === 2 && count % 2 === 0)),
  );
  const stride = (n + 1) ** 2;
  const radius2 = 0.18 ** 2;
  const sheet = document.createElement("canvas");
  sheet.width = 1536;
  sheet.height = 1024;
  const ink = sheet.getContext("2d")!;
  ink.fillStyle = "#100c0b";
  ink.fillRect(0, 0, 1536, 1024);
  for (let i = 0; i < pos.count; i++) {
    const face = Math.floor(i / stride),
      dots = layouts[face];
    const x = uv.getX(i) * 2 - 1,
      y = uv.getY(i) * 2 - 1;
    let nearest2 = radius2;
    for (let k = 0; k < dots.length; k++) {
      const dx = x - dots[k][0] * 0.49;
      if (dx * dx >= nearest2) continue;
      const dy = y - dots[k][1] * 0.49;
      nearest2 = Math.min(nearest2, dx * dx + dy * dy);
    }
    const col = face % 3,
      row = Math.floor(face / 3);
    uv.setXY(i, (col + uv.getX(i)) / 3, (row + uv.getY(i)) / 2);
    if (i % stride === 0)
      for (const [a, b] of dots) {
        const u = (col + 0.5 + a * 0.245) * 512,
          v = (1.5 - row - b * 0.245) * 512;
        const gradient = ink.createLinearGradient(
          u - 18,
          v - 40,
          u + 18,
          v + 40,
        );
        gradient.addColorStop(0, "#a25c19");
        gradient.addColorStop(0.54, "#ec9c2f");
        gradient.addColorStop(1, "#ffde87");
        ink.fillStyle = gradient;
        ink.strokeStyle = "#ffcf70";
        ink.lineWidth = 2;
        ink.beginPath();
        ink.arc(u, v, 42, 0, 2 * Math.PI);
        ink.fill();
        ink.stroke();
      }
    v.fromBufferAttribute(pos, i);
    core.copy(v).clampScalar(-0.79, 0.79);
    const depth = 0.073 * (1 - nearest2 / radius2) ** 1.5;
    v.sub(core)
      .setLength(0.21 - depth)
      .add(core);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const map = new T.CanvasTexture(sheet);
  map.colorSpace = T.SRGBColorSpace;
  return { geo, map };
}
function monogram() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const p = c.getContext("2d")!,
    g = p.createLinearGradient(90, 60, 340, 500);
  ["#b57429", "#ffdfa0", "#d4943c", "#ffe8a6", "#a85a10"].forEach((col, i) =>
    g.addColorStop(i / 4, col),
  );
  p.fillStyle = g;
  p.font = "1000 359px Arial";
  p.textAlign = "center";
  p.fillText("K", 246, 456);
  p.fill(
    new Path2D("M110 32L195 99L255 9L310 99L401 32L362 175Q257 150 140 175Z"),
  );
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}
function Jewel({ motion, paused }: { motion: boolean; paused: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const sleeping = useRef(paused);
  const resume = useRef<(() => void) | null>(null);
  useEffect(() => {
    sleeping.current = paused;
    if (!paused) resume.current?.();
  }, [paused]);
  useEffect(() => {
    const el = ref.current!,
      canvas = document.createElement("canvas");
    const ctx = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    });
    if (!ctx) {
      el.classList.add("faceted");
      const solid = el.querySelector<HTMLElement>(".solid")!;
      let x = 0,
        y = 0;
      el.onpointerdown = (e) => {
        x = e.clientX;
        y = e.clientY;
        el.setPointerCapture(e.pointerId);
        solid.style.transition = "none";
      };
      el.onpointermove = (e) => {
        if (el.hasPointerCapture(e.pointerId))
          solid.style.transform =
            "rotateZ(-48deg) rotateX(" +
            (-36 + y - e.clientY) +
            "deg) rotateY(" +
            (-44 + e.clientX - x) +
            "deg)";
      };
      el.onlostpointercapture = () => {
        solid.style.transition = motion ? "transform .72s ease-out" : "";
        solid.style.transform = "";
      };
      return () => {
        el.onpointerdown = el.onpointermove = el.onlostpointercapture = null;
      };
    }
    el.appendChild(canvas);
    canvas.addEventListener(
      "webglcontextlost",
      () => {
        el.classList.add("faceted");
        canvas.hidden = true;
        visible = false;
      },
      { once: true },
    );
    const renderer = new T.WebGLRenderer({
      canvas,
      context: ctx,
      antialias: true,
      alpha: true,
    });
    const low = navigator.hardwareConcurrency <= 4;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, low ? 1.2 : 2));
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(28, 1, 0.1, 45);
    camera.position.z = 7.35;
    const room = new RoomEnvironment(),
      gen = new T.PMREMGenerator(renderer);
    const env = gen.fromScene(room, 0, 0.1, 100, { size: 64 });
    scene.environment = env.texture;
    scene.environmentIntensity = 0.45;
    room.dispose();
    gen.dispose();
    const { geo, map } = carve(low);
    const die = new T.Mesh(
      geo,
      new T.MeshPhysicalMaterial({
        map,
        metalness: 0.61,
        roughness: 0.245,
        clearcoat: 1,
        clearcoatRoughness: 0.16,
      }),
    );
    scene.add(die);
    const mark = new T.Mesh(
      new T.PlaneGeometry(1.43, 1.43),
      new T.MeshStandardMaterial({
        map: monogram(),
        metalness: 0.46,
        roughness: 0.32,
        transparent: true,
      }),
    );
    mark.rotation.y = Math.PI / 2;
    mark.position.x = 1.003;
    die.add(mark);
    for (const [x, y, z, power, color] of [
      [-3, 5, 3, 3, 0xffefd7],
      [5, -1, 4, 2.4, 0xffc478],
      [0, -4, 1, 1.8, 0xff9a34],
      [-3, 2, -4, 4, 0xffe6cc],
    ]) {
      const key = new T.DirectionalLight(color, power);
      key.position.set(x, y, z);
      scene.add(key);
    }
    const pivot = new T.Group();
    scene.add(pivot);
    pivot.add(die);
    const state = { x: 0, y: 0 };
    let release: { at: number; x: number; y: number } | null = null;
    let lastFrame = 0,
      slow = 0,
      raf = 0,
      held = false,
      visible = true,
      start = performance.now(),
      prev = 0,
      vx = 0,
      vy = 0;
    function paint(now = performance.now()) {
      raf = 0;
      if (sleeping.current || !visible || document.hidden || canvas.hidden) return;
      if (release) {
        // Use the existing render loop for the 460ms coast, 400ms hold,
        // and 1400ms ease back to the original orientation.
        const ms = Math.max(0, now - release.at);
        const coast = 1 - (1 - Math.min(1, ms / 460)) ** 4;
        const t = Math.max(0, Math.min(1, (ms - 860) / 1400));
        const weight = t < 0.5 ? 1 - 4 * t ** 3 : 4 * (1 - t) ** 3;
        state.x = (release.x + vx * 95 * coast) * weight;
        state.y = (release.y + vy * 95 * coast) * weight;
        if (t === 1) release = null;
      }
      if (motion && now - start > 1000 && now - start < 6000) {
        if (lastFrame && now - lastFrame > 34) slow++;
        if (slow === 14 && renderer.getPixelRatio() > 1) {
          renderer.setPixelRatio(1);
          slow++;
        }
        lastFrame = now;
      }
      const a = motion ? (now - start) / 1000 : 0;
      pivot.rotation.z = 0.84 + 0.043 * Math.sin(a * 0.84);
      die.rotation.set(
        0.62 + state.x + 0.09 * Math.sin(a),
        -0.76 + state.y + 0.22 * Math.sin(a * 0.8),
        -0.06,
        "XYZ",
      );
      pivot.position.y = 0.045 * Math.sin(a * 1.6);
      renderer.render(scene, camera);
      if (!el.classList.contains("ready")) el.classList.add("ready");
      if (motion) raf = requestAnimationFrame(paint);
    }
    function wake() {
      if (!raf && !sleeping.current) raf = requestAnimationFrame(paint);
    }
    resume.current = wake;
    const resize = new ResizeObserver(() => {
      renderer.setSize(el.clientWidth, el.clientWidth);
      wake();
    });
    resize.observe(el);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      wake();
    });
    observer.observe(el);
    document.addEventListener("visibilitychange", wake);
    let px = 0,
      py = 0;
    el.onpointerdown = (e) => {
      release = null;
      held = true;
      el.setPointerCapture(e.pointerId);
      px = e.clientX;
      py = e.clientY;
      prev = e.timeStamp;
      vx = vy = 0;
    };
    el.onpointermove = (e) => {
      if (!held) return;
      const dt = Math.max(9, e.timeStamp - prev);
      const x = (e.clientY - py) * 0.014,
        y = (e.clientX - px) * 0.014;
      state.x += x;
      state.y += y;
      vx = x / dt;
      vy = y / dt;
      px = e.clientX;
      py = e.clientY;
      prev = e.timeStamp;
      wake();
    };
    function reset() {
      held = false;
      if (motion) release = { at: performance.now(), x: state.x, y: state.y };
      else state.x = state.y = 0;
      wake();
    }
    el.onlostpointercapture = reset;
    el.onkeydown = (e) => {
      if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        state.y += e.key === "ArrowLeft" ? -0.6 : 0.6;
        reset();
      }
    };
    return () => {
      resume.current = null;
      el.onpointerdown = el.onpointermove = el.onlostpointercapture = null;
      el.onkeydown = null;
      resize.disconnect();
      observer.disconnect();
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", wake);
      for (const mesh of [die, mark]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      map.dispose();
      mark.material.map?.dispose();
      env.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }, [motion]);
  return (
    <div
      ref={ref}
      className="jewel"
      tabIndex={0}
      aria-label="تاس سه‌بعدی، برای چرخاندن بکشید"
    >
      <Solid />
    </div>
  );
}

export default memo(Jewel);
