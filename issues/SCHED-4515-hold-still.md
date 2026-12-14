---
id: SCHED-4515
title: The list holds still; new incidents come in from an "N new" bar
status: done
plan: R1, R2
---

Found in the step-1 recording (00:19): a new incident landed at the top while on-call's pointer rested on
INC-7169's Ack. The list moved down one row in the same frame, and the click acked INC-7910.

Product's decision: "The list holds still while it is on screen; a "N new" bar brings new incidents in on
click. Ack stays on the row."

- Rows on screen never move or disappear on a refresh.
- New incidents are counted on a bar (`data-testid="new-bar"`) above the list. A click puts them in at the
  top, newest first. The bar's slot keeps its height when hidden, so showing it never moves the list.
- Ack stays the row's own button (`data-testid="ack"`).

Acceptance: with the pointer on a row's Ack while incidents arrive, the click acks that row; the bar
shows the count, and a click brings the new incidents to the top.
