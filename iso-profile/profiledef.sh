#!/usr/bin/env bash
iso_name="sali-os"
iso_label="SALIOS_$(date --date="@${SOURCE_DATE_EPOCH:-$(date +%s)}" +%Y%m)"
iso_publisher="Sali OS"
iso_application="Sali OS Live/Install"
iso_version="$(date --date="@${SOURCE_DATE_EPOCH:-$(date +%s)}" +%Y.%m.%d)"
install_dir="arch"
buildmodes=('iso')
bootmodes=('uefi-x64.systemd-boot.esp' 'uefi-x64.systemd-boot.eltorito')
arch="x86_64"
pacman_conf="pacman.conf"
airootfs_image_type="squashfs"
airootfs_image_tool_options=('-comp' 'zstd' '-Xcompression-level' '15' '-b' '1M')
file_permissions=(
  ["/usr/local/bin/sysgovd"]="0:0:755"
  ["/usr/local/bin/os-mode"]="0:0:755"
  ["/usr/local/bin/kali-init"]="0:0:755"
  ["/usr/local/bin/sali-settings"]="0:0:755"
  ["/root/install-samsung.sh"]="0:0:755"
  ["/etc/sudoers.d/os-mode"]="0:0:440"
)
