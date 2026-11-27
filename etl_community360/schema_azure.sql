-- Esquema de Community 360 para Azure SQL Database (SQL Server).
-- Es seguro ejecutarlo varias veces: cada tabla se crea solo si no existe.

IF OBJECT_ID('dbo.dispositivos', 'U') IS NULL
CREATE TABLE dbo.dispositivos (
    id_dispositivo TINYINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_dispositivos PRIMARY KEY,
    nombre         VARCHAR(15) NOT NULL CONSTRAINT uq_dispositivos_nombre UNIQUE
);
GO

IF OBJECT_ID('dbo.etiquetas', 'U') IS NULL
CREATE TABLE dbo.etiquetas (
    id_etiqueta SMALLINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_etiquetas PRIMARY KEY,
    nombre      VARCHAR(20) NOT NULL CONSTRAINT uq_etiquetas_nombre UNIQUE
);
GO

IF OBJECT_ID('dbo.usuarios', 'U') IS NULL
CREATE TABLE dbo.usuarios (
    id_usuario           CHAR(7)       NOT NULL CONSTRAINT pk_usuarios PRIMARY KEY,
    alias                NVARCHAR(50)  NOT NULL CONSTRAINT uq_usuarios_alias UNIQUE,
    fecha_ingreso        DATE          NOT NULL,
    rango_edad           VARCHAR(5)    NOT NULL
        CONSTRAINT ck_usuarios_rango CHECK (rango_edad IN ('18-24','25-31','32-38','39+')),
    especie_fursona      NVARCHAR(30)  NOT NULL,
    interes_principal    NVARCHAR(40)  NOT NULL,
    plataforma_principal VARCHAR(20)   NOT NULL
        CONSTRAINT ck_usuarios_plataforma CHECK (plataforma_principal IN
            ('Telegram','Discord','TikTok','Instagram','Facebook','Twitter/X')),
    es_artista           BIT           NOT NULL,
    mensajes_30d         INT           NOT NULL CONSTRAINT ck_usuarios_mensajes CHECK (mensajes_30d >= 0),
    reacciones_30d       INT           NOT NULL CONSTRAINT ck_usuarios_reacciones CHECK (reacciones_30d >= 0),
    eventos_asistidos    INT           NOT NULL CONSTRAINT ck_usuarios_eventos CHECK (eventos_asistidos >= 0),
    comisiones_compradas INT           NOT NULL CONSTRAINT ck_usuarios_comisiones CHECK (comisiones_compradas >= 0),
    sentimiento_promedio DECIMAL(4,3)  NOT NULL
        CONSTRAINT ck_usuarios_sentimiento CHECK (sentimiento_promedio BETWEEN -1 AND 1),
    ultima_actividad     DATE          NOT NULL,
    estatus              VARCHAR(10)   NOT NULL
        CONSTRAINT ck_usuarios_estatus CHECK (estatus IN ('activo','en_riesgo','inactivo')),
    consentimiento_datos BIT           NOT NULL,
    CONSTRAINT uq_usuarios_consent UNIQUE (id_usuario, consentimiento_datos)
);
GO

-- La ubicacion vive aparte y solo admite usuarios con consentimiento = 1.
IF OBJECT_ID('dbo.usuarios_ubicacion', 'U') IS NULL
CREATE TABLE dbo.usuarios_ubicacion (
    id_usuario           CHAR(7)       NOT NULL CONSTRAINT pk_usuarios_ubicacion PRIMARY KEY,
    consentimiento_datos BIT           NOT NULL
        CONSTRAINT df_ubicacion_consent DEFAULT 1
        CONSTRAINT ck_ubicacion_consent CHECK (consentimiento_datos = 1),
    pais                 NVARCHAR(40)  NOT NULL,
    estado               NVARCHAR(60)  NOT NULL,
    ciudad               NVARCHAR(60)  NOT NULL,
    latitud              DECIMAL(9,6)  NULL CONSTRAINT ck_ubicacion_lat CHECK (latitud BETWEEN -90 AND 90),
    longitud             DECIMAL(9,6)  NULL CONSTRAINT ck_ubicacion_lon CHECK (longitud BETWEEN -180 AND 180),
    zona_horaria         VARCHAR(50)   NOT NULL,
    CONSTRAINT fk_ubicacion_consent FOREIGN KEY (id_usuario, consentimiento_datos)
        REFERENCES dbo.usuarios (id_usuario, consentimiento_datos)
);
GO

IF OBJECT_ID('dbo.interacciones', 'U') IS NULL
CREATE TABLE dbo.interacciones (
    id_interaccion       CHAR(8)       NOT NULL CONSTRAINT pk_interacciones PRIMARY KEY,
    id_usuario           CHAR(7)       NOT NULL,
    id_dispositivo       TINYINT       NOT NULL,
    fecha_hora           DATETIME2(0)  NOT NULL,
    canal                VARCHAR(20)   NOT NULL
        CONSTRAINT ck_inter_canal CHECK (canal IN
            ('Telegram','Discord','TikTok','Instagram','Facebook','Twitter/X')),
    tipo                 VARCHAR(20)   NOT NULL
        CONSTRAINT ck_inter_tipo CHECK (tipo IN
            ('mensaje','comentario','reaccion','respuesta_encuesta','rsvp_evento')),
    texto                NVARCHAR(300) NULL,
    tema                 VARCHAR(30)   NOT NULL
        CONSTRAINT ck_inter_tema CHECK (tema IN
            ('arte_comisiones','eventos_convenciones','fursuits','memes_humor','musica',
             'reglas_moderacion','seguridad_privacidad','videojuegos')),
    sentimiento          DECIMAL(3,2)  NOT NULL CONSTRAINT ck_inter_sentimiento CHECK (sentimiento BETWEEN -1 AND 1),
    idioma               CHAR(2)       NOT NULL CONSTRAINT df_inter_idioma DEFAULT 'es',
    longitud_texto       AS CAST(ISNULL(LEN(texto), 0) AS SMALLINT) PERSISTED,
    reacciones_recibidas INT           NOT NULL CONSTRAINT ck_inter_reacciones CHECK (reacciones_recibidas >= 0),
    actualizado_en       DATETIME2(0)  NULL,
    CONSTRAINT fk_inter_usuario     FOREIGN KEY (id_usuario)     REFERENCES dbo.usuarios (id_usuario),
    CONSTRAINT fk_inter_dispositivo FOREIGN KEY (id_dispositivo) REFERENCES dbo.dispositivos (id_dispositivo)
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_inter_usuario' AND object_id = OBJECT_ID('dbo.interacciones'))
    CREATE INDEX ix_inter_usuario ON dbo.interacciones (id_usuario);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_inter_fecha' AND object_id = OBJECT_ID('dbo.interacciones'))
    CREATE INDEX ix_inter_fecha ON dbo.interacciones (fecha_hora);
GO

IF OBJECT_ID('dbo.interaccion_etiqueta', 'U') IS NULL
CREATE TABLE dbo.interaccion_etiqueta (
    id_interaccion CHAR(8)  NOT NULL,
    id_etiqueta    SMALLINT NOT NULL,
    CONSTRAINT pk_interaccion_etiqueta PRIMARY KEY (id_interaccion, id_etiqueta),
    CONSTRAINT fk_ie_interaccion FOREIGN KEY (id_interaccion)
        REFERENCES dbo.interacciones (id_interaccion) ON DELETE CASCADE,
    CONSTRAINT fk_ie_etiqueta FOREIGN KEY (id_etiqueta) REFERENCES dbo.etiquetas (id_etiqueta)
);
GO

IF OBJECT_ID('dbo.bitacora_etl', 'U') IS NULL
CREATE TABLE dbo.bitacora_etl (
    id_ejecucion            INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_bitacora_etl PRIMARY KEY,
    fecha_ejecucion         DATETIME2(0)  NOT NULL,
    entidad                 VARCHAR(20)   NOT NULL CONSTRAINT ck_bitacora_entidad CHECK (entidad IN ('usuarios','interacciones')),
    registros_recibidos     INT NOT NULL CONSTRAINT ck_bitacora_rec CHECK (registros_recibidos >= 0),
    registros_aceptados     INT NOT NULL CONSTRAINT ck_bitacora_ace CHECK (registros_aceptados >= 0),
    registros_transformados INT NOT NULL CONSTRAINT ck_bitacora_tra CHECK (registros_transformados >= 0),
    registros_rechazados    INT NOT NULL CONSTRAINT ck_bitacora_rech CHECK (registros_rechazados >= 0),
    ubicaciones_removidas   INT NOT NULL CONSTRAINT ck_bitacora_ubic CHECK (ubicaciones_removidas >= 0),
    observaciones           NVARCHAR(200) NULL
);
GO

-- Sin llave foranea hacia usuarios: aqui se guardan justo las referencias que no existen.
IF OBJECT_ID('dbo.interacciones_cuarentena', 'U') IS NULL
CREATE TABLE dbo.interacciones_cuarentena (
    id_cuarentena         INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_cuarentena PRIMARY KEY,
    id_interaccion_origen CHAR(8)       NOT NULL,
    id_usuario_referido   CHAR(7)       NOT NULL,
    fecha_hora            DATETIME2(0)  NULL,
    canal                 VARCHAR(20)   NULL,
    tipo                  VARCHAR(20)   NULL,
    texto                 NVARCHAR(300) NULL,
    tema                  VARCHAR(30)   NULL,
    sentimiento           DECIMAL(3,2)  NULL,
    dispositivo           VARCHAR(15)   NULL,
    reacciones_recibidas  INT           NULL,
    etiquetas_original    VARCHAR(100)  NULL,
    motivo_rechazo        VARCHAR(30)   NOT NULL,
    detalle_rechazo       NVARCHAR(200) NULL,
    origen                VARCHAR(10)   NOT NULL CONSTRAINT ck_cuarentena_origen CHECK (origen IN ('csv','api')),
    id_ejecucion          INT           NULL,
    estado_revision       VARCHAR(12)   NOT NULL CONSTRAINT df_cuarentena_estado DEFAULT 'pendiente'
        CONSTRAINT ck_cuarentena_estado CHECK (estado_revision IN ('pendiente','reintegrada','descartada')),
    fecha_registro        DATETIME2(0)  NOT NULL CONSTRAINT df_cuarentena_fecha DEFAULT SYSUTCDATETIME(),
    CONSTRAINT fk_cuarentena_bitacora FOREIGN KEY (id_ejecucion) REFERENCES dbo.bitacora_etl (id_ejecucion)
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_cuarentena_usuario' AND object_id = OBJECT_ID('dbo.interacciones_cuarentena'))
    CREATE INDEX ix_cuarentena_usuario ON dbo.interacciones_cuarentena (id_usuario_referido);
GO

-- Cuentas del sistema (administradores y analistas), no los miembros de la comunidad.
IF OBJECT_ID('dbo.auth_usuarios', 'U') IS NULL
CREATE TABLE dbo.auth_usuarios (
    id_auth         INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_auth_usuarios PRIMARY KEY,
    nombre_usuario  VARCHAR(50)  NOT NULL CONSTRAINT uq_auth_nombre UNIQUE,
    contrasena_hash VARCHAR(255) NOT NULL,
    rol             VARCHAR(10)  NOT NULL CONSTRAINT ck_auth_rol CHECK (rol IN ('admin','analista')),
    activo          BIT          NOT NULL CONSTRAINT df_auth_activo DEFAULT 1,
    creado_en       DATETIME2(0) NOT NULL CONSTRAINT df_auth_creado DEFAULT SYSUTCDATETIME(),
    ultimo_acceso   DATETIME2(0) NULL
);
GO
