import { computed, ref } from "vue";
import type { EditorTrackDoc, TrackMapDoc } from "@/api/rest";

const legacyTrack = { id: "track-1", name: "軌道 1" };
const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)),
  (part) => part.toString(16).padStart(8, "0")).join("");
const blankTrack = (name: string): EditorTrackDoc => ({
  id: newId(),
  name,
  track: { path_px: [], closed: false },
  cameras: [],
});

export function useMapLibrary() {
  const mapId = ref("legacy");
  const mapName = ref("既有地圖");
  const tracks = ref<EditorTrackDoc[]>([]);
  const trackId = ref("");
  const activeTrack = computed(() => tracks.value.find((track) => track.id === trackId.value));

  function load(doc: TrackMapDoc) {
    mapId.value = doc.map_id ?? "legacy";
    mapName.value = doc.map_name ?? "既有地圖";
    tracks.value = doc.tracks?.length ? doc.tracks : [{
      ...legacyTrack, track: doc.track, cameras: doc.cameras, _editor: doc._editor,
    }];
    trackId.value = tracks.value[0].id;
    return tracks.value[0];
  }

  function createMap() {
    mapId.value = newId();
    mapName.value = "新地圖";
    tracks.value = [blankTrack("軌道 1")];
    trackId.value = tracks.value[0].id;
    return tracks.value[0];
  }

  function addTrack() {
    const track = blankTrack(`軌道 ${tracks.value.length + 1}`);
    tracks.value.push(track);
    trackId.value = track.id;
    return track;
  }

  function updateTrack(doc: Pick<TrackMapDoc, "track" | "cameras" | "_editor">) {
    const snapshot = JSON.parse(JSON.stringify(doc)) as typeof doc;
    if (activeTrack.value) Object.assign(activeTrack.value, snapshot);
    else {
      tracks.value = [{ ...legacyTrack, ...snapshot }];
      trackId.value = legacyTrack.id;
    }
  }

  return { mapId, mapName, tracks, trackId, activeTrack, load, createMap, addTrack, updateTrack };
}
