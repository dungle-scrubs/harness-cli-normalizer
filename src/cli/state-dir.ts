import { homedir } from "node:os";
import { join } from "node:path";

/** hcn's state directory: `HCN_STATE_DIR`, then `XDG_STATE_HOME`/hcn, then
 * the XDG default `~/.local/state/hcn`. Read at call time so tests can
 * point it at a temp directory. Holds the command ledger and the closed
 * session's files. */
export const stateDir = (
  env: Readonly<Record<string, string | undefined>> = process.env,
): string => {
  const override = env.HCN_STATE_DIR;
  if (override && override !== "") return override;
  const xdg = env.XDG_STATE_HOME;
  if (xdg && xdg !== "") return join(xdg, "hcn");
  return join(homedir(), ".local", "state", "hcn");
};
