package com.meucofrinho.app;

import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NotificationPermissionPlugin.class);
        registerPlugin(PdfDocumentPlugin.class);
        super.onCreate(savedInstanceState);
        registerPlugin(NotificationPermissionPlugin.class);
    }
}
