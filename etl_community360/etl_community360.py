#!/usr/bin/env python3
"""
ETL de Community 360 (Fase 2, Bases de Datos en la Nube).

Lee los dos CSV originales, los depura en 7 etapas, exporta los archivos
limpios y, con la opcion --cargar, los inserta en Azure SQL Database (etapa 8).

Uso rapido:
    python etl_community360.py --entrada . --salida salida
    python etl_community360.py --entrada . --salida salida --cargar --crear-esquema --reiniciar
    python etl_community360.py --autoprueba
"""
import argparse
import json
import logging
import os
import re
import sys
import time
from datetime import datetime, timezone

import numpy as np
import pandas as pd

# ---------------------------------------------------------------- catalogos
CANALES = ["Telegram", "Discord", "TikTok", "Instagram", "Facebook", "Twitter/X"]
TIPOS = ["mensaje", "comentario", "reaccion", "respuesta_encuesta", "rsvp_evento"]
TEMAS = ["arte_comisiones", "eventos_convenciones", "fursuits", "memes_humor",
         "musica", "reglas_moderacion", "seguridad_privacidad", "videojuegos"]
DISPOSITIVOS = ["Android", "iOS", "Web", "Escritorio"]
ETIQUETAS = ["humor", "evento", "aviso", "arte", "musica", "reglas", "juegos"]
RANGOS_EDAD = ["18-24", "25-31", "32-38", "39+"]
ESTATUS = ["activo", "en_riesgo", "inactivo"]

TOKENS_NULOS = {"na", "n/a", "null", "none", "nan", "-", "--", "?", "sin dato", "s/d"}
COLS_ENTERAS_USUARIO = ["mensajes_30d", "reacciones_30d", "eventos_asistidos", "comisiones_compradas"]
GEO_USUARIO = ["pais", "estado", "ciudad", "latitud", "longitud", "zona_horaria"]
GEO_INTERACCION = ["pais", "estado", "ciudad"]

COLS_USUARIOS = ["id_usuario", "alias", "fecha_ingreso", "rango_edad", "especie_fursona",
                 "interes_principal", "plataforma_principal", "es_artista", "mensajes_30d",
                 "reacciones_30d", "eventos_asistidos", "comisiones_compradas",
                 "sentimiento_promedio", "ultima_actividad", "estatus", "consentimiento_datos"]
COLS_UBICACION = ["id_usuario", "consentimiento_datos", "pais", "estado", "ciudad",
                  "latitud", "longitud", "zona_horaria"]
COLS_INTERACCIONES = ["id_interaccion", "id_usuario", "id_dispositivo", "fecha_hora", "canal",
                      "tipo", "texto", "tema", "sentimiento", "idioma", "reacciones_recibidas"]
COLS_CUARENTENA = ["id_interaccion_origen", "id_usuario_referido", "fecha_hora", "canal", "tipo",
                   "texto", "tema", "sentimiento", "dispositivo", "reacciones_recibidas",
                   "etiquetas_original", "motivo_rechazo", "detalle_rechazo", "origen",
                   "estado_revision", "fecha_registro"]

log = logging.getLogger("etl")


# ---------------------------------------------------------------- utilidades
def leer_csv(ruta):
    """Lee todo como texto para que pandas no convierta nada por su cuenta."""
    return pd.read_csv(ruta, dtype=str, keep_default_na=False, encoding="utf-8-sig")


def contar_cambios(antes, despues):
    return (antes.fillna("") != despues.fillna("")).fillna(False)


def canonizar(serie, catalogo):
    """Homologa mayusculas/minusculas contra el catalogo; lo desconocido no se toca."""
    mapa = {c.lower(): c for c in catalogo}
    return serie.map(lambda v: mapa.get(str(v).strip().lower(), v) if pd.notna(v) else v)


def a_si_no(v):
    if pd.isna(v):
        return v
    t = str(v).strip().lower()
    if t in {"si", "sí", "s", "1", "true", "verdadero"}:
        return "si"
    if t in {"no", "n", "0", "false", "falso"}:
        return "no"
    return v


def a_cero_uno(v):
    r = a_si_no(v)
    return {"si": "1", "no": "0"}.get(r, r) if pd.notna(r) else r


def normalizar_etiquetas(v):
    if pd.isna(v):
        return v
    partes = [p.strip().lower() for p in str(v).split("|") if p.strip()]
    unicas = list(dict.fromkeys(partes))
    return "|".join(unicas) if unicas else np.nan


# ---------------------------------------------------------------- etapa 1
def etapa1_duplicados(usuarios, inter):
    """Duplicados por id_usuario, alias (usuarios) e id_interaccion."""
    u = usuarios.copy()
    llave_id = u["id_usuario"].str.strip().str.upper()
    dup_id = llave_id.duplicated(keep="first")
    resto = u[~dup_id]
    dup_alias_idx = resto.index[resto["alias"].str.strip().str.lower().duplicated(keep="first")]
    rech_u = pd.concat([
        u[dup_id].assign(motivo="id_usuario repetido"),
        u.loc[dup_alias_idx].assign(motivo="alias repetido"),
    ])
    u = u.drop(index=rech_u.index)

    i = inter.copy()
    dup_i = i["id_interaccion"].str.strip().str.upper().duplicated(keep="first")
    rech_i = i[dup_i].assign(motivo="id_interaccion repetido")
    i = i[~dup_i]

    # duplicados de contenido (mismo usuario, momento, tipo y texto): solo se avisa
    contenido = int(i.duplicated(["id_usuario", "timestamp", "tipo", "texto"]).sum())
    stats = {
        "usuarios_id_repetido": int(dup_id.sum()),
        "usuarios_alias_repetido": int(len(dup_alias_idx)),
        "interacciones_id_repetido": int(dup_i.sum()),
        "interacciones_contenido_repetido_aviso": contenido,
    }
    log.info("Etapa 1: duplicados -> %s", stats)
    return u, i, rech_u, rech_i, stats


# ---------------------------------------------------------------- etapa 2
def etapa2_nulos(df, nombre):
    """Recorta espacios y convierte celdas vacias o marcadores tipo N/A en NULL."""
    df = df.copy()
    conteo = {}
    tocadas = pd.Series(False, index=df.index)
    for col in df.columns:
        original = df[col]
        limpio = original.str.strip()
        vacio = limpio.eq("") | limpio.str.lower().isin(TOKENS_NULOS)
        recortado = (limpio != original) & ~vacio
        conteo[col] = int(vacio.sum())
        tocadas |= vacio | recortado
        df[col] = limpio.where(~vacio, np.nan)
    df["_cambio"] = tocadas
    conteo = {k: v for k, v in conteo.items() if v}
    log.info("Etapa 2 (%s): nulos normalizados %s (total %d)", nombre, conteo, sum(conteo.values()))
    return df, conteo


# ---------------------------------------------------------------- etapa 3
def etapa3_estandarizar(u, i):
    u, i = u.copy(), i.copy()
    stats = {}

    # usuarios: ids, alias, categorias, banderas y fechas
    antes = u.copy()
    u["id_usuario"] = u["id_usuario"].str.upper()
    u["alias"] = u["alias"].str.replace(r"\s+", " ", regex=True)
    u["rango_edad"] = canonizar(u["rango_edad"], RANGOS_EDAD)
    u["estatus"] = canonizar(u["estatus"], ESTATUS)
    u["plataforma_principal"] = canonizar(u["plataforma_principal"], CANALES)
    u["consentimiento_datos"] = u["consentimiento_datos"].map(a_si_no)
    u["es_artista"] = u["es_artista"].map(a_cero_uno)
    cols = ["id_usuario", "alias", "rango_edad", "estatus", "plataforma_principal",
            "consentimiento_datos", "es_artista"]
    cambiado = pd.concat([contar_cambios(antes[c], u[c]) for c in cols], axis=1).any(axis=1)
    u["_cambio"] |= cambiado
    stats["usuarios_valores_homologados"] = int(cambiado.sum())
    for col in ["fecha_ingreso", "ultima_actividad"]:
        u[col] = pd.to_datetime(u[col], format="%d/%m/%Y", errors="coerce").dt.strftime("%Y-%m-%d")

    # interacciones: ids, timestamp a UTC, categorias, etiquetas
    antes = i.copy()
    i["id_interaccion"] = i["id_interaccion"].str.upper()
    i["id_usuario"] = i["id_usuario"].str.upper()
    i["canal"] = canonizar(i["canal"], CANALES)
    i["tipo"] = canonizar(i["tipo"], TIPOS)
    i["tema"] = canonizar(i["tema"], TEMAS)
    i["dispositivo"] = canonizar(i["dispositivo"], DISPOSITIVOS)
    i["idioma"] = i["idioma"].str.lower()
    i["etiquetas"] = i["etiquetas"].map(normalizar_etiquetas)
    cols = ["id_interaccion", "id_usuario", "canal", "tipo", "tema", "dispositivo", "idioma", "etiquetas"]
    cambiado = pd.concat([contar_cambios(antes[c], i[c]) for c in cols], axis=1).any(axis=1)
    i["_cambio"] |= cambiado
    stats["interacciones_valores_homologados"] = int(cambiado.sum())
    marca = pd.to_datetime(i["timestamp"], utc=True, errors="coerce")
    i["fecha_hora"] = marca.dt.strftime("%Y-%m-%d %H:%M:%S")
    i = i.drop(columns=["timestamp"])
    stats["interacciones_con_varias_etiquetas"] = int(i["etiquetas"].fillna("").str.contains(r"\|").sum())
    log.info("Etapa 3: estandarizacion -> %s", stats)
    return u, i, stats


# ---------------------------------------------------------------- etapa 4
def _motivos(indice):
    return pd.Series([[] for _ in range(len(indice))], index=indice)


def _marcar(motivos, mascara, texto):
    for ix in motivos.index[mascara.fillna(True)]:
        motivos[ix].append(texto)


def etapa4_tipos(u, i):
    """Validacion estricta de tipos y rangos antes de insertar."""
    # ---- usuarios
    mu = _motivos(u.index)
    _marcar(mu, ~u["id_usuario"].str.match(r"^U\d{6}$"), "id_usuario con formato invalido")
    _marcar(mu, u["alias"].isna() | (u["alias"].str.len() > 50), "alias vacio o mayor a 50")
    for c in ["fecha_ingreso", "ultima_actividad"]:
        _marcar(mu, u[c].isna(), f"{c} invalida")
    _marcar(mu, ~u["rango_edad"].isin(RANGOS_EDAD), "rango_edad fuera de catalogo")
    _marcar(mu, ~u["estatus"].isin(ESTATUS), "estatus fuera de catalogo")
    _marcar(mu, ~u["plataforma_principal"].isin(CANALES), "plataforma_principal fuera de catalogo")
    _marcar(mu, ~u["consentimiento_datos"].isin(["si", "no"]), "consentimiento_datos no es si/no")
    _marcar(mu, ~u["es_artista"].isin(["0", "1"]), "es_artista no es booleano")
    _marcar(mu, u["especie_fursona"].isna() | (u["especie_fursona"].str.len() > 30), "especie_fursona invalida")
    _marcar(mu, u["interes_principal"].isna() | (u["interes_principal"].str.len() > 40), "interes_principal invalido")
    for c in COLS_ENTERAS_USUARIO:
        n = pd.to_numeric(u[c], errors="coerce")
        _marcar(mu, n.isna() | (n < 0) | (n % 1 != 0), f"{c} no es entero >= 0")
    s = pd.to_numeric(u["sentimiento_promedio"], errors="coerce")
    _marcar(mu, s.isna() | (s < -1) | (s > 1), "sentimiento_promedio fuera de [-1, 1]")
    lat = pd.to_numeric(u["latitud"], errors="coerce")
    lon = pd.to_numeric(u["longitud"], errors="coerce")
    _marcar(mu, (u["latitud"].notna() & (lat.isna() | (lat.abs() > 90))), "latitud invalida")
    _marcar(mu, (u["longitud"].notna() & (lon.isna() | (lon.abs() > 180))), "longitud invalida")
    _marcar(mu, u["latitud"].notna() != u["longitud"].notna(), "coordenadas incompletas")
    _marcar(mu, u["zona_horaria"].notna() & (u["zona_horaria"].str.len() > 50), "zona_horaria demasiado larga")
    ok_u = mu.map(len) == 0
    inv_u = u[~ok_u].assign(motivo=mu[~ok_u].map("; ".join))
    v = u[ok_u].copy()
    for c in COLS_ENTERAS_USUARIO:
        v[c] = pd.to_numeric(v[c]).astype("int64")
    v["sentimiento_promedio"] = pd.to_numeric(v["sentimiento_promedio"]).astype(float)
    v["latitud"] = pd.to_numeric(v["latitud"])
    v["longitud"] = pd.to_numeric(v["longitud"])
    v["es_artista"] = v["es_artista"].astype(int)
    v["consentimiento_datos"] = (v["consentimiento_datos"] == "si").astype(int)
    avisos = int((pd.to_datetime(v["ultima_actividad"]) < pd.to_datetime(v["fecha_ingreso"])).sum())

    # ---- interacciones
    mi = _motivos(i.index)
    _marcar(mi, ~i["id_interaccion"].str.match(r"^I\d{7}$"), "id_interaccion con formato invalido")
    _marcar(mi, ~i["id_usuario"].str.match(r"^U\d{6}$"), "id_usuario con formato invalido")
    _marcar(mi, i["fecha_hora"].isna(), "timestamp invalido")
    _marcar(mi, ~i["canal"].isin(CANALES), "canal fuera de catalogo")
    _marcar(mi, ~i["tipo"].isin(TIPOS), "tipo fuera de catalogo")
    _marcar(mi, ~i["tema"].isin(TEMAS), "tema fuera de catalogo")
    _marcar(mi, ~i["dispositivo"].isin(DISPOSITIVOS), "dispositivo fuera de catalogo")
    _marcar(mi, i["idioma"].isna() | (i["idioma"].str.len() != 2), "idioma invalido")
    si = pd.to_numeric(i["sentimiento"], errors="coerce")
    _marcar(mi, si.isna() | (si < -1) | (si > 1), "sentimiento fuera de [-1, 1]")
    r = pd.to_numeric(i["reacciones_recibidas"], errors="coerce")
    _marcar(mi, r.isna() | (r < 0) | (r % 1 != 0), "reacciones_recibidas no es entero >= 0")
    _marcar(mi, i["texto"].notna() & (i["texto"].str.len() > 300), "texto mayor a 300")
    etiq_mal = i["etiquetas"].map(
        lambda t: pd.notna(t) and any(x not in ETIQUETAS for x in t.split("|")))
    _marcar(mi, etiq_mal, "etiqueta fuera de catalogo")
    ok_i = mi.map(len) == 0
    inv_i = i[~ok_i].assign(motivo=mi[~ok_i].map("; ".join))
    w = i[ok_i].copy()
    w["sentimiento"] = pd.to_numeric(w["sentimiento"]).astype(float)
    w["reacciones_recibidas"] = pd.to_numeric(w["reacciones_recibidas"]).astype("int64")
    w["id_dispositivo"] = w["dispositivo"].map({d: k + 1 for k, d in enumerate(DISPOSITIVOS)}).astype("int64")
    # longitud_texto del CSV no coincide con el texto: se descarta y la base la calcula
    real = w["texto"].fillna("").str.len()
    declarada = pd.to_numeric(w["longitud_texto"], errors="coerce")
    incons = declarada != real
    w["_cambio"] |= incons
    stats = {
        "usuarios_invalidos": int(len(inv_u)),
        "interacciones_invalidas": int(len(inv_i)),
        "longitud_texto_inconsistente": int(incons.sum()),
        "usuarios_ultima_actividad_anterior_al_ingreso_aviso": avisos,
    }
    log.info("Etapa 4: validacion de tipos -> %s", stats)
    return v, inv_u, w, inv_i, stats


# ---------------------------------------------------------------- etapa 5
def etapa5_referencias(usuarios_ok, inter_ok):
    existe = inter_ok["id_usuario"].isin(set(usuarios_ok["id_usuario"]))
    huerfanas = inter_ok[~existe].copy()
    aceptadas = inter_ok[existe].copy()
    stats = {
        "interacciones_con_usuario": int(existe.sum()),
        "interacciones_huerfanas": int(len(huerfanas)),
        "usuarios_distintos_huerfanos": int(huerfanas["id_usuario"].nunique()),
        "usuarios_distintos_referenciados": int(inter_ok["id_usuario"].nunique()),
    }
    log.info("Etapa 5: referencias -> %s", stats)
    return aceptadas, huerfanas, stats


# ---------------------------------------------------------------- etapa 6
def etapa6_privacidad(u, i, huerfanas):
    """Quita ubicacion a quien dijo 'no'; separa la ubicacion en su propia tabla."""
    u = u.copy()
    sin = u["consentimiento_datos"] == 0
    tiene_geo = u[GEO_USUARIO].notna().any(axis=1)
    removidas = sin & tiene_geo
    u.loc[removidas, "_cambio"] = True

    con = u[~sin]
    completos = con[["pais", "estado", "ciudad", "zona_horaria"]].notna().all(axis=1)
    ubicacion = con[completos][COLS_UBICACION].copy()
    # comparacion de la geografia repetida en interacciones contra el padron
    padron = ubicacion.set_index("id_usuario")[["pais", "estado", "ciudad"]]
    i = i.copy()
    consent = u.set_index("id_usuario")["consentimiento_datos"]
    de_no = i["id_usuario"].map(consent) == 0
    geo_de_no = int((de_no & i[GEO_INTERACCION].notna().any(axis=1)).sum())
    i.loc[de_no & i[GEO_INTERACCION].notna().any(axis=1), "_cambio"] = True
    de_si = i[~de_no & i["ciudad"].notna()]
    ref = padron.reindex(de_si["id_usuario"]).reset_index(drop=True)
    distintas = int((de_si[GEO_INTERACCION].reset_index(drop=True) != ref).any(axis=1).sum())

    stats = {
        "usuarios_sin_consentimiento": int(sin.sum()),
        "usuarios_ubicacion_removida": int(removidas.sum()),
        "usuarios_con_consentimiento_sin_ubicacion_completa": int((~sin).sum() - completos.sum()),
        "ubicaciones_persistidas": int(len(ubicacion)),
        "coordenadas_persistidas": int(ubicacion["latitud"].notna().sum()),
        "interacciones_de_usuarios_sin_consentimiento_con_geografia": geo_de_no,
        "interacciones_con_geografia_distinta_al_padron": distintas,
        "interacciones_aceptadas_con_geografia_propia": int(i[GEO_INTERACCION].notna().any(axis=1).sum()),
        "huerfanas_con_geografia_descartada": int(huerfanas[GEO_INTERACCION].notna().any(axis=1).sum()),
    }
    # comprobaciones duras: si algo falla, el script se detiene
    asegurar = ubicacion["id_usuario"].map(consent)
    assert (asegurar == 1).all(), "hay ubicacion de un usuario sin consentimiento"
    usuarios_final = u[COLS_USUARIOS + ["_cambio"]]
    i_final = i.drop(columns=GEO_INTERACCION + ["longitud_texto"])
    assert not set(GEO_USUARIO) & set(usuarios_final.columns), "usuarios conserva geografia"
    log.info("Etapa 6: privacidad -> %s", stats)
    return usuarios_final, ubicacion, i_final, stats


# ------------------------------------------------- tablas derivadas y bitacora
def construir_puente(inter):
    filas = []
    for id_i, texto in zip(inter["id_interaccion"], inter["etiquetas"]):
        if pd.isna(texto):
            continue
        for nombre in texto.split("|"):
            filas.append((id_i, ETIQUETAS.index(nombre) + 1))
    return pd.DataFrame(filas, columns=["id_interaccion", "id_etiqueta"])


def _num_o_none(v):
    n = pd.to_numeric(v, errors="coerce")
    return n if pd.notna(n) else np.nan


def construir_cuarentena(huerfanas, invalidas, ahora):
    base = pd.DataFrame(columns=COLS_CUARENTENA)
    if len(huerfanas):
        h = pd.DataFrame({
            "id_interaccion_origen": huerfanas["id_interaccion"],
            "id_usuario_referido": huerfanas["id_usuario"],
            "fecha_hora": huerfanas["fecha_hora"], "canal": huerfanas["canal"],
            "tipo": huerfanas["tipo"], "texto": huerfanas["texto"], "tema": huerfanas["tema"],
            "sentimiento": huerfanas["sentimiento"], "dispositivo": huerfanas["dispositivo"],
            "reacciones_recibidas": huerfanas["reacciones_recibidas"],
            "etiquetas_original": huerfanas["etiquetas"],
            "motivo_rechazo": "USUARIO_INEXISTENTE",
            "detalle_rechazo": "El id_usuario no existe en el padron de usuarios",
        })
        base = pd.concat([base, h], ignore_index=True)
    if len(invalidas):
        # los valores invalidos se recortan al largo de la columna destino
        v = pd.DataFrame({
            "id_interaccion_origen": invalidas["id_interaccion"].str[:8],
            "id_usuario_referido": invalidas["id_usuario"].str[:7],
            "fecha_hora": invalidas["fecha_hora"], "canal": invalidas["canal"].str[:20],
            "tipo": invalidas["tipo"].str[:20], "texto": invalidas["texto"].str[:300],
            "tema": invalidas["tema"].str[:30],
            "sentimiento": invalidas["sentimiento"].map(_num_o_none),
            "dispositivo": invalidas["dispositivo"].str[:15],
            "reacciones_recibidas": invalidas["reacciones_recibidas"].map(_num_o_none),
            "etiquetas_original": invalidas["etiquetas"].str[:100],
            "motivo_rechazo": "DATO_INVALIDO", "detalle_rechazo": invalidas["motivo"].str[:200],
        })
        base = pd.concat([base, v], ignore_index=True)
    base["origen"] = "csv"
    base["estado_revision"] = "pendiente"
    base["fecha_registro"] = ahora
    base["reacciones_recibidas"] = pd.to_numeric(base["reacciones_recibidas"]).astype("Int64")
    return base[COLS_CUARENTENA]


# ---------------------------------------------------------------- pipeline 1-6
def procesar(usuarios_raw, inter_raw):
    """Ejecuta las etapas 1 a 6 sobre dos DataFrames de texto y devuelve todo."""
    r = {"recibidos": {"usuarios": len(usuarios_raw), "interacciones": len(inter_raw)}}
    u, i, rech_dup_u, rech_dup_i, r["duplicados"] = etapa1_duplicados(usuarios_raw, inter_raw)
    u, n_u = etapa2_nulos(u, "usuarios")
    i, n_i = etapa2_nulos(i, "interacciones")
    r["nulos_normalizados"] = {"usuarios": n_u, "interacciones": n_i,
                               "total_usuarios": sum(n_u.values()), "total_interacciones": sum(n_i.values())}
    u, i, r["estandarizacion"] = etapa3_estandarizar(u, i)
    u_ok, inv_u, i_ok, inv_i, r["tipos"] = etapa4_tipos(u, i)
    acept, huerf, r["referencias"] = etapa5_referencias(u_ok, i_ok)
    usuarios, ubicacion, interacciones, r["privacidad"] = etapa6_privacidad(u_ok, acept, huerf)
    ahora = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    cuarentena = construir_cuarentena(huerf, inv_i, ahora)
    puente = construir_puente(interacciones)
    transformados_u = int(usuarios["_cambio"].sum())
    transformados_i = int(interacciones["_cambio"].sum())
    r["transformados"] = {"usuarios": transformados_u, "interacciones": transformados_i}
    bitacora = pd.DataFrame([
        {"fecha_ejecucion": ahora, "entidad": "usuarios",
         "registros_recibidos": len(usuarios_raw), "registros_aceptados": len(usuarios),
         "registros_transformados": transformados_u,
         "registros_rechazados": len(rech_dup_u) + len(inv_u),
         "ubicaciones_removidas": r["privacidad"]["usuarios_ubicacion_removida"],
         "observaciones": "Ubicacion eliminada a usuarios sin consentimiento"},
        {"fecha_ejecucion": ahora, "entidad": "interacciones",
         "registros_recibidos": len(inter_raw), "registros_aceptados": len(interacciones),
         "registros_transformados": transformados_i,
         "registros_rechazados": len(rech_dup_i) + len(cuarentena),
         "ubicaciones_removidas": 0,
         "observaciones": "Rechazadas enviadas a interacciones_cuarentena"},
    ])
    salida = {
        "usuarios": usuarios.drop(columns="_cambio"),
        "usuarios_ubicacion": ubicacion,
        "dispositivos": pd.DataFrame({"id_dispositivo": range(1, len(DISPOSITIVOS) + 1), "nombre": DISPOSITIVOS}),
        "etiquetas": pd.DataFrame({"id_etiqueta": range(1, len(ETIQUETAS) + 1), "nombre": ETIQUETAS}),
        "interacciones": interacciones[COLS_INTERACCIONES],
        "interaccion_etiqueta": puente,
        "interacciones_cuarentena": cuarentena,
        "bitacora_etl": bitacora,
        "rechazados_usuarios": pd.concat([rech_dup_u, inv_u], ignore_index=True),
        "rechazados_interacciones_duplicadas": rech_dup_i,
    }
    return salida, r


# ---------------------------------------------------------------- etapa 7
def etapa7_exportar(salida, resumen, carpeta):
    os.makedirs(carpeta, exist_ok=True)
    for nombre, df in salida.items():
        ruta = os.path.join(carpeta, f"{nombre}.csv")
        df.to_csv(ruta, index=False, encoding="utf-8", lineterminator="\n")
        log.info("Etapa 7: %s -> %d filas", ruta, len(df))
    with open(os.path.join(carpeta, "resumen_calidad.json"), "w", encoding="utf-8") as f:
        json.dump(resumen, f, indent=2, ensure_ascii=False)


# ---------------------------------------------------------------- etapa 8
ORDEN_BORRADO = ["interaccion_etiqueta", "interacciones_cuarentena", "interacciones",
                 "usuarios_ubicacion", "usuarios", "bitacora_etl", "etiquetas", "dispositivos"]


def _py(v):
    if v is None or (not isinstance(v, str) and pd.isna(v)):
        return None
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating,)):
        return float(v)
    if isinstance(v, (np.bool_, bool)):
        return int(v)
    return v


def insertar(cur, tabla, df, identidad=False):
    """INSERT por lotes (varias filas por sentencia) para no abusar de la red."""
    if df.empty:
        return 0
    cols = list(df.columns)
    por_lote = max(1, min(1000, 2000 // len(cols)))
    marcas = "(" + ", ".join("?" * len(cols)) + ")"
    if identidad:
        cur.execute(f"SET IDENTITY_INSERT {tabla} ON")
    filas = [tuple(_py(v) for v in f) for f in df.itertuples(index=False, name=None)]
    for k in range(0, len(filas), por_lote):
        lote = filas[k:k + por_lote]
        sql = f"INSERT INTO {tabla} ({', '.join(cols)}) VALUES " + ", ".join([marcas] * len(lote))
        cur.execute(sql, [p for fila in lote for p in fila])
    if identidad:
        cur.execute(f"SET IDENTITY_INSERT {tabla} OFF")
    return len(filas)


def conectar():
    import pyodbc  # se importa aqui para poder correr las etapas 1-7 sin el driver
    faltan = [v for v in ("AZURE_SQL_SERVER", "AZURE_SQL_DATABASE", "AZURE_SQL_USER", "AZURE_SQL_PASSWORD")
              if not os.environ.get(v)]
    if faltan:
        raise SystemExit("Faltan variables de entorno: " + ", ".join(faltan))
    cadena = ("DRIVER={ODBC Driver 18 for SQL Server};"
              f"SERVER={os.environ['AZURE_SQL_SERVER']};DATABASE={os.environ['AZURE_SQL_DATABASE']};"
              f"UID={os.environ['AZURE_SQL_USER']};PWD={os.environ['AZURE_SQL_PASSWORD']};"
              "Encrypt=yes;TrustServerCertificate=no;Connection Timeout=60")
    for intento in range(1, 6):
        try:
            return pyodbc.connect(cadena, autocommit=False)
        except pyodbc.Error as e:  # la base serverless tarda en despertar
            log.warning("Conexion %d/5 fallida (%s). Reintento en 20 s", intento, str(e)[:80])
            time.sleep(20)
    raise SystemExit("No fue posible conectar con Azure SQL")


def crear_esquema(cur, ruta_sql):
    with open(ruta_sql, encoding="utf-8") as f:
        lotes = re.split(r"^\s*GO\s*$", f.read(), flags=re.M | re.I)
    for lote in lotes:
        if lote.strip():
            cur.execute(lote)
    log.info("Esquema verificado/creado desde %s", ruta_sql)


def etapa8_cargar(salida, ruta_sql, crear, reiniciar):
    conn = conectar()
    cur = conn.cursor()
    try:
        if crear:
            crear_esquema(cur, ruta_sql)
        if reiniciar:
            for t in ORDEN_BORRADO:
                cur.execute(f"DELETE FROM {t}")
            log.info("Tablas vaciadas para una carga limpia")
        esperado = {}
        for t in ["dispositivos", "etiquetas"]:
            esperado[t] = insertar(cur, t, salida[t], identidad=True)
        for t in ["usuarios", "usuarios_ubicacion"]:
            esperado[t] = insertar(cur, t, salida[t])
        bit = salida["bitacora_etl"]
        ids = {}
        for _, f in bit.iterrows():
            cur.execute(
                "INSERT INTO bitacora_etl (fecha_ejecucion, entidad, registros_recibidos, registros_aceptados, "
                "registros_transformados, registros_rechazados, ubicaciones_removidas, observaciones) "
                "OUTPUT INSERTED.id_ejecucion VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                f["fecha_ejecucion"], f["entidad"], int(f["registros_recibidos"]), int(f["registros_aceptados"]),
                int(f["registros_transformados"]), int(f["registros_rechazados"]),
                int(f["ubicaciones_removidas"]), f["observaciones"])
            ids[f["entidad"]] = cur.fetchone()[0]
        esperado["bitacora_etl"] = len(bit)
        esperado["interacciones"] = insertar(cur, "interacciones", salida["interacciones"])
        esperado["interaccion_etiqueta"] = insertar(cur, "interaccion_etiqueta", salida["interaccion_etiqueta"])
        cuarentena = salida["interacciones_cuarentena"].copy()
        cuarentena["id_ejecucion"] = ids["interacciones"]
        esperado["interacciones_cuarentena"] = insertar(cur, "interacciones_cuarentena", cuarentena)

        # verificacion antes de confirmar
        for t, n in esperado.items():
            cur.execute(f"SELECT COUNT(*) FROM {t}")
            real = cur.fetchone()[0]
            log.info("Carga %-26s esperado=%-5d en la base=%d", t, n, real)
            if real != n:
                raise RuntimeError(f"Conteo distinto en {t}: {real} vs {n}")
        cur.execute("SELECT COUNT(*) FROM usuarios_ubicacion ul JOIN usuarios u "
                    "ON u.id_usuario = ul.id_usuario WHERE u.consentimiento_datos = 0")
        fugas = cur.fetchone()[0]
        log.info("Usuarios sin consentimiento con ubicacion guardada: %d", fugas)
        if fugas:
            raise RuntimeError("Hay ubicacion de usuarios sin consentimiento")
        conn.commit()
        log.info("Etapa 8: carga confirmada (commit)")
    except Exception:
        conn.rollback()
        log.error("Carga cancelada: se hizo rollback")
        raise
    finally:
        conn.close()


# ---------------------------------------------------------------- autoprueba
def autoprueba():
    """Datos inventados con defectos conocidos para comprobar cada regla."""
    cu = ["id_usuario", "alias", "fecha_ingreso", "rango_edad", "especie_fursona", "interes_principal",
          "plataforma_principal", "es_artista", "mensajes_30d", "reacciones_30d", "eventos_asistidos",
          "comisiones_compradas", "sentimiento_promedio", "ultima_actividad", "estatus", "consentimiento_datos",
          "pais", "estado", "ciudad", "latitud", "longitud", "zona_horaria"]
    base = ["U000001", "ana", "01/02/2024", "18-24", "lobo", "arte", "Discord", "1", "3", "4", "1", "0",
            "0.5", "02/03/2026", "activo", "si", "Mexico", "Yucatan", "Merida", "20.9", "-89.6", "America/Merida"]
    def fila(**kw):
        d = dict(zip(cu, base)); d.update(kw); return d
    usuarios = pd.DataFrame([
        fila(),
        fila(id_usuario="U000001"),                                   # id repetido
        fila(id_usuario="U000002", alias=" ANA "),                    # alias repetido (otra persona)
        fila(id_usuario="U000003", alias="beto", consentimiento_datos="NO"),   # sin consentimiento
        fila(id_usuario="U000004", alias="caro", latitud="N/A", longitud=""),  # nulos
        fila(id_usuario="U000005", alias="dani", fecha_ingreso="31/02/2024"),  # fecha imposible
        fila(id_usuario="U000006", alias="eli", sentimiento_promedio="7"),     # fuera de rango
        fila(id_usuario="U000007", alias="fer", plataforma_principal="telegram"),  # mayuscula distinta
    ])
    ci = ["id_interaccion", "id_usuario", "timestamp", "canal", "tipo", "texto", "tema", "sentimiento", "idioma",
          "dispositivo", "longitud_texto", "reacciones_recibidas", "etiquetas", "pais", "estado", "ciudad"]
    b2 = ["I0000001", "U000001", "2026-10-10T10:00:00Z", "Discord", "mensaje", "hola", "musica", "0.3", "es",
          "Web", "4", "2", "humor|Musica", "Mexico", "Yucatan", "Merida"]
    def fi(**kw):
        d = dict(zip(ci, b2)); d.update(kw); return d
    inter = pd.DataFrame([
        fi(),
        fi(),                                                         # id repetido
        fi(id_interaccion="I0000002", id_usuario="U009999"),          # huerfana
        fi(id_interaccion="I0000003", tipo="reaccion", texto="", etiquetas="", longitud_texto="40"),
        fi(id_interaccion="I0000004", sentimiento="3"),               # invalida
        fi(id_interaccion="I0000005", id_usuario="U000003", pais="Mexico"),  # geografia de usuario "no"
    ])
    salida, r = procesar(usuarios, inter)
    assert r["duplicados"]["usuarios_id_repetido"] == 1
    assert r["duplicados"]["usuarios_alias_repetido"] == 1
    assert r["duplicados"]["interacciones_id_repetido"] == 1
    assert r["tipos"]["usuarios_invalidos"] == 2 and r["tipos"]["interacciones_invalidas"] == 1
    assert r["referencias"]["interacciones_huerfanas"] == 1
    assert r["privacidad"]["usuarios_sin_consentimiento"] == 1
    assert "U000003" not in set(salida["usuarios_ubicacion"]["id_usuario"])
    assert "pais" not in salida["usuarios"].columns and "ciudad" not in salida["interacciones"].columns
    assert (salida["usuarios"].set_index("id_usuario").loc["U000007", "plataforma_principal"] == "Telegram")
    assert r["nulos_normalizados"]["interacciones"]["texto"] == 1
    assert len(salida["interacciones_cuarentena"]) == 2   # huerfana + invalida
    assert set(salida["interaccion_etiqueta"]["id_etiqueta"]) == {1, 5}
    print("Autoprueba: 12 comprobaciones correctas")


# ---------------------------------------------------------------- main
def buscar(carpeta, nombres):
    for n in nombres:
        ruta = os.path.join(carpeta, n)
        if os.path.exists(ruta):
            return ruta
    raise SystemExit("No encontre ninguno de estos archivos en %s: %s" % (carpeta, nombres))


def main():
    ap = argparse.ArgumentParser(description="ETL Community 360")
    ap.add_argument("--entrada", default=".", help="carpeta con los CSV originales")
    ap.add_argument("--salida", default="salida", help="carpeta para los archivos depurados")
    ap.add_argument("--cargar", action="store_true", help="ejecuta la etapa 8 (carga a Azure SQL)")
    ap.add_argument("--crear-esquema", action="store_true", help="ejecuta schema_azure.sql antes de cargar")
    ap.add_argument("--reiniciar", action="store_true", help="vacia las tablas antes de cargar")
    ap.add_argument("--autoprueba", action="store_true", help="prueba las reglas con datos inventados")
    a = ap.parse_args()

    os.makedirs(a.salida, exist_ok=True)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                        handlers=[logging.StreamHandler(sys.stdout),
                                  logging.FileHandler(os.path.join(a.salida, "log_etl.txt"), mode="w", encoding="utf-8")])
    if a.autoprueba:
        autoprueba()
        return
    try:
        from dotenv import load_dotenv
        load_dotenv()
    except ImportError:
        pass

    usuarios = leer_csv(buscar(a.entrada, ["comunidad_virtual_usuarios.csv"]))
    inter = leer_csv(buscar(a.entrada, ["comunidad_virtual_1000_interacciones.csv",
                                        "comunidad_virtual_interacciones_1000.csv"]))
    log.info("Leidos %d usuarios y %d interacciones", len(usuarios), len(inter))
    salida, resumen = procesar(usuarios, inter)
    etapa7_exportar(salida, resumen, a.salida)
    if a.cargar:
        etapa8_cargar(salida, os.path.join(os.path.dirname(os.path.abspath(__file__)), "schema_azure.sql"),
                      a.crear_esquema, a.reiniciar)
    else:
        log.info("Etapa 8 omitida (usa --cargar para subir los datos a Azure SQL)")


if __name__ == "__main__":
    main()
