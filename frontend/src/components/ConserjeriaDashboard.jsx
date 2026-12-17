import React, { useState, useEffect, useCallback } from 'react';
import { Truck, CheckSquare, AlertTriangle, RefreshCw, PlusCircle, MinusCircle, FileText, Settings, Shield } from 'lucide-react';
import StatusBadge from './StatusBadge';
import Alert from './Alert';
import { api } from '../services/api';
import { formatDate, formatDateTime, todayIso } from '../services/dates';

function DeskLoan({ loan, busy, onDeliver, onReturn, onIncident }) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <h4 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>{loan.subject}</h4>
          <StatusBadge status={loan.status} label={loan.statusLabel} />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
          <span>Fecha: <strong>{formatDate(loan.date)}</strong></span>
          <span>•</span>
          <span>Hora: <strong>{loan.startTime} h</strong> ({loan.duration}h)</span>
          <span>•</span>
          <span>Profesor: <strong>{loan.teacherName || loan.teacherEmail}</strong></span>
          <span>•</span>
          <span>Cantidad: <strong style={{ color: '#ffffff' }}>{loan.quantity} calculadoras</strong></span>
          {loan.deliveredAt && (
            <>
              <span>•</span>
              <span style={{ color: 'var(--success)' }}>Entregado: {formatDateTime(loan.deliveredAt)}</span>
            </>
          )}
          {loan.returnedAt && (
            <>
              <span>•</span>
              <span style={{ color: 'var(--text-muted)' }}>Devuelto: {formatDateTime(loan.returnedAt)}</span>
            </>
          )}
        </div>

        {loan.incidentNotes && (
          <div style={{ marginTop: '8px', padding: '0.5rem', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '6px', fontSize: '0.8rem', color: 'var(--error)' }}>
            <strong>Incidencia:</strong> {loan.incidentNotes}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {loan.status === 'approved' && (
          <button onClick={() => onDeliver(loan)} className="btn btn-sm btn-success" disabled={busy}>
            <Truck size={14} /> Entregar Calculadoras
          </button>
        )}
        {loan.status === 'delivered' && (
          <>
            <button onClick={() => onReturn(loan, '')} className="btn btn-sm btn-primary" disabled={busy}>
              <CheckSquare size={14} /> Devolución Correcta
            </button>
            <button onClick={() => onIncident(loan)} className="btn btn-sm btn-secondary" style={{ color: 'var(--error)', borderColor: 'rgba(239, 68, 68, 0.2)' }} disabled={busy}>
              <AlertTriangle size={14} /> Devolución con Incidencia
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// Pestaña de conserjería: entrega, devolución, incidencias e inventario.
export default function ConserjeriaDashboard({ onAuthError }) {
  const [activeTab, setActiveTab] = useState('loans'); // 'loans' o 'inventory'
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  // Inventario
  const [totalPool, setTotalPool] = useState(null);
  const [inventoryLogs, setInventoryLogs] = useState([]);
  const [invType, setInvType] = useState('alta');
  const [invQty, setInvQty] = useState(5);
  const [invReason, setInvReason] = useState('');
  const [invSaving, setInvSaving] = useState(false);
  const [invMessage, setInvMessage] = useState('');

  // Incidencia
  const [selectedLoanForIncident, setSelectedLoanForIncident] = useState(null);
  const [incidentNotes, setIncidentNotes] = useState('');

  const fail = useCallback((err) => {
    if (err.isAuthError) onAuthError(err);
    else setError(err.message);
  }, [onAuthError]);

  const refreshLoans = useCallback(() => {
    setLoading(true);
    api.getDesk(selectedDate)
      .then((data) => { setLoans(data.loans); setError(''); })
      .catch(fail)
      .finally(() => setLoading(false));
  }, [selectedDate, fail]);

  const refreshInventory = useCallback(() => {
    api.getInventory()
      .then((data) => { setTotalPool(data.total); setInventoryLogs(data.events); })
      .catch(fail);
  }, [fail]);

  useEffect(() => { refreshLoans(); }, [refreshLoans]);
  useEffect(() => { refreshInventory(); }, [refreshInventory]);

  const replaceLoan = (updated) => setLoans((current) => current.map((l) => (l.id === updated.id ? updated : l)));

  const handleDeliver = async (loan) => {
    setBusyId(loan.id);
    setError('');
    try {
      replaceLoan((await api.deliverLoan(loan.id)).loan);
    } catch (err) {
      fail(err);
    } finally {
      setBusyId(null);
    }
  };

  const handleReturn = async (loan, notes) => {
    setBusyId(loan.id);
    setError('');
    try {
      replaceLoan((await api.returnLoan(loan.id, notes)).loan);
      return true;
    } catch (err) {
      fail(err);
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleIncidentSubmit = async (e) => {
    e.preventDefault();
    if (!selectedLoanForIncident) return;
    const done = await handleReturn(selectedLoanForIncident, incidentNotes.trim());
    if (done) {
      setSelectedLoanForIncident(null);
      setIncidentNotes('');
    }
  };

  const handleInventoryChangeSubmit = async (e) => {
    e.preventDefault();
    setInvSaving(true);
    setInvMessage('');
    setError('');
    try {
      const data = await api.addInventoryEvent(invType, Number(invQty), invReason.trim());
      setTotalPool(data.total);
      setInventoryLogs(data.events);
      setInvQty(5);
      setInvReason('');
      setInvMessage(`Ajuste registrado. Total actual: ${data.total} calculadoras.`);
    } catch (err) {
      fail(err);
    } finally {
      setInvSaving(false);
    }
  };

  // El servidor devuelve las del día elegido y las entregas de días anteriores sin devolver.
  const dayLoans = loans.filter((l) => l.date === selectedDate);
  const overdueLoans = loans.filter((l) => l.date < selectedDate);
  const sumQuantity = (list) => list.reduce((sum, l) => sum + l.quantity, 0);

  const renderList = (list) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {list.map((loan) => (
        <DeskLoan
          key={loan.id}
          loan={loan}
          busy={busyId === loan.id}
          onDeliver={handleDeliver}
          onReturn={handleReturn}
          onIncident={(l) => { setSelectedLoanForIncident(l); setIncidentNotes(''); }}
        />
      ))}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }} className="animate-fade-in">

      {/* Resumen */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid var(--primary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Total de Calculadoras</span>
            <h4 style={{ fontSize: '1.8rem', fontWeight: 800, margin: 0 }}>{totalPool === null ? '—' : totalPool} ud.</h4>
          </div>
          <Shield size={28} color="var(--primary)" style={{ opacity: 0.3 }} />
        </div>

        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid var(--warning)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Entregadas sin Devolver</span>
            <h4 style={{ fontSize: '1.8rem', fontWeight: 800, margin: 0 }}>
              {sumQuantity(loans.filter((l) => l.status === 'delivered'))} ud.
            </h4>
          </div>
          <Truck size={28} color="var(--warning)" style={{ opacity: 0.3 }} />
        </div>

        <div className="card" style={{ padding: '1rem 1.25rem', borderLeft: '4px solid var(--success)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Pendientes de Entrega (día)</span>
            <h4 style={{ fontSize: '1.8rem', fontWeight: 800, margin: 0 }}>
              {sumQuantity(dayLoans.filter((l) => l.status === 'approved'))} ud.
            </h4>
          </div>
          <CheckSquare size={28} color="var(--success)" style={{ opacity: 0.3 }} />
        </div>
      </div>

      {/* Subpestañas */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '2px', flexWrap: 'wrap' }}>
        <button
          onClick={() => setActiveTab('loans')}
          className={`btn ${activeTab === 'loans' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ borderRadius: '8px 8px 0 0', borderBottom: 'none', padding: '0.6rem 1.2rem', fontSize: '0.9rem' }}
        >
          <Truck size={16} /> Entregas y Devoluciones
        </button>
        <button
          onClick={() => setActiveTab('inventory')}
          className={`btn ${activeTab === 'inventory' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ borderRadius: '8px 8px 0 0', borderBottom: 'none', padding: '0.6rem 1.2rem', fontSize: '0.9rem' }}
        >
          <Settings size={16} /> Gestión de Inventario (Altas/Bajas)
        </button>
      </div>

      <Alert kind="warning" onClose={() => setError('')}>{error}</Alert>

      {/* ENTREGAS Y DEVOLUCIONES */}
      {activeTab === 'loans' && (
        <div className="card animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem' }}>
            <div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>
                Préstamos del día {formatDate(selectedDate)}
              </h3>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Aprobados, entregados y devueltos: <strong>{dayLoans.length} registros</strong>
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <input
                type="date"
                className="form-control"
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', width: '160px', margin: 0, cursor: 'pointer' }}
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              />
              <button className="btn btn-secondary btn-sm" onClick={refreshLoans} title="Refrescar lista">
                <RefreshCw size={12} />
              </button>
            </div>
          </div>

          {dayLoans.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', background: 'rgba(255,255,255,0.01)', border: '1px dashed var(--border-color)', borderRadius: '10px' }}>
              <span style={{ color: 'var(--text-muted)' }}>
                {loading ? 'Cargando...' : 'No hay ningún préstamo aprobado para la fecha seleccionada.'}
              </span>
            </div>
          ) : renderList(dayLoans)}

          {overdueLoans.length > 0 && (
            <>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <AlertTriangle size={16} /> Entregas de días anteriores sin devolver ({overdueLoans.length})
              </h3>
              {renderList(overdueLoans)}
            </>
          )}

          {/* DIÁLOGO DE INCIDENCIA */}
          {selectedLoanForIncident && (
            <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem', animation: 'fadeIn 0.2s ease' }}>
              <div className="card" style={{ maxWidth: '500px', width: '100%', background: 'var(--bg-secondary)', border: '1px solid var(--error)' }}>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--error)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <AlertTriangle size={20} /> Devolución con Incidencia
                </h3>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Se registrará la devolución del préstamo de <strong>{selectedLoanForIncident.subject}</strong> ({selectedLoanForIncident.quantity} calculadoras) con la incidencia que indiques. Si alguna calculadora queda inservible, dala de baja en «Gestión de Inventario».
                </p>

                <form onSubmit={handleIncidentSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Detalles de la incidencia (Ej: faltan 2 unidades, pantalla rota)</label>
                    <textarea
                      className="form-control"
                      rows="4"
                      required
                      placeholder="Explica qué ha ocurrido con el material..."
                      value={incidentNotes}
                      onChange={(e) => setIncidentNotes(e.target.value)}
                    ></textarea>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                    <button type="button" className="btn btn-secondary" onClick={() => setSelectedLoanForIncident(null)}>
                      Cancelar
                    </button>
                    <button type="submit" className="btn btn-danger" disabled={busyId === selectedLoanForIncident.id || !incidentNotes.trim()}>
                      Registrar Devolución
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* INVENTARIO */}
      {activeTab === 'inventory' && (
        <div className="dashboard-grid animate-fade-in">

          <div className="card">
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <PlusCircle size={18} color="var(--primary)" />
              Ajustar Stock Físico
            </h3>

            <form onSubmit={handleInventoryChangeSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Tipo de Movimiento</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                  <button type="button" className={`btn ${invType === 'alta' ? 'btn-success' : 'btn-secondary'}`} style={{ padding: '0.5rem' }} onClick={() => setInvType('alta')}>
                    <PlusCircle size={14} /> Alta / Añadir
                  </button>
                  <button type="button" className={`btn ${invType === 'baja' ? 'btn-danger' : 'btn-secondary'}`} style={{ padding: '0.5rem' }} onClick={() => setInvType('baja')}>
                    <MinusCircle size={14} /> Baja / Retirar
                  </button>
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Cantidad de Unidades</label>
                <input type="number" className="form-control" min="1" required value={invQty} onChange={(e) => setInvQty(e.target.value)} />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Motivo o Justificación</label>
                <input type="text" className="form-control" placeholder="Ej: Nueva adquisición o Envío a reparar" required maxLength={300} value={invReason} onChange={(e) => setInvReason(e.target.value)} />
              </div>

              {invMessage && (
                <div className="alert alert-success" style={{ padding: '0.6rem 0.75rem', margin: 0, fontSize: '0.8rem' }}>
                  <span>{invMessage}</span>
                </div>
              )}

              <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '0.65rem' }} disabled={invSaving}>
                {invSaving ? 'Guardando...' : 'Aplicar Ajuste'}
              </button>
            </form>
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <FileText size={18} color="var(--primary)" />
              Historial de Inventario
            </h3>

            <div style={{ overflowY: 'auto', maxHeight: '320px', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {inventoryLogs.length === 0 && (
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Sin movimientos registrados.</span>
              )}
              {inventoryLogs.slice().reverse().map((log) => (
                <div key={log.id} style={{ background: 'rgba(255,255,255,0.01)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '0.6rem 0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, color: log.kind === 'alta' ? 'var(--success)' : 'var(--error)' }}>
                        {log.kind === 'alta' ? '+' : '-'}{log.quantity} ud.
                      </span>
                      <span style={{ color: 'var(--text-secondary)' }}>•</span>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{formatDate(log.date)}</span>
                      {log.createdBy && (
                        <>
                          <span style={{ color: 'var(--text-secondary)' }}>•</span>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{log.createdBy}</span>
                        </>
                      )}
                    </div>
                    <p style={{ margin: '2px 0 0 0', color: 'var(--text-secondary)', fontSize: '0.8rem' }}>{log.reason}</p>
                  </div>
                  <span className={`badge ${log.kind === 'alta' ? 'badge-delivered' : 'badge-incident'}`} style={{ fontSize: '0.65rem' }}>
                    {log.kind === 'alta' ? 'ALTA' : 'BAJA'}
                  </span>
                </div>
              ))}
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
