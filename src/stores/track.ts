import { defineStore } from "pinia";
import { api, type TrackMapDoc } from "@/api/rest";
import { connectLiveFeed, type LiveConnection, type ServerMsg } from "@/api/ws";

interface LivePlate {
  gid: string;
  s: number;
  class: string;
  color: string;
  status: string;
  confidence: number;
}

export const useTrackStore = defineStore("track", {
  state: () => ({
    map: null as TrackMapDoc | null,
    plates: [] as LivePlate[],
    countByClass: {} as Record<string, number>,
    countTotal: 0,
    integrity: "estimated",
    cameraStates: {} as Record<string, { state: string; reason: string }>,
    loopSecondsEst: 0,
    beltMoving: true,
    recentPickups: [] as Array<{ table_id: string; class: string; ts: number; confidence: number }>,
    _connection: null as LiveConnection | null,
  }),
  actions: {
    async loadMap() {
      this.map = await api.currentMap();
    },
    async loadCameraStates() {
      const cameras = await api.cameras();
      this.cameraStates = Object.fromEntries(
        cameras.map((camera) => [camera.source_id, {
          state: camera.state,
          reason: camera.last_reason,
        }]),
      );
    },
    start() {
      if (this._connection) return;
      this._connection = connectLiveFeed((m: ServerMsg) => this._onMsg(m));
    },
    stop() {
      this._connection?.disconnect();
      this._connection = null;
    },
    resetLiveState() {
      const sent = this._connection?.send({ action: "reset_live_state" }) ?? false;
      if (sent) {
        this.plates = [];
        this.countByClass = {};
        this.countTotal = 0;
      }
      return sent;
    },
    _onMsg(m: ServerMsg) {
      if (m.type === "plates") {
        this.plates = m.plates;
        this.countByClass = m.count_by_class;
        this.countTotal = m.count_total;
        this.integrity = m.integrity;
      } else if (m.type === "camera_status") {
        this.cameraStates[m.camera_id] = { state: m.state, reason: m.reason };
      } else if (m.type === "pickup") {
        this.recentPickups.unshift(m);
        this.recentPickups = this.recentPickups.slice(0, 50);
      } else if (m.type === "belt") {
        this.beltMoving = m.moving;
        this.loopSecondsEst = m.loop_seconds_est;
      }
    },
  },
});
