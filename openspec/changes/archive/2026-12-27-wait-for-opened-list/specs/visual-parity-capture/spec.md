## MODIFIED Requirements

### Requirement: Actions edit values, press buttons and select items
A case action of type `setValue` SHALL name a `control` and a `value`, `click` a `control`, and `selectItem` a `control` and an `item`; the loader SHALL fail when an action lacks a field its type requires or has one it does not take. The control SHALL be the first element of the active window whose UI Automation ID is the control name and that is on screen and enabled; none SHALL fail the action naming the control and the window. `setValue` SHALL set the control's text (that of an edit box of several lines by replacing all of it as typing would, so that the app is told), or, for a control that is not an edit box such as a numeric up-down, the text of its first child window that is one, then move focus out of the control with Tab, and SHALL fail when the control held the value before or does not hold exactly the value afterwards. `click` SHALL invoke a button, toggle a check box or select a radio button, and SHALL fail for a control that supports none of these. `selectItem` SHALL select the item whose name is `item` among the control's descendants, looking for up to 2 s in a combo box it had to open, and SHALL fail when there is no such item, when it was already selected or when it is not selected afterwards. None of these actions SHALL move the pointer.

#### Scenario: Value typed into a text box
- **WHEN** a case performs `setValue` with control `txtCharacterName` and value `Diego Parity`
- **THEN** the text box holds `Diego Parity` and the action is `performed`

#### Scenario: Value already present
- **WHEN** `setValue` names a value the control already holds
- **THEN** the action is `failed` with a reason saying the value did not change
- **AND** the rest of the side is `not-run`

#### Scenario: Clamped number
- **WHEN** `setValue` gives a numeric up-down a value above its maximum
- **THEN** the action is `failed` with the value the control holds

#### Scenario: Unknown control
- **WHEN** `click` names a control that the active window does not show
- **THEN** the action is `failed` naming the control and the window

#### Scenario: Field of another action type
- **WHEN** a `click` action has an `item`
- **THEN** loading fails naming the action

#### Scenario: A radio button
- **WHEN** `click` names a radio button that is not selected
- **THEN** it is selected afterwards and the action is `performed`

#### Scenario: Text box of several lines
- **WHEN** a case performs `setValue` on a text box of several lines that can be edited
- **THEN** the box holds the value and the app gets its text change event
