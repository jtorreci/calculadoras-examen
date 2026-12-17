import React from 'react';
import { AlertCircle, CheckCircle } from 'lucide-react';
import { formatDate } from '../services/dates';

// available es null cuando el horario elegido no es válido (fuera de horario) o aún se está consultando.
export default function AvailabilityWidget({ date, startTime, duration, available, total }) {
  const known = available !== null && available !== undefined;
  const pct = known && total > 0 ? Math.round((available / total) * 100) : 0;
  
  // Choose color scale based on occupancy
  let strokeColor = 'var(--success)';
  let bgClass = 'var(--success-glow)';
  let textColor = 'var(--success)';
  let statusText = 'Excelente disponibilidad';

  if (!known) {
    strokeColor = 'var(--text-muted)';
    bgClass = 'rgba(255, 255, 255, 0.05)';
    textColor = 'var(--text-secondary)';
    statusText = 'Elige un horario válido';
  } else if (pct < 20) {
    strokeColor = 'var(--error)';
    bgClass = 'var(--error-glow)';
    textColor = 'var(--error)';
    statusText = 'Disponibilidad crítica / Agotado';
  } else if (pct < 60) {
    strokeColor = 'var(--warning)';
    bgClass = 'var(--warning-glow)';
    textColor = 'var(--warning)';
    statusText = 'Disponibilidad moderada';
  }

  // Calculate SVG circular stroke offset
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (pct / 100) * circumference;

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', height: '100%' }}>
      <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '1rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        Disponibilidad en el Horario
      </h3>

      {/* Circular Gauge */}
      <div style={{ position: 'relative', width: '130px', height: '130px', margin: '0 auto 1rem auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width="130" height="130" style={{ transform: 'rotate(-90deg)' }}>
          {/* Background circle */}
          <circle
            cx="65"
            cy="65"
            r={radius}
            fill="transparent"
            stroke="rgba(255, 255, 255, 0.05)"
            strokeWidth="8"
          />
          {/* Active progress circle */}
          <circle
            cx="65"
            cy="65"
            r={radius}
            fill="transparent"
            stroke={strokeColor}
            strokeWidth="8"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset 0.4s ease, stroke 0.4s ease' }}
          />
        </svg>

        {/* Center content */}
        <div style={{ position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <span style={{ fontSize: '2rem', fontWeight: 800, fontFamily: 'var(--font-family-display)', color: '#ffffff', lineHeight: 1 }}>
            {known ? available : '—'}
          </span>
          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
            de {total} libres
          </span>
        </div>
      </div>

      {/* Metadata card */}
      <div style={{
        background: bgClass,
        border: `1px solid rgba(255,255,255,0.05)`,
        borderRadius: '8px',
        padding: '0.5rem 0.8rem',
        fontSize: '0.8rem',
        color: textColor,
        fontWeight: 700,
        display: 'flex',
        alignItems: 'center',
        gap: '0.4rem',
        marginBottom: '1rem',
        justifyContent: 'center',
        width: '100%'
      }}>
        {!known || pct < 20 ? <AlertCircle size={14} /> : <CheckCircle size={14} />}
        {statusText}
      </div>

      <div style={{ width: '100%', fontSize: '0.8rem', color: 'var(--text-secondary)', textAlign: 'left', borderTop: '1px solid var(--border-color)', paddingTop: '0.75rem' }}>
        <p style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
          <span>Fecha seleccionada:</span>
          <strong style={{ color: '#ffffff' }}>{formatDate(date)}</strong>
        </p>
        <p style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
          <span>Hora de inicio:</span>
          <strong style={{ color: '#ffffff' }}>{startTime} h</strong>
        </p>
        <p style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Duración de préstamo:</span>
          <strong style={{ color: '#ffffff' }}>{duration} {duration === 1 ? 'hora' : 'horas'}</strong>
        </p>
      </div>
    </div>
  );
}
