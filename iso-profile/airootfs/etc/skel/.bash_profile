if [ -z "$WAYLAND_DISPLAY" ] && [ "$(tty)" = "/dev/tty1" ]; then
    Hyprland > /tmp/hyprland.log 2>&1
fi
