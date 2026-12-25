import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './IconButton';

export function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  return (
    <dialog className="sheet" ref={dialogRef} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="sheet-inner">
        <div className="sheet-handle" aria-hidden="true" />
        <div className="sheet-heading"><h2 id={titleId}>{title}</h2><IconButton label="Close" variant="quiet" onClick={onClose}><X size={22} aria-hidden="true" /></IconButton></div>
        {children}
      </div>
    </dialog>
  );
}
