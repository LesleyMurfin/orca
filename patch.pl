my $file = 'docs/site/content/docs/remote-servers.mdx';
open my $in, '<', $file or die $!;
my $content = do { local $/; <$in> };
close $in;

# Update the settings list
my $old_settings = qr/Three settings carry the weight:\n\n- `Type=simple`.*?\n- `KillMode=mixed`.*?\n- `RestartPreventExitStatus=3 78`.*?\n/s;
my $new_settings = <<'TEXT';
These settings carry the weight:

- `Type=simple` — `orca serve` stays in the foreground and never forks or writes a PID file, so the process systemd starts is the main process. The unit is active as soon as it spawns; the bound endpoint and pairing URL arrive a moment later, in the journal.
- `KillMode=mixed` — only the main process receives `SIGTERM`. That matters because `orca serve`'s graceful stop deliberately leaves the terminal daemon running, so a restarted runtime can adopt the PTYs. `KillMode=control-group` would signal the daemon and every agent at once and lose that work; the final `SIGKILL` still sweeps whatever remains in the cgroup.
- `RestartPreventExitStatus=3 78` — two statuses a restart cannot repair. `78` is a configuration fault: a user-data root held by another runtime, a malformed `--bind` address, an unusable bundled runtime, or an unreadable profile store. `3` means another process already owns this user-data profile — the desktop app, or a `serve` that is still running. A busy port is neither: it exits `1` and `Restart=on-failure` will retry it every `RestartSec` forever, so fix `--port` when the journal shows `EADDRINUSE`.
- `TimeoutStopSec` — use `45`, not `120`. The runtime caps its own stop: bounded daemon retirement (2 × 5s) then a 15s shutdown deadline, after which it logs `shutdown after SIGTERM exceeded 15000ms — exiting` and exits `1`. Anything past ~30s is the cgroup sweep after the main process is gone, not the runtime finishing work.
- `StartLimitIntervalSec` / `StartLimitBurst` — a backstop for failure modes no exit status classifies: five starts in five minutes and the unit stays down instead of thrashing.
- `Environment=XDG_RUNTIME_DIR=/run/user/<uid>` — optional, and not what places the daemon in its scope: Orca derives the bus path from `getuid()` and only falls back to this variable, then sets it explicitly on the `systemd-run` call. Keep it for other tooling that reads it (SSH control sockets, agent CLIs); if you set it, it must be the real per-UID path from `id -u orca`.
TEXT
$content =~ s/$old_settings/$new_settings/ or die "Failed to replace settings";

# Add Xvfb block
my $old_journal = "journalctl -u orca-serve.service -f\n```\n\nThe pairing URL is printed once at startup. Read it back from the journal instead of restarting the service to see it again.";
my $new_journal = $old_journal . <<'TEXT';


### Linux prerequisite: a display for browser panes

Headless `serve` backs browser panes with offscreen Electron windows, and on Linux those need an X display — Electron has no headless display platform and crashes without one. Orca starts its own Xvfb on display `:99` when none is present. Installed from the deb or rpm, Xvfb is already a package dependency; on an AppImage host install it yourself:

```bash
sudo apt-get install -y xvfb          # Debian/Ubuntu
sudo dnf install -y xorg-x11-server-Xvfb  # RPM-based
```

Orca disables hardware acceleration and GPU use for this path itself; no `LIBGL_*` or `--disable-gpu` wiring belongs in the unit. If the host already exports a working `DISPLAY`, Orca uses it instead of starting Xvfb — but a `DISPLAY` that is not verifiably live is refused and no Xvfb is started. Do not set `Environment=DISPLAY=` in the unit; leave it unset so Orca owns `:99`.
TEXT
$content =~ s/\Q$old_journal\E/$new_journal/ or die "Failed to replace Xvfb block";

# Add the Headless Triage block
my $old_troubleshooting = qr/(## Troubleshooting\n)/;
my $new_troubleshooting = <<'TEXT' . "\n## Troubleshooting\n";
## Headless Server Triage & Root-Cause Classification

When a headless `orca serve` runtime goes down, refuses connections, or crashes, do not restart blindly. Run this 5-command diagnostic sequence to isolate the failure to one of 4 root-cause buckets.

### 1. Non-Destructive 5-Command Triage Sequence

Run these commands on the server host:

```bash
# 1. Check unit exit code and cgroup status (active vs status=137 OOM vs 203 EXEC)
systemctl status orca-serve.service --no-pager -l

# 2. Check journal for crash signatures, unhandled rejections, or port collisions
journalctl -u orca-serve.service -n 100 --no-pager

# 3. Check who LISTENs and detect port pre-emption (e.g. 6768 vs mobile fallback port)
ss -ltnp | grep -E ':(6768|6769|6770|6771|45175)'

# 4. Check lingering and user systemd runtime directory
loginctl show-user orca -p Linger
ls -ld /run/user/$(id -u orca) 2>/dev/null

# 5. Check client reachable network interfaces
ip -brief addr show
```

### 2. The 4 Root-Cause Classification Buckets

Map the triage output directly to the correct bucket and apply the targeted fix:

| Evidence / Exit Code | Root-Cause Bucket | Cause & Verification | Targeted Fix |
| :--- | :--- | :--- | :--- |
| `status=137` (OOM/SIGKILL), `ENOSPC`, CPU stall | **Bucket 1: Server Resource** | Server ran out of memory or disk space during build. | Raise systemd `MemoryMax=` / `LimitNOFILE=` or clear disk cache. |
| `status=203` (EXEC), port 6768 collision, bind error | **Bucket 2: Server Config** | Bad `ExecStart` path (must be absolute path to `orca-ide`), or port already held. | Resolve the real path with `readlink -f "$(command -v orca-ide)"` as the service user and write that in `ExecStart=` (deb/rpm `/usr/bin/orca-ide`, AppImage `~/.local/bin/orca-ide`); kill rogue listener on 6768. |
| `SIGSEGV`, `SIGTRAP`, unhandled rejection in journal | **Bucket 3: Orca Bug** | Electron / headless runtime crash or missing graphics library. | Verify software GL: `LIBGL_ALWAYS_SOFTWARE=1` in unit Environment; report trace upstream. |
| Connection refused, pairing timeout, bad endpoint | **Bucket 4: Client Reachability** | Advertised `127.0.0.1` or client cannot reach host over private route. | Specify `--pairing-address <tailscale-or-lan-ip>`; check client firewall. |

### 3. Recovery Protocol

- **Never edit internal runtime files while `serve` is running**: Phantom PID files in the state directory will clear automatically on startup.
- **Port pre-emption**: If port 6768 is busy, Orca may bind a dynamic ephemeral port. Pin `--port 6768` explicitly in your unit `ExecStart`.
- **Zero-Downtime Upgrades**: Package upgrades (`.deb` / `.rpm`) can replace the binary while running. Restart the service during a quiet window; client sessions will reconnect automatically.

### Reading a supervision failure

1. `systemctl is-active orca-serve.service` and `systemctl show -p ExecMainStatus orca-serve.service` — the exit status says which class of failure happened. `78` is a configuration fault: fix the data root, the `--bind` value, the bundled runtime, or the profile store. `3` means another process already owns the profile — stop the desktop app or the other `serve`. A busy port is **not** 78: it exits `1`, which `Restart=on-failure` retries forever, so a journal line with `EADDRINUSE` means change `--port` or stop the other listener.
2. `journalctl -u orca-serve.service -n 100 --no-pager` — the runtime prints the reason on the way out.
3. A unit that is `active` while clients cannot connect is an address problem, not a supervision problem: compare the bound endpoint and the advertised endpoint in the startup lines and fix `--pairing-address`.
TEXT
$content =~ s/$old_troubleshooting/$new_troubleshooting/ or die "Failed to replace troubleshooting";

open my $out, '>', $file or die $!;
print $out $content;
close $out;
