# COMMUNITY 360

Plataforma analítica integral y observabilidad comunitaria en tiempo real con persistencia en la nube sobre **Azure SQL Database**.

Desarrollada para la asignatura **Bases de Datos en la Nube (Unidad III)** en la **Universidad Tecnológica Metropolitana (UTM)** — Licenciatura en Ingeniería en Tecnologías de la Información e Innovación Digital (**LITIID**).

---

## 🏛️ Arquitectura del Sistema

* **Base de Datos en la Nube:** Azure SQL Database (Serverless Compute Tier, Gen5 vCore, motor relacional T-SQL con cifrado TLS 1.2 forzado).
* **Backend:** FastAPI (Python 3.13), Uvicorn ASGI, conector `pyodbc` con Microsoft ODBC Driver 18 for SQL Server, `PyJWT` para gestión de tokens HS256 y `passlib[bcrypt]` para hashing con salting.
* **Frontend:** React 19 + Vite 8, Recharts 3.11, Lucide React, CSS Variables nativas en tema oscuro (`#0B0F17`).
* **Capa de Tiempo Real:** WebSockets nativos (`ws://` / `wss://`) con sincronización reactiva de eventos `CREATED`, `UPDATED` y `DELETED`.
* **Pruebas y Evaluación:** Postman Collection preconfigurada para pruebas de mutación en vivo.

---

## 📊 Módulos del Dashboard Analítico

1. **Salud y Retención:** Censo total (1,068), usuarios activos (390), en riesgo de abandono (421) e inactivos (257). Gráfica de dona de estatus, engagement comparativo mensual y **Modelo Predictivo de Churn a 90 días** (escenario inercial vs rescate con campaña).
2. **Economía y Roles:** Balance de oferta creativa (288 artistas | 27%) frente a demanda (780 fans | 73%), comisiones comercializadas (739 piezas), compradores activos (312 | 29.2% de conversión) y segmentación de mecenas.
3. **Actividad y Horarios:** Volumen de interacción por canal digital (Telegram, Facebook, Instagram, TikTok, Twitter/X, Discord), sentimiento medio por plataforma, curva semanal de actividad y gráfica horaria 24h para picos de publicación.
4. **Temas y Moderación:** Volumen temático, desglose de polaridad (comentarios favorables vs críticos/quejas), dispositivos de acceso (Android 68.1%, iOS 20.3%, Web 11.6%), tags más usados y matriz Heatmap cruzada Canal vs Tema.
5. **Demografía y Crecimiento:** Distribución etaria generacional (50% de 18-24 años), **crecimiento histórico acumulado de 2022 a 2026** (de 146 a 1,068 miembros), aficiones culturales y especies de avatar representativas.
6. **Territorio y Eventos:** Inteligencia territorial para eventos y meetups presenciales con cálculo de aforo estimado (CDMX 172 miembros, Mérida 135, Guadalajara 86, Monterrey 78, Cancún 51, etc.) y zonas horarias oficiales.
7. **Flujo en Vivo y Auditoría:** Feed reactivo en tiempo real conectado a WebSockets y tabla de auditoría forense con 793 registros de interacción aislados por el ETL para garantizar la integridad referencial (`USUARIO_INEXISTENTE`).

---

## 🚀 Despliegue y Ejecución Local

### Prerrequisitos
* Python 3.11+
* Node.js 18+
* Microsoft ODBC Driver 18 for SQL Server

### 1. Backend
```bash
cd backend
python -m venv .venv
# Activar entorno virtual
# Windows: .venv\Scripts\activate
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
python main.py
```
El servidor backend iniciará en `http://127.0.0.1:8000`.

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
La aplicación web se abrirá en `http://localhost:5174`.

---

## 🔐 Credenciales de Evaluación

| Rol | Usuario / Correo | Contraseña |
| :--- | :--- | :--- |
| **Docente Evaluador** | `lizandro.reyes` o `lizandro.reyes@utmetropolitana.edu.mx` | `lizandr0_reye$` |
| **Administrador** | `admin` | `Admin123!` |

---

## 📡 Catálogo de Endpoints REST

* `POST /api/auth/login` - Autenticación y emisión de JWT.
* `GET /api/auth/me` - Perfil y claims del usuario activo.
* `POST /api/auth/logout` - Cierre de sesión.
* `GET /api/analytics/overview` - KPIs globales y proyección de retención.
* `GET /api/analytics/economy-creators` - Roles, comisiones y mecenas.
* `GET /api/analytics/channels-detailed` - Métricas de canales y temporalidad.
* `GET /api/analytics/topics-sentiment` - Polaridad de temas y moderación.
* `GET /api/analytics/demographics-territory` - Demografía, crecimiento y sedes.
* `GET /api/analytics/heatmap` - Matriz bidimensional Canal vs Tema.
* `GET /api/interacciones` - Feed paginado con filtros.
* `GET /api/cuarentena` - Auditoría de registros aislados en ETL.
* `POST /api/interacciones` - Registro con validación referencial y broadcast WebSocket.
* `PUT /api/interacciones/{id}` - Modificación en tiempo real.
* `DELETE /api/interacciones/{id}` - Eliminación en cascada.
* `WebSocket /ws` - Canal full-duplex de difusión reactiva.
