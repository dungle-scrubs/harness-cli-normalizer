/**
 * native-rules: the access preset that replaces a harness's own permission
 * rules (descriptor `replacesNativeRules`). On antigravity the read preset
 * is an inline `--settings` deny list; agy replaces the `permissions` of its
 * `settings.json` with it for the run and keeps only the last `--settings`
 * on the command line. Either way a rule could drop without a word, so the
 * preset refuses instead: while the settings file declares any rule, and
 * when the native tail carries the same flag.
 *
 * Pure: the CLI layer reads the file and hands its text in.
 */
import type { AccessValue, HarnessDescriptor } from "../knowledge/descriptor.js";
import { ArgvRefusalError } from "./refusal.js";

/** What the CLI found at the settings file's path. */
export type NativeRulesFile =
  | { readonly kind: "absent" }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "unreadable" };

type Replaced = NonNullable<
  Extract<
    HarnessDescriptor["turnOptions"]["access"],
    { readonly kind: "access" }
  >["replacesNativeRules"]
>;

/** The native-rules contract an access value carries: present only when the
 * harness declares one and the value renders something. */
export const replacedNativeRules = (
  h: HarnessDescriptor,
  access: AccessValue | undefined,
): Replaced | undefined => {
  const spec = h.turnOptions.access;
  if (access === undefined || spec?.kind !== "access") return undefined;
  if (spec.renders[access] === null) return undefined;
  return spec.replacesNativeRules;
};

const refuse = (h: HarnessDescriptor, access: AccessValue, detail: string, hint: string) =>
  new ArgvRefusalError({
    issue: "mutually-exclusive-options",
    harness: h.name,
    option: "access",
    supported: [`--access ${access} or the harness's own permission rules, not both`],
    detail,
    hint,
  });

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** A key holds no rule when it is absent, null, or an object whose every
 * value is an empty list. Anything else is a rule the preset would drop. */
const holdsRules = (value: unknown): boolean => {
  if (value === undefined || value === null) return false;
  if (!isObject(value)) return true;
  return Object.values(value).some((list) => !Array.isArray(list) || list.length > 0);
};

/** Refuse when the native tail carries the flag the preset renders: the
 * harness keeps the last one, so the tail would replace the preset. */
export const assertPresetTailKept = (
  h: HarnessDescriptor,
  access: AccessValue | undefined,
  tail: readonly string[],
): void => {
  const replaced = replacedNativeRules(h, access);
  if (replaced === undefined || access === undefined) return;
  const { flag } = replaced;
  // A Go flag parser, as agy's is, takes one dash or two and an `=` value.
  const name = flag.replace(/^-+/, "");
  const spells = (token: string): boolean => {
    const bare = /^--?([^-=][^=]*)/.exec(token)?.[1];
    return bare === name;
  };
  if (!tail.some(spells)) return;
  throw refuse(
    h,
    access,
    `${h.bin} keeps only the last ${flag}, so ${flag} after -- would replace the --access ${access} rules`,
    `drop ${flag} from the tokens after \`--\`, or drop --access ${access}`,
  );
};

/** Refuse when the settings file declares permission rules, or cannot be
 * read as a JSON object: the preset would replace those rules for the run,
 * and an unreadable file leaves hcn unable to tell. */
export const assertNativeRulesKept = (
  h: HarnessDescriptor,
  access: AccessValue | undefined,
  file: NativeRulesFile,
): void => {
  const replaced = replacedNativeRules(h, access);
  if (replaced === undefined || access === undefined || file.kind === "absent") return;
  const path = `~/${replaced.file.join("/")}`;
  const hint = `move the ${replaced.key} rules out of ${path} for this run, or drop --access ${access}`;
  let parsed: unknown;
  if (file.kind === "text") {
    try {
      parsed = JSON.parse(file.text);
    } catch {
      parsed = undefined;
    }
  }
  if (!isObject(parsed)) {
    throw refuse(
      h,
      access,
      `${path} could not be read as a JSON object, so hcn cannot tell whether --access ${access} would replace its ${replaced.key} rules`,
      hint,
    );
  }
  if (!holdsRules(parsed[replaced.key])) return;
  throw refuse(
    h,
    access,
    `${path} declares ${replaced.key} rules, and ${h.bin} replaces them with the --access ${access} rules for the run`,
    hint,
  );
};
