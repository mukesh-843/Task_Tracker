const API_BASE =
  window.location.hostname === 'localhost'
    ? 'http://localhost:8080'
    : '';


async function request(path, { method = 'GET', token, body } = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (err) {
    const error = new Error('Network unavailable');
    error.isOffline = true;
    throw error;
  }

  if (!res.ok) {
    const text = await res.text();
    const error = new Error(text || `Request failed (${res.status})`);
    error.status = res.status;
    if (res.status === 401) {
      error.message = 'Invalid email or password';
    }
    throw error;
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) return res.json();
  return null;
}

export const api = {
  signup: (payload) => request('/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => request('/auth/login', { method: 'POST', body: payload }),
  me: (token) => request('/auth/me', { token }),
  getTasks: (token, search) => request(`/tasks${search ? `?search=${encodeURIComponent(search)}` : ''}`, { token }),
  createTask: (token, payload) => request('/tasks', { method: 'POST', token, body: payload }),
  toggleTask: (token, id) => request(`/tasks/${id}`, { method: 'PUT', token }),
  editTask: (token, id, payload) => request(`/tasks/${id}/edit`, { method: 'PUT', token, body: payload }),
  deleteTask: (token, id) => request(`/tasks/${id}`, { method: 'DELETE', token }),
  syncTasks: (token, payload) => request('/tasks/sync', { method: 'POST', token, body: payload })
};
