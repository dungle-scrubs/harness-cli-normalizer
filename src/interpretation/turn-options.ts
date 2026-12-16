/**
 * turn-options: rendering and validation of per-call turn options into argv.
 *
 * This lives separately from argv.ts because argv.ts owns argv *assembly and
 * ordering* (where the prompt goes, that tools is last, that resume never
 * inherits launch flags). Turn-option *rendering and validation* - which
 * flag spells a dimension, how its value is validated and quoted, and when
 * it must refuse - is a distinct responsibility with its own vocabulary.
 * Folding it into argv.ts would make the largest interpretation file the
 * place two unrelated questions are answered.
 *
 * The render-to-tokens rule itself has one owner, `tokensFor` in the
 * knowledge layer (RFC-02 change 1): every arm here validates its value,
 * resolves the render for the phase, and calls it.
 */
import type {
  AccessValue,
  HarnessDescriptor,
  JsonSettingsFragment,
  OptionRender,
  Quoting,
  SpecBase,
} from "../knowledge/descriptor.js";
import {
  ACCESS_VALUES,
  DISCOVERY_FACETS,
  resolveRender,
  TURN_OPTION_KEYS,
} from "../knowledge/descriptor.js";
import { defaultDescriptors } from "../knowledge/overrides.js";
import type { DiscoveryOptions, TurnOptions } from "./argv.js";
import { hintFor } from "./hints.js";
import { type ArgvParts, renderArgvParts } from "./inline-settings.js";
import { assertIsolationCombination } from "./isolation.js";
import { ArgvRefusalError } from "./refusal.js";
import { supportedBy } from "./support.js";
import { renderToolSelection } from "./tool-selection.js";
import { canonicalTable, hasCounterpart, READ_PRESET } from "./tool-vocabulary.js";
import { CLEAN_SELECTOR, resolveModel, validateAccess, validateEffort } from "./vocabulary.js";

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Render turn options for a given phase, in TURN_OPTION_KEYS order and with
 * discovery facets in DISCOVERY_FACETS order, de-duplicating by exact token
 * sequence (first wins) so claude's two facets sharing one flag emit once.
 * Returns tokens, composable inline JSON settings and spawn-env assignments.
 * The `env` render kind contributes no tokens - the execution layer merges
 * `env` over the caller's env at spawn, so a descriptor-derived disable
 * wins over a contradicting caller-set variable. */
export interface RenderedTurnOptions extends ArgvParts {
  readonly env: Record<string, string>;
}

/** A UTF-16 surrogate half without its partner. */
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

export const renderTurnOptions = (
  h: HarnessDescriptor,
  opts: TurnOptions,
  phase: "launch" | "resume",
  placement: "all" | "before-prompt" | "after-prompt" = "all",
): RenderedTurnOptions => {
  const env: Record<string, string> = {};
  assertIsolationCombination(h, opts);
  const sequences: string[][] = [];
  const settings: JsonSettingsFragment[] = [];
  const emit = (render: OptionRender, value?: string, quoting: Quoting = "toml"): void => {
    const parts = renderArgvParts(render, value, quoting);
    sequences.push([...parts.tokens]);
    settings.push(...parts.settings);
  };
  // The turn option the access preset displaces when set (codex: sandbox),
  // read from the descriptor so no arm below branches on a harness name.
  const accessSpec = h.turnOptions.access;
  const claimed = accessSpec?.kind === "access" ? accessSpec.claims : undefined;

  for (const key of TURN_OPTION_KEYS) {
    const spec = h.turnOptions[key];
    const raw = (opts as unknown as Record<string, unknown>)[key];
    const accessRender =
      key === "access" && spec?.kind === "access" && opts.access !== undefined
        ? spec.renders[opts.access]
        : undefined;
    const afterPrompt =
      accessRender === "tool-preset" ||
      (accessRender !== null &&
        typeof accessRender === "object" &&
        accessRender.argvPlacement === "after-prompt") ||
      (spec?.kind !== "access" &&
        spec?.kind !== "discovery" &&
        spec?.argvPlacement === "after-prompt");
    if (placement === "before-prompt" && afterPrompt) continue;
    if (placement === "after-prompt" && !afterPrompt) continue;

    // Discovery is a table of facets, handled separately.
    if (key === "discovery") {
      const discovery = raw as DiscoveryOptions | undefined;
      // omitted, null, or {} => no-op
      if (discovery === undefined || discovery === null) continue;
      if (!isPlainObject(discovery as unknown)) {
        throw new ArgvRefusalError({
          issue: "invalid-option-value",
          harness: h.name,
          option: "discovery",
          supported: ["discovery must be an object"],
          detail: String(raw),
        });
      }
      const discObj = discovery as Record<string, unknown>;
      // If spec absent, any facet set to false must refuse.
      if (spec === undefined) {
        const requested = DISCOVERY_FACETS.filter((f) => discObj[f] === false);
        if (requested.length === 0) continue;
        throw new ArgvRefusalError({
          issue: "unsupported-option",
          harness: h.name,
          option: "discovery",
          supported: Object.keys(h.turnOptions).length ? Object.keys(h.turnOptions) : ["(none)"],
          detail: String(requested[0]),
          hint: hintFor(h.name, `discovery.${String(requested[0])}`),
        });
      }
      if (spec.kind !== "discovery") {
        throw new ArgvRefusalError({
          issue: "invalid-option-value",
          harness: h.name,
          option: "discovery",
          supported: ["discovery spec malformed"],
        });
      }
      // Validate each facet value is boolean if present
      for (const facet of DISCOVERY_FACETS) {
        if (!(facet in discObj)) continue;
        const v = discObj[facet];
        if (v !== undefined && typeof v !== "boolean") {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: "discovery",
            facet,
            supported: ["true or false"],
            detail: String(v),
          });
        }
      }
      // Render facets in DISCOVERY_FACETS order
      for (const facet of DISCOVERY_FACETS) {
        const val = discObj[facet];
        if (val === undefined) continue;
        const facetSpec = spec.facets[facet];
        if (facetSpec === undefined) {
          // A facet the descriptor does not declare cannot be expressed.
          // Only a value that would have emitted refuses: every current
          // facet has "disables" polarity, so false would emit.
          if (val === false) {
            const supportedFacets = Object.keys(spec.facets);
            throw new ArgvRefusalError({
              issue: "unsupported-option-facet",
              harness: h.name,
              option: "discovery",
              facet,
              supported: supportedFacets.length ? supportedFacets : ["(none)"],
              hint: hintFor(h.name, `discovery.${facet}`),
            });
          }
          continue;
        }
        // Polarity: disables emits on false, enables emits on true.
        const shouldEmit =
          (facetSpec.polarity === "disables" && val === false) ||
          (facetSpec.polarity === "enables" && val === true);
        if (!shouldEmit) continue;
        const effective = resolveRender(facetSpec, phase);
        if (effective === null) {
          const resumeSupported = Object.entries(spec.facets)
            .filter(([, v]) => resolveRender(v as SpecBase, "resume") !== null)
            .map(([k]) => k);
          throw new ArgvRefusalError({
            issue: "unsupported-on-resume",
            harness: h.name,
            option: "discovery",
            facet,
            supported: resumeSupported.length ? resumeSupported : ["(none resume)"],
          });
        }
        // Discovery is not a closed vocabulary, so config-kv cannot carry it.
        if (effective.kind === "config-kv") {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: "discovery",
            facet,
            supported: ["flag-list only for discovery"],
          });
        }
        emit(effective);
      }
      continue;
    }

    // Access is opt-in-only, no profile default. One arm for every harness:
    // the descriptor says whether a value renders through the tool list, a
    // phase-aware render, or nothing at all.
    if (key === "access") {
      if (raw === undefined) continue;
      if (spec === undefined || spec.kind !== "access") {
        throw new ArgvRefusalError({
          issue: "unsupported-option",
          harness: h.name,
          option: key,
          supported: Object.keys(h.turnOptions).length ? Object.keys(h.turnOptions) : ["(none)"],
          detail: String(raw),
          hint: hintFor(h.name, key),
        });
      }
      // The resume path builds from unresolved options, so the value is
      // checked here as well as in option resolution - one rule, two gates.
      const v = validateAccess(String(raw));
      if (!v.ok) {
        throw new ArgvRefusalError({
          issue: "invalid-option-value",
          harness: h.name,
          option: key,
          supported: [...ACCESS_VALUES],
          detail: String(raw),
        });
      }
      const value = v.id as AccessValue;
      const target = spec.renders[value];
      if (target === null) continue;
      if (target === "tool-preset") {
        // The read preset rides the tool list. When discovery.tools is off,
        // it must not switch tools back on; write is no restriction.
        if (value !== "read" || opts.discovery?.tools === false) continue;
        const table = canonicalTable(defaultDescriptors());
        const filtered = (READ_PRESET as readonly string[]).filter((c) =>
          hasCounterpart(table, c, h.name, opts.toolMap),
        );
        if (filtered.length === 0) continue;
        const rendered = renderToolSelection(h, { include: filtered, toolMap: opts.toolMap });
        if (rendered.tokens.length > 0) sequences.push([...rendered.tokens]);
        continue;
      }
      const render = resolveRender(target, phase);
      if (render === null) {
        throw new ArgvRefusalError({
          issue: "unsupported-on-resume",
          harness: h.name,
          option: key,
          supported: ["re-launch with --access, or resume without it"],
        });
      }
      const alreadyRenderedByAutonomy =
        opts.autonomy === true &&
        render.kind === "flag-list" &&
        render.flags.length === 1 &&
        render.flags[0] === h.autonomy?.flag;
      if (alreadyRenderedByAutonomy) continue;
      emit(render, target.value);
      continue;
    }

    // Non-discovery keys
    // Handle enum default on launch. A set access preset displaces the
    // option it claims (codex: sandbox), so that option's default must not
    // emit a second flag beside the preset's.
    if (raw === undefined) {
      if (key === claimed && opts.access !== undefined) continue;
      if (
        spec !== undefined &&
        spec.kind === "enum" &&
        spec.default !== undefined &&
        phase === "launch"
      ) {
        const effective = resolveRender(spec, phase);
        if (effective === null) continue; // should not happen for launch
        // config-kv is allowed for enum (closed vocab) - no rejection needed here
        emit(effective, spec.default);
      }
      continue;
    }

    // Raw is defined but spec is absent => unsupported-option
    if (spec === undefined) {
      throw new ArgvRefusalError({
        issue: "unsupported-option",
        harness: h.name,
        option: key,
        supported: Object.keys(h.turnOptions).length ? Object.keys(h.turnOptions) : ["(none)"],
        supportedBy: supportedBy(defaultDescriptors(), key),
        detail: String(raw),
        hint: hintFor(h.name, key),
      });
    }

    // From here every spec carries a render: the discovery table and the
    // access spec were handled above and left the loop with `continue`.
    if (spec.kind === "discovery" || spec.kind === "access") continue;

    // Check resumeRender null => unsupported-on-resume
    const render = resolveRender(spec, phase);
    if (render === null) {
      const resumeSupported = TURN_OPTION_KEYS.filter((k) => {
        const s = h.turnOptions[k];
        if (!s) return false;
        if (s.kind === "discovery") return Object.keys(s.facets).length > 0;
        if (s.kind === "access") {
          const read = s.renders.read;
          return (
            read === "tool-preset" || (read !== null && resolveRender(read, "resume") !== null)
          );
        }
        return resolveRender(s, "resume") !== null;
      }) as string[];
      throw new ArgvRefusalError({
        issue: "unsupported-on-resume",
        harness: h.name,
        option: key,
        supported: resumeSupported.length ? resumeSupported : ["(none)"],
      });
    }
    // Reject config-kv for open vocabularies. Exception (issue #48):
    // prompt-text rides config-kv on codex as a TOML basic string (issue
    // #583): codex parses the value as TOML first, so an unquoted prompt
    // such as `true` or `"text"` would not reach it as the given text.
    if (
      spec.render.kind === "config-kv" &&
      spec.kind !== "enum" &&
      spec.kind !== "effort" &&
      spec.kind !== "integer" &&
      spec.kind !== "prompt-text"
    ) {
      throw new ArgvRefusalError({
        issue: "invalid-option-value",
        harness: h.name,
        option: key,
        supported: ["config-kv only for enum, effort, integer, and prompt-text"],
      });
    }

    // Per-kind validation; token generation is tokensFor's alone.
    switch (spec.kind) {
      case "effort": {
        if (typeof raw !== "string") {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: key,
            supported: [...h.vocabulary.efforts],
            detail: String(raw),
          });
        }
        const validated = validateEffort(
          h,
          raw,
          (opts as unknown as Record<string, unknown>).model as string | undefined,
        );
        if (!validated.ok) {
          let ladder = h.vocabulary.efforts;
          const model = (opts as unknown as Record<string, unknown>).model as string | undefined;
          if (model !== undefined && h.vocabulary.effortsByModel !== undefined) {
            const { id } = resolveModel(h, model);
            const perModel = Object.hasOwn(h.vocabulary.effortsByModel, id)
              ? h.vocabulary.effortsByModel[id]
              : undefined;
            if (perModel !== undefined) ladder = perModel;
          }
          throw new ArgvRefusalError({
            issue: "unknown-effort",
            harness: h.name,
            option: key,
            supported: [...ladder],
            detail: raw,
          });
        }
        emit(render, raw);
        break;
      }
      case "enum": {
        if (typeof raw !== "string") {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: key,
            supported: [...spec.values],
            detail: String(raw),
          });
        }
        if (!spec.values.includes(raw)) {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: key,
            supported: [...spec.values],
            detail: raw,
          });
        }
        emit(render, raw);
        break;
      }
      case "prompt-text": {
        // issue #48: free-form prompt prose (systemPrompt / appendSystemPrompt).
        // No closed vocabulary - validate a non-empty string. A flag renders
        // it as is; config-kv as a TOML basic string (issue #583). Values may
        // be multi-line and may contain shell-hostile characters; they cross
        // as single argv tokens, never through a shell.
        if (typeof raw !== "string" || raw.trim() === "") {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: key,
            supported: ["non-empty prompt text"],
            detail: typeof raw === "string" ? "(empty)" : String(raw),
          });
        }
        // A lone UTF-16 surrogate (reachable from a config file, never from
        // argv) has no UTF-8 spelling and no TOML escape, so no harness can
        // read it back as the given text (issue #583).
        if (LONE_SURROGATE.test(raw)) {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: key,
            supported: ["well-formed Unicode text"],
            detail: "a lone UTF-16 surrogate",
          });
        }
        emit(render, raw);
        break;
      }
      case "path-list": {
        const paths = Array.isArray(raw) ? (raw as unknown[]) : null;
        const bad = paths?.find(
          (path) =>
            typeof path !== "string" ||
            !path.startsWith("/") ||
            path.length > 4096 ||
            [...path].some((char) => char.charCodeAt(0) < 0x20),
        );
        if (!paths || paths.length === 0 || paths.length > 16 || bad !== undefined) {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: key,
            supported: ["1 to 16 absolute file paths"],
            detail: String(bad ?? raw),
          });
        }
        for (const path of paths) emit(render, path as string, "verbatim");
        break;
      }
      case "selector": {
        if (typeof raw !== "string") {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: key,
            supported: ["CLEAN_SELECTOR"],
            detail: String(raw),
          });
        }
        if (!CLEAN_SELECTOR.test(raw)) {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: key,
            supported: ["must match CLEAN_SELECTOR /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,127}$/"],
            detail: raw,
          });
        }
        emit(render, raw);
        break;
      }
      case "toggle": {
        if (typeof raw !== "boolean") {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: key,
            supported: ["true or false"],
            detail: String(raw),
          });
        }
        const shouldEmit =
          (spec.polarity === "disables" && raw === false) ||
          (spec.polarity === "enables" && raw === true);
        if (!shouldEmit) break;
        if (render.kind === "env") {
          env[render.name] = render.value;
          break;
        }
        emit(render, String(raw));
        break;
      }
      case "integer": {
        if (typeof raw !== "number") {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: key,
            supported: [`[${spec.min}, ${spec.max}] integer`],
            detail: String(raw),
          });
        }
        if (!Number.isFinite(raw) || !Number.isInteger(raw) || raw < spec.min || raw > spec.max) {
          throw new ArgvRefusalError({
            issue: "invalid-option-value",
            harness: h.name,
            option: key,
            supported: [`[${spec.min}, ${spec.max}] integer`],
            detail: String(raw),
          });
        }
        emit(render, String(raw), "verbatim");
        break;
      }
      case "effort-in-model": {
        // Cursor effort resolves into the --model slug at the plan-turn
        // resolve step; here only the WORD is validated, against
        // the union ladder, and zero tokens emit. Family lookup never
        // happens here, so a mistyped family passes through untouched.
        if (typeof raw !== "string" || !h.vocabulary.efforts.includes(raw)) {
          throw new ArgvRefusalError({
            issue: "unknown-effort",
            harness: h.name,
            option: key,
            supported: [...h.vocabulary.efforts],
            detail: String(raw),
          });
        }
        emit(render);
        break;
      }
      default: {
        const _exhaustive: never = spec;
        throw new ArgvRefusalError({
          issue: "invalid-option-value",
          harness: h.name,
          option: key,
          supported: [],
          detail: String(_exhaustive),
        });
      }
    }
  }

  // De-duplication by exact token sequence, first occurrence winning
  const seen = new Set<string>();
  const deduped: string[][] = [];
  for (const seq of sequences) {
    const k = seq.join("\0");
    if (seen.has(k)) continue;
    seen.add(k);
    deduped.push(seq);
  }
  return { tokens: deduped.flat(), env, settings };
};
