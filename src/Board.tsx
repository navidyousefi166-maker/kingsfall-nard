import { Component, memo, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent, ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { boardArt } from "./boardArt";
import BoardScene from "./BoardScene";
import "./Board.css";
import { dieWidth, landingX, dots } from "./BoardDice";

type Move = { from: number; to: number; d: number };
type Props = {
  board: { p: number[]; bar: number[]; off: number[] };
  turn: number;
  moves: Move[];
  onMove: (m: Move) => void;
  dice: number[];
  rollId: number;
  motion: boolean;
  flip: boolean;
  hint?: Move | null;
};
export type Stone = {
  x: number;
  y: number;
  z: number;
  side: number;
  point: number;
  index: number;
  count: number;
};
type Grip = {
  id: number;
  startX: number;
  startY: number;
  stone: Stone;
  moved: boolean;
};

function column(point: number, flip: boolean) {
  if (point === 24) return 0;
  const p = flip ? 23 - point : point;
  const col = p >= 12 ? p - 12 : 11 - p;
  return col - 5 + (col < 6 ? -1 : 0);
}
const percent = (n: number) => 100 * n + "%";
const number = (n: number) => n.toLocaleString("fa-IR");

function layout(board: Props["board"], flip: boolean) {
  const stones: Stone[] = [];
  function stack(n: number, point: number) {
    const count = Math.abs(n),
      side = Math.sign(n);
    const bottom =
      point === 24
        ? flip
          ? side === -1
          : side === 1
        : flip
          ? point >= 12
          : point < 12;
    const step = point === 24 ? 0.072 : 0.079;
    for (let i = 0; i < Math.min(count, 5); i++) {
      stones.push({
        side,
        point,
        count,
        index: i,
        x: column(point, flip),
        y: (bottom ? -1 : 1) * (0.437 - i * step),
        z: i * 0.06,
      });
    }
  }
  board.p.forEach(stack);
  stack(board.bar[0]!, 24);
  stack(-board.bar[1]!, 24);
  return stones;
}
class RenderGuard extends Component<{
  children: ReactNode;
  fallback: ReactNode;
}> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
function Flat({
  stones,
  dice,
  art,
  drag,
}: {
  stones: Stone[];
  dice: number[];
  art: HTMLCanvasElement;
  drag: Stone | null;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    ref.current?.getContext("2d")?.drawImage(art, 0, 0);
  }, [art]);
  return (
    <>
      <canvas ref={ref} width={art.width} height={art.height} />
      {stones.map((item, i) => {
        const s =
          drag?.side === item.side &&
          drag.index === item.index &&
          drag.point === item.point
            ? drag
            : item;
        return (
          <i
            className={"kf-flat-stone " + (s.side === 1 ? "pale" : "dark")}
            key={i}
            style={{ left: percent(0.5 + s.x / 13), top: percent(0.5 - s.y) }}
          />
        );
      })}
      <div className="kf-flat-dice">
        {dice.slice(0, 2).map((d, i) => (
          <span
            key={i}
            style={{
              left: percent(0.5 + landingX(i) / 13),
              width: percent(dieWidth / 13),
            }}
          >
            {dots[d - 1].map((n) => (
              <i
                key={n}
                style={{
                  left: percent(0.5 + ((n % 3) - 1) * 0.233),
                  top: percent(0.5 + (1 - Math.floor(n / 3)) * 0.233),
                }}
              />
            ))}
          </span>
        ))}
      </div>
    </>
  );
}

function Board({
  board,
  turn,
  moves,
  onMove,
  dice,
  rollId,
  motion,
  flip,
  hint,
}: Props) {
  const field = useRef<HTMLDivElement>(null);
  const grip = useRef<Grip | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [drag, setDrag] = useState<Stone | null>(null);
  const weak = navigator.hardwareConcurrency <= 4;
  const art = useMemo(() => boardArt(weak ? 910 : 1560), [weak]);
  const stones = useMemo(() => layout(board, flip), [board, flip]);
  const [flat, setFlat] = useState(
    () => typeof WebGL2RenderingContext === "undefined",
  );
  const fallback = <Flat stones={stones} dice={dice} art={art} drag={drag} />;
  const selected = moves.some((m) => m.from === picked) ? picked : null;
  const sources = new Set(moves.map((m) => m.from));
  const destinations = moves.filter((m) => m.from === selected);
  const stamp =
    rollId + "|" + turn + "|" + board.p.join() + "|" + board.bar.join();
  function release() {
    grip.current = null;
    setDrag(null);
  }
  useEffect(() => {
    setPicked(null);
    release();
  }, [stamp]);
  useEffect(() => {
    if (hint) setPicked(hint.from);
  }, [hint]);
  function moveTo(target: number, from = selected) {
    const options = moves.filter((m) => m.from === from && m.to === target);
    const match = options.find((m) => m.d === hint?.d) ?? options[0];
    if (match) {
      setPicked(null);
      onMove(match);
      return true;
    }
    return false;
  }
  function tap(p: number) {
    if (!moveTo(p)) setPicked(p === selected || !sources.has(p) ? null : p);
  }
  function start(e: PointerEvent<HTMLButtonElement>, point: number) {
    if (!e.isPrimary || e.button !== 0 || !sources.has(point)) return;
    const stone = stones
      .filter((s) => s.point === point && s.side === turn)
      .pop();
    if (!stone) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    grip.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      stone,
      moved: false,
    };
  }
  function track(e: PointerEvent<HTMLButtonElement>) {
    const g = grip.current;
    if (!g || g.id !== e.pointerId || !field.current) return;
    if (!g.moved && Math.hypot(e.clientX - g.startX, e.clientY - g.startY) < 6)
      return;
    const b = field.current.getBoundingClientRect();
    g.moved = true;
    setPicked(g.stone.point);
    setDrag({
      ...g.stone,
      x: 13 * ((e.clientX - b.left) / b.width - 0.5),
      y: 0.5 - (e.clientY - b.top) / b.height,
    });
  }
  const swallow = useRef(false);
  function drop(e: PointerEvent<HTMLButtonElement>) {
    const g = grip.current;
    if (!g || g.id !== e.pointerId) return;
    if (g.moved) {
      const target = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest<HTMLElement>("[data-kf-point]");
      if (target && field.current?.contains(target))
        moveTo(Number(target.dataset.kfPoint), g.stone.point);
      swallow.current = true;
    }
    release();
  }
  const points = Array.from({ length: 25 }, (_, i) => i);
  const off = destinations.some((m) => m.to === 25);
  return (
    <div
      className="kf-table"
      dir="ltr"
      role="group"
      aria-label="تخته نرد"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          release();
          setPicked(null);
        }
      }}
    >
      <div className="kf-rail">
        <div className="kf-field" ref={field}>
          <div className="kf-render" aria-hidden="true">
            {flat ? (
              fallback
            ) : (
              <RenderGuard fallback={fallback}>
                <Canvas
                  orthographic
                  camera={{
                    position: [0, 0, 850],
                    near: 1,
                    far: 1900,
                    zoom: 1,
                  }}
                  frameloop="demand"
                  gl={{
                    antialias: !weak,
                    alpha: false,
                    powerPreference: "low-power",
                  }}
                  dpr={[1, weak ? 1.25 : 2]}
                  fallback={fallback}
                  onCreated={({ gl }) =>
                    gl.domElement.addEventListener(
                      "webglcontextlost",
                      () => setFlat(true),
                      { once: true },
                    )
                  }
                >
                  <BoardScene
                    stones={stones}
                    art={art}
                    dice={dice}
                    rollId={rollId}
                    motion={motion}
                    drag={drag}
                  />
                </Canvas>
              </RenderGuard>
            )}
          </div>
          {points.map((p) => {
            const bottom =
              p === 24
                ? flip
                  ? turn === -1
                  : turn === 1
                : flip
                  ? p >= 12
                  : p < 12;
            const count =
              p === 24 ? board.bar[turn === 1 ? 0 : 1]! : Math.abs(board.p[p]!);
            const legal = sources.has(p);
            const dest = destinations.some((m) => m.to === p);
            const label =
              p === 24
                ? "مهره زده شده"
                : "خانه " + number(flip ? 24 - p : p + 1);
            const classes = [
              "kf-point",
              bottom ? "" : "upper",
              selected === p ? "chosen" : "",
              legal ? "source" : "",
              dest ? "dest" : "",
              hint?.to === p ? "recommended" : "",
            ].join(" ");
            return (
              <button
                type="button"
                className={classes}
                key={p}
                data-kf-point={p}
                aria-label={
                  label +
                  "، " +
                  number(count) +
                  " مهره" +
                  (dest ? "، مقصد مجاز" : "")
                }
                aria-pressed={p === selected}
                aria-disabled={!legal && !dest}
                tabIndex={legal || dest ? 0 : -1}
                style={{
                  left: percent((6 + column(p, flip)) / 13),
                  top: bottom ? "50%" : "0",
                }}
                onPointerDown={(e) => {
                  swallow.current = false;
                  start(e, p);
                }}
                onPointerMove={track}
                onPointerUp={drop}
                onPointerCancel={release}
                onLostPointerCapture={release}
                onClick={(e) => {
                  if (!swallow.current || !e.detail) tap(p);
                  swallow.current = false;
                }}
              >
                {(legal || dest) && (
                  <i style={{ top: percent(bottom ? 0.165 : 0.835) }} />
                )}
              </button>
            );
          })}
          {stones
            .filter((s) => s.count > 5 && s.index === 4)
            .map((s) => (
              <b
                className="kf-count"
                key={s.point + "-" + s.side}
                style={{
                  left: percent(0.5 + s.x / 13),
                  top: percent(0.5 - s.y),
                }}
              >
                {number(s.count)}
              </b>
            ))}
          {off && (
            <button
              type="button"
              className="kf-off"
              data-kf-point={25}
              onClick={() => moveTo(25)}
            >
              خروج
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// A clock update must not resubmit the WebGL scene or rebuild touch targets.
export default memo(Board);
