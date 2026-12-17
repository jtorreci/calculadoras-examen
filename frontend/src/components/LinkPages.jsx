import React, { useState, useEffect } from 'react';
import { CheckCircle2, ClipboardCheck, KeyRound, XCircle, ArrowLeft } from 'lucide-react';
import LoanSummary from './LoanSummary';
import Alert from './Alert';
import { api } from '../services/api';

// Páginas a las que llevan los enlaces de los correos (?confirmar=, ?reserva=, ?acceso=).
// Abrir el enlace nunca cambia nada: los antivirus del correo abren los enlaces. Siempre hace falta un clic.

function LinkCard({ icon, title, intro, children, onBack }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '1rem 0' }} className="animate-fade-in">
      <div className="card" style={{ maxWidth: '560px', width: '100%', padding: '2rem', background: 'var(--bg-card)', boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginBottom: '1.5rem' }}>
          <div style={{ background: 'rgba(59, 130, 246, 0.08)', padding: '0.85rem', borderRadius: '50%', color: 'var(--primary)', marginBottom: '0.85rem', border: '1px solid rgba(59, 130, 246, 0.2)' }}>
            {icon}
          </div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 800 }}>{title}</h2>
          {intro && <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.4rem' }}>{intro}</p>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {children}
        </div>
        {onBack && (
          <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: '1.5rem' }} onClick={onBack}>
            <ArrowLeft size={14} /> Ir a la página de reservas
          </button>
        )}
      </div>
    </div>
  );
}

// Carga una reserva con un token del enlace.
function useLoanFromLink(load, token) {
  const [loan, setLoan] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    load(token)
      .then((data) => { if (!cancelled) { setLoan(data.loan); setError(''); } })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [load, token]);

  return { loan, setLoan, error, setError, loading };
}

export function ConfirmLoanPage({ token, confirmHours, onShowManage, onBack }) {
  const { loan, setLoan, error, setError, loading } = useLoanFromLink(api.getLoanToConfirm, token);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);

  const handleConfirm = async () => {
    setSubmitting(true);
    setError('');
    try {
      const data = await api.confirmLoan(token);
      setLoan(data.loan);
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const alreadyDone = loan && loan.status !== 'unconfirmed';

  return (
    <LinkCard
      icon={<ClipboardCheck size={32} />}
      title="Confirmar Reserva"
      intro={`Comprueba los datos y pulsa «Confirmar reserva». El enlace caduca ${confirmHours} horas después de hacer la solicitud.`}
      onBack={onBack}
    >
      {loading && <span style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Cargando la reserva...</span>}
      {loan && <LoanSummary loan={loan} />}
      <Alert kind="warning">{error}</Alert>

      {result && (
        <Alert kind="success">
          {result.changed
            ? 'Reserva confirmada. Ahora la revisará Dirección y recibirás un correo con su decisión.'
            : 'Esta reserva ya estaba confirmada; no se ha cambiado nada.'}
        </Alert>
      )}

      {loan && !result && !alreadyDone && (
        <button type="button" className="btn btn-primary" style={{ width: '100%', padding: '0.8rem' }} onClick={handleConfirm} disabled={submitting}>
          <CheckCircle2 size={16} /> {submitting ? 'Confirmando...' : 'Confirmar reserva'}
        </button>
      )}

      {loan && !result && alreadyDone && (
        <Alert kind="info">Esta reserva ya está confirmada: estado «{loan.statusLabel}».</Alert>
      )}

      {result && result.manageToken && (
        <button type="button" className="btn btn-secondary" onClick={() => onShowManage(result.manageToken)}>
          Ver o cancelar mi reserva
        </button>
      )}
    </LinkCard>
  );
}

export function ManageLoanPage({ token, onBack }) {
  const { loan, setLoan, error, setError, loading } = useLoanFromLink(api.getManagedLoan, token);
  const [askingCancel, setAskingCancel] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  const handleCancel = async () => {
    setSubmitting(true);
    setError('');
    try {
      const data = await api.cancelLoan(token);
      setLoan(data.loan);
      setMessage(data.changed ? 'Reserva cancelada.' : 'La reserva ya estaba cancelada.');
      setAskingCancel(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LinkCard
      icon={<ClipboardCheck size={32} />}
      title="Mi Reserva"
      intro="Estado de tu reserva de calculadoras. Guarda el correo con este enlace para volver a consultarla."
      onBack={onBack}
    >
      {loading && <span style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Cargando la reserva...</span>}
      {loan && <LoanSummary loan={loan} />}
      <Alert kind="warning">{error}</Alert>
      <Alert kind="success">{message}</Alert>

      {loan && loan.cancellable && !askingCancel && (
        <button type="button" className="btn btn-secondary" style={{ color: 'var(--error)', borderColor: 'rgba(239, 68, 68, 0.3)' }} onClick={() => setAskingCancel(true)}>
          <XCircle size={16} /> Cancelar reserva
        </button>
      )}

      {loan && loan.cancellable && askingCancel && (
        <div style={{ padding: '0.85rem', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--error)', fontWeight: 600 }}>
            ¿Seguro que quieres cancelar esta reserva? No se puede deshacer.
          </span>
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAskingCancel(false)} disabled={submitting}>
              No, mantenerla
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={handleCancel} disabled={submitting}>
              {submitting ? 'Cancelando...' : 'Sí, cancelar reserva'}
            </button>
          </div>
        </div>
      )}
    </LinkCard>
  );
}

export function StaffEnterPage({ accessKey, onEntered, onBack }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleEnter = async () => {
    setSubmitting(true);
    setError('');
    try {
      const session = await api.enterStaff(accessKey);
      onEntered(session);
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <LinkCard
      icon={<KeyRound size={32} />}
      title="Acceso del Personal"
      intro="Pulsa «Entrar» para iniciar sesión con tu correo. El enlace solo sirve una vez y caduca a los pocos minutos."
      onBack={onBack}
    >
      <Alert kind="warning">{error}</Alert>
      <button type="button" className="btn btn-primary" style={{ width: '100%', padding: '0.8rem' }} onClick={handleEnter} disabled={submitting}>
        {submitting ? 'Entrando...' : 'Entrar'}
      </button>
    </LinkCard>
  );
}
