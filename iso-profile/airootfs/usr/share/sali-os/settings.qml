import Quickshell
import QtQuick

FloatingWindow {
    id: win
    title: "Sali OS Settings"
    implicitWidth: 680
    implicitHeight: 440
    color: "#ee141923"

    property int currentTab: 0

    Row {
        anchors.fill: parent

        // --- Left macOS Sidebar ---
        Rectangle {
            width: 190
            height: parent.height
            color: "#cc0e121a"

            Column {
                anchors.fill: parent
                anchors.margins: 12
                spacing: 6

                Text {
                    text: "System Settings"
                    color: "#94a3b8"
                    font.family: "JetBrainsMono Nerd Font"
                    font.bold: true
                    font.pixelSize: 12
                    bottomPadding: 8
                }

                Repeater {
                    model: [
                        { name: "󰊖  Performance" },
                        { name: "󰕾  Audio" },
                        { name: "󰃠  Display" },
                        { name: "󰤨  Network & BT" },
                        { name: "󰌽  About Sali OS" }
                    ]

                    Rectangle {
                        width: 166
                        height: 34
                        radius: 8
                        color: win.currentTab === index ? "#3b82f6" : (tabArea.containsMouse ? "#22ffffff" : "transparent")

                        Text {
                            anchors.verticalCenter: parent.verticalCenter
                            anchors.left: parent.left
                            anchors.leftMargin: 10
                            text: modelData.name
                            color: "#ffffff"
                            font.family: "JetBrainsMono Nerd Font"
                            font.pixelSize: 12
                        }

                        MouseArea {
                            id: tabArea
                            anchors.fill: parent
                            hoverEnabled: true
                            onClicked: win.currentTab = index
                        }
                    }
                }
            }
        }

        // --- Right Content Pane ---
        Item {
            width: parent.width - 190
            height: parent.height

            Column {
                anchors.fill: parent
                anchors.margins: 24
                spacing: 14

                // Tab 0: Performance & Gaming
                Column {
                    visible: win.currentTab === 0
                    width: parent.width
                    spacing: 12

                    Text { text: "Gaming & Performance"; color: "#ffffff"; font.bold: true; font.pixelSize: 18 }
                    Text { text: "Switch CPU governor, ZRAM swappiness, and glass blur."; color: "#94a3b8"; font.pixelSize: 12 }

                    Row {
                        spacing: 12
                        Rectangle {
                            width: 180; height: 42; radius: 10; color: "#e11d48"
                            Text { anchors.centerIn: parent; text: "Enable Gaming Mode"; color: "#ffffff"; font.bold: true }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["os-mode", "gaming"]) }
                        }
                        Rectangle {
                            width: 180; height: 42; radius: 10; color: "#059669"
                            Text { anchors.centerIn: parent; text: "Enable Desktop Mode"; color: "#ffffff"; font.bold: true }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["os-mode", "desktop"]) }
                        }
                    }
                }

                // Tab 1: Audio Controls
                Column {
                    visible: win.currentTab === 1
                    width: parent.width
                    spacing: 12

                    Text { text: "Audio & PipeWire"; color: "#ffffff"; font.bold: true; font.pixelSize: 18 }

                    Row {
                        spacing: 10
                        Rectangle {
                            width: 100; height: 38; radius: 8; color: "#334155"
                            Text { anchors.centerIn: parent; text: "Vol -5%"; color: "#ffffff" }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["wpctl", "set-volume", "@DEFAULT_AUDIO_SINK@", "5%-"]) }
                        }
                        Rectangle {
                            width: 100; height: 38; radius: 8; color: "#334155"
                            Text { anchors.centerIn: parent; text: "Vol +5%"; color: "#ffffff" }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["wpctl", "set-volume", "@DEFAULT_AUDIO_SINK@", "5%+"]) }
                        }
                        Rectangle {
                            width: 100; height: 38; radius: 8; color: "#334155"
                            Text { anchors.centerIn: parent; text: "Mute"; color: "#ffffff" }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["wpctl", "set-mute", "@DEFAULT_AUDIO_SINK@", "toggle"]) }
                        }
                    }

                    Row {
                        spacing: 12
                        Rectangle {
                            width: 170; height: 38; radius: 8; color: "#b91c1c"
                            Text { anchors.centerIn: parent; text: "Unload Audio (0 RAM)"; color: "#ffffff" }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["os-mode", "audio-off"]) }
                        }
                        Rectangle {
                            width: 170; height: 38; radius: 8; color: "#2563eb"
                            Text { anchors.centerIn: parent; text: "Start Audio Engine"; color: "#ffffff" }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["os-mode", "audio-on"]) }
                        }
                    }
                }

                // Tab 2: Display Brightness
                Column {
                    visible: win.currentTab === 2
                    width: parent.width
                    spacing: 12

                    Text { text: "Display & Brightness"; color: "#ffffff"; font.bold: true; font.pixelSize: 18 }

                    Row {
                        spacing: 12
                        Rectangle {
                            width: 140; height: 38; radius: 8; color: "#334155"
                            Text { anchors.centerIn: parent; text: "Brightness -10%"; color: "#ffffff" }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["brightnessctl", "set", "10%-"]) }
                        }
                        Rectangle {
                            width: 140; height: 38; radius: 8; color: "#334155"
                            Text { anchors.centerIn: parent; text: "Brightness +10%"; color: "#ffffff" }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["brightnessctl", "set", "+10%"]) }
                        }
                    }
                }

                // Tab 3: Network & Bluetooth
                Column {
                    visible: win.currentTab === 3
                    width: parent.width
                    spacing: 12

                    Text { text: "Network & Bluetooth"; color: "#ffffff"; font.bold: true; font.pixelSize: 18 }

                    Row {
                        spacing: 12
                        Rectangle {
                            width: 120; height: 38; radius: 8; color: "#2563eb"
                            Text { anchors.centerIn: parent; text: "Wi-Fi On"; color: "#ffffff" }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["nmcli", "radio", "wifi", "on"]) }
                        }
                        Rectangle {
                            width: 120; height: 38; radius: 8; color: "#334155"
                            Text { anchors.centerIn: parent; text: "Wi-Fi Off"; color: "#ffffff" }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["nmcli", "radio", "wifi", "off"]) }
                        }
                    }

                    Row {
                        spacing: 12
                        Rectangle {
                            width: 120; height: 38; radius: 8; color: "#2563eb"
                            Text { anchors.centerIn: parent; text: "BT On"; color: "#ffffff" }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["bluetoothctl", "power", "on"]) }
                        }
                        Rectangle {
                            width: 120; height: 38; radius: 8; color: "#334155"
                            Text { anchors.centerIn: parent; text: "BT Off"; color: "#ffffff" }
                            MouseArea { anchors.fill: parent; onClicked: Quickshell.execDetached(["bluetoothctl", "power", "off"]) }
                        }
                    }
                }

                // Tab 4: About Sali OS
                Column {
                    visible: win.currentTab === 4
                    width: parent.width
                    spacing: 8

                    Text { text: "Sali OS 1.0"; color: "#ffffff"; font.bold: true; font.pixelSize: 22 }
                    Text { text: "Edition: Whiskey Lake (x86-64-v3 BORE)"; color: "#cbd5e1"; font.pixelSize: 13 }
                    Text { text: "Governor: Zig sysgovd (Static, 8 GB zstd ZRAM)"; color: "#cbd5e1"; font.pixelSize: 13 }
                    Text { text: "Hardware: Intel Core i7-8565U • Intel UHD 620"; color: "#cbd5e1"; font.pixelSize: 13 }
                }
            }
        }
    }
}
