import { existsSync } from "node:fs";
import { z } from "zod";
import { SetupError } from "../host/setup-error.js";
import type { LaneDefinition } from "../lanes/lane-settings.js";
import { readControl, readLoopState, type ControlState } from "../loop/loop-control.js";
import { readLoopDocument, type LoopPaths } from "../loop-driver/loop-document.js";
import { pauseLoop } from "../loop-driver/pause-loop.js";
import { HttpError } from "../review/http-error.js";
import type { ControlRequest } from "./snapshot.js";

export const ControlRequestSchema = z.strictObject({
  loop: z.string().regex(/^loop-[A-Za-z0-9][A-Za-z0-9._-]*$/, "a loop ID is loop- and letters, digits, dots, underscores and hyphens")
    .refine((id) => !id.includes(".."), "a loop ID has no .."),
  lane: z.string().min(1).nullable(),
  paused: z.boolean(),
});

export type ControlDependencies = {
  readonly loops: LoopPaths;
  /** The desktop lanes the profile declares, read when a control needs them. */
  readonly lanes: () => readonly LaneDefinition[];
  readonly now: () => Date;
};

/**
 * Pauses or resumes the loop (lane null) or one of its lanes exactly as `npm run loop -- --pause` and `--unpause` do,
 * and returns the control file. An unknown or ended loop, or a lane the loop does not have, is refused and nothing is written.
 */
export function applyControl(dependencies: ControlDependencies, request: ControlRequest): ControlState {
  const { loops, now } = dependencies;
  const { loop: loopId, lane, paused } = request;
  if (!existsSync(loops.document(loopId))) throw new HttpError(404, `There is no loop ${loopId}.`);
  try {
    const { status } = readLoopDocument(loops.document(loopId));
    if (status !== "running") throw new HttpError(409, `Loop ${loopId} has ended ${status}; there is nothing to pause or resume.`);
    const state = lane === null ? null : readLoopState(loops.folder(loopId));
    if (lane !== null && state !== null && state.lanes[lane] === undefined) {
      throw new HttpError(404, `Loop ${loopId} has no lane ${lane}; its lanes are ${Object.keys(state.lanes).join(", ")}.`);
    }
    pauseLoop({ kind: "pause", loopId, lane, paused }, { paths: loops, lanes: lane === null ? [] : dependencies.lanes(), now, log: () => {} });
    return readControl(loops.folder(loopId));
  } catch (error) {
    if (error instanceof SetupError) throw new HttpError(409, error.message);
    throw error;
  }
}
