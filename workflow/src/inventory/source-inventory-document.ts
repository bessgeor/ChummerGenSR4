import { z } from "zod";

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

export const InventoryControlSchema = z.strictObject({
  name: z.string().min(1),
  /** The field's declared type as the designer writes it, for example `System.Windows.Forms.Button`. */
  type: z.string().min(1),
  /** The control it is added to, `(self)` for the class itself, or null when nothing contains it (components, menus). */
  parent: z.string().min(1).nullable(),
  /** The designer line of the field declaration. */
  line: z.number().int().positive(),
  text: z.string().nullable(),
  /** The translation key the app's language manager reads. */
  tag: z.string().nullable(),
  /** The context menu its designer assigns to it. */
  contextMenu: z.string().min(1).nullable(),
  /**
   * The name a context menu's window answers with: the `Name` its designer gives it, which need not be the field's name,
   * or empty when the designer creates it in a container, whose site has none; absent for any other control and in an
   * older inventory, which so identifies no menu.
   */
  windowName: z.string().optional(),
  /** The `DialogResult` its designer gives it (`OK`, `Cancel`, …), which closes its dialog when it is clicked; null when none. */
  dialogResult: z.string().min(1).nullable(),
  /** The `DropDownStyle` its designer gives it (`DropDown`, `DropDownList` or `Simple`); null when none. */
  dropDownStyle: z.string().min(1).nullable(),
  /** The WinForms type it is: its declared type, or for a type the app's sources declare, the first base outside them. */
  formsType: z.string().min(1),
  /**
   * For a tree view, the context menus of its class that the class's code file assigns to tree nodes: to the class's only
   * tree view, or to each of them when it has several. Empty for other controls.
   */
  nodeMenus: z.array(z.string().min(1)),
});
export type InventoryControl = z.infer<typeof InventoryControlSchema>;

/**
 * A message box text a binding's code can show, from its `MessageBox.Show` text argument, a parameter followed back to the
 * arguments the reached calls pass: its `+` parts, each a language string, a string literal or a computed part, then
 * whatever the code adds to it with `+=`.
 */
export const InventoryPromptSchema = z.strictObject({
  /** The parts joined with ` + `: a language string by its key, a literal quoted as JSON, a computed part by its source, additions as `…`. */
  id: z.string().min(1),
  /**
   * The English text: language strings from the English language file, literals as written, and `{…}` for each computed
   * part and for the additions; null when the language strings and literals before them hold no letter or digit. A language
   * string's placeholders (`{0}`, …) stand for what the code fills in.
   */
  text: z.string().min(1).nullable(),
  /** The language keys of its parts and its additions, in order. */
  keys: z.array(z.string().min(1)),
  /** Whether the code reaches it only through a call by a name that several classes define, so it may not show it at all. */
  ambiguous: z.boolean(),
});
export type InventoryPrompt = z.infer<typeof InventoryPromptSchema>;

export const InventoryInteractionSchema = z.strictObject({
  /** `<Class>.<target>[.<member>].<Event>`, with `(self)` as the target of the class's own events. */
  id: z.string().min(1),
  /** The control whose event is bound; null for the class's own events. */
  target: z.string().min(1).nullable(),
  /** The part of the control that raises the event, for example `Panel1` of a `SplitContainer`. */
  member: z.string().min(1).nullable(),
  event: z.string().min(1),
  handlerType: z.string().min(1),
  handler: z.string().min(1),
  handlerFile: z.string().min(1),
  handlerLine: z.number().int().positive(),
  designerLine: z.number().int().positive(),
  /** The inventoried form classes created by the code its handler reaches through calls resolved by name. */
  opens: z.array(z.string().min(1)),
  /** The texts of the message boxes that code can show (`MessageBox.Show`), by ID; empty when it shows none. */
  prompts: z.array(InventoryPromptSchema),
  /** The effects of that code that leave the forms under test (file and folder dialogs, processes, printing, network, closing a form). */
  effects: z.array(z.string().min(1)),
  /** Whether the handler closes its own form: it or a method of its class it calls on its instance sets `DialogResult` or calls `Close()`. */
  closes: z.boolean(),
});
export type InventoryInteraction = z.infer<typeof InventoryInteractionSchema>;

export const InventoryClassSchema = z.strictObject({
  name: z.string().min(1),
  namespace: z.string().min(1).nullable(),
  baseType: z.string().min(1),
  designerFile: z.string().min(1),
  codeFile: z.string().min(1),
  /** The `Name` the designer gives the class's instances, which is their automation ID. */
  instanceName: z.string().min(1).nullable(),
  controls: z.array(InventoryControlSchema),
  interactions: z.array(InventoryInteractionSchema),
  /**
   * The inventoried user-control classes it hosts: the types of its designer's fields and the classes its code creates with
   * `new`, sorted; never the class itself.
   */
  hosts: z.array(z.string().min(1)),
  /** The tooltips its code gives its controls and nodes (see `tooltipsIn`); absent in an older inventory. */
  tooltips: z.array(z.string().min(1)).optional(),
});
export type InventoryClass = z.infer<typeof InventoryClassSchema>;

/** `source-inventory.json`: every WinForms class of the compiled source with its controls and event bindings. */
export const SourceInventorySchema = z.strictObject({
  schemaVersion: z.literal(5),
  /** SHA-256 over the lines `path<TAB>SHA-256` of every C# file read (designer, code and the rest of the app's sources), sorted by path. */
  sourceSha256: sha256,
  /** SHA-256 of the English language file the prompts' texts come from, or null when no prompt shows a language string. */
  languageSha256: sha256.nullable(),
  classes: z.array(InventoryClassSchema),
  totals: z.strictObject({ classes: z.number().int(), controls: z.number().int(), interactions: z.number().int() }),
});
export type SourceInventory = z.infer<typeof SourceInventorySchema>;
