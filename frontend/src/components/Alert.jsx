import React from 'react';

// Aviso con las clases del prototipo (alert-warning, alert-info, alert-success).
export default function Alert({ kind = 'warning', children, onClose, style }) {
  if (!children) return null;
  return (
    <div className={`alert alert-${kind} animate-fade-in`} style={{ padding: '0.65rem 0.8rem', margin: 0, fontSize: '0.85rem', justifyContent: 'space-between', ...style }}>
      <span>{children}</span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 700 }}
          title="Cerrar aviso"
        >
          ×
        </button>
      )}
    </div>
  );
}
