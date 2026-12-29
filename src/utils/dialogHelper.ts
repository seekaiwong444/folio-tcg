import { useEffect, type RefObject } from 'react';

/**
 * Synchronizes a native <dialog> element with React open state using showModal()
 * and adds the Modern Web Guidance pointerdown/pointerup fallback for `closedby="any"`
 * in browsers (e.g., Safari) without native `closedBy` support.
 */
export function useNativeModalDialog(
  dialogRef: RefObject<HTMLDialogElement | null>,
  open: boolean,
  onClose: () => void,
  lightDismiss = true
): void {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [dialogRef, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    // Light-dismiss fallback when native `closedBy` is unsupported
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const needsFallback =
      lightDismiss &&
      typeof HTMLDialogElement !== 'undefined' &&
      !('closedBy' in HTMLDialogElement.prototype);

    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    if (needsFallback) {
      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (needsFallback) {
        dialog.removeEventListener('pointerdown', handlePointerDown);
        dialog.removeEventListener('pointerup', handlePointerUp);
      }
    };
  }, [dialogRef, onClose, lightDismiss]);
}

/**
 * Triggers a directional View Transition when supported, falling back cleanly otherwise.
 */
export function runDirectionalTransition(
  updateDom: () => void,
  direction: 'forward' | 'backward'
): void {
  const doc = document as Document & {
    startViewTransition?: (opts: { update: () => void; types?: string[] }) => unknown;
  };
  if (typeof doc.startViewTransition === 'function') {
    try {
      doc.startViewTransition({ update: updateDom, types: [direction] });
      return;
    } catch {
      // Fallback if types option unsupported
    }
  }
  updateDom();
}
