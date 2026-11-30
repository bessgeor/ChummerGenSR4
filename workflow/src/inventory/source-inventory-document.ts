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
  /** Whether that code calls `MessageBox.Show`. */
  prompts: z.boolean(),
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
});
export type InventoryClass = z.infer<typeof InventoryClassSchema>;

/** `source-inventory.json`: every WinForms class of the compiled source with its controls and event bindings. */
export const SourceInventorySchema = z.strictObject({
  schemaVersion: z.literal(4),
  /** SHA-256 over the lines `path<TAB>SHA-256` of every C# file read (designer, code and the rest of the app's sources), sorted by path. */
  sourceSha256: sha256,
  classes: z.array(InventoryClassSchema),
  totals: z.strictObject({ classes: z.number().int(), controls: z.number().int(), interactions: z.number().int() }),
});
export type SourceInventory = z.infer<typeof SourceInventorySchema>;
