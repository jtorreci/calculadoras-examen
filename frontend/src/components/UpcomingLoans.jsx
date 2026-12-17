import React, { useState, useEffect } from 'react';
import { CalendarClock, Clock, Users, XCircle } from 'lucide-react';
import StatusBadge from './StatusBadge';
import Alert from './Alert';
import { api } from '../services/api';
import { formatDate } from '../services/dates';

// Una reserva de la lista pública. «Anular» no anula: manda el enlace al correo de quien la hizo.
function UpcomingRow({ loan }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const send = async () => {
    setBusy(true);
    try {
      const data = await api.requestCancel(loan.id);
      setResult({ kind: 'success', text: data.message });
      setAsking(false);
    } catch (err) {
      setResult({ kind: 'warning', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '0.75rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <strong>{loan.subject}</strong>
            <StatusBadge status={loan.status} label={loan.statusLabel} />
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
            <span>{formatDate(loan.date)}</span>
            <span><Clock size={11} /> {loan.startTime} h ({loan.duration} h)</span>
            <span><Users size={11} /> {loan.quantity} calculadoras</span>
          </div>
        </div>
        {!asking && !result && (
          <button type="button" className="btn btn-sm btn-secondary" style={{ color: 'var(--error)', borderColor: 'rgba(239, 68, 68, 0.2)' }} onClick={() => setAsking(true)}>
            <XCircle size={14} /> Anular
          </button>
        )}
      </div>
      {asking && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.85rem' }}>
          <span>Se enviará un enlace para anularla al correo de quien hizo la reserva. ¿Continuar?</span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn btn-sm btn-secondary" disabled={busy} onClick={() => setAsking(false)}>No</button>
            <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={send}>
              {busy ? 'Enviando...' : 'Sí, enviar enlace'}
            </button>
          </div>
        </div>
      )}
      {result && <Alert kind={result.kind} onClose={() => setResult(null)}>{result.text}</Alert>}
    </div>
  );
}

// Próximas reservas (S8): visibles para cualquiera, sin nombres ni correos.
export default function UpcomingLoans({ refreshKey }) {
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.getUpcoming()
      .then((data) => { if (!cancelled) { setLoans(data.loans); setError(''); } })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [refreshKey]);

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CalendarClock size={18} /> Próximas reservas
        </h3>
        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
          Para anular una, pulsa «Anular»: solo quien la hizo recibe el enlace para hacerlo.
        </span>
      </div>
      <Alert kind="warning">{error}</Alert>
      {loans.length === 0 ? (
        <span style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1rem' }}>
          {loading ? 'Cargando...' : 'No hay reservas próximas.'}
        </span>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {loans.map((loan) => <UpcomingRow key={loan.id} loan={loan} />)}
        </div>
      )}
    </div>
  );
}
