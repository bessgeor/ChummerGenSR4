import { SetupError } from "../host/setup-error.js";
import type { CommandOptions } from "./command-options.js";
import type { EvalContext } from "./eval-context.js";
import type { CaptureSettings } from "./eval-sample.js";

/** The options of `--capture`: the flag, and the overlay and cache options that belong to it. */
export const captureValueOptions = ["settings-overlay", "canonical-cache"] as const;
export const captureFlags = ["capture", "live-canonical"] as const;

/** The capture settings of `--capture`, or null without it; the overlay and cache options belong to it. */
export function captureOf(options: CommandOptions, context: EvalContext): CaptureSettings | null {
  const given = ["settings-overlay", "canonical-cache"].filter((name) => options.text(name) !== null).concat(options.flag("live-canonical") ? ["live-canonical"] : []);
  if (!options.flag("capture")) {
    if (given.length > 0) throw new SetupError(`--${given[0]} is an option of --capture.`);
    return null;
  }
  if (options.flag("live-canonical") && options.text("canonical-cache") !== null) throw new SetupError("--live-canonical and --canonical-cache contradict each other; give one of them.");
  if (context.captureSettings === undefined) throw new SetupError("--capture needs the desktop capture, which this command does not have.");
  return context.captureSettings({ settingsOverlay: options.text("settings-overlay"), canonicalCache: options.text("canonical-cache"), liveCanonical: options.flag("live-canonical") });
}
