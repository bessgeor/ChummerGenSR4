import { jobKinds, type JobKind } from "../agents/agent-job.js";

/** The kinds of task: work of several jobs, planned, made and judged together. */
export const taskKinds = ["fix", "goal-step", "discovery", "harness-change"] as const;
export type TaskKind = (typeof taskKinds)[number];

/** What a retro can be about. */
export const retroTopics = [...jobKinds, ...taskKinds] as const;
export type RetroTopic = JobKind | TaskKind;

export const isTaskKind = (topic: string): topic is TaskKind =>
  (taskKinds as readonly string[]).includes(topic);
