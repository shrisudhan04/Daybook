package app.daybook.planner.alarm;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Typeface;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.TextUtils;
import android.util.TypedValue;

/**
 * Onedesk's own fonts outside the web app. A notification can't use an app's fonts, so its words are
 * drawn as pictures here, in white: the layout gives them their colour.
 */
final class CardText {

    private static Typeface display;
    private static Typeface ui;
    private static Typeface uiStrong;

    private CardText() {}

    private static Typeface load(Context context, String file, int weight) {
        Typeface font = null;
        try {
            font = new Typeface.Builder(context.getAssets(), "fonts/" + file).setFontVariationSettings("'wght' " + weight).setWeight(weight).build();
        } catch (RuntimeException ignored) {
            // Falls back to the phone's font below.
        }
        return font == null ? Typeface.DEFAULT : font;
    }

    /** For titles, like the headings in the app. */
    static synchronized Typeface display(Context context) {
        if (display == null) display = load(context, "fraunces.ttf", 600);
        return display;
    }

    static synchronized Typeface ui(Context context) {
        if (ui == null) ui = load(context, "onest.ttf", 400);
        return ui;
    }

    static synchronized Typeface uiStrong(Context context) {
        if (uiStrong == null) uiStrong = load(context, "onest.ttf", 600);
        return uiStrong;
    }

    private static TextPaint paint(Context context, Typeface font, float sp) {
        TextPaint paint = new TextPaint(TextPaint.ANTI_ALIAS_FLAG | TextPaint.SUBPIXEL_TEXT_FLAG);
        paint.setColor(Color.WHITE);
        paint.setTypeface(font);
        paint.setTextSize(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, context.getResources().getDisplayMetrics()));
        return paint;
    }

    /** The text as a picture, at most maxWidth pixels wide and maxLines high; what doesn't fit ends in "…". */
    static Bitmap draw(Context context, String text, Typeface font, float sp, int maxWidth, int maxLines) {
        int room = Math.max(1, maxWidth);
        String line = text.replaceAll("\\s+", " ");
        StaticLayout layout = StaticLayout.Builder.obtain(line, 0, line.length(), paint(context, font, sp), room)
            .setAlignment(Layout.Alignment.ALIGN_NORMAL)
            .setIncludePad(false)
            .setMaxLines(maxLines)
            .setEllipsize(TextUtils.TruncateAt.END)
            .build();
        float widest = 1;
        for (int i = 0; i < layout.getLineCount(); i++) widest = Math.max(widest, layout.getLineRight(i));
        int width = Math.min(room, (int) Math.ceil(widest));
        Bitmap picture = Bitmap.createBitmap(width, Math.max(1, layout.getHeight()), Bitmap.Config.ARGB_8888);
        picture.setDensity(context.getResources().getDisplayMetrics().densityDpi);
        layout.draw(new Canvas(picture));
        return picture;
    }
}
