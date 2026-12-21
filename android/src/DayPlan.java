package org.myspace.community;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Android 8+ local calendar calculations, also run by the desktop JVM tests. */
final class DayPlan {
    static final int LIMIT = 3;
    static final long GRACE = 60L * 60 * 1000;

    static final class Row {
        String id="", kind="", title="", date="", time="", endDate="", endTime="", repeat="", until="";
        String focusDay="", plan="", planTime="", area="", workspace="", reminder="";
        int priority;
        boolean inactive, done;
        final List<String> links = new ArrayList<>();
    }
    static final class Line {
        final Row row;
        final String label;
        final LocalDate date;
        final String time;
        final boolean late;
        Line(Row row, LocalDate date, String time, String label, boolean late) {
            this.row=row;
            this.date=date;
            this.time=time;
            this.label=label;
            this.late=late;
        }
    }
    static final class Alert {
        final Row row;
        final String mode;
        final LocalDate date;
        Alert(Row row, String mode, LocalDate date) {
            this.row=row;
            this.mode=mode;
            this.date=date;
        }
    }
    final List<Line> tasks = new ArrayList<>(), events = new ArrayList<>();
    final List<Alert> due = new ArrayList<>();
    final Map<String,Long> next = new HashMap<>();
    final Set<String> activeAlerts = new HashSet<>();
    final LocalDate today;
    final ZoneId zone;
    final long now;
    long wakeAt = Long.MAX_VALUE;
    int taskCount;

    DayPlan(List<Row> rows, Set<String> hidden, Map<String,?> pending, long now, ZoneId zone) {
        this.now=now;
        this.zone=zone;
        today=Instant.ofEpochMilli(now).atZone(zone).toLocalDate();
        Set<String> workspaces = new HashSet<>();
        for (Row r: rows) if (r.inactive && "workspace".equals(r.kind)) workspaces.add(r.id);
        for (Row r: rows) {
            if (r.inactive || r.done || hidden.contains(r.area) || workspaces.contains(r.workspace) ||
                !java.util.Collections.disjoint(workspaces,r.links)) continue;
            try {
                if ("task".equals(r.kind)) task(r);
                else if (!r.date.isEmpty() && "event".equals(r.kind)) event(r,pending.get(r.id));
            } catch (DateTimeException | NumberFormatException ignored) {
                // A malformed date in one imported record must not suppress other reminders.
            }
        }
        Comparator<Line> byDate=Comparator.comparing((Line line)->line.date);
        tasks.sort(byDate.thenComparingInt(line->today.toString().equals(line.row.focusDay)?0:1)
                .thenComparingInt(line->-line.row.priority)
                .thenComparing(line->line.time.isEmpty()?"24:00":line.time));
        events.sort(byDate.thenComparing(line->line.time));
        taskCount=tasks.size();
        if (tasks.size()>LIMIT) tasks.subList(LIMIT,tasks.size()).clear();
        if (events.size()>LIMIT) events.subList(LIMIT,events.size()).clear();
    }

    private void task(Row r) {
        String date=r.date, time=r.time;
        if (!r.plan.isEmpty() && (date.isEmpty() || r.plan.compareTo(date)<0)) {
            date=r.plan;
            time=r.planTime;
        }
        boolean late=!r.date.isEmpty() && LocalDate.parse(r.date).isBefore(today);
        if (late) {
            date=r.date;
            time=r.time;
        } else if (today.toString().equals(r.focusDay) && !today.toString().equals(date)) {
            date=today.toString();
            time="";
        }
        LocalDate when=date.isEmpty()?LocalDate.MAX:LocalDate.parse(date);
        String label=date.isEmpty()?"待安排":late?"已逾期":label(when,time);
        tasks.add(new Line(r,when,time,label,late));
    }

    String label(LocalDate date,String time) {
        if (date.equals(today)) return time.isEmpty()?"今天":time;
        String day=date.equals(today.plusDays(1))?"明天":date.getMonthValue()+"/"+date.getDayOfMonth();
        return day+(time.isEmpty()?"":" "+time);
    }

    private static long periods(LocalDate first, LocalDate from, String repeat) {
        if (from.isBefore(first)) return 0;
        switch (repeat) {
            case "daily": return ChronoUnit.DAYS.between(first,from);
            case "weekly": return ChronoUnit.WEEKS.between(first,from);
            case "monthly": return ChronoUnit.MONTHS.between(first.withDayOfMonth(1),from.withDayOfMonth(1));
            case "yearly": return from.getYear()-first.getYear();
            default: return 0;
        }
    }

    private static LocalDate occurrence(LocalDate first,String repeat,long n) {
        switch (repeat) {
            case "daily": return first.plusDays(n);
            case "weekly": return first.plusWeeks(n);
            case "monthly": return first.plusMonths(n);
            case "yearly": return first.plusYears(n);
            default: return n==0 ? first : null;
        }
    }

    private void event(Row r, Object planned) {
        LocalDate first=LocalDate.parse(r.date);
        LocalDate until=r.repeat.isEmpty() || r.until.isEmpty()?LocalDate.MAX:LocalDate.parse(r.until);
        long span=r.endDate.isEmpty()?0:Math.max(0,ChronoUnit.DAYS.between(first,LocalDate.parse(r.endDate)));
        LocalTime start=r.time.isEmpty()?LocalTime.of(9,0):LocalTime.parse(r.time);
        boolean alert=r.reminder.matches("(both|sound|banner):(0|5|10|15|30|60|120|1440)");
        int lead=alert?Integer.parseInt(r.reminder.split(":")[1]):0;
        // Include yesterday for delayed alarms, and a previous period for events spanning midnight.
        long base=periods(first,today.minusDays(1),r.repeat);
        int shown=0;
        for (int offset=-1; offset<=LIMIT+3; offset++) {
            long n=base+offset;
            if (n<0) continue;
            LocalDate date=occurrence(first,r.repeat,n);
            if (date==null || date.isAfter(until)) break;
            long begin=date.atTime(start).atZone(zone).toInstant().toEpochMilli();
            if (alert) {
                long ring=begin-lead*60000L;
                activeAlerts.add(r.id);
                if (ring>now && !next.containsKey(r.id)) {
                    next.put(r.id,ring);
                    wakeAt=Math.min(wakeAt,ring);
                } else if (planned instanceof Long && (Long)planned==ring && ring<=now && now-ring<=GRACE) {
                    due.add(new Alert(r,r.reminder.split(":")[0],date));
                }
            }
            LocalDate last=date.plusDays(span);
            long end=!r.endTime.isEmpty()?last.atTime(LocalTime.parse(r.endTime)).atZone(zone).toInstant().toEpochMilli():
                    (r.time.isEmpty() || span>0)?last.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli():begin+60000L;
            if (end<=now) continue;
            boolean ongoing=date.isBefore(today) || (!r.time.isEmpty() && begin<=now);
            String label=ongoing?"进行中":date.equals(today) && r.time.isEmpty()?"全天":label(date,r.time);
            events.add(new Line(r,date,r.time,label,false));
            if (++shown==LIMIT) break;
        }
    }
}
