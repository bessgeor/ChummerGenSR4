import { join } from "node:path";
import { CpuPool, defaultCpuPoolSize } from "../host/cpu-pool.js";
import type { MemoryGate } from "../host/memory-gate.js";
import { SharedSlots } from "../host/shared-slots.js";
import { localDataFolder, type Environment, type Profile } from "./profile.js";

/** The places of one kind of work that every process of this machine shares, whatever folder it works in. */
function machineSlots(env: Environment, kind: "model" | "cpu" | "merge"): SharedSlots {
  return new SharedSlots(join(localDataFolder(env), "slots"), kind);
}

export const modelSlots = (env: Environment) => machineSlots(env, "model");

/** The turn to merge: one loop of this machine at a time. */
export const mergeTurn = (env: Environment, signal?: AbortSignal) =>
  machineSlots(env, "merge").acquire(1, "The merge", { signal });

/** The CPU pool of the profile's size, whose places the processes of this machine share. */
export function machineCpuPool(
  { cpuPool }: Pick<Profile, "cpuPool">,
  memory: MemoryGate,
  env: Environment,
): CpuPool {
  return new CpuPool(cpuPool ?? defaultCpuPoolSize(), memory, machineSlots(env, "cpu"));
}
