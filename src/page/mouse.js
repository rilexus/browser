/** Moving the mouse pointer of a tab. */
import { chance, random } from "./random.js";

/** @typedef {{ x: number, y: number }} Point A position in the viewport, in CSS pixels. */

const STEP_INTERVAL = 10;

/**
 * Where each tab's pointer is, since Chrome doesn't say.
 *
 * @type {WeakMap<import("./Page.js").default, Point>}
 */
const positions = new WeakMap();

/**
 * Moves the pointer to a point at once.
 *
 * @param {import("./Page.js").default} page
 * @param {Point} point
 */
export async function moveTo(page, { x, y }) {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, buttons: 0 });
  positions.set(page, { x, y });
}

/**
 * Remembers where another mouse event, such as a turn of the wheel, left the
 * pointer.
 *
 * @param {import("./Page.js").default} page
 * @param {Point} point
 */
export function rememberPosition(page, { x, y }) {
  positions.set(page, { x, y });
}

/**
 * Moves the pointer to a point the way a person does: along a slight curve,
 * starting and stopping slowly, and taking longer for a longer way. On a long
 * way, it sometimes goes a little too far and comes back.
 *
 * It starts where the last mouse event left the pointer, or at a random point
 * if there was none.
 *
 * @param {import("./Page.js").default} page
 * @param {Point} target
 */
export async function movePointerLikeAPerson(page, target) {
  /** @type {[number, number]} */
  const [width, height] = await page.evaluate("[window.innerWidth, window.innerHeight]");
  const start = positions.get(page) ?? {
    x: random(0.1, 0.9) * width,
    y: random(0.1, 0.9) * height,
  };
  /** @param {Point} point */
  const inViewport = ({ x, y }) => ({
    x: Math.min(Math.max(x, 0), width - 1),
    y: Math.min(Math.max(y, 0), height - 1),
  });

  const distance = Math.hypot(target.x - start.x, target.y - start.y);
  if (distance > 300 && chance(0.25)) {
    const extra = random(8, 25) / distance;
    const beyond = inViewport({
      x: target.x + (target.x - start.x) * extra + random(-5, 5),
      y: target.y + (target.y - start.y) * extra + random(-5, 5),
    });
    await followCurve(page, start, beyond, inViewport);
    await new Promise((resolve) => setTimeout(resolve, random(40, 120)));
    await followCurve(page, beyond, target, inViewport);
  } else {
    await followCurve(page, start, target, inViewport);
  }
}

/**
 * @param {import("./Page.js").default} page
 * @param {Point} from
 * @param {Point} to
 * @param {(point: Point) => Point} inViewport Keeps a point inside the viewport.
 */
async function followCurve(page, from, to, inViewport) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  // About 0.2 seconds for a few pixels, and up to a second across the screen.
  const duration = (100 + 70 * Math.log2(distance + 1)) * random(0.8, 1.25);

  // The control points of a cubic Bézier curve. Both bend it to the same side.
  const side = chance(0.5) ? 1 : -1;
  const bend = () => side * random(0.02, 0.12);
  const [first, second] = [bend(), bend()];
  const c1 = { x: from.x + dx * 0.3 - dy * first, y: from.y + dy * 0.3 + dx * first };
  const c2 = { x: from.x + dx * 0.7 - dy * second, y: from.y + dy * 0.7 + dx * second };

  const startTime = performance.now();
  while (true) {
    await new Promise((resolve) => setTimeout(resolve, STEP_INTERVAL * random(0.7, 1.3)));
    // By the clock, so a slow answer from Chrome makes a bigger step, not a longer move.
    const time = (performance.now() - startTime) / duration;
    if (time >= 1) break;
    // Speeds up and slows down smoothly, as a hand does.
    const t = time ** 3 * (10 - 15 * time + 6 * time ** 2);
    /** @param {"x" | "y"} axis */
    const at = (axis) =>
      (1 - t) ** 3 * from[axis] +
      3 * (1 - t) ** 2 * t * c1[axis] +
      3 * (1 - t) * t ** 2 * c2[axis] +
      t ** 3 * to[axis];
    await moveTo(page, inViewport({ x: at("x"), y: at("y") }));
  }
  await moveTo(page, to);
}
