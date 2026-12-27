import type { MethodList } from "./method-runs.js";
import { methodName } from "./method-runs.js";

type Listed = MethodList["methods"][number];

/** The library's methods, by whether the original app has them too. */
export type SharedMethods = {
  /** Those the original has, under the library's names, with the numbers the original's notes use. */
  readonly shared: MethodList;
  /** Those that only the library built from the source has, with the library's numbers. */
  readonly added: MethodList;
};

const plainName = ({ type, name }: Listed) => `${type}.${name}`;

function byPlainName(methods: readonly Listed[]): Map<string, Listed[]> {
  const found = new Map<string, Listed[]>();
  for (const item of methods) {
    const name = plainName(item);
    found.set(name, [...(found.get(name) ?? []), item]);
  }
  return found;
}

/**
 * Finds each method of the library in the original: by its name with its parameters, else by its
 * name alone when each side has one such method left, whose parameters then changed their types.
 */
export function sharedMethods(library: MethodList, original: MethodList): SharedMethods {
  const exact = new Map(original.methods.map((item) => [methodName(item), item]));
  const named = new Set(library.methods.map(methodName));
  const left = {
    library: byPlainName(library.methods.filter((item) => !exact.has(methodName(item)))),
    original: byPlainName(original.methods.filter((item) => !named.has(methodName(item)))),
  };
  const shared: Listed[] = [];
  const added: Listed[] = [];
  for (const item of library.methods) {
    const name = plainName(item);
    const only =
      left.library.get(name)?.length === 1 && left.original.get(name)?.length === 1
        ? left.original.get(name)![0]
        : undefined;
    const found = exact.get(methodName(item)) ?? only;
    if (found === undefined) added.push(item);
    else shared.push({ ...item, id: found.id });
  }
  return {
    shared: { ...library, methods: shared },
    added: { ...library, methods: added },
  };
}
