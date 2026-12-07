#!/usr/bin/env bash
set -euo pipefail

DISK="/dev/nvme0n1"
echo "WARNING: This will WIPE $DISK and install Sali OS."
read -rp "Type YES to continue: " CONFIRM
[[ "$CONFIRM" == "YES" ]] || exit 1

read -rp "Enter your new username: " USERNAME
read -rsp "Enter password for $USERNAME: " USERPASS
echo ""

# Wipe & Partition: 1 GB EFI + Btrfs Root
wipefs -af "$DISK"
sgdisk -Z "$DISK"
sgdisk -n 1:0:+1G -t 1:ef00 -c 1:"EFI" "$DISK"
sgdisk -n 2:0:0   -t 2:8300 -c 2:"ROOT" "$DISK"
udevadm settle

mkfs.fat -F32 "${DISK}p1"
mkfs.btrfs -f "${DISK}p2"

# Create Btrfs subvolumes (@, @home, @snapshots)
mount "${DISK}p2" /mnt
btrfs subvolume create /mnt/@
btrfs subvolume create /mnt/@home
btrfs subvolume create /mnt/@snapshots
umount /mnt

mount -o noatime,compress=zstd,subvol=@ "${DISK}p2" /mnt
mkdir -p /mnt/{boot,home,.snapshots}
mount -o noatime,compress=zstd,subvol=@home "${DISK}p2" /mnt/home
mount -o noatime,compress=zstd,subvol=@snapshots "${DISK}p2" /mnt/.snapshots
mount "${DISK}p1" /mnt/boot

# Install lean CachyOS x86-64-v3 base + UI + Gaming stack
pacstrap -K /mnt base linux-cachyos linux-cachyos-headers linux-firmware sof-firmware dosfstools intel-ucode \
  mesa vulkan-intel intel-media-driver thermald zram-generator btrfs-progs \
  networkmanager bluez bluez-utils sudo plymouth hyprland xdg-desktop-portal-hyprland \
  waybar swaync fuzzel xfce4-terminal pcmanfm-qt falkon brightnessctl swaybg gamemode gamescope \
  podman distrobox pipewire pipewire-pulse wireplumber ttf-jetbrains-mono-nerd

genfstab -U /mnt >> /mnt/etc/fstab

# Copy custom binaries, configs, and sysctls from live ISO into installed OS
cp -a /usr/local/bin/{sysgovd,os-mode,kali-init,sali-settings} /mnt/usr/local/bin/
cp -a /etc/sysctl.d/99-gaming.conf /mnt/etc/sysctl.d/
cp -a /etc/sudoers.d/os-mode /mnt/etc/sudoers.d/
cp -a /etc/systemd/zram-generator.conf /mnt/etc/systemd/
cp -a /etc/systemd/system/{sysgovd.service,desktop-cgroup.service} /mnt/etc/systemd/system/
cp -a /etc/os-release /mnt/etc/
cp -a /etc/pacman.conf /mnt/etc/
cp -a /etc/pacman.d/cachyos* /mnt/etc/pacman.d/
cp -a /etc/skel/. /mnt/etc/skel/
cp -a /usr/share/sali-os /mnt/usr/share/
cp -a /usr/share/backgrounds /mnt/usr/share/
cp -a /usr/share/plymouth/themes/sali-os /mnt/usr/share/plymouth/themes/
cp -a /etc/plymouth/plymouthd.conf /mnt/etc/plymouth/

# Configure user, services, and systemd-boot inside chroot
arch-chroot /mnt /bin/bash << CHROOT_EOF
echo "sali-os" > /etc/hostname
useradd -m -G wheel,video,audio -s /bin/bash "$USERNAME"
echo "${USERNAME}:${USERPASS}" | chpasswd
echo "root:${USERPASS}" | chpasswd
sed -i 's/^# %wheel ALL=(ALL:ALL) ALL/%wheel ALL=(ALL:ALL) ALL/' /etc/sudoers

systemctl enable NetworkManager bluetooth thermald sysgovd desktop-cgroup

sed -i "s/udev/udev plymouth/" /etc/mkinitcpio.conf
mkinitcpio -P
bootctl install
ROOT_UUID=\$(blkid -s UUID -o value "${DISK}p2")
cat << BOOT > /boot/loader/entries/sali-os.conf
title   Sali OS (BORE)
linux   /vmlinuz-linux-cachyos
initrd  /intel-ucode.img
initrd  /initramfs-linux-cachyos.img
options root=UUID=\$ROOT_UUID rootflags=subvol=@ rw quiet splash
BOOT
CHROOT_EOF

echo "Installation complete! Remove the USB drive and run: reboot"
