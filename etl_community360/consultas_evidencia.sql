-- Consultas para las capturas de la Fase 2 (ejecutar en el editor de consultas de Azure).

-- 1. Tablas creadas
SELECT name AS tabla FROM sys.tables ORDER BY name;

-- 2. Conteo final de registros cargados
SELECT 'usuarios' AS tabla, COUNT(*) AS filas FROM dbo.usuarios
UNION ALL SELECT 'usuarios_ubicacion', COUNT(*) FROM dbo.usuarios_ubicacion
UNION ALL SELECT 'dispositivos', COUNT(*) FROM dbo.dispositivos
UNION ALL SELECT 'etiquetas', COUNT(*) FROM dbo.etiquetas
UNION ALL SELECT 'interacciones', COUNT(*) FROM dbo.interacciones
UNION ALL SELECT 'interaccion_etiqueta', COUNT(*) FROM dbo.interaccion_etiqueta
UNION ALL SELECT 'interacciones_cuarentena', COUNT(*) FROM dbo.interacciones_cuarentena
UNION ALL SELECT 'bitacora_etl', COUNT(*) FROM dbo.bitacora_etl;

-- 3. Usuarios sin consentimiento que conservan ubicacion (debe dar 0)
SELECT COUNT(*) AS ubicaciones_sin_consentimiento
FROM dbo.usuarios_ubicacion ul
JOIN dbo.usuarios u ON u.id_usuario = ul.id_usuario
WHERE u.consentimiento_datos = 0;

-- 4. Muestra de usuarios sin consentimiento: todas las columnas de ubicacion salen vacias
SELECT TOP 10 u.id_usuario, u.alias, u.consentimiento_datos,
       ul.pais, ul.estado, ul.ciudad, ul.latitud, ul.longitud, ul.zona_horaria
FROM dbo.usuarios u
LEFT JOIN dbo.usuarios_ubicacion ul ON ul.id_usuario = u.id_usuario
WHERE u.consentimiento_datos = 0
ORDER BY u.id_usuario;

-- 5. Resumen por consentimiento
SELECT u.consentimiento_datos, COUNT(*) AS usuarios, COUNT(ul.id_usuario) AS con_ubicacion
FROM dbo.usuarios u
LEFT JOIN dbo.usuarios_ubicacion ul ON ul.id_usuario = u.id_usuario
GROUP BY u.consentimiento_datos;

-- 6. Ninguna tabla de usuarios o interacciones guarda columnas geograficas (debe dar 0 filas)
SELECT TABLE_NAME, COLUMN_NAME
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_NAME IN ('usuarios', 'interacciones')
  AND COLUMN_NAME IN ('pais', 'estado', 'ciudad', 'latitud', 'longitud', 'zona_horaria');

-- 7. Bitacora de la carga
SELECT * FROM dbo.bitacora_etl;

-- 8. Muestra de la cuarentena
SELECT TOP 5 id_interaccion_origen, id_usuario_referido, motivo_rechazo, estado_revision
FROM dbo.interacciones_cuarentena ORDER BY id_cuarentena;
