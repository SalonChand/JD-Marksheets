package com.johndewey.marksheets

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters

class NotifWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    override fun doWork(): Result {
        try { AlertService.start(applicationContext) } catch (e: Exception) {}
        return if (Checker.check(applicationContext)) Result.success() else Result.retry()
    }
}
