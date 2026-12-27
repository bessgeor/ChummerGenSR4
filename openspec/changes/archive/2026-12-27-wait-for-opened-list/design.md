# Design

The wait polls every 50 ms, like the other waits of the capture tool, and applies only after the combo box was opened.
Lists, list views and trees hold their items all the time and are still searched once. The combo box is closed again
before the item is selected and when it is not found, as before.
