import { useI18n } from "../../i18n";
import { ReactNode } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import Button from './Button';

interface ModalDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'wide';
}

export default function ModalDialog({
  isOpen,
  onOpenChange,
  title,
  children,
  footer,
  size = 'md',
}: ModalDialogProps) {
  const { text } = useI18n();
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable
      className="ui-modal-overlay"
    >
      <Modal
        className={`ui-modal ${size === 'wide' ? 'ui-modal--wide' : ''}`.trim()}
      >
        <Dialog className="ui-dialog">
          {({ close }) => (
            <>
              <div className="ui-dialog-header">
                <Heading slot="title" className="ui-dialog-title">
                  {title}
                </Heading>
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={close}
                  aria-label={text("Close dialog")}
                >
                  {text("Close")}</Button>
              </div>
              <div className="ui-dialog-body">{children}</div>
              {footer && <div className="ui-dialog-footer">{footer}</div>}
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
