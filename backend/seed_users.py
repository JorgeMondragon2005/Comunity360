import logging
from database import get_db_connection
from auth import hash_password

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("seed")

# Usuario único del sistema con privilegios completos de administración y análisis
ADMIN_USER = {
    "nombre_usuario": "admin",
    "contrasena": "Admin123!",
    "rol": "admin"
}

def seed_users():
    logger.info("Verificando usuario administrador en dbo.auth_usuarios...")
    conn = get_db_connection()
    cursor = conn.cursor()

    username = ADMIN_USER["nombre_usuario"]
    raw_pwd = ADMIN_USER["contrasena"]
    role = ADMIN_USER["rol"]

    cursor.execute("SELECT id_auth, nombre_usuario FROM dbo.auth_usuarios WHERE nombre_usuario = ?", (username,))
    row = cursor.fetchone()

    pwd_hash = hash_password(raw_pwd)

    if row:
        logger.info("El usuario '%s' ya existe (id=%d). Actualizando contraseña hash con bcrypt...", username, row[0])
        cursor.execute(
            "UPDATE dbo.auth_usuarios SET contrasena_hash = ?, rol = ?, activo = 1 WHERE id_auth = ?",
            (pwd_hash, role, row[0])
        )
    else:
        logger.info("Insertando usuario administrador '%s' en Azure SQL...", username)
        cursor.execute(
            "INSERT INTO dbo.auth_usuarios (nombre_usuario, contrasena_hash, rol, activo) VALUES (?, ?, ?, 1)",
            (username, pwd_hash, role)
        )

    cursor.execute("SELECT id_auth, nombre_usuario, rol, activo, creado_en FROM dbo.auth_usuarios")
    registrados = cursor.fetchall()
    logger.info("Cuentas autorizadas en Azure SQL Database:")
    for reg in registrados:
        logger.info(" -> ID: %d | Usuario: %s | Rol: %s | Activo: %s", reg[0], reg[1], reg[2], bool(reg[3]))

    conn.close()
    logger.info("Configuración de usuario administrador completada.")

if __name__ == "__main__":
    seed_users()
