package org.myspace.community;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Collections;
import java.util.Map;

/** Run the same reader and planning code as the receiver, with a fixed device clock. */
public final class PlanProbe {
    static final ZoneId ZONE=ZoneId.of("Asia/Shanghai");
    static final String SINGLE="{\"id\":\"one\",\"title\":\"日程\",\"kind\":\"event\",\"date\":\"2026-12-31\",\"time\":\"10:15\",\"fields\":{\"androidReminder\":\"both:15\"}}";
    static final String SERIES="{\"id\":\"every\",\"kind\":\"event\",\"date\":\"2024-02-29\",\"repeat\":\"yearly\",\"fields\":{\"androidReminder\":\"banner:1440\",\"until\":\"2027-02-28\"}}";
    static long at(String time) {
        return ZonedDateTime.parse(time+"+08:00").toInstant().toEpochMilli();
    }
    static DayPlan read(String records, String now, Map<String,?> previous) throws Exception {
        String data="{\"prefs\":{\"custom\":[{\"area\":\"隐藏\",\"archived\":true}]},\"items\":["+records+"],\"base\":{},\"rev\":4}";
        return PlanReader.read(data,previous,at(now),ZONE);
    }
    static DayPlan read(String records, String now) throws Exception {
        return read(records,now,Collections.emptyMap());
    }
    static void check(boolean condition,String message) {
        if (!condition) throw new AssertionError(message);
    }
    public static void main(String[] args) throws Exception {
        String morning="2026-12-31T08:00";
        String noon="2026-12-31T10:00";
        DayPlan created=read(SINGLE,morning);
        check(created.due.isEmpty() && created.wakeAt==at(noon),"wrong time");
        DayPlan fired=read(SINGLE,noon,created.next);
        check(fired.due.size()==1 && fired.next.isEmpty(),"did not fire");
        check(read(SINGLE,noon,fired.next).due.isEmpty(),"duplicate");
        check(read(SINGLE,"2026-12-31T10:30",created.next).due.size()==1,"idle delay");
        check(read(SINGLE,"2026-12-31T13:00",created.next).due.isEmpty(),"stale");
        check(read(SINGLE.replace("10:15","11:15"),noon,created.next).wakeAt==at("2026-12-31T11:00"),"move");
        check(read(SINGLE.replace("both:15",""),noon,created.next).due.isEmpty(),"disabled");
        check(read(SINGLE.replace("\"id\"","\"deleted\":\"deleted\",\"id\""),noon,created.next).due.isEmpty(),"deleted");
        String simultaneous=SINGLE+","+SINGLE.replace("one","two").replace("both","sound");
        check(read(simultaneous,noon,read(simultaneous,morning).next).due.size()==2,"simultaneous");
        DayPlan yearly=read(SERIES,"2026-03-01T08:00");
        check(yearly.wakeAt==at("2027-02-27T09:00") && yearly.events.size()==1,"leap date");
        DayPlan last=read(SERIES,"2027-02-27T09:00",yearly.next);
        check(last.next.isEmpty() && last.due.size()==1 && "banner".equals(last.due.get(0).mode),"until");
        String monthly=SERIES.replace("2024-02-29","2025-01-31").replace("yearly","monthly");
        check(read(monthly,"2026-02-01T06:00").wakeAt==at("2026-02-27T09:00"),"short month");
        check(read(monthly,"2026-03-01T06:00").wakeAt==at("2026-03-30T09:00"),"month anchor");
        String weekly=monthly.replace("monthly","weekly");
        check(read(weekly,"2025-02-01T10:00").wakeAt==at("2025-02-06T09:00"),"weekly");
        check(read(weekly.replace("weekly","daily"),"2025-02-01T10:00").wakeAt==at("2025-02-02T09:00"),"daily");
        String spanning=SINGLE.replace("\"time\"","\"endDate\":\"2027-01-03\",\"time\"");
        check(read(spanning,"2027-01-02T08:00").events.get(0).label.equals("进行中"),"multi-day");
        String tasks="{\"kind\":\"task\",\"id\":\"plan\",\"plan\":\"2026-12-31\"},"+
            "{\"kind\":\"task\",\"id\":\"late\",\"date\":\"2026-12-30\"},"+
            "{\"kind\":\"task\",\"id\":\"done\",\"completed\":\"yes\"},"+
            "{\"kind\":\"task\",\"id\":\"gone\",\"archived\":true},"+
            "{\"kind\":\"task\",\"id\":\"focus\",\"focusDay\":\"2026-12-31\"},"+
            "{\"kind\":\"task\",\"id\":\"unplanned\",\"body\":\"text\"},"+
            "{\"kind\":\"task\",\"area\":\"隐藏\"},"+
            "{\"kind\":\"workspace\",\"archived\":true,\"id\":\"work\"},"+
            "{\"kind\":\"task\",\"links\":[\"work\"]}";
        DayPlan widgets=read(tasks+","+SINGLE,morning);
        check(widgets.taskCount==4 && widgets.tasks.size()==3,"task filters");
        check(widgets.tasks.get(0).late && widgets.tasks.get(1).row.id.equals("focus"),"task order");
        check(widgets.events.size()==1 && "10:15".equals(widgets.events.get(0).label),"event label");
        check(read("",morning).events.isEmpty() && read("",morning).tasks.isEmpty(),"empty");
    }
}
