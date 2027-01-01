// Cierra la sesión cuando nadie usa la app, para que una computadora sola no deje ver pacientes.
// La hora del último uso va en sessionStorage: también cuenta el tiempo con el equipo suspendido o tras recargar.
import { toast } from './ui.js';

const MINUTOS = 15, AVISO = 1;
const CLAVE = 'dentalcrm_ultimo_uso';
const sinUso = () => (Date.now() - Number(sessionStorage.getItem(CLAVE) || 0)) / 60000;
export const vencida = () => sinUso() >= MINUTOS;
export const marcarUso = () => sessionStorage.setItem(CLAVE, Date.now());

let activo = false, avisado = false;
export function vigilarInactividad(alVencer) {
  if (activo) return; activo = true;
  let vencio = false;
  const revisar = () => {
    if (vencio) return;
    if (vencida()) { vencio = true; alVencer(); }
    else if (sinUso() >= MINUTOS - AVISO && !avisado) { avisado = true; toast('La sesión se cerrará en un minuto por falta de uso', 'error'); }
  };
  // Primero revisa: volver a tocar la pantalla después del tiempo no revive la sesión
  const uso = () => { revisar(); if (!vencio) { avisado = false; marcarUso(); } };
  for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove']) window.addEventListener(e, uso, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revisar(); });
  setInterval(revisar, 10000);
}
