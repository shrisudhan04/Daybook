package app.daybook.planner.vault;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class FillMatchTest {

    private static FillMatch.Login login(String name, String url) {
        return new FillMatch.Login(name, url, "made.up@example.com", "made-up");
    }

    @Test
    public void hostDropsSchemePathPortAndWww() {
        assertEquals("mail.google.com", FillMatch.host("https://www.mail.google.com/u/0?x=1"));
        assertEquals("example.com", FillMatch.host("example.com"));
        assertEquals("example.com", FillMatch.host("http://user@m.example.com:8080/login"));
        assertEquals("", FillMatch.host("  "));
    }

    @Test
    public void siteKeepsTheRegisteredName() {
        assertEquals("google.com", FillMatch.site("accounts.google.com"));
        assertEquals("example.co.uk", FillMatch.site("login.example.co.uk"));
        assertEquals("example.co.in", FillMatch.site("www2.example.co.in"));
        assertEquals("example.com", FillMatch.site("example.com"));
    }

    @Test
    public void websitesOfTheSameSiteMatch() {
        assertTrue(FillMatch.forWebsite(login("Gmail", "mail.google.com"), "accounts.google.com"));
        assertTrue(FillMatch.forWebsite(login("Bank", "https://www.mybank.co.in/"), "netbanking.mybank.co.in"));
        assertFalse(FillMatch.forWebsite(login("Gmail", "mail.google.com"), "google.evil.com"));
        assertFalse(FillMatch.forWebsite(login("No site", ""), "example.com"));
    }

    @Test
    public void appsMatchByWebsiteOrName() {
        assertTrue(FillMatch.forApp(login("Instagram", ""), "com.instagram.android"));
        assertTrue(FillMatch.forApp(login("Photos", "https://www.instagram.com"), "com.instagram.android"));
        assertFalse(FillMatch.forApp(login("Gmail", "mail.google.com"), "com.instagram.android"));
        assertFalse(FillMatch.forApp(login("App", ""), "com.android.app"));
    }

    @Test
    public void fillsOnlyTheEmailWhenTheUsernameHoldsMore() {
        assertEquals("made.up@example.com", FillMatch.fillUsername("madeup or made.up@example.com"));
        assertEquals("made.up@example.com", FillMatch.fillUsername("madeup / made.up@example.com"));
        assertEquals("made.up@example.com", FillMatch.fillUsername("made.up@example.com"));
        assertEquals("madeup", FillMatch.fillUsername(" madeup "));
        assertEquals("", FillMatch.fillUsername(null));
    }

    @Test
    public void chooseOffersMatchesOrEverythingByName() {
        List<FillMatch.Login> all = Arrays.asList(
            login("Zoho", "zoho.com"),
            login("Gmail", "mail.google.com"),
            login("Google work", "accounts.google.com")
        );
        List<FillMatch.Login> google = FillMatch.choose(all, "accounts.google.com", "com.android.chrome");
        assertEquals(2, google.size());
        assertEquals("Gmail", google.get(0).name);
        assertTrue(FillMatch.anyFor(all, "accounts.google.com", null));

        List<FillMatch.Login> none = FillMatch.choose(all, "unknown.example", null);
        assertEquals(3, none.size());
        assertEquals("Gmail", none.get(0).name);
        assertFalse(FillMatch.anyFor(all, "unknown.example", null));
    }
}
