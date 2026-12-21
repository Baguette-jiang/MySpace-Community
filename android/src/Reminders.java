package org.myspace.community;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;
import java.util.Map;
import org.json.JSONObject;

final class Reminders {
    private static final String PREFIX="daily.alert.";
    static final String ALARM="org.myspace.community.REMIND";
    static final String[] MODES={"both","sound","banner"};
    static final String SCHEDULE="next-alarms-v1";
    private static final int NOTICE=8;

    static String channel(String mode) {
        return PREFIX+("sound".equals(mode) || "banner".equals(mode) ? mode : "both");
    }
    static void channels(Context context) {
        NotificationManager nm=context.getSystemService(NotificationManager.class);
        String[] names={"日程 · 铃声和横幅","日程 · 铃声","日程 · 静音横幅"};
        for (int i=0;i<MODES.length;i++) {
            String id=channel(MODES[i]);
            if (nm.getNotificationChannel(id)!=null) continue;
            NotificationChannel c=new NotificationChannel(id,names[i],i==1 ?
                    NotificationManager.IMPORTANCE_DEFAULT : NotificationManager.IMPORTANCE_HIGH);
            c.setSound(i==2?null:Settings.System.DEFAULT_NOTIFICATION_URI,
                    new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).build());
            c.enableVibration(false);
            c.setShowBadge(false);
            nm.createNotificationChannel(c);
        }
    }
    static boolean needsPermission(Context context) {
        return Build.VERSION.SDK_INT>=33 && context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                !=PackageManager.PERMISSION_GRANTED;
    }
    static boolean exact(Context context) {
        return Build.VERSION.SDK_INT<31 || context.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }
    static String status(Context context) {
        try {
            channels(context);
            NotificationManager nm=context.getSystemService(NotificationManager.class);
            JSONObject result=new JSONObject();
            result.put("enabled",!needsPermission(context) && nm.areNotificationsEnabled());
            result.put("permission",needsPermission(context));
            result.put("exact",exact(context));
            for (String mode:MODES) {
                NotificationChannel c=nm.getNotificationChannel(channel(mode));
                result.put(mode,c!=null && c.getImportance()!=NotificationManager.IMPORTANCE_NONE);
            }
            result.put("error",context.getSharedPreferences(SCHEDULE,0).getBoolean("error",false));
            return result.toString();
        } catch (Exception e) { return ""; }
    }

    static PendingIntent open(Context context,String target) {
        Intent intent=new Intent(context,MainActivity.class)
                .setAction(Intent.ACTION_VIEW)
                .setData(new Uri.Builder().scheme("myspace-community").authority("open").appendPath(target).build())
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context,0,intent,
                PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }

    private static boolean notify(Context context,String target,String title,String text,String mode) {
        NotificationManager nm=context.getSystemService(NotificationManager.class);
        if (needsPermission(context) || !nm.areNotificationsEnabled()) return false;
        NotificationChannel c=nm.getNotificationChannel(channel(mode));
        if (c==null || c.getImportance()==NotificationManager.IMPORTANCE_NONE) return false;
        Notification.Builder builder=new Notification.Builder(context,c.getId())
                .setSmallIcon(R.drawable.ic_leaf)
                .setContentTitle(title)
                .setContentText(text)
                .setCategory(Notification.CATEGORY_EVENT)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setAutoCancel(true)
                .setContentIntent(open(context,target));
        nm.notify(PREFIX+target,NOTICE,builder.build());
        return true;
    }
    static boolean test(Context context,String mode) {
        channels(context);
        return notify(context,"calendar","自留地通用版 · 测试提醒","通知已送达，点按打开日历。",mode);
    }

    private static void arm(Context context,long when) {
        AlarmManager alarms=context.getSystemService(AlarmManager.class);
        Intent intent=new Intent(context,PlanReceiver.class).setAction(ALARM);
        PendingIntent op=PendingIntent.getBroadcast(context,1,intent,
                PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        if (when==Long.MAX_VALUE) {
            alarms.cancel(op);
            return;
        }
        if (exact(context)) {
            try {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,when,op);
                return;
            } catch (SecurityException revoked) {
                // The user can revoke exact alarm access after the check.
            }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,when,op);
    }

    static void update(Context context,DayPlan plan,SharedPreferences schedule) {
        // One replaceable alarm handles all calendars, including simultaneous starts.
        arm(context,plan.wakeAt);
        SharedPreferences.Editor edit=schedule.edit().clear();
        for (Map.Entry<String,Long> e:plan.next.entrySet()) edit.putLong(e.getKey(),e.getValue());
        if (!edit.commit()) throw new IllegalStateException("Schedule unavailable");
        NotificationManager nm=context.getSystemService(NotificationManager.class);
        if (!needsPermission(context) && nm.areNotificationsEnabled()) {
            for (StatusBarNotification n:nm.getActiveNotifications()) {
                String tag=n.getTag();
                if (tag!=null && tag.startsWith(PREFIX) && !(PREFIX+"calendar").equals(tag)
                        && !plan.activeAlerts.contains(tag.substring(PREFIX.length()))) nm.cancel(tag,NOTICE);
            }
        }
        if (plan.due.isEmpty()) return;
        channels(context);
        for (DayPlan.Alert alert:plan.due) {
            DayPlan.Row r=alert.row;
            String day=alert.date.equals(plan.today)?"今天":alert.date.equals(plan.today.plusDays(1))?"明天":
                alert.date.getMonthValue()+"月"+alert.date.getDayOfMonth()+"日";
            notify(context,r.id,r.title,day+" "+(r.time.isEmpty()?"全天":r.time)+" · 点按查看日程",alert.mode);
        }
    }
}
