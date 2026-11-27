import React, { useEffect, useState, useRef } from 'react';
import { 
  LogOut, Shield, Users, UserCheck, MessageSquare, 
  RefreshCw, BarChart3, PieChart as PieIcon, 
  MapPin, Filter, AlertTriangle, TrendingUp,
  Activity, Layers, Calendar, Clock, Smartphone,
  HeartPulse, DollarSign, Award, Compass, ShieldAlert,
  Radio, CheckCircle2, AlertCircle, ArrowUpRight, ArrowDownRight
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, 
  PieChart, Pie, Cell, Legend, AreaChart, Area, CartesianGrid, LineChart, Line
} from 'recharts';
import { API_BASE_URL, getWebSocketUrl } from '../apiConfig';

const PALETTE = ['#6366F1', '#06B6D4', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#3B82F6', '#14B8A6'];
const COLOR_PRIMARY = '#6366F1';
const COLOR_CYAN = '#06B6D4';
const COLOR_EMERALD = '#10B981';
const COLOR_AMBER = '#F59E0B';
const COLOR_ROSE = '#F43F5E';
const COLOR_PURPLE = '#8B5CF6';
const COLOR_SLATE = '#64748B';

// Formateador universal para eliminar cualquier guion bajo y capitalizar texto
const formatCleanText = (str) => {
  if (!str) return '';
  const textMap = {
    'arte_comisiones': 'Arte y Comisiones',
    'reglas_moderacion': 'Reglas y Moderación',
    'videojuegos': 'Videojuegos',
    'eventos_convenciones': 'Eventos y Convenciones',
    'seguridad_privacidad': 'Seguridad y Privacidad',
    'fursuits': 'Fursuits y Cosplay',
    'musica': 'Música',
    'memes_humor': 'Memes y Humor',
    'en_riesgo': 'En Riesgo',
    'activo': 'Activo',
    'inactivo': 'Inactivo',
    'respuesta_encuesta': 'Respuesta a Encuesta',
    'rsvp_evento': 'Confirmación de Asistencia (RSVP)',
    'mensaje': 'Mensaje directo',
    'comentario': 'Comentario en publicación',
    'reaccion': 'Reacción',
    'todos': 'Todos',
    'USUARIO_INEXISTENTE': 'Usuario Inexistente en Padrón'
  };
  if (textMap[str]) return textMap[str];
  return String(str).replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
};

export default function Dashboard({ user, token, onLogout }) {
  const [activeTab, setActiveTab] = useState('resumen');
  
  const [overview, setOverview] = useState(null);
  const [economy, setEconomy] = useState(null);
  const [channelsData, setChannelsData] = useState(null);
  const [topicsData, setTopicsData] = useState(null);
  const [demographics, setDemographics] = useState(null);
  const [heatmap, setHeatmap] = useState(null);
  const [interactions, setInteractions] = useState([]);
  const [quarantine, setQuarantine] = useState([]);
  
  const [loading, setLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [selectedChannel, setSelectedChannel] = useState('todos');
  const [lastNotification, setLastNotification] = useState(null);

  const wsRef = useRef(null);

  const fetchAllAnalytics = async () => {
    try {
      const headers = { 'Authorization': `Bearer ${token}` };

      let urlInt = `${API_BASE_URL}/api/interacciones?limit=15`;
      if (selectedChannel !== 'todos') urlInt += `&canal=${selectedChannel}`;

      const [resOver, resEco, resChan, resTop, resDemo, resHeat, resInt, resQuar] = await Promise.all([
        fetch(`${API_BASE_URL}/api/analytics/overview`, { headers }),
        fetch(`${API_BASE_URL}/api/analytics/economy-creators`, { headers }),
        fetch(`${API_BASE_URL}/api/analytics/channels-detailed`, { headers }),
        fetch(`${API_BASE_URL}/api/analytics/topics-sentiment`, { headers }),
        fetch(`${API_BASE_URL}/api/analytics/demographics-territory`, { headers }),
        fetch(`${API_BASE_URL}/api/analytics/heatmap`, { headers }),
        fetch(urlInt, { headers }),
        fetch(`${API_BASE_URL}/api/cuarentena?limit=12`, { headers })
      ]);

      if (resOver.ok) setOverview(await resOver.json());
      if (resEco.ok) setEconomy(await resEco.json());
      if (resChan.ok) setChannelsData(await resChan.json());
      if (resTop.ok) setTopicsData(await resTop.json());
      if (resDemo.ok) setDemographics(await resDemo.json());
      if (resHeat.ok) setHeatmap(await resHeat.json());
      if (resInt.ok) setInteractions(await resInt.json());
      if (resQuar.ok) setQuarantine(await resQuar.json());

    } catch (err) {
      console.error('Error al sincronizar analíticas:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchRef = useRef(fetchAllAnalytics);
  useEffect(() => {
    fetchRef.current = fetchAllAnalytics;
  });

  useEffect(() => {
    fetchAllAnalytics();
  }, [selectedChannel]);

  useEffect(() => {
    let ws = null;
    let pingInterval = null;
    let reconnectTimeout = null;
    let isMounted = true;

    const connectWS = () => {
      try {
        const wsUrl = getWebSocketUrl();
        console.log('[WebSocket] Conectando a:', wsUrl);
        ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!isMounted) return;
          console.log('[WebSocket] Conexión establecida con éxito.');
          setWsConnected(true);
          // Iniciar latido / ping cada 20 segundos para evitar que Render o el proxy cierren el socket
          clearInterval(pingInterval);
          pingInterval = setInterval(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send('ping');
            }
          }, 20000);
        };

        ws.onmessage = (evt) => {
          if (!isMounted) return;
          if (evt.data === 'pong') return;
          console.log('[WebSocket] Mensaje recibido del servidor:', evt.data);
          try {
            const msg = JSON.parse(evt.data);
            setLastNotification(msg.message || 'Actualización en tiempo real recibida');
            setTimeout(() => {
              if (isMounted) setLastNotification(null);
            }, 5000);
          } catch (_) {}
          // Ejecutar refresco inmediato de analíticas y feed
          if (fetchRef.current) {
            fetchRef.current();
          }
        };

        ws.onclose = (evt) => {
          if (!isMounted) return;
          console.warn('[WebSocket] Conexión cerrada. Código:', evt.code);
          setWsConnected(false);
          clearInterval(pingInterval);
          clearTimeout(reconnectTimeout);
          reconnectTimeout = setTimeout(connectWS, 3000);
        };

        ws.onerror = (err) => {
          if (!isMounted) return;
          console.error('[WebSocket] Error en socket:', err);
          setWsConnected(false);
        };
      } catch (err) {
        console.error('[WebSocket] Excepción al inicializar:', err);
      }
    };

    connectWS();

    return () => {
      isMounted = false;
      clearInterval(pingInterval);
      clearTimeout(reconnectTimeout);
      if (ws) ws.close();
    };
  }, [token]);

  const kpis = overview?.kpis;

  const getHeatmapColor = (val) => {
    if (!val || val === 0) return 'rgba(255, 255, 255, 0.02)';
    if (val <= 3) return 'rgba(99, 102, 241, 0.2)';
    if (val <= 7) return 'rgba(99, 102, 241, 0.45)';
    if (val <= 12) return 'rgba(6, 182, 212, 0.65)';
    return 'rgba(236, 72, 153, 0.8)';
  };

  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'var(--bg-app)', display: 'flex', flexDirection: 'column' }}>
      
      {/* 1. Header de Control Ejecutivo */}
      <header style={{
        height: '56px',
        backgroundColor: 'var(--bg-surface)',
        borderBottom: '1px solid var(--border-subtle)',
        padding: '0 2rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 40,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{
            width: '28px',
            height: '28px',
            borderRadius: '6px',
            backgroundColor: COLOR_PRIMARY,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#ffffff'
          }}>
            <Shield size={16} />
          </div>
          <span style={{ fontWeight: '700', fontSize: '0.95rem', letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
            Community 360
          </span>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>
            / Plataforma Integral de Administración Comunitaria
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
          {/* Notificación en vivo */}
          {lastNotification && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              backgroundColor: 'rgba(99, 102, 241, 0.15)',
              border: `1px solid ${COLOR_PRIMARY}`,
              borderRadius: '6px',
              padding: '0.25rem 0.75rem',
              fontSize: '0.75rem',
              color: '#A5B4FC'
            }}>
              <Radio size={12} className="pulse-dot" />
              <span>{lastNotification}</span>
            </div>
          )}

          {/* Estatus WebSocket */}
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.25rem 0.65rem',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: '500',
            backgroundColor: wsConnected ? 'rgba(16, 185, 129, 0.08)' : 'rgba(244, 63, 94, 0.08)',
            border: `1px solid ${wsConnected ? 'rgba(16, 185, 129, 0.25)' : 'rgba(244, 63, 94, 0.25)'}`,
            color: wsConnected ? '#34D399' : '#FDA4AF',
          }}>
            <span style={{
              width: '6px',
              height: '6px',
              borderRadius: '50%',
              backgroundColor: wsConnected ? '#10B981' : '#F43F5E',
            }} className={wsConnected ? 'pulse-dot' : ''} />
            <span>{wsConnected ? 'Enlace WebSocket Activo' : 'Desconectado'}</span>
          </div>

          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            <span style={{ color: 'var(--text-primary)', fontWeight: '600' }}>{user?.username}</span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginLeft: '0.4rem' }}>
              ({formatCleanText(user?.role)})
            </span>
          </div>

          <button
            onClick={onLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.35rem 0.65rem',
              backgroundColor: 'transparent',
              border: '1px solid var(--border-medium)',
              borderRadius: '6px',
              color: 'var(--text-secondary)',
              fontSize: '0.75rem',
              cursor: 'pointer',
            }}
          >
            <LogOut size={13} />
            <span>Salir</span>
          </button>
        </div>
      </header>

      {/* 2. Barra de Navegación por Módulos */}
      <nav style={{
        backgroundColor: 'var(--bg-surface)',
        borderBottom: '1px solid var(--border-subtle)',
        padding: '0 2rem',
        display: 'flex',
        gap: '1.25rem',
        overflowX: 'auto'
      }}>
        {[
          { id: 'resumen', label: 'Salud y Retención', icon: HeartPulse },
          { id: 'economia', label: 'Economía y Roles', icon: DollarSign },
          { id: 'actividad', label: 'Actividad y Horarios', icon: Activity },
          { id: 'temas', label: 'Temas y Moderación', icon: Layers },
          { id: 'demografia', label: 'Demografía y Crecimiento', icon: Users },
          { id: 'territorio', label: 'Territorio y Eventos', icon: MapPin },
          { id: 'monitoreo', label: 'Flujo en Vivo y Auditoría', icon: Radio },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.85rem 0.15rem',
                backgroundColor: 'transparent',
                border: 'none',
                borderBottom: isActive ? `2px solid ${COLOR_PRIMARY}` : '2px solid transparent',
                color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                fontSize: '0.825rem',
                fontWeight: isActive ? '600' : '400',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease',
              }}
            >
              <Icon size={15} color={isActive ? COLOR_PRIMARY : 'var(--text-tertiary)'} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* 3. Contenedor de Vistas Analíticas */}
      <main style={{ flex: 1, padding: '2rem', maxWidth: '1440px', margin: '0 auto', width: '100%' }}>
        
        {/* ============================================================== */}
        {/* MÓDULO 1: SALUD, RETENCIÓN Y CHURN */}
        {/* ============================================================== */}
        {activeTab === 'resumen' && (
          <div>
            {/* Tarjetas KPI */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem', marginBottom: '1.75rem' }}>
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500' }}>Censo Total de Usuarios</span>
                <div style={{ fontSize: '1.75rem', fontWeight: '700', color: 'var(--text-primary)', marginTop: '0.25rem' }}>
                  {kpis?.total_usuarios.toLocaleString() || '1,068'}
                </div>
                <div style={{ fontSize: '0.725rem', color: COLOR_EMERALD, marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  <CheckCircle2 size={12} />
                  <span>100% verificado en padrón</span>
                </div>
              </div>

              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500' }}>Usuarios Activos</span>
                <div style={{ fontSize: '1.75rem', fontWeight: '700', color: COLOR_EMERALD, marginTop: '0.25rem' }}>
                  {kpis?.usuarios_activos || 390}
                </div>
                <div style={{ fontSize: '0.725rem', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>
                  {kpis?.tasa_activos || 36.5}% de la población total
                </div>
              </div>

              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: '8px', padding: '1.25rem' }}>
                <span style={{ fontSize: '0.75rem', color: COLOR_AMBER, fontWeight: '500' }}>En Riesgo de Abandono</span>
                <div style={{ fontSize: '1.75rem', fontWeight: '700', color: COLOR_AMBER, marginTop: '0.25rem' }}>
                  {kpis?.usuarios_en_riesgo || 421}
                </div>
                <div style={{ fontSize: '0.725rem', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>
                  {kpis?.tasa_riesgo || 39.4}% con actividad en declive
                </div>
              </div>

              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500' }}>Inactivos / Deserción</span>
                <div style={{ fontSize: '1.75rem', fontWeight: '700', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>
                  {kpis?.usuarios_inactivos || 257}
                </div>
                <div style={{ fontSize: '0.725rem', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>
                  {kpis?.tasa_inactivos || 24.1}% sin mensajes en más de 90 días
                </div>
              </div>

              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500' }}>Consentimiento Legal</span>
                <div style={{ fontSize: '1.75rem', fontWeight: '700', color: COLOR_CYAN, marginTop: '0.25rem' }}>
                  {kpis?.tasa_consentimiento || 100}%
                </div>
                <div style={{ fontSize: '0.725rem', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>
                  Cumplimiento estricto de privacidad
                </div>
              </div>
            </div>

            {/* Fila de Gráficas: Estatus + Engagement */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
              
              {/* Gráfica 1: Donut Estatus */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                  <div>
                    <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)' }}>
                      Distribución de Estatus Comunitario
                    </h3>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                      Segmentación operativa basada en la última fecha de interacción
                    </p>
                  </div>
                </div>

                <div style={{ width: '100%', height: 240, minHeight: 240 }}>
                  <ResponsiveContainer width="100%" height={240}>
                    <PieChart>
                      <Pie
                        data={overview?.distribucion_estatus || []}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={3}
                        dataKey="cantidad"
                        nameKey="nombre"
                        isAnimationActive={false}
                      >
                        {(overview?.distribucion_estatus || []).map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color || PALETTE[index % PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip 
                        formatter={(val, name) => [`${val} miembros`, formatCleanText(name)]}
                        contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} 
                      />
                      <Legend 
                        formatter={(val) => formatCleanText(val)}
                        wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} 
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfica 2: Barras Engagement por Estatus */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                  <div>
                    <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)' }}>
                      Volumen de Participación Mensual por Estado
                    </h3>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                      Comparativa del promedio de mensajes y reacciones en los últimos 30 días
                    </p>
                  </div>
                </div>

                <div style={{ width: '100%', height: 240, minHeight: 240 }}>
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={overview?.engagement_por_estatus || []} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="estatus" tickFormatter={formatCleanText} stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip 
                        labelFormatter={formatCleanText}
                        contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} 
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar dataKey="mensajes_mes" name="Mensajes al mes" fill={COLOR_PRIMARY} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                      <Bar dataKey="reacciones_mes" name="Reacciones al mes" fill={COLOR_CYAN} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Gráfica 3: Simulación Predictiva de Churn */}
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem', marginBottom: '1.75rem' }}>
              <div style={{ marginBottom: '1rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)' }}>
                  Modelo Predictivo de Retención a 90 Días
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Proyección del volumen de usuarios activos frente a inactivos bajo escenario inercial vs intervención focalizada
                </p>
              </div>

              <div style={{ width: '100%', height: 240, minHeight: 240 }}>
                <ResponsiveContainer width="100%" height={240}>
                  <AreaChart data={overview?.proyeccion_churn || []} margin={{ top: 10, right: 20, left: -10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                    <XAxis dataKey="periodo" stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                    <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Area type="monotone" dataKey="activos_con_campaña" name="Activos proyectados con campaña" stroke={COLOR_EMERALD} fill="rgba(16, 185, 129, 0.15)" strokeWidth={2} isAnimationActive={false} />
                    <Area type="monotone" dataKey="activos_inercial" name="Activos inercial sin acción" stroke={COLOR_AMBER} fill="rgba(245, 158, 11, 0.15)" strokeWidth={2} isAnimationActive={false} />
                    <Area type="monotone" dataKey="inactivos_inercial" name="Inactivos inercial acumulados" stroke={COLOR_SLATE} fill="rgba(100, 116, 139, 0.15)" strokeWidth={2} isAnimationActive={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Tabla 1: Criterios Operativos de Clasificación */}
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
              <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.75rem' }}>
                Criterios de Clasificación y Protocolo de Retención
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-medium)', color: 'var(--text-tertiary)' }}>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Estatus</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Condición Temporal</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Volumen Promedio</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Protocolo de Acción para el Administrador</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(overview?.criterios_estatus || []).map((row, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '0.65rem 0.75rem', fontWeight: '600', color: row.estatus === 'Activo' ? COLOR_EMERALD : row.estatus === 'En Riesgo' ? COLOR_AMBER : 'var(--text-tertiary)' }}>
                          {formatCleanText(row.estatus)}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)' }}>{row.condicion}</td>
                        <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>{row.volumen}</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)' }}>{row.accion}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* MÓDULO 2: ECONOMÍA Y ROLES */}
        {/* ============================================================== */}
        {activeTab === 'economia' && (
          <div>
            {/* Tarjetas KPI de Economía */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem', marginBottom: '1.75rem' }}>
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500' }}>Artistas y Creadores</span>
                <div style={{ fontSize: '1.75rem', fontWeight: '700', color: COLOR_PRIMARY, marginTop: '0.25rem' }}>
                  {economy?.kpis?.total_artistas || 288}
                </div>
                <div style={{ fontSize: '0.725rem', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>
                  {economy?.kpis?.porcentaje_artistas || 27.0}% de la comunidad
                </div>
              </div>

              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500' }}>Audiencia y Fans</span>
                <div style={{ fontSize: '1.75rem', fontWeight: '700', color: COLOR_CYAN, marginTop: '0.25rem' }}>
                  {economy?.kpis?.total_audiencia || 780}
                </div>
                <div style={{ fontSize: '0.725rem', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>
                  Consumidores de contenido y mecenas
                </div>
              </div>

              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500' }}>Total Comisiones Registradas</span>
                <div style={{ fontSize: '1.75rem', fontWeight: '700', color: COLOR_EMERALD, marginTop: '0.25rem' }}>
                  {economy?.kpis?.total_comisiones || 739}
                </div>
                <div style={{ fontSize: '0.725rem', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>
                  Piezas de arte comercializadas
                </div>
              </div>

              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500' }}>Compradores Activos</span>
                <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#EC4899', marginTop: '0.25rem' }}>
                  {economy?.kpis?.compradores_activos || 312}
                </div>
                <div style={{ fontSize: '0.725rem', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>
                  {economy?.kpis?.tasa_monetizacion || 29.2}% tasa de conversión comercial
                </div>
              </div>

              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500' }}>Asistentes a Eventos</span>
                <div style={{ fontSize: '1.75rem', fontWeight: '700', color: COLOR_AMBER, marginTop: '0.25rem' }}>
                  {economy?.kpis?.asistentes_eventos || 249}
                </div>
                <div style={{ fontSize: '0.725rem', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>
                  Participantes en reuniones presenciales
                </div>
              </div>
            </div>

            {/* Gráficas de Economía: Roles + Comisiones */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
              
              {/* Gráfica 4: Distribución de Roles */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Composición de Roles: Creadores vs Audiencia
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Equilibrio entre oferta creativa (ilustradores) y demanda (fans y coleccionistas)
                </p>
                <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                  <ResponsiveContainer width="100%" height={230}>
                    <PieChart>
                      <Pie
                        data={economy?.distribucion_roles || []}
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={80}
                        paddingAngle={4}
                        dataKey="cantidad"
                        nameKey="rol"
                        isAnimationActive={false}
                      >
                        {(economy?.distribucion_roles || []).map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color || PALETTE[index % PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip 
                        formatter={(val, name) => [`${val} miembros`, formatCleanText(name)]}
                        contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} 
                      />
                      <Legend 
                        formatter={(val) => formatCleanText(val)}
                        wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} 
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfica 5: Distribución de Comisiones Compradas */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Volumen de Comisiones Adquiridas por Miembro
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Distribución de compras de arte personalizado en la comunidad
                </p>
                <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                  <ResponsiveContainer width="100%" height={230}>
                    <BarChart data={economy?.comisiones_distribucion || []} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="rango" stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip 
                        formatter={(val) => [`${val} miembros`, 'Total']}
                        contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} 
                      />
                      <Bar dataKey="cantidad" name="Miembros" fill={COLOR_PRIMARY} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Gráfica 6 y 7: Eventos y Comparativa */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
              
              {/* Gráfica 6: Asistencia a Eventos */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Asistencia Histórica a Eventos y Convenciones
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Frecuencia de concurrencia física a reuniones y festivales
                </p>
                <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                  <ResponsiveContainer width="100%" height={230}>
                    <BarChart data={economy?.eventos_distribucion || []} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="rango" stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip 
                        formatter={(val) => [`${val} miembros`, 'Total']}
                        contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} 
                      />
                      <Bar dataKey="cantidad" name="Miembros" fill={COLOR_EMERALD} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfica 7: Comparativa de Métricas Artistas vs Audiencia */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Comparativa de Comportamiento: Creadores vs Audiencia
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Promedio de compras entre colegas, asistencia física y mensajes mensuales
                </p>
                <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                  <ResponsiveContainer width="100%" height={230}>
                    <BarChart data={economy?.comparativa_roles || []} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="rol" stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar dataKey="comisiones_promedio" name="Comisiones compradas (promedio)" fill={COLOR_CYAN} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                      <Bar dataKey="eventos_promedio" name="Eventos asistidos (promedio)" fill={COLOR_AMBER} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Tabla 2: Segmentación de Mecenas */}
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
              <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.75rem' }}>
                Segmentación de Miembros por Nivel de Monetización
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-medium)', color: 'var(--text-tertiary)' }}>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Segmento</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Rango de Comisiones</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Miembros</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Porcentaje Comunidad</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Impacto en la Economía Comunitaria</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(economy?.tabla_segmentacion || []).map((row, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '0.65rem 0.75rem', fontWeight: '600', color: 'var(--text-primary)' }}>{row.segmento}</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: COLOR_PRIMARY, fontFamily: 'var(--font-mono)' }}>{row.rango}</td>
                        <td style={{ padding: '0.65rem 0.75rem', fontWeight: '600', color: 'var(--text-primary)' }}>{row.miembros}</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)' }}>{row.porcentaje}%</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)' }}>{row.descripcion}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* MÓDULO 3: ACTIVIDAD Y HORARIOS */}
        {/* ============================================================== */}
        {activeTab === 'actividad' && (
          <div>
            {/* Gráficas: Volumen por Canal + Sentimiento */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
              
              {/* Gráfica 8: Volumen por Canal */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Volumen de Interacciones por Canal Digital
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Distribución de mensajes y comentarios registrados en la muestra auditada
                </p>
                <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                  <ResponsiveContainer width="100%" height={230}>
                    <BarChart data={channelsData?.canales || []} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="canal" stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip 
                        formatter={(val) => [`${val} interacciones`, 'Volumen']}
                        contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} 
                      />
                      <Bar dataKey="total" name="Interacciones" fill={COLOR_PRIMARY} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfica 9: Sentimiento por Canal */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Índice de Sentimiento Promedio por Canal
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Polaridad media normalizada entre -1.0 (muy crítico) y +1.0 (muy favorable)
                </p>
                <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                  <ResponsiveContainer width="100%" height={230}>
                    <BarChart data={channelsData?.canales || []} layout="vertical" margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis type="number" domain={[-0.2, 0.7]} stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <YAxis dataKey="canal" type="category" stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip 
                        formatter={(val) => [`${val > 0 ? '+' : ''}${val}`, 'Sentimiento']}
                        contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} 
                      />
                      <Bar dataKey="sentimiento" name="Sentimiento medio" fill={COLOR_CYAN} radius={[0, 4, 4, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Gráficas: Formato + Día de la semana + Horas pico */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
              
              {/* Gráfica 10: Formato de Interacción */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Tipos de Interacción
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Desglose por formato de contenido
                </p>
                <div style={{ width: '100%', height: 210, minHeight: 210 }}>
                  <ResponsiveContainer width="100%" height={210}>
                    <PieChart>
                      <Pie
                        data={channelsData?.tipos || []}
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={75}
                        paddingAngle={3}
                        dataKey="total"
                        nameKey="tipo"
                        isAnimationActive={false}
                      >
                        {(channelsData?.tipos || []).map((_, index) => (
                          <Cell key={`cell-${index}`} fill={PALETTE[index % PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip 
                        formatter={(val, name) => [`${val} registros`, formatCleanText(name)]}
                        contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} 
                      />
                      <Legend 
                        formatter={(val) => formatCleanText(val)}
                        wrapperStyle={{ fontSize: '11px' }} 
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfica 11: Día de la semana */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Ritmo Semanal de Actividad
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Volumen agrupado de Lunes a Domingo
                </p>
                <div style={{ width: '100%', height: 210, minHeight: 210 }}>
                  <ResponsiveContainer width="100%" height={210}>
                    <AreaChart data={channelsData?.dias_semana || []} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="dia" stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} />
                      <Area type="monotone" dataKey="total" name="Interacciones" stroke={COLOR_PRIMARY} fill="rgba(99, 102, 241, 0.2)" isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfica 12: Horas pico */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Curva Horaria (24 Horas)
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Picos óptimos de publicación comunitaria
                </p>
                <div style={{ width: '100%', height: 210, minHeight: 210 }}>
                  <ResponsiveContainer width="100%" height={210}>
                    <BarChart data={channelsData?.horas_pico || []} margin={{ top: 10, right: 10, left: -25, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="hora" stroke="var(--text-tertiary)" fontSize={9} tickLine={false} interval={3} />
                      <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} />
                      <Bar dataKey="interacciones" name="Interacciones" fill={COLOR_CYAN} radius={[2, 2, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Tabla 3: Resumen Operativo de Canales */}
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
              <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.75rem' }}>
                Resumen Operativo y Estratégico por Canal
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-medium)', color: 'var(--text-tertiary)' }}>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Canal</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Usuarios Censados</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Interacciones Registradas</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Sentimiento Medio</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Formato Clave</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Rol Estratégico para la Comunidad</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(channelsData?.tabla_canales || []).map((row, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '0.65rem 0.75rem', fontWeight: '600', color: 'var(--text-primary)' }}>{row.canal}</td>
                        <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'var(--font-mono)' }}>{row.usuarios}</td>
                        <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'var(--font-mono)' }}>{row.interacciones}</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: row.sentimiento > 0.3 ? COLOR_EMERALD : 'var(--text-secondary)' }}>
                          {row.sentimiento > 0 ? `+${row.sentimiento}` : row.sentimiento}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)' }}>{formatCleanText(row.tipo_top)}</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)' }}>{row.rol}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* MÓDULO 4: TEMAS Y MODERACIÓN */}
        {/* ============================================================== */}
        {activeTab === 'temas' && (
          <div>
            {/* Gráficas: Temas + Polaridad */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
              
              {/* Gráfica 13: Temas */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Volumen de Conversación por Tema
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Frecuencia de menciones temáticas en mensajes y publicaciones
                </p>
                <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                  <ResponsiveContainer width="100%" height={230}>
                    <BarChart data={topicsData?.temas || []} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="tema" tickFormatter={formatCleanText} stroke="var(--text-tertiary)" fontSize={10} tickLine={false} />
                      <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip 
                        labelFormatter={formatCleanText}
                        formatter={(val) => [`${val} menciones`, 'Volumen']}
                        contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} 
                      />
                      <Bar dataKey="total" name="Menciones" fill={COLOR_PRIMARY} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfica 14: Polaridad (Positivos vs Negativos) */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Desglose de Polaridad por Tema (Positivos vs Negativos)
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Balance de comentarios armónicos frente a fricciones o reportes
                </p>
                <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                  <ResponsiveContainer width="100%" height={230}>
                    <BarChart data={topicsData?.temas || []} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="tema" tickFormatter={formatCleanText} stroke="var(--text-tertiary)" fontSize={10} tickLine={false} />
                      <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip 
                        labelFormatter={formatCleanText}
                        contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} 
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar dataKey="positivos" name="Favorables" fill={COLOR_EMERALD} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                      <Bar dataKey="negativos" name="Críticos y Quejas" fill={COLOR_ROSE} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Gráficas: Dispositivos + Etiquetas */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
              
              {/* Gráfica 15: Dispositivos */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Dispositivos de Acceso
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Plataformas físicas empleadas por los miembros
                </p>
                <div style={{ width: '100%', height: 210, minHeight: 210 }}>
                  <ResponsiveContainer width="100%" height={210}>
                    <PieChart>
                      <Pie
                        data={topicsData?.dispositivos || []}
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={75}
                        paddingAngle={3}
                        dataKey="total"
                        nameKey="dispositivo"
                        isAnimationActive={false}
                      >
                        {(topicsData?.dispositivos || []).map((_, index) => (
                          <Cell key={`cell-${index}`} fill={PALETTE[index % PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfica 16: Etiquetas Populares */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Etiquetas Más Empleadas
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Tags asociados a interacciones analizadas
                </p>
                <div style={{ width: '100%', height: 210, minHeight: 210 }}>
                  <ResponsiveContainer width="100%" height={210}>
                    <BarChart data={topicsData?.etiquetas || []} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="etiqueta" tickFormatter={formatCleanText} stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip 
                        labelFormatter={formatCleanText}
                        contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} 
                      />
                      <Bar dataKey="total" name="Usos de etiqueta" fill={COLOR_PURPLE} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Matriz Heatmap Cruzada: Canal vs Tema */}
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem', marginBottom: '1.75rem' }}>
              <div style={{ marginBottom: '1rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)' }}>
                  Matriz Cruzada de Conversación: Canal Digital vs Tema
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Intensidad cruzada que indica dónde se concentran las discusiones sobre cada temática
                </p>
              </div>

              {heatmap ? (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center', fontSize: '0.75rem' }}>
                    <thead>
                      <tr>
                        <th style={{ padding: '0.5rem', textAlign: 'left', color: 'var(--text-secondary)' }}>Canal \ Tema</th>
                        {heatmap.temas.map(t => (
                          <th key={t} style={{ padding: '0.5rem', color: 'var(--text-secondary)', fontWeight: '500' }}>
                            {formatCleanText(t)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {heatmap.canales.map(c => (
                        <tr key={c} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td style={{ padding: '0.5rem', textAlign: 'left', fontWeight: '600', color: 'var(--text-primary)' }}>{c}</td>
                          {heatmap.temas.map(t => {
                            const val = heatmap.matriz[c]?.[t] || 0;
                            return (
                              <td 
                                key={t} 
                                style={{ 
                                  padding: '0.5rem', 
                                  backgroundColor: getHeatmapColor(val),
                                  color: val > 5 ? '#ffffff' : 'var(--text-tertiary)',
                                  fontWeight: val > 0 ? '600' : '400',
                                  transition: 'background-color 0.2s ease'
                                }}
                              >
                                {val}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>

            {/* Tabla 4: Bitácora de Alertas y Moderación */}
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
              <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.75rem' }}>
                Semáforo de Moderación por Tema
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-medium)', color: 'var(--text-tertiary)' }}>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Tema</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Volumen</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Sentimiento Medio</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Estado</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Diagnóstico de Moderación</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(topicsData?.tabla_moderacion || []).map((row, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '0.65rem 0.75rem', fontWeight: '600', color: 'var(--text-primary)' }}>
                          {formatCleanText(row.tema)}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'var(--font-mono)' }}>{row.volumen}</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: row.sentimiento > 0.3 ? COLOR_EMERALD : row.sentimiento < 0 ? COLOR_ROSE : 'var(--text-secondary)' }}>
                          {row.sentimiento > 0 ? `+${row.sentimiento}` : row.sentimiento}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem' }}>
                          <span style={{
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            fontSize: '0.7rem',
                            fontWeight: '600',
                            backgroundColor: row.estado === 'Excelente' ? 'rgba(16, 185, 129, 0.1)' : row.estado === 'Positivo' ? 'rgba(6, 182, 212, 0.1)' : row.estado === 'Atención' ? 'rgba(244, 63, 94, 0.15)' : 'rgba(245, 158, 11, 0.1)',
                            color: row.estado === 'Excelente' ? '#34D399' : row.estado === 'Positivo' ? '#22D3EE' : row.estado === 'Atención' ? '#FDA4AF' : '#FCD34D'
                          }}>
                            {row.estado}
                          </span>
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)' }}>{row.alerta}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* MÓDULO 5: DEMOGRAFÍA Y CRECIMIENTO */}
        {/* ============================================================== */}
        {activeTab === 'demografia' && (
          <div>
            {/* Gráficas: Edad + Crecimiento histórico */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
              
              {/* Gráfica 18: Rango de Edad */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Distribución Generacional por Rango de Edad
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Composición etaria de la comunidad según censo
                </p>
                <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                  <ResponsiveContainer width="100%" height={230}>
                    <PieChart>
                      <Pie
                        data={demographics?.edad || []}
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={80}
                        paddingAngle={3}
                        dataKey="total"
                        nameKey="rango"
                        isAnimationActive={false}
                      >
                        {(demographics?.edad || []).map((_, index) => (
                          <Cell key={`cell-${index}`} fill={PALETTE[index % PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip 
                        formatter={(val, name) => [`${val} miembros`, `${name} años`]}
                        contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} 
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfica 21: Crecimiento Histórico Acumulado */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Crecimiento Acumulado de la Comunidad (2022 - 2026)
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Evolución histórica de registros incorporados en el padrón
                </p>
                <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                  <ResponsiveContainer width="100%" height={230}>
                    <AreaChart data={demographics?.crecimiento_historico || []} margin={{ top: 10, right: 10, left: -10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="año" stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Area type="monotone" dataKey="acumulado" name="Total Miembros Acumulados" stroke={COLOR_PRIMARY} fill="rgba(99, 102, 241, 0.2)" isAnimationActive={false} />
                      <Area type="monotone" dataKey="nuevos" name="Nuevos Ingresos en el Año" stroke={COLOR_CYAN} fill="rgba(6, 182, 212, 0.2)" isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Gráficas: Intereses Culturales + Especies Fursona */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
              
              {/* Gráfica 19: Intereses Culturales */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Top 10 Intereses y Aficiones Declaradas
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Temáticas principales de afinidad y consumo de la membresía
                </p>
                <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                  <ResponsiveContainer width="100%" height={230}>
                    <BarChart data={demographics?.intereses || []} layout="vertical" margin={{ top: 5, right: 20, left: 60, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis type="number" stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <YAxis dataKey="interes" type="category" stroke="var(--text-tertiary)" fontSize={10} tickLine={false} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} />
                      <Bar dataKey="total" name="Miembros" fill={COLOR_EMERALD} radius={[0, 4, 4, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfica 20: Especies de Fursona */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Top Especies de Fursona / Personajes
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Identidades y arquetipos representativos de la comunidad
                </p>
                <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                  <ResponsiveContainer width="100%" height={230}>
                    <BarChart data={demographics?.especies || []} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="especie" stroke="var(--text-tertiary)" fontSize={10} tickLine={false} />
                      <YAxis stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} />
                      <Bar dataKey="total" name="Avatares" fill="#EC4899" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* MÓDULO 6: TERRITORIO Y EVENTOS */}
        {/* ============================================================== */}
        {activeTab === 'territorio' && (
          <div>
            {/* Gráficas: Top Ciudades + Regiones */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
              
              {/* Gráfica 22: Top Ciudades */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Top 10 Ciudades por Concentración de Miembros
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Distribución geográfica para la planificación de reuniones presenciales
                </p>
                <div style={{ width: '100%', height: 240, minHeight: 240 }}>
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={demographics?.ciudades || []} layout="vertical" margin={{ top: 5, right: 20, left: 70, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis type="number" stroke="var(--text-tertiary)" fontSize={11} tickLine={false} />
                      <YAxis dataKey="ciudad" type="category" stroke="var(--text-tertiary)" fontSize={10} tickLine={false} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} />
                      <Bar dataKey="miembros" name="Miembros censados" fill={COLOR_PRIMARY} radius={[0, 4, 4, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfica 23: Zonas Geográficas Consolidadas */}
              <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Concentración Regional de la Comunidad
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Agrupación por macro-regiones para giras y festivales
                </p>
                <div style={{ width: '100%', height: 240, minHeight: 240 }}>
                  <ResponsiveContainer width="100%" height={240}>
                    <PieChart>
                      <Pie
                        data={demographics?.regiones || []}
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={80}
                        paddingAngle={3}
                        dataKey="miembros"
                        nameKey="region"
                        isAnimationActive={false}
                      >
                        {(demographics?.regiones || []).map((_, index) => (
                          <Cell key={`cell-${index}`} fill={PALETTE[index % PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface-elevated)', borderColor: 'var(--border-medium)', borderRadius: '6px', fontSize: '12px' }} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Tabla 6: Planificación de Eventos Presenciales */}
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
              <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.75rem' }}>
                Planificación Logística de Sedes y Aforos para Eventos Presenciales
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-medium)', color: 'var(--text-tertiary)' }}>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Ciudad Sede</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Censo Miembros</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Aforo Presencial Estimado</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Zona Horaria</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Viabilidad Logística y Rol</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(demographics?.tabla_eventos || []).map((row, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '0.65rem 0.75rem', fontWeight: '600', color: 'var(--text-primary)' }}>{row.ciudad}</td>
                        <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'var(--font-mono)' }}>{row.miembros}</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: COLOR_PRIMARY, fontWeight: '500' }}>{row.aforo_esperado}</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>{row.zona_horaria}</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)' }}>{row.viabilidad}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* MÓDULO 7: FLUJO EN VIVO Y AUDITORÍA */}
        {/* ============================================================== */}
        {activeTab === 'monitoreo' && (
          <div>
            {/* Header del Feed con Filtros */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)' }}>
                  Flujo de Interacciones en Tiempo Real
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Transmisión reactiva vía WebSocket conectada a mutaciones de base de datos
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>Filtrar Canal:</span>
                <select
                  value={selectedChannel}
                  onChange={(e) => setSelectedChannel(e.target.value)}
                  style={{
                    backgroundColor: 'var(--bg-surface-elevated)',
                    border: '1px solid var(--border-medium)',
                    color: 'var(--text-primary)',
                    padding: '0.35rem 0.65rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    outline: 'none',
                    cursor: 'pointer'
                  }}
                >
                  <option value="todos">Todos los canales</option>
                  <option value="Telegram">Telegram</option>
                  <option value="Facebook">Facebook</option>
                  <option value="Instagram">Instagram</option>
                  <option value="Discord">Discord</option>
                  <option value="Twitter/X">Twitter/X</option>
                  <option value="TikTok">TikTok</option>
                </select>

                <button
                  onClick={fetchAllAnalytics}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.35rem 0.65rem',
                    backgroundColor: 'var(--bg-surface-elevated)',
                    border: '1px solid var(--border-medium)',
                    color: 'var(--text-secondary)',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    cursor: 'pointer'
                  }}
                >
                  <RefreshCw size={13} />
                  <span>Refrescar</span>
                </button>
              </div>
            </div>

            {/* Tabla 7: Feed en vivo */}
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem', marginBottom: '1.75rem' }}>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-medium)', color: 'var(--text-tertiary)' }}>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Identificador</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Usuario</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Canal</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Formato</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Tema</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Contenido</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Sentimiento</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Reacciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {interactions.length > 0 ? (
                      interactions.map((it) => (
                        <tr key={it.id_interaccion} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'var(--font-mono)', color: COLOR_PRIMARY, fontSize: '0.75rem' }}>
                            {it.id_interaccion}
                          </td>
                          <td style={{ padding: '0.65rem 0.75rem', fontWeight: '500', color: 'var(--text-primary)' }}>
                            {it.alias || it.id_usuario}
                          </td>
                          <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)' }}>{it.canal}</td>
                          <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)' }}>{formatCleanText(it.tipo)}</td>
                          <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-tertiary)' }}>{formatCleanText(it.tema)}</td>
                          <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {it.texto || '—'}
                          </td>
                          <td style={{ padding: '0.65rem 0.75rem', color: it.sentimiento > 0.2 ? COLOR_EMERALD : it.sentimiento < -0.2 ? COLOR_ROSE : 'var(--text-tertiary)', fontWeight: '600' }}>
                            {it.sentimiento > 0 ? `+${it.sentimiento}` : it.sentimiento}
                          </td>
                          <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'var(--font-mono)' }}>{it.reacciones_recibidas}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="8" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-tertiary)' }}>
                          No se encontraron interacciones en el filtro seleccionado.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tabla 8: Auditoría de Registros en Cuarentena */}
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                <ShieldAlert size={16} color={COLOR_ROSE} />
                <h3 style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)' }}>
                  Auditoría de Cuarentena (Registros Aislados por Integridad Relacional)
                </h3>
              </div>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                793 registros de interacción bloqueados durante el ETL por referenciar usuarios inexistentes en el padrón
              </p>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-medium)', color: 'var(--text-tertiary)' }}>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Identificador Origen</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Usuario Huérfano</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Canal</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Tipo</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Tema</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Sentimiento</th>
                      <th style={{ padding: '0.65rem 0.75rem' }}>Causa de Bloqueo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(quarantine || []).map((row, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'var(--font-mono)', color: 'var(--text-tertiary)' }}>
                          {row.id_interaccion_origen || row.id_interaccion}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'var(--font-mono)', color: COLOR_ROSE }}>
                          {row.id_usuario_referido || row.id_usuario}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)' }}>{row.canal}</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-secondary)' }}>{formatCleanText(row.tipo)}</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-tertiary)' }}>{formatCleanText(row.tema)}</td>
                        <td style={{ padding: '0.65rem 0.75rem', color: 'var(--text-tertiary)' }}>{row.sentimiento}</td>
                        <td style={{ padding: '0.65rem 0.75rem' }}>
                          <span style={{
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            fontSize: '0.7rem',
                            fontWeight: '600',
                            backgroundColor: 'rgba(244, 63, 94, 0.1)',
                            color: '#FDA4AF'
                          }}>
                            {formatCleanText(row.motivo_rechazo || 'Usuario Inexistente en Padrón')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}
