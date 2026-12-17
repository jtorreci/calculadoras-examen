// Cliente de la API JSON de Django.
// Todas las rutas son relativas a la página: si la app se sirve bajo un prefijo, una barra inicial la rompería.

let csrfToken = '';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }

  // 401/403: la sesión ha caducado o el correo ya no tiene acceso.
  get isAuthError() {
    return this.status === 401 || this.status === 403;
  }
}

async function request(path, { method = 'GET', body } = {}) {
  const options = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (method !== 'GET') {
    options.headers['Content-Type'] = 'application/json';
    options.headers['X-CSRFToken'] = csrfToken;
    options.body = JSON.stringify(body || {});
  }

  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new ApiError('No se ha podido conectar con el servidor. Comprueba la conexión e inténtalo de nuevo.', 0);
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message = (data && data.error) || `Error inesperado del servidor (${response.status}).`;
    throw new ApiError(message, response.status);
  }
  return data;
}

function query(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

// Guarda el token CSRF de una respuesta de sesión (cambia al entrar y al salir).
function rememberSession(data) {
  if (data && data.csrfToken) csrfToken = data.csrfToken;
  return data;
}

export const api = {
  // --- Sesión ---
  getSession: () => request('api/session/').then(rememberSession),

  // --- Reserva pública ---
  getAvailability: (date, startTime, duration) =>
    request(`api/availability/${query({ date, startTime, duration: startTime ? duration : undefined })}`),
  createLoan: (loan) => request('api/loans/', { method: 'POST', body: loan }),
  getLoanToConfirm: (token) => request(`api/loans/confirm/${query({ token })}`),
  confirmLoan: (token) => request('api/loans/confirm/', { method: 'POST', body: { token } }),
  getManagedLoan: (token) => request(`api/loans/manage/${query({ token })}`),
  cancelLoan: (token) => request('api/loans/manage/', { method: 'POST', body: { token, action: 'cancel' } }),
  getUpcoming: () => request('api/loans/upcoming/'),
  requestCancel: (id) => request(`api/loans/${id}/cancel-request/`, { method: 'POST' }),

  // --- Acceso del personal ---
  requestStaffLink: (email) => request('api/staff/login/', { method: 'POST', body: { email } }),
  enterStaff: (key) => request('api/staff/enter/', { method: 'POST', body: { key } }).then(rememberSession),
  logoutStaff: () => request('api/staff/logout/', { method: 'POST' }).then(rememberSession),

  // --- Aprobación ---
  getApprovalList: () => request('api/staff/approval/'),
  approveLoan: (id, notes) => request(`api/staff/loans/${id}/approve/`, { method: 'POST', body: { notes } }),
  rejectLoan: (id, notes) => request(`api/staff/loans/${id}/reject/`, { method: 'POST', body: { notes } }),
  staffCancelLoan: (id, notes) => request(`api/staff/loans/${id}/cancel/`, { method: 'POST', body: { notes } }),
  editLoan: (id, changes) => request(`api/staff/loans/${id}/edit/`, { method: 'POST', body: changes }),

  // --- Conserjería ---
  getDesk: (date) => request(`api/staff/desk/${query({ date })}`),
  deliverLoan: (id) => request(`api/staff/loans/${id}/deliver/`, { method: 'POST' }),
  returnLoan: (id, incidentNotes) =>
    request(`api/staff/loans/${id}/return/`, { method: 'POST', body: { incidentNotes } }),
  getInventory: () => request('api/staff/inventory/'),
  addInventoryEvent: (kind, quantity, reason) =>
    request('api/staff/inventory/', { method: 'POST', body: { kind, quantity, reason } }),
};
