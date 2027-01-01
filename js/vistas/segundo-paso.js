// Segundo paso para entrar: código de 6 dígitos de una app de autenticación (Google Authenticator, Contraseñas de iPhone…).
// La base no da acceso a administradores ni doctores sin él (rol_actual() en supabase/schema.sql).
import { db } from '../db.js';
import { esc, toast, mensajeError, $ } from '../ui.js';

// Resuelve true al verificar el código y false si la persona regresa
export async function segundoPaso(app) {
  const mfa = db.sb.auth.mfa;
  const { data, error } = await mfa.listFactors(); if (error) throw error;
  const listo = data.all.find(f => f.factor_type === 'totp' && f.status === 'verified');
  let factorId = listo?.id, nuevo = null;
  if (!listo) {
    // Intentos anteriores que no se terminaron
    for (const f of data.all) await mfa.unenroll({ factorId: f.id });
    const r = await mfa.enroll({ factorType: 'totp', friendlyName: 'DentalCRM', issuer: 'DentalCRM' }); if (r.error) throw r.error;
    nuevo = r.data.totp; factorId = r.data.id;
  }
  return new Promise(res => {
    app.innerHTML = `<div class="login"><div class="login-caja">
      <div class="login-logo">🦷</div><h1>${nuevo ? 'Protege tu cuenta' : 'Código de verificación'}</h1>
      ${nuevo ? `<p class="sutil">Solo se hace una vez. Escanea el código con una app de autenticación, como Google Authenticator o Contraseñas de iPhone.</p>
        <img src="${esc(nuevo.qr_code)}" alt="Código QR para la app de autenticación" width="180" height="180" style="display:block;margin:12px auto;background:#fff">
        <p class="sutil">Si estás en el mismo celular, <a href="${esc(nuevo.uri)}">ábrelo en la app</a> o escribe esta clave:<br><code style="word-break:break-all;user-select:all">${esc(nuevo.secret)}</code></p>`
        : '<p class="sutil">Escribe el código de 6 dígitos de tu app de autenticación.</p>'}
      <form id="fcodigo" class="form-grid" style="margin-top:12px">
        <div class="campo completo"><label for="lcodigo">Código</label><input id="lcodigo" name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></div>
        <button class="btn primario completo">Entrar</button>
      </form><button class="btn completo" id="regresar" style="margin-top:8px">Regresar</button>
      ${nuevo ? '' : '<p class="sutil" style="margin-top:12px">¿Perdiste tu teléfono? Pide al administrador que te quite el segundo paso.</p>'}</div></div>`;
    $('#lcodigo').focus();
    $('#regresar').onclick = () => res(false);
    $('#fcodigo').onsubmit = async (e) => {
      e.preventDefault();
      const boton = e.target.querySelector('.primario'); boton.disabled = true;
      try {
        const { error } = await mfa.challengeAndVerify({ factorId, code: e.target.codigo.value.replace(/\D/g, '') });
        if (error) throw error;
        res(true);
      } catch (err) {
        toast(/invalid totp|code/i.test(err.message) ? 'El código no es correcto o ya venció' : mensajeError(err), 'error');
        boton.disabled = false; $('#lcodigo').select();
      }
    };
  });
}
