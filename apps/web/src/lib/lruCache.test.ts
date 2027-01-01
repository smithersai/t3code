import { describe, expect, it } from "vite-plus/test";
import { LRUCache } from "./lruCache";

type Operation = "clear" | { key: string; size?: number };

function* histories(operations: readonly Operation[], length: number): Generator<Operation[]> {
  if (length === 0) {
    yield [];
    return;
  }
  for (const prefix of histories(operations, length - 1)) {
    for (const operation of operations) yield [...prefix, operation];
  }
}

describe("LRUCache", () => {
  it("matches a two-entry recency model for every four-operation history", () => {
    const keys = ["a", "b", "c"];
    const reads: Operation[] = keys.map((key) => ({ key }));
    const operations: Operation[] = [
      "clear",
      ...reads,
      ...keys.flatMap((key) => [1, 2, 3, 4].map((size) => ({ key, size }))),
    ];

    let firstMismatch;
    let checked = 0;
    for (const history of histories(operations, 4)) {
      const cache = new LRUCache<number>(2, 3);
      let recent: { key: string; size: number; value: number }[] = [];

      // Probe every key only after the trace, since reading changes recency.
      for (const [step, operation] of [...history, ...reads].entries()) {
        if (operation === "clear") {
          cache.clear();
          recent = [];
          continue;
        }
        const { key, size } = operation;
        const newestOther = recent.find((entry) => entry.key !== key);
        if (size === undefined) {
          const hit = recent.find((entry) => entry.key === key);
          const expected = hit?.value ?? null;
          const actual = cache.get(key);
          if (actual !== expected) firstMismatch ??= { history, step, key, expected, actual };
          if (hit && newestOther) recent = [hit, newestOther];
          continue;
        }

        cache.set(key, step, size);
        if (size > 3) continue;
        const next = { key, size, value: step };
        recent = newestOther && newestOther.size + size <= 3 ? [next, newestOther] : [next];
      }
      checked++;
    }
    expect(firstMismatch, JSON.stringify(firstMismatch)).toBeUndefined();
    expect(checked).toBe(65_536);
  });

  it("evicts only the older entries needed to grow a replacement at capacity", () => {
    const cache = new LRUCache<string>(4, 10);
    cache.set("a", "", 3);
    cache.set("b", "B", 3);
    cache.set("c", "C", 2);
    cache.set("d", "D", 2);
    expect(cache.get("a")).toBe("");

    cache.set("d", "larger", 7);
    expect(cache.get("b")).toBeNull();
    expect(cache.get("c")).toBeNull();
    expect(cache.get("a")).toBe("");
    expect(cache.get("d")).toBe("larger");
  });

  it("promotes on get and evicts least recently used", () => {
    const cache = new LRUCache<string>(2, 1_000);
    cache.set("a", "A", 10);
    cache.set("b", "B", 10);
    expect(cache.get("a")).toBe("A");

    cache.set("c", "C", 10);
    expect(cache.get("a")).toBe("A");
    expect(cache.get("b")).toBeNull();
    expect(cache.get("c")).toBe("C");
  });

  it("evicts by memory budget", () => {
    const cache = new LRUCache<string>(10, 25);
    cache.set("a", "A", 10);
    cache.set("b", "B", 10);
    cache.set("c", "C", 10);

    expect(cache.get("a")).toBeNull();
    expect(cache.get("b")).toBe("B");
    expect(cache.get("c")).toBe("C");
  });

  it("preserves an existing entry when an oversized replacement is rejected", () => {
    const cache = new LRUCache<string>(2, 25);
    cache.set("a", "A", 10);
    cache.set("a", "oversized", 30);

    expect(cache.get("a")).toBe("A");
  });
});
