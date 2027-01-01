import { useEffect, useRef, type ReactNode } from 'react';

interface PopupProps {
  title: string;
  /** Keeps it open while something is being saved. */
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** A box over the page. Escape closes it, and the page behind can't be reached until then. */
const Popup = ({ title, busy = false, onClose, children }: PopupProps) => {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="m-auto w-[min(92vw,480px)] rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl backdrop:bg-black/50"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
      {children}
    </dialog>
  );
};

export default Popup;
