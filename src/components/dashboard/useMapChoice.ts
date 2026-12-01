// Which saved map the dashboard shows. Live plates belong to the active map only (the fusion
// server tracks that one), so another map is shown without plates.
import { computed, ref } from "vue";
import { api, type MapSummary } from "@/api/rest";
import { useTrackStore } from "@/stores/track";

const STORAGE_KEY = "dashboard.mapId";

export function useMapChoice() {
  const track = useTrackStore();
  const maps = ref<MapSummary[]>([]);
  const chosenId = ref(localStorage.getItem(STORAGE_KEY) ?? "");
  const chosen = computed(() =>
    maps.value.find((map) => map.map_id === chosenId.value) ?? maps.value.find((map) => map.active));
  const isLive = computed(() => !chosen.value || chosen.value.active);

  async function loadMaps() {
    maps.value = await api.listMaps().catch(() => []);
    await show(chosen.value?.map_id ?? "");
  }

  async function show(mapId: string) {
    chosenId.value = mapId;
    localStorage.setItem(STORAGE_KEY, mapId);
    const target = chosen.value;
    track.map = target && !target.active ? await api.getMap(target.version) : await api.currentMap();
  }

  return { maps, chosen, isLive, loadMaps, show };
}
