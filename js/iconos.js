// Íconos de línea (SVG, 24×24). Heredan el color del texto y son decorativos: el nombre va siempre junto o en aria-label.
const TRAZOS = {
  inicio: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  agenda: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  pacientes: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.5-6 6-6s6 2.5 6 6M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .9 3 2.9 3 5.5"/>',
  prospectos: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/>',
  tratamientos: '<path d="M12 6c-1.5-1.3-3-2-4.5-2C5 4 4 6 4 8.5c0 3 1.5 4 2 7 .4 2.5.8 4.5 2 4.5 2 0 1.5-5.5 4-5.5s2 5.5 4 5.5c1.2 0 1.6-2 2-4.5.5-3 2-4 2-7C20 6 19 4 16.5 4 15 4 13.5 4.7 12 6z"/>',
  pagos: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  config: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  mas: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  clinica: '<path d="M5 20V5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v15M3 20h18M12 7.5v5M9.5 10h5M10 20v-4h4v4"/>',
  doctores: '<circle cx="12" cy="8" r="4"/><path d="M5 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5"/>',
  sillones: '<path d="M6 4l2 9h9M8 13l-1.5-6M12 13v6M7 20h10M17 13l3 3"/>',
  procedimientos: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  usuarios: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3"/>',
  datos: '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>',
  bitacora: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  salir: '<path d="M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M15 8l4 4-4 4M19 12H9"/>',
  mensaje: '<path d="M4 20l1.3-4A8 8 0 1 1 8.5 19z"/>',
  sigue: '<path d="M9 6l6 6-6 6"/>',
  regresa: '<path d="M15 6l-6 6 6 6"/>'
};
export const icono = (nombre) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${TRAZOS[nombre] || ''}</svg>`;
