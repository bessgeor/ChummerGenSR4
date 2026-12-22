# Design

## Decisions

- **Hide the cues rather than show them.** A capture run starts with none, and hidden ones need no focus. The window that showed them is painted anew as a whole, since a button does not erase the focus rectangle it has drawn. A window that shows none is not touched.
- **After the last activation.** Bringing a window to the foreground presses a key, which can show the cues again.
- **Only the picture of a picker changes.** The native control is set to 23 November 2010, 15:45 for the capture and set back afterwards. It tells the app nothing when it is set from outside, so the app keeps its value and no change event runs. In the fixed time a day, a month, and a 12 and a 24 hour clock look different, so another format stays visible.
- **The current time is a time since the app started.** A picker with an older or later time shows something the app chose, and a wrong one must stay visible as a difference.
- **First still, then the text cursor.** The cursor is visible for half a second only, so the capture is a picture of its own right after it appears.
- **Two equal pictures** instead of a longer fixed wait: it is as short as the window allows, and a window that never rests is captured after 3 s as it is.

## Risks

- A fault in which control draws its focus rectangle is no longer seen. Which control has the focus still shows in text boxes, by their text cursor.
- A lost or moved access key is no longer seen in dialogs that opened after a key press; in others it never was.
- A window that showed the cues is painted anew, which also removes what the app forgot to paint.
- The current time in other controls, such as an entry of a list, still differs.
