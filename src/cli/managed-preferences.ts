/**
 * Whether macOS managed preferences force a key in an application domain,
 * asked the way the harness itself asks: Core Foundation's
 * `CFPreferencesAppValueIsForced`, which answers for every forced source
 * (a configuration profile host-wide or per user, the global domain
 * included). Only the Boolean comes back; no value is read.
 *
 * Node loads Core Foundation through koffi and Bun through its own FFI, as
 * the process-identity probe does (koffi's napi finalizers panic under
 * Bun). Any failure to ask is reported, never read as "not forced".
 */
import { createRequire } from "node:module";

const CORE_FOUNDATION = "/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation";
/** kCFStringEncodingUTF8. */
const UTF8 = 0x08000100;

export type ForcedPreferences =
  | { readonly kind: "checked"; readonly forced: readonly string[] }
  | { readonly kind: "unavailable"; readonly reason: string };

type IsForced = (key: string, domain: string) => boolean;

type FfiCall = (...args: (number | bigint | Uint8Array | null)[]) => number | bigint | null;

interface BunFfi {
  dlopen(
    path: string,
    definition: Record<string, { readonly args: readonly string[]; readonly returns: string }>,
  ): { readonly symbols: Record<string, FfiCall | undefined> };
}

const cString = (text: string): Uint8Array => new TextEncoder().encode(`${text}\0`);

function bunIsForced(): IsForced | undefined {
  if ((globalThis as { readonly Bun?: unknown }).Bun === undefined) return undefined;
  const ffi = createRequire(import.meta.url)("bun:ffi") as BunFfi;
  const { symbols } = ffi.dlopen(CORE_FOUNDATION, {
    CFStringCreateWithCString: { args: ["ptr", "ptr", "u32"], returns: "ptr" },
    CFPreferencesAppValueIsForced: { args: ["ptr", "ptr"], returns: "u8" },
    CFRelease: { args: ["ptr"], returns: "void" },
  });
  const create = symbols.CFStringCreateWithCString;
  const forced = symbols.CFPreferencesAppValueIsForced;
  const release = symbols.CFRelease;
  if (create === undefined || forced === undefined || release === undefined) {
    throw new Error("Core Foundation lacks the preference calls");
  }
  return (key, domain) => {
    const k = create(null, cString(key), UTF8);
    const d = create(null, cString(domain), UTF8);
    try {
      if (k === null || d === null || k === 0 || d === 0) {
        throw new Error("CFStringCreateWithCString failed");
      }
      return forced(k as number, d as number) !== 0;
    } finally {
      if (k !== null && k !== 0) release(k as number);
      if (d !== null && d !== 0) release(d as number);
    }
  };
}

function koffiIsForced(): IsForced {
  const koffi = createRequire(import.meta.url)("koffi") as typeof import("koffi");
  const library = koffi.load(CORE_FOUNDATION);
  const create = library.func(
    "void *CFStringCreateWithCString(void *alloc, const char *cStr, uint32_t encoding)",
  );
  const forced = library.func("uint8_t CFPreferencesAppValueIsForced(void *key, void *app)");
  const release = library.func("void CFRelease(void *cf)");
  return (key, domain) => {
    const k: unknown = create(null, key, UTF8);
    const d: unknown = create(null, domain, UTF8);
    try {
      if (k === null || d === null) throw new Error("CFStringCreateWithCString failed");
      return forced(k, d) !== 0;
    } finally {
      if (k !== null) release(k);
      if (d !== null) release(d);
    }
  };
}

/** Which of `keys` managed preferences force in `domain`. Off macOS there
 * are no managed preferences, so nothing is forced. */
export const forcedPreferences = (
  domain: string,
  keys: readonly string[],
  platform: NodeJS.Platform = process.platform,
): ForcedPreferences => {
  if (platform !== "darwin") return { kind: "checked", forced: [] };
  try {
    const isForced = bunIsForced() ?? koffiIsForced();
    return { kind: "checked", forced: keys.filter((key) => isForced(key, domain)) };
  } catch (error) {
    return { kind: "unavailable", reason: error instanceof Error ? error.message : String(error) };
  }
};
