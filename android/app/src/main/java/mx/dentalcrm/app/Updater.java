package mx.dentalcrm.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.HttpsURLConnection;

/**
 * Mantiene la app al día (mismo mecanismo que Dayanto):
 * - Descarga la versión nueva a la carpeta privada y comprueba SHA-256, paquete, versión y firma.
 * - App abierta: pregunta y abre la confirmación de Android.
 * - App cerrada (Android 12 o posterior, con el permiso de instalar): la instala sola, ver UpdateJob.
 * Pregunta primero a la página (Cloudflare) y, si no responde, a la API de GitHub (Releases).
 */
final class Updater {
    static final String T = "DCUpd";
    private static final String APK = "dentalcrm.apk";
    private static final String API = "https://api.github.com/repos/Jonatan-Montiel/DentalCRM/releases/tags/apk";
    private static final String DESCARGA_GH = "https://github.com/Jonatan-Montiel/DentalCRM/releases/download/apk/";
    private static final long MAX_APK = 30_000_000L;
    private static final Handler UI = new Handler(Looper.getMainLooper());
    private static final ExecutorService COLA = Executors.newSingleThreadExecutor();
    private static final Object CANDADO = new Object();

    private static volatile Activity visible;
    private static volatile int sesion = -1;      // instalación en curso
    private static volatile boolean respondio;    // Android ya contestó a esa instalación
    private static AlertDialog aviso;             // solo desde el hilo principal
    private static boolean pidiendoPermiso;

    /** Versión publicada. */
    static final class Version {
        final long vc; final String sha, url;
        Version(long vc, String sha, String url) throws JSONException {
            if (vc <= 0 || !sha.matches("[0-9a-f]{64}")) throw new JSONException("Datos de versión inválidos");
            this.vc = vc; this.sha = sha; this.url = url;
        }
    }

    // ---------- Con la app abierta ----------

    static void alVolver(MainActivity a) {
        synchronized (CANDADO) { visible = a; }
        if (Build.VERSION.SDK_INT >= 31) UpdateJob.alAbrir(a);
        avisarActualizada(a);
        if (aviso != null && aviso.isShowing()) {
            if (pidiendoPermiso && puedeInstalar(a)) actualizar(a);
            return;
        }
        final SharedPreferences sp = prefs(a);
        if (Math.abs(System.currentTimeMillis() - sp.getLong("upd-check", 0)) < 10 * 60 * 1000L) return;
        sp.edit().putLong("upd-check", System.currentTimeMillis()).apply();
        final Context c = a.getApplicationContext();
        COLA.execute(() -> {
            try {
                Version v = consultar();
                Log.i(T, "remota=" + v.vc + " instalada=" + instalada(c));
                if (v.vc <= instalada(c)) { lista(c).delete(); return; }
                try { preparar(c, v); } catch (Exception e) { Log.w(T, "descarga: " + e); } // se reintenta al tocar Actualizar
                UI.post(() -> { if (visible == a && !a.isFinishing()) mostrar(a, v); });
            } catch (Exception e) {
                Log.w(T, "No se pudo revisar: " + e);
                sp.edit().putLong("upd-check", 0).apply();
            }
        });
    }

    static void alSalir(Activity a) {
        synchronized (CANDADO) { if (visible != a) return; visible = null; }
        if (Build.VERSION.SDK_INT >= 31) UpdateJob.alCerrar(a);
    }

    static void alDestruir(Activity a) {
        if (aviso != null && aviso.getOwnerActivity() == a) { aviso.dismiss(); aviso = null; }
    }

    private static void mostrar(Activity a, Version v) {
        if (aviso != null && aviso.isShowing()) return;
        pidiendoPermiso = false;
        aviso = new AlertDialog.Builder(a)
                .setTitle("Hay una versión nueva de DentalCRM")
                .setMessage("Versión " + v.vc + " (tienes la " + instalada(a) + "). No se borra ningún dato. Si estás capturando algo, guárdalo antes de actualizar.")
                .setPositiveButton("Actualizar", null)
                .setNegativeButton("Después", null)
                .setNeutralButton("Usar navegador", null)
                .setCancelable(false).create();
        aviso.setOwnerActivity(a);
        aviso.show();
        // Así el aviso no se cierra al tocar: muestra el avance y los errores
        aviso.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(b -> actualizar(a));
        aviso.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(b -> navegador(a));
        aviso.getButton(AlertDialog.BUTTON_NEUTRAL).setVisibility(android.view.View.GONE);
    }

    private static void decir(String texto, String boton, boolean conNavegador) {
        UI.post(() -> {
            if (aviso == null || !aviso.isShowing()) return;
            aviso.setMessage(texto);
            android.widget.Button b = aviso.getButton(AlertDialog.BUTTON_POSITIVE);
            b.setEnabled(boton != null);
            if (boton != null) b.setText(boton);
            aviso.getButton(AlertDialog.BUTTON_NEUTRAL).setVisibility(conNavegador ? android.view.View.VISIBLE : android.view.View.GONE);
        });
    }

    private static void fallo(String texto) { decir(texto, "Intentar de nuevo", true); }

    private static void navegador(Activity a) {
        try { a.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(MainActivity.BASE + "dl/" + APK))); }
        catch (Exception e) { Toast.makeText(a, "No hay un navegador para descargarla", Toast.LENGTH_SHORT).show(); }
    }

    private static void actualizar(Activity a) {
        if (Build.VERSION.SDK_INT < 26) { navegador(a); return; } // ese Android da el permiso al navegador, no a la app
        if (!puedeInstalar(a)) {
            if (!pidiendoPermiso) {
                pidiendoPermiso = true;
                decir("Android necesita tu permiso una sola vez. Toca «Dar permiso», activa «Permitir de esta fuente» y regresa. Las siguientes podrán instalarse solas.", "Dar permiso", true);
                return;
            }
            try { a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + a.getPackageName()))); }
            catch (Exception e) { fallo("No se pudo abrir el permiso. Búscalo en Ajustes, Apps, DentalCRM, Instalar apps desconocidas."); }
            return;
        }
        pidiendoPermiso = false;
        decir("Descargando y comprobando la versión nueva…", null, false);
        final Context c = a.getApplicationContext();
        COLA.execute(() -> {
            try {
                Version v = consultar();
                if (v.vc <= instalada(c)) { UI.post(() -> { if (aviso != null) aviso.dismiss(); }); return; }
                instalar(c, preparar(c, v), false);
            } catch (Exception e) {
                Log.w(T, "No se pudo actualizar: " + e);
                fallo("No se pudo descargar o comprobar la versión nueva. Revisa tu conexión e inténtalo de nuevo.");
            }
        });
    }

    private static void avisarActualizada(Activity a) {
        long v = instalada(a), antes = prefs(a).getLong("upd-vista", 0);
        if (antes == v) return;
        prefs(a).edit().putLong("upd-vista", v).apply();
        if (antes > 0 && v > antes) Toast.makeText(a, "DentalCRM se actualizó a la versión " + v, Toast.LENGTH_LONG).show();
    }

    // ---------- Con la app cerrada ----------

    /** Descarga y, si nadie usa la app, instala sin preguntar. Un solo intento por versión; si no se puede, queda el aviso al abrir. */
    static Future<?> enSegundoPlano(Context c, boolean instalar, Runnable fin) {
        return COLA.submit(() -> {
            try {
                if (!puedeInstalar(c)) return;
                Version v = consultar();
                if (v.vc <= instalada(c)) { lista(c).delete(); return; }
                File apk = preparar(c, v);
                if (!instalar || visible != null || prefs(c).getLong("upd-sola", 0) == v.vc) return;
                prefs(c).edit().putLong("upd-sola", v.vc).apply();
                Log.i(T, "Instalando sola la versión " + v.vc);
                instalar(c, apk, true);
            } catch (Exception e) {
                Log.w(T, "Segundo plano: " + e);
            } finally { fin.run(); }
        });
    }

    // ---------- Consultar, descargar y comprobar ----------

    private static Version consultar() throws Exception {
        for (String h : new String[]{MainActivity.BASE, MainActivity.MIRROR}) {
            if (h.isEmpty()) continue;
            try {
                JSONObject o = new JSONObject(texto(h + "dl/version.json?t=" + System.currentTimeMillis()));
                return new Version(o.getLong("vc"), o.getString("sha"), h + "dl/" + APK);
            } catch (Exception e) { Log.i(T, "no respondió " + h + ": " + e); }
        }
        JSONObject o = new JSONObject(texto(API));
        Matcher m = Pattern.compile("vc=(\\d+)").matcher(o.optString("body", ""));
        JSONArray as = o.getJSONArray("assets");
        for (int i = 0; i < as.length(); i++) {
            JSONObject f = as.getJSONObject(i);
            if (APK.equals(f.optString("name")) && m.find())
                return new Version(Long.parseLong(m.group(1)), f.getString("digest").replace("sha256:", ""), DESCARGA_GH + APK);
        }
        throw new IOException("Sin versión publicada");
    }

    private static String texto(String u) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        bajar(u, o, 200_000);
        return o.toString("UTF-8");
    }

    private static void bajar(String u, OutputStream out, long max) throws IOException {
        HttpsURLConnection h = (HttpsURLConnection) new URL(u).openConnection();
        h.setConnectTimeout(10_000); h.setReadTimeout(15_000); h.setUseCaches(false);
        h.setRequestProperty("User-Agent", "DentalCRM");
        try {
            if (h.getResponseCode() != 200) throw new IOException("HTTP " + h.getResponseCode());
            try (InputStream in = h.getInputStream()) {
                byte[] b = new byte[32 * 1024]; long total = 0; int n;
                while ((n = in.read(b)) != -1) {
                    total += n;
                    if (total > max) throw new IOException("Archivo demasiado grande");
                    if (Thread.currentThread().isInterrupted()) throw new IOException("Interrumpida");
                    out.write(b, 0, n);
                }
            }
        } finally { h.disconnect(); }
    }

    private static File lista(Context c) { return new File(c.getCacheDir(), "nueva.apk"); }

    private static File preparar(Context c, Version v) throws Exception {
        File f = lista(c);
        if (f.isFile() && valida(c, f, v)) return f;
        try (OutputStream o = new FileOutputStream(f)) { bajar(v.url, o, MAX_APK); }
        if (!valida(c, f, v)) { f.delete(); throw new IOException("El APK no pasó la comprobación"); }
        Log.i(T, "APK comprobado: versión " + v.vc);
        return f;
    }

    private static boolean valida(Context c, File f, Version v) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(f)) { byte[] b = new byte[32 * 1024]; int n; while ((n = in.read(b)) != -1) md.update(b, 0, n); }
        StringBuilder sb = new StringBuilder();
        for (byte b : md.digest()) sb.append(String.format(java.util.Locale.ROOT, "%02x", b));
        if (!sb.toString().equals(v.sha)) return false;
        PackageManager pm = c.getPackageManager();
        int fl = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo nueva = pm.getPackageArchiveInfo(f.getAbsolutePath(), fl);
        PackageInfo actual = pm.getPackageInfo(c.getPackageName(), fl);
        if (nueva == null || !c.getPackageName().equals(nueva.packageName)
                || codigo(nueva) != v.vc || codigo(nueva) <= codigo(actual)) return false;
        Signature[] n = firmas(nueva), a = firmas(actual);
        return n != null && n.length > 0 && a != null && new HashSet<>(Arrays.asList(n)).equals(new HashSet<>(Arrays.asList(a)));
    }

    private static Signature[] firmas(PackageInfo p) {
        if (Build.VERSION.SDK_INT < 28) return p.signatures;
        return p.signingInfo == null ? null : p.signingInfo.getApkContentsSigners();
    }

    private static long codigo(PackageInfo p) { return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode; }

    static long instalada(Context c) {
        try { return codigo(c.getPackageManager().getPackageInfo(c.getPackageName(), 0)); }
        catch (PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); }
    }

    private static boolean puedeInstalar(Context c) {
        return Build.VERSION.SDK_INT >= 26 && c.getPackageManager().canRequestPackageInstalls();
    }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("dc", Context.MODE_PRIVATE); }

    // ---------- Instalar ----------

    private static void instalar(Context c, File apk, boolean sola) throws IOException {
        PackageInstaller pi = c.getPackageManager().getPackageInstaller();
        sesion = -1;
        for (PackageInstaller.SessionInfo s : pi.getMySessions()) // intentos anteriores sin terminar
            try { pi.abandonSession(s.getSessionId()); } catch (RuntimeException ignored) { }
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(c.getPackageName());
        p.setSize(apk.length());
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(sola
                ? PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED : PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
        final int id = pi.createSession(p);
        boolean enviada = false;
        try (PackageInstaller.Session s = pi.openSession(id)) {
            try (InputStream in = new FileInputStream(apk); OutputStream out = s.openWrite("base.apk", 0, apk.length())) {
                byte[] b = new byte[32 * 1024]; int n;
                while ((n = in.read(b)) != -1) out.write(b, 0, n);
                s.fsync(out);
            }
            // Android completa este aviso (explícito y solo para esta app) con el resultado: por eso es modificable
            PendingIntent r = PendingIntent.getBroadcast(c, id, new Intent(c, UpdateReceiver.class),
                    Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            synchronized (CANDADO) {
                if (sola && (visible != null || Thread.currentThread().isInterrupted())) return; // volvieron a abrirla
                sesion = id; respondio = false;
                s.commit(r.getIntentSender());
                enviada = true;
            }
        } finally { if (!enviada) pi.abandonSession(id); }
        if (!sola) UI.postDelayed(() -> { if (sesion == id && !respondio) fallo(motivo(-1)); }, 25_000);
    }

    static void resultado(Context c, Intent r) {
        int id = r.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1);
        int st = r.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        Log.i(T, "Instalación: " + st + " " + r.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        if (id < 0 || id != sesion) return;
        boolean yaPregunto = respondio;
        respondio = true;
        if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirmar = r.getParcelableExtra(Intent.EXTRA_INTENT);
            Activity a = visible;
            if (a == null || confirmar == null) { // en segundo plano no se interrumpe: se avisa al abrir la app
                sesion = -1;
                c.getPackageManager().getPackageInstaller().abandonSession(id);
                fallo("No se terminó de instalar. Inténtalo de nuevo.");
                return;
            }
            decir("Confirma la instalación en la ventana de Android. Al terminar, la app se cierra: vuelve a abrirla.", "Abrir otra vez", true);
            try { a.startActivity(confirmar); } catch (RuntimeException e) { fallo("No se pudo abrir la confirmación de Android."); }
            return;
        }
        sesion = -1;
        if (st != PackageInstaller.STATUS_SUCCESS) fallo(st == PackageInstaller.STATUS_FAILURE_ABORTED && !yaPregunto ? motivo(-1) : motivo(st));
    }

    /** -1: el instalador no llegó a preguntar; en Samsung casi siempre es el Bloqueador automático. */
    private static String motivo(int st) {
        boolean bloqueo = st == -1 || st == PackageInstaller.STATUS_FAILURE_BLOCKED;
        if (bloqueo && "samsung".equalsIgnoreCase(Build.MANUFACTURER))
            return "El Bloqueador automático de Samsung no deja instalarla. Desactívalo en Ajustes, Seguridad y privacidad, Bloqueador automático. Después de actualizar puedes volver a activarlo.";
        if (bloqueo) return "El teléfono no dejó instalarla. Revisa el permiso para instalar apps e inténtalo de nuevo.";
        if (st == PackageInstaller.STATUS_FAILURE_ABORTED) return "Se canceló la instalación. Inténtalo de nuevo cuando quieras.";
        if (st == PackageInstaller.STATUS_FAILURE_STORAGE) return "No hay espacio suficiente en el teléfono. Libera espacio e inténtalo de nuevo.";
        return "Android no pudo instalar la versión nueva. Inténtalo de nuevo.";
    }
}
