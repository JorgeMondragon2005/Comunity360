import os
import time
import logging
import pyodbc
from dotenv import load_dotenv

dotenv_path = os.path.join(os.path.dirname(__file__), ".env")
load_dotenv(dotenv_path)

logger = logging.getLogger("community360.db")

def get_db_connection(timeout_seconds: int = 4):
    server = os.environ.get("AZURE_SQL_SERVER")
    database = os.environ.get("AZURE_SQL_DATABASE")
    user = os.environ.get("AZURE_SQL_USER")
    password = os.environ.get("AZURE_SQL_PASSWORD")

    if not all([server, database, user, password]):
        raise RuntimeError("Faltan variables de conexión a Azure SQL en .env")

    conn_str = (
        "DRIVER={ODBC Driver 18 for SQL Server};"
        f"SERVER={server};DATABASE={database};"
        f"UID={user};PWD={password};"
        f"Encrypt=yes;TrustServerCertificate=no;Connection Timeout={timeout_seconds};"
    )

    try:
        conn = pyodbc.connect(conn_str, autocommit=True)
        return conn
    except pyodbc.Error as e:
        logger.warning("Conexión a Azure SQL denegada o con timeout: %s", str(e)[:120])
        raise e
