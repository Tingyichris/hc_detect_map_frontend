import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";
import { installErrorHandling } from "./lib/errorReporting";
import { router } from "./router";

const app = createApp(App).use(createPinia()).use(router);
installErrorHandling(app);
app.mount("#app");
