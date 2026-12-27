/**
 * Git changes no line end, as in the harness's own commands (`branch-git.ts`): what lands has to be
 * byte for byte what was reviewed.
 */
const gitSettings: readonly (readonly [string, string])[] = [
  ["core.autocrlf", "false"],
  ["core.safecrlf", "false"],
  ["core.eol", "lf"],
  ["core.attributesFile", "/dev/null"],
];
/** The variables that give git these settings. */
export const gitVariables = {
  GIT_ATTR_NOSYSTEM: "1",
  GIT_CONFIG_COUNT: String(gitSettings.length),
  ...Object.fromEntries(
    gitSettings.flatMap(([key, value], index) => [
      [`GIT_CONFIG_KEY_${index}`, key],
      [`GIT_CONFIG_VALUE_${index}`, value],
    ]),
  ),
};
