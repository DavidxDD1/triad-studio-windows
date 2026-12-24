import { Modal, type ModalProps } from './Modal';

export interface DrawerProps extends ModalProps { side?: 'left' | 'right' }
export function Drawer({ side = 'right', className = '', ...props }: DrawerProps) {
  return <Modal {...props} className={`s-drawer s-drawer--${side} ${className}`} />;
}
