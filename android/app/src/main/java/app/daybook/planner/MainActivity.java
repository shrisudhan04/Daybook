package app.daybook.planner;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import app.daybook.planner.alarm.AlarmPlugin;
import app.daybook.planner.files.FilesPlugin;
import app.daybook.planner.home.HomePlugin;
import app.daybook.planner.update.UpdatePlugin;
import app.daybook.planner.vault.VaultPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AlarmPlugin.class);
        registerPlugin(FilesPlugin.class);
        registerPlugin(HomePlugin.class);
        registerPlugin(UpdatePlugin.class);
        registerPlugin(VaultPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
