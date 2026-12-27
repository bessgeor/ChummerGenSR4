import { jobKinds, type JobKind } from "../agents/agent-job.js";

/** The kinds of task: work of several jobs, planned, made and judged together. */
export const taskKinds = ["fix", "goal-step", "discovery", "harness-change"] as const;
export type TaskKind = (typeof taskKinds)[number];

/** What looks back after a number of runs or tasks. */
export const retroTopics = [...jobKinds, ...taskKinds] as const;
export type RetroTopic = JobKind | TaskKind;

/** The whole way to one goal, which looks back once it ended. */
export type GoalTopic = `goal:${string}`;
export const goalTopic = (goal: string): GoalTopic => `goal:${goal}`;
/** The goal a topic is about, or null. */
export const goalOf = (topic: string): string | null =>
  topic.startsWith("goal:") ? topic.slice("goal:".length) : null;

/** What a retro can be about. */
export type RetroSubject = RetroTopic | GoalTopic;

/** Whether a retro looks at whole tasks, and not at single runs. */
export const looksAtTasks = (topic: RetroSubject): boolean =>
  isTaskKind(topic) || goalOf(topic) !== null;

export const isTaskKind = (topic: string): topic is TaskKind =>
  (taskKinds as readonly string[]).includes(topic);
