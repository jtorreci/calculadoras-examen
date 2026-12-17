import React from 'react';
import StatusBadge from './StatusBadge';
import { formatDate } from '../services/dates';

// Ficha de una reserva (la del propio profesor o, en las pestañas del personal, cualquiera).
export default function LoanSummary({ loan, children }) {
  const row = (label, value) => (
    <p style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', marginBottom: '0.35rem' }}>
      <span>{label}</span>
      <strong style={{ color: '#ffffff', textAlign: 'right' }}>{value}</strong>
    </p>
  );

  return (
    <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
        <h4 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: '#ffffff' }}>{loan.subject}</h4>
        <StatusBadge status={loan.status} label={loan.statusLabel} />
      </div>
      {row('Fecha:', formatDate(loan.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}
      {row('Hora de inicio:', `${loan.startTime} h`)}
      {row('Duración:', `${loan.duration} ${loan.duration === 1 ? 'hora' : 'horas'}`)}
      {row('Calculadoras:', loan.quantity)}
      {row('Profesor:', loan.teacherName || '—')}
      {row('Correo:', loan.teacherEmail)}
      {loan.decisionNotes && (
        <div style={{ marginTop: '0.5rem', padding: '0.5rem', background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.2)', borderRadius: '6px' }}>
          <strong>Observaciones de Dirección:</strong> {loan.decisionNotes}
        </div>
      )}
      {children}
    </div>
  );
}
