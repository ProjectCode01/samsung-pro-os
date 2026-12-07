const std = @import("std");
const linux = std.os.linux;

fn writeSysfs(path: [*:0]const u8, value: []const u8) void {
    const rc = linux.open(path, .{ .ACCMODE = .WRONLY }, 0);
    if (@as(isize, @bitCast(rc)) < 0) return;
    const fd: i32 = @intCast(rc);
    _ = linux.write(fd, value.ptr, value.len);
    _ = linux.close(fd);
}

fn setAllCpuGovernors(gov: []const u8) void {
    var path = "/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor".*;
    var cpu: u8 = 0;
    while (cpu < 8) : (cpu += 1) {
        path[27] = '0' + cpu;
        writeSysfs(&path, gov);
    }
}

fn setGamingMode() void {
    setAllCpuGovernors("performance");
    writeSysfs("/proc/sys/vm/swappiness", "10");
    writeSysfs("/sys/fs/cgroup/desktop-ui/cgroup.freeze", "1");
    writeSysfs("/proc/sys/vm/drop_caches", "3");
}

fn setDesktopMode() void {
    setAllCpuGovernors("powersave");
    writeSysfs("/proc/sys/vm/swappiness", "120");
    writeSysfs("/sys/fs/cgroup/desktop-ui/cgroup.freeze", "0");
}

pub fn main(init: std.process.Init.Minimal) void {
    var it = init.args.iterate();
    _ = it.skip();

    if (it.next()) |cmd| {
        if (std.mem.eql(u8, cmd, "gaming")) {
            setGamingMode();
            return;
        } else if (std.mem.eql(u8, cmd, "desktop")) {
            setDesktopMode();
            return;
        }
    }

    var mem_buf: [2048]u8 = undefined;
    const ts: linux.timespec = .{ .sec = 0, .nsec = 500_000_000 };
    while (true) {
        const rc = linux.open("/proc/meminfo", .{ .ACCMODE = .RDONLY }, 0);
        if (@as(isize, @bitCast(rc)) >= 0) {
            const fd: i32 = @intCast(rc);
            _ = linux.read(fd, &mem_buf, mem_buf.len);
            _ = linux.close(fd);
        }
        _ = linux.nanosleep(&ts, null);
    }
}
