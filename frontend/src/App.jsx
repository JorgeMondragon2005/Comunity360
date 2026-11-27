import React, { useState, useEffect } from 'react';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import { API_BASE_URL } from './apiConfig';

export default function App() {
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Al cargar, verificar si ya existe una sesión en localStorage
  useEffect(() => {
    const savedToken = localStorage.getItem('community360_token');
    const savedUser = localStorage.getItem('community360_user');

    if (savedToken && savedUser) {
      try {
        const parsedUser = JSON.parse(savedUser);
        // Validar token contra el backend
        fetch(`${API_BASE_URL}/api/auth/me`, {
          headers: {
            'Authorization': `Bearer ${savedToken}`,
          },
        })
          .then((res) => {
            if (res.ok) {
              setToken(savedToken);
              setUser(parsedUser);
            } else {
              // Token expirado o inválido
              handleLogout();
            }
          })
          .catch(() => {
            // Si el backend no responde, conservar estado local temporalmente
            setToken(savedToken);
            setUser(parsedUser);
          })
          .finally(() => setLoading(false));
        return;
      } catch {
        handleLogout();
      }
    }
    setLoading(false);
  }, []);

  const handleLoginSuccess = (userData, accessToken) => {
    setUser(userData);
    setToken(accessToken);
  };

  const handleLogout = () => {
    // Si hay token, avisar al backend
    const currentToken = token || localStorage.getItem('community360_token');
    if (currentToken) {
      fetch(`${API_BASE_URL}/api/auth/logout`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${currentToken}`,
        },
      }).catch(() => {});
    }

    localStorage.removeItem('community360_token');
    localStorage.removeItem('community360_user');
    setToken(null);
    setUser(null);
  };

  if (loading) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#0a0f1d',
        color: '#9ca3af',
        fontSize: '1rem',
      }}>
        Cargando Community 360...
      </div>
    );
  }

  return (
    <>
      {!token ? (
        <Login onLoginSuccess={handleLoginSuccess} />
      ) : (
        <Dashboard user={user} token={token} onLogout={handleLogout} />
      )}
    </>
  );
}
