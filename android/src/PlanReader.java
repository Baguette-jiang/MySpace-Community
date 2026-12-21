package org.myspace.community;

import android.util.JsonReader;
import java.io.IOException;
import java.io.StringReader;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Stream only scheduling and display fields. No copy of the full workspace in the alarm queue. */
final class PlanReader {
    static DayPlan read(String value, Map<String,?> scheduled, long now, ZoneId zone) throws IOException {
        List<DayPlan.Row> rows=new ArrayList<>();
        Set<String> hidden=new HashSet<>();
        if (!value.isEmpty()) try (JsonReader input=new JsonReader(new StringReader(value))) {
            input.beginObject();
            while (input.hasNext()) {
                switch (input.nextName()) {
                    case "items":
                        input.beginArray();
                        while (input.hasNext()) {
                            DayPlan.Row r=row(input);
                            switch (r.kind) {
                                case "task": case "event": case "workspace":
                                    rows.add(r);
                                    break;
                                default: break;
                            }
                        }
                        input.endArray();
                        break;
                    case "prefs": preferences(input,hidden); break;
                    default: input.skipValue();
                }
            }
            input.endObject();
        }
        return new DayPlan(rows,hidden,scheduled,now,zone);
    }

    private static void preferences(JsonReader input,Set<String> hidden) throws IOException {
        input.beginObject();
        while (input.hasNext()) {
            if (!input.nextName().equals("custom")) {input.skipValue(); continue;}
            input.beginArray();
            while (input.hasNext()) {
                input.beginObject();
                boolean archived=false;
                String area="";
                while (input.hasNext()) {
                    switch (input.nextName()) {
                        case "area": area=input.nextString(); break;
                        case "archived": archived=input.nextBoolean(); break;
                        default: input.skipValue();
                    }
                }
                input.endObject();
                if (archived && !area.isEmpty()) hidden.add(area);
            }
            input.endArray();
        }
        input.endObject();
    }

    private static DayPlan.Row row(JsonReader input) throws IOException {
        DayPlan.Row r=new DayPlan.Row();
        input.beginObject();
        while (input.hasNext()) {
            switch(input.nextName()) {
                case "id": r.id=input.nextString(); break;
                case "kind": r.kind=input.nextString(); break;
                case "title": r.title=input.nextString(); break;
                case "date": r.date=input.nextString(); break;
                case "time": r.time=input.nextString(); break;
                case "endDate": r.endDate=input.nextString(); break;
                case "endTime": r.endTime=input.nextString(); break;
                case "plan": r.plan=input.nextString(); break;
                case "planTime": r.planTime=input.nextString(); break;
                case "repeat": r.repeat=input.nextString(); break;
                case "focusDay": r.focusDay=input.nextString(); break;
                case "priority": r.priority=input.nextInt(); break;
                case "area": r.area=input.nextString(); break;
                case "archived": r.inactive|=input.nextBoolean(); break;
                case "deleted": r.inactive|=!input.nextString().isEmpty(); break;
                case "completed": r.done=!input.nextString().isEmpty(); break;
                case "links":
                    input.beginArray();
                    while (input.hasNext()) r.links.add(input.nextString());
                    input.endArray();
                    break;
                case "fields":
                    input.beginObject();
                    while (input.hasNext()) {
                        switch (input.nextName()) {
                            case "androidReminder": r.reminder=input.nextString(); break;
                            case "workspace": r.workspace=input.nextString(); break;
                            case "until": r.until=input.nextString(); break;
                            default: input.skipValue();
                        }
                    }
                    input.endObject();
                    break;
                default: input.skipValue();
            }
        }
        input.endObject();
        return r;
    }
}
