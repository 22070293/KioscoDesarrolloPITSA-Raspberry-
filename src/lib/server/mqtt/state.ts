// src/lib/server/mqtt/state.ts

// Estado compartido de MQTT
let mqttConnected = false;

export function setMQTTStatus(connected: boolean): void {
    mqttConnected = connected;
}

export function getMQTTStatus(): boolean {
    return mqttConnected;
}