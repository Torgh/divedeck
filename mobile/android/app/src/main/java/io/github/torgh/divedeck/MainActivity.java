package io.github.torgh.divedeck;

import android.content.res.Configuration;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DriveSignInPlugin.class);
        registerPlugin(PhoneToolsPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /** The phone's text size changed while the app is open: applied here (see configChanges), so a form being filled in stays. */
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (getBridge() != null) getBridge().getWebView().getSettings().setTextZoom(Math.round(newConfig.fontScale * 100));
    }
}
