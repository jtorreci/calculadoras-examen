import React, { useState, useEffect, useCallback } from 'react';
import Navbar from './components/Navbar';
import BookingTab from './components/BookingTab';
import ApprovalDashboard from './components/ApprovalDashboard';
import ConserjeriaDashboard from './components/ConserjeriaDashboard';
import { ConfirmLoanPage, ManageLoanPage, StaffEnterPage } from './components/LinkPages';
import Alert from './components/Alert';
import { api } from './services/api';
import { Calendar, ClipboardCheck, Truck, RefreshCw } from 'lucide-react';

// Pestañas que puede devolver la API en session.tabs.
const TAB_INFO = {
  reserva: { label: 'Reserva', icon: Calendar },
  aprobacion: { label: 'Aprobación', icon: ClipboardCheck },
  conserjeria: { label: 'Conserjería', icon: Truck },
};

// No hay router: los enlaces de los correos llegan como parámetros (?confirmar=, ?reserva=, ?acceso=).
function viewFromQuery() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('confirmar')) return { kind: 'confirm', token: params.get('confirmar') };
  if (params.get('reserva')) return { kind: 'manage', token: params.get('reserva') };
  if (params.get('acceso')) return { kind: 'enter', key: params.get('acceso') };
  return null;
}

function defaultTab(tabs) {
  if (tabs.includes('aprobacion')) return 'aprobacion';
  return tabs[0];
}

export default function App() {
  const [session, setSession] = useState(null);
  const [sessionError, setSessionError] = useState('');
  const [view, setView] = useState(viewFromQuery);
  const [activeTab, setActiveTab] = useState('reserva');
  const [notice, setNotice] = useState('');

  const loadSession = useCallback(async () => {
    setSessionError('');
    try {
      const data = await api.getSession();
      setSession(data);
      document.title = `Préstamo de calculadoras - ${data.centerName}`;
      return data;
    } catch (err) {
      setSessionError(err.message);
      return null;
    }
  }, []);

  useEffect(() => { loadSession(); }, [loadSession]);

  // Quita los parámetros del enlace y vuelve a las pestañas.
  const leaveLinkPage = () => {
    window.history.replaceState(null, '', window.location.pathname);
    setView(null);
  };

  const handleShowManage = (token) => {
    window.history.replaceState(null, '', `?reserva=${encodeURIComponent(token)}`);
    setView({ kind: 'manage', token });
  };

  const handleEntered = (data) => {
    setSession(data);
    setActiveTab(defaultTab(data.tabs));
    setNotice('');
    leaveLinkPage();
  };

  const handleLogout = async () => {
    try {
      const data = await api.logoutStaff();
      setSession(data);
      setActiveTab('reserva');
    } catch (err) {
      setNotice(err.message);
      loadSession();
    }
  };

  // 401/403 en una pestaña del personal: la sesión ha caducado o el correo ya no tiene acceso.
  const handleAuthError = useCallback(async () => {
    setNotice('Tu sesión ha caducado o ya no tienes acceso. Vuelve a entrar con «Acceso personal».');
    const data = await loadSession();
    setActiveTab(data && data.tabs.includes('reserva') ? 'reserva' : (data ? data.tabs[0] : 'reserva'));
  }, [loadSession]);

  const tabs = session ? session.tabs : [];
  const currentTab = tabs.includes(activeTab) ? activeTab : tabs[0];

  let content;
  if (!session) {
    content = sessionError ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', alignItems: 'flex-start' }}>
        <Alert kind="warning">{sessionError}</Alert>
        <button type="button" className="btn btn-secondary" onClick={loadSession}>
          <RefreshCw size={14} /> Reintentar
        </button>
      </div>
    ) : (
      <span style={{ color: 'var(--text-muted)' }}>Cargando...</span>
    );
  } else if (view && view.kind === 'confirm') {
    content = <ConfirmLoanPage token={view.token} confirmHours={session.confirmHours} onShowManage={handleShowManage} onBack={leaveLinkPage} />;
  } else if (view && view.kind === 'manage') {
    content = <ManageLoanPage token={view.token} onBack={leaveLinkPage} />;
  } else if (view && view.kind === 'enter') {
    content = <StaffEnterPage accessKey={view.key} onEntered={handleEntered} onBack={leaveLinkPage} />;
  } else {
    content = (
      <>
        {tabs.length > 1 && (
          <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '2px', flexWrap: 'wrap' }}>
            {tabs.map((tab) => {
              const info = TAB_INFO[tab] || { label: tab, icon: Calendar };
              const Icon = info.icon;
              return (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`btn ${currentTab === tab ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ borderRadius: '8px 8px 0 0', borderBottom: 'none', padding: '0.6rem 1.2rem', fontSize: '0.9rem' }}
                >
                  <Icon size={16} /> {info.label}
                </button>
              );
            })}
          </div>
        )}

        {currentTab === 'reserva' && <BookingTab settings={session} />}
        {currentTab === 'aprobacion' && <ApprovalDashboard onAuthError={handleAuthError} />}
        {currentTab === 'conserjeria' && <ConserjeriaDashboard onAuthError={handleAuthError} />}
      </>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>

      <Navbar
        email={session ? session.email : null}
        centerName={session ? session.centerName : ''}
        universityName={session ? session.universityName : ''}
        emailDomain={session ? session.emailDomains[0] : ''}
        onRequestLink={api.requestStaffLink}
        onLogout={handleLogout}
      />

      <main className="container" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2rem' }}>
        <Alert kind="info" onClose={() => setNotice('')}>{notice}</Alert>
        {content}
      </main>

      <footer style={{ borderTop: '1px solid var(--border-color)', padding: '1.5rem 0', background: 'rgba(0,0,0,0.2)', textAlign: 'center', marginTop: '3rem' }}>
        <div className="container" style={{ padding: 0 }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {session && [session.centerName, session.universityName, session.calculatorModel && `Calculadoras ${session.calculatorModel}`].filter(Boolean).join(' • ')}
          </span>
        </div>
      </footer>

    </div>
  );
}
