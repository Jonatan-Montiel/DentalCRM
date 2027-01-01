// Cifra los respaldos con una contraseña (AES-256-GCM, llave derivada con PBKDF2). Sin ella no se pueden abrir.
const VUELTAS = 600000;
const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const deB64 = (t) => Uint8Array.from(atob(t), c => c.charCodeAt(0));

async function llave(contrasena, sal, vueltas) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(contrasena), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: vueltas }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function cifrar(datos, contrasena) {
  const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const claro = new TextEncoder().encode(JSON.stringify(datos));
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await llave(contrasena, sal, VUELTAS), claro));
  return JSON.stringify({ formato: 'dentalcrm-cifrado-1', vueltas: VUELTAS, sal: b64(sal), iv: b64(iv), datos: b64(cifrado) });
}

export const estaCifrado = (r) => r?.formato === 'dentalcrm-cifrado-1';

export async function descifrar(r, contrasena) {
  if (!(r.vueltas > 0 && r.vueltas <= 5e6)) throw new Error('El archivo del respaldo está dañado');
  try {
    const k = await llave(contrasena, deB64(r.sal), r.vueltas);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(r.iv) }, k, deB64(r.datos))));
  } catch { throw new Error('La contraseña no es correcta o el archivo está dañado'); }
}
