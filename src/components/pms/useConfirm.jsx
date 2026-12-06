"use client";

import { useCallback, useRef, useState } from "react";
import Modal from "./Modal";
import ConfirmPanel from "./ConfirmPanel";

// "Are you sure?" for a change made straight from a button (owner,
// 2026-12-02: "add double opt in for all mutating actions. Right now,
// posting a food order confirms without a confirmation box"). Every change
// is asked twice: the button asks, the Yes does it.
//
//   const [confirm, confirmDialog] = useConfirm();
//   const post = async () => {
//     if (!(await confirm({ question: "Post this order?", details: [...], confirmLabel: "Yes, post it" }))) return;
//     ...the change...
//   };
//   return <>{...page...}{confirmDialog}</>;
//
// The promise answers true for Yes, false for Back or closing the dialog.
// Over another dialog it sits on top (zIndex 1200, or `zIndex` in the
// options for one above a higher layer such as the shift picker).
export default function useConfirm() {
  const [ask, setAsk] = useState(null);
  const resolver = useRef(null);

  const confirm = useCallback(
    (options) =>
      new Promise((resolve) => {
        resolver.current = resolve;
        setAsk(options);
      }),
    [],
  );

  const answer = (yes) => {
    resolver.current?.(yes);
    resolver.current = null;
    setAsk(null);
  };

  const dialog = ask ? (
    <Modal title={ask.title || "Please confirm"} onClose={() => answer(false)} size="sm" zIndex={ask.zIndex || 1200}>
      <ConfirmPanel
        question={ask.question}
        summary={ask.summary || []}
        details={(ask.details || []).filter(Boolean)}
        confirmLabel={ask.confirmLabel || "Yes, go ahead"}
        busyLabel="Saving..."
        danger={Boolean(ask.danger)}
        busy={false}
        backLabel="Back"
        onBack={() => answer(false)}
        onConfirm={() => answer(true)}
      />
    </Modal>
  ) : null;

  return [confirm, dialog];
}
