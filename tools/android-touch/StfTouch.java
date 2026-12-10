import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.lang.reflect.Method;

/** Runs under Android's shell UID to keep the touch injection process warm. */
public final class StfTouch {
    public static void main(String[] args) throws Exception {
        Class<?> managerClass = Class.forName("android.hardware.input.InputManager");
        Class<?> inputEvent = Class.forName("android.view.InputEvent");
        Class<?> motionEvent = Class.forName("android.view.MotionEvent");
        Class<?> clock = Class.forName("android.os.SystemClock");
        Object manager = managerClass.getMethod("getInstance").invoke(null);
        Method inject = managerClass.getMethod("injectInputEvent", inputEvent, int.class);
        Method obtain = motionEvent.getMethod("obtain", long.class, long.class, int.class,
                float.class, float.class, int.class);
        Method setSource = motionEvent.getMethod("setSource", int.class);
        Method recycle = motionEvent.getMethod("recycle");
        Method uptime = clock.getMethod("uptimeMillis");
        BufferedReader input = new BufferedReader(new InputStreamReader(System.in));
        System.out.println("STF_TOUCH_READY");
        String line;
        long downTime = 0;
        float x = 0;
        float y = 0;
        try {
            while ((line = input.readLine()) != null) {
                if ("ping".equals(line)) {
                    System.out.println("STF_TOUCH_PONG");
                    continue;
                }
                String[] parts = line.split(" ");
                int action = Integer.parseInt(parts[0]);
                x = Float.parseFloat(parts[1]);
                y = Float.parseFloat(parts[2]);
                long now = (Long) uptime.invoke(null);
                if (action == 0) downTime = now;
                if (downTime == 0) continue;
                Object event = obtain.invoke(null, downTime, now, action, x, y, 0);
                try {
                    setSource.invoke(event, 0x1002); // SOURCE_TOUCHSCREEN
                    if (!Boolean.TRUE.equals(inject.invoke(manager, event, 1))) {
                        System.err.println("STF_TOUCH rejected input event");
                    }
                } finally {
                    recycle.invoke(event);
                }
                if (action == 1 || action == 3) downTime = 0;
            }
        } finally {
            if (downTime != 0) {
                Object cancel = obtain.invoke(null, downTime, (Long) uptime.invoke(null), 3, x, y, 0);
                try {
                    setSource.invoke(cancel, 0x1002);
                    inject.invoke(manager, cancel, 1);
                } finally {
                    recycle.invoke(cancel);
                }
            }
        }
    }
}
