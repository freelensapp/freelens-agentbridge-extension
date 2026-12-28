import { action, observable } from "mobx";

import type { AskTarget } from "./ask-prompt";

// What goes from a resource menu item to the dialog. The menu item unmounts
// with its menu while the dialog is a sibling in the cluster frame, so they
// share the target through the bundle of that frame. Closing clears it, and
// nothing else is kept here.

const target = observable.box<AskTarget | undefined>(undefined, { deep: false });

export const askDialog = {
  get target(): AskTarget | undefined {
    return target.get();
  },
  open: action((value: AskTarget) => target.set(value)),
  close: action(() => target.set(undefined)),
};
