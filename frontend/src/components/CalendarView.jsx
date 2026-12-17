import React, { useState, useEffect } from 'react';
import { Calendar as CalendarIcon, Clock, Users, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDate, parseIsoDate, toIsoDate, todayIso } from '../services/dates';

// Calendario de la pestaña de reserva. Solo muestra disponibilidad agregada: nunca nombres ni correos
// de otras reservas (supuesto recogido en el documento de la funcionalidad).
export default function CalendarView({ activeDate, setActiveDate, activeStartTime, setActiveStartTime, timeline, total, loading }) {
  // Mes que se muestra en la cuadrícula (por defecto, el del día activo)
  const [gridMonth, setGridMonth] = useState(parseIsoDate(activeDate));

  useEffect(() => {
    setGridMonth(parseIsoDate(activeDate));
  }, [activeDate]);

  const handlePrevMonth = () => setGridMonth(new Date(gridMonth.getFullYear(), gridMonth.getMonth() - 1, 1));
  const handleNextMonth = () => setGridMonth(new Date(gridMonth.getFullYear(), gridMonth.getMonth() + 1, 1));

  const today = todayIso();

  const getMonthGridDays = () => {
    const year = gridMonth.getFullYear();
    const month = gridMonth.getMonth();
    let startDayOfWeek = new Date(year, month, 1).getDay();
    startDayOfWeek = startDayOfWeek === 0 ? 6 : startDayOfWeek - 1;
    const totalDays = new Date(year, month + 1, 0).getDate();

    const days = [];
    for (let i = 0; i < startDayOfWeek; i++) {
      days.push({ isPadding: true, key: `pad-${i}` });
    }
    for (let dayNum = 1; dayNum <= totalDays; dayNum++) {
      const iso = toIsoDate(new Date(year, month, dayNum));
      days.push({ isPadding: false, iso, num: dayNum, isPast: iso < today, key: iso });
    }
    return days;
  };

  const monthGridDays = getMonthGridDays();
  const monthName = gridMonth.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  const weekdaysLabel = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
  const activeHour = activeStartTime.split(':')[0];
  const columns = Math.max(1, timeline.length);

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '0.85rem 1rem' }}>

      {/* Cabecera */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <h3 style={{ fontSize: '1.05rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <CalendarIcon size={15} color="var(--primary)" />
          Calendario de Disponibilidad
        </h3>
        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
          Día activo: <strong style={{ color: '#ffffff' }}>{formatDate(activeDate)}</strong>
        </div>
      </div>

      <div className="calendar-split-container" style={{ display: 'flex', flexDirection: 'row', gap: '1rem', flexWrap: 'wrap' }}>

        {/* COLUMNA IZQUIERDA: MES Y CARGA POR HORAS */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', width: '270px', flexShrink: 0 }}>

          <div style={{ background: 'rgba(0,0,0,0.15)', padding: '0.5rem 0.6rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
              <button type="button" onClick={handlePrevMonth} className="btn btn-secondary btn-sm" style={{ padding: '0.15rem 0.35rem', borderRadius: '4px' }} title="Mes anterior">
                <ChevronLeft size={12} />
              </button>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'capitalize', color: '#ffffff' }}>
                {monthName}
              </span>
              <button type="button" onClick={handleNextMonth} className="btn btn-secondary btn-sm" style={{ padding: '0.15rem 0.35rem', borderRadius: '4px' }} title="Mes siguiente">
                <ChevronRight size={12} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px', textAlign: 'center', marginBottom: '3px' }}>
              {weekdaysLabel.map(label => (
                <span key={label} style={{ fontSize: '0.6rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                  {label}
                </span>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px' }}>
              {monthGridDays.map(day => {
                if (day.isPadding) {
                  return <div key={day.key} style={{ aspectRatio: '1' }}></div>;
                }
                const isSelected = day.iso === activeDate;
                const isToday = day.iso === today;
                return (
                  <button
                    key={day.key}
                    type="button"
                    disabled={day.isPast}
                    onClick={() => setActiveDate(day.iso)}
                    style={{
                      aspectRatio: '1',
                      background: isSelected ? 'var(--primary)' : isToday ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.01)',
                      border: isSelected ? '1px solid var(--primary)' : isToday ? '1px solid rgba(255,255,255,0.2)' : '1px solid var(--border-color)',
                      borderRadius: '5px',
                      cursor: day.isPast ? 'not-allowed' : 'pointer',
                      opacity: day.isPast ? 0.35 : 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: isSelected ? '#ffffff' : 'var(--text-primary)',
                      fontWeight: isSelected || isToday ? '700' : '500',
                      fontSize: '0.7rem',
                      position: 'relative',
                      transition: 'all 0.15s ease',
                      padding: 0
                    }}
                  >
                    <span>{day.num}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* CARGA POR HORAS */}
          <div style={{ background: 'rgba(0,0,0,0.15)', borderRadius: '8px', padding: '0.5rem 0.6rem', border: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
              <h4 style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                Carga por Horas ({formatDate(activeDate, { day: 'numeric', month: 'short' })})
              </h4>
              <span style={{ fontSize: '0.6rem', color: 'var(--primary)', fontWeight: 600 }}>(Haz clic para hora)</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: '3px', height: '48px', alignItems: 'end', marginBottom: '0.2rem', opacity: loading ? 0.5 : 1 }}>
              {timeline.map(slot => {
                const bookedPct = total > 0 ? Math.min(100, Math.max(5, Math.round((slot.booked / total) * 100))) : 100;
                const isActive = slot.time.split(':')[0] === activeHour;
                let barColor = 'var(--primary)';
                if (bookedPct > 80) barColor = 'var(--error)';
                else if (bookedPct > 30) barColor = 'var(--warning)';

                return (
                  <div
                    key={slot.time}
                    onClick={() => setActiveStartTime(slot.time)}
                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end', position: 'relative', cursor: 'pointer' }}
                    title={`Haz clic para seleccionar las ${slot.time} h (${slot.available} libres)`}
                  >
                    <div
                      style={{
                        background: isActive ? 'rgba(59, 130, 246, 0.15)' : 'rgba(255, 255, 255, 0.02)',
                        width: '100%',
                        height: '100%',
                        borderRadius: '2px',
                        display: 'flex',
                        alignItems: 'flex-end',
                        overflow: 'hidden',
                        border: isActive ? '1px solid var(--primary)' : '1px solid transparent',
                        boxShadow: isActive ? '0 0 6px rgba(59, 130, 246, 0.3)' : 'none',
                        transition: 'all 0.15s ease'
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(59, 130, 246, 0.2)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = isActive ? 'rgba(59, 130, 246, 0.15)' : 'rgba(255, 255, 255, 0.02)'}
                    >
                      <div style={{ height: `${bookedPct}%`, width: '100%', background: barColor, borderRadius: '1px', transition: 'height 0.3s ease' }}></div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: '3px', textAlign: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '0.15rem' }}>
              {timeline.map(slot => {
                const isActive = slot.time.split(':')[0] === activeHour;
                return (
                  <span
                    key={slot.time}
                    onClick={() => setActiveStartTime(slot.time)}
                    style={{ fontSize: '0.55rem', color: isActive ? 'var(--primary)' : 'var(--text-muted)', fontWeight: isActive ? '800' : '600', cursor: 'pointer' }}
                  >
                    {slot.time.split(':')[0]}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* COLUMNA DERECHA: LIBRES POR FRANJA (solo cifras agregadas) */}
        <div style={{ flex: 1, minWidth: '240px', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <h4 style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.15rem' }}>
            Calculadoras Libres por Franja
          </h4>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', overflowY: 'auto', maxHeight: '290px', paddingRight: '4px' }}>
            {timeline.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '2.5rem 1rem', background: 'rgba(255,255,255,0.01)', border: '1px dashed var(--border-color)', borderRadius: '8px' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {loading ? 'Consultando disponibilidad...' : 'Sin datos de disponibilidad para este día.'}
                </span>
              </div>
            ) : (
              timeline.map(slot => {
                const isActive = slot.time.split(':')[0] === activeHour;
                let color = 'var(--success)';
                if (total === 0 || slot.available < total * 0.2) color = 'var(--error)';
                else if (slot.available < total * 0.6) color = 'var(--warning)';
                const [hour] = slot.time.split(':');
                const nextHour = (Number(hour) + 1).toString().padStart(2, '0');

                return (
                  <div
                    key={slot.time}
                    onClick={() => setActiveStartTime(slot.time)}
                    style={{
                      background: isActive ? 'rgba(59, 130, 246, 0.08)' : 'rgba(255,255,255,0.02)',
                      border: isActive ? '1px solid var(--border-color-active)' : '1px solid var(--border-color)',
                      borderRadius: '6px',
                      padding: '0.4rem 0.6rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      cursor: 'pointer',
                      animation: 'fadeIn 0.2s ease'
                    }}
                  >
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <div style={{ textAlign: 'center', background: 'rgba(59,130,246,0.08)', padding: '0.2rem 0.35rem', borderRadius: '5px', border: '1px solid rgba(59,130,246,0.15)', minWidth: '38px' }}>
                        <Clock size={10} color="var(--primary)" style={{ marginBottom: '1px' }} />
                        <div style={{ fontSize: '0.6rem', fontWeight: 800, color: '#ffffff' }}>{slot.time}</div>
                      </div>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                        {slot.time} – {nextHour}:00
                      </span>
                    </div>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem', fontWeight: 700, color }}>
                      <Users size={11} /> {slot.available} / {total} libres
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
