import * as z from "zod";

// The role of the message box button answerMessageBox presses.

export const MessageBoxButtonSchema = z.enum([
    "Abort",
    "Cancel",
    "Ignore",
    "No",
    "OK",
    "Retry",
    "Yes",
]);
export type MessageBoxButton = z.infer<typeof MessageBoxButtonSchema>;


export const CaseActionTypeSchema = z.enum([
    "answerMessageBox",
    "capture",
    "click",
    "contextMenu",
    "hover",
    "include",
    "saveReload",
    "selectItem",
    "selectTab",
    "setValue",
    "wait",
    "waitFor",
]);
export type CaseActionType = z.infer<typeof CaseActionTypeSchema>;

// build: the character is still being created; career: <created> is True.

export const CharacterModeSchema = z.enum([
    "build",
    "career",
]);
export type CharacterMode = z.infer<typeof CharacterModeSchema>;

export const CaseActionSchema = z.object({
    "button": MessageBoxButtonSchema.optional(),
    "control": z.string().optional(),
    "item": z.string().optional(),
    "label": z.string().optional(),
    "milliseconds": z.number().optional(),
    "name": z.string().optional(),
    "optional": z.boolean().optional(),
    "type": CaseActionTypeSchema,
    "value": z.string().optional(),
});
export type CaseAction = z.infer<typeof CaseActionSchema>;

export const CharacterEntrySchema = z.object({
    "actions": z.array(CaseActionSchema).min(1).optional(),
    "mode": CharacterModeSchema,
    "path": z.string(),
    "scenario": z.string().optional(),
});
export type CharacterEntry = z.infer<typeof CharacterEntrySchema>;

export const ParityCasesSchema = z.object({
    "buildActions": z.array(CaseActionSchema),
    "careerActions": z.array(CaseActionSchema),
    "characters": z.array(CharacterEntrySchema).min(1),
    "sequences": z.record(z.string(), z.array(CaseActionSchema)),
    "settleMilliseconds": z.number(),
    "startupDelaySeconds": z.number(),
});
export type ParityCases = z.infer<typeof ParityCasesSchema>;
