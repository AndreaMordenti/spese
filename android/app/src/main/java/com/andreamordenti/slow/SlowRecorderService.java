package com.andreamordenti.slow;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.IBinder;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import java.io.File;
import java.util.ArrayList;
import java.util.List;

// Registrazione lunga di Brain: gira in primo piano con la notifica, così continua a schermo spento.
// L'audio va in file .m4a (AAC mono, 32 kbps: circa 14 MB l'ora); sopra i 20 MB passa a un file nuovo,
// perché la trascrizione accetta file fino a 25 MB.
public class SlowRecorderService extends Service {
    static final String ACT_START = "start", ACT_PAUSE = "pause", ACT_RESUME = "resume", ACT_STOP = "stop";
    static final int NOTIF_ID = 7101;
    static final long MAX_BYTES = 20L * 1024 * 1024;

    // Stato condiviso con il plugin (un solo registratore alla volta).
    static String state = "idle"; // idle | rec | paused | stopped
    static final List<String> files = new ArrayList<>();
    static long startedAt = 0, pausedAt = 0, pausedTotal = 0, stoppedMs = 0;

    private MediaRecorder rec;
    private File dir;

    static long elapsed() {
        if (state.equals("idle")) return 0;
        if (state.equals("stopped")) return stoppedMs;
        long now = state.equals("paused") ? pausedAt : SystemClock.elapsedRealtime();
        return now - startedAt - pausedTotal;
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent != null && intent.getAction() != null ? intent.getAction() : "";
        try {
            switch (a) {
                case ACT_START: start(); break;
                case ACT_PAUSE: if (rec != null && state.equals("rec")) { rec.pause(); pausedAt = SystemClock.elapsedRealtime(); state = "paused"; notifyState(); } break;
                case ACT_RESUME: if (rec != null && state.equals("paused")) { rec.resume(); pausedTotal += SystemClock.elapsedRealtime() - pausedAt; state = "rec"; notifyState(); } break;
                case ACT_STOP: stop(); break;
                default: break;
            }
        } catch (Exception e) { stop(); }
        return START_NOT_STICKY;
    }

    private File nextFile() { return new File(dir, "rec-" + System.currentTimeMillis() + "-" + files.size() + ".m4a"); }

    private void start() throws Exception {
        if (state.equals("rec") || state.equals("paused")) return;
        dir = new File(getFilesDir(), "brain"); dir.mkdirs();
        files.clear(); pausedTotal = 0; stoppedMs = 0;
        Notification n = build("Slow sta registrando");
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        else startForeground(NOTIF_ID, n);
        rec = Build.VERSION.SDK_INT >= 31 ? new MediaRecorder(this) : new MediaRecorder();
        rec.setAudioSource(MediaRecorder.AudioSource.MIC);
        rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
        rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
        rec.setAudioChannels(1);
        rec.setAudioSamplingRate(22050);
        rec.setAudioEncodingBitRate(32000);
        File f = nextFile(); files.add(f.getAbsolutePath());
        rec.setOutputFile(f.getAbsolutePath());
        rec.setMaxFileSize(MAX_BYTES);
        rec.setOnInfoListener((mr, what, extra) -> {
            if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_APPROACHING && Build.VERSION.SDK_INT >= 26) {
                try { File nf = nextFile(); mr.setNextOutputFile(nf); files.add(nf.getAbsolutePath()); } catch (Exception ignored) {}
            }
        });
        rec.prepare();
        rec.start();
        startedAt = SystemClock.elapsedRealtime();
        state = "rec";
    }

    private void stop() {
        if (state.equals("rec") || state.equals("paused")) stoppedMs = elapsed();
        if (rec != null) { try { rec.stop(); } catch (Exception ignored) {} rec.release(); rec = null; }
        state = files.isEmpty() ? "idle" : "stopped";
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE); else stopForeground(true);
        stopSelf();
    }

    @Override public void onDestroy() { if (rec != null) stop(); super.onDestroy(); }

    private void notifyState() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIF_ID, build(state.equals("paused") ? "Registrazione in pausa" : "Slow sta registrando"));
    }

    private PendingIntent action(String act, int code) {
        Intent i = new Intent(this, SlowRecorderService.class).setAction(act);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification build(String title) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null && nm.getNotificationChannel("slow_rec") == null)
            nm.createNotificationChannel(new NotificationChannel("slow_rec", "Registrazioni di Brain", NotificationManager.IMPORTANCE_LOW));
        Intent open = new Intent(this, MainActivity.class).putExtra(SlowWidgets.EXTRA_ROUTE, "#brain").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 11, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        boolean paused = state.equals("paused");
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, "slow_rec")
            .setSmallIcon(R.drawable.ic_stat_slow).setColor(0xFFE39A5E)
            .setContentTitle(title).setContentIntent(pi).setOngoing(true).setOnlyAlertOnce(true)
            .addAction(0, paused ? "Riprendi" : "Pausa", action(paused ? ACT_RESUME : ACT_PAUSE, 21))
            .addAction(0, "Ferma", action(ACT_STOP, 22));
        if (!paused) b.setUsesChronometer(true).setWhen(System.currentTimeMillis() - elapsed());
        return b.build();
    }
}
