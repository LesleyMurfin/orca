my $file = 'skill-guides/orca-server.md';
open my $in, '<', $file or die $!;
my $content = do { local $/; <$in> };
close $in;

# Remove the action gate block
my $old_gate = qr/Three documents ship beside this guide.*?\| Headless server down, crash loops, port collision, or 4-bucket triage\s*\| `references\/server-triage\.md`\s*\|/s;
my $new_gate = <<'TEXT';
The full documentation for setting up, supervising, and troubleshooting a remote server is in the main product documentation. Read `docs/site/content/docs/remote-servers.mdx` for the complete guide, including the systemd unit, daemon scope setup, and the 5-command triage sequence.
TEXT

$content =~ s/$old_gate/$new_gate/ or die "Failed to replace action gate: $!";

# Replace daemon-scope.md reference 1
$content =~ s/see\n\s*`references\/daemon-scope\.md`\)/see `docs\/site\/content\/docs\/remote-servers.mdx`)/g;

# Replace systemd-supervision.md reference
my $old_sys = qr/Load `references\/systemd-supervision\.md` before writing or repairing the unit: it carries the\nfull template, the start-limit backstop, the Xvfb package headless browser panes need, and how\nto read a failed start\./s;
my $new_sys = "Consult `docs/site/content/docs/remote-servers.mdx` before writing or repairing the unit for the complete systemd setup.";
$content =~ s/$old_sys/$new_sys/ or die "Failed to replace systemd reference";

# Replace daemon-scope.md reference 2
my $old_ds2 = qr/Load `references\/daemon-scope\.md` when terminals die on restart, before an update with live\nPTYs, or to verify the daemon actually landed in its own scope\./s;
my $new_ds2 = "Consult `docs/site/content/docs/remote-servers.mdx` when terminals die on restart, before an update with live PTYs, or to verify the daemon actually landed in its own scope.";
$content =~ s/$old_ds2/$new_ds2/ or die "Failed to replace daemon-scope 2 reference";

# Replace daemon-scope.md reference 3
my $old_ds3 = qr/Check lingering and `XDG_RUNTIME_DIR`, then `references\/daemon-scope\.md`\./s;
my $new_ds3 = "Check lingering and `XDG_RUNTIME_DIR`, then `docs/site/content/docs/remote-servers.mdx`.";
$content =~ s/$old_ds3/$new_ds3/ or die "Failed to replace daemon-scope 3 reference";

open my $out, '>', $file or die $!;
print $out $content;
close $out;
