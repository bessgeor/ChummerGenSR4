/**
 * Where an absolute path of a machine starts: a drive (`E:\`), a share (`\\host`), or a drive or home folder as
 * Git Bash, WSL or Linux name it. The rest may have spaces and commas in its folders, but not in its last part: too much is
 * taken away sooner than too little.
 */
const absolutePath = /(?:(?<![A-Za-z])[A-Za-z]:[\\/]|\\\\(?=[^\s\\])|(?<![\w.:/])\/(?:mnt\/)?[A-Za-z]\/|(?<![\w.:/])\/(?:home|Users|tmp|root|var)\/)(?:[^\\/\r\n"'`<>|:*?]+[\\/]+)*[^\s\\/"'`<>|:*?),;]*/g;

/** Text without the machine's absolute paths. */
export function withoutPaths(text: string): string {
  return text.replace(absolutePath, "<path>");
}

/** A JSON value whose texts are without the machine's absolute paths. */
export function valueWithoutPaths<T>(value: T): T {
  if (typeof value === "string") return withoutPaths(value) as T;
  if (Array.isArray(value)) return value.map(valueWithoutPaths) as T;
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, valueWithoutPaths(item)])) as T;
}
