import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ClipboardCheck, CheckCircle2, XCircle, RefreshCw, Clock, Users, Pencil, Ban } from 'lucide-react';
import StatusBadge from './StatusBadge';
import Alert from './Alert';
import { api } from '../services/api';
import { formatDate, formatDateTime } from '../services/dates';

function LoanRow({ loan, children }) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <h4 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>{loan.subject}</h4>
          <StatusBadge status={loan.status} label={loan.statusLabel} />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
          <span>Fecha: <strong>{formatDate(loan.date)}</strong></span>
          <span>•</span>
          <span><Clock size={11} /> <strong>{loan.startTime} h</strong> ({loan.duration} h)</span>
          <span>•</span>
          <span><Users size={11} /> <strong style={{ color: '#ffffff' }}>{loan.quantity} calculadoras</strong></span>
          <span>•</span>
          <span>Profesor: <strong>{loan.teacherName || '—'}</strong> ({loan.teacherEmail})</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
          {loan.confirmedAt && <span>Confirmada: {formatDateTime(loan.confirmedAt)}</span>}
          {loan.decidedAt && <span>Decidida: {formatDateTime(loan.decidedAt)} por {loan.decidedBy}</span>}
          {loan.cancelledBy && <span>Anulada por {loan.cancelledBy}</span>}
        </div>
        {loan.decisionNotes && (
          <div style={{ marginTop: '6px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            <strong>Observaciones:</strong> {loan.decisionNotes}
          </div>
        )}
        {loan.incidentNotes && (
          <div style={{ marginTop: '8px', padding: '0.5rem', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '6px', fontSize: '0.8rem', color: 'var(--error)' }}>
            <strong>Incidencia:</strong> {loan.incidentNotes}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}

function DecisionForm({ loan, onDecide }) {
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [missingReason, setMissingReason] = useState(false);
  const notesRef = useRef(null);

  const decide = async (action) => {
    // Rechazar exige motivo (se envía al profesor): se avisa aquí en vez de dejar el botón sin respuesta.
    if (action === 'reject' && !notes.trim()) {
      setMissingReason(true);
      notesRef.current?.focus();
      return;
    }
    setBusy(true);
    const done = await onDecide(loan, action, notes.trim());
    if (!done) setBusy(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.75rem' }}>
      <textarea
        ref={notesRef}
        className="form-control"
        rows="2"
        placeholder="Observaciones para el profesor (opcionales al aprobar, obligatorias al rechazar)"
        value={notes}
        onChange={(e) => { setNotes(e.target.value); if (e.target.value.trim()) setMissingReason(false); }}
        style={{ fontSize: '0.85rem', ...(missingReason ? { borderColor: 'var(--error)' } : {}) }}
      ></textarea>
      {missingReason && (
        <div role="alert" style={{ fontSize: '0.8rem', color: 'var(--error)' }}>
          Para rechazar, escribe el motivo: se le envía al profesor.
        </div>
      )}
      <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-sm btn-secondary" style={{ color: 'var(--error)', borderColor: 'rgba(239, 68, 68, 0.2)' }} disabled={busy} onClick={() => decide('reject')}>
          <XCircle size={14} /> Rechazar
        </button>
        <button type="button" className="btn btn-sm btn-success" disabled={busy} onClick={() => decide('approve')}>
          <CheckCircle2 size={14} /> Aprobar
        </button>
      </div>
    </div>
  );
}

const EDITABLE = ['pending', 'approved'];

// Gestión: modificar (cantidad, día, hora, duración) o anular sin correo de confirmación (S9, S10).
function StaffActions({ loan, onChange }) {
  const [mode, setMode] = useState(null);   // null | 'edit' | 'cancel'
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({});
  const [notes, setNotes] = useState('');

  const open = (next) => {
    setForm({ date: loan.date, startTime: loan.startTime, duration: loan.duration, quantity: loan.quantity });
    setNotes('');
    setMode(next);
  };
  const field = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));

  const run = async (call, verb) => {
    setBusy(true);
    const done = await onChange(loan, call, verb);
    setBusy(false);
    if (done) setMode(null);
  };

  if (!EDITABLE.includes(loan.status)) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.75rem' }}>
      {mode === null && (
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => open('edit')}>
            <Pencil size={14} /> Modificar
          </button>
          <button type="button" className="btn btn-sm btn-secondary" style={{ color: 'var(--error)', borderColor: 'rgba(239, 68, 68, 0.2)' }} onClick={() => open('cancel')}>
            <Ban size={14} /> Anular
          </button>
        </div>
      )}
      {mode === 'edit' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => api.editLoan(loan.id, { ...form, duration: Number(form.duration), quantity: Number(form.quantity) }), 'modificada');
          }}
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem', alignItems: 'end' }}
        >
          <label className="form-label" style={{ margin: 0 }}>Fecha
            <input type="date" className="form-control" required value={form.date} onChange={field('date')} />
          </label>
          <label className="form-label" style={{ margin: 0 }}>Hora
            <input type="time" className="form-control" step="900" required value={form.startTime} onChange={field('startTime')} />
          </label>
          <label className="form-label" style={{ margin: 0 }}>Duración (h)
            <input type="number" className="form-control" min="1" required value={form.duration} onChange={field('duration')} />
          </label>
          <label className="form-label" style={{ margin: 0 }}>Calculadoras
            <input type="number" className="form-control" min="1" required value={form.quantity} onChange={field('quantity')} />
          </label>
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', gridColumn: '1 / -1' }}>
            <button type="button" className="btn btn-sm btn-secondary" disabled={busy} onClick={() => setMode(null)}>Volver</button>
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>{busy ? 'Guardando...' : 'Guardar cambios'}</button>
          </div>
        </form>
      )}
      {mode === 'cancel' && (
        <>
          <textarea
            className="form-control"
            rows="2"
            placeholder="Motivo para el profesor (opcional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            style={{ fontSize: '0.85rem' }}
          ></textarea>
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.85rem' }}>
            <span>¿Anular esta reserva? Se avisará al profesor.</span>
            <button type="button" className="btn btn-sm btn-secondary" disabled={busy} onClick={() => setMode(null)}>No</button>
            <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => run(() => api.staffCancelLoan(loan.id, notes.trim()), 'anulada')}>
              {busy ? 'Anulando...' : 'Sí, anular'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// Pestaña de aprobación (Dirección): pendientes primero y el resto de los últimos 30 días.
export default function ApprovalDashboard({ onAuthError }) {
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);

  const fail = useCallback((err) => {
    if (err.isAuthError) onAuthError(err);
    else setError(err.message);
  }, [onAuthError]);

  const refreshData = useCallback(() => {
    setLoading(true);
    api.getApprovalList()
      .then((data) => { setLoans(data.loans); setError(''); })
      .catch(fail)
      .finally(() => setLoading(false));
  }, [fail]);

  useEffect(() => { refreshData(); }, [refreshData]);

  // Devuelve true si la decisión se ha guardado.
  const handleDecide = async (loan, action, notes) => {
    setError('');
    setNotice(null);
    try {
      const data = action === 'approve' ? await api.approveLoan(loan.id, notes) : await api.rejectLoan(loan.id, notes);
      const verb = action === 'approve' ? 'aprobada' : 'rechazada';
      setNotice(data.notified === false
        ? { kind: 'warning', text: `Reserva de ${loan.subject} ${verb}, pero no se ha podido enviar el correo al profesor (${loan.teacherEmail}). Avísale por otra vía.` }
        : { kind: 'success', text: `Reserva de ${loan.subject} ${verb}. Se ha avisado al profesor por correo.` });
      setLoans((current) => current.map((l) => (l.id === data.loan.id ? data.loan : l)));
      return true;
    } catch (err) {
      fail(err);
      return false;
    }
  };

  // Modificar o anular desde gestión: devuelve true si se ha guardado.
  const handleChange = async (loan, call, verb) => {
    setError('');
    setNotice(null);
    try {
      const data = await call();
      setNotice(data.notified === false
        ? { kind: 'warning', text: `Reserva de ${loan.subject} ${verb}, pero no se ha podido enviar el correo al profesor (${loan.teacherEmail}). Avísale por otra vía.` }
        : { kind: 'success', text: `Reserva de ${loan.subject} ${verb}. Se ha avisado al profesor por correo.` });
      setLoans((current) => current.map((l) => (l.id === data.loan.id ? data.loan : l)));
      return true;
    } catch (err) {
      fail(err);
      return false;
    }
  };

  const byDate = (a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime);
  const pending = loans.filter((l) => l.status === 'pending').sort(byDate);
  const others = loans.filter((l) => l.status !== 'pending').sort(byDate);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }} className="animate-fade-in">

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid var(--warning)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Pendientes de Aprobación</span>
            <h4 style={{ fontSize: '1.8rem', fontWeight: 800, margin: 0 }}>{pending.length}</h4>
          </div>
          <ClipboardCheck size={28} color="var(--warning)" style={{ opacity: 0.3 }} />
        </div>
        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid var(--primary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Aprobadas (sin entregar)</span>
            <h4 style={{ fontSize: '1.8rem', fontWeight: 800, margin: 0 }}>{loans.filter((l) => l.status === 'approved').length}</h4>
          </div>
          <CheckCircle2 size={28} color="var(--primary)" style={{ opacity: 0.3 }} />
        </div>
      </div>

      <Alert kind="warning" onClose={() => setError('')}>{error}</Alert>
      {notice && <Alert kind={notice.kind} onClose={() => setNotice(null)}>{notice.text}</Alert>}

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem' }}>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Reservas Pendientes de Aprobación</h3>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              Confirmadas por el profesor. Al aprobar o rechazar se le avisa por correo.
            </span>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={refreshData} title="Refrescar lista">
            <RefreshCw size={12} />
          </button>
        </div>

        {pending.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2rem 1rem', background: 'rgba(255,255,255,0.01)', border: '1px dashed var(--border-color)', borderRadius: '10px' }}>
            <span style={{ color: 'var(--text-muted)' }}>{loading ? 'Cargando...' : 'No hay reservas pendientes de aprobación.'}</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {pending.map((loan) => (
              <LoanRow key={loan.id} loan={loan}>
                <DecisionForm loan={loan} onDecide={handleDecide} />
                <StaffActions loan={loan} onChange={handleChange} />
              </LoanRow>
            ))}
          </div>
        )}
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Resto de Reservas (últimos 30 días y futuras)</h3>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            Encontradas: <strong>{others.length} reservas</strong>
          </span>
        </div>
        {others.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2rem 1rem', background: 'rgba(255,255,255,0.01)', border: '1px dashed var(--border-color)', borderRadius: '10px' }}>
            <span style={{ color: 'var(--text-muted)' }}>{loading ? 'Cargando...' : 'No hay más reservas.'}</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {others.map((loan) => (
              <LoanRow key={loan.id} loan={loan}>
                <StaffActions loan={loan} onChange={handleChange} />
              </LoanRow>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
