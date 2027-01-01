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
exit 0
