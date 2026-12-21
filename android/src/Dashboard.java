package org.myspace.community;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.util.List;

public class Dashboard extends AppWidgetProvider {
    public static final class Tasks extends Dashboard {}
    public static final class Events extends Dashboard {}

    @Override public void onUpdate(Context c,AppWidgetManager manager,int[] ids) {
        PlanReceiver.refresh(c,goAsync());
    }
    @Override public void onAppWidgetOptionsChanged(Context c,AppWidgetManager manager,int id,Bundle options) {
        PlanReceiver.refresh(c,goAsync());
    }

    static ComponentName component(Context c,boolean tasks) {
        return new ComponentName(c,tasks?Tasks.class:Events.class);
    }

    static boolean pin(Context c,boolean tasks) {
        AppWidgetManager manager=AppWidgetManager.getInstance(c);
        return manager.isRequestPinAppWidgetSupported() &&
                manager.requestPinAppWidget(component(c,tasks),null,null);
    }
    static void render(Context c,DayPlan plan) {
        render(c,plan,true);
        render(c,plan,false);
    }
    private static void render(Context c,DayPlan plan,boolean tasks) {
        AppWidgetManager manager=AppWidgetManager.getInstance(c);
        for (int id:manager.getAppWidgetIds(component(c,tasks))) {
            int height=manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT);
            int limit=height>0 && height<110?2:DayPlan.LIMIT;
            String title=tasks?"待办清单":"近期日程";
            RemoteViews views=new RemoteViews(c.getPackageName(),R.layout.widget);
            views.setTextViewText(R.id.heading,title);
            views.setImageViewResource(R.id.symbol,tasks?R.drawable.ic_tasks:R.drawable.ic_events);
            views.setOnClickPendingIntent(R.id.widget,Reminders.open(c,tasks?"tasks":"calendar"));
            views.removeAllViews(R.id.list);
            if (plan==null) {
                views.setTextViewText(R.id.empty,"暂时无法读取，点按打开自留地通用版");
                views.setTextViewText(R.id.count,"");
                views.setViewVisibility(R.id.empty,View.VISIBLE);
                views.setViewVisibility(R.id.list,View.GONE);
            } else {
                List<DayPlan.Line> lines=tasks?plan.tasks:plan.events;
                String meta=tasks?plan.taskCount+" 件待办":plan.today.getMonthValue()+"月"+plan.today.getDayOfMonth()+"日";
                views.setTextViewText(R.id.count,meta+"  ›");
                views.setTextViewText(R.id.empty,tasks?"待办已清空，点按查看任务":"暂无近期日程，点按打开日历");
                views.setViewVisibility(R.id.empty,lines.isEmpty()?View.VISIBLE:View.GONE);
                views.setViewVisibility(R.id.list,lines.isEmpty()?View.GONE:View.VISIBLE);
                for (int pos=0;pos<Math.min(limit,lines.size());pos++) {
                    DayPlan.Line line=lines.get(pos);
                    RemoteViews child=new RemoteViews(c.getPackageName(),R.layout.widget_row);
                    child.setTextViewText(R.id.when,line.label);
                    if (line.late) child.setTextColor(R.id.when,c.getColor(R.color.late));
                    child.setTextViewText(R.id.title,line.row.title);
                    child.setOnClickPendingIntent(R.id.row,Reminders.open(c,line.row.id));
                    views.addView(R.id.list,child);
                }
            }
            manager.updateAppWidget(id,views);
        }
    }
}
