import React from 'react';

// Clase visual de cada estado de la API; el texto es siempre el statusLabel del servidor.
const BADGE_CLASS = {
  unconfirmed: 'badge-returned',
  pending: 'badge-pending',
  approved: 'badge-approved',
  delivered: 'badge-delivered',
  returned: 'badge-returned',
  rejected: 'badge-incident',
  cancelled: 'badge-incident',
};

export default function StatusBadge({ status, label }) {
  return <span className={`badge ${BADGE_CLASS[status] || 'badge-returned'}`}>{label || status}</span>;
}
