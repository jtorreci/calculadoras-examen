import React, { useState } from 'react';
import { Landmark, LogOut, KeyRound, Mail } from 'lucide-react';

// Cabecera. El acceso del personal es discreto: los profesores reservan sin entrar.
export default function Navbar({ email, centerName, universityName, emailDomain, onRequestLink, onLogout }) {
  const [open, setOpen] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleRequest = async (e) => {
    e.preventDefault();
    setSending(true);
    setMessage('');
    setError('');
    try {
      const data = await onRequestLink(loginEmail.trim().toLowerCase());
      setMessage(data.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <header>
      <div className="container" style={{ padding: '1rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>

        {/* Marca */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{
            background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
            padding: '0.5rem',
            borderRadius: '10px',
            boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Landmark size={24} color="#ffffff" />
          </div>
          <div>
            <h1 style={{ fontSize: '1.25rem', margin: 0, fontWeight: 700, fontFamily: 'var(--font-family-display)' }}>
              Préstamo de calculadoras
            </h1>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'block', marginTop: '-2px' }}>
              {[centerName, universityName].filter(Boolean).join(' • ')}
            </span>
          </div>
        </div>

        {/* Sesión del personal */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', position: 'relative' }}>
          {email ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(255, 255, 255, 0.05)', padding: '0.4rem 0.8rem', borderRadius: 'var(--radius-full)', border: '1px solid var(--border-color)' }}>
              <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--warning)' }}></div>
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                {email}
              </span>
              <button
                onClick={onLogout}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3px',
                  padding: 0,
                  marginLeft: '0.5rem',
                  fontWeight: 600,
                  transition: 'color 0.2s ease'
                }}
                title="Cerrar sesión"
                onMouseEnter={(e) => e.currentTarget.style.color = 'var(--error)'}
                onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
              >
                <LogOut size={12} />
                <span>Salir</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-muted)', fontSize: '0.75rem', padding: '0.35rem 0.75rem' }}
              onClick={() => setOpen(!open)}
            >
              <KeyRound size={12} /> Acceso personal
            </button>
          )}

          {!email && open && (
            <div className="card animate-fade-in" style={{ position: 'absolute', right: 0, top: 'calc(100% + 0.5rem)', width: '320px', padding: '1.25rem', background: 'var(--bg-secondary)', boxShadow: 'var(--shadow-lg)', zIndex: 200 }}>
              <form onSubmit={handleRequest} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>
                  Solo para Dirección y Conserjería. Te enviaremos un enlace de acceso a tu correo.
                </p>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Correo</label>
                  <div style={{ position: 'relative' }}>
                    <Mail size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '13px' }} />
                    <input type="email" className="form-control" style={{ paddingLeft: '38px' }} required placeholder={`nombre@${emailDomain || 'unex.es'}`} value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} />
                  </div>
                </div>
                {message && (
                  <div className="alert alert-success" style={{ padding: '0.6rem 0.75rem', margin: 0, fontSize: '0.8rem' }}>
                    <span>📬 {message}</span>
                  </div>
                )}
                {error && (
                  <div className="alert alert-warning" style={{ padding: '0.6rem 0.75rem', margin: 0, fontSize: '0.8rem' }}>
                    <span>⚠️ {error}</span>
                  </div>
                )}
                <button type="submit" className="btn btn-primary" disabled={sending}>
                  {sending ? 'Enviando...' : 'Enviar enlace de acceso'}
                </button>
              </form>
            </div>
          )}
        </div>

      </div>
    </header>
  );
}
