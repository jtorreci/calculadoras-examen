import React, { useState, useEffect, useCallback } from 'react';
import AvailabilityWidget from './AvailabilityWidget';
import CalendarView from './CalendarView';
import LoanForm from './LoanForm';
import UpcomingLoans from './UpcomingLoans';
import Alert from './Alert';
import { api } from '../services/api';
import { todayIso, toMinutes } from '../services/dates';

function initialStartTime(openingHour, closingHour) {
  const hour = Math.min(Math.max(9, openingHour), closingHour - 1);
  return `${hour.toString().padStart(2, '0')}:00`;
}

// Pestaña de reserva (cualquiera, sin login): disponibilidad agregada y formulario.
export default function BookingTab({ settings }) {
  const { openingHour, closingHour, maxDuration } = settings;

  const [activeDate, setActiveDate] = useState(todayIso);
  const [activeStartTime, setActiveStartTime] = useState(() => initialStartTime(openingHour, closingHour));
  const [activeDuration, setActiveDuration] = useState(() => Math.min(2, maxDuration));

  const [timeline, setTimeline] = useState([]);
  const [total, setTotal] = useState(0);
  const [availableInSlot, setAvailableInSlot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  // Si la franja se sale del horario, se consulta solo el día (el servidor rechazaría la hora).
  const slotFits = toMinutes(activeStartTime) + activeDuration * 60 <= closingHour * 60;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.getAvailability(activeDate, slotFits ? activeStartTime : undefined, activeDuration)
      .then((data) => {
        if (cancelled) return;
        setTimeline(data.slots);
        setTotal(data.total);
        setAvailableInSlot(slotFits && data.availableInSlot !== undefined ? data.availableInSlot : null);
        setError('');
      })
      .catch((err) => {
        if (cancelled) return;
        setAvailableInSlot(null);
        setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [activeDate, activeStartTime, activeDuration, slotFits, refreshKey]);

  const handleSubmit = useCallback(async (loan) => {
    try {
      return await api.createLoan(loan);
    } finally {
      setRefreshKey((k) => k + 1);
    }
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }} className="animate-fade-in">
      <Alert kind="warning">{error}</Alert>

      <div className="dashboard-grid">
        <AvailabilityWidget
          date={activeDate}
          startTime={activeStartTime}
          duration={activeDuration}
          available={availableInSlot}
          total={total}
        />
        <CalendarView
          activeDate={activeDate}
          setActiveDate={setActiveDate}
          activeStartTime={activeStartTime}
          setActiveStartTime={setActiveStartTime}
          timeline={timeline}
          total={total}
          loading={loading}
        />
      </div>

      <div>
        <LoanForm
          settings={settings}
          activeDate={activeDate}
          setActiveDate={setActiveDate}
          activeStartTime={activeStartTime}
          setActiveStartTime={setActiveStartTime}
          activeDuration={activeDuration}
          setActiveDuration={setActiveDuration}
          availableInSlot={availableInSlot}
          onSubmit={handleSubmit}
        />
      </div>

      <UpcomingLoans refreshKey={refreshKey} />
    </div>
  );
}
