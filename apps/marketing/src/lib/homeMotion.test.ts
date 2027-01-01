import { afterEach, expect, it, vi } from "vite-plus/test";

import { startHomeMotion } from "./homeMotion";

function element() {
  const properties = new Map<string, string>();
  return Object.assign(new EventTarget(), {
    style: {
      setProperty: (key: string, value: string) => {
        properties.set(key, value);
      },
      getPropertyValue: (key: string) => properties.get(key) ?? "",
    },
  }) as HTMLElement;
}

function setup() {
  const marks = [element(), element()];
  const track = element();
  const caret = element();
  const targets = [...marks, track, caret];
  const field = Object.assign(element(), {
    querySelectorAll: (selector: string) => (selector === ".hero-float-mark" ? marks : []),
  });
  const bounds = { left: 10, top: 20, width: 200, height: 100 };
  const hero = Object.assign(element(), { getBoundingClientRect: () => bounds });
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const reduced = Object.assign(new EventTarget(), { matches: false });
  const fine = Object.assign(new EventTarget(), { matches: true });
  const media = new Map([
    ["(prefers-reduced-motion: reduce)", reduced],
    ["(pointer: fine)", fine],
  ]);
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", { matchMedia: (query: string) => media.get(query) });

  const observed = new Set<Element>();
  let notify: (entries: Pick<IntersectionObserverEntry, "target" | "isIntersecting">[]) => void;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: typeof notify) {
        notify = callback;
      }
      observe(target: Element) {
        observed.add(target);
      }
      disconnect() {
        observed.clear();
      }
    },
  );

  const frames = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextId++;
    frames.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));

  const dispose = startHomeMotion({ hero, field, tracks: [track], caret });
  let previous: Element[] = [];
  function intersect(inView: Element[]) {
    const changed = [...observed].filter(
      (target) => previous.includes(target) !== inView.includes(target),
    );
    previous = inView;
    if (changed.length > 0) {
      notify(changed.map((target) => ({ target, isIntersecting: inView.includes(target) })));
    }
  }
  const move = (clientX: number, clientY: number) =>
    hero.dispatchEvent(Object.assign(new Event("pointermove"), { clientX, clientY }));
  const flush = () => {
    const callbacks = [...frames.values()];
    frames.clear();
    for (const callback of callbacks) callback(0);
  };
  const offset = () => ["--px", "--py"].map((key) => field.style.getPropertyValue(key));
  const states = () =>
    targets.map((target) => target.style.getPropertyValue("--home-motion-state"));
  return {
    marks,
    targets,
    field,
    hero,
    bounds,
    page,
    reduced,
    fine,
    observed,
    frames,
    dispose,
    intersect,
    move,
    flush,
    offset,
    states,
  };
}

afterEach(() => vi.unstubAllGlobals());

it("gates each animation independently and only lets visible marks enable parallax", () => {
  const motion = setup();
  const { marks, targets, field, page, reduced, fine, intersect, dispose, states } = motion;
  for (const visibility of ["visible", "hidden"]) {
    for (const reduce of [false, true]) {
      for (const pointer of [false, true]) {
        page.visibilityState = visibility;
        reduced.matches = reduce;
        fine.matches = pointer;
        for (let mask = 0; mask < 2 ** targets.length; mask++) {
          const inView = targets.filter((_, index) => mask & (1 << index));
          intersect(inView);
          const active = visibility === "hidden" || reduce ? [] : inView;
          const parallax = pointer && active.some((target) => marks.includes(target));
          const context = JSON.stringify({ visibility, reduce, pointer, mask });
          expect(states(), context).toEqual(
            targets.map((target) => (active.includes(target) ? "running" : "paused")),
          );
          expect(field.style.getPropertyValue("--parallax-duration"), context).toBe(
            parallax ? "0.7s" : "0s",
          );
          motion.move(210, 120);
          expect(motion.frames.size, context).toBe(parallax ? 1 : 0);
          motion.flush();
          expect(motion.offset(), context).toEqual(
            parallax ? ["18.0px", "14.0px"] : ["0px", "0px"],
          );
        }
      }
    }
  }
  dispose();
});

it("drops pending input when the pointer leaves and disconnects on disposal", () => {
  const motion = setup();
  const { intersect, targets, move, frames, offset, flush, dispose } = motion;
  intersect(targets);
  move(210, 120);
  expect(frames.size).toBe(1);
  motion.hero.dispatchEvent(new Event("pointerleave"));
  expect(frames.size).toBe(0);
  move(10, 20);
  flush();
  expect(offset()).toEqual(["-18.0px", "-14.0px"]);
  move(210, 120);
  dispose();
  expect(motion.observed.size).toBe(0);
  expect(motion.states()).toEqual(targets.map(() => "paused"));
  expect(offset()).toEqual(["0px", "0px"]);
  move(110, 70);
  expect(frames.size).toBe(0);
});

it("cancels queued parallax on environment changes and resumes only with fresh input", () => {
  const motion = setup();
  const { targets, intersect, reduced, fine, page, move, flush, offset, frames, dispose } = motion;
  intersect(targets);
  const togglePage = () => {
    page.visibilityState = page.visibilityState === "visible" ? "hidden" : "visible";
    page.dispatchEvent(new Event("visibilitychange"));
  };
  const toggleMedia = (media: typeof fine) => {
    media.matches = !media.matches;
    media.dispatchEvent(new Event("change"));
  };
  for (const toggle of [togglePage, () => toggleMedia(reduced), () => toggleMedia(fine)]) {
    move(210, 120);
    flush();
    expect(offset()).toEqual(["18.0px", "14.0px"]);
    move(10, 20);
    expect(frames.size).toBe(1);
    toggle();
    const paused = page.visibilityState === "hidden" || reduced.matches;
    expect(motion.states()).toEqual(targets.map(() => (paused ? "paused" : "running")));
    expect(offset()).toEqual(["0px", "0px"]);
    expect(frames.size).toBe(0);
    move(10, 20);
    expect(frames.size).toBe(0);
    toggle();
    flush();
    expect(motion.states()).toEqual(targets.map(() => "running"));
    expect(offset()).toEqual(["0px", "0px"]);
  }
  move(10, 20);
  expect(frames.size).toBe(1);
  intersect([]);
  expect(frames.size).toBe(0);
  dispose();
});

it("coalesces pointer moves, measures relative to the hero and ignores collapsed bounds", () => {
  const { marks, intersect, move, frames, flush, offset, bounds, dispose } = setup();
  intersect(marks);
  move(10, 20);
  move(210, 120);
  expect(frames.size).toBe(1);
  expect(offset()).toEqual(["0px", "0px"]);
  flush();
  expect(offset()).toEqual(["18.0px", "14.0px"]);
  move(60, 45);
  flush();
  expect(offset()).toEqual(["-9.0px", "-7.0px"]);
  for (const dimension of ["width", "height"] as const) {
    const original = bounds[dimension];
    move(110, 70);
    bounds[dimension] = 0;
    flush();
    expect(offset()).toEqual(["-9.0px", "-7.0px"]);
    bounds[dimension] = original;
  }
  dispose();
});
