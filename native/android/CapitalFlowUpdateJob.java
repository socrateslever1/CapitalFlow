package com.socrateslever.capitalflow;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** OS-managed periodic discovery; not an exact-time push notification. */
public final class CapitalFlowUpdateJob extends JobService {
    private static final int JOB = 17241;
    private volatile Thread worker;

    static void schedule(Context context) {
        try {
            JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler != null && scheduler.getPendingJob(JOB) == null) {
                scheduler.schedule(new JobInfo.Builder(JOB, new ComponentName(context, CapitalFlowUpdateJob.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPeriodic(15 * 60 * 1000L)
                    .build());
            }
        } catch (RuntimeException e) {
            android.util.Log.w("CapitalFlowUpdate", "Background scheduling unavailable", e);
        }
    }

    @Override public boolean onStartJob(JobParameters params) {
        if (worker != null) return false;
        // Mesma cadência periódica do job de atualização: garante a volta
        // do ícone sazonal mesmo sem abrir o app na virada da janela.
        SeasonalLauncherIcon.apply(getApplicationContext());
        Thread current = new Thread(() -> {
            boolean complete = CapitalFlowApkInstallerPlugin.checkPublishedUpdate(getApplicationContext());
            if (worker == Thread.currentThread()) {
                worker = null;
                jobFinished(params, !complete);
            }
        }, "CapitalFlow-UpdateJob");
        worker = current;
        current.start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        Thread current = worker;
        worker = null;
        if (current != null) current.interrupt();
        return true;
    }
}
