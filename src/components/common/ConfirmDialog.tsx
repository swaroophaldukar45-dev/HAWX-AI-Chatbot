import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import './Modal.css';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  description,
  confirmLabel = 'Delete',
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <div className="hawx-modal-overlay" onClick={onCancel}>
      <div className="hawx-modal-card sm" onClick={(e) => e.stopPropagation()}>
        <div className="hawx-modal-header">
          <h3 className="hawx-modal-title">
            <AlertTriangle size={18} color="var(--danger)" />
            <span>{title}</span>
          </h3>
          <button type="button" className="hawx-modal-close" onClick={onCancel} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="hawx-modal-body">
          <p style={{ margin: 0, color: 'var(--text-secondary)', lineHeight: 1.55, fontSize: '0.92rem' }}>
            {description}
          </p>
        </div>
        <div className="hawx-modal-footer">
          <button type="button" className="hawx-btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="hawx-btn-danger" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
