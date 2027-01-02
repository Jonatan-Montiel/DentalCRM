package mx.dentalcrm.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.util.Log;

import java.util.concurrent.Future;

/**
 * Actualiza con la app cerrada. Instalar cierra la app, así que espera 20 minutos desde que se dejó de usar:
 * para entonces la sesión ya venció (15 min, js/inactividad.js) y no se pierde nada a medio capturar.
 */
public final class UpdateJob extends JobService {
    static final int CADA_6_H = 7001, AL_CERRAR = 7002;
    private final android.util.SparseArray<Future<?>> tareas = new android.util.SparseArray<>();

    static void alAbrir(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        js.cancel(AL_CERRAR);
        if (js.getPendingJob(CADA_6_H) == null) programar(js, trabajo(c, CADA_6_H).setPeriodic(6 * 60 * 60_000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY));
    }

    static void alCerrar(Context c) {
        programar(c.getSystemService(JobScheduler.class), trabajo(c, AL_CERRAR).setMinimumLatency(20 * 60_000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY));
    }

    private static JobInfo.Builder trabajo(Context c, int id) {
        return new JobInfo.Builder(id, new ComponentName(c, UpdateJob.class)).setPersisted(true);
    }

    private static void programar(JobScheduler js, JobInfo.Builder b) {
        try { js.schedule(b.build()); } catch (RuntimeException e) { Log.w(Updater.T, "No se programó: " + e); }
    }

    @Override public boolean onStartJob(JobParameters p) {
        boolean yaPaso = p.getJobId() == AL_CERRAR || getSystemService(JobScheduler.class).getPendingJob(AL_CERRAR) == null;
        tareas.put(p.getJobId(), Updater.enSegundoPlano(getApplicationContext(), yaPaso, () -> jobFinished(p, false)));
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) {
        Future<?> f = tareas.get(p.getJobId());
        if (f != null) f.cancel(true);
        return true;
    }
}
