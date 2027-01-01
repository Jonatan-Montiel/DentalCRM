// La app vive en su propia dirección: github.io la comparte con otros proyectos de la cuenta (ale-meses),
// y lo que una página guarda en el navegador lo puede leer la otra. Quien llegue a la dirección vieja pasa a la nueva.
// La app Android anterior (v10 o menos) sigue abriendo aquí hasta que se actualice.
if (location.hostname === 'jonatan-montiel.github.io' && !window.DentalAndroid) {
  Object.keys(localStorage).filter(k => /^sb-.*-auth-token/.test(k)).forEach(k => localStorage.removeItem(k));
  location.replace('https://dentalcrm-zeta.vercel.app/' + location.hash);
}
