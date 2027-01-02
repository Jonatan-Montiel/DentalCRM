package mx.dentalcrm.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Recibe de Android el resultado de la instalación. */
public final class UpdateReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { Updater.resultado(c.getApplicationContext(), i); }
}
