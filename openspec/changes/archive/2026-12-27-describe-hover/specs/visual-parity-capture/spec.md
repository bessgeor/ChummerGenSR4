## ADDED Requirements

### Requirement: A hover shows a control's tooltip in the next capture
A case action of type `hover` SHALL name a `control`. It SHALL rest the mouse pointer in the middle of that control, for a tree view of its selected node, on the active window until a tooltip with a text shows, for about 5 s at most. It SHALL fail, with the pointer back on its spot on the title bar, when none shows, when the tooltip only repeats the name of the tree's selected node, when the tree has no selected node on screen, and when the mouse does not reach the middle of the control. The next capture SHALL raise the tooltip once more and show it over the window at its place on screen, and the UI tree of that capture SHALL hold the tooltip as a node of the type `ControlType.ToolTip`; that capture SHALL fail when the tooltip does not come back or another window became active. Until then, the check before a capture SHALL expect the pointer on the control. The pointer SHALL go back to its spot before the action that follows that capture, and before any action that changes the app. A hover SHALL NOT count as an action that changes the character.

#### Scenario: Tooltip of a label
- **WHEN** a case hovers a label that has a tooltip and then takes a capture
- **THEN** the capture shows the tooltip and its UI tree holds the tooltip's text

#### Scenario: Control without a tooltip
- **WHEN** a case hovers a control that has no tooltip
- **THEN** the action fails with the kind `no-change`
- **AND** the pointer is back on the title bar

#### Scenario: Name of a tree node that is cut off
- **WHEN** a case hovers a tree whose selected node has no tooltip of its own, and Windows shows the node's name because it is cut off
- **THEN** the action fails with the kind `no-change`
