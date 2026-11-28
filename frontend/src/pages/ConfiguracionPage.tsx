import React, { useEffect, useState } from 'react';
import { apiFetch, downloadFile } from '../api/client';

interface UsuarioRow {
  id: number;
  username: string;
  nombre: string;
  activo: boolean;
  ultimoAcceso: string | null;
}

export function ConfiguracionPage() {
  const [cfg, setCfg] = useState<Record<string, unknown> | null>(null);
  const [apiKeyPlain, setApiKeyPlain] = useState('');
  const [aliasText, setAliasText] = useState('{}');
  const [backups, setBackups] = useState<Array<{ nombre: string; tamanoBytes: number; fecha: string }>>([]);
  const [usuarios, setUsuarios] = useState<UsuarioRow[]>([]);
  const [nuevoUser, setNuevoUser] = useState({ username: '', nombre: '', password: '' });
  const [msg, setMsg] = useState('');

  const load = () => {
    apiFetch<{ configuracion: Record<string, unknown> }>('/configuracion').then((r) => {
      setCfg(r.configuracion);
      setAliasText(JSON.stringify(r.configuracion.diccionarioAliasCuaderno ?? {}, null, 2));
    });
    apiFetch<{ items: typeof backups }>('/backups').then((r) => setBackups(r.items));
    apiFetch<{ items: UsuarioRow[] }>('/usuarios').then((r) => setUsuarios(r.items));
  };

  useEffect(() => {
    load();
  }, []);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg) return;
    setMsg('');
    try {
      const diccionario = JSON.parse(aliasText);
      await apiFetch('/configuracion', {
        method: 'PATCH',
        body: JSON.stringify({
          nombreNegocio: cfg.nombreNegocio,
          nit: cfg.nit,
          telefono: cfg.telefono,
          direccion: cfg.direccion,
          tarifaLavada50Kg: Number(cfg.tarifaLavada50Kg),
          tarifaLavada65Kg: Number(cfg.tarifaLavada65Kg),
          tarifaDescargueBulto: Number(cfg.tarifaDescargueBulto),
          iaActiva: Boolean(cfg.iaActiva),
          iaProveedor: cfg.iaProveedor,
          iaModelo: cfg.iaModelo,
          ...(apiKeyPlain.trim() ? { iaApiKeyPlain: apiKeyPlain.trim() } : {}),
          diccionarioAliasCuaderno: diccionario,
        }),
      });
      setApiKeyPlain('');
      setMsg('Configuración guardada correctamente.');
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const probarIa = async () => {
    if (!cfg) return;
    setMsg('Probando conexión con el proveedor IA...');
    try {
      const res = await apiFetch<{ message: string }>('/configuracion/probar-ia', {
        method: 'POST',
        body: JSON.stringify({
          iaProveedor: cfg.iaProveedor,
          iaModelo: cfg.iaModelo,
          ...(apiKeyPlain.trim() ? { iaApiKeyPlain: apiKeyPlain.trim() } : {}),
        }),
      });
      setMsg(res.message);
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const crearUsuario = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/usuarios', { method: 'POST', body: JSON.stringify(nuevoUser) });
      setNuevoUser({ username: '', nombre: '', password: '' });
      setMsg('Usuario nominativo creado.');
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const toggleUsuario = async (u: UsuarioRow) => {
    try {
      await apiFetch(`/usuarios/${u.id}`, { method: 'PATCH', body: JSON.stringify({ activo: !u.activo }) });
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const generarBackup = async () => {
    try {
      await apiFetch('/backups/generar', { method: 'POST' });
      setMsg('Respaldo generado.');
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  if (!cfg) return <div className="p-4 text-sm text-slate-500">Cargando configuración...</div>;

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-slate-900">Configuración, Usuarios, Asistente IA (BYOK) y Backups</h1>
      {msg && <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-sm">{msg}</div>}

      <form onSubmit={guardar} className="bg-white p-4 rounded-lg border border-slate-200 space-y-4">
        <h2 className="font-bold text-slate-800 text-sm">Datos del Negocio y Tarifas por Defecto</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-slate-600 mb-1">Nombre Negocio</label>
            <input value={String(cfg.nombreNegocio ?? '')} onChange={(e) => setCfg({ ...cfg, nombreNegocio: e.target.value })} className="w-full" />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">NIT / RUT</label>
            <input value={String(cfg.nit ?? '')} onChange={(e) => setCfg({ ...cfg, nit: e.target.value })} className="w-full" />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Teléfono</label>
            <input value={String(cfg.telefono ?? '')} onChange={(e) => setCfg({ ...cfg, telefono: e.target.value })} className="w-full" />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Tarifa Lavada 50Kg</label>
            <input type="number" value={String(cfg.tarifaLavada50Kg ?? 4500)} onChange={(e) => setCfg({ ...cfg, tarifaLavada50Kg: e.target.value })} className="w-full" />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Tarifa Lavada 65Kg</label>
            <input type="number" value={String(cfg.tarifaLavada65Kg ?? 3200)} onChange={(e) => setCfg({ ...cfg, tarifaLavada65Kg: e.target.value })} className="w-full" />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Tarifa Descargue / Bulto</label>
            <input type="number" value={String(cfg.tarifaDescargueBulto ?? 500)} onChange={(e) => setCfg({ ...cfg, tarifaDescargueBulto: e.target.value })} className="w-full" />
          </div>
        </div>

        <hr />
        <div className="flex justify-between items-center">
          <h2 className="font-bold text-slate-800 text-sm">Asistente IA de Cuaderno (BYOK Opcional — En Memoria)</h2>
          <button type="button" onClick={probarIa} className="px-3 py-1 bg-indigo-600 text-white text-xs font-bold rounded">
            Probar Conexión IA
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={Boolean(cfg.iaActiva)} onChange={(e) => setCfg({ ...cfg, iaActiva: e.target.checked })} />
            Activar Lectura IA
          </label>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Proveedor</label>
            <select value={String(cfg.iaProveedor ?? 'GEMINI')} onChange={(e) => setCfg({ ...cfg, iaProveedor: e.target.value })} className="w-full">
              <option value="GEMINI">Google Gemini</option>
              <option value="OPENAI">OpenAI</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Modelo</label>
            <input value={String(cfg.iaModelo ?? 'gemini-2.5-flash')} onChange={(e) => setCfg({ ...cfg, iaModelo: e.target.value })} className="w-full" />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">
              API Key ({cfg.iaApiKeyConfigurada ? 'Cifrada ✓' : 'Sin configurar'})
            </label>
            <input type="password" placeholder="Pegar nueva API Key..." value={apiKeyPlain} onChange={(e) => setApiKeyPlain(e.target.value)} className="w-full" />
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-600 mb-1">Diccionario de Alias / Abreviaturas del Cuaderno (JSON)</label>
          <textarea rows={4} value={aliasText} onChange={(e) => setAliasText(e.target.value)} className="w-full font-mono text-xs" />
        </div>

        <button type="submit" className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded text-sm">
          Guardar Configuración
        </button>
      </form>

      {/* Usuarios Nominativos */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
        <h2 className="font-bold text-slate-800 text-sm">Usuarios Nominativos (Rol Único ADMINISTRADOR)</h2>
        <form onSubmit={crearUsuario} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input placeholder="username" value={nuevoUser.username} onChange={(e) => setNuevoUser({ ...nuevoUser, username: e.target.value })} required />
          <input placeholder="Nombre completo" value={nuevoUser.nombre} onChange={(e) => setNuevoUser({ ...nuevoUser, nombre: e.target.value })} required />
          <input type="password" placeholder="Contraseña (mín 6)" value={nuevoUser.password} onChange={(e) => setNuevoUser({ ...nuevoUser, password: e.target.value })} required />
          <button type="submit" className="px-3 py-1.5 bg-slate-800 text-white text-xs font-bold rounded">+ Crear Usuario</button>
        </form>
        <div className="divide-y text-sm">
          {usuarios.map((u) => (
            <div key={u.id} className="py-2 flex items-center justify-between">
              <div>
                <strong>{u.nombre}</strong> <span className="font-mono text-xs text-slate-500">@{u.username}</span>
              </div>
              <button
                onClick={() => toggleUsuario(u)}
                className={`px-2.5 py-1 rounded text-xs font-bold ${u.activo ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}
              >
                {u.activo ? 'Activo (Desactivar)' : 'Inactivo (Activar)'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Backups */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
        <div className="flex justify-between items-center">
          <h2 className="font-bold text-slate-800 text-sm">Copias de Seguridad (pg_dump)</h2>
          <button onClick={generarBackup} className="px-3 py-1.5 bg-slate-800 text-white text-xs font-bold rounded">
            + Generar Respaldo Ahora
          </button>
        </div>
        <div className="space-y-1 text-sm">
          {backups.map((b) => (
            <div key={b.nombre} className="flex justify-between items-center p-2 bg-slate-50 rounded">
              <span className="font-mono text-xs">{b.nombre}</span>
              <button onClick={() => downloadFile(`/backups/descargar/${b.nombre}`, b.nombre)} className="text-xs px-2.5 py-1 bg-emerald-600 text-white rounded">
                Descargar
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
