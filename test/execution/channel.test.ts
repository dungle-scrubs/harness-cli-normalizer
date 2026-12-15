import { describe, expect, test } from "vitest";
import { AsyncChannel } from "../../src/execution/channel.js";

const settlesWithinMicrotask = async (promise: Promise<void>): Promise<boolean> => {
  let settled = false;
  void promise.then(() => {
    settled = true;
  });
  await Promise.resolve();
  return settled;
};

describe("AsyncChannel backpressure", () => {
  test("close releases a producer blocked above the high-water mark", async () => {
    const channel = new AsyncChannel<number>(2, 1);
    await channel.push(1);
    await channel.push(2);
    const blocked = channel.push(3);

    expect(await settlesWithinMicrotask(blocked)).toBe(false);
    channel.close();
    await expect(blocked).resolves.toBeUndefined();
  });

  test("push after close resolves without storing or delivering the item", async () => {
    const channel = new AsyncChannel<number>();
    channel.close();

    await expect(channel.push(1)).resolves.toBeUndefined();
    const received: number[] = [];
    for await (const item of channel) received.push(item);
    expect(received).toEqual([]);
  });

  test("draining below low water releases producers and a second consumer is refused", async () => {
    const channel = new AsyncChannel<number>(2, 2);
    await channel.push(1);
    await channel.push(2);
    const blocked = channel.push(3);
    const consumer = channel[Symbol.asyncIterator]();

    await expect(consumer.next()).resolves.toMatchObject({ value: 1, done: false });
    expect(await settlesWithinMicrotask(blocked)).toBe(false);
    await expect(consumer.next()).resolves.toMatchObject({ value: 2, done: false });
    await expect(blocked).resolves.toBeUndefined();

    const second = channel[Symbol.asyncIterator]();
    await expect(second.next()).rejects.toThrow("AsyncChannel is single-consumer");
    channel.close();
    await consumer.return?.();
  });

  test("terminal release stops backpressure without closing buffered delivery", async () => {
    const channel = new AsyncChannel<number>(1, 1);
    await channel.push(1);
    const blocked = channel.push(2);

    channel.releaseBackpressure();
    await expect(blocked).resolves.toBeUndefined();
    await expect(channel.push(3)).resolves.toBeUndefined();
    channel.close();

    const received: number[] = [];
    for await (const item of channel) received.push(item);
    expect(received).toEqual([1, 2, 3]);
  });
});

describe("AsyncChannel storage (issue #593)", () => {
  const backing = (channel: AsyncChannel<number>): number =>
    (channel as unknown as { items: unknown[] }).items.length;

  test("a consumer that never drains still lets go of what it consumed", async () => {
    const channel = new AsyncChannel<number>();
    await channel.push(0);
    await channel.push(1);
    const consumer = channel[Symbol.asyncIterator]();
    const received: number[] = [];
    let peak = 0;
    for (let next = 2; next < 10_002; next++) {
      await channel.push(next);
      const read = await consumer.next();
      if (!read.done) received.push(read.value);
      peak = Math.max(peak, backing(channel));
    }
    expect(received).toEqual(Array.from({ length: 10_000 }, (_, i) => i));
    expect(peak).toBeLessThanOrEqual(2 * 1024);
    channel.close();
    const rest: number[] = [];
    for (let read = await consumer.next(); !read.done; read = await consumer.next())
      rest.push(read.value);
    expect(rest).toEqual([10_000, 10_001]);
  });

  test("draining a long backlog copies about as many slots as it consumes", async () => {
    const total = 65_536;
    const channel = new AsyncChannel<number>(total * 2, total);
    for (let i = 0; i < total; i++) await channel.push(i);
    const consumer = channel[Symbol.asyncIterator]();
    const view = channel as unknown as { items: unknown[] };
    let held = view.items;
    let copied = 0;
    let next = 0;
    for (let read = await consumer.next(); !read.done; read = await consumer.next()) {
      expect(read.value).toBe(next++);
      if (view.items !== held) {
        held = view.items;
        copied += held.length;
      }
      if (next === total) channel.close();
    }
    expect(next).toBe(total);
    expect(copied).toBeLessThanOrEqual(total);
  });
});
