import sys
import os
sys.path.append(os.path.dirname(__file__))

from database import get_db_connection
from auth import hash_password

def seed_docente():
    conn = get_db_connection()
    cur = conn.cursor()

    # Drop and recreate constraint to support 'docente'
    try:
        cur.execute("ALTER TABLE dbo.auth_usuarios DROP CONSTRAINT ck_auth_rol")
    except Exception as e:
        print("Constraint drop note:", e)

    try:
        cur.execute("ALTER TABLE dbo.auth_usuarios ADD CONSTRAINT ck_auth_rol CHECK (rol IN ('admin', 'analista', 'docente'))")
        print("Constraint ck_auth_rol updated to include 'docente'.")
    except Exception as e:
        print("Constraint add note:", e)

    # Ensure correo column exists
    try:
        cur.execute("ALTER TABLE dbo.auth_usuarios ADD correo NVARCHAR(100) NULL")
        print("Columna correo creada.")
    except Exception as e:
        pass

    pwd_hash = hash_password("lizandr0_reye$")
    cur.execute("SELECT id_auth FROM dbo.auth_usuarios WHERE nombre_usuario = ? OR correo = ?", 
                ("lizandro.reyes", "lizandro.reyes@utmetropolitana.edu.mx"))
    row = cur.fetchone()

    if row:
        cur.execute(
            "UPDATE dbo.auth_usuarios SET nombre_usuario = ?, correo = ?, contrasena_hash = ?, rol = ?, activo = 1 WHERE id_auth = ?",
            ("lizandro.reyes", "lizandro.reyes@utmetropolitana.edu.mx", pwd_hash, "docente", row[0])
        )
        print("Usuario docente actualizado (id=%d)." % row[0])
    else:
        cur.execute(
            "INSERT INTO dbo.auth_usuarios (nombre_usuario, correo, contrasena_hash, rol, activo) VALUES (?, ?, ?, ?, 1)",
            ("lizandro.reyes", "lizandro.reyes@utmetropolitana.edu.mx", pwd_hash, "docente")
        )
        print("Usuario docente lizandro.reyes insertado exitosamente.")

    cur.execute("SELECT id_auth, nombre_usuario, correo, rol, activo FROM dbo.auth_usuarios")
    print("Usuarios autorizados en Azure SQL:")
    for r in cur.fetchall():
        print(" -> ID:", r[0], "| Usuario:", r[1], "| Correo:", r[2], "| Rol:", r[3], "| Activo:", bool(r[4]))

    conn.close()

if __name__ == "__main__":
    seed_docente()
