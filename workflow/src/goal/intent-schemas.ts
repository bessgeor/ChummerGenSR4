import { z } from "zod";

/** What only a person can say about a goal, with the answers that a job found possible. */
export const PersonQuestionSchema = z.strictObject({
  question: z.string().min(1),
  /** What the answer changes. */
  why: z.string().min(1),
  /** The recommended answer first. */
  options: z.array(z.string().min(1)).min(2).max(4),
});
export type PersonQuestion = z.infer<typeof PersonQuestionSchema>;

/** What a person said to a question. */
export type PersonAnswer = {
  readonly question: string;
  readonly answer: string;
  readonly date: string;
};

/** The dimensions of GSD Path's research, each the work of one job. */
export const researchDimensions = ["domain", "stack", "pitfalls", "similar"] as const;
export type ResearchDimension = (typeof researchDimensions)[number];

/** The answer of a job whose work lies in the files it wrote. */
export const WrittenSchema = z.strictObject({
  outcome: z.enum(["written", "stuck"]),
  summary: z.string().min(1),
});

/** The most questions a person gets at once. */
export const maximumQuestions = 5;

/** The answer of a job that may need a person first. */
export const AskingSchema = z.strictObject({
  outcome: z.enum(["written", "ask", "stuck"]),
  summary: z.string().min(1),
  questions: z.array(PersonQuestionSchema).max(maximumQuestions),
  /** For each question tagged RESEARCH in the intent, in its order, the dimensions that answer it. */
  research: z.array(z.array(z.enum(researchDimensions)).min(1)),
});
export type Asking = z.infer<typeof AskingSchema>;

export const validateAsking = ({ outcome, questions }: Asking): string[] =>
  (outcome === "ask") === questions.length > 0
    ? []
    : ["questions belong to the outcome ask, which needs at least one"];
