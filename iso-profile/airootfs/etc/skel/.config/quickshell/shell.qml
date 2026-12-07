import Quickshell
import QtQuick

ShellRoot {
    PanelWindow {
        anchors { top: true; left: true; right: true }
        implicitHeight: 30
        color: "#990c1017"

        Text {
            anchors.left: parent.left
            anchors.leftMargin: 14
            anchors.verticalCenter: parent.verticalCenter
            text: "󰌽  Sali OS"
            color: "#ffffff"
            font.family: "JetBrainsMono Nerd Font"
            font.bold: true
            font.pixelSize: 13
        }

        Row {
            anchors.right: parent.right
            anchors.rightMargin: 14
            anchors.verticalCenter: parent.verticalCenter
            spacing: 12

            Text {
                text: "󰤨  󰕾"
                color: "#e2e8f0"
                font.family: "JetBrainsMono Nerd Font"
                font.pixelSize: 13
            }

            Text {
                id: clockText
                color: "#ffffff"
                font.family: "JetBrainsMono Nerd Font"
                font.bold: true
                font.pixelSize: 12
                text: Qt.formatDateTime(new Date(), "ddd MMM d  h:mm AP")

                Timer {
                    interval: 1000
                    running: true
                    repeat: true
                    onTriggered: clockText.text = Qt.formatDateTime(new Date(), "ddd MMM d  h:mm AP")
                }
            }
        }
    }

    PanelWindow {
        anchors { bottom: true }
        margins { bottom: 10 }
        implicitWidth: 360
        implicitHeight: 60
        color: "transparent"

        Rectangle {
            anchors.fill: parent
            radius: 20
            color: "#88121822"
            border.color: "#44ffffff"
            border.width: 1

            Row {
                anchors.centerIn: parent
                spacing: 12

                Repeater {
                    model: [
                        { icon: "󰉋", tint: "#60a5fa", cmd: "pcmanfm-qt" },
                        { icon: "󰖟", tint: "#38bdf8", cmd: "falkon" },
                        { icon: "", tint: "#e2e8f0", cmd: "foot" },
                        { icon: "󰀻", tint: "#a78bfa", cmd: "fuzzel" },
                        { icon: "", tint: "#34d399", cmd: "foot -e kali-init" },
                        { icon: "󰒓", tint: "#94a3b8", cmd: "sali-settings" }
                    ]

                    Rectangle {
                        width: 44
                        height: 44
                        radius: 12
                        color: mouseArea.containsMouse ? "#44ffffff" : "#1fffffff"
                        scale: mouseArea.containsMouse ? 1.12 : 1.0
                        Behavior on scale { NumberAnimation { duration: 110 } }

                        Text {
                            anchors.centerIn: parent
                            text: modelData.icon
                            color: modelData.tint
                            font.family: "JetBrainsMono Nerd Font"
                            font.pixelSize: 22
                        }

                        MouseArea {
                            id: mouseArea
                            anchors.fill: parent
                            hoverEnabled: true
                            onClicked: Quickshell.execDetached(["sh", "-c", modelData.cmd])
                        }
                    }
                }
            }
        }
    }
}
