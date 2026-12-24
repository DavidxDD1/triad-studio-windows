import { t } from "../../i18n";
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { IconButton } from './IconButton';
import { Icon } from './Icons';
import './primitives.css';

export interface ModalProps { open: boolean; onClose: () => void; title: ReactNode; description?: string; children?: ReactNode; footer?: ReactNode; closeOnBackdrop?: boolean; initialFocusRef?: RefObject<HTMLElement | null>; className?: string }
/** Native modal dialog provides top-layer rendering, inert background and focus containment. */
export function Modal({ open, onClose, title, description, children, footer, closeOnBackdrop = true, initialFocusRef, className = '' }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    initialFocusRef?.current?.focus();
    return () => { dialog.close(); if (previous?.isConnected) previous.focus(); };
  }, [open, initialFocusRef]);
  return <dialog ref={dialogRef} className={`s-ui s-modal ${className}`} aria-labelledby={`${id}-title`} aria-describedby={description ? `${id}-description` : undefined} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => {
    if (closeOnBackdrop && event.target === event.currentTarget) {
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
    }
  }}>
    <header className="s-modal-header"><h2 className="s-h2" id={`${id}-title`}>{title}</h2><IconButton label={t("关闭")} onClick={onClose}><Icon name="close" /></IconButton></header>
    <div className="s-modal-body s-stack">{description && <p className="s-small s-muted" id={`${id}-description`}>{description}</p>}{children}</div>
    {footer && <footer className="s-modal-footer">{footer}</footer>}
  </dialog>;
}
