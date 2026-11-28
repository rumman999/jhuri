# 3. Ran a sudo command via `!`

_2026-11-27 17:39 UTC_

## Prompt

The user ran this from the prompt with `!`:

```bash
snap list --all | awk '/disabled/{print $1, $3}' | while read n r; do sudo snap remove "$n" --revision="$r"; done
```

## What Claude did


_System event: command output._


## Final reply

Nothing was removed: sudo couldn't ask for your password through the `!` prefix, because it doesn't give sudo a terminal to prompt in. Paste these into a regular terminal window (Ctrl+Alt+T) instead:

```bash
sudo -v
snap list --all | awk '/disabled/{print $1, $3}' | while read n r; do sudo snap remove "$n" --revision="$r"; done
sudo apt-get clean
sudo journalctl --vacuum-size=100M
```

`sudo -v` asks for your password once and caches it, so the loop won't prompt for each of the 22 old snap revisions. Together these should free roughly 15–20 GB on top of the 32 GB already cleared.

To stop old snap revisions piling up again, you can also run this once. It keeps only the current revision plus one rollback copy:
```bash
sudo snap set system refresh.retain=2
```
