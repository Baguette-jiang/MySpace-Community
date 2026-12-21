package org.myspace.community;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;
import java.time.ZoneId;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** One serialized rescan after a write, widget update, time change or scheduled alarm. */
public final class PlanReceiver extends BroadcastReceiver {
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();

    @Override public void onReceive(Context context,Intent intent) {
        refresh(context,goAsync());
    }

    static void refresh(Context context,PendingResult pending) {
        Context app=context.getApplicationContext();
        worker.execute(()->{
            try {
                SharedPreferences schedule=app.getSharedPreferences(Reminders.SCHEDULE,0);
                DayPlan plan;
                try (LocalStore db=new LocalStore(app)) {
                    plan=PlanReader.read(db.read(0),schedule.getAll(),System.currentTimeMillis(),ZoneId.systemDefault());
                } catch (Exception e) {
                    schedule.edit().putBoolean("error",true).apply();
                    Dashboard.render(app,null);
                    return;
                }
                try {
                    Reminders.update(app,plan,schedule);
                } catch (Exception e) {
                    schedule.edit().putBoolean("error",true).apply();
                }
                Dashboard.render(app,plan);
            } catch (Exception e) {
                Log.w("MySpace","无法更新桌面组件");
            } finally {
                if (pending!=null) pending.finish();
            }
        });
    }
}
