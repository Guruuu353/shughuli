package app.shughuli;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;

import java.util.ArrayList;
import java.util.List;

/** The Shughuli web app in its own window, with location, camera, microphone and file uploads. */
public class MainActivity extends Activity {
    private static final int FILES = 1, PERMS = 2;
    private WebView web;
    private String site;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingMedia;
    private GeolocationPermissions.Callback pendingGeo;
    private String pendingOrigin;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setFitsSystemWindows(true);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " ShughuliAndroid/1.0");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        site = prefs().getString("site", getString(R.string.site_url));
        if (site.length() == 0) askSite();
        else if (state == null || web.restoreState(state) == null) web.loadUrl(site);
    }

    private SharedPreferences prefs() { return getSharedPreferences("shughuli", MODE_PRIVATE); }

    private void askSite() {
        final EditText in = new EditText(this);
        in.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        in.setHint("https://your-shughuli-site.com");
        in.setText(site);
        new AlertDialog.Builder(this).setTitle("Shughuli web address").setView(in).setCancelable(false)
            .setPositiveButton("Open", new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface d, int w) {
                    String v = in.getText().toString().trim();
                    if (v.length() > 0 && !v.contains("://")) v = "https://" + v;
                    Uri u = Uri.parse(v);
                    if (!"https".equals(u.getScheme()) || u.getHost() == null) { askSite(); return; }
                    site = v;
                    prefs().edit().putString("site", site).apply();
                    web.loadUrl(site);
                }
            }).show();
    }

    private boolean ours(Uri u) {
        Uri s = Uri.parse(site);
        return "https".equals(u.getScheme()) && s.getHost() != null && s.getHost().equalsIgnoreCase(u.getHost());
    }

    private class Pages extends WebViewClient {
        // no @Override: the build SDK is older than this signature, phones (Android 7+) still call it
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (ours(u)) return false;
            // phone numbers, WhatsApp, maps and other sites open in their own apps
            try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
            return true;
        }

        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (!r.isForMainFrame()) return;
            new AlertDialog.Builder(MainActivity.this).setTitle("Cannot reach Shughuli").setMessage("Check your internet connection.")
                .setPositiveButton("Try again", new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface d, int w) { web.loadUrl(site); }
                })
                .setNeutralButton("Change address", new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface d, int w) { askSite(); }
                }).show();
        }
    }

    private class Chrome extends WebChromeClient {
        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            if (!ours(Uri.parse(origin))) { cb.invoke(origin, false, false); return; }
            if (has(Manifest.permission.ACCESS_FINE_LOCATION)) { cb.invoke(origin, true, false); return; }
            pendingGeo = cb;
            pendingOrigin = origin;
            requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }, PERMS);
        }

        @Override public void onPermissionRequest(PermissionRequest r) {
            if (!ours(r.getOrigin())) { r.deny(); return; }
            List<String> need = new ArrayList<String>();
            for (String res : r.getResources()) {
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) && !has(Manifest.permission.CAMERA)) need.add(Manifest.permission.CAMERA);
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) && !has(Manifest.permission.RECORD_AUDIO)) need.add(Manifest.permission.RECORD_AUDIO);
            }
            if (need.isEmpty()) { r.grant(r.getResources()); return; }
            pendingMedia = r;
            requestPermissions(need.toArray(new String[0]), PERMS);
        }

        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = cb;
            try {
                Intent i = params.createIntent();
                if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                startActivityForResult(i, FILES);
            } catch (Exception e) {
                fileCallback = null;
                return false;
            }
            return true;
        }
    }

    private boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (pendingGeo != null) {
            pendingGeo.invoke(pendingOrigin, has(Manifest.permission.ACCESS_FINE_LOCATION) || has(Manifest.permission.ACCESS_COARSE_LOCATION), false);
            pendingGeo = null;
        }
        if (pendingMedia != null) {
            boolean all = true;
            for (int r : results) all &= r == PackageManager.PERMISSION_GRANTED;
            if (all && results.length > 0) pendingMedia.grant(pendingMedia.getResources()); else pendingMedia.deny();
            pendingMedia = null;
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code != FILES || fileCallback == null) return;
        Uri[] uris = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                uris = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < uris.length; i++) uris[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                uris = new Uri[] { data.getData() };
            }
        }
        fileCallback.onReceiveValue(uris);
        fileCallback = null;
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override protected void onPause() { super.onPause(); web.onPause(); }

    @Override protected void onResume() { super.onResume(); web.onResume(); View v = getCurrentFocus(); if (v != null) v.invalidate(); }
}
