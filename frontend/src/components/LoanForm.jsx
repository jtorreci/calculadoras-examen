import React, { useState } from 'react';
import { Calendar, Clock, BookOpen, Layers, Mail, User, Check } from 'lucide-react';
import { formatDate, quarterHours, toMinutes } from '../services/dates';

// Formulario de reserva. Las comprobaciones de aquí son solo una ayuda: el servidor decide.
export default function LoanForm({ settings, activeDate, setActiveDate, activeStartTime, setActiveStartTime, activeDuration, setActiveDuration, availableInSlot, onSubmit }) {
  const { openingHour, closingHour, maxDuration, confirmHours, emailDomains } = settings;

  const [subject, setSubject] = useState('');
  const [quantity, setQuantity] = useState(15);
  const [teacherName, setTeacherName] = useState('');
  const [teacherEmail, setTeacherEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');
  const [createdLoan, setCreatedLoan] = useState(null);

  const domainsText = emailDomains.map(d => `@${d}`).join(', ');
  const endMinutes = toMinutes(activeStartTime) + activeDuration * 60;

  // Avisos en el navegador (el servidor vuelve a comprobarlo todo)
  let hint = '';
  const emailLower = teacherEmail.trim().toLowerCase();
  if (endMinutes > closingHour * 60) {
    hint = `El préstamo debe terminar como muy tarde a las ${closingHour}:00.`;
  } else if (!quantity || quantity <= 0) {
    hint = 'La cantidad debe ser mayor que 0.';
  } else if (availableInSlot !== null && availableInSlot !== undefined && quantity > availableInSlot) {
    hint = `Solo quedan ${availableInSlot} calculadoras libres en ese horario.`;
  } else if (emailLower && !emailDomains.some(d => emailLower.endsWith(`@${d}`))) {
    hint = `Debes usar tu correo institucional (${domainsText}).`;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (hint || submitting) return;
    setSubmitting(true);
    setServerError('');
    try {
      const data = await onSubmit({
        subject: subject.trim(),
        date: activeDate,
        startTime: activeStartTime,
        duration: Number(activeDuration),
        quantity: Number(quantity),
        teacherName: teacherName.trim(),
        teacherEmail: emailLower,
      });
      setCreatedLoan(data.loan);
      setSubject('');
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const durations = Array.from({ length: maxDuration }, (_, i) => i + 1);

  return (
    <div className="card" style={{ height: '100%' }}>
      <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <Calendar size={18} color="var(--primary)" />
        Nueva Solicitud de Préstamo
      </h3>

      {createdLoan ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '1rem 0', animation: 'fadeIn 0.3s ease' }}>
          <div style={{ background: 'var(--success-glow)', border: '2px solid var(--success)', borderRadius: '50%', padding: '1rem', marginBottom: '1rem', color: 'var(--success)' }}>
            <Mail size={32} />
          </div>
          <h4 style={{ color: 'var(--success)', marginBottom: '0.5rem' }}>Revisa tu correo para confirmar la reserva</h4>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: '560px' }}>
            Hemos enviado un enlace a <strong style={{ color: '#ffffff' }}>{createdLoan.teacherEmail}</strong>.
            Ábrelo y pulsa «Confirmar reserva» en las próximas <strong style={{ color: '#ffffff' }}>{confirmHours} horas</strong>.
          </p>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', maxWidth: '560px', marginTop: '0.5rem' }}>
            Hasta que la confirmes, la reserva no aparta ninguna calculadora. Después la revisará Dirección y recibirás un correo con su decisión.
          </p>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.75rem' }}>
            {createdLoan.subject} • {formatDate(createdLoan.date)} • {createdLoan.startTime} h ({createdLoan.duration} h) • {createdLoan.quantity} calculadoras
          </div>
          <button type="button" className="btn btn-secondary" style={{ marginTop: '1.25rem' }} onClick={() => setCreatedLoan(null)}>
            <Check size={14} /> Hacer otra reserva
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>

            {/* COLUMNA 1: Asignatura y profesor */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Asignatura</label>
                <div style={{ position: 'relative' }}>
                  <BookOpen size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '13px' }} />
                  <input type="text" className="form-control" style={{ paddingLeft: '38px' }} placeholder="Ej. Programación I" required maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} />
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Profesor Responsable</label>
                <div style={{ position: 'relative' }}>
                  <User size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '13px' }} />
                  <input type="text" className="form-control" style={{ paddingLeft: '38px' }} placeholder="Nombre y apellidos" required maxLength={200} value={teacherName} onChange={(e) => setTeacherName(e.target.value)} />
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Correo Institucional</label>
                <div style={{ position: 'relative' }}>
                  <Mail size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '13px' }} />
                  <input type="email" className="form-control" style={{ paddingLeft: '38px' }} placeholder={`nombre.apellido@${emailDomains[0] || 'unex.es'}`} required value={teacherEmail} onChange={(e) => setTeacherEmail(e.target.value)} />
                </div>
              </div>
            </div>

            {/* COLUMNA 2: Fecha y hora */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Fecha del Examen</span>
                  <span style={{ fontSize: '0.65rem', textTransform: 'none', color: 'var(--primary)', fontWeight: 500 }}>
                    (o haz clic en el calendario)
                  </span>
                </label>
                <div style={{ position: 'relative' }}>
                  <Calendar size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '13px' }} />
                  <input type="date" className="form-control" style={{ paddingLeft: '38px', cursor: 'pointer' }} required value={activeDate} onChange={(e) => e.target.value && setActiveDate(e.target.value)} />
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Hora de Inicio</label>
                <div style={{ position: 'relative' }}>
                  <Clock size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '13px' }} />
                  <select className="form-control" style={{ paddingLeft: '38px' }} value={activeStartTime} onChange={(e) => setActiveStartTime(e.target.value)}>
                    {quarterHours(openingHour, closingHour).map(time => (
                      <option key={time} value={time}>{time} h</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* COLUMNA 3: Duración y cantidad */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Duración</label>
                <div style={{ position: 'relative' }}>
                  <Clock size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '13px' }} />
                  <select className="form-control" style={{ paddingLeft: '38px' }} value={activeDuration} onChange={(e) => setActiveDuration(Number(e.target.value))}>
                    {durations.map(h => (
                      <option key={h} value={h}>{h} {h === 1 ? 'hora' : 'horas'}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Calculadoras Necesarias</label>
                <div style={{ position: 'relative' }}>
                  <Layers size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '13px' }} />
                  <input type="number" className="form-control" style={{ paddingLeft: '38px' }} min="1" required value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
                </div>
              </div>
            </div>
          </div>

          {/* Avisos */}
          {serverError ? (
            <div className="alert alert-warning animate-fade-in" style={{ padding: '0.65rem 0.8rem', margin: 0, fontSize: '0.8rem' }}>
              <span style={{ fontWeight: 600 }}>⚠️ {serverError}</span>
            </div>
          ) : hint ? (
            <div className="alert alert-warning animate-fade-in" style={{ padding: '0.65rem 0.8rem', margin: 0, fontSize: '0.8rem' }}>
              <span style={{ fontWeight: 600 }}>⚠️ {hint}</span>
            </div>
          ) : availableInSlot !== null && availableInSlot !== undefined ? (
            <div className="alert alert-success animate-fade-in" style={{ padding: '0.5rem 0.8rem', margin: 0, fontSize: '0.8rem' }}>
              <span>✅ ¡Horario disponible! Quedan {availableInSlot} calculadoras libres en ese horario.</span>
            </div>
          ) : null}

          {/* Pie: aviso de confirmación y botón */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem', marginTop: '0.5rem' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', background: 'rgba(255,255,255,0.02)', padding: '0.5rem 0.75rem', borderRadius: '6px', border: '1px dashed var(--border-color)', maxWidth: '620px' }}>
              📧 Recibirás un correo con un enlace para confirmar la reserva (válido {confirmHours} horas). Solo se admiten correos {domainsText}.
            </div>

            <button type="submit" className="btn btn-primary" style={{ minWidth: '200px', padding: '0.75rem 1.5rem' }} disabled={!!hint || submitting}>
              {submitting ? 'Enviando...' : 'Solicitar Préstamo'}
            </button>
          </div>

        </form>
      )}
    </div>
  );
}
