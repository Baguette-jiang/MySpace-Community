package org.myspace.community;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** Local app data never leaves the sandbox except via explicit sync. Chunking avoids CursorWindow limits. */
final class LocalStore extends SQLiteOpenHelper {
    LocalStore(Context context) { super(context, "pocket.sqlite", null, 1); }
    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE docs(slot INTEGER, part INTEGER, bytes BLOB NOT NULL, PRIMARY KEY(slot,part))");
        db.execSQL("CREATE TABLE metadata(revision INTEGER NOT NULL)");
        db.execSQL("INSERT INTO metadata VALUES(0)");
    }
    @Override public void onUpgrade(SQLiteDatabase db,int oldVersion,int next) {
        throw new IllegalStateException("Unsupported database version");
    }
    synchronized String read(int slot) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT bytes FROM docs WHERE slot=? ORDER BY part", new String[]{String.valueOf(slot)})) {
            while(c.moveToNext()) {
                byte[] piece = c.getBlob(0);
                out.write(piece,0,piece.length);
            }
        }
        return new String(out.toByteArray(),StandardCharsets.UTF_8);
    }
    synchronized void save(String value,int expected,boolean checkpoint) {
        byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
        if(bytes.length > 24*1024*1024) throw new IllegalArgumentException("Data too large");
        SQLiteDatabase db=getWritableDatabase();
        db.beginTransaction();
        try {
            try (Cursor c=db.rawQuery("SELECT revision FROM metadata",null)) {
                if(!c.moveToNext() || c.getInt(0)!=expected) throw new IllegalStateException("Stale revision");
            }
            if(checkpoint) {
                db.execSQL("DELETE FROM docs WHERE slot=1");
                db.execSQL("INSERT INTO docs SELECT 1,part,bytes FROM docs WHERE slot=0");
            }
            db.execSQL("DELETE FROM docs WHERE slot=0");
            final int chunk=128*1024;
            for(int n=0;n<bytes.length;n+=chunk) {
                db.execSQL("INSERT INTO docs VALUES(0,?,?)",new Object[]{n/chunk,Arrays.copyOfRange(bytes,n,Math.min(n+chunk,bytes.length))});
            }
            db.execSQL("UPDATE metadata SET revision=revision+1");
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }
}
