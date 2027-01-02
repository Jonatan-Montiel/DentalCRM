#!/bin/bash
# Prueba la app en un emulador y guarda capturas y errores (rama apk-log) para diagnosticar.
set -x
OUT=/tmp/out; mkdir -p $OUT
adb install -r dentalcrm.apk > $OUT/install.txt 2>&1
# Recién arrancado, el emulador apenas se está conectando a la red y el WebView se queda en blanco: espera
for i in $(seq 1 30); do adb shell ping -c 1 -W 2 10.0.2.2 >/dev/null 2>&1 && adb shell dumpsys connectivity | grep -q 'VALIDATED' && break; sleep 2; done
# y, ya con red, se actualizan los servicios de Google, que cierran las apps abiertas
sleep 80
adb logcat -c
adb shell am start -W -n mx.dentalcrm.app/.MainActivity > $OUT/start.txt 2>&1
sleep 15
adb exec-out screencap -p > $OUT/1-login.png
# La app abre en el inicio de sesión de la clínica: pasa al modo demo
# El primer volcado a veces sale sin el contenido del WebView: reintenta
for i in 1 2 3 4 5; do
  adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml $OUT/u.xml >/dev/null 2>&1
  grep -qE 'text="(Probar|Usar) el modo demo"' $OUT/u.xml && break; sleep 2
done
d=$(grep -oE 'text="(Probar|Usar) el modo demo"[^>]*bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' $OUT/u.xml | head -1 | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | tr '[],' '   ')
set -- $d; if [ -n "$1" ]; then adb shell input tap $(( ($1+$3)/2 )) $(( ($2+$4)/2 )); else echo "SIN BOTON DEMO" > $OUT/demo.txt; fi
sleep 6
adb exec-out screencap -p > $OUT/1b-demo.png
# PIN de administrador del modo demo
for i in 1 2 3 4 5; do
  adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml $OUT/u.xml >/dev/null 2>&1
  grep -q 'Modo demo' $OUT/u.xml && break; sleep 2
done
grep -q 'Modo demo' $OUT/u.xml || echo "NO LLEGO A LA PANTALLA DEMO" >> $OUT/demo.txt
b=$(grep -o 'password="true"[^>]*bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' $OUT/u.xml | head -1 | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | tr '[],' '   ')
set -- $b; [ -n "$1" ] && adb shell input tap $(( ($1+$3)/2 )) $(( ($2+$4)/2 ))
sleep 1; adb shell input text 1234; adb shell input keyevent 66
sleep 6
adb exec-out screencap -p > $OUT/2-inicio.png
adb shell input keyevent 4; sleep 2
adb shell pidof mx.dentalcrm.app > $OUT/pid.txt 2>&1 || echo "NO CORRE" > $OUT/pid.txt
adb logcat -d > $OUT/logcat-todo.txt
grep -E "AndroidRuntime|FATAL|DentalCRM|DCUpd|chromium|Console" $OUT/logcat-todo.txt | grep -v WindowManager | head -200 > $OUT/errores.txt

# ---- Actualización: una app con versión 1 debe pasar a la publicada ----
P=mx.dentalcrm.app
MAL=0
falla() { echo "FALLA: $*" | tee -a $OUT/actualizar.txt; MAL=1; }
version() { adb shell dumpsys package $P | grep -o 'versionCode=[0-9]*' | head -1 | cut -d= -f2; }
volcar() { adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml $OUT/u.xml >/dev/null 2>&1; }
# Toca el botón con ese texto (espera hasta 40 s)
toca() {
  for i in $(seq 1 20); do
    volcar
    set -- "$1" $(grep -oiE "text=\"($1)\"[^>]*bounds=\"[^\"]*\"" $OUT/u.xml | head -1 | grep -o 'bounds=.*' | grep -oE '[0-9]+')
    [ -n "$5" ] && { adb shell input tap $(( ($2+$4)/2 )) $(( ($3+$5)/2 )); return 0; }
    sleep 2
  done
  falla "no apareció el botón $1"; return 1
}
espera_version() { for i in $(seq 1 30); do v=$(version); [ -n "$v" ] && [ "$v" -gt 1 ] && return 0; sleep 2; done; return 1; }

grep -qs . $OUT/demo.txt && falla "no llegó al modo demo"
grep -q 'NO CORRE' $OUT/pid.txt && falla "la app no quedó abierta"
grep -A3 'FATAL EXCEPTION' $OUT/logcat-todo.txt | grep -q "$P" && falla "la app se cerró por un error"

# 1) Con la app abierta: aviso, permiso y confirmación de Android
adb uninstall $P; adb install vieja.apk; adb logcat -c
adb shell am start -W -n $P/.MainActivity
toca "Actualizar" && sleep 2 && adb exec-out screencap -p > $OUT/3-permiso.png
toca "Dar permiso"; sleep 4; adb exec-out screencap -p > $OUT/4-ajustes.png
adb shell appops set $P REQUEST_INSTALL_PACKAGES allow
adb shell am start -W -n $P/.MainActivity; sleep 6
adb exec-out screencap -p > $OUT/5-confirmar.png
toca "Update|Actualizar|Install"
espera_version && echo "con la app abierta: 1 -> $(version)" >> $OUT/actualizar.txt || falla "no se actualizó con la app abierta"
adb exec-out screencap -p > $OUT/6-actualizada.png
adb logcat -d -s DCUpd AndroidRuntime > $OUT/actualizar-abierta.txt

# 2) Con la app cerrada: se instala sola y conserva lo guardado (el modo demo)
adb uninstall $P; adb install vieja.apk; adb logcat -c
adb shell appops set $P REQUEST_INSTALL_PACKAGES allow
adb shell am start -W -n $P/.MainActivity
toca "Después"; toca "(Probar|Usar) el modo demo"; sleep 6
adb shell input keyevent 3; sleep 3
adb shell dumpsys jobscheduler $P | grep -iE 'JOB #|latency|periodic' | head -20 > $OUT/trabajos.txt
[ "$(version)" = 1 ] || falla "se instaló sin esperar los 20 minutos"
adb shell cmd jobscheduler run -f $P 7002 # adelanta la espera de 20 minutos
espera_version && echo "sola, en segundo plano: 1 -> $(version)" >> $OUT/actualizar.txt || falla "no se actualizó sola"
adb logcat -d -s DCUpd AndroidRuntime > $OUT/actualizar-sola.txt
adb shell am start -W -n $P/.MainActivity; sleep 10
adb exec-out screencap -p > $OUT/7-despues.png
for i in 1 2 3 4 5; do volcar; grep -q 'Modo demo' $OUT/u.xml && break; sleep 2; done
grep -q 'Modo demo' $OUT/u.xml || falla "se perdió lo guardado en el teléfono"
exit $MAL
