package app.daybook.planner.vault;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Which saved logins belong to the site or app being filled. Plain Java, so it can be tested off the phone. */
public final class FillMatch {

    /** A saved login. */
    public static final class Login {

        public final String name;
        public final String url;
        public final String username;
        public final String password;

        public Login(String name, String url, String username, String password) {
            this.name = name == null ? "" : name;
            this.url = url == null ? "" : url;
            this.username = fillUsername(username);
            this.password = password == null ? "" : password;
        }
    }

    /** Second-level names under a country ending, as in example.co.uk or example.com.au. */
    private static final Set<String> SECOND_LEVEL = new HashSet<>(
        Arrays.asList("co", "com", "org", "net", "gov", "ac", "edu", "or", "ne", "go", "gen", "nic", "res")
    );
    /** Parts of app names that say nothing about whose app it is. */
    private static final Set<String> APP_WORDS = new HashSet<>(
        Arrays.asList("com", "org", "net", "android", "app", "apps", "mobile", "client", "www", "in", "co")
    );
    private static final int MAX_SHOWN = 40;
    private static final java.util.regex.Pattern EMAIL = java.util.regex.Pattern.compile(
        "[^\\s/|,;()<>]+@[^\\s/|,;()<>]+\\.[a-zA-Z]{2,}"
    );

    private FillMatch() {}

    /** What goes in the username box: the saved username, or only the email when it holds more ("shri or shri@mail.com"). */
    public static String fillUsername(String username) {
        String u = username == null ? "" : username.trim();
        java.util.regex.Matcher email = EMAIL.matcher(u);
        if (email.find() && !email.group().equals(u)) return email.group();
        return u;
    }

    /** The host of a web address, without www. or m.: "https://www.mail.google.com/x" gives "mail.google.com". */
    public static String host(String url) {
        if (url == null) return "";
        String s = url.trim().toLowerCase(Locale.ROOT);
        int scheme = s.indexOf("://");
        if (scheme >= 0) s = s.substring(scheme + 3);
        int end = s.length();
        for (char c : new char[] { '/', '?', '#' }) {
            int at = s.indexOf(c);
            if (at >= 0 && at < end) end = at;
        }
        s = s.substring(0, end);
        int user = s.lastIndexOf('@');
        if (user >= 0) s = s.substring(user + 1);
        int port = s.indexOf(':');
        if (port >= 0) s = s.substring(0, port);
        while (s.startsWith("www.") || s.startsWith("m.")) s = s.substring(s.indexOf('.') + 1);
        return s;
    }

    /** Endings where every name under them is someone else's site (src/utils/fillMatch.js has the same list). */
    private static final String[] SHARED_HOSTS = { "github.io", "gitlab.io", "vercel.app", "netlify.app", "web.app", "firebaseapp.com", "pages.dev", "workers.dev", "herokuapp.com", "azurewebsites.net", "azurestaticapps.net", "cloudfront.net", "appspot.com", "blogspot.com", "wordpress.com", "onrender.com", "fly.dev", "glitch.me", "repl.co", "surge.sh", "ngrok.io", "ngrok-free.app", "trycloudflare.com", "s3.amazonaws.com", "sharepoint.com", "myshopify.com", "wixsite.com", "carrd.co", "neocities.org" };

    /** The name a site is registered under: "accounts.google.com" gives "google.com", "a.example.co.uk" "example.co.uk". */
    public static String site(String host) {
        String[] parts = host.split("\\.");
        int n = parts.length;
        for (String shared : SHARED_HOSTS) {
            if (host.endsWith("." + shared)) {
                int keep = shared.split("\\.").length + 1;
                StringBuilder own = new StringBuilder();
                for (int i = n - keep; i < n; i++) {
                    if (own.length() > 0) own.append('.');
                    own.append(parts[i]);
                }
                return own.toString();
            }
        }
        if (n <= 2) return host;
        boolean country = parts[n - 1].length() == 2 && SECOND_LEVEL.contains(parts[n - 2]);
        int keep = country ? 3 : 2;
        StringBuilder out = new StringBuilder();
        for (int i = n - keep; i < n; i++) {
            if (out.length() > 0) out.append('.');
            out.append(parts[i]);
        }
        return out.toString();
    }

    /** True when the login is for the website being filled (any part of the same site). */
    public static boolean forWebsite(Login login, String webDomain) {
        String saved = host(login.url);
        String page = host(webDomain);
        if (saved.isEmpty() || page.isEmpty()) return false;
        return site(saved).equals(site(page));
    }

    /** True when the login looks like it is for the app being filled, from its website or its name. */
    public static boolean forApp(Login login, String packageName) {
        if (packageName == null || packageName.isEmpty()) return false;
        List<String> words = new ArrayList<>();
        for (String part : packageName.toLowerCase(Locale.ROOT).split("\\.")) {
            if (part.length() >= 3 && !APP_WORDS.contains(part)) words.add(part);
        }
        if (words.isEmpty()) return false;
        Set<String> names = new HashSet<>();
        String saved = host(login.url);
        if (!saved.isEmpty()) names.add(site(saved).split("\\.")[0]);
        String name = login.name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        if (name.length() >= 3) names.add(name);
        for (String word : words) {
            for (String n : names) {
                if (n.length() >= 3 && (word.equals(n) || word.startsWith(n) || n.startsWith(word))) return true;
            }
        }
        return false;
    }

    /**
     * The logins to offer: those for the site (or the app) when there are any, otherwise all of them, by name.
     * At most 40.
     */
    public static List<Login> choose(List<Login> logins, String webDomain, String packageName) {
        List<Login> found = new ArrayList<>();
        for (Login l : logins) {
            boolean match = webDomain != null && !webDomain.isEmpty()
                ? forWebsite(l, webDomain)
                : forApp(l, packageName);
            if (match) found.add(l);
        }
        List<Login> out = found.isEmpty() ? new ArrayList<>(logins) : found;
        out.sort((a, b) -> a.name.compareToIgnoreCase(b.name));
        return out.size() > MAX_SHOWN ? out.subList(0, MAX_SHOWN) : out;
    }

    /** True when choose() found logins for this site or app, rather than offering them all. */
    public static boolean anyFor(List<Login> logins, String webDomain, String packageName) {
        for (Login l : logins) {
            boolean match = webDomain != null && !webDomain.isEmpty()
                ? forWebsite(l, webDomain)
                : forApp(l, packageName);
            if (match) return true;
        }
        return false;
    }
}
