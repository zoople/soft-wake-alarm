package app.softwake;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Downloads one file to a folder, safely. Plain Java (no Android classes) so it can be tested on a normal JVM. */
final class BirdDownloader {
    interface Progress {
        void update(long done, long total);
    }

    /** Returns null on success (or if the file is already there), otherwise a short error message. */
    static String fetch(File dir, String name, String url, long expectedBytes, Progress p) {
        File out = new File(dir, name);
        if (out.isFile() && out.length() >= expectedBytes * 9 / 10) return null;
        if (!dir.isDirectory() && !dir.mkdirs()) return "Could not create the storage folder";
        File part = new File(dir, name + ".part");
        HttpURLConnection c = null;
        try {
            String cur = url;
            int code = 0;
            for (int hop = 0; hop < 6; hop++) {
                URL u = new URL(cur);
                c = (HttpURLConnection) u.openConnection();
                c.setInstanceFollowRedirects(false); // follow by hand so http->https and cross-host hops work
                c.setConnectTimeout(20000);
                c.setReadTimeout(30000);
                c.setRequestProperty("User-Agent", "SoftWake/0.6 (Android alarm clock)");
                code = c.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = c.getHeaderField("Location");
                    c.disconnect();
                    if (loc == null) return "Redirect without a location";
                    cur = new URL(u, loc).toString();
                    continue;
                }
                break;
            }
            if (code != 200) return "Server answered HTTP " + code;
            long total = c.getContentLengthLong();
            if (total <= 0) total = expectedBytes;
            long done = 0;
            byte[] buf = new byte[32 * 1024];
            boolean first = true;
            InputStream in = c.getInputStream();
            OutputStream os = new FileOutputStream(part);
            try {
                int n;
                while ((n = in.read(buf)) > 0) {
                    if (first) { // an mp3 starts with "ID3" or a frame sync (0xFF), an ogg with "OggS"; anything else is an error page
                        first = false;
                        boolean id3 = n >= 3 && buf[0] == 'I' && buf[1] == 'D' && buf[2] == '3';
                        boolean sync = (buf[0] & 0xFF) == 0xFF;
                        boolean ogg = n >= 4 && buf[0] == 'O' && buf[1] == 'g' && buf[2] == 'g' && buf[3] == 'S';
                        if (!id3 && !sync && !ogg) { os.close(); part.delete(); return "Not an audio file"; }
                    }
                    os.write(buf, 0, n);
                    done += n;
                    if (p != null) p.update(done, total);
                }
            } finally {
                try { os.close(); } catch (Exception ignored) { }
                try { in.close(); } catch (Exception ignored) { }
            }
            if (done < expectedBytes * 9 / 10) { part.delete(); return "Download incomplete (" + done + " of " + expectedBytes + " bytes)"; }
            if (out.exists()) out.delete();
            if (!part.renameTo(out)) { part.delete(); return "Could not save the file"; }
            return null;
        } catch (Exception e) {
            part.delete();
            return e.getClass().getSimpleName() + (e.getMessage() != null ? ": " + e.getMessage() : "");
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** fetch() with up to 3 attempts (waits 3 s then 10 s), because archive.org sometimes refuses a connection for a moment. */
    static String fetchWithRetry(File dir, String name, String url, long expectedBytes, Progress p) {
        long[] wait = {3000, 10000};
        String err = fetch(dir, name, url, expectedBytes, p);
        for (int i = 0; err != null && i < wait.length; i++) {
            try { Thread.sleep(wait[i]); } catch (InterruptedException e) { break; }
            err = fetch(dir, name, url, expectedBytes, p);
        }
        if (err != null && (err.contains("SSL") || err.contains("Handshake") || err.contains("HTTP 4") || err.contains("HTTP 5"))) {
            err = "archive.org refused the download (" + (err.length() > 60 ? err.substring(0, 60) + "..." : err) + "). Tap Download the rest to try again";
        }
        return err;
    }
}
